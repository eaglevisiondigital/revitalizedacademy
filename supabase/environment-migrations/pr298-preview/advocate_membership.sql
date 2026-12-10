-- Dedicated PR #298 database only. The preview grants are seeded separately for synthetic accounts.
create table private.affiliate_memberships (
  user_id uuid primary key references auth.users(id) on delete cascade,
  contact_id uuid not null unique references public.contacts(id) on delete cascade,
  referral_profile_id uuid not null unique references public.referral_profiles(id) on delete cascade,
  status text not null check (status in ('active', 'suspended', 'revoked')),
  access_granted_by uuid not null references auth.users(id),
  access_granted_at timestamptz not null default now()
);

alter table private.affiliate_memberships enable row level security;
revoke all on private.affiliate_memberships from public, anon, authenticated;

create function private.affiliate_current_authority(p_user_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from private.affiliate_memberships membership
    join auth.users member on member.id = membership.user_id
    join public.profiles profile on profile.user_id = member.id and profile.contact_id = membership.contact_id
    join public.contacts contact on contact.id = profile.contact_id and contact.record_kind = 'crm'
    join public.referral_profiles referral on referral.id = membership.referral_profile_id
      and referral.user_id = member.id and referral.contact_id = contact.id
    where member.id = p_user_id and membership.status = 'active' and referral.status = 'active'
      and referral.referral_code ~ '^RVA-[A-F0-9]{10}$'
      and member.email_confirmed_at is not null and not member.is_anonymous and member.deleted_at is null
      and (member.banned_until is null or member.banned_until <= now())
      and lower(btrim(member.email)) = lower(btrim(contact.email))
  );
$$;

create function private.affiliate_require_subject()
returns uuid language plpgsql stable security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if auth.jwt()->>'role' is distinct from 'authenticated'
    or not private.affiliate_current_authority(actor)
    or not exists (
      select 1 from auth.sessions session
      where session.user_id = actor and session.id::text = auth.jwt()->>'session_id'
        and (session.not_after is null or session.not_after > now())
    ) then
    raise exception 'Health Advocate access required' using errcode = '42501';
  end if;
  return actor;
end;
$$;

create function public.affiliate_friday_operation(p_action text, p_input jsonb, p_idempotency_key text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  actor uuid := private.affiliate_require_subject();
  account public.referral_profiles;
begin
  select profile.* into strict account
  from private.affiliate_memberships membership
  join public.referral_profiles profile on profile.id = membership.referral_profile_id
  where membership.user_id = actor;

  if p_action = 'session' then
    return jsonb_build_object('access','limited','profile',jsonb_build_object('referral_code',account.referral_code),
      'capabilities',jsonb_build_array('contacts','tasks','personal_links'));
  elsif p_action = 'referral-profile' then
    return jsonb_build_object('status',account.status,'referral_code',account.referral_code);
  elsif p_action = 'tasks.list' then
    -- The assignment preview carries scoped contact readback. Legacy task
    -- links and referral destinations are outside this isolated fixture.
    return jsonb_build_object('items','[]'::jsonb,'next_cursor',null);
  end if;
  raise exception 'Operation unavailable in assignment preview' using errcode = '42501';
end;
$$;

revoke all on function private.affiliate_current_authority(uuid), private.affiliate_require_subject() from public, anon, authenticated;
revoke all on function public.affiliate_friday_operation(text, jsonb, text) from public, anon, authenticated;
grant execute on function public.affiliate_friday_operation(text, jsonb, text) to authenticated;
