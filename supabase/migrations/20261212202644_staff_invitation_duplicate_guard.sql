-- Only staff-management may ask about an address. Report a category, never
-- account IDs, contact details, or a page of Auth users.
begin;
create function public.staff_invitation_conflict(p_actor uuid, p_email text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  email_key text := lower(btrim(p_email, E' \t\r\n'));
begin
  if not exists (select from public.staff_access where user_id=p_actor and status='active')
    or private.staff_action_allowed(p_actor, 'staff.manage', null) is not true then
    raise exception 'Active staff management permission required' using errcode='42501';
  end if;
  if email_key is null or length(email_key)>320
    or email_key !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Invalid invitation email' using errcode='22023';
  end if;

  -- An existing account can have different Auth and directory addresses.
  -- Include suspended/inactive staff so an invitation cannot reactivate them.
  if exists (
    select from auth.users u join public.staff_access s on s.user_id=u.id
    where lower(btrim(u.email, E' \t\r\n'))=email_key
  ) or exists (
    select from public.contacts c
    left join public.profiles p on p.contact_id=c.id
    left join public.staff_access s on s.user_id=p.user_id
    where lower(btrim(c.email, E' \t\r\n'))=email_key
      and (c.record_kind='staff' or s.user_id is not null)
  ) then
    return 'staff';
  end if;

  if exists (
    select from public.staff_invitations i
    where lower(btrim(i.email, E' \t\r\n'))=email_key and i.status in ('pending','invited')
  ) then
    return 'pending';
  end if;

  -- Also protect members awaiting activation, with no Auth account yet.
  -- A lone unclaimed lead may still use the normal invitation flow.
  if exists (select from auth.users u where lower(btrim(u.email, E' \t\r\n'))=email_key)
    or exists (
      select from public.contacts c where lower(btrim(c.email, E' \t\r\n'))=email_key
        and (c.lifecycle_stage='client'
          or exists (select from public.profiles where contact_id=c.id)
          or exists (select from public.client_access where contact_id=c.id)
          or exists (select from public.client_memberships where primary_contact_id=c.id)
          or exists (select from public.household_members where contact_id=c.id))
    ) then
    return 'member';
  end if;
  return 'available';
end;
$$;
revoke all on function public.staff_invitation_conflict(uuid,text) from public, anon, authenticated;
grant execute on function public.staff_invitation_conflict(uuid,text) to service_role;
commit;
