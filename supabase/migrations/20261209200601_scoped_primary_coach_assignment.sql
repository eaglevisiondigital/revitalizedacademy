BEGIN;

-- Keep direct browser writes out of the assignment path. The existing
-- security-definer enrollment provisioner retains its server-side behavior.
create function private.guard_direct_primary_coach_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.assigned_coach_id is null then
      return new;
    end if;
  elsif new.assigned_coach_id is not distinct from old.assigned_coach_id then
    return new;
  end if;

  raise exception 'Use the staff primary coach assignment action' using errcode = '42501';
end;
$$;

revoke all on function private.guard_direct_primary_coach_write()
from public, anon, authenticated, service_role;

create trigger guard_direct_primary_coach_write
before insert or update of assigned_coach_id on public.client_memberships
for each row execute function private.guard_direct_primary_coach_write();

create function public.staff_set_primary_coach(
  p_membership_id uuid,
  p_coach_user_id uuid,
  p_expected_coach_user_id uuid
)
returns void
language plpgsql security definer
set search_path = ''
as $$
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
      and (
        staff.role in ('owner', 'admin')
        or (staff.role = 'coach' and staff.onboarding_status in ('complete', 'waived'))
      )
    for share;

    if not found then
      raise exception 'Choose an active coach' using errcode = '22023';
    end if;
  end if;

  update public.client_memberships
  set assigned_coach_id = p_coach_user_id, updated_at = now()
  where id = membership.id;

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

revoke all on function public.staff_set_primary_coach(uuid, uuid, uuid)
from public, anon, authenticated, service_role;
grant execute on function public.staff_set_primary_coach(uuid, uuid, uuid) to authenticated;

COMMIT;
