-- Only for nqijwrtgnivvkocwqkmh, rva-nmi-billing-preview-336, non-default.
-- Verify project ID externally first. The staging settings are inherited.
-- Run as one statement. No Auth writes, invitations, messages, payments, signatures or access grants.
do $fixture$
declare
  tag constant text := 'rva-payments-round3-pr350';
  enrollment_email constant text := 'delivered+rva-round3-350@resend.dev';
  coaching_email constant text := 'delivered+rva-round3-coaching-350@resend.dev';
  recipient text;
  kind text;
  payer public.contacts;
  catalog public.program_catalog;
  product public.program_product_plans;
  price public.program_plan_prices;
  journey uuid;
  step_id uuid;
  activation uuid;
  meta jsonb;
  created int := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended(tag,0));
  if not exists(select from public.app_runtime_config where config_key='deployment_environment'
      and active and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic'
      and config_value->>'supabase_ref'='bvooallokgfktssadsrv')
    or not exists(select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
    or (select count(*) from pg_constraint where connamespace='private'::regnamespace and convalidated
        and conname in ('preview_attempt_mode','preview_ledger_mode','preview_webhook_mode'))<>3
    or not exists(select from supabase_migrations.schema_migrations where version='20261217033112'
      and name='preview_20261216234349_member_transaction_invoices')
    or not exists(select from supabase_migrations.schema_migrations where version='20261216015212'
      and name='preview_20261214184259_rva_336_staging_billing_bridge')
  then raise exception 'Verified isolated billing TEST schema required'; end if;

  select * into strict catalog from public.program_catalog where program_code='holistic-foundations' and active;
  select * into strict product from public.program_product_plans where program_code=catalog.program_code
    and plan_code='holistic_foundations_3_month' and active and billing_cadence='monthly'
    and minimum_commitment_months=3 and minimum_contract_amount_cents=26700
    and post_commitment_behavior='continues_month_to_month' and billing_interval_count=1
    and effective_from<=now() and (effective_until is null or effective_until>now());
  select * into strict price from public.program_plan_prices where plan_code=product.plan_code
    and active and market_code='CA' and currency='CAD' and amount_cents=9900
    and merchant_route='CA_NMI' and checkout_state='sandbox_ready' and effective_from<=now()
    and (effective_until is null or effective_until>now());
  if not exists(select from public.payment_merchant_routes where route_key=price.merchant_route
      and configuration_state='sandbox_ready' and provider_code='nmi' and market_code='CA' and currency='CAD')
    or not exists(select from public.billing_plans where plan_key='rva_coaching_monthly' and active
      and currency='CAD' and amount_cents=9900 and interval_count=1)
  then raise exception 'Required TEST catalog unavailable'; end if;

  foreach recipient in array array[enrollment_email,coaching_email] loop
    kind := case when recipient=enrollment_email then 'Enrollment' else 'Coaching' end;
    select * into payer from public.contacts where lower(trim(email))=recipient for update;
    if found then
      if (select count(*) from public.contacts where lower(trim(email))=recipient)<>1
         or (payer.first_name,payer.last_name,payer.first_source,payer.country,payer.state,payer.record_kind)
            is distinct from ('Synthetic',kind||' TEST',tag,'CA','ON','crm')
         or exists(select from auth.users u where lower(trim(u.email))=recipient
             and not exists(select from public.profiles pr where pr.user_id=u.id and pr.contact_id=payer.id))
      then raise exception 'Ambiguous or mismatched TEST contact. No changes made'; end if;
    else
      if exists(select from auth.users where lower(trim(email))=recipient) then
        raise exception 'Email already belongs to a login. No changes made';
      end if;
      insert into public.contacts(first_name,last_name,email,country,state,record_kind,first_source,last_source)
      values('Synthetic',kind||' TEST',recipient,'CA','ON','crm',tag,tag) returning * into payer;
      created:=created+1;
      meta:=jsonb_build_object('source',tag,'fixture',kind);
      if recipient=coaching_email then
        -- Keep managed setup separate from the enrollment agreement, even at the same price.
        insert into public.client_memberships(primary_contact_id,program_code,status,currency,metadata)
        values(payer.id,catalog.program_code,'pending','CAD',meta);
      else
        if (private.plan_eligibility(payer.id,product.plan_code)->>'eligible')::boolean is not true
          or private.normalized_contact_market(payer.country) is distinct from price.market_code
          or private.coaching_province(payer.state) is distinct from 'ON'
        then raise exception 'Enrollment unavailable for synthetic TEST contact'; end if;
        journey:=public.ensure_contact_journey(payer.id,'direct_membership',meta);
        select id into strict step_id from public.contact_journey_steps where journey_id=journey and step_key='payment_agreement';
        meta:=meta||jsonb_build_object('enrollment_plan',jsonb_build_object(
          'program_code',catalog.program_code,'display_name',product.display_name,'plan_code',product.plan_code,
          'price_id',price.id,'market_code',price.market_code,'currency',price.currency,
          'merchant_route',price.merchant_route,'billing_interval_months',product.billing_interval_count,
          'billing_cadence',product.billing_cadence,'minimum_commitment_months',product.minimum_commitment_months,
          'amount_cents',price.amount_cents,'minimum_contract_amount_cents',product.minimum_contract_amount_cents,
          'post_commitment_behavior',product.post_commitment_behavior,'checkout_state',price.checkout_state));
        insert into public.journey_enrollment_activations(contact_id,journey_id,journey_step_id,program_code,program_name,
          plan_code,plan_price_id,market_code,merchant_route,billing_choice,billing_cadence,amount_cents,currency,
          commitment_months,coverage_months,minimum_contract_amount_cents,post_commitment_behavior,metadata)
        values(payer.id,journey,step_id,catalog.program_code,catalog.name,product.plan_code,price.id,price.market_code,
          price.merchant_route,'monthly',product.billing_cadence,price.amount_cents,price.currency,
          product.minimum_commitment_months,product.coverage_months,product.minimum_contract_amount_cents,
          product.post_commitment_behavior,meta) returning id into activation;
        -- The staging trigger creates the membership, onboarding access and unsent agreement.
        -- Only populate the new membership's catalog snapshot, never modify an earlier agreement.
        update public.client_memberships set plan_code=product.plan_code,plan_price_id=price.id,market_code=price.market_code,
          merchant_route=price.merchant_route,billing_cadence=product.billing_cadence,coverage_months=product.coverage_months,
          minimum_contract_amount_cents=product.minimum_contract_amount_cents,post_commitment_behavior=product.post_commitment_behavior,
          metadata=coalesce(metadata,'{}'::jsonb)||meta
          where primary_contact_id=payer.id and activation_id=activation and status='pending' and plan_code is null;
        if not found then raise exception 'Missing newly provisioned enrollment membership'; end if;
      end if;
    end if;

    if (select count(*) from public.client_memberships where primary_contact_id=payer.id)<>1
       or not exists(select from public.client_memberships m where m.primary_contact_id=payer.id and m.status='pending'
          and m.program_code=catalog.program_code and m.currency='CAD' and m.metadata->>'source'=tag
          and m.metadata->>'fixture'=kind and ((recipient=coaching_email and m.activation_id is null)
            or (recipient=enrollment_email and m.plan_price_id=price.id and m.amount_cents=price.amount_cents
              and m.plan_code=product.plan_code and m.commitment_months=product.minimum_commitment_months
              and exists(select from public.journey_enrollment_activations a
                join public.client_access ca on ca.membership_id=m.id and ca.contact_id=a.contact_id
                join public.client_agreements g on g.membership_id=m.id and g.activation_id=a.id and g.contact_id=a.contact_id
                where a.id=m.activation_id and a.contact_id=payer.id and a.plan_price_id=price.id
                  and a.plan_code=product.plan_code and a.amount_cents=price.amount_cents
                  and a.payment_status='pending' and a.agreement_status='not_sent' and a.access_status='pending'
                  and ca.status='onboarding' and ca.needs_onboarding_claim and g.status='not_sent'))))
       or exists(select from public.client_access ca where ca.contact_id=payer.id
          and (recipient=coaching_email or (ca.user_id is not null and not exists (
            select from auth.users u join public.profiles pr on pr.user_id=u.id
            where u.id=ca.user_id and pr.contact_id=ca.contact_id and lower(trim(u.email))=recipient))))
       or exists(select from public.notification_delivery_jobs where contact_id=payer.id)
       or exists(select from public.journey_access_links where contact_id=payer.id)
       or exists(select from private.payment_requests where contact_id=payer.id)
       or exists(select from private.nmi_payment_attempts where contact_id=payer.id)
       or exists(select from public.payment_records where contact_id=payer.id)
       or exists(select from public.membership_subscriptions where contact_id=payer.id)
    then raise exception 'TEST fixture state differs or activity has started. No changes made'; end if;
  end loop;
  perform set_config('rva.round3_fixture',jsonb_build_object('created_contacts',created,'verified_contacts',2,
    'pending_memberships',2,'linked_enrollments',1,'auth_writes',0,'sends',0,'payment_attempts',0)::text,true);
end
$fixture$;
select current_setting('rva.round3_fixture')::jsonb as result;
