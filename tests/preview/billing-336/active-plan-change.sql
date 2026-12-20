-- Dedicated #350 TEST branch only. Confirm the external project identity before
-- execution. Run the whole batch as a single transaction. All identities, charges,
-- and clock changes are simulated and roll back before the result is returned.
do $proof$
declare
  access_jobs uuid[];
  actor uuid := gen_random_uuid();
  payer uuid := gen_random_uuid();
  other_contact uuid := gen_random_uuid();
  other_membership uuid;
  other_sub uuid;
  other_base jsonb;
  other_hash text := encode(sha256(convert_to(gen_random_uuid()::text,'utf8')),'hex');
  client uuid := gen_random_uuid();
  member public.client_memberships;
  initial public.billing_plans;
  target public.billing_plans;
  sub uuid;
  base jsonb := jsonb_build_object('provider_mode','sandbox',
    'sandbox_recipients',jsonb_build_array(client::text||'@example.invalid'));
  staff jsonb;
  setup_hash text := encode(sha256(convert_to(gen_random_uuid()::text,'utf8')),'hex');
  test_id text := '91'||(hashtextextended(client::text,0)::numeric+9223372036854775808)::text;
  charge_args jsonb;
  claim jsonb;
  retried jsonb;
  outcome jsonb;
  offer jsonb;
  details jsonb;
  consent jsonb;
  scheduled jsonb;
  listed jsonb;
  invoices jsonb;
  change_ref uuid;
  original_due timestamptz;
  simulated_due timestamptz;
  following_due timestamptz;
  cycle_no int;
  bad_input jsonb;
  rows_out jsonb := '[]';
  did_rollback boolean := false;
begin
  set local timezone='UTC';
  if (current_setting('app.settings.project_ref',true) is not null and
        current_setting('app.settings.project_ref',true)<>'nqijwrtgnivvkocwqkmh')
    or not exists(select from public.app_runtime_config where config_key='client_onboarding' and active
        and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
    or not exists(select from public.app_runtime_config where config_key='deployment_environment' and active
        and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
    or not exists(select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
    or not exists(select from supabase_migrations.schema_migrations where version='20261216015212'
        and name='preview_20261214184259_rva_336_staging_billing_bridge')
    or (select count(*) from pg_constraint where convalidated and contype='c'
        and (conrelid,conname) in (('private.nmi_payment_attempts'::regclass,'preview_attempt_mode'),
          ('private.nmi_payment_ledger'::regclass,'preview_ledger_mode'),
          ('private.nmi_webhook_inbox'::regclass,'preview_webhook_mode'))
        and pg_get_constraintdef(oid) like '%sandbox%')<>3
    then raise exception 'Dedicated #350 billing TEST required'; end if;
  if exists(select from unnest(array['anon','authenticated']) r where
      has_function_privilege(r,'public.nmi_billing_subscription_command(text,jsonb)','execute')
      or has_function_privilege(r,'private.billing_plan_change_command(text,jsonb)','execute')
      or has_table_privilege(r,'private.nmi_billing_plan_changes','select,insert,update,delete'))
    then raise exception 'Unexpected browser grants'; end if;

  begin
    insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data)
      values(actor,actor::text||'@example.invalid',now(),'{"first_name":"Synthetic","last_name":"Finance"}','{}');
    insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope)
      values(actor,'financial','active','complete','assigned');
    insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
      select actor,k,true,actor from unnest(array['crm.view','finance.view','finance.manage']) k;
    insert into public.contacts(id,first_name,last_name,email,country,state,assigned_to)
      values(client,'Synthetic','Billing TEST',client::text||'@example.invalid','CA','ON',actor);
    insert into public.client_memberships(primary_contact_id,program_code,status,currency)
      values(client,'holistic-foundations','pending','CAD') returning * into member;
    -- No password or session is issued. A separate active payer is required.
    insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data,is_anonymous)
      values(payer,client::text||'@example.invalid',now(),'{"first_name":"Synthetic","last_name":"Payer"}','{}',false);
    insert into public.client_access(contact_id,membership_id,user_id,status,needs_onboarding_claim)
      values(client,member.id,payer,'active',false);
    -- Creating active access queues onboarding notifications. Snapshot just those
    -- rows before assigning a plan. Neither setup nor renewal may deliver or add jobs.
    select array_agg(id order by id) into access_jobs from public.notification_delivery_jobs where contact_id=client;
    perform set_config('request.jwt.claim.sub',actor::text,true);
    perform set_config('request.jwt.claim.role','authenticated',true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
    select * into strict initial from public.billing_plans where active and currency='CAD'
      and plan_key='rva_coaching_monthly' and amount_cents=9900 and interval_count=1;
    set local role service_role;
    sub:=(public.nmi_billing_subscription_command('staff_assign',base||jsonb_build_object(
      'actor_id',actor,'membership_id',member.id,'billing_plan_id',initial.id,'token_hash',setup_hash))
      ->>'subscription_id')::uuid;
    staff:=base||jsonb_build_object('actor_id',actor,'subscription_id',sub);
    claim:=public.nmi_billing_subscription_command('token_claim',base||jsonb_build_object(
      'token_hash',setup_hash,'recurring_consent',true,'consent_cents',9900,'consent_interval_months',1));
    perform public.nmi_payment_command('outcome',jsonb_build_object('provider_mode','sandbox','currency','CAD',
      'amount_cents',9900,'reference',claim#>>'{attempt,reference}','status','paid',
      'vault_id','synthetic-rollback','provider_transaction_id',test_id||'1'));
    reset role;

    -- One existing, paid subscription makes both changes. No initial setup
    -- link may rewrite current terms or authorize a subsequent change.
    for cycle_no in 2..3 loop
      select * into strict target from public.billing_plans where active and currency='CAD' and
        ((cycle_no=2 and plan_key='rva_3_month' and amount_cents=26700 and interval_count=3)
         or (cycle_no=3 and plan_key='rva_coaching_monthly' and amount_cents=9900 and interval_count=1));
      select next_charge_at into strict original_due from public.membership_subscriptions
        where id=sub and status='active' and billing_plan_id=initial.id
          and current_period_end=next_charge_at and next_charge_at>now();
      set local role authenticated;
      listed:=public.staff_billing_subscription_list(client)->0;
      reset role;
      if listed->>'subscription_id' is distinct from sub::text or listed->>'can_assign' is distinct from 'false'
         or listed->>'can_change_plan' is distinct from 'true' or listed->>'plan_change' is not null
        then raise exception 'Unexpected active plan controls'; end if;
      offer:=staff||jsonb_build_object('billing_plan_id',target.id,
        'token_hash',encode(sha256(convert_to(gen_random_uuid()::text,'utf8')),'hex'));
      set local role service_role;
      begin
        perform public.nmi_billing_subscription_command('staff_assign',base||jsonb_build_object(
          'actor_id',actor,'membership_id',member.id,'billing_plan_id',target.id,'token_hash',setup_hash));
        raise exception 'Active plan changed without consent';
      exception when raise_exception then if sqlerrm<>'billing_subscription_unavailable' then raise; end if; end;
      reset role;
      begin
        update public.contacts set assigned_to=null where id=client;
        set local role service_role;
        perform public.nmi_billing_subscription_command('staff_change_plan',offer);
        raise exception 'Change accepted outside assigned scope';
      exception when insufficient_privilege then null;
      end;
      set local role service_role;
      begin
        perform public.nmi_billing_subscription_command('staff_change_plan',
          offer||jsonb_build_object('billing_plan_id',initial.id));
        raise exception 'Current plan accepted as a change';
      exception when raise_exception then if sqlerrm<>'billing_plan_unavailable' then raise; end if; end;
      begin
        perform public.nmi_billing_subscription_command('staff_change_plan',offer||'{"sandbox_recipients":[]}');
        raise exception 'Unlisted payer accepted';
      exception when raise_exception then if sqlerrm<>'billing_subscription_unavailable' then raise; end if; end;
      begin
        perform public.nmi_billing_subscription_command('staff_change_plan',offer||jsonb_build_object('token_hash',setup_hash));
        raise exception 'Reused payment setup link accepted';
      exception when raise_exception then if sqlerrm<>'invalid_request' then raise; end if; end;
      perform public.nmi_billing_subscription_command('staff_pause',staff);
      begin
        perform public.nmi_billing_subscription_command('staff_change_plan',offer);
        raise exception 'Paused plan was changed';
      exception when raise_exception then if sqlerrm<>'billing_subscription_unavailable' then raise; end if; end;
      perform public.nmi_billing_subscription_command('staff_resume',staff);

      -- Withdraw a proposal. Its old link must never become usable again.
      details:=public.nmi_billing_subscription_command('staff_change_plan',offer);
      if details->>'status' is distinct from 'proposed'
        then raise exception 'Expected a proposal'; end if;
      if public.nmi_billing_subscription_command('staff_cancel_change',staff||
          jsonb_build_object('change_id',details->'change_id'))->>'status' is distinct from 'cancelled'
        then raise exception 'Withdrawal failed'; end if;
      begin
        perform public.nmi_billing_subscription_command('change_summary',
          base||jsonb_build_object('token_hash',offer->'token_hash'));
        raise exception 'Withdrawn link returned terms';
      exception when raise_exception then if sqlerrm<>'link_unavailable' then raise; end if; end;

      offer:=offer||jsonb_build_object('token_hash',encode(sha256(convert_to(gen_random_uuid()::text,'utf8')),'hex'));
      details:=public.nmi_billing_subscription_command('staff_change_plan',offer);
      change_ref:=(details->>'change_id')::uuid;
      if change_ref is null or details->>'status' is distinct from 'proposed'
        or (details->>'effective_at')::timestamptz is distinct from original_due
        or (details->>'amount_cents')::int is distinct from target.amount_cents
        or (details->>'interval_count')::int is distinct from target.interval_count
        or (details->>'current_amount_cents')::int is distinct from initial.amount_cents
        or (details->>'current_interval_count')::int is distinct from initial.interval_count
        or details->>'currency' is distinct from 'CAD' or details->>'billing_plan_name' is distinct from target.name
        or details::text ~* '"(payer_email|token_hash|vault_id|provider_transaction_id|initial_transaction_id)"'
        or public.nmi_billing_subscription_command('change_summary',
          base||jsonb_build_object('token_hash',offer->'token_hash')) is distinct from details
        then raise exception 'Proposal and payer quote disagree'; end if;
      consent:=base||jsonb_build_object('token_hash',offer->'token_hash','change_id',change_ref,
        'recurring_consent',true,'consent_cents',target.amount_cents,'consent_interval_months',target.interval_count,
        'effective_at',details->'effective_at');
      for bad_input in values
        ('{}'::jsonb),
        (jsonb_build_object('actor_id',actor,'actor_email',client::text||'@example.invalid')),
        (jsonb_build_object('actor_id',gen_random_uuid(),'actor_email',client::text||'@example.invalid')),
        (jsonb_build_object('actor_id',payer,'actor_email','other@example.invalid')),
        (jsonb_build_object('actor_id',payer))
      loop
        begin
          perform public.nmi_billing_subscription_command('confirm_change',consent||bad_input);
          raise exception 'Bearer link or unverified identity authorized a change';
        exception when insufficient_privilege then if sqlerrm<>'verified_sign_in_required' then raise; end if; end;
      end loop;
      consent:=consent||jsonb_build_object('actor_id',payer,'actor_email',client::text||'@example.invalid');
      reset role;
      begin
        update auth.users set email_confirmed_at=null where id=payer;
        set local role service_role;
        perform public.nmi_billing_subscription_command('confirm_change',consent);
        raise exception 'Unconfirmed identity authorized a change';
      exception when insufficient_privilege then if sqlerrm<>'verified_sign_in_required' then raise; end if; end;
      begin
        update public.client_access set status='inactive' where user_id=payer;
        set local role service_role;
        perform public.nmi_billing_subscription_command('confirm_change',consent);
        raise exception 'Inactive member authorized a change';
      exception when insufficient_privilege then if sqlerrm<>'verified_sign_in_required' then raise; end if; end;
      set local role service_role;
      begin
        perform public.nmi_billing_subscription_command('confirm_change',consent||jsonb_build_object('token_hash',setup_hash));
        raise exception 'Payment setup link authorized a change';
      exception when raise_exception then if sqlerrm<>'link_unavailable' then raise; end if; end;
      reset role;
      begin
        update private.nmi_billing_plan_changes set token_expires_at=now()-interval '1 minute' where id=change_ref;
        set local role service_role;
        perform public.nmi_billing_subscription_command('confirm_change',consent);
        raise exception 'Expired consent link accepted';
      exception when raise_exception then if sqlerrm<>'link_unavailable' then raise; end if; end;
      -- A proposal without payer approval must not affect the renewal amount.
      -- The negative case and its pending synthetic attempt are rolled back.
      simulated_due:=now()-make_interval(mins=>4-cycle_no);
      begin
        update public.membership_subscriptions set current_period_end=simulated_due,next_charge_at=simulated_due
          where id=sub;
        update private.nmi_billing_schedules set period_due_at=simulated_due where subscription_id=sub;
        update private.nmi_billing_plan_changes set effective_at=simulated_due,token_expires_at=simulated_due
          where id=change_ref;
        set local role service_role;
        claim:=public.nmi_billing_subscription_command('due_claim',base);
        reset role;
        if (claim#>>'{attempt,amount_cents}')::int is distinct from initial.amount_cents
           or claim#>>'{attempt,billing_subscription_id}' is distinct from sub::text
           or not exists(select from private.nmi_billing_plan_changes where id=change_ref and status='cancelled')
          then raise exception 'Unconfirmed change altered renewal or outlived its cycle'; end if;
        raise exception using errcode='Z0352',message='Rollback unconfirmed renewal';
      exception when sqlstate 'Z0352' then null; end;
      set local role service_role;
      for bad_input in values
        ('{"recurring_consent":false}'::jsonb),
        (jsonb_build_object('consent_cents',initial.amount_cents)),
        (jsonb_build_object('consent_interval_months',initial.interval_count)),
        (jsonb_build_object('change_id',gen_random_uuid())),
        (jsonb_build_object('effective_at',original_due+interval '1 day'))
      loop
        begin
          perform public.nmi_billing_subscription_command('confirm_change',consent||bad_input);
          raise exception 'Incomplete or stale consent accepted';
        exception when raise_exception then if sqlerrm<>'consent_required' then raise; end if; end;
      end loop;
      scheduled:=public.nmi_billing_subscription_command('confirm_change',consent);
      if scheduled->>'status' is distinct from 'scheduled' or scheduled->>'change_id' is distinct from change_ref::text
         or (scheduled->>'effective_at')::timestamptz is distinct from original_due
         or public.nmi_billing_subscription_command('confirm_change',consent) is distinct from scheduled
        then raise exception 'Scheduling or repeated confirmation mismatch'; end if;
      begin
        perform public.nmi_billing_subscription_command('staff_cancel',staff);
        reset role;
        if not exists(select from private.nmi_billing_plan_changes where id=change_ref and status='cancelled')
           or not exists(select from public.membership_subscriptions where id=sub and status='cancelled' and next_charge_at is null)
          then raise exception 'Subscription cancellation left a scheduled change'; end if;
        set local role service_role;
        begin
          perform public.nmi_billing_subscription_command('confirm_change',consent);
          raise exception 'Cancelled subscription retained a valid link';
        exception when raise_exception then if sqlerrm<>'link_unavailable' then raise; end if; end;
        raise exception using errcode='Z0353',message='Rollback cancellation';
      exception when sqlstate 'Z0353' then null; end;
      begin
        perform public.nmi_billing_subscription_command('staff_cancel_change',staff||jsonb_build_object('change_id',change_ref));
        raise exception 'Staff revoked confirmed terms';
      exception when raise_exception then if sqlerrm<>'billing_subscription_unavailable' then raise; end if; end;
      begin
        perform public.nmi_billing_subscription_command('staff_change_plan',offer||
          jsonb_build_object('token_hash',encode(sha256(convert_to(gen_random_uuid()::text,'utf8')),'hex')));
        raise exception 'Staff replaced confirmed terms';
      exception when raise_exception then if sqlerrm<>'billing_subscription_unavailable' then raise; end if; end;
      charge_args:=staff||jsonb_build_object('expected_amount_cents',target.amount_cents,'expected_change_id',change_ref);
      begin
        perform public.nmi_billing_subscription_command('staff_charge_due',charge_args);
        raise exception 'Premature staff renewal';
      exception when raise_exception then if sqlerrm<>'billing_subscription_not_due' then raise; end if; end;
      if public.nmi_billing_subscription_command('due_claim',base) is not null
        then raise exception 'Premature automatic renewal'; end if;
      reset role;
      if target.interval_count=1 then
        begin
          perform private.check_coaching_renewal(client,gen_random_uuid());
          raise exception 'Competing enrollment ignored approved future monthly change';
        exception when raise_exception then if sqlerrm<>'billing_enrollment_autopay_exists' then raise; end if; end;
      end if;
      set local role authenticated;
      listed:=public.staff_billing_subscription_list(client)->0;
      reset role;
      if listed->>'billing_plan_id' is distinct from initial.id::text
         or (listed->>'amount_cents')::int is distinct from initial.amount_cents
         or (listed->>'next_charge_at')::timestamptz is distinct from original_due
         or listed#>>'{plan_change,status}' is distinct from 'scheduled'
         or listed#>>'{plan_change,change_id}' is distinct from change_ref::text
         or not exists(select from private.nmi_billing_plan_changes where id=change_ref
           and subscription_id=sub and status='scheduled' and effective_at=original_due and consent_at is not null and consent_by=payer)
         or (select count(*) from private.nmi_payment_attempts where contact_id=client)<>cycle_no-1
        then raise exception 'Scheduled change mutated current terms or created a charge'; end if;

      -- Move only this uncommitted fixture across its renewal boundary. Compare
      -- each previously quoted date separately from the simulated charge time.
      update public.membership_subscriptions set current_period_end=simulated_due,next_charge_at=simulated_due
        where id=sub;
      update private.nmi_billing_schedules set period_due_at=simulated_due where subscription_id=sub;
      update private.nmi_billing_plan_changes set effective_at=simulated_due where id=change_ref;
      if cycle_no=2 then
        -- A stale scheduled quote must not collect either amount. A second,
        -- independently due subscriber must still reach the next worker call.
        begin
          update private.nmi_billing_plan_changes set billing_plan_name='Obsolete quote' where id=change_ref;
          insert into public.contacts(id,first_name,last_name,email,country,state,assigned_to)
            values(other_contact,'Synthetic','Queue TEST',other_contact::text||'@example.invalid','CA','ON',actor);
          insert into public.client_memberships(primary_contact_id,program_code,status,currency)
            values(other_contact,'holistic-foundations','pending','CAD') returning id into other_membership;
          other_base:=base||jsonb_build_object('sandbox_recipients',
            jsonb_build_array(client::text||'@example.invalid',other_contact::text||'@example.invalid'));
          set local role service_role;
          other_sub:=(public.nmi_billing_subscription_command('staff_assign',other_base||jsonb_build_object(
            'actor_id',actor,'membership_id',other_membership,'billing_plan_id',initial.id,'token_hash',other_hash))
            ->>'subscription_id')::uuid;
          claim:=public.nmi_billing_subscription_command('token_claim',other_base||jsonb_build_object(
            'token_hash',other_hash,'recurring_consent',true,'consent_cents',9900,'consent_interval_months',1));
          perform public.nmi_payment_command('outcome',jsonb_build_object('provider_mode','sandbox','currency','CAD',
            'amount_cents',9900,'reference',claim#>>'{attempt,reference}','status','paid',
            'vault_id','synthetic-queue','provider_transaction_id',test_id||'9'));
          reset role;
          update public.membership_subscriptions
            set current_period_end=simulated_due+interval '5 seconds',next_charge_at=simulated_due+interval '5 seconds'
            where id=other_sub;
          update private.nmi_billing_schedules set period_due_at=simulated_due+interval '5 seconds'
            where subscription_id=other_sub;
          set local role service_role;
          if public.nmi_billing_subscription_command('due_claim',other_base) is not null
            then raise exception 'Stale mandate returned a charge'; end if;
          claim:=public.nmi_billing_subscription_command('due_claim',other_base);
          reset role;
          if claim#>>'{attempt,billing_subscription_id}' is distinct from other_sub::text
             or not exists(select from public.membership_subscriptions where id=sub and status='paused'
               and next_charge_at is null and billing_plan_id=initial.id)
             or not exists(select from private.nmi_billing_schedules where subscription_id=sub
               and failure_category='billing_details_changed' and current_attempt_id is null)
             or exists(select from private.nmi_payment_attempts where billing_subscription_id=sub and membership_cycle=cycle_no)
            then raise exception 'Stale change blocked next member or allowed collection'; end if;
          raise exception using errcode='Z0356',message='Rollback stale change hold';
        exception when sqlstate 'Z0356' then null; end;
      end if;
      set local role service_role;
      for bad_input in values
        (staff),
        (charge_args||jsonb_build_object('expected_amount_cents',initial.amount_cents)),
        (charge_args||jsonb_build_object('expected_change_id',gen_random_uuid()))
      loop
        begin
          perform public.nmi_billing_subscription_command('staff_charge_due',bad_input);
          raise exception 'Stale staff price allowed renewal';
        exception when raise_exception then if sqlerrm<>'consent_required' then raise; end if; end;
      end loop;
      begin
        perform public.nmi_billing_subscription_command('staff_external',staff||jsonb_build_object(
          'amount_cents',initial.amount_cents,'received_at',now(),'method_note','TEST'));
        raise exception 'Manual entry bypassed confirmed terms';
      exception when raise_exception then if sqlerrm<>'billing_subscription_unavailable' then raise; end if; end;
      if cycle_no=2 then
        claim:=public.nmi_billing_subscription_command('staff_charge_due',charge_args);
      else
        claim:=public.nmi_billing_subscription_command('due_claim',base);
      end if;
      if claim#>>'{attempt,billing_subscription_id}' is distinct from sub::text
         or (claim#>>'{attempt,membership_cycle}')::int is distinct from cycle_no
         or claim#>>'{attempt,purpose}' is distinct from 'membership_renewal'
         or (claim#>>'{attempt,amount_cents}')::int is distinct from target.amount_cents
         or claim->>'description' is distinct from target.name
         or claim->>'vault_id' is distinct from 'synthetic-rollback'
         or claim->>'initial_transaction_id' is distinct from (test_id||'1')
         or public.nmi_billing_subscription_command('due_claim',base) is not null
        then raise exception 'Incorrect or duplicate renewal'; end if;
      -- A declined renewal should keep the approved price during staff retry.
      -- Undo the decline and retry before exercising the successful outcome.
      begin
        perform public.nmi_payment_command('outcome',jsonb_build_object('provider_mode','sandbox',
          'currency','CAD','status','failed','failure_code','nmi_202','amount_cents',target.amount_cents,
          'reference',claim#>>'{attempt,reference}'));
        if public.nmi_billing_subscription_command('due_claim',base) is not null
          then raise exception 'Automatic duplicate after decline'; end if;
        retried:=public.nmi_billing_subscription_command('staff_retry',staff);
        if (retried#>>'{attempt,membership_cycle}')::int is distinct from cycle_no
           or (retried#>>'{attempt,amount_cents}')::int is distinct from target.amount_cents
           or retried#>>'{attempt,id}' is not distinct from claim#>>'{attempt,id}'
          then raise exception 'Retry did not preserve approved cycle and terms'; end if;
        raise exception using errcode='Z0354',message='Rollback decline and retry';
      exception when sqlstate 'Z0354' then null; end;
      outcome:=jsonb_build_object('provider_mode','sandbox','currency','CAD','status','paid',
        'amount_cents',target.amount_cents,'reference',claim#>>'{attempt,reference}',
        'provider_transaction_id',test_id||cycle_no::text);
      perform public.nmi_payment_command('outcome',outcome);
      perform public.nmi_payment_command('outcome',outcome);
      invoices:=public.payment_invoice_command('list',jsonb_build_object('actor_id',actor,'contact_id',client));
      reset role;
      select next_charge_at into strict following_due from public.membership_subscriptions
        where id=sub and billing_plan_id=target.id and status='active'
          and current_period_start=simulated_due and current_period_end=next_charge_at;
      if following_due is distinct from simulated_due+make_interval(months=>target.interval_count)
         or not exists(select from private.nmi_billing_plan_changes where id=change_ref and status='applied'
           and subscription_id=sub and effective_at=simulated_due and consent_at is not null)
         or not exists(select from private.nmi_billing_schedules where subscription_id=sub
           and amount_cents=target.amount_cents and interval_months=target.interval_count
           and period_due_at=following_due and cycle=cycle_no+1 and current_attempt_id is null)
         or (select count(*) from private.nmi_payment_attempts where contact_id=client)<>cycle_no
         or (select count(*) from private.nmi_payment_ledger where contact_id=client and status='succeeded')<>cycle_no
         or (select count(*) from private.nmi_billing_history where subscription_id=sub
             and cycle=cycle_no and action='plan_changed' and amount_cents=target.amount_cents and recorded_by=payer)<>1
         or jsonb_array_length(invoices) is distinct from cycle_no
         or exists(select from jsonb_array_elements(invoices) i where i->>'kind' is distinct from 'subscription'
             or i->>'status' is distinct from 'paid' or i->>'can_send' is distinct from 'false'
             or i->>'can_checkout' is distinct from 'false')
         or not exists(select from private.payment_invoices i join private.nmi_billing_history h
           on h.id=i.subscription_payment_id where h.subscription_id=sub and h.cycle=cycle_no
             and i.total_cents=target.amount_cents and i.description=target.name)
        then raise exception 'Applied terms, dates, ledger or invoices mismatch'; end if;
      rows_out:=rows_out||jsonb_build_array(jsonb_build_object(
        'from_cents',initial.amount_cents,'to_cents',target.amount_cents,'months',target.interval_count,
        'quoted_effective_utc',original_due,'simulated_boundary_utc',simulated_due,'next_due_utc',following_due,
        'path',case when cycle_no=2 then 'staff_charge_due' else 'due_claim' end,
        'renewal_cents',claim#>'{attempt,amount_cents}','cycle',cycle_no,'paid_invoices',jsonb_array_length(invoices),
        'verified_payer_required',true,'staff_approval_denied',true,'consent_replay_safe',true,'duplicates_blocked',true,'terms_deferred',true,
        'unapproved_kept_old_price',true,'cancel_revoked_change',true,
        'decline_retry_cents',retried#>'{attempt,amount_cents}'));
      initial:=target;
    end loop;
    if (select array_agg(id order by id) from public.notification_delivery_jobs where contact_id=client)
        is distinct from access_jobs
      or exists(select from public.notification_delivery_jobs where contact_id=client
        and (sent_at is not null or coalesce(attempt_count,0)<>0))
      or exists(select from private.payment_requests where contact_id=client)
      or exists(select from private.payment_invoices where contact_id=client and send_started_at is not null)
      or (select to_jsonb(m) from public.client_memberships m where id=member.id) is distinct from to_jsonb(member)
      then raise exception 'Unexpected jobs % requests % sends % membership fields %',
       (select count(*) from public.notification_delivery_jobs where contact_id=client),
       (select count(*) from private.payment_requests where contact_id=client),
       (select count(*) from private.payment_invoices where contact_id=client and send_started_at is not null),
       (select array_agg(k) from public.client_memberships m cross join lateral jsonb_object_keys(to_jsonb(m)) k
          where m.id=member.id and to_jsonb(m)->k is distinct from to_jsonb(member)->k); end if;
    raise exception using errcode='Z0350',message='Rollback synthetic subscription';
  exception when sqlstate 'Z0350' then did_rollback:=true;
  end;
  if not did_rollback or jsonb_array_length(rows_out)<>2
     or exists(select from auth.users where id in (actor,payer))
     or exists(select from public.client_access where user_id=payer)
     or exists(select from public.contacts where id in (client,other_contact))
     or exists(select from public.notification_delivery_jobs where contact_id in (client,other_contact))
     or exists(select from public.client_memberships where id=member.id)
     or exists(select from public.membership_subscriptions where id=sub)
     or exists(select from private.nmi_billing_schedules where subscription_id=sub)
     or exists(select from private.nmi_billing_plan_changes where subscription_id=sub)
     or exists(select from private.nmi_billing_history where subscription_id=sub)
     or exists(select from private.nmi_payment_attempts where contact_id=client)
     or exists(select from private.nmi_payment_ledger where contact_id=client)
     or exists(select from private.payment_invoices where contact_id=client)
    then raise exception 'Subscription rollback incomplete'; end if;
  perform set_config('rva.active_plan_proof',jsonb_build_object('proof','One synthetic subscription, simulated outcomes and due dates',
    'changes',rows_out,'stale_terms_paused',true,'next_member_claimed',true,'scope_enforced',true,'withdrawn_link_rejected',true,'stale_consent_rejected',true,
    'rollback_verified',true,'onboarding_jobs_rolled_back',coalesce(cardinality(access_jobs),0),'new_billing_jobs',0)::text,true);
end;
$proof$;
select current_setting('rva.active_plan_proof')::jsonb as result;
