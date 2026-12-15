begin;

-- One editable contribution per person and challenge day. Keep these distinct
-- from health records, and retain old values if a coach changes the metric.
create table private.challenge_daily_progress (
  enrollment_id uuid not null references public.challenge_enrollments(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  day date not null,
  goal_type text not null,
  metric text not null,
  value numeric not null check (value between 0 and 999999999.99 and value=round(value,2)),
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (enrollment_id,contact_id,day,goal_type,metric)
);
create index challenge_daily_contact on private.challenge_daily_progress(contact_id);
alter table private.challenge_daily_progress enable row level security;
revoke all on private.challenge_daily_progress from public,anon,authenticated,service_role;

-- Keep the existing trigger for progress_entries. Both automatic sync and
-- corrections must compute the same total, including challenge-only entries.
create or replace function private.recalculate_challenge_enrollment(p_enrollment_id uuid)
returns void language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  e public.challenge_enrollments;
  c public.wellness_challenges;
  total numeric;
  percentage integer;
  points integer;
begin
  select * into e from public.challenge_enrollments where id=p_enrollment_id for update;
  if not found or e.status not in ('active','completed') then return; end if;
  select * into strict c from public.wellness_challenges where id=e.challenge_id;

  with participants as (
    select e.contact_id as contact_id where e.scope='individual'
    union
    select hm.contact_id from public.household_members hm
    where e.scope='household' and hm.household_id=e.household_id and hm.status='active'
  ), entries as (
    select p.value_numeric as value,p.recorded_at from public.progress_entries p
    join participants m using (contact_id)
    where c.goal_type='metric' and p.metric_key=c.target_key
      and p.recorded_at::date between c.starts_on and c.ends_on
    union all
    select d.value,d.recorded_at from private.challenge_daily_progress d
    join participants m using (contact_id)
    where d.enrollment_id=e.id and d.day between c.starts_on and c.ends_on
      and d.goal_type=c.goal_type and d.metric=case when c.goal_type='metric' then c.target_key else '' end
  )
  select coalesce(case c.aggregation
    when 'sum' then sum(value)
    when 'count' then count(*)::numeric
    when 'average' then avg(value)
    when 'latest' then (select value from entries where value is not null order by recorded_at desc limit 1)
  end,0) into total from entries;

  percentage:=case when c.target_value>0 then least(100,greatest(0,round(100*total/c.target_value)))::int else 0 end;
  points:=round(c.points_available::numeric*percentage/100)::int;
  update public.challenge_enrollments set
    current_value=total,completion_percent=percentage,points_earned=points,
    status=case when percentage=100 then 'completed' else 'active' end,
    completed_at=case when percentage=100 then coalesce(completed_at,now()) end,
    updated_at=clock_timestamp()
  where id=e.id;
  if percentage=100 and e.status<>'completed' then
    insert into public.challenge_activity(enrollment_id,contact_id,activity_type,resulting_value,points_delta,source_type)
    values (e.id,e.contact_id,'challenge_completed',total,greatest(0,c.points_available-e.points_earned),'progress_engine');
  end if;
end $$;
revoke all on function private.recalculate_challenge_enrollment(uuid) from public,anon,authenticated,service_role;

-- Definition writes continue through existing learning.manage RLS. Refresh
-- assigned totals atomically, including when a changed date excludes an entry.
create function private.refresh_challenge_totals()
returns trigger language plpgsql security definer set search_path='' as $$
declare enrollment uuid;
begin
  for enrollment in select id from public.challenge_enrollments
    where challenge_id=new.id and status in ('active','completed') order by id
  loop
    perform private.recalculate_challenge_enrollment(enrollment);
  end loop;
  return new;
end $$;
revoke all on function private.refresh_challenge_totals() from public,anon,authenticated,service_role;
create trigger refresh_challenge_totals after update on public.wellness_challenges
for each row when ((old.starts_on,old.ends_on,old.target_value,old.goal_type,old.target_key,old.aggregation,old.points_available)
  is distinct from (new.starts_on,new.ends_on,new.target_value,new.goal_type,new.target_key,new.aggregation,new.points_available))
execute function private.refresh_challenge_totals();

-- The existing invoker enrollment command calls a private recalc function.
-- Do not expose that helper. Delegate only for staff who manage this contact.
create function private.enroll_managed_challenge(p_challenge_id uuid,p_contact_id uuid,p_scope text)
returns uuid language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or private.habit_staff_access(p_contact_id,true,true) is not true
    or not exists(select from public.client_access ca where ca.contact_id=p_contact_id and ca.status='active')
    then raise insufficient_privilege; end if;
  return public.enroll_client_in_challenge(p_challenge_id,p_contact_id,p_scope);
end $$;
create function public.enroll_managed_challenge(p_challenge_id uuid,p_contact_id uuid,p_scope text)
returns uuid language sql security invoker set search_path='' as $$
  select private.enroll_managed_challenge(p_challenge_id,p_contact_id,p_scope);
$$;

create function private.challenge_member_access(cid uuid)
returns boolean language sql stable set search_path='' as $$
  select private.habit_member_access(cid);
$$;
revoke all on function private.challenge_member_access(uuid) from public,anon,authenticated,service_role;

-- Restrict both reads and writes to the actor's active enrollment. For a
-- household, expose only the shared total and the caller's own contribution.
create function private.member_challenges(p_enrollment uuid,p_value numeric,p_day date,
  p_revision timestamptz,p_definition timestamptz,p_actor uuid)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  actor uuid:=auth.uid();
  today date:=statement_timestamp()::date;
  a public.client_access;
  e public.challenge_enrollments;
  c public.wellness_challenges;
  can_edit boolean;
begin
  if actor is null then raise insufficient_privilege; end if;
  select * into a from public.client_access ca where ca.user_id=actor and ca.status='active'
    and not ca.needs_onboarding_claim and private.challenge_member_access(ca.contact_id);
  if not found then raise insufficient_privilege; end if;
  if not exists(select from public.household_members hm where hm.household_id=a.household_id
      and hm.contact_id=a.contact_id and hm.status='active') then a.household_id:=null; end if;

  if p_value is not null then
    if p_actor is distinct from actor then raise insufficient_privilege; end if;
    if p_value not between 0 and 999999999.99 or p_value<>round(p_value,2) then raise invalid_parameter_value; end if;
    select ce.* into e from public.challenge_enrollments ce
      where ce.id=p_enrollment and ce.status in ('active','completed') and
        ((ce.scope='individual' and ce.contact_id=a.contact_id and (ce.membership_id is null or ce.membership_id=a.membership_id))
         or (ce.scope='household' and ce.household_id=a.household_id)) for update;
    if not found then raise insufficient_privilege; end if;
    select * into strict c from public.wellness_challenges where id=e.challenge_id;
    if c.status not in ('published','active') or today not between c.starts_on and c.ends_on
      then raise insufficient_privilege; end if;
    if p_day is distinct from today or p_revision is distinct from e.updated_at or p_definition is distinct from c.updated_at
      then raise exception 'Reload this challenge before saving' using errcode='40001'; end if;
    insert into private.challenge_daily_progress(enrollment_id,contact_id,day,goal_type,metric,value)
      values(e.id,a.contact_id,today,c.goal_type,case when c.goal_type='metric' then c.target_key else '' end,p_value)
      on conflict(enrollment_id,contact_id,day,goal_type,metric) do update set value=excluded.value,recorded_at=excluded.recorded_at;
    perform private.recalculate_challenge_enrollment(e.id);
  elsif p_day is not null or p_revision is not null or p_definition is not null or p_actor is not null then
    raise invalid_parameter_value;
  end if;

  can_edit:=private.active_staff_session() and private.staff_has_permission(actor,'learning.manage');
  return coalesce((select jsonb_agg(jsonb_build_object(
    'enrollment_id',ce.id,'challenge_id',wc.id,'title',wc.title,'description',wc.description,
    'starts_on',wc.starts_on,'ends_on',wc.ends_on,'goal_type',wc.goal_type,'target_key',wc.target_key,
    'target_value',wc.target_value,'unit',wc.unit,'aggregation',wc.aggregation,'current_value',ce.current_value,
    'completion_percent',ce.completion_percent,'enrollment_status',ce.status,'revision',ce.updated_at,
    'definition',wc.updated_at,'day',today,'actor',actor,'entry',d.value,'can_edit',can_edit,
    'can_record',ce.status in ('active','completed') and wc.status in ('published','active') and today between wc.starts_on and wc.ends_on
  ) order by ce.status='active' desc,wc.ends_on,ce.id)
  from public.challenge_enrollments ce join public.wellness_challenges wc on wc.id=ce.challenge_id
  left join private.challenge_daily_progress d on d.enrollment_id=ce.id and d.contact_id=a.contact_id
    and d.day=today and d.goal_type=wc.goal_type and d.metric=case when wc.goal_type='metric' then wc.target_key else '' end
  where (p_enrollment is null or ce.id=p_enrollment) and ce.status in ('active','completed','paused')
    and wc.status in ('published','active','completed') and
    ((ce.scope='individual' and ce.contact_id=a.contact_id and (ce.membership_id is null or ce.membership_id=a.membership_id))
     or (ce.scope='household' and ce.household_id=a.household_id))), '[]'::jsonb);
end $$;
create function public.member_challenges(p_enrollment uuid default null,p_value numeric default null,p_day date default null,
  p_revision timestamptz default null,p_definition timestamptz default null,p_actor uuid default null)
returns jsonb language sql security invoker set search_path='' as $$
  select private.member_challenges(p_enrollment,p_value,p_day,p_revision,p_definition,p_actor);
$$;
revoke all on function private.member_challenges(uuid,numeric,date,timestamptz,timestamptz,uuid),
  public.member_challenges(uuid,numeric,date,timestamptz,timestamptz,uuid),
  private.enroll_managed_challenge(uuid,uuid,text),public.enroll_managed_challenge(uuid,uuid,text)
  from public,anon,authenticated,service_role;
grant execute on function private.member_challenges(uuid,numeric,date,timestamptz,timestamptz,uuid),
  public.member_challenges(uuid,numeric,date,timestamptz,timestamptz,uuid),
  private.enroll_managed_challenge(uuid,uuid,text),public.enroll_managed_challenge(uuid,uuid,text)
  to authenticated;
notify pgrst, 'reload schema';
commit;
