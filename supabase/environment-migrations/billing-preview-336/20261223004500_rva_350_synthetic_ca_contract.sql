begin;
-- TEST billing preview 350 only. Dedicated synthetic version, no global mapping,
-- no backfill, no signing, no invitations or notices, no payments or permits.
set local lock_timeout='3s';
set local statement_timeout='15s';
do $target$
begin
 if current_user<>'postgres' or session_user<>'postgres' or auth.uid() is not null or
    private.billing_test_receipt_enabled() is not true or
    coalesce(current_setting('app.settings.project_ref',true),'nqijwrtgnivvkocwqkmh')<>'nqijwrtgnivvkocwqkmh' or
    not exists (select from public.app_runtime_config where config_key='client_onboarding' and active
      and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app') or
    not exists (select from public.app_runtime_config where config_key='deployment_environment' and active
      and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic') or
    (select count(*) from pg_constraint where contype='c' and convalidated
      and pg_get_constraintdef(oid) like '%provider_mode%sandbox%' and (conrelid,conname) in (
      ('private.nmi_payment_attempts'::regclass,'preview_attempt_mode'),
      ('private.nmi_payment_ledger'::regclass,'preview_ledger_mode'),
      ('private.nmi_webhook_inbox'::regclass,'preview_webhook_mode')))<>3 or
    not exists(select from private.billing_pair_grant_350 g join public.staff_access s on s.user_id=g.subject
      where subject='7e43a0e7-396f-4557-b307-bb379bf8fa46' and s.role='admin' and s.status='suspended' and s.onboarding_status='complete'
      and s.contact_scope='assigned' and retired_at is null and expires_at='2026-12-23 22:26:19.280305+00'
      and expires_at>clock_timestamp()) or
    (select count(*) from public.contacts where assigned_to='7e43a0e7-396f-4557-b307-bb379bf8fa46' and country='CA' and state='ON' and phone is null
      and first_source='rva-350-pair-20261222' and first_name='Synthetic' and record_kind='crm' and
      (id='e5672155-df21-4df1-adec-4bfd334d0d1e' and last_name='Monthly QA350' and email='rva-350-monthly-e5672155-df21-4df1-adec-4bfd334d0d1e@example.invalid'
      or id='93d1fb07-88ea-451a-bd87-0a41ec3b01e3' and last_name='Prepaid QA350' and email='rva-350-prepaid-93d1fb07-88ea-451a-bd87-0a41ec3b01e3@example.invalid'))<>2 or
    exists(select from public.client_agreements where contact_id in ('e5672155-df21-4df1-adec-4bfd334d0d1e','93d1fb07-88ea-451a-bd87-0a41ec3b01e3')) or
    exists(select from public.journey_enrollment_activations where contact_id in ('e5672155-df21-4df1-adec-4bfd334d0d1e','93d1fb07-88ea-451a-bd87-0a41ec3b01e3')) or
    exists(select from private.billing_test_enrollment_permits) or
    exists(select from private.nmi_payment_attempts where contact_id in ('e5672155-df21-4df1-adec-4bfd334d0d1e','93d1fb07-88ea-451a-bd87-0a41ec3b01e3')) or
    not exists(select from public.program_product_plans p join public.program_plan_prices r using(plan_code)
      where plan_code='holistic_foundations_3_month' and p.program_code='holistic-foundations'
      and p.active and r.active and r.currency='CAD' and r.market_code='CA' and r.amount_cents=9900
      and p.minimum_commitment_months=3 and p.minimum_contract_amount_cents=26700
      and p.post_commitment_behavior='continues_month_to_month' and p.metadata->>'agreement_status'='held')
 then raise exception 'Expected pinned 350 isolated TEST subject and unchanged pair'; end if;
end $target$;
-- The legacy enrollment command and the catalog-only fallback consume this value.
-- The dedicated TEST contract renderer also checks the Good Faith default.
do $defaults$
begin
 update public.program_catalog set default_commitment_months=3,
   metadata=jsonb_set(metadata,'{good_faith_deposit_cents}','9900'::jsonb,false),updated_at=clock_timestamp()
   where active and program_code='holistic-foundations' and default_commitment_months=6
     and metadata @> '{"staging_synthetic":true,"good_faith_deposit_cents":0}';
 if not found then raise exception 'TEST defaults changed'; end if;
end $defaults$;

create table private.ca350_map(
 contact_id uuid primary key references public.contacts(id),
 template_id uuid not null references public.agreement_templates(id) check(template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7'),
 plan_code text not null check(plan_code='holistic_foundations_3_month'),
 election text not null unique,
 market_code text not null default 'CA' check(market_code='CA'),
 currency text not null default 'CAD' check(currency='CAD'),
 initial_cents integer not null,
 interval_months integer not null,
 version text not null default 'CA-3M-TEST-20261222.1' check(version='CA-3M-TEST-20261222.1'),
 approved_hash text not null default '4501cc2a2c49996734a10e751d0e8cbc6b5f0b5080e63108179036749bcb5639' check(approved_hash='4501cc2a2c49996734a10e751d0e8cbc6b5f0b5080e63108179036749bcb5639'),
 released_at timestamptz not null default clock_timestamp(),
 released_by name not null default session_user,
 authority text not null default 'DT ruling Dec 22 2026. Two synthetic enrollments in billing TEST 350 only.',
 check((contact_id='e5672155-df21-4df1-adec-4bfd334d0d1e' and election='monthly' and initial_cents=9900 and interval_months=1)
    or (contact_id='93d1fb07-88ea-451a-bd87-0a41ec3b01e3' and election='prepaid' and initial_cents=26700 and interval_months=3))
);
alter table private.ca350_map enable row level security;
revoke all on private.ca350_map from public,anon,authenticated,service_role;

-- A program-wide requirement here would backfill unrelated memberships. Prevent it.
create function private.ca350_global_denied() returns trigger language plpgsql set search_path='' as $guard$
begin raise exception 'TEST revision is restricted to its two synthetic contacts' using errcode='42501'; end
$guard$;
revoke all on function private.ca350_global_denied() from public,anon,authenticated,service_role;
create trigger ca350_no_global before insert or update on public.program_agreement_requirements
 for each row when (new.agreement_template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7')
 execute function private.ca350_global_denied();
create trigger ca350_no_staff before insert or update on public.staff_agreements
 for each row when (new.agreement_template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7')
 execute function private.ca350_global_denied();

-- Published library rows normally have much broader visibility. Only the scoped
-- TEST workflow (definer) reads this template. Members read their own rendered copy.
create policy ca350_restricted_library on public.agreement_templates as restrictive for all to public
 using (id<>'5b581f7a-dcae-475c-a93f-9dc38a27c7f7') with check (id<>'5b581f7a-dcae-475c-a93f-9dc38a27c7f7');
create policy ca350_restricted_agreements on public.client_agreements as restrictive for all to public
 using (agreement_template_id<>'5b581f7a-dcae-475c-a93f-9dc38a27c7f7' or exists(select from public.client_access z
     where z.contact_id=client_agreements.contact_id and z.membership_id=client_agreements.membership_id
       and z.user_id=(select auth.uid()) and not z.needs_onboarding_claim))
 with check (agreement_template_id<>'5b581f7a-dcae-475c-a93f-9dc38a27c7f7');
-- No client writes until the ordinary assignment guards and email suppression are installed.
create trigger ca350_hold_until_assignment before insert or update on public.client_agreements
 for each row when (new.agreement_template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7' or new.contact_id in ('e5672155-df21-4df1-adec-4bfd334d0d1e','93d1fb07-88ea-451a-bd87-0a41ec3b01e3'))
 execute function private.ca350_global_denied();

do $publish$
declare
 saved_hash text;
 n bigint;
 prior jsonb;
begin
 select count(*) into n from public.client_agreements;
 select jsonb_agg(to_jsonb(t) order by t.id) into prior from public.agreement_templates t;
 if exists(select from public.agreement_templates where agreement_key='rva-ca-three-month-test-350' or version='CA-3M-TEST-20261222.1')
   or not exists(select from pg_class where oid='public.agreement_templates'::regclass and relrowsecurity)
   or not exists(select from pg_class where oid='public.client_agreements'::regclass and relrowsecurity)
   then raise exception 'Expected clean TEST library with RLS'; end if;
 insert into public.agreement_templates
  (id,agreement_key,name,version,description,content_text,status,requires_signature,audience,document_type,merge_schema,published_at)
 values ('5b581f7a-dcae-475c-a93f-9dc38a27c7f7','rva-ca-three-month-test-350','TEST • Holistic Foundations • Canadian three-month enrollment',
  'CA-3M-TEST-20261222.1','Synthetic TEST 350 only. Two authorized contacts. No real client use.',
  $body$ReVitalized Academy • Holistic Foundations
Canadian three-month enrollment • TEST only

This record is solely for a synthetic enrollment on TEST preview 350. It creates no real membership, payment obligation or authority to debit real funds.

Enrollee: {{client_name}}
Program: {{program_name}}
Currency: Canadian dollars (CAD)

The initial commitment is a minimum of three months. The monthly rate is CA$99. The Good Faith deposit is CA$99. It counts toward the first payment and does not add a separate charge.

Payment options
• Monthly — CA$99 for the first month and CA$99 for each of the next two months.
• Prepaid — CA$267 up front covers the entire initial three-month term.

After the initial term, the rate is CA$99 month to month. The selected option below determines the first payment and next scheduled payment. TEST payment consent is separate from agreement acceptance.

Selected option and payment schedule
{{appendix_a_plan_structure}}$body$,'published',true,'client','client_contract',
  '{"required":["client_name","program_name","appendix_a_plan_structure"],"optional":[]}'::jsonb,clock_timestamp())
 returning content_hash into saved_hash;
 if saved_hash is distinct from '4501cc2a2c49996734a10e751d0e8cbc6b5f0b5080e63108179036749bcb5639' then raise exception 'TEST terms hash mismatch'; end if;
 insert into private.ca350_map(contact_id,template_id,plan_code,election,initial_cents,interval_months) values
  ('e5672155-df21-4df1-adec-4bfd334d0d1e','5b581f7a-dcae-475c-a93f-9dc38a27c7f7','holistic_foundations_3_month','monthly',9900,1),
  ('93d1fb07-88ea-451a-bd87-0a41ec3b01e3','5b581f7a-dcae-475c-a93f-9dc38a27c7f7','holistic_foundations_3_month','prepaid',26700,3);
 if n<>(select count(*) from public.client_agreements) or exists(select from public.program_agreement_requirements where agreement_template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7')
    or prior is distinct from (select jsonb_agg(to_jsonb(t) order by t.id) from public.agreement_templates t where t.id<>'5b581f7a-dcae-475c-a93f-9dc38a27c7f7')
   then raise exception 'Unexpected side effect'; end if;
end $publish$;
commit;
