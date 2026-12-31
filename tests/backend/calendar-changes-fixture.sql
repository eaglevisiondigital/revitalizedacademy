-- Disposable loopback database only. Follow team-calendar-fixture.sql inside
-- its transaction. Isolate enrollment billing as in assigned-workouts.test.cjs.
-- Real contact, active membership, account, scheduling and RLS checks still run.
do $$ begin
  if current_database() !~ '^rva_gate_[0-9]+_[0-9]+$' then
    raise exception 'Use a disposable calendar test database';
  end if;
end $$;
create or replace function private.full_member_access() returns boolean
language sql stable security definer set search_path=pg_catalog as $$
  select exists (
    select from public.client_access ca join public.client_memberships cm on cm.id=ca.membership_id
    where ca.user_id=auth.uid() and ca.status='active' and not ca.needs_onboarding_claim
      and cm.status='active' and ca.user_id in (
        '68141214-0000-4000-8000-000000000003','68141214-0000-4000-8000-000000000004'
      )
  );
$$;
insert into auth.users(id,email,email_confirmed_at)
values ('68141214-0000-4000-8000-000000000004','calendar-4@example.invalid',now());
insert into public.client_memberships(primary_contact_id,program_code,status,assigned_coach_id)
select contact_id,'holistic-foundations','active','68141214-0000-4000-8000-000000000001'
from public.profiles where user_id='68141214-0000-4000-8000-000000000004';
insert into public.client_access(membership_id,contact_id,user_id,status,needs_onboarding_claim)
select m.id,p.contact_id,p.user_id,'active',false
from public.profiles p join public.client_memberships m on m.primary_contact_id=p.contact_id
where p.user_id='68141214-0000-4000-8000-000000000004';

update public.contacts set first_name='Cameron',last_name=case email
  when 'calendar-3@example.invalid' then 'Calendar' else 'Compare' end
where email in ('calendar-3@example.invalid','calendar-4@example.invalid');
