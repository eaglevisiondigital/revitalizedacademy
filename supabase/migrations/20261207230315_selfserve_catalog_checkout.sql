-- Resolve new purchases from the active catalog and preserve enrollment and checkout snapshots.
BEGIN;

ALTER TABLE private.payment_requests DROP CONSTRAINT payment_requests_product_check;
ALTER TABLE private.payment_requests ADD CONSTRAINT payment_requests_product_check
  CHECK (product IN ('webinar','program_plan','catalog_item','coaching','custom'));
ALTER TABLE private.payment_requests
  ADD COLUMN catalog_item_id uuid REFERENCES private.selfserve_catalog_items(id),
  ADD COLUMN item_description text,
  ADD CONSTRAINT payment_requests_catalog_item_snapshot CHECK (
    (product='catalog_item' AND catalog_item_id IS NOT NULL AND item_description IS NOT NULL)
    OR (product<>'catalog_item' AND catalog_item_id IS NULL AND item_description IS NULL)
  );
ALTER TABLE private.payment_requests DROP CONSTRAINT payment_requests_market_route;
ALTER TABLE private.payment_requests ADD CONSTRAINT payment_requests_market_route CHECK (
  (country='CA' AND currency='CAD' AND merchant_route='CA_AUTHORIZE_NET')
  OR (country='US' AND currency='USD' AND merchant_route='US_AUTHORIZE_NET')
  OR (country='GB' AND currency='GBP' AND merchant_route='GB_PAYMENT_PROVIDER_PENDING')
  OR (
    ((country='CA' AND currency='CAD' AND merchant_route='CA_NMI')
      OR (country='US' AND currency='USD' AND merchant_route='US_NMI'))
    AND (plan='one_time' OR (
      plan='monthly' AND product='program_plan' AND activation_id IS NOT NULL
      AND minimum_commitment_months IS NOT NULL
      AND minimum_contract_amount_cents::bigint IS NOT DISTINCT FROM total_cents::bigint*minimum_commitment_months
      AND post_commitment_behavior IS NOT DISTINCT FROM 'continues_month_to_month'
    ))
  )
);

CREATE FUNCTION private.insert_catalog_item_payment_request(
  p_contact uuid,p_item uuid,p_hash text,p_nonce uuid,p_actor uuid,p_mode text,
  p_currency text,p_expected_cents integer,p_due timestamptz,p_expires timestamptz
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE item private.selfserve_catalog_items; contact public.contacts; request_id uuid; market text;
BEGIN
  IF p_mode IS DISTINCT FROM 'sandbox' OR NOT EXISTS (SELECT 1 FROM private.payment_configuration
    WHERE singleton AND enabled AND provider_mode=p_mode)
  THEN RAISE EXCEPTION 'payments_unavailable'; END IF;

  SELECT * INTO item FROM private.selfserve_catalog_items WHERE id=p_item AND active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'item_not_available'; END IF;
  IF p_currency IS DISTINCT FROM item.currency OR p_expected_cents IS DISTINCT FROM item.amount_cents
    THEN RAISE EXCEPTION 'item_not_available'; END IF;
  SELECT * INTO contact FROM public.contacts WHERE id=p_contact FOR SHARE;
  IF nullif(trim(contact.email),'') IS NULL THEN RAISE EXCEPTION 'verified_sign_in_required'; END IF;
  market:=CASE item.currency WHEN 'CAD' THEN 'CA' WHEN 'USD' THEN 'US' END;
  IF market IS NULL OR (nullif(trim(contact.country),'') IS NOT NULL
      AND private.normalized_contact_market(contact.country) IS DISTINCT FROM market)
    THEN RAISE EXCEPTION 'item_market_unavailable'; END IF;
  IF p_due IS NULL OR p_due<now()-interval '5 minutes' OR p_expires<=greatest(p_due,now())
    THEN RAISE EXCEPTION 'invalid_due_date'; END IF;

  INSERT INTO private.payment_requests(contact_id,token_hash,nonce,product,catalog_item_id,item_description,description,
    payer_name,payer_email,country,currency,merchant_route,provider_mode,plan,total_cents,created_by,expires_at)
  VALUES(contact.id,p_hash,p_nonce,'catalog_item',item.id,item.description,item.title,
    concat_ws(' ',contact.first_name,contact.last_name),lower(contact.email),market,item.currency,market||'_NMI',
    p_mode,'one_time',item.amount_cents,p_actor,p_expires) RETURNING id INTO request_id;
  INSERT INTO private.payment_installments(request_id,number,amount_cents,due_at)
  VALUES(request_id,1,item.amount_cents,p_due);
  RETURN request_id;
END;
$$;
REVOKE ALL ON FUNCTION private.insert_catalog_item_payment_request(uuid,uuid,text,uuid,uuid,text,text,integer,timestamptz,timestamptz)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.start_catalog_item_checkout(
  p_item_id uuid,p_nonce uuid,p_token_hash text,p_actor uuid,p_provider_mode text,p_currency text,p_amount_cents integer
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE buyer_email text; buyer_contacts uuid[]; buyer_contact uuid;
BEGIN
  SELECT lower(email) INTO buyer_email FROM auth.users WHERE id=p_actor AND email_confirmed_at IS NOT NULL;
  IF nullif(buyer_email,'') IS NULL THEN RAISE EXCEPTION 'verified_sign_in_required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(buyer_email,0));
  SELECT array_agg(id) INTO buyer_contacts FROM public.contacts WHERE lower(email)=buyer_email AND record_kind='crm';
  IF cardinality(buyer_contacts)>1 THEN RAISE EXCEPTION 'item_not_available'; END IF;
  buyer_contact:=buyer_contacts[1];
  IF buyer_contact IS NULL THEN
    INSERT INTO public.contacts(email,first_source,last_source) VALUES(buyer_email,'item_checkout','item_checkout')
      RETURNING id INTO buyer_contact;
  END IF;
  RETURN private.insert_catalog_item_payment_request(buyer_contact,p_item_id,p_token_hash,p_nonce,p_actor,
    p_provider_mode,p_currency,p_amount_cents,now(),now()+interval '1 hour');
END;
$$;
REVOKE ALL ON FUNCTION public.start_catalog_item_checkout(uuid,uuid,text,uuid,text,text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.start_catalog_item_checkout(uuid,uuid,text,uuid,text,text,integer) TO service_role;

CREATE OR REPLACE FUNCTION private.save_production_client_plan_intent(p_contact_id uuid,p_plan_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.journey_enrollment_activations%rowtype; p public.program_product_plans%rowtype; price public.program_plan_prices%rowtype;
  route public.payment_merchant_routes%rowtype; program public.program_catalog%rowtype; market text; eligible jsonb; j uuid; s uuid; choice text;
BEGIN
 PERFORM private.require_production_enrollment_owner(p_contact_id);
 PERFORM 1 FROM public.contacts WHERE id=p_contact_id FOR UPDATE;
 SELECT private.normalized_contact_market(country) INTO market FROM public.contacts WHERE id=p_contact_id;
 IF market IS NULL THEN RAISE EXCEPTION 'Set the client country before choosing a plan' USING ERRCODE='22023'; END IF;
 SELECT * INTO p FROM public.program_product_plans WHERE plan_code=p_plan_code AND program_code='holistic-foundations' AND active AND effective_from<=now() AND (effective_until IS NULL OR effective_until>now());
 IF p.plan_code IS NULL THEN RAISE EXCEPTION 'Active Holistic Foundations plan required' USING ERRCODE='22023'; END IF;
 SELECT * INTO price FROM public.program_plan_prices WHERE plan_code=p.plan_code AND market_code=market AND active AND effective_from<=now() AND (effective_until IS NULL OR effective_until>now()) FOR SHARE;
 IF price.id IS NULL THEN RAISE EXCEPTION 'No approved market price exists for this plan' USING ERRCODE='22023'; END IF;
 SELECT * INTO route FROM public.payment_merchant_routes WHERE route_key=price.merchant_route;
 IF route.route_key IS NULL OR route.market_code<>market OR route.currency<>price.currency THEN RAISE EXCEPTION 'Approved market/currency route required' USING ERRCODE='22023'; END IF;
 eligible:=private.plan_eligibility(p_contact_id,p.plan_code);
 IF NOT (eligible->>'eligible')::boolean THEN RAISE EXCEPTION 'Established Member Annual requires six qualifying months or an audited Owner/Admin override' USING ERRCODE='22023'; END IF;
 SELECT * INTO program FROM public.program_catalog WHERE program_code=p.program_code AND active;
 choice:=CASE WHEN p.billing_cadence='monthly' THEN 'monthly' ELSE 'one_time' END;
 SELECT * INTO a FROM public.journey_enrollment_activations WHERE contact_id=p_contact_id ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE;
 IF a.id IS NOT NULL THEN
   IF a.plan_code IS NOT DISTINCT FROM p.plan_code AND a.plan_price_id IS NOT DISTINCT FROM price.id THEN RETURN private.production_client_enrollment_state(p_contact_id); END IF;
   IF EXISTS(SELECT 1 FROM public.client_agreements WHERE activation_id=a.id) OR EXISTS(SELECT 1 FROM public.payment_records WHERE activation_id=a.id)
      OR EXISTS(SELECT 1 FROM private.payment_requests WHERE activation_id=a.id)
      OR EXISTS(SELECT 1 FROM public.client_memberships m WHERE m.activation_id=a.id AND m.status NOT IN ('pending','cancelled'))
      OR EXISTS(SELECT 1 FROM public.client_access ca JOIN public.client_memberships m ON m.id=ca.membership_id WHERE m.activation_id=a.id AND ca.status='active')
   THEN RAISE EXCEPTION 'Issued or active enrollment terms are locked' USING ERRCODE='22023'; END IF;
   UPDATE public.journey_enrollment_activations SET program_code=program.program_code,program_name=program.name,
    plan_code=p.plan_code,plan_price_id=price.id,market_code=market,merchant_route=route.route_key,
    billing_choice=choice,billing_cadence=p.billing_cadence,amount_cents=price.amount_cents,currency=price.currency,
    commitment_months=p.minimum_commitment_months,coverage_months=p.coverage_months,
    minimum_contract_amount_cents=p.minimum_contract_amount_cents,post_commitment_behavior=p.post_commitment_behavior,updated_at=now()
   WHERE id=a.id;
 ELSE
   SELECT cj.id INTO j FROM public.contact_journeys cj WHERE cj.contact_id=p_contact_id AND cj.status IN ('active','paused','nurture')
    AND EXISTS(SELECT 1 FROM public.contact_journey_steps WHERE journey_id=cj.id AND step_key='payment_agreement') ORDER BY cj.created_at DESC LIMIT 1;
   IF j IS NULL THEN j:=public.ensure_contact_journey(p_contact_id,'direct_membership',jsonb_build_object('source','production_owner_enrollment')); END IF;
   SELECT id INTO s FROM public.contact_journey_steps WHERE journey_id=j AND step_key='payment_agreement';
   IF s IS NULL THEN RAISE EXCEPTION 'Existing enrollment journey has no payment/agreement step' USING ERRCODE='22023'; END IF;
   INSERT INTO public.journey_enrollment_activations(contact_id,journey_id,journey_step_id,program_code,program_name,
    plan_code,plan_price_id,market_code,merchant_route,billing_choice,billing_cadence,amount_cents,currency,commitment_months,
    coverage_months,minimum_contract_amount_cents,post_commitment_behavior,created_by)
   VALUES(p_contact_id,j,s,program.program_code,program.name,p.plan_code,price.id,market,route.route_key,choice,p.billing_cadence,
    price.amount_cents,price.currency,p.minimum_commitment_months,p.coverage_months,p.minimum_contract_amount_cents,p.post_commitment_behavior,auth.uid())
   RETURNING id INTO a.id;
 END IF;
 UPDATE public.client_memberships m SET plan_code=p.plan_code,plan_price_id=price.id,market_code=market,merchant_route=route.route_key,
  billing_choice=choice,billing_cadence=p.billing_cadence,amount_cents=price.amount_cents,currency=price.currency,
  commitment_months=p.minimum_commitment_months,coverage_months=p.coverage_months,minimum_contract_amount_cents=p.minimum_contract_amount_cents,
  post_commitment_behavior=p.post_commitment_behavior,updated_at=now()
 WHERE m.activation_id=a.id AND m.status='pending';
 INSERT INTO public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
 VALUES(p_contact_id,'production_plan_intent_configured','Production plan intent configured; agreement and payment remain held',auth.uid(),
 jsonb_build_object('plan_code',p.plan_code,'price_id',price.id,'market_code',market,'currency',price.currency,'merchant_route',route.route_key));
 RETURN private.production_client_enrollment_state(p_contact_id);
END $$;

CREATE OR REPLACE FUNCTION private.production_client_enrollment_state(p_contact_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.journey_enrollment_activations%rowtype; c public.contacts%rowtype; delivery jsonb; eligibility jsonb;
  selected_plan public.program_product_plans%rowtype;
BEGIN
 PERFORM private.require_production_enrollment_owner(p_contact_id);
 SELECT * INTO c FROM public.contacts WHERE id=p_contact_id;
 SELECT * INTO a FROM public.journey_enrollment_activations WHERE contact_id=p_contact_id ORDER BY created_at DESC,id DESC LIMIT 1;
 IF a.plan_code IS NOT NULL THEN
   SELECT * INTO selected_plan FROM public.program_product_plans WHERE plan_code=a.plan_code;
   IF EXISTS (SELECT 1 FROM public.program_plan_prices WHERE id=a.plan_price_id AND selfserve_offer_id IS NOT NULL) THEN
     eligibility:=jsonb_build_object('eligible',true);
   ELSE
     eligibility:=private.plan_eligibility(p_contact_id,a.plan_code);
   END IF;
 END IF;
 SELECT jsonb_build_object('status',d.status,'provider_accepted',d.provider_message_id IS NOT NULL,'updated_at',d.updated_at)
 INTO delivery FROM public.notification_delivery_jobs d JOIN public.client_agreements g ON g.id=d.client_agreement_id
 WHERE g.activation_id=a.id ORDER BY d.created_at DESC LIMIT 1;
 RETURN jsonb_build_object('email',c.email,'recipient_approved',true,'enrollment_created',a.id IS NOT NULL,'activation_id',a.id,
  'program_code',a.program_code,'program_name',a.program_name,'plan_code',a.plan_code,'plan_price_id',a.plan_price_id,
  'plan_title',selected_plan.display_name,
  'market_code',a.market_code,'merchant_route',a.merchant_route,'billing_choice',a.billing_choice,'billing_cadence',a.billing_cadence,
  'amount_cents',a.amount_cents,'currency',a.currency,'commitment_months',a.commitment_months,'coverage_months',a.coverage_months,
  'minimum_contract_amount_cents',a.minimum_contract_amount_cents,'post_commitment_behavior',a.post_commitment_behavior,'eligibility',eligibility,
  'agreement_status',a.agreement_status,'payment_status',a.payment_status,
  'payment_satisfied',coalesce(private.enrollment_payment_satisfied(a),false),'activation_status',a.access_status,
  'agreement_publication_status',(SELECT config_value->>'status' FROM public.app_runtime_config WHERE config_key='production_client_agreement_publication' AND active),
  'agreement_publication_reason',(SELECT config_value->>'reason' FROM public.app_runtime_config WHERE config_key='production_client_agreement_publication' AND active),
  'agreement_mapping_ready',private.production_client_agreement_publication_released() AND a.plan_code IS NOT NULL AND EXISTS(
    SELECT 1 FROM public.program_agreement_requirements r JOIN public.agreement_templates t ON t.id=r.agreement_template_id
    WHERE r.program_code=a.program_code AND r.plan_code=a.plan_code AND (r.currency IS NULL OR r.currency=a.currency)
      AND r.active AND r.required AND t.status='published' AND t.audience='client' AND t.document_type='client_contract'),
  'agreement_count',(SELECT count(*) FROM public.client_agreements WHERE activation_id=a.id),'invitation',delivery,
  'ready_for_access',CASE WHEN a.id IS NOT NULL THEN private.enrollment_gates_complete(a) ELSE false END,
  'member_access',(SELECT status FROM public.client_access WHERE contact_id=p_contact_id),
  'account_claimed',(SELECT user_id IS NOT NULL AND NOT needs_onboarding_claim FROM public.client_access WHERE contact_id=p_contact_id),
  'membership_status',(SELECT m.status FROM public.client_access ca JOIN public.client_memberships m ON m.id=ca.membership_id WHERE ca.contact_id=p_contact_id));
END $$;

CREATE OR REPLACE FUNCTION private.insert_payment_request_for_gateway(
 p_contact uuid,p_data jsonb,p_token_hash text,p_nonce uuid,p_actor uuid,p_gateway text,p_mode text
)
returns uuid language plpgsql security definer set search_path='' as $$
declare r uuid; x jsonb; n int:=0; total bigint:=0; expected int; approved_description text; last_due timestamptz; due timestamptz;
 c public.contacts; cfg private.payment_configuration; product text:=p_data->>'product'; plan text:=p_data->>'plan';
 v_market text; v_plan public.program_product_plans%rowtype; v_price public.program_plan_prices%rowtype;
 v_route public.payment_merchant_routes%rowtype; v_eligibility jsonb; v_activation public.journey_enrollment_activations%rowtype;
 v_requested_activation uuid; v_payment_route text;
 v_nmi boolean:=p_gateway='nmi';
 v_managed boolean;
begin
 select * into cfg from private.payment_configuration;
 select * into strict c from public.contacts where id=p_contact;
 if product='program_plan' then
  v_market:=private.normalized_contact_market(c.country);
  if v_market is null then raise exception 'country_route_unavailable'; end if;
  v_requested_activation:=(p_data->>'activation_id')::uuid;
  select * into v_activation from public.journey_enrollment_activations
   where contact_id=p_contact and (v_requested_activation is null or id=v_requested_activation)
   order by created_at desc,id desc limit 1 for update;
  if not exists(select 1 from public.client_memberships m join public.client_access a on a.membership_id=m.id
    where m.activation_id=v_activation.id and m.primary_contact_id=p_contact and a.contact_id=p_contact
      and m.status not in ('cancelled','completed') and a.status not in ('inactive','suspended'))
   then raise exception 'plan_not_available'; end if;
  -- An existing enrollment uses the exact price and plan revision selected at enrollment.
  select * into v_price from public.program_plan_prices where id=v_activation.plan_price_id;
  select * into v_plan from public.program_product_plans where plan_code=v_price.plan_code;
  select * into v_route from public.payment_merchant_routes where route_key=v_activation.merchant_route;
  v_managed:=v_price.selfserve_offer_id is not null;
  if v_plan.plan_code is null or v_price.id is null or v_route.route_key is null
   or p_data->>'plan_code' is distinct from v_activation.plan_code
   or v_activation.plan_code is distinct from v_plan.plan_code
   or v_activation.amount_cents is distinct from v_price.amount_cents
   or v_activation.currency is distinct from v_price.currency
   or v_activation.market_code is distinct from v_market
   or v_price.market_code is distinct from v_market
   or v_route.route_key is distinct from v_price.merchant_route
   then raise exception 'plan_not_available'; end if;
  if not v_managed then
   v_eligibility:=private.plan_eligibility(p_contact,v_plan.plan_code);
   if not (v_eligibility->>'eligible')::boolean then raise exception 'plan_not_available'; end if;
  end if;
  if cfg.enabled is distinct from true then raise exception 'payments_unavailable'; end if;
  if v_nmi then
   if p_mode is distinct from cfg.provider_mode
    or (v_price.checkout_state is distinct from (case when p_mode='sandbox' then 'sandbox_ready' else 'live_ready' end)
      and not (v_managed and v_price.checkout_state='held' and v_activation.agreement_status='signed'
        and private.production_client_agreement_publication_released()))
    or (v_activation.billing_cadence='monthly' and not v_managed)
   then raise exception 'payments_unavailable'; end if;
   if p_data->>'currency' is distinct from v_price.currency then raise exception 'country_route_unavailable'; end if;
   if v_market='CA' and coalesce(private.coaching_province(c.state),'QC')='QC'
   then raise exception 'enrollment_region_unavailable'; end if;
   v_payment_route:=case v_market when 'CA' then 'CA_NMI' when 'US' then 'US_NMI' end;
   if v_payment_route is null then raise exception 'country_route_unavailable'; end if;
  else
   if not v_route.payment_enabled or v_route.configuration_state<>'live_ready' or v_price.checkout_state<>'live_ready'
   then raise exception 'payments_unavailable'; end if;
   v_payment_route:=v_route.route_key;
  end if;
  if exists (
   select 1 from private.payment_requests prior
   where prior.contact_id=p_contact and prior.product='program_plan' and prior.provider_mode=cfg.provider_mode
     and (prior.activation_id=v_activation.id or (prior.activation_id is null and prior.plan_price_id=v_price.id))
     and prior.status not in ('refunded','voided')
     and (prior.expires_at is null or prior.expires_at>now()
       or prior.status in ('authorized','paid','settled','review')
       or exists(select 1 from private.payment_installments i where i.request_id=prior.id and i.status='processing'))
  ) then raise exception 'enrollment_payment_request_exists'; end if;
  expected:=v_activation.amount_cents; approved_description:=v_plan.display_name;
  plan:=v_activation.billing_choice;
 elsif product='catalog_item' then
  if not v_nmi or plan is distinct from 'one_time'
    or jsonb_typeof(p_data->'schedule') is distinct from 'array'
    or jsonb_array_length(p_data->'schedule')<>1
    or (p_data->>'total_cents')::int is distinct from (p_data#>>'{schedule,0,amount_cents}')::int
  then raise exception 'unbalanced_plan'; end if;
  return private.insert_catalog_item_payment_request(p_contact,(p_data->>'item_id')::uuid,p_token_hash,p_nonce,
    p_actor,p_mode,p_data->>'currency',(p_data->>'total_cents')::int,
    (p_data#>>'{schedule,0,due_at}')::timestamptz,(p_data->>'expires_at')::timestamptz);
 elsif product='webinar' then
  if (p_data->>'country') is distinct from 'CA' or (p_data->>'currency') is distinct from 'CAD' or (p_data->>'merchant_route') is distinct from 'CA_AUTHORIZE_NET' then raise exception 'country_route_unavailable'; end if;
  expected:=5000; approved_description:='ReVitalized Roadmap to a Healthy You — October 17, 2026';
 elsif product in ('coaching','custom') and (p_data->>'total_cents') ~ '^[1-9][0-9]{0,9}$' then expected:=(p_data->>'total_cents')::int; approved_description:=trim(p_data->>'description');
 else raise exception 'invalid_product_or_amount'; end if;
 if (product='webinar' and plan<>'one_time') or plan not in ('one_time','monthly','installments')
 or (plan='monthly' and product<>'program_plan') then raise exception 'invalid_plan'; end if;
 if product='webinar' and not exists(select 1 from public.webinar_events e where e.id=cfg.webinar_event_id
 and e.registration_open and e.starts_at>now() and e.reservation_amount_cents=5000) then raise exception 'webinar_unconfigured'; end if;
 if jsonb_typeof(p_data->'schedule')<>'array' then raise exception 'invalid_schedule'; end if;
 for x in select value from jsonb_array_elements(p_data->'schedule') loop
  n:=n+1; if not ((x->>'amount_cents') ~ '^[1-9][0-9]{0,9}$') then raise exception 'invalid_amount'; end if;
  total:=total+(x->>'amount_cents')::int; due:=(x->>'due_at')::timestamptz;
  if due is null or due<now()-interval '5 minutes' or due<last_due then raise exception 'invalid_due_date'; end if;
  last_due:=due;
 end loop;
 if (plan='installments' and n not between 2 and 4) or (plan<>'installments' and n<>1) or total<>expected then raise exception 'unbalanced_plan'; end if;
 if length(approved_description) not between 1 and 500 then raise exception 'invalid_description'; end if;
 if p_data->>'expires_at' is not null and (p_data->>'expires_at')::timestamptz<=now() then raise exception 'invalid_expiration'; end if;
 insert into private.payment_requests(contact_id,activation_id,token_hash,nonce,product,plan_code,plan_price_id,market_code,minimum_commitment_months,coverage_months,minimum_contract_amount_cents,post_commitment_behavior,description,payer_name,payer_email,
 country,currency,merchant_route,provider_mode,plan,total_cents,webinar_event_id,created_by,expires_at,sales_rep,referral_source,campaign_source,internal_reference)
 values(p_contact,v_activation.id,p_token_hash,p_nonce,product,
 case when product='program_plan' then v_plan.plan_code end,case when product='program_plan' then v_price.id end,case when product='program_plan' then v_market end,
 case when product='program_plan' then v_activation.commitment_months end,case when product='program_plan' then v_activation.coverage_months end,
 case when product='program_plan' then v_activation.minimum_contract_amount_cents end,case when product='program_plan' then v_activation.post_commitment_behavior end,
 approved_description,coalesce(p_data->>'payer_name',concat_ws(' ',c.first_name,c.last_name)),
 lower(case when v_nmi then c.email else coalesce(p_data->>'payer_email',c.email) end),
 coalesce(v_market,'CA'),coalesce(v_price.currency,'CAD'),coalesce(v_payment_route,'CA_AUTHORIZE_NET'),cfg.provider_mode,plan,expected,
 case when product='webinar' then cfg.webinar_event_id end,p_actor,(p_data->>'expires_at')::timestamptz,
 left(coalesce(nullif(trim(p_data->>'sales_rep'),''),c.sales_rep_name),120),
 left(coalesce(nullif(trim(p_data->>'referral_source'),''),c.referral_source),160),
 left(coalesce(nullif(trim(p_data->>'campaign_source'),''),c.first_source),160),
 left(p_data->>'internal_reference',1000)) returning id into r;
 n:=0; for x in select value from jsonb_array_elements(p_data->'schedule') loop
  n:=n+1; insert into private.payment_installments(request_id,number,amount_cents,due_at) values(r,n,(x->>'amount_cents')::int,(x->>'due_at')::timestamptz);
 end loop;
 return r;
end; $$;

CREATE OR REPLACE FUNCTION public.staff_create_enrollment_payment_request(p_contact uuid,p_data jsonb,p_token_hash text,p_nonce uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor uuid:=(p_data->>'actor_id')::uuid;
BEGIN
  IF coalesce(p_data->>'product','') NOT IN ('program_plan','catalog_item')
    OR p_data->>'gateway' IS DISTINCT FROM 'nmi'
    OR NOT EXISTS (
      SELECT 1 FROM public.staff_access s WHERE s.user_id=actor AND s.status='active'
        AND (s.role<>'coach' OR s.onboarding_status='complete')
        AND private.staff_action_allowed(actor,'finance.manage',p_contact)
    )
  THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
  RETURN private.insert_payment_request_for_gateway(p_contact,p_data,p_token_hash,p_nonce,actor,'nmi',p_data->>'provider_mode');
END;
$$;
REVOKE ALL ON FUNCTION public.staff_create_enrollment_payment_request(uuid,jsonb,text,uuid)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.staff_create_enrollment_payment_request(uuid,jsonb,text,uuid) TO service_role;

ALTER TABLE private.selfserve_plan_offers ADD COLUMN allow_initial_prepayment boolean NOT NULL DEFAULT false;
UPDATE private.selfserve_plan_offers offer SET allow_initial_prepayment=true
FROM public.program_plan_prices price
WHERE price.selfserve_offer_id=offer.id AND price.plan_code='holistic_foundations_3_month' AND price.currency='CAD';

-- The existing CAD sandbox option follows the configured offer and the enrollment's saved terms.
ALTER TABLE private.payment_requests DROP CONSTRAINT payment_requests_initial_billing_months;
ALTER TABLE private.payment_requests ADD CONSTRAINT payment_requests_initial_billing_months CHECK (
  initial_billing_months=1 OR (
    initial_billing_months BETWEEN 2 AND 120 AND country='CA' AND currency='CAD' AND merchant_route='CA_NMI'
    AND provider_mode='sandbox' AND product='program_plan' AND plan='monthly' AND activation_id IS NOT NULL
    AND minimum_commitment_months IS NOT DISTINCT FROM initial_billing_months::integer
    AND minimum_contract_amount_cents::bigint IS NOT DISTINCT FROM total_cents::bigint*initial_billing_months
  )
);

CREATE OR REPLACE FUNCTION private.nmi_initial_prepayment_available(r private.payment_requests)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT coalesce(
    r.country='CA' AND r.currency='CAD' AND r.merchant_route='CA_NMI'
    AND r.provider_mode='sandbox' AND r.product='program_plan' AND r.plan='monthly'
    AND r.activation_id IS NOT NULL AND r.minimum_commitment_months BETWEEN 2 AND 120
    AND r.minimum_contract_amount_cents::bigint=r.total_cents::bigint*r.minimum_commitment_months
    AND EXISTS (
      SELECT 1 FROM public.program_plan_prices price
      JOIN private.selfserve_plan_offers offer ON offer.id=price.selfserve_offer_id
      WHERE price.id=r.plan_price_id AND offer.allow_initial_prepayment
    ), false
  );
$$;

create or replace function private.payment_request_summary(p_request uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('description',r.description,'payer_name',r.payer_name,'product',r.product,'plan_code',r.plan_code,'plan_price_id',r.plan_price_id,
 'market_code',r.market_code,'merchant_route',r.merchant_route,'minimum_commitment_months',r.minimum_commitment_months,'coverage_months',r.coverage_months,
 'minimum_contract_amount_cents',r.minimum_contract_amount_cents,'post_commitment_behavior',r.post_commitment_behavior,'currency',r.currency,'provider_mode',r.provider_mode,
 'plan',r.plan,'status',r.status,'contract_total_cents',case when r.plan<>'monthly' then r.total_cents end,
 'monthly_amount_cents',case when r.plan='monthly' then r.total_cents end,'recurring_state',r.recurring_state,
 'paid_cents',coalesce((select sum(p.amount_cents) from public.payment_records p where p.payment_request_id=r.id and p.status='recorded' and p.transaction_type='payment'),0)
  +coalesce((select sum(p.signed_amount_cents) from private.nmi_payment_ledger p where p.payment_request_id=r.id),0),
 'scheduled_cents',case when r.plan='monthly' and r.recurring_state='active' then r.total_cents else coalesce((select sum(i.amount_cents) from private.payment_installments i where i.request_id=r.id and i.status in ('pending','past_due','failed')),0) end,
 'next_due_at',coalesce((select min(i.due_at) from private.payment_installments i where i.request_id=r.id and i.status in ('pending','past_due','failed')),r.next_subscription_due_at),
 'schedule',coalesce((select jsonb_agg(jsonb_build_object('number',i.number,'amount_cents',i.amount_cents,'due_at',i.due_at,'status',i.status,'paid_at',i.paid_at,'failed_at',i.failed_at) order by i.number) from private.payment_installments i where i.request_id=r.id),'[]'::jsonb),
 'event_date_label',case when r.product='webinar' then c.webinar_event_date_label end,
 'checkout_disclosure',case when r.product='webinar' then c.webinar_checkout_disclosure end,
 'item_description',r.item_description,'terms_url',c.terms_url,'refund_url',c.refund_url)
 || CASE WHEN private.nmi_initial_prepayment_available(r) THEN jsonb_build_object(
   'enrollment_payment_options',jsonb_build_object(
     'monthly',jsonb_build_object('initial_amount_cents',r.total_cents,'prepaid_months',1),
     'prepaid',jsonb_build_object('initial_amount_cents',r.minimum_contract_amount_cents,'prepaid_months',r.minimum_commitment_months)),
   'enrollment_payment_option',CASE WHEN r.initial_billing_months>1 THEN 'prepaid' ELSE 'monthly' END,
   'enrollment_payment_option_locked',r.consent_at IS NOT NULL
 ) ELSE '{}'::jsonb END
 from private.payment_requests r cross join private.payment_configuration c where r.id=p_request;
$$;

CREATE OR REPLACE FUNCTION public.nmi_checkout_command(p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  request private.payment_requests;
  contact public.contacts;
  recurring private.nmi_enrollment_billing;
  is_recurring boolean;
  region text;
  checkout jsonb;
  selected_option text:=p_data->>'enrollment_payment_option';
  offered boolean;
  initial_due boolean;
BEGIN
  SELECT * INTO request FROM private.payment_requests WHERE token_hash=p_data->>'token_hash' FOR UPDATE;
  IF request.product='program_plan' THEN
    SELECT * INTO contact FROM public.contacts WHERE id=request.contact_id;
    IF request.country='CA' THEN region:=private.coaching_province(contact.state); END IF;
    IF lower(contact.email) IS DISTINCT FROM lower(request.payer_email)
      OR private.normalized_contact_market(contact.country) IS DISTINCT FROM request.country
      OR (request.country='CA' AND coalesce(region,'QC')='QC')
      OR NOT EXISTS (
        SELECT 1 FROM public.journey_enrollment_activations a
        JOIN public.client_memberships m ON m.activation_id=a.id AND m.primary_contact_id=a.contact_id
        JOIN public.client_access ca ON ca.membership_id=m.id AND ca.contact_id=a.contact_id
        JOIN private.payment_configuration cfg ON cfg.singleton AND cfg.enabled AND cfg.provider_mode=request.provider_mode
        WHERE a.id=request.activation_id AND a.contact_id=request.contact_id AND a.currency=request.currency
          AND a.plan_price_id=request.plan_price_id AND a.amount_cents=request.total_cents
          AND m.status NOT IN ('cancelled','completed') AND ca.status NOT IN ('inactive','suspended')
      )
    THEN RAISE EXCEPTION 'link_unavailable'; END IF;
  ELSIF request.product='catalog_item' THEN
    SELECT * INTO contact FROM public.contacts WHERE id=request.contact_id;
    IF request.country='CA' THEN region:=private.coaching_province(contact.state); END IF;
    IF NOT EXISTS (SELECT 1 FROM private.payment_configuration cfg
      WHERE cfg.singleton AND cfg.enabled AND cfg.provider_mode=request.provider_mode)
    THEN RAISE EXCEPTION 'payments_unavailable'; END IF;
  END IF;

  is_recurring:=request.product='program_plan' AND request.plan='monthly'
    AND request.merchant_route IN ('CA_NMI','US_NMI');
  IF is_recurring THEN
    IF p_data->'recurring_consent' IS DISTINCT FROM 'true'::jsonb
      OR p_data->>'consent_version' IS DISTINCT FROM 'payments-v1'
    THEN RAISE EXCEPTION 'consent_required'; END IF;
    SELECT * INTO recurring FROM private.nmi_enrollment_billing WHERE payment_request_id=request.id FOR UPDATE;
    IF recurring.status='payment_method_required'
      AND NOT private.nmi_enrollment_payer(request,(p_data->>'actor_id')::uuid)
    THEN RAISE EXCEPTION 'verified_sign_in_required'; END IF;
    IF recurring.status IN ('processing','review','hold') THEN RAISE EXCEPTION 'payment_processing'; END IF;
    IF recurring.status IN ('active','cancelled') THEN RAISE EXCEPTION 'subscription_managed'; END IF;
  END IF;

  offered:=private.nmi_initial_prepayment_available(request);
  initial_due:=offered AND EXISTS (
    SELECT 1 FROM private.payment_installments
    WHERE request_id=request.id AND number=1 AND status NOT IN ('paid','settled','refunded','voided')
  );
  IF p_data ? 'enrollment_payment_option' AND (
    selected_option IS NULL OR selected_option NOT IN ('monthly','prepaid')
  ) THEN RAISE EXCEPTION 'enrollment_payment_option_unavailable'; END IF;

  IF initial_due THEN
    IF selected_option IS NULL THEN
      selected_option:=CASE WHEN request.initial_billing_months>1 THEN 'prepaid' ELSE 'monthly' END;
    END IF;
    IF request.consent_at IS NOT NULL AND (selected_option='prepaid') IS DISTINCT FROM
      (request.initial_billing_months>1)
    THEN RAISE EXCEPTION 'enrollment_payment_option_locked'; END IF;

    IF p_action='claim' AND request.consent_at IS NULL AND selected_option='prepaid' THEN
      UPDATE private.payment_installments
      SET amount_cents=request.minimum_contract_amount_cents
      WHERE request_id=request.id AND number=1 AND amount_cents=request.total_cents AND status='pending';
      IF NOT FOUND THEN RAISE EXCEPTION 'enrollment_payment_option_unavailable'; END IF;
      UPDATE private.payment_requests SET initial_billing_months=request.minimum_commitment_months WHERE id=request.id;
    END IF;
  ELSIF NOT offered AND selected_option='prepaid' THEN
    RAISE EXCEPTION 'enrollment_payment_option_unavailable';
  END IF;

  checkout:=private.nmi_checkout_link_command(p_action,p_data);
  IF initial_due THEN
    checkout:=checkout||jsonb_build_object('enrollment_payment_option',selected_option);
    IF p_action='context' AND request.consent_at IS NULL AND selected_option='prepaid' THEN
      checkout:=checkout||jsonb_build_object('amount_cents',request.minimum_contract_amount_cents);
    END IF;
  END IF;
  IF is_recurring AND p_action='claim' THEN
    INSERT INTO private.nmi_enrollment_billing(payment_request_id,status,current_attempt_id,current_card_tokenized)
      VALUES(request.id,'processing',(checkout#>>'{attempt,id}')::uuid,true)
    ON CONFLICT(payment_request_id) DO UPDATE
      SET status='processing',consent_at=now(),current_attempt_id=excluded.current_attempt_id,current_card_tokenized=true;
    UPDATE private.payment_requests SET recurring_state='subscription_processing' WHERE id=request.id;
  END IF;
  RETURN checkout||jsonb_build_object('product',request.product,'plan',request.plan,'country',request.country,'region',region);
END;
$$;

COMMIT;
