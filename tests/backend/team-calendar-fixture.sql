-- Synthetic fixtures for an isolated database. March 11, 2035 is the 23-hour
-- Sunday before the next local calendar week in America/Toronto.
begin;
insert into public.staff_permission_catalog(permission_key,label,category)
select p,p,'calendar' from unnest(array['crm.view','crm.manage','messaging.manage','coaching.view','coaching.manage','staff.manage','staff.view']) p
on conflict do nothing;
insert into public.staff_role_permission_defaults(role,permission_key,allowed)
select role,permission_key,role='owner' or permission_key not like 'staff.%'
from public.staff_permission_catalog cross join unnest(array['owner','coach']) role on conflict do nothing;
insert into auth.users(id,email,email_confirmed_at)
select ('68141214-0000-4000-8000-00000000000'||i)::uuid,'calendar-'||i||'@example.invalid',now()
from generate_series(1,3) i;
insert into public.staff_access(user_id,role,display_name,contact_scope,onboarding_status) values
 ('68141214-0000-4000-8000-000000000001','owner','Calendar owner','all','complete'),
 ('68141214-0000-4000-8000-000000000002','coach','Calendar coach','assigned','complete');
update public.staff_access set onboarding_status='complete' where role='coach';
insert into public.client_memberships(primary_contact_id,program_code,status,assigned_coach_id)
select contact_id,'holistic-foundations','active','68141214-0000-4000-8000-000000000002'
from public.profiles where user_id='68141214-0000-4000-8000-000000000003';
insert into public.client_access(membership_id,contact_id,user_id,status,needs_onboarding_claim)
select m.id,p.contact_id,p.user_id,'active',false
from public.profiles p join public.client_memberships m on m.primary_contact_id=p.contact_id;
insert into public.client_coach_assignments(contact_id,coach_user_id,assigned_by)
select contact_id,'68141214-0000-4000-8000-000000000002','68141214-0000-4000-8000-000000000001'
from public.client_access where user_id='68141214-0000-4000-8000-000000000003' on conflict do nothing;
select set_config('calendar.member_id',contact_id::text,true) from public.client_access
where user_id='68141214-0000-4000-8000-000000000003';

-- Only in this rolled-back calendar fixture. The test has no payment provider or
-- ledger. Model paid access for its own active, claimed member when requested.
create or replace function private.full_member_access() returns boolean
language sql stable security definer set search_path = '' as $$
  select current_setting('calendar.paid', true) is not distinct from 'yes'
    and auth.uid() = '68141214-0000-4000-8000-000000000003'::uuid
    and exists(select from public.client_access ca where ca.user_id=auth.uid()
      and ca.status='active' and not ca.needs_onboarding_claim);
$$;
