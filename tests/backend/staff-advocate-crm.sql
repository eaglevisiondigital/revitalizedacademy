-- Disposable database only. Models the schema required by the preview review
-- SQL. Does not provision roles or data in any existing project.
create role anon;
create role authenticated;
create schema auth;
create schema private;
grant usage on schema private, auth to authenticated;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('test.actor', true), '')::uuid
$$;

create table public.contacts (
  id uuid primary key, first_name text, last_name text, record_kind text, assigned_to uuid, first_source text
);
create table public.referral_profiles (id uuid primary key, user_id uuid, display_name text);
create table private.affiliate_memberships (user_id uuid primary key, referral_profile_id uuid);
create table private.affiliate_touches (id uuid primary key, affiliate_user_id uuid, destination_key text);
create table private.affiliate_form_pins (
  id uuid primary key, affiliate_user_id uuid, source_surface text, touch_id uuid
);
create table private.affiliate_conversions (
  id uuid primary key, contact_id uuid, affiliate_user_id uuid, source_surface text, form_pin_id uuid,
  created_at timestamptz, state text
);
create table private.affiliate_lead_owners (contact_id uuid primary key, affiliate_user_id uuid);
create table private.affiliate_request_receipts (user_id uuid, action text, result jsonb, created_at timestamptz);

create function private.active_staff_session() returns boolean language sql stable as $$
  select auth.uid() in ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002')
$$;
create function private.staff_has_permission(actor uuid, permission text) returns boolean language sql stable as $$
  select private.active_staff_session() and permission in ('crm.view', 'referrals.manage')
$$;
create function private.staff_can_access_contact(actor uuid, contact_id uuid) returns boolean language sql stable as $$
  select actor = '00000000-0000-0000-0000-000000000001' or
    exists (select 1 from public.contacts c
            where c.id = contact_id and c.assigned_to = actor
              and actor = '00000000-0000-0000-0000-000000000002')
$$;

insert into public.contacts values
  ('00000000-0000-0000-0000-000000000011', 'Office', 'Lead', 'crm', null, 'affiliate_office'),
  ('00000000-0000-0000-0000-000000000012', 'Tracked', 'Lead', 'crm', null, 'website'),
  ('00000000-0000-0000-0000-000000000013', 'Organic', 'Lead', 'crm', null, 'website'),
  ('00000000-0000-0000-0000-000000000014', 'Wrong', 'Touch', 'crm', null, 'website');
insert into public.referral_profiles values
  ('00000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-000000000031', 'Synthetic Advocate A'),
  ('00000000-0000-0000-0000-000000000022', '00000000-0000-0000-0000-000000000032', 'Synthetic Advocate B');
insert into private.affiliate_memberships values
  ('00000000-0000-0000-0000-000000000031', '00000000-0000-0000-0000-000000000021'),
  ('00000000-0000-0000-0000-000000000032', '00000000-0000-0000-0000-000000000022');
insert into private.affiliate_lead_owners values
  ('00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000032'),
  ('00000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000032'),
  ('00000000-0000-0000-0000-000000000013', '00000000-0000-0000-0000-000000000031');
insert into private.affiliate_request_receipts values
  ('00000000-0000-0000-0000-000000000031', 'contacts.create',
   '{"id":"00000000-0000-0000-0000-000000000011"}', '2026-11-30 15:00+00');
insert into private.affiliate_touches values
  ('00000000-0000-0000-0000-000000000041', '00000000-0000-0000-0000-000000000032', 'website');
insert into private.affiliate_form_pins values
  ('00000000-0000-0000-0000-000000000051', '00000000-0000-0000-0000-000000000032', 'vitality-roadmap',
   '00000000-0000-0000-0000-000000000041');
insert into private.affiliate_conversions values
  ('00000000-0000-0000-0000-000000000061', '00000000-0000-0000-0000-000000000012',
   '00000000-0000-0000-0000-000000000032', 'vitality-roadmap', '00000000-0000-0000-0000-000000000051',
   '2026-12-01 01:00+00', 'assigned'),
  ('00000000-0000-0000-0000-000000000062', '00000000-0000-0000-0000-000000000014',
   '00000000-0000-0000-0000-000000000031', 'vitality-roadmap', '00000000-0000-0000-0000-000000000051',
   '2026-11-30 16:00+00', 'assigned');
