-- Isolated TEST only. No address, outbound operation, staff impersonation or persistent fixture.
do $test$
declare
  c uuid; j uuid; a public.journey_enrollment_activations; r private.payment_requests;
  p public.program_plan_prices; plan public.program_product_plans;
  request_data jsonb; issued uuid; evidence jsonb; fixture text;
  cases jsonb := '[]'; q jsonb; inputs jsonb; option_name text; expected integer;
  tmp jsonb; first_due timestamptz;
begin
  if not exists (select from supabase_migrations.schema_migrations where name='test_pr333_ci_new_rva333_test_evidence_only')
     or not exists (select from private.payment_configuration where singleton and provider_mode='sandbox' and enabled)
     or exists (select from private.payment_requests where provider_mode is distinct from 'sandbox')
     or exists (select from public.contacts where email='')
     or exists (select from private.payment_requests where payer_email='')
  then raise exception 'Isolated enrollment TEST and unique empty recipient required'; end if;
  select * into strict p from public.program_plan_prices where plan_code='holistic_foundations_3_month'
    and market_code='CA' and currency='CAD' and active and checkout_state='sandbox_ready' and amount_cents=8900;
  select * into strict plan from public.program_product_plans where plan_code=p.plan_code;
  foreach fixture in array array['payment-label','absent','catalog'] loop
    begin
      c:=gen_random_uuid(); evidence:=null;
      insert into public.contacts(id,first_name,last_name,country,state,email,record_kind)
        values(c,'Synthetic','Enrollment TEST','CA','ON','','crm');
      j:=public.ensure_contact_journey(c,'direct_membership','{"source":"round4_rollback"}');
      insert into public.journey_enrollment_activations(contact_id,journey_id,journey_step_id,program_code,program_name,
        plan_code,plan_price_id,market_code,merchant_route,billing_choice,billing_cadence,amount_cents,currency,
        commitment_months,coverage_months,minimum_contract_amount_cents,post_commitment_behavior)
      select c,j,s.id,plan.program_code,pc.name,p.plan_code,p.id,p.market_code,
        case fixture when 'payment-label' then 'CA_NMI' when 'catalog' then p.merchant_route end,
        'monthly',plan.billing_cadence,p.amount_cents,p.currency,plan.minimum_commitment_months,plan.coverage_months,
        plan.minimum_contract_amount_cents,plan.post_commitment_behavior
      from public.contact_journey_steps s cross join public.program_catalog pc
      where s.journey_id=j and s.step_key='payment_agreement' and pc.program_code=plan.program_code
      returning * into strict a;
      request_data:=jsonb_build_object('product','program_plan','plan_code',p.plan_code,'activation_id',a.id,
        'currency',p.currency,'schedule',jsonb_build_array(jsonb_build_object('amount_cents',p.amount_cents,'due_at',now())));
      if a.merchant_route is distinct from p.merchant_route then raise exception 'Wrong insert route'; end if;
      issued:=private.insert_payment_request_for_gateway(c,request_data,encode(extensions.gen_random_bytes(32),'hex'),gen_random_uuid(),null,'nmi','sandbox');
      select * into strict r from private.payment_requests where activation_id=a.id;
      if (r.id,r.contact_id,r.plan_code,r.plan_price_id,r.currency,r.total_cents,r.minimum_commitment_months,
          r.minimum_contract_amount_cents,r.post_commitment_behavior,r.merchant_route,r.provider_mode,r.plan)
        is distinct from (issued,a.contact_id,a.plan_code,a.plan_price_id,a.currency,a.amount_cents,a.commitment_months,
          a.minimum_contract_amount_cents,a.post_commitment_behavior,'CA_NMI'::text,'sandbox'::text,'monthly'::text)
        or r.total_cents<>8900 or r.minimum_contract_amount_cents<>26700 or r.minimum_commitment_months<>3
        or not private.nmi_initial_prepayment_available(r)
        or (select count(*) from public.journey_enrollment_activations where contact_id=c)<>1
      then raise exception 'Incorrect term or join'; end if;
      begin
        perform private.insert_payment_request_for_gateway(c,request_data,encode(extensions.gen_random_bytes(32),'hex'),gen_random_uuid(),null,'nmi','sandbox');
        raise exception 'Duplicate request allowed';
      exception when raise_exception then
        if sqlerrm<>'enrollment_payment_request_exists' then raise; end if;
      end;
      update public.journey_enrollment_activations set merchant_route='CA_NMI' where id=a.id returning * into strict a;
      if a.merchant_route is distinct from p.merchant_route then raise exception 'Catalog key overwritten'; end if;
      begin
        update public.journey_enrollment_activations set merchant_route='US_NMI' where id=a.id;
        raise exception 'Wrong market allowed';
      exception when invalid_parameter_value then
        if sqlerrm <> 'Enrollment price and catalog route disagree' then raise; end if;
      end;
      evidence:=jsonb_build_object('input',fixture,'activation_id',a.id,'payment_request_id',r.id,
        'price_id',r.plan_price_id,'catalog_route',a.merchant_route,'request_route',r.merchant_route,
        'plan',r.plan_code,'currency',r.currency,'cents',r.total_cents,'minimum_cents',r.minimum_contract_amount_cents,
        'minimum_months',r.minimum_commitment_months,'end_rule',r.post_commitment_behavior,
        'one_to_one',true,'duplicate_rejected',true,'overwrite_corrected',true,'wrong_market_rejected',true);
      foreach option_name in array array['monthly','prepaid'] loop
        expected:=case when option_name='prepaid' then 26700 else 8900 end;
        inputs:=jsonb_build_object('token_hash',r.token_hash,'provider_mode','sandbox','enrollment_payment_option',option_name);
        begin
          perform public.nmi_checkout_command('context',inputs);
          raise exception 'Missing consent accepted';
        exception when raise_exception then
          if sqlerrm<>'consent_required' then raise; end if;
        end;
        -- Explicit consent below belongs only to this addressless, rolled-back simulation.
        inputs:=inputs||'{"recurring_consent":true,"consent_version":"payments-v1"}'::jsonb;
        q:=public.nmi_checkout_command('context',inputs);
        if (q->>'amount_cents')::int is distinct from expected then raise exception 'Unexpected quote'; end if;
        begin
          q:=public.nmi_checkout_command('claim',inputs);
          if (q#>>'{attempt,amount_cents}')::int is distinct from expected then raise exception 'Decline amount'; end if;
          perform public.nmi_payment_command('outcome',jsonb_build_object('currency','CAD','provider_mode','sandbox',
            'amount_cents',expected,'reference',q#>>'{attempt,reference}','status','failed','failure_code','nmi_202'));
          if not exists(select from private.payment_requests where id=r.id and recurring_state='payment_method_required')
            then raise exception 'Decline missing'; end if;
          begin
            perform public.nmi_checkout_command('context',inputs);
            raise exception 'Anonymous retry accepted';
          exception when raise_exception then
            if sqlerrm<>'verified_sign_in_required' then raise; end if;
          end;
          raise exception using errcode='Z0401',message='Undo synthetic decline';
        exception when sqlstate 'Z0401' then null; end;
        begin
          q:=public.nmi_checkout_command('claim',inputs);
          if (q#>>'{attempt,amount_cents}')::int is distinct from expected then raise exception 'Initial amount'; end if;
          perform public.nmi_payment_command('outcome',jsonb_build_object('currency','CAD','provider_mode','sandbox',
            'amount_cents',expected,'reference',q#>>'{attempt,reference}','status','paid',
            'provider_transaction_id','998804001','vault_id','round4-rollback'));
          select next_subscription_due_at into strict first_due from private.payment_requests where id=r.id and recurring_state='active';
          if first_due is null or abs(extract(epoch from first_due-(now()+make_interval(months=>expected/8900))))>60
            or not exists(select from private.payment_installments where request_id=r.id and number=2 and amount_cents=8900 and due_at=first_due)
            or not exists(select from private.nmi_enrollment_billing where payment_request_id=r.id and status='active' and vault_id='round4-rollback')
            or not exists(select from public.journey_enrollment_activations x where x.id=a.id and x.agreement_status='not_sent'
                and x.merchant_route=p.merchant_route and not private.enrollment_gates_complete(x))
          then raise exception 'Unexpected schedule, mandate or lifecycle state'; end if;
          begin
            perform public.nmi_enrollment_recurring_command('cancel',jsonb_build_object('provider_mode','sandbox','activation_id',a.id));
            raise exception 'Anonymous cancellation accepted';
          exception when raise_exception then
            if sqlerrm<>'link_unavailable' then raise; end if;
          end;
          update private.payment_installments set due_at=now()-interval '1 minute' where request_id=r.id and number=2;
          update private.payment_requests set next_subscription_due_at=now()-interval '1 minute' where id=r.id;
          q:=public.nmi_enrollment_recurring_command('due_claim','{"currencies":["CAD"],"provider_mode":"sandbox","sandbox_recipients":[""]}'::jsonb);
          if q is not null or not exists(select from private.nmi_enrollment_billing where payment_request_id=r.id and status='hold')
            or not exists(select from private.payment_requests where id=r.id and recurring_state='attention' and next_subscription_due_at is null)
            or (select count(*) from private.nmi_payment_attempts where contact_id=c)<>1
          then raise exception 'Hold missing or second attempt released'; end if;
          tmp:=jsonb_build_object('initial_cents',expected,'renewal_cents',8900,'first_due',first_due,
            'declined','payment_method_required','retry_blocked','verified_sign_in_required',
            'anonymous_cancel','link_unavailable','simulated_vault',true,'consent_required',true,
            'agreement','not_sent','hold','attention','next_due_cleared',true,'renewal_attempts',0);
          raise exception using errcode='Z0402',message='Undo synthetic schedule';
        exception when sqlstate 'Z0402' then null; end;
        if exists(select from private.nmi_payment_attempts where contact_id=c)
          or exists(select from private.nmi_enrollment_billing where payment_request_id=r.id)
          or not exists(select from private.payment_requests rr where rr.id=r.id and to_jsonb(rr)=to_jsonb(r))
          then raise exception 'Schedule rollback incomplete'; end if;
        evidence:=evidence||jsonb_build_object(option_name,tmp);
      end loop;
      raise exception using errcode='Z0400',message='Undo synthetic case';
    exception when sqlstate 'Z0400' then null; end;
    if evidence is null or exists(select from public.contacts where id=c)
       or exists(select from public.journey_enrollment_activations where contact_id=c)
       or exists(select from private.payment_requests where contact_id=c)
       or exists(select from private.nmi_payment_attempts where contact_id=c)
    then raise exception 'Synthetic case did not roll back'; end if;
    cases:=cases||jsonb_build_array(evidence||'{"rollback_verified":true}'::jsonb);
  end loop;
  perform set_config('rva.round4',cases::text,true);
end $test$;
select clock_timestamp() observed_at,current_setting('rva.round4')::jsonb evidence;
