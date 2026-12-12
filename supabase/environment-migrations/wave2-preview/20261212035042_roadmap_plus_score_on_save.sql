begin;

-- The issuance workflow supplies the approved Roadmap+ anchor and an opaque
-- intake receipt. This migration never chooses fields or copies intake answers.
create table private.roadmap_plus_score_anchors (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.contacts(id) on delete cascade,
  roadmap_version_id uuid not null references private.vitality_roadmap_versions(id) on delete cascade,
  intake_receipt text not null check (length(btrim(intake_receipt)) between 1 and 200),
  base_score numeric(5,2) not null check (base_score between 0 and 100),
  approved_at timestamptz not null default now(),
  unique (contact_id,roadmap_version_id)
);
create table private.roadmap_plus_daily_scores (
  anchor_id uuid not null references private.roadmap_plus_score_anchors(id) on delete cascade,
  day date not null,
  base_score numeric(5,2) not null,
  daily_adjustment numeric(5,2) not null,
  score numeric(5,2) not null check (score between 0 and 100),
  factors jsonb not null,
  calculated_at timestamptz not null,
  primary key (anchor_id,day)
);
alter table private.roadmap_plus_score_anchors enable row level security;
alter table private.roadmap_plus_daily_scores enable row level security;
revoke all on private.roadmap_plus_score_anchors, private.roadmap_plus_daily_scores from public, anon, authenticated, service_role;

-- Starting the authenticated client workspace is an explicit, idempotent
-- receipt. Roadmap release and staff enrollment alone cannot create it.
create table private.roadmap_plus_client_starts (
  contact_id uuid not null references public.contacts(id) on delete cascade,
  membership_id uuid not null references public.client_memberships(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  started_at timestamptz not null default statement_timestamp(),
  primary key (contact_id,membership_id,user_id)
);
alter table private.roadmap_plus_client_starts enable row level security;
revoke all on private.roadmap_plus_client_starts from public, anon, authenticated, service_role;

create function public.record_my_roadmap_plus_client_start()
returns boolean language sql security definer set search_path=''
as $$
  with eligible as (
    select access.contact_id,access.membership_id,access.user_id
    from public.client_access access join public.contacts person on person.id=access.contact_id
    where access.user_id=auth.uid() and person.lifecycle_stage='client'
      and private.client_migration_access(access.contact_id)
  ), saved as (
    insert into private.roadmap_plus_client_starts(contact_id,membership_id,user_id)
    select contact_id,membership_id,user_id from eligible
    on conflict (contact_id,membership_id,user_id) do nothing
  )
  select exists(select 1 from eligible);
$$;
revoke all on function public.record_my_roadmap_plus_client_start() from public, anon;
grant execute on function public.record_my_roadmap_plus_client_start() to authenticated;

-- A dated member report is the input. Assessment answers and other logs
-- do not imply a detox entry.
create table private.roadmap_plus_detox_logs (
  contact_id uuid not null references public.contacts(id) on delete cascade,
  log_date date not null,
  completed boolean not null,
  created_at timestamptz not null default statement_timestamp(),
  primary key (contact_id,log_date)
);
alter table private.roadmap_plus_detox_logs enable row level security;
revoke all on private.roadmap_plus_detox_logs from public, anon, authenticated, service_role;

create function public.save_my_roadmap_plus_detox_log(p_date date, p_completed boolean)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if p_date is null or not isfinite(p_date) or p_date>(statement_timestamp() at time zone 'UTC')::date
    or p_completed is null then
    raise exception 'A valid date and completion value are required' using errcode='22023';
  end if;
  insert into private.roadmap_plus_detox_logs(contact_id,log_date,completed)
  values(private.wave2_my_client_contact(),p_date,p_completed)
  on conflict(contact_id,log_date) do update set completed=excluded.completed;
end;
$$;
revoke all on function public.save_my_roadmap_plus_detox_log(date,boolean) from public, anon;
grant execute on function public.save_my_roadmap_plus_detox_log(date,boolean) to authenticated;

-- Compute completed versus scheduled non-negotiables within each configured
-- mission milestone. Earlier milestone days contribute only while elapsed.
create function private.roadmap_plus_mission_adherence(subject uuid, first_day date, last_day date, activated_at timestamptz)
returns numeric language plpgsql stable set search_path=''
as $$
declare adherence numeric;
begin
  if to_regclass('private.health_mission_checkins') is null
    or to_regclass('private.health_mission_milestones') is null
    or to_regclass('private.health_mission_habits') is null
    or to_regclass('private.health_missions') is null then return null; end if;
  execute $query$
    select avg(case when checkin.completed then 1.0 else -1.0 end)
    from private.health_missions mission
    join private.health_mission_milestones milestone on milestone.mission_id=mission.id
    join private.health_mission_habits habit on habit.mission_id=mission.id and habit.end_day=milestone.end_day
    cross join lateral generate_series(
      greatest(mission.starts_on+milestone.end_day-10,$2)::timestamp,
      least(mission.starts_on+milestone.end_day-1,$3)::timestamp,interval '1 day'
    ) as calendar(day)
    left join private.health_mission_checkins checkin on checkin.habit_id=habit.id and checkin.checkin_date=calendar.day::date and checkin.updated_at >= $4
    where mission.contact_id=$1 and (checkin.habit_id is not null or calendar.day::date<$3)
  $query$ into adherence using subject,first_day,last_day,activated_at;
  return adherence;
end;
$$;

create function private.recalculate_roadmap_plus_score(subject uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare
  anchor private.roadmap_plus_score_anchors;
  saved_at timestamptz := statement_timestamp();
  day_utc date := (saved_at at time zone 'UTC')::date;
  first_day date;
  started_at timestamptz;
  eligible_from timestamptz;
  mission numeric;
  checkins numeric;
  habits numeric;
  streak numeric;
  nutrition numeric;
  detox numeric;
  workouts numeric;
  measurements numeric;
  adjustment numeric;
  result numeric;
begin
  if subject is null then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('roadmap-plus:'||subject::text,0));
  select candidate.* into anchor
  from private.roadmap_plus_score_anchors candidate
  join private.vitality_roadmap_versions roadmap on roadmap.id=candidate.roadmap_version_id
    and roadmap.contact_id=candidate.contact_id and roadmap.state='released' and roadmap.released_at<=saved_at
  where candidate.contact_id=subject and candidate.approved_at<=saved_at
  order by candidate.approved_at desc,candidate.id limit 1;
  if not found then return; end if;
  select min(receipt.started_at) into started_at
  from private.roadmap_plus_client_starts receipt
  join public.client_access access on access.contact_id=receipt.contact_id
    and access.membership_id=receipt.membership_id and access.user_id=receipt.user_id
    and access.status='active' and not access.needs_onboarding_claim
  join public.client_memberships membership on membership.id=access.membership_id
    and membership.primary_contact_id=access.contact_id and membership.status='active'
  join public.contacts person on person.id=receipt.contact_id and person.lifecycle_stage='client'
  where receipt.contact_id=subject and receipt.started_at<=saved_at
    and exists(select 1 from public.contact_tags tag where tag.contact_id=subject and tag.tag='client');

  if started_at is null then return; end if;
  eligible_from := greatest(started_at,anchor.approved_at);
  first_day := greatest(day_utc-6,(eligible_from at time zone 'UTC')::date);

  mission := private.roadmap_plus_mission_adherence(subject,first_day,day_utc,eligible_from);
  select case when count(*)>0 then avg(case when submitted_at is not null and status in ('submitted','reviewed')
    then 1.0 when (created_at at time zone 'UTC')::date<day_utc then -1.0 else 0.0 end) end into checkins
  from public.client_checkins
  where contact_id=subject and coalesce(submitted_at,created_at)>=eligible_from
    and (coalesce(submitted_at,created_at) at time zone 'UTC')::date between first_day and day_utc;

  with scheduled as (
    select calendar.day::date as day,
      bool_and(coalesce(checkin.value,0)>=habit.target_per_period) as complete,count(*) as due,
      count(*) filter (where checkin.value>=habit.target_per_period) as done
    from public.client_habits habit
    cross join lateral generate_series(greatest(habit.starts_on,first_day)::timestamp,
      least(coalesce(habit.ends_on,day_utc),day_utc)::timestamp,interval '1 day') calendar(day)
    left join public.habit_checkins checkin on checkin.contact_id=subject
      and checkin.habit_id=habit.id and checkin.checkin_date=calendar.day::date and checkin.created_at>=eligible_from
    where habit.contact_id=subject and (habit.status='active' or checkin.habit_id is not null)
      and (habit.frequency='daily' or checkin.habit_id is not null)
      and (calendar.day::date<day_utc or checkin.habit_id is not null)
    group by calendar.day::date
  )
  select 2.0*sum(done)/nullif(sum(due),0)-1,
    (select count(*)::numeric from scheduled where complete
      and day>coalesce((select max(day) from scheduled where not complete),first_day-1))/7
  into habits,streak from scheduled;
  if habits is not null then habits := (habits*3+coalesce(streak,0))/4; end if;

  -- The fixed window gives each logged day credit. A gap adds zero.
  select count(*)::numeric/7 into nutrition
  from (
    select log_date from public.nutrition_logs where contact_id=subject and created_at>=eligible_from and log_date between first_day and day_utc
    union
    select log_date from public.nutrition_diary_items where contact_id=subject and created_at>=eligible_from and log_date between first_day and day_utc
  ) logged;

  select coalesce(sum(case when completed then 1 else -1 end),0)::numeric/7 into detox
  from private.roadmap_plus_detox_logs where contact_id=subject and created_at>=eligible_from and log_date between first_day and day_utc;

  with due as (
    select assignment.scheduled_date as day
    from public.client_workout_assignments assignment where assignment.contact_id=subject
      and assignment.status<>'cancelled' and assignment.scheduled_date between first_day and day_utc
  ), logged as (
    select distinct (completed_at at time zone 'UTC')::date as day
    from public.workout_completions where contact_id=subject
      and completed_at between eligible_from and saved_at and (completed_at at time zone 'UTC')::date between first_day and day_utc
    union
    select scheduled_date from public.client_workout_assignments where contact_id=subject
      and status='completed' and updated_at>=eligible_from and scheduled_date between first_day and day_utc
  ), active_days as (select day from due union select day from logged)
  select avg(case when logged.day is not null then 1.0 else -1.0 end) into workouts
  from active_days left join logged using(day) where logged.day is not null or active_days.day<day_utc;

  -- Measurements move toward or away from a same-unit personal target.
  -- Missing targets and incomparable readings contribute no points.
  with latest as (
    select distinct on (entry.metric_key) entry.metric_key,entry.value_numeric,metric.unit
    from public.progress_entries entry join public.progress_metric_catalog metric using(metric_key)
    where entry.contact_id=subject and entry.recorded_at between eligible_from and saved_at and entry.created_at>=eligible_from
      and (entry.recorded_at at time zone 'UTC')::date between first_day and day_utc
      and entry.value_numeric between -100000000 and 100000000
    order by entry.metric_key,entry.recorded_at desc,entry.id desc
  )
  select avg(greatest(-1,least(1,
    (abs(goal.baseline_value-goal.target_value)-abs(latest.value_numeric-goal.target_value))
      / greatest(abs(goal.baseline_value-goal.target_value),1)
  ))) into measurements
  from latest
  join lateral (
    select target_value,baseline_value from public.client_goals goal
    where goal.contact_id=subject and goal.scope='individual' and goal.goal_key=latest.metric_key
      and goal.status in ('active','completed') and goal.target_unit=latest.unit
      and goal.target_value between -100000000 and 100000000
      and goal.baseline_value between -100000000 and 100000000
    order by goal.status='active' desc,goal.created_at desc,goal.id limit 1
  ) goal on true;

  -- Preview defaults use descending rank points. Persist signed factors and
  -- the bounded adjustment separately from the approved anchor.
  adjustment := 7*coalesce(mission,0)+6*coalesce(habits,0)+5*nutrition
    +4*detox+3*coalesce(workouts,0)+2*coalesce(measurements,0)+coalesce(checkins,0);
  result := round(greatest(0,least(100,anchor.base_score+adjustment)),2);
  insert into private.roadmap_plus_daily_scores as daily(anchor_id,day,base_score,daily_adjustment,score,factors,calculated_at)
  values(anchor.id,day_utc,anchor.base_score,result-anchor.base_score,result,
    jsonb_build_object('mission_adherence',mission,'habits_and_streak',habits,
      'nutrition_logging',nutrition,'detox_logging',detox,'workout_logging',workouts,
      'progress_measurements',measurements,'checkins',checkins),saved_at)
  on conflict(anchor_id,day) do update set
    base_score=excluded.base_score,daily_adjustment=excluded.daily_adjustment,score=excluded.score,
    factors=excluded.factors,calculated_at=excluded.calculated_at;
end;
$$;

create function private.refresh_roadmap_plus_after_save() returns trigger
language plpgsql security definer set search_path=''
as $$
declare
  old_row jsonb;
  new_row jsonb;
  subjects uuid[];
  subject uuid;
begin
  if tg_op<>'INSERT' then old_row:=to_jsonb(old); end if;
  if tg_op<>'DELETE' then new_row:=to_jsonb(new); end if;
  if tg_table_name in ('health_mission_habits','health_mission_milestones') then
    select array_agg(distinct mission.contact_id) into subjects from private.health_missions mission
    where mission.id in ((old_row->>'mission_id')::uuid,(new_row->>'mission_id')::uuid);
  elsif tg_table_name='health_mission_checkins' then
    select array_agg(distinct mission.contact_id) into subjects
    from private.health_mission_habits habit join private.health_missions mission on mission.id=habit.mission_id
    where habit.id in ((old_row->>'habit_id')::uuid,(new_row->>'habit_id')::uuid);
  else
    subjects := array[(old_row->>'contact_id')::uuid,(new_row->>'contact_id')::uuid];
  end if;
  for subject in select distinct id from unnest(subjects) ids(id) where id is not null order by id loop
    perform private.recalculate_roadmap_plus_score(subject);
  end loop;
  return null;
end;
$$;

create function private.install_roadmap_plus_score_triggers()
returns void language plpgsql set search_path=''
as $$
declare target text;
declare relation regclass;
begin
  foreach target in array array['private.roadmap_plus_score_anchors','public.habit_checkins','public.client_habits',
    'public.progress_entries','public.client_goals','public.nutrition_logs','public.nutrition_diary_items',
    'private.roadmap_plus_detox_logs',
    'public.workout_completions','public.client_workout_assignments','public.client_checkins',
    'private.health_mission_checkins','private.health_missions','private.health_mission_habits','private.health_mission_milestones']
  loop
    relation:=to_regclass(target);
    if relation is null then
      if target like 'private.health_mission%' then continue; end if;
      raise exception 'Missing Health Score input table: %',target;
    end if;
    if not exists(select 1 from pg_trigger where tgrelid=relation and tgname='refresh_roadmap_plus_score') then
      execute format('create trigger refresh_roadmap_plus_score after insert or update or delete on %s for each row execute function private.refresh_roadmap_plus_after_save()',relation);
    end if;
  end loop;
end;
$$;
select private.install_roadmap_plus_score_triggers();
revoke all on function private.roadmap_plus_mission_adherence(uuid,date,date,timestamptz),
  private.recalculate_roadmap_plus_score(uuid), private.refresh_roadmap_plus_after_save(),
  private.install_roadmap_plus_score_triggers()
  from public, anon, authenticated, service_role;

commit;
