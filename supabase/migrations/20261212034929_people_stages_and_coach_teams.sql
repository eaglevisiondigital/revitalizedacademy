begin;

-- Preserve every previously accepted stage on the destination schema.
do $$
declare existing_check text;
begin
  select pg_get_expr(conbin, conrelid) into strict existing_check
  from pg_constraint where conrelid='public.contacts'::regclass and conname='contacts_lifecycle_stage_check';
  alter table public.contacts drop constraint contacts_lifecycle_stage_check;
  execute format('alter table public.contacts add constraint contacts_lifecycle_stage_check check ((%s) or lifecycle_stage in (''member'',''customer''))', existing_check);
end;
$$;

create index if not exists active_coach_team_by_coach
  on public.client_coach_assignments(coach_user_id,contact_id) where status='active';

create function public.staff_contact_coach_team(p_contact_id uuid)
returns table(coach_user_id uuid, display_name text, role text)
language sql stable security definer set search_path=''
as $$
  select assignment.coach_user_id, coalesce(nullif(btrim(staff.display_name),''),'Coach'),assignment.role
  from public.client_coach_assignments assignment
  join public.staff_access staff on staff.user_id=assignment.coach_user_id and staff.status='active'
  where assignment.contact_id=p_contact_id and assignment.status='active'
    and private.active_staff_session() and private.staff_can_access_contact(auth.uid(),p_contact_id);
$$;
revoke all on function public.staff_contact_coach_team(uuid) from public, anon;
grant execute on function public.staff_contact_coach_team(uuid) to authenticated;

-- Keep CRM ownership separate from the care team and reuse existing row access.
create view public.admin_people_coach_directory with (security_invoker = true) as
select person.*, coalesce(team.coach_ids, '{}'::uuid[]) as coach_ids,
  coalesce(team.coach_names,'') as coach_names
from public.admin_people_directory person
left join lateral (
  select array_agg(coach.coach_user_id order by coach.display_name, coach.coach_user_id) as coach_ids,
    string_agg(coach.display_name, ', ' order by coach.display_name, coach.coach_user_id) as coach_names
  from (
    select distinct member.coach_user_id, member.display_name
    from public.staff_contact_coach_team(person.id) member
  ) coach
) team on true;
revoke all on public.admin_people_coach_directory from public, anon;
grant select on public.admin_people_coach_directory to authenticated;

create function public.staff_set_additional_coach(
  p_contact_id uuid, p_coach_user_id uuid, p_role text, p_active boolean
) returns void language plpgsql security definer set search_path=''
as $$
declare member_id uuid;
begin
  if p_active is null or p_role is null or p_role not in ('secondary','support') then
    raise exception 'Choose a secondary or support coach' using errcode='22023';
  end if;
  if not private.active_staff_session()
    or not coalesce(private.staff_action_allowed(auth.uid(),'crm.manage',p_contact_id),false)
    or not coalesce(private.staff_action_allowed(auth.uid(),'coaching.manage',p_contact_id),false) then
    raise exception 'Coach assignment is outside your scope' using errcode='42501';
  end if;
  -- A household shares no permissions by implication. The selected contact
  -- must have an active-access link and an active membership of their own.
  select access.membership_id into member_id from public.client_access access
  join public.client_memberships membership on membership.id=access.membership_id and membership.status='active'
  join public.contacts contact on contact.id=access.contact_id and contact.record_kind='crm'
  where access.contact_id=p_contact_id and access.status='active';
  if not found then raise exception 'An active client membership is required' using errcode='42501'; end if;
  if p_active then
    if not exists (
      select 1 from public.staff_access staff where staff.user_id=p_coach_user_id and staff.status='active'
      and (staff.role in ('owner','admin') or (staff.role='coach' and staff.onboarding_status in ('complete','waived')))
    ) then raise exception 'Choose an active eligible coach' using errcode='22023'; end if;
    insert into public.client_coach_assignments(contact_id,membership_id,coach_user_id,role,status,assigned_by)
    values(p_contact_id,member_id,p_coach_user_id,p_role,'active',auth.uid())
    on conflict (contact_id,coach_user_id,role) do update
      set membership_id=excluded.membership_id,status='active',assigned_by=excluded.assigned_by,assigned_at=now(),ended_at=null
      where client_coach_assignments.status is distinct from 'active'
        or client_coach_assignments.membership_id is distinct from excluded.membership_id;
  else
    update public.client_coach_assignments set status='inactive',ended_at=now()
    where contact_id=p_contact_id and coach_user_id=p_coach_user_id and role=p_role and status='active';
  end if;
  if found then
    insert into public.contact_activity (contact_id,activity_type,title,actor_user_id,metadata)
    values(p_contact_id,'coach_team_changed','Coaching team updated',auth.uid(),
      jsonb_build_object('coach_user_id',p_coach_user_id,'role',p_role,'active',p_active));
  end if;
end;
$$;
revoke all on function public.staff_set_additional_coach(uuid,uuid,text,boolean) from public, anon;
grant execute on function public.staff_set_additional_coach(uuid,uuid,text,boolean) to authenticated;

commit;
