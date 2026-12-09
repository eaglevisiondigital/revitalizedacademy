begin;

-- Wave 2 records share the existing contact identity and paid member gate.
create function private.wave2_my_client_contact()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  client_contact uuid;
begin
  select access.contact_id into client_contact
  from public.client_access access
  where access.user_id = (select auth.uid())
    and private.client_migration_access(access.contact_id);

  if client_contact is null then
    raise exception 'Active client access is required' using errcode = '42501';
  end if;
  return client_contact;
end;
$$;

-- Keep staff access on the established contact and private health permission path.
create function private.wave2_staff_client_contact(p_contact_id uuid, p_write boolean default false)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  staff_user uuid := (select auth.uid());
begin
  if p_contact_id is null
    or p_write is null
    or not coalesce(private.active_staff_session(), false)
    or not coalesce(private.staff_can_access_contact(staff_user, p_contact_id), false)
    or not coalesce(private.staff_has_permission(staff_user, 'health.private.view'), false)
    or (p_write and not coalesce(private.staff_has_permission(staff_user, 'health.progress.manage'), false))
  then
    raise exception 'Private client health access is required' using errcode = '42501';
  end if;
  return p_contact_id;
end;
$$;

revoke all on function private.wave2_my_client_contact(),
  private.wave2_staff_client_contact(uuid, boolean)
from public, anon, authenticated;

commit;
