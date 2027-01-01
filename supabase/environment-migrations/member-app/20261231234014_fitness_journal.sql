-- Member app track. Requires browser_local_day, bowel_logging (assigned
-- private-health access), the published catalog and the achievement system.
begin;

create function private.fitness_member()
returns table (contact_id uuid, membership_id uuid)
language sql stable security definer set search_path = '' as $$
  select ca.contact_id, ca.membership_id
  from public.client_access ca
  join public.client_memberships m on m.id = ca.membership_id and m.primary_contact_id = ca.contact_id
  left join public.journey_enrollment_activations a on a.id = m.activation_id and a.contact_id = ca.contact_id
  where ca.user_id = (select auth.uid()) and ca.status = 'active' and not ca.needs_onboarding_claim
    and m.status = 'active' and (select public.member_paid_access_allowed())
    and case when m.activation_id is not null
      then a.access_status = 'active' and private.enrollment_gates_complete(a)
      else exists (select from public.contact_tags t where t.contact_id = ca.contact_id and t.tag = 'client')
    end
    and exists (select from public.membership_entitlements e where e.membership_id = m.id
      and e.status = 'active' and e.entitlement_key in ('fitness_plans', 'tracking'))
  order by ca.created_at desc, ca.contact_id limit 1;
$$;

-- A saved item references the shared exercise. Only a manual entry carries
-- its own definition. It never appears in another person's catalog.
create table private.saved_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id uuid references public.exercise_catalog(id) on delete cascade,
  name text check (length(name) between 1 and 80 and name ~ '[^[:space:]]'),
  category text check (category in ('strength','cardio','mobility','walking','recovery','other')),
  metric text check (metric in ('reps','weight','duration')),
  created_at timestamptz not null default now(),
  unique(user_id, exercise_id),
  check (case when exercise_id is null then name is not null and category is not null and metric is not null
              else name is null and category is null and metric is null end)
);
create index saved_exercise_source on private.saved_exercises(exercise_id);
create unique index saved_exercise_custom on private.saved_exercises(user_id, lower(name)) where exercise_id is null;
alter table private.saved_exercises enable row level security;
revoke all on private.saved_exercises from public, anon, authenticated, service_role;
create policy saved_exercise_owner on private.saved_exercises as restrictive to authenticated
  using (user_id = (select auth.uid())) with check (false);

create function private.fitness_library_access()
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and (
    exists (select from private.fitness_member())
    or (private.active_staff_session() and (private.staff_has_permission(auth.uid(),'coaching.view')
      or private.staff_has_permission(auth.uid(),'learning.manage'))));
$$;

create function private.saved_exercise_rows(p_saved uuid default null)
returns setof jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',coalesce(e.id,s.id), 'name',coalesce(e.name,s.name),
    'methodology_id',e.methodology_id, 'category',coalesce(e.category,s.category),
    'equipment',coalesce(e.equipment,'[]'::jsonb), 'tags',coalesce(e.tags,jsonb_build_array('log:' || s.metric)),
    'exercise_provider',e.exercise_provider, 'primary_muscle_group',e.primary_muscle_group,
    'movement_type',e.movement_type)
  from private.saved_exercises s
  left join public.exercise_catalog e on s.exercise_id = e.id
  where s.user_id = (select auth.uid()) and (select private.fitness_library_access())
    and (s.exercise_id is null or e.status = 'published') and (p_saved is null or s.id = p_saved)
  order by s.created_at desc, s.id;
$$;

create function public.get_my_saved_exercises()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(item), '[]'::jsonb) from private.saved_exercise_rows() item;
$$;

create function private.save_my_exercise(p_item jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  saved uuid;
  label text := btrim(p_item->>'name');
begin
  if private.fitness_library_access() is not true then raise insufficient_privilege; end if;
  if jsonb_typeof(p_item) is distinct from 'object' then raise invalid_parameter_value; end if;
  if p_item ? 'exercise_id' and (p_item - 'exercise_id') = '{}'::jsonb then
    insert into private.saved_exercises(user_id,exercise_id)
      select auth.uid(), e.id from public.exercise_catalog e
      where e.id = (p_item->>'exercise_id')::uuid and e.status = 'published'
      on conflict(user_id,exercise_id) do update set exercise_id = excluded.exercise_id
      returning id into saved;
    if saved is null then raise invalid_parameter_value; end if;
  elsif (p_item - array['name','category','metric']) = '{}'::jsonb and jsonb_typeof(p_item->'name') = 'string'
    and length(label) between 1 and 80 and label ~ '[^[:space:]]' and label !~ '[[:cntrl:]]'
    and p_item->>'category' in ('strength','cardio','walking','mobility','recovery','other')
    and p_item->>'metric' in ('reps','weight','duration') then
    insert into private.saved_exercises(user_id,name,category,metric)
      values (auth.uid(),label,p_item->>'category',p_item->>'metric')
      on conflict(user_id,lower(name)) where exercise_id is null
      do update set category = excluded.category, metric = excluded.metric returning id into saved;
  else
    raise invalid_parameter_value;
  end if;
  return (select item from private.saved_exercise_rows(saved) item);
end $$;

create function public.save_my_exercise(p_item jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.save_my_exercise(p_item);
$$;

-- Store the performed sets in order. Name snapshots keep old logs readable
-- if a coach renames or archives an exercise. A retry key belongs to one user.
create table public.fitness_log (
  created_by uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  membership_id uuid references public.client_memberships(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  log_date date not null,
  kind text not null check (kind in ('workout','activity')),
  title text not null check (length(title) between 1 and 80 and title ~ '[^[:space:]]'),
  duration_minutes integer,
  exercises jsonb not null default '[]',
  primary key(created_by,id),
  check (jsonb_typeof(exercises) = 'array' and
    case when kind = 'activity' then duration_minutes is not null and duration_minutes between 1 and 1440
      and exercises = '[]'::jsonb
    else duration_minutes is null and jsonb_array_length(exercises) between 1 and 30 end)
);
create index fitness_log_history on public.fitness_log(contact_id,created_at desc,id);
create index fitness_log_membership on public.fitness_log(membership_id);
alter table public.fitness_log enable row level security;
revoke all on public.fitness_log from public, anon, authenticated, service_role;
grant select on public.fitness_log to authenticated;
create policy fitness_read on public.fitness_log for select to authenticated using (true);
create policy fitness_scope on public.fitness_log as restrictive to authenticated using (
  (created_by = (select auth.uid()) and contact_id = (select contact_id from private.fitness_member()))
  or private.bowel_coach(contact_id)
) with check (false);
create policy fitness_no_delete on public.fitness_log as restrictive for delete to authenticated using (false);

create function private.fitness_page(p_contact_id uuid, p_offset integer, p_mine boolean)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_offset is null or p_offset < 0 then raise invalid_parameter_value; end if;
  return (
    with page as (
      select id, log_date, kind, title, duration_minutes, exercises, created_at
      from public.fitness_log
      where contact_id = p_contact_id and (not p_mine or created_by = (select auth.uid()))
      order by created_at desc, id limit 21 offset p_offset
    )
    select jsonb_build_object('items', coalesce(jsonb_agg(to_jsonb(p) - 'created_at'
      order by created_at desc, id),'[]'::jsonb), 'has_more',(select count(*) > 20 from page))
    from (select * from page order by created_at desc, id limit 20) p
  );
end $$;

create function public.get_my_fitness_log(p_offset integer default 0)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  subject uuid := (select contact_id from private.fitness_member());
begin
  if subject is null then raise insufficient_privilege; end if;
  return private.fitness_page(subject,p_offset,true);
end $$;

create function public.coach_get_fitness_log(p_contact_id uuid, p_offset integer default 0)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  if private.bowel_coach(p_contact_id) is not true then raise insufficient_privilege; end if;
  return private.fitness_page(p_contact_id,p_offset,false);
end $$;

-- Count one credit per session even if a member recorded different loads
-- for the same movement. Keep assigned templates under their existing RLS.
create function public.get_my_fitness_ranks()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  subject uuid := (select contact_id from private.fitness_member());
begin
  if subject is null then raise insufficient_privilege; end if;
  return (
    with personal as (
      select id, title, exercises, created_at from public.fitness_log
      where contact_id = subject and created_by = (select auth.uid()) and kind = 'workout'
    ), assigned as (
      select a.id, w.id as template_id, w.title, a.updated_at
      from public.client_workout_assignments a
      join public.workout_templates w on w.id = a.workout_id
      where a.contact_id = subject and a.status = 'completed' and w.status = 'published'
    ), credits(kind, identity_key, name, session_id, recorded) as (
      select 'workout', 'own:' || lower(regexp_replace(title,'[[:space:]]+',' ','g')), title, id, created_at from personal
      union all
      select 'exercise', x->>'exercise_id', x->>'name', id, created_at
        from personal cross join lateral jsonb_array_elements(exercises) x
      union all
      select 'workout', 'assigned:' || template_id::text, title, id, updated_at from assigned
      union all
      select 'exercise', e.id::text, e.name, a.id, a.updated_at
        from assigned a join public.workout_template_exercises link on link.workout_id = a.template_id
        join public.exercise_catalog e on e.id = link.exercise_id and e.status = 'published'
    ), counts as (
      select kind, identity_key, (array_agg(name order by recorded desc))[1] as name,
        count(distinct session_id) as sessions, max(recorded) as recent
      from credits group by kind, identity_key
    )
    select jsonb_build_object(
      'ranks', coalesce((select jsonb_agg(jsonb_build_object(
        'kind',kind,'name',name,'sessions',sessions,
        -- PROVISIONAL. Engineering chose Bronze at 1 session, Silver at 5 and Gold at 10.
        -- Do not release these thresholds until the founders confirm or replace them.
        'tier',case when sessions >= 10 then 'Gold' when sessions >= 5 then 'Silver' else 'Bronze' end
      ) order by recent desc, name, identity_key) from counts),'[]'::jsonb),
      'achievements',coalesce((select jsonb_agg(jsonb_build_object(
        'key',achievement_key,'title',title,'description',description,'unlocked_at',unlocked_at
      ) order by unlocked_at desc, title) from public.my_achievements where contact_id = subject),'[]'::jsonb)
    )
  );
end $$;

-- PROVISIONAL. These medal thresholds are for draft testing only.
-- The founders must confirm or replace them before release.
insert into public.achievement_catalog(achievement_key,title,description,category,icon_key,threshold_value)
values
  ('fitness_first_workout','First workout','You logged your first personal workout.','fitness','medal',1),
  ('fitness_first_activity','First activity','You logged your first walk, sport or other activity.','fitness','medal',1),
  ('fitness_five_workouts','Five workouts','You logged five personal workouts.','fitness','medal',5),
  ('fitness_ten_workouts','Ten workouts','You logged ten personal workouts.','fitness','medal',10);

-- Only the server supplies contact, membership, exercise names, day and
-- achievement keys. The log and its existing achievement receipts commit together.
create function private.record_fitness(p_entry jsonb, p_time_zone text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  subject record;
  actor uuid := auth.uid();
  entry_id uuid := (p_entry->>'id')::uuid;
  entry_kind text := p_entry->>'kind';
  label text := btrim(p_entry->>'title');
  minutes integer;
  row_data jsonb;
  movement uuid;
  exercise_name text;
  performed jsonb := '[]';
  previous public.fitness_log;
  prior_zone text := coalesce(current_setting('rva.browser_zone',true),'');
  today date;
  total integer;
begin
  select * into subject from private.fitness_member();
  if subject.contact_id is null then raise insufficient_privilege; end if;
  if jsonb_typeof(p_entry) is distinct from 'object' or entry_id is null
    or jsonb_typeof(p_entry->'title') is distinct from 'string'
    or length(label) not between 1 and 80 or label !~ '[^[:space:]]' or label ~ '[[:cntrl:]]'
    or octet_length(p_entry::text) > 16000 then raise invalid_parameter_value; end if;
  perform private.use_browser_zone(p_time_zone);
  today := private.browser_day();
  perform set_config('rva.browser_zone',prior_zone,true);

  if entry_kind = 'activity' then
    if (p_entry - array['id','kind','title','duration_minutes']) <> '{}'::jsonb
      or jsonb_typeof(p_entry->'duration_minutes') is distinct from 'number'
      or p_entry->>'duration_minutes' !~ '^[0-9]{1,4}$'
      or (p_entry->>'duration_minutes')::integer not between 1 and 1440 then
      raise invalid_parameter_value;
    end if;
    minutes := (p_entry->>'duration_minutes')::integer;
  elsif entry_kind = 'workout' then
    if (p_entry - array['id','kind','title','exercises']) <> '{}'::jsonb
      or jsonb_typeof(p_entry->'exercises') is distinct from 'array'
      or jsonb_array_length(p_entry->'exercises') not between 1 and 30 then
      raise invalid_parameter_value;
    end if;
    for row_data in select value from jsonb_array_elements(p_entry->'exercises') loop
      if jsonb_typeof(row_data) <> 'object'
        or (row_data - array['exercise_id','sets','reps','weight_lb','duration_seconds']) <> '{}'::jsonb
        or jsonb_typeof(row_data->'sets') is distinct from 'number'
        or row_data->>'sets' !~ '^[0-9]{1,3}$'
        or (row_data->>'sets')::integer not between 1 and 100 then raise invalid_parameter_value; end if;
      if row_data ? 'duration_seconds' then
        if row_data ?| array['reps','weight_lb']
          or jsonb_typeof(row_data->'duration_seconds') <> 'number'
          or row_data->>'duration_seconds' !~ '^[0-9]{1,5}$'
          or (row_data->>'duration_seconds')::integer not between 1 and 86400 then
          raise invalid_parameter_value;
        end if;
      else
        if jsonb_typeof(row_data->'reps') is distinct from 'number'
          or row_data->>'reps' !~ '^[0-9]{1,4}$' or (row_data->>'reps')::integer not between 1 and 1000
          or (row_data ? 'weight_lb' and (jsonb_typeof(row_data->'weight_lb') <> 'number'
            or (row_data->>'weight_lb')::numeric not between 0.01 and 3000
            or scale((row_data->>'weight_lb')::numeric) > 2)) then raise invalid_parameter_value; end if;
      end if;
      movement := (row_data->>'exercise_id')::uuid;
      select name into exercise_name from public.exercise_catalog where id = movement and status = 'published';
      if not found then
        select name into exercise_name from private.saved_exercises
        where id = movement and user_id = actor and exercise_id is null;
      end if;
      if exercise_name is null then raise invalid_parameter_value; end if;
      performed := performed || jsonb_build_array(row_data || jsonb_build_object('name',exercise_name,'exercise_id',movement));
    end loop;
  else
    raise invalid_parameter_value;
  end if;

  -- Serialize concurrent saves so this member cannot miss a milestone.
  perform 1 from public.client_access where contact_id = subject.contact_id and user_id = actor for update;
  if not found then raise insufficient_privilege; end if;
  insert into public.fitness_log(created_by,id,contact_id,membership_id,log_date,kind,title,duration_minutes,exercises)
  values (actor,entry_id,subject.contact_id,subject.membership_id,today,entry_kind,label,minutes,performed)
  on conflict (created_by,id) do nothing;
  if not found then
    select * into previous from public.fitness_log where created_by = actor and id = entry_id;
    if (previous.contact_id,previous.kind,previous.title,previous.duration_minutes,previous.exercises)
      is distinct from (subject.contact_id,entry_kind,label,minutes,performed) then
      raise exception 'This entry was already saved with different details' using errcode = '22023';
    end if;
    return entry_id;
  end if;
  select count(*) into total from public.fitness_log
    where contact_id = subject.contact_id and created_by = actor and kind = entry_kind;
  insert into public.member_achievements(contact_id,membership_id,achievement_key,source_type,source_id)
    select subject.contact_id,subject.membership_id,ac.achievement_key,'fitness_log',entry_id
    from public.achievement_catalog ac
    where ac.active and ac.threshold_value <= total and
      case when entry_kind = 'activity' then ac.achievement_key = 'fitness_first_activity'
      else ac.achievement_key in ('fitness_first_workout','fitness_five_workouts','fitness_ten_workouts') end
    on conflict (contact_id,achievement_key) do nothing;
  return entry_id;
end $$;

create function public.record_my_fitness(p_entry jsonb, p_time_zone text)
returns uuid language sql security invoker set search_path = '' as $$
  select private.record_fitness(p_entry,p_time_zone);
$$;

revoke all on function private.fitness_library_access() from public,anon,authenticated,service_role;
revoke all on function private.fitness_member(), private.saved_exercise_rows(uuid), private.save_my_exercise(jsonb),
  private.fitness_page(uuid,integer,boolean), private.record_fitness(jsonb,text), public.get_my_saved_exercises(),
  public.save_my_exercise(jsonb), public.get_my_fitness_log(integer), public.coach_get_fitness_log(uuid,integer),
  public.get_my_fitness_ranks(), public.record_my_fitness(jsonb,text) from public,anon,authenticated,service_role;
grant execute on function private.fitness_member(), private.saved_exercise_rows(uuid), private.save_my_exercise(jsonb),
  private.fitness_page(uuid,integer,boolean), private.record_fitness(jsonb,text), public.get_my_saved_exercises(),
  public.save_my_exercise(jsonb), public.get_my_fitness_log(integer), public.coach_get_fitness_log(uuid,integer),
  public.get_my_fitness_ranks(), public.record_my_fitness(jsonb,text) to authenticated;
notify pgrst, 'reload schema';
commit;
