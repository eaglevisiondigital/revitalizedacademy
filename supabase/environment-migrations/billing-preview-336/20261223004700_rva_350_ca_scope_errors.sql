begin;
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
create or replace function private.ca350_leave(target uuid,action_name text,doc uuid) returns void
language plpgsql security invoker set search_path='' as $leave$
declare who uuid:=auth.uid();
begin
 if action_name not in ('ca350_plan_save','ca350_assign') or not private.ca350_ready(target)
   then raise exception 'TEST caller no longer eligible' using errcode='42501'; end if;
 if not exists(select from public.client_agreements where id=doc and contact_id=target
     and agreement_template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7' and signed_at is null and sent_at is null
     and status=case when action_name='ca350_plan_save' then 'not_sent' else 'sent' end)
   then raise exception 'TEST assignment scope changed' using errcode='42501'; end if;
 if exists(select from public.notification_delivery_jobs where contact_id=target or client_agreement_id=doc)
   then raise exception 'Unexpected TEST delivery job' using errcode='42501'; end if;
 if exists(select from public.push_delivery_jobs where contact_id=target)
   then raise exception 'Unexpected TEST push job' using errcode='42501'; end if;
 if exists(select from public.journey_access_links where contact_id=target)
   then raise exception 'Unexpected TEST journey link' using errcode='42501'; end if;
 if exists(select from public.agreement_acceptances where contact_id=target)
   then raise exception 'Unexpected TEST acceptance' using errcode='42501'; end if;
 if exists(select from public.client_access where contact_id=target and (activated_at is not null or status='active'))
   then raise exception 'Premature TEST access' using errcode='42501'; end if;
 update public.staff_access set status='suspended',updated_at=clock_timestamp()
   where user_id=who and status='active' and role='admin' and contact_scope='assigned';
 if not found or not private.billing_pair_scope_350(target) or exists(select from public.my_staff_permissions() where allowed)
 then raise exception 'Idle scope required' using errcode='42501'; end if;
 insert into public.staff_access_audit(staff_user_id,action,actor_user_id,previous_value,new_value,reason)
    values(who,action_name,who,'{"status":"suspended"}',jsonb_build_object('status','suspended','contact',target,'agreement',doc),
      'DT authorized TEST 350 synthetic enrollment. No email, signature or payment action.');
end
$leave$;
revoke all on function private.ca350_leave(uuid,text,uuid) from public,anon,authenticated,service_role;
commit;
