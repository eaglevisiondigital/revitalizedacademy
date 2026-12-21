-- Only on the independently verified non-default billing TEST database behind #350.
-- Submit this entire batch as one transaction. All identities, payment outcomes, leases
-- and simulated capture acknowledgements roll back. No gateway, mailbox or login is used.
-- Returned jobs contain approved plan terms and synthetic rendered text only.
do $proof$
declare
  annual_code constant text := 'holistic_foundations_annual_established';
  approval_reason constant text := 'Synthetic annual eligibility on preview 350, rollback only';
  actor uuid;
  payer uuid;
  client uuid;
  member uuid;
  sub uuid;
  chosen public.billing_plans;
  target record;
  recipient text;
  token_digest text;
  txn text;
  sandbox constant jsonb := '{"provider_mode":"sandbox"}'::jsonb;
  base jsonb;
  staff jsonb;
  options jsonb;
  attempt jsonb;
  paid jsonb;
  refund jsonb;
  invoice_list jsonb;
  job jsonb;
  acknowledgement jsonb;
  subject_line text;
  receipt_body text;
  retry_job jsonb;
  first_date timestamptz;
  advanced_date timestamptz := now() - interval '1 minute';
  seeded_jobs uuid[];
  history_ids uuid[];
  history_count int;
  unrelated_count int;
  renewal_visible boolean;
  jobs jsonb;
  result_rows jsonb := '[]';
  rolled_back boolean;
  baseline_jobs bigint;
  baseline_ordinary bigint;
begin
  set local lock_timeout = '4s';
  if (current_setting('app.settings.project_ref',true) is not null
      and current_setting('app.settings.project_ref',true)<>'nqijwrtgnivvkocwqkmh')
    or not exists (select from public.app_runtime_config where config_key='deployment_environment'
       and active and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
    or not exists (select from public.app_runtime_config where config_key='client_onboarding' and active
       and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
    or not exists (select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
    or not exists (select from supabase_migrations.schema_migrations
       where name='preview_20261220223200_rva_350_active_plan_change')
    or (select count(*) from pg_constraint where contype='c' and convalidated
        and (conrelid,conname) in (
          ('private.nmi_payment_attempts'::regclass,'preview_attempt_mode'),
          ('private.nmi_payment_ledger'::regclass,'preview_ledger_mode'),
          ('private.nmi_webhook_inbox'::regclass,'preview_webhook_mode'))
        and pg_get_constraintdef(oid) like '%sandbox%')<>3
    or not exists (select from pg_class where oid='private.billing_test_subscription_receipts'::regclass
       and relrowsecurity)
    or exists (select from unnest(array['anon','authenticated']) r where
         has_function_privilege(r,'public.nmi_billing_subscription_command(text,jsonb)','execute')
      or has_function_privilege(r,'public.billing_test_subscription_receipt(text,jsonb)','execute')
      or has_table_privilege(r,'private.billing_test_subscription_receipts','select,insert,update,delete'))
    or not has_function_privilege('service_role','public.billing_test_subscription_receipt(text,jsonb)','execute')
    or not has_table_privilege('authenticated','public.my_payment_history','select')
    or not exists(select from pg_constraint where conrelid='private.payment_invoices'::regclass
       and conname='subscription_invoice_paid' and convalidated)
  then raise exception 'Isolated #350 TEST receipt and history controls required'; end if;
  select count(*) into baseline_jobs from private.billing_test_subscription_receipts;
  select count(*) into baseline_ordinary from private.payment_receipt_outbox;

  for target in select * from (values
      ('rva_coaching_monthly',9900,1),('rva_3_month',26700,3),('rva_flex',10000,1),
      ('rva_6_month',47400,6),('rva_annual',82800,12),('rva_established_annual',94800,12)
    ) as expected(plan_key,cents,months)
  loop
    select * into strict chosen from public.billing_plans p where p.active and p.currency='CAD'
      and p.plan_key=target.plan_key and p.amount_cents=target.cents and p.interval_count=target.months;
    actor:=gen_random_uuid();
    payer:=gen_random_uuid();
    client:=gen_random_uuid();
    recipient:=client::text||'@example.invalid';
    token_digest:=encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex');
    txn:='885'||floor(random()*10000000000000)::bigint::text;
    base:=sandbox||jsonb_build_object('sandbox_recipients',jsonb_build_array(recipient));
    options:=sandbox||jsonb_build_object('recipients',jsonb_build_array(recipient));
    jobs:='[]';
    rolled_back:=false;

    begin
      insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data)
        values(actor,actor::text||'@example.invalid',now(),'{"first_name":"Synthetic","last_name":"Finance"}','{}');
      if target.plan_key='rva_established_annual' then
        insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope)
          values(actor,'owner','active','complete','assigned');
      else
        insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope)
          values(actor,'financial','active','complete','assigned');
      end if;
      insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
        select actor,k,true,actor from unnest(array['crm.view','finance.view','finance.manage']) k;
      insert into public.contacts(id,first_name,last_name,email,country,state,assigned_to,record_kind)
        values(client,'Synthetic','Billing TEST',recipient,'CA','ON',actor,'crm');
      insert into public.client_memberships(primary_contact_id,program_code,status,currency,metadata)
        values(client,'holistic-foundations','pending','CAD','{"environment":"synthetic","synthetic":true}')
        returning id into member;
      insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data,is_anonymous)
        values(payer,recipient,now(),'{"first_name":"Synthetic","last_name":"Payer"}','{}',false);
      insert into public.client_access(contact_id,membership_id,user_id,status,needs_onboarding_claim)
        values(client,member,payer,'active',false);
      select array_agg(id order by id) into seeded_jobs from public.notification_delivery_jobs where contact_id=client;
      perform set_config('request.jwt.claim.sub',actor::text,true);
      perform set_config('request.jwt.claim.role','authenticated',true);
      perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);

      -- This branch has no override writer. Use the actual scoped Owner guard and
      -- a temporary, audited eligibility fixture, without changing membership history.
      if target.plan_key='rva_established_annual' then
        perform private.require_production_enrollment_owner(client);
        if private.plan_eligibility(client,annual_code)->'eligible' is distinct from 'false'::jsonb
          or exists(select from public.program_plan_prices where plan_code=annual_code)
          then raise exception 'Expected ineligible synthetic member and managed-only annual plan'; end if;
        insert into public.program_plan_eligibility_overrides(contact_id,plan_code,reason,approved_by,expires_at,metadata)
          values(client,annual_code,approval_reason,auth.uid(),now()+interval '1 hour','{"synthetic":true}');
        insert into public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
          values(client,'program_plan_eligibility_override','Annual plan eligibility override approved',auth.uid(),
            jsonb_build_object('plan_code',annual_code,'enabled',true,'reason',approval_reason,
              'expires_at',now()+interval '1 hour','synthetic',true));
      end if;

      set local role service_role;
      sub:=(public.nmi_billing_subscription_command('staff_assign',base||jsonb_build_object(
        'actor_id',actor,'membership_id',member,'billing_plan_id',chosen.id,'token_hash',token_digest))
        ->>'subscription_id')::uuid;
      staff:=base||jsonb_build_object('actor_id',actor,'subscription_id',sub);
      if sub is null or public.billing_test_subscription_receipt('claim',options) is distinct from 'null'::jsonb
        then raise exception 'Unexpected receipt before payment'; end if;
      reset role;

      -- Manual/external entries also create a paid invoice. They must never trigger
      -- the card receipt path. Discard this alternative immediately after testing it.
      begin
        set local role service_role;
        perform public.nmi_billing_subscription_command('staff_external',staff||jsonb_build_object(
          'amount_cents',target.cents,'received_at',now(),'method_note','TEST fixture'));
        if public.billing_test_subscription_receipt('claim',options) is distinct from 'null'::jsonb
          then raise exception 'Manual entry qualified for a card receipt'; end if;
        reset role;
        if not exists(select from private.payment_invoices i join private.nmi_billing_history h
          on h.id=i.subscription_payment_id where h.subscription_id=sub and h.action='external_payment')
          or (select count(*) from private.billing_test_subscription_receipts)<>baseline_jobs
          then raise exception 'Unexpected manual entry queue result'; end if;
        raise exception using errcode='Z0351',message='Discard manual payment fixture';
      exception when sqlstate 'Z0351' then null; end;

      for cycle_no in 1..2 loop
        if cycle_no=1 then
          set local role service_role;
          attempt:=public.nmi_billing_subscription_command('token_claim',base||jsonb_build_object(
            'token_hash',token_digest,'recurring_consent',true,'consent_cents',target.cents,
            'consent_interval_months',target.months));
        else
          select next_charge_at into strict first_date from public.membership_subscriptions where id=sub and status='active';
          if first_date is null or abs(extract(epoch from first_date-(now()+make_interval(months=>target.months))))>60
            then raise exception 'Unexpected renewal date'; end if;
          -- Advance only the new member inside the rollback transaction.
          update private.nmi_billing_schedules set period_due_at=advanced_date where subscription_id=sub;
          update public.membership_subscriptions set next_charge_at=advanced_date,current_period_end=advanced_date where id=sub;
          set local role service_role;
          attempt:=public.nmi_billing_subscription_command('due_claim',base);
          if attempt->>'vault_id' is distinct from 'rollback-fixture'
            or attempt->>'initial_transaction_id' is distinct from (txn||'1')
            or (attempt#>>'{attempt,membership_cycle}')::int is distinct from 2
            or public.nmi_billing_subscription_command('due_claim',base) is not null
            then raise exception 'Renewal claim failed'; end if;
          perform public.nmi_payment_command('outcome',sandbox||jsonb_build_object(
            'reference',attempt#>>'{attempt,reference}','currency','CAD','amount_cents',target.cents,
            'status','failed','failure_code','nmi_202'));
          if public.billing_test_subscription_receipt('claim',options) is distinct from 'null'::jsonb
            then raise exception 'Declined renewal qualified'; end if;
          reset role;
          if (select count(*) from private.billing_test_subscription_receipts)<>baseline_jobs+1
            then raise exception 'Declined renewal queued a receipt'; end if;
          set local role service_role;
          attempt:=public.nmi_billing_subscription_command('staff_retry',staff);
        end if;
        if (attempt#>>'{attempt,amount_cents}')::int is distinct from target.cents
          or (attempt#>>'{attempt,membership_cycle}')::int is distinct from cycle_no
          then raise exception 'Incorrect amount or cycle'; end if;
        paid:=sandbox||jsonb_build_object('currency','CAD','amount_cents',target.cents,'status','paid',
          'reference',attempt#>>'{attempt,reference}','provider_transaction_id',txn||cycle_no::text);
        if cycle_no=1 then paid:=paid||'{"vault_id":"rollback-fixture"}'::jsonb; end if;
        perform public.nmi_payment_command('outcome',paid);
        perform public.nmi_payment_command('outcome',paid);
        if public.billing_test_subscription_receipt('webhook_kind',sandbox||jsonb_build_object(
          'event_id',txn||cycle_no::text))->>'kind' is distinct from 'none'
          then raise exception 'Premature receipt classification'; end if;
        perform public.nmi_payment_command('webhook',(paid-'vault_id')||jsonb_build_object(
          'event_id',txn||cycle_no::text,'operation','sale'));
        if public.billing_test_subscription_receipt('webhook_kind',sandbox||jsonb_build_object(
          'event_id',txn||cycle_no::text))->>'kind' is distinct from 'managed'
          then raise exception 'Managed event routed to wrong sender'; end if;
        reset role;
        if (select count(*) from private.billing_test_subscription_receipts)<>baseline_jobs+cycle_no
          or not exists(select from private.billing_test_subscription_receipts o
            join private.payment_invoices i on i.id=o.invoice_id
            join private.nmi_billing_history h on h.id=i.subscription_payment_id
            where h.subscription_id=sub and h.cycle=cycle_no and h.action='payment_succeeded'
              and h.attempt_id=o.attempt_id and o.attempt_id=(attempt#>>'{attempt,id}')::uuid
              and o.captured_at is null and o.attempts=0)
          then raise exception 'Missing or duplicate managed receipt'; end if;

        set local role service_role;
        if public.payment_invoice_command('receipt_claim',jsonb_build_object('recipients',options->'recipients'))
              is distinct from 'null'::jsonb
          or public.billing_test_subscription_receipt('claim',sandbox||jsonb_build_object(
              'recipients',jsonb_build_array(actor::text||'@example.invalid'))) is distinct from 'null'::jsonb
          then raise exception 'Unexpected cross-queue or recipient claim'; end if;
        job:=public.billing_test_subscription_receipt('claim',options);
        if (job->>'id')::uuid is null or (job->>'claim')::uuid is null
          or job->>'payer_email' is distinct from recipient or job->>'currency' is distinct from 'CAD'
          or job->>'description' is distinct from chosen.name
          or (job->>'amount_cents')::int is distinct from target.cents
          or (job->>'cycle')::int is distinct from cycle_no
          or public.billing_test_subscription_receipt('claim',options) is distinct from 'null'::jsonb
          then raise exception 'Incorrect or duplicate lease for % cycle %',target.plan_key,cycle_no; end if;
        subject_line:=case when cycle_no=1 then 'TEST · Membership payment receipt'
                           else 'TEST · Membership renewal receipt' end;
        receipt_body:=concat_ws(chr(10),'ReVitalized Academy','TEST receipt · No live funds were collected.','',
          'Membership payment · Cycle '||cycle_no::text,
          'Payment received: '||to_char(target.cents::numeric/100,'FM999999990.00')||' CAD');
        acknowledgement:=sandbox||jsonb_build_object('id',job->'id','claim',job->'claim','captured',true,
          'subject',subject_line,'text',receipt_body);
        if public.billing_test_subscription_receipt('done',acknowledgement||'{"subject":"Untrusted"}')->'accepted'
              is distinct from 'false'::jsonb
          or public.billing_test_subscription_receipt('done',acknowledgement||'{"text":"Untrusted"}')->'accepted'
              is distinct from 'false'::jsonb
          then raise exception 'Untrusted content accepted'; end if;
        if public.billing_test_subscription_receipt('done',acknowledgement||jsonb_build_object(
            'claim',gen_random_uuid()))->'accepted' is distinct from 'false'::jsonb
          then raise exception 'Wrong claim accepted'; end if;
        reset role;
        if not exists(select from private.billing_test_subscription_receipts q where q.id=(job->>'id')::uuid
             and q.claim=(job->>'claim')::uuid and q.captured_at is null
             and q.captured_subject is null and q.captured_text is null)
          then raise exception 'Bad acknowledgement modified the receipt'; end if;

        -- Simulate a failed capture and advance only its lease. A retry must
        -- preserve the stable job ID while refusing the previous worker's claim.
        set local role service_role;
        if public.billing_test_subscription_receipt('done',sandbox||jsonb_build_object(
             'id',job->'id','claim',job->'claim','captured',false))->'accepted' is distinct from 'true'::jsonb
          or public.billing_test_subscription_receipt('claim',options) is distinct from 'null'::jsonb
          then raise exception 'Missing retry delay'; end if;
        reset role;
        update private.billing_test_subscription_receipts q set claimed_at=clock_timestamp()-interval '6 minutes'
          where q.id=(job->>'id')::uuid and q.claim is null and q.captured_at is null and q.attempts=1;
        if not found then raise exception 'Missing failed claim'; end if;
        set local role service_role;
        retry_job:=public.billing_test_subscription_receipt('claim',options);
        if (retry_job-'claim') is distinct from (job-'claim') or (retry_job->>'claim')::uuid is null
          or retry_job->'claim' is not distinct from job->'claim'
          or public.billing_test_subscription_receipt('done',acknowledgement)->'accepted' is distinct from 'false'::jsonb
          then raise exception 'Retry or stale acknowledgement failed'; end if;
        acknowledgement:=acknowledgement||jsonb_build_object('claim',retry_job->'claim');
        reset role;

        -- Exercise a refund concurrent with the lease in its own subtransaction.
        -- The refund is rolled back before the successful capture below.
        begin
          set local role service_role;
          refund:=public.nmi_billing_subscription_command('staff_refund_claim',staff||jsonb_build_object(
            'attempt_id',attempt#>>'{attempt,id}','contact_id',client,'reason','Synthetic rollback reversal'));
          if public.billing_test_subscription_receipt('done',acknowledgement)->'accepted' is distinct from 'false'::jsonb
            then raise exception 'Captured during pending reversal'; end if;
          perform public.nmi_payment_command('outcome',sandbox||jsonb_build_object(
            'reference',refund->>'reference','currency','CAD','status','refunded',
            'amount_cents',target.cents,'provider_transaction_id',txn||cycle_no::text||'9'));
          if public.billing_test_subscription_receipt('done',acknowledgement)->'accepted' is distinct from 'false'::jsonb
            then raise exception 'Captured a refunded payment'; end if;
          reset role;
          update private.billing_test_subscription_receipts q set claimed_at=clock_timestamp()-interval '6 minutes'
            where q.id=(job->>'id')::uuid and q.claim=(retry_job->>'claim')::uuid and q.captured_at is null
              and q.captured_subject is null and q.captured_text is null;
          if not found then raise exception 'Reversal wrote a capture'; end if;
          set local role service_role;
          if public.billing_test_subscription_receipt('claim',options) is distinct from 'null'::jsonb
            then raise exception 'Reclaimed a refunded receipt'; end if;
          reset role;
          raise exception using errcode='Z0352',message='Discard refund branch';
        exception when sqlstate 'Z0352' then null; end;

        set local role service_role;
        if public.billing_test_subscription_receipt('done',acknowledgement)->'accepted' is distinct from 'true'::jsonb
          then raise exception 'Capture was not acknowledged'; end if;
        if public.billing_test_subscription_receipt('done',acknowledgement)->'accepted' is distinct from 'false'::jsonb
          or public.billing_test_subscription_receipt('claim',options) is distinct from 'null'::jsonb
          then raise exception 'Receipt was acknowledged twice or redelivered'; end if;
        reset role;
        if not exists(select from private.billing_test_subscription_receipts q where q.id=(job->>'id')::uuid
             and q.attempts=2 and q.claim is null and q.captured_at is not null
             and q.captured_subject=subject_line and q.captured_text=receipt_body)
          then raise exception 'Capture was not stored exactly'; end if;
        select jobs||jsonb_build_array(jsonb_build_object('amount_cents',job->'amount_cents','cycle',job->'cycle',
          'description',job->'description','currency',job->'currency',
          'captured_subject',q.captured_subject,'captured_text',q.captured_text))
          into strict jobs from private.billing_test_subscription_receipts q where q.id=(job->>'id')::uuid;
      end loop;

      set local role service_role;
      invoice_list:=public.payment_invoice_command('list',jsonb_build_object('actor_id',actor,'contact_id',client));
      reset role;
      if jsonb_array_length(invoice_list) is distinct from 2 or exists(select from jsonb_array_elements(invoice_list) i
        where i->>'kind' is distinct from 'subscription' or i->>'status' is distinct from 'paid'
          or (i->>'ledger_paid_cents')::int is distinct from target.cents
          or i->>'can_checkout' is distinct from 'false' or i->>'can_send' is distinct from 'false')
        or (select count(*) from private.payment_receipt_outbox)<>baseline_ordinary
        or exists(select from private.payment_requests where contact_id=client)
        or (select array_agg(id order by id) from public.notification_delivery_jobs where contact_id=client)
          is distinct from seeded_jobs then raise exception 'Unexpected invoice or new delivery'; end if;

      select array_agg(h.id order by h.cycle) into history_ids
        from private.nmi_billing_history h
        join private.payment_invoices i on h.id=i.subscription_payment_id
        join private.nmi_payment_attempts a on a.id=h.attempt_id
        join private.billing_test_subscription_receipts q on q.invoice_id=i.id and q.attempt_id=a.id
        where h.subscription_id=sub and h.action='payment_succeeded' and h.cycle in (1,2)
          and a.billing_subscription_id=sub and a.status='succeeded' and a.provider_mode='sandbox'
          and a.payment_request_id is null and i.payment_request_id is null and i.contact_id=client
          and i.paid_at is not null and i.send_started_at is null and i.sent_at is null
          and i.total_cents=target.cents and q.captured_at is not null;
      if cardinality(history_ids) is distinct from 2 then raise exception 'Expected two paid receipts'; end if;

      -- Verify both paid entries using the synthetic member's history projection.
      perform set_config('request.jwt.claim.sub',payer::text,true);
      perform set_config('request.jwt.claims',jsonb_build_object('sub',payer,'role','authenticated')::text,true);
      set local role authenticated;
      select count(*),coalesce(bool_or(event_id=history_ids[2]),false) into history_count,renewal_visible
        from public.my_payment_history where event_id=any(history_ids) and currency='CAD' and status='paid'
          and amount_cents=target.cents and nullif(trim(description),'') is not null;
      reset role;
      perform set_config('request.jwt.claim.sub',actor::text,true);
      perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
      set local role authenticated;
      select count(*) into unrelated_count from public.my_payment_history where event_id=any(history_ids);
      reset role;
      if history_count<>2 or not renewal_visible or unrelated_count<>0 then raise exception 'History isolation failed'; end if;
      raise exception using errcode='Z0350',message='Discard complete receipt fixture';
    exception when sqlstate 'Z0350' then rolled_back:=true;
    end;

    if not rolled_back or jsonb_array_length(jobs) is distinct from 2
      or (select count(*) from private.billing_test_subscription_receipts)<>baseline_jobs
      or (select count(*) from private.payment_receipt_outbox)<>baseline_ordinary
      or exists(select from public.program_plan_eligibility_overrides where contact_id=client)
      or exists(select from public.contact_activity where contact_id=client)
      or exists(select from auth.users where id in (actor,payer))
      or exists(select from public.client_access where user_id=payer)
      or exists(select from public.notification_delivery_jobs where contact_id=client)
      or exists(select from public.contacts where id=client)
      or exists(select from public.client_memberships where id=member)
      or exists(select from public.membership_subscriptions where id=sub)
      or exists(select from private.nmi_billing_schedules where subscription_id=sub)
      or exists(select from private.nmi_billing_history where subscription_id=sub)
      or exists(select from private.nmi_payment_attempts where contact_id=client)
      or exists(select from private.nmi_payment_ledger where contact_id=client)
      or exists(select from private.payment_invoices where contact_id=client)
      then raise exception 'Incomplete receipt rollback'; end if;
    result_rows:=result_rows||jsonb_build_array(jsonb_build_object(
      'plan',target.plan_key,'cents',target.cents,'months',target.months,'jobs',jobs,
      'synthetic_annual_override',target.plan_key='rva_established_annual',
      'captured',2,'external_sends',0,'paid_invoices',cardinality(history_ids),'webhook_routing_verified',true,
      'member_visible_paid_invoices',history_count,'renewal_visible_in_member_history',renewal_visible,
      'unrelated_visible_paid_invoices',unrelated_count,'new_delivery_jobs',0,
      'decline_and_manual_excluded',true,'retry_same_cycle',true,'lease_retry_verified',true,
      'incorrect_recipient_excluded',true,'bad_content_rejected',true,'refund_excluded',true,
      'stale_and_replayed_ack_rejected',true,'rollback_verified',true));
  end loop;
  perform set_config('rva.managed_receipt_proof',jsonb_build_object(
    'scope','Synthetic TEST database receipt captures only. No network, gateway, login or email.',
    'rows',result_rows)::text,true);
end;
$proof$;
select current_setting('rva.managed_receipt_proof')::jsonb as result;
