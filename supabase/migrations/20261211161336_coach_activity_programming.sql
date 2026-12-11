-- Client-selected writes and reads run with the signed-in coach's permissions.
create or replace function public.get_coach_activity_programming(p_contact_id uuid, p_area text)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  membership uuid;
  items jsonb;
  templates jsonb;
begin
  if not coalesce(private.habit_staff_access(p_contact_id, true, false), false) then
    raise exception 'Coaching access unavailable' using errcode = '42501';
  end if;
  select a.membership_id into membership from public.client_access a
  where a.contact_id = p_contact_id and a.user_id is not null and a.status = 'active'
    and not a.needs_onboarding_claim;
  if membership is null then
    raise exception 'An active client membership is required' using errcode = '22023';
  end if;
  if p_area = 'habits' then
    select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'title',h.title,'frequency',h.frequency,
      'target',h.target_per_period,'unit',h.unit,'starts_on',h.starts_on) order by h.created_at desc,h.id),'[]')
      into items from public.client_habits h where h.contact_id = p_contact_id and h.status = 'active';
    return jsonb_build_object('membership_id',membership,'items',items);
  end if;
  if p_area is distinct from 'workouts' then
    raise exception 'Unknown programming area' using errcode = '22023';
  end if;
  if not exists(select from public.membership_entitlements e where e.membership_id = membership
    and e.entitlement_key in ('fitness_plans','tracking') and e.status = 'active') then
    raise exception 'The client has no active workout access' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',w.id,'title',w.title)
    order by w.title,w.id),'[]') into templates from public.workout_templates w where w.status = 'published';
  select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'title',w.title,'date',a.scheduled_date,'notes',a.notes)
    order by a.scheduled_date,a.id),'[]') into items
  from public.client_workout_assignments a
  join public.client_fitness_plans f on f.id = a.fitness_plan_id and f.contact_id=a.contact_id and f.status='active'
  join public.workout_templates w on w.id = a.workout_id and w.status = 'published'
  where a.contact_id = p_contact_id and a.status='assigned';
  return jsonb_build_object('membership_id',membership,'items',items,'templates',templates);
end;
$$;

create or replace function public.schedule_coach_client_workout(
  p_contact_id uuid, p_workout_id uuid, p_scheduled_date date, p_assignment_id uuid, p_notes text default null
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  membership uuid;
  plan uuid;
  instructions text := nullif(btrim(p_notes),'');
  existing public.client_workout_assignments%rowtype;
begin
  if actor is null or not coalesce(private.habit_staff_access(p_contact_id, true, false), false) then
    raise exception 'Coaching access unavailable' using errcode='42501';
  end if;
  if p_assignment_id is null or p_scheduled_date is null or not isfinite(p_scheduled_date) then
    raise exception 'Choose a workout and a valid date' using errcode='22023';
  end if;
  if length(instructions) > 3000 then
    raise exception 'Use at most 3,000 characters for workout instructions' using errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('coach-workout:' || p_contact_id::text,0));
  select a.membership_id into membership from public.client_access a
  where a.contact_id=p_contact_id and a.user_id is not null and a.status='active'
    and not a.needs_onboarding_claim and exists(select from public.membership_entitlements e
      where e.membership_id=a.membership_id and e.entitlement_key in ('fitness_plans','tracking') and e.status='active');
  if membership is null then
    raise exception 'The client has no active workout access' using errcode='22023';
  end if;
  select * into existing from public.client_workout_assignments a
    where a.id=p_assignment_id and a.contact_id=p_contact_id;
  if found then
    if existing.assigned_by=actor and existing.workout_id=p_workout_id and existing.scheduled_date=p_scheduled_date
      and existing.notes is not distinct from instructions then
      return existing.id;
    end if;
    raise exception 'Assignment request already used' using errcode='22023';
  end if;
  if not exists(select from public.workout_templates w where w.id=p_workout_id and w.status='published') then
    raise exception 'Published workout unavailable' using errcode='22023';
  end if;
  select f.id into plan from public.client_fitness_plans f
  where f.contact_id=p_contact_id and f.membership_id=membership and f.status='active'
    and f.program_id is null and f.metadata->>'source'='coach_workout_programming'
  order by f.created_at,f.id limit 1;
  if plan is null then
    insert into public.client_fitness_plans(contact_id,membership_id,assigned_by,title,starts_on,status,metadata)
    values (p_contact_id,membership,actor,'Coach workouts',p_scheduled_date,'active','{"source":"coach_workout_programming"}')
    returning id into plan;
  else
    update public.client_fitness_plans set starts_on=p_scheduled_date
    where id=plan and starts_on>p_scheduled_date;
  end if;
  insert into public.client_workout_assignments(id,fitness_plan_id,contact_id,workout_id,scheduled_date,status,assigned_by,notes)
  values(p_assignment_id,plan,p_contact_id,p_workout_id,p_scheduled_date,'assigned',actor,instructions);
  return p_assignment_id;
end;
$$;

revoke all on function public.get_coach_activity_programming(uuid,text),
  public.schedule_coach_client_workout(uuid,uuid,date,uuid,text) from public,anon;
grant execute on function public.get_coach_activity_programming(uuid,text),
  public.schedule_coach_client_workout(uuid,uuid,date,uuid,text) to authenticated;
