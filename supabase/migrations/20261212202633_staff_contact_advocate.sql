-- The existing Referral Growth metric counts active referral profiles, including
-- advocates with zero referrals. A profile alone does not grant Office access.
create view public.staff_active_advocates with (security_invoker = true) as
select r.contact_id,
       coalesce(nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), ''),
                nullif(btrim(r.display_name), ''), 'Unnamed advocate') as name,
       r.referral_code
from public.referral_profiles r
join public.contacts c on c.id = r.contact_id
where r.status = 'active'
  and (select private.active_staff_session())
  and (select private.staff_has_permission(auth.uid(), 'referrals.manage'))
  and private.staff_can_access_contact((select auth.uid()), r.contact_id);

revoke all on public.staff_active_advocates from public, anon, authenticated, service_role;
grant select on public.staff_active_advocates to authenticated;

-- Read the Office grant without exposing membership, policy, or agreement rows.
-- Resolve linked CRM records only through a claimed account. Never infer identity
-- from a name, email, household, referral attribution, or a manually added tag.
create function private.staff_contact_advocate(p_contact_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  profile public.referral_profiles%rowtype;
  linked public.referral_profiles%rowtype;
  office_status text := 'unavailable';
  office_code text;
begin
  if p_contact_id is null or private.active_staff_session() is not true
     or private.staff_has_permission(actor, 'referrals.manage') is not true
     or private.staff_can_access_contact(actor, p_contact_id) is not true then
    raise exception 'Advocate record unavailable' using errcode = '42501';
  end if;

  select r.* into profile from public.referral_profiles r where r.contact_id = p_contact_id;

  -- Activation may have created a second referral profile for the client. Keep
  -- its own code, but look up any actual grant on the same account's CRM record.
  select r.* into linked
  from public.client_access ca
  join public.profiles p on p.user_id = ca.user_id and p.contact_id <> ca.contact_id
  join public.referral_profiles r on r.user_id = p.user_id and r.contact_id = p.contact_id
  where ca.contact_id = p_contact_id and ca.status = 'active' and not ca.needs_onboarding_claim
    and (profile.id is null or profile.user_id = ca.user_id)
    and not exists (
      select 1 from public.profiles other
      where other.contact_id = ca.contact_id and other.user_id <> ca.user_id
    )
    and private.staff_can_access_contact(actor, r.contact_id);
  if profile.id is null then profile := linked; end if;
  if profile.id is null then return null; end if;

  -- The historical recovered database predates Office. In that environment keep
  -- the profile visible without asserting that Office has granted or denied it.
  if to_regclass('private.affiliate_memberships') is not null
     and to_regprocedure('private.affiliate_referral_authority(uuid)') is not null then
    select case
      when m.revoked_at is not null then 'revoked'
      when m.status <> 'active' then m.status
      when r.status = 'active' and private.affiliate_referral_authority(m.user_id) then 'active'
      else 'inactive'
    end, r.referral_code into office_status, office_code
    from private.affiliate_memberships m
    join public.referral_profiles r on r.id = m.referral_profile_id
      and r.user_id = m.user_id and r.contact_id = m.contact_id
    where r.id in (profile.id, linked.id);
    if not found then office_status := 'not_granted'; end if;
  end if;

  return jsonb_strip_nulls(jsonb_build_object(
    'office_status', office_status, 'referral_status', profile.status,
    'referral_code', profile.referral_code, 'office_referral_code', nullif(office_code, profile.referral_code)
  ));
end;
$$;

create function public.staff_contact_advocate(p_contact_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.staff_contact_advocate(p_contact_id);
$$;

revoke all on function public.staff_contact_advocate(uuid), private.staff_contact_advocate(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.staff_contact_advocate(uuid), private.staff_contact_advocate(uuid)
  to authenticated;
