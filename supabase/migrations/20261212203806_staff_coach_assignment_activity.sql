-- Reuse the staff_set_primary_coach contract in the isolated preview. Check the
-- current assignment and write its activity together. The browser does not need
-- direct INSERT access to the staff activity history.
begin;

create function private.staff_set_primary_coach(
  p_membership_id uuid, p_coach_user_id uuid, p_expected_coach_user_id uuid
) returns void language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  membership public.client_memberships;
  coach_name text := 'Unassigned';
begin
  if actor_id is null or not private.active_staff_session() then
    raise exception 'Primary coach assignment is unavailable' using errcode = '42501';
  end if;

  select m.* into membership
  from public.client_memberships m
  join public.contacts c on c.id = m.primary_contact_id
  where m.id = p_membership_id
    and c.record_kind = 'crm'
    and private.staff_action_allowed(actor_id, 'crm.manage', c.id)
    and private.staff_action_allowed(actor_id, 'coaching.manage', c.id)
  for update of m;

  if not found then
    raise exception 'Primary coach assignment is unavailable' using errcode = '42501';
  end if;

  if membership.assigned_coach_id is distinct from p_expected_coach_user_id then
    raise exception 'The primary coach changed. Reopen the client record and try again.' using errcode = '40001';
  end if;

  if membership.assigned_coach_id is not distinct from p_coach_user_id then
    return;
  end if;

  if p_coach_user_id is not null then
    select coalesce(nullif(btrim(staff.display_name), ''), 'Assigned coach') into coach_name
    from public.staff_access staff
    where staff.user_id = p_coach_user_id and staff.status = 'active'
      and staff.onboarding_status in ('complete','waived')
      and (staff.role in ('owner','admin','coach') or staff.is_coach)
      and not exists (
        select 1 from public.staff_capacity_settings s
        where s.user_id = staff.user_id and s.accepts_new_clients is false
      )
    for share;

    if not found then
      raise exception 'Choose an active coach' using errcode = '22023';
    end if;
  end if;

  update public.client_memberships
  set assigned_coach_id = p_coach_user_id, updated_at = now()
  where id = membership.id;

  -- The existing sync trigger closes the roster row on removal but retains
  -- the contact and active journey ownership it assigned on the way in.
  -- Release that ownership only while it still points to the removed coach.
  if p_coach_user_id is null then
    update public.contacts
    set assigned_to = null, updated_at = now()
    where id = membership.primary_contact_id and assigned_to = membership.assigned_coach_id;

    update public.contact_journeys
    set assigned_to = null, updated_at = now()
    where contact_id = membership.primary_contact_id
      and assigned_to = membership.assigned_coach_id
      and status in ('active', 'paused', 'nurture');
  end if;

  insert into public.contact_activity (contact_id, activity_type, title, detail, actor_user_id, metadata)
  values (
    membership.primary_contact_id, 'primary_coach_assigned', 'Primary coach updated', coach_name, actor_id,
    jsonb_build_object(
      'membership_id', membership.id,
      'coach_user_id', p_coach_user_id,
      'previous_coach_user_id', membership.assigned_coach_id
    )
  );
end;
$$;

create or replace function public.staff_set_primary_coach(
  p_membership_id uuid, p_coach_user_id uuid, p_expected_coach_user_id uuid
) returns void language sql security invoker set search_path = '' as $$
  select private.staff_set_primary_coach(p_membership_id, p_coach_user_id, p_expected_coach_user_id);
$$;

revoke all on function private.staff_set_primary_coach(uuid,uuid,uuid), public.staff_set_primary_coach(uuid,uuid,uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.staff_set_primary_coach(uuid,uuid,uuid), public.staff_set_primary_coach(uuid,uuid,uuid)
  to authenticated;

commit;
