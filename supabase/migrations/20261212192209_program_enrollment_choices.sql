BEGIN;

-- A missing/unsupported country can be corrected by the same scoped staff who
-- can edit CRM records. Never silently replace an existing supported market.
CREATE FUNCTION private.set_enrollment_country(p_contact_id uuid, p_country text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM private.require_production_enrollment_owner(p_contact_id);
  IF private.staff_has_permission(auth.uid(),'crm.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'Manage People & CRM permission required' USING ERRCODE='42501';
  END IF;
  IF p_country IS NULL OR p_country NOT IN ('CA','US','GB') THEN
    RAISE EXCEPTION 'Choose Canada, United States or United Kingdom' USING ERRCODE='22023';
  END IF;
  UPDATE public.contacts SET country=p_country, updated_at=now()
  WHERE id=p_contact_id AND record_kind='crm' AND private.normalized_contact_market(country) IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The client country changed. Reopen the record.' USING ERRCODE='40001';
  END IF;
  INSERT INTO public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
  VALUES(p_contact_id,'enrollment_country_set','Client country set for enrollment',auth.uid(),
         jsonb_build_object('country',p_country));
END $$;
CREATE FUNCTION public.set_enrollment_country(p_contact_id uuid, p_country text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.set_enrollment_country(p_contact_id,p_country)
$$;
REVOKE ALL ON FUNCTION private.set_enrollment_country(uuid,text), public.set_enrollment_country(uuid,text)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.set_enrollment_country(uuid,text), public.set_enrollment_country(uuid,text)
  TO authenticated;

-- Pricing v2 products retain their exact market, eligibility and agreement
-- rules. Other catalog choices are assignment only. They have no processor,
-- contract mapping or payable price. A coach quote is not a zero-dollar sale.
-- Preserve the installed market-specific product selection and client gates.
-- Their releases may include billing intervals and trial fields newer than the
-- recovered schema. Keep them internal to the scoped entry points below.
ALTER FUNCTION private.production_client_plan_options(uuid) RENAME TO enrollment_market_options;
ALTER FUNCTION private.production_client_enrollment_state(uuid) RENAME TO enrollment_gate_state;
REVOKE ALL ON FUNCTION private.enrollment_market_options(uuid), private.enrollment_gate_state(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.enrollment_options_for_market(p_contact_id uuid,p_preview_country text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE market text; result jsonb; market_plans jsonb;
BEGIN
  PERFORM private.require_production_enrollment_owner(p_contact_id);
  SELECT private.normalized_contact_market(country) INTO market FROM public.contacts WHERE id=p_contact_id;
  IF p_preview_country IS NOT NULL THEN
    IF private.staff_has_permission(auth.uid(),'crm.manage') IS NOT TRUE THEN
      RAISE EXCEPTION 'Manage People & CRM permission required' USING ERRCODE='42501';
    END IF;
    IF market IS NOT NULL OR p_preview_country NOT IN ('CA','US','GB') THEN
      RAISE EXCEPTION 'Preview requires a missing country and a supported market' USING ERRCODE='22023';
    END IF;
    market:=p_preview_country;
  ELSIF market IS NOT NULL THEN
    market_plans:=private.enrollment_market_options(p_contact_id)->'plans';
  END IF;
  WITH programs AS (
    SELECT * FROM public.program_catalog WHERE active
  ), approved AS (
    SELECT p.program_code, p.plan_code, coalesce(offer.terms->>'display_name',p.display_name) AS display_name,
      coalesce(offer.terms,'{}'::jsonb) || jsonb_build_object(
        'billing_interval_months',coalesce(offer.terms->>'billing_interval_months',
          price.metadata->>'nmi_billing_interval_months','1')::integer,
        'program_code',p.program_code,'plan_code',p.plan_code,
        'description',coalesce(offer.terms->>'description',p.metadata->>'description'),'billing_cadence',p.billing_cadence,
        'minimum_commitment_months',p.minimum_commitment_months,'coverage_months',p.coverage_months,
        'minimum_contract_amount_cents',p.minimum_contract_amount_cents,
        'post_commitment_behavior',p.post_commitment_behavior,'amount_cents',price.amount_cents,
        'market_code',market,'currency',price.currency,'merchant_route',price.merchant_route,
        'checkout_state',CASE WHEN offer.terms ? 'checkout_state' AND
          offer.terms->>'checkout_state' IS DISTINCT FROM price.checkout_state THEN 'held' ELSE price.checkout_state END,
        'payment_enabled',route.payment_enabled AND coalesce((offer.terms->>'payment_enabled')::boolean,true),
        'eligibility',CASE WHEN offer.terms ? 'eligibility' AND
          (offer.terms#>>'{eligibility,eligible}')::boolean IS NOT TRUE
          THEN offer.terms->'eligibility' ELSE private.plan_eligibility(p_contact_id,p.plan_code) END,
        'price_id',price.id
      ) AS terms
    FROM programs c JOIN public.program_product_plans p USING(program_code)
    JOIN public.program_plan_prices price USING(plan_code)
    JOIN public.payment_merchant_routes route ON route.route_key=price.merchant_route
      AND route.market_code=price.market_code AND route.currency=price.currency
    LEFT JOIN LATERAL jsonb_array_elements(market_plans) WITH ORDINALITY AS offer(terms,position)
      ON offer.terms->>'plan_code'=p.plan_code
    WHERE (p_preview_country IS NOT NULL OR p.program_code<>'holistic-foundations' OR offer.terms IS NOT NULL)
      AND coalesce(offer.terms->>'market_code',market)=market
      AND coalesce(offer.terms->>'currency',price.currency)=price.currency
      AND coalesce(offer.terms->>'merchant_route',price.merchant_route)=price.merchant_route
      AND coalesce((offer.terms->>'amount_cents')::integer,price.amount_cents)=price.amount_cents
      AND coalesce((offer.terms->>'price_id')::uuid,price.id)=price.id
      AND p.active AND price.active AND price.market_code=market
      AND p.effective_from<=now() AND (p.effective_until IS NULL OR p.effective_until>now())
      AND price.effective_from<=now() AND (price.effective_until IS NULL OR price.effective_until>now())
  ), catalog AS (
    SELECT c.program_code, 'catalog:'||c.program_code||':'||v.choice AS plan_code,
      c.name||' — '||v.label AS display_name,
      jsonb_build_object(
        'program_code',c.program_code,'catalog_only',true,'billing_cadence',v.choice,
        'minimum_commitment_months',c.default_commitment_months,'duration_days',c.metadata->'duration_days',
        'catalog_cents',v.cents,'market_code',market,'currency',v.currency,
        'payment_enabled',false,'checkout_state','held','eligibility',jsonb_build_object('eligible',true)
      ) AS terms
    FROM programs c
    CROSS JOIN LATERAL (
      SELECT choice,label,cents,CASE WHEN c.pricing->>'currency' IN ('CAD','USD','GBP') THEN c.pricing->>'currency' END AS currency
      FROM (VALUES
        ('weekly','Weekly',c.pricing->'weekly_cents'),
        ('monthly','Monthly',c.pricing->'monthly_cents'),
        ('one_time','One time',c.pricing->'one_time_cents'),
        ('coach','Price discussed with coach',NULL::jsonb)
      ) AS choices(choice,label,cents)
      WHERE jsonb_typeof(cents)='number' OR (choice='coach' AND
        NOT EXISTS (SELECT FROM jsonb_each(c.pricing) e
          WHERE e.key IN ('weekly_cents','monthly_cents','one_time_cents') AND jsonb_typeof(e.value)='number'))
    ) v
    WHERE market IS NOT NULL
      AND NOT EXISTS (SELECT FROM approved p WHERE p.program_code=c.program_code)
  ), choices AS (
    SELECT * FROM approved UNION ALL SELECT * FROM catalog
  )
  SELECT jsonb_build_object(
    'market_code',market,'country_required',market IS NULL OR p_preview_country IS NOT NULL,
    'programs',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'program_code',program_code,'name',name,
      'description',CASE WHEN jsonb_typeof(metadata->'description')='string' THEN metadata->>'description' END,
      'inclusions',CASE WHEN jsonb_typeof(metadata->'inclusions')='array' THEN metadata->'inclusions' END)
      ORDER BY program_code='holistic-foundations' DESC,created_at,name) FROM programs),'[]'),
    'plans',coalesce((SELECT jsonb_agg(terms||jsonb_build_object('plan_code',plan_code,'display_name',display_name)
      ORDER BY program_code, (SELECT min(pos) FROM jsonb_array_elements(market_plans)
        WITH ORDINALITY AS original(value,pos) WHERE value->>'plan_code'=choices.plan_code),
        display_name) FROM choices),'[]'),
    'agreement_publication_status',(SELECT config_value->>'status' FROM public.app_runtime_config
      WHERE config_key='production_client_agreement_publication' AND active)
  ) INTO result;
  RETURN result;
END $$;

-- Preview uses effective catalog terms without modifying the contact. The
-- save RPC below still re-resolves options from the persisted country only.
REVOKE ALL ON FUNCTION private.enrollment_options_for_market(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.production_client_plan_options(p_contact_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT private.enrollment_options_for_market(p_contact_id,NULL)
$$;
CREATE FUNCTION private.preview_enrollment_plans(p_contact_id uuid,p_country text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT private.enrollment_options_for_market(p_contact_id,coalesce(p_country,''))
$$;
CREATE FUNCTION public.preview_enrollment_plans(p_contact_id uuid,p_country text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.preview_enrollment_plans(p_contact_id,p_country)
$$;
REVOKE ALL ON FUNCTION private.preview_enrollment_plans(uuid,text), public.preview_enrollment_plans(uuid,text)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.preview_enrollment_plans(uuid,text), public.preview_enrollment_plans(uuid,text)
  TO authenticated;

-- Store the selected option as an immutable snapshot. Keep the payment system's
-- plan_code / plan_price_id FKs exclusively for approved, priced products.
CREATE OR REPLACE FUNCTION private.save_production_client_plan_intent(p_contact_id uuid,p_plan_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  a public.journey_enrollment_activations%rowtype;
  program public.program_catalog%rowtype;
  opts jsonb; plan jsonb; market text; product text; price_id uuid; currency_code text;
  cadence text; choice text; amount integer; months integer; j uuid; s uuid; snapshot jsonb;
BEGIN
  PERFORM private.require_production_enrollment_owner(p_contact_id);
  PERFORM 1 FROM public.contacts WHERE id=p_contact_id FOR UPDATE;
  opts:=private.production_client_plan_options(p_contact_id);
  market:=opts->>'market_code';
  IF market IS NULL THEN RAISE EXCEPTION 'Set the client country before choosing a plan' USING ERRCODE='22023'; END IF;
  SELECT value INTO plan FROM jsonb_array_elements(opts->'plans') WHERE value->>'plan_code'=p_plan_code;
  IF plan IS NULL THEN RAISE EXCEPTION 'Active program and approved plan required' USING ERRCODE='22023'; END IF;
  SELECT * INTO program FROM public.program_catalog WHERE program_code=plan->>'program_code' AND active FOR SHARE;
  -- Recheck after taking the lock in case the Owner edited this row while we waited.
  IF NOT FOUND OR NOT (private.production_client_plan_options(p_contact_id)->'plans' @> jsonb_build_array(plan)) THEN
    RAISE EXCEPTION 'Program changed. Reload the record before saving.' USING ERRCODE='40001';
  END IF;
  IF (plan->'eligibility'->>'eligible')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'Established Member Annual requires six qualifying months or an audited Owner/Admin override' USING ERRCODE='22023';
  END IF;
  months:=(plan->>'minimum_commitment_months')::integer;
  choice:=plan->>'billing_cadence';
  IF plan->>'catalog_only'='true' THEN
    -- Unqualified catalog dollars are references only. No currency conversion.
    currency_code:=CASE market WHEN 'CA' THEN 'CAD' WHEN 'US' THEN 'USD' ELSE 'GBP' END;
    IF plan->>'currency'=currency_code THEN amount:=(plan->>'catalog_cents')::integer; END IF;
  ELSE
    product:=p_plan_code;
    price_id:=(plan->>'price_id')::uuid;
    currency_code:=plan->>'currency';
    cadence:=choice;
    IF choice='annual' THEN choice:='one_time'; END IF;
    amount:=(plan->>'amount_cents')::integer;
  END IF;
  snapshot:=jsonb_build_object('enrollment_plan',plan);
  SELECT * INTO a FROM public.journey_enrollment_activations WHERE contact_id=p_contact_id
    ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF a.id IS NOT NULL AND a.program_code=program.program_code AND a.market_code=market AND
     ((a.plan_code=product AND a.plan_price_id=price_id) OR a.metadata->'enrollment_plan'=plan)
  THEN RETURN private.production_client_enrollment_state(p_contact_id); END IF;
  -- Provisioning also upserts client_access on the first activation. A legacy
  -- access row must not be rebound to a new pending membership.
  PERFORM 1 FROM public.client_access ca WHERE ca.contact_id=p_contact_id
    AND ca.status IN ('ready','active','payment_suspended','suspended','inactive') FOR UPDATE;
  IF FOUND THEN RAISE EXCEPTION 'Issued or active enrollment terms are locked' USING ERRCODE='22023'; END IF;
  IF a.id IS NOT NULL THEN
    IF a.access_status<>'pending' OR a.agreement_status<>'not_sent' OR a.payment_status<>'pending'
       OR EXISTS(SELECT FROM public.client_agreements WHERE activation_id=a.id)
       OR EXISTS(SELECT FROM public.payment_records WHERE activation_id=a.id)
       OR EXISTS(SELECT FROM private.payment_requests WHERE activation_id=a.id)
       OR EXISTS(SELECT FROM public.client_memberships m WHERE m.activation_id=a.id AND m.status<>'pending')
    THEN RAISE EXCEPTION 'Issued or active enrollment terms are locked' USING ERRCODE='22023'; END IF;
    UPDATE public.journey_enrollment_activations SET
      program_code=program.program_code,program_name=program.name,plan_code=product,plan_price_id=price_id,
      market_code=market,merchant_route=plan->>'merchant_route',billing_choice=choice,billing_cadence=cadence,
      amount_cents=amount,currency=currency_code,commitment_months=months,coverage_months=(plan->>'coverage_months')::integer,
      minimum_contract_amount_cents=(plan->>'minimum_contract_amount_cents')::integer,
      post_commitment_behavior=plan->>'post_commitment_behavior',metadata=metadata||snapshot,updated_at=now()
    WHERE id=a.id;
  ELSE
    SELECT cj.id INTO j FROM public.contact_journeys cj WHERE cj.contact_id=p_contact_id AND cj.status IN ('active','paused','nurture')
      AND EXISTS(SELECT FROM public.contact_journey_steps WHERE journey_id=cj.id AND step_key='payment_agreement')
      ORDER BY cj.created_at DESC LIMIT 1;
    IF j IS NULL THEN j:=public.ensure_contact_journey(p_contact_id,'direct_membership',jsonb_build_object('source','production_owner_enrollment')); END IF;
    SELECT id INTO s FROM public.contact_journey_steps WHERE journey_id=j AND step_key='payment_agreement';
    IF s IS NULL THEN RAISE EXCEPTION 'Existing enrollment journey has no payment/agreement step' USING ERRCODE='22023'; END IF;
    INSERT INTO public.journey_enrollment_activations(contact_id,journey_id,journey_step_id,program_code,program_name,
      plan_code,plan_price_id,market_code,merchant_route,billing_choice,billing_cadence,amount_cents,currency,commitment_months,
      coverage_months,minimum_contract_amount_cents,post_commitment_behavior,created_by,metadata)
    VALUES(p_contact_id,j,s,program.program_code,program.name,product,price_id,market,plan->>'merchant_route',
      choice,cadence,amount,currency_code,months,(plan->>'coverage_months')::integer,
      (plan->>'minimum_contract_amount_cents')::integer,plan->>'post_commitment_behavior',auth.uid(),snapshot)
    RETURNING id INTO a.id;
  END IF;
  UPDATE public.client_memberships m SET
    program_code=program.program_code,plan_code=product,plan_price_id=price_id,market_code=market,
    merchant_route=plan->>'merchant_route',billing_choice=choice,billing_cadence=cadence,
    amount_cents=amount,currency=currency_code,commitment_months=months,
    commitment_ends_at=m.starts_at+make_interval(months=>months),coverage_months=(plan->>'coverage_months')::integer,
    minimum_contract_amount_cents=(plan->>'minimum_contract_amount_cents')::integer,
    post_commitment_behavior=plan->>'post_commitment_behavior',metadata=m.metadata||snapshot,updated_at=now()
  WHERE m.activation_id=a.id AND m.status='pending';
  INSERT INTO public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
    VALUES(p_contact_id,'production_plan_intent_configured','Enrollment plan saved',auth.uid(),
      jsonb_build_object('program_code',program.program_code,'plan_code',p_plan_code,'price_id',price_id,
        'market_code',market,'currency',currency_code,'merchant_route',plan->>'merchant_route'));
  RETURN private.production_client_enrollment_state(p_contact_id);
END $$;

CREATE OR REPLACE FUNCTION private.production_client_enrollment_state(p_contact_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.journey_enrollment_activations%rowtype; c public.contacts%rowtype; delivery jsonb; installed jsonb;
BEGIN
 PERFORM private.require_production_enrollment_owner(p_contact_id);
 SELECT * INTO c FROM public.contacts WHERE id=p_contact_id;
 SELECT * INTO a FROM public.journey_enrollment_activations WHERE contact_id=p_contact_id ORDER BY created_at DESC LIMIT 1;
 IF a.plan_code IS NULL OR EXISTS (SELECT FROM public.program_product_plans p WHERE p.plan_code=a.plan_code
     AND p.active AND p.effective_from<=now() AND (p.effective_until IS NULL OR p.effective_until>now()))
 THEN
   installed:=private.enrollment_gate_state(p_contact_id);
   RETURN installed || jsonb_build_object(
     'enrollment_plan',a.metadata->'enrollment_plan',
     'billing_interval_months',coalesce((installed->>'billing_interval_months')::integer,
        (a.metadata->'enrollment_plan'->>'billing_interval_months')::integer,1));
 END IF;
 -- The existing eligibility routine rejects a retired product. Keep the saved
 -- snapshot readable without allowing a new agreement or claim of readiness.
 SELECT jsonb_build_object('status',d.status,'provider_accepted',d.provider_message_id IS NOT NULL,'updated_at',d.updated_at)
 INTO delivery FROM public.notification_delivery_jobs d JOIN public.client_agreements g ON g.id=d.client_agreement_id
 WHERE g.activation_id=a.id ORDER BY d.created_at DESC LIMIT 1;
 RETURN jsonb_build_object('email',c.email,'recipient_approved',true,'enrollment_created',a.id IS NOT NULL,'activation_id',a.id,
  'enrollment_plan',a.metadata->'enrollment_plan',
  'program_code',a.program_code,'program_name',a.program_name,'plan_code',a.plan_code,'plan_price_id',a.plan_price_id,
  'market_code',a.market_code,'merchant_route',a.merchant_route,'billing_choice',a.billing_choice,'billing_cadence',a.billing_cadence,
  'amount_cents',a.amount_cents,'currency',a.currency,'commitment_months',a.commitment_months,'coverage_months',a.coverage_months,
  'minimum_contract_amount_cents',a.minimum_contract_amount_cents,'post_commitment_behavior',a.post_commitment_behavior,'eligibility',NULL,
  'agreement_status',a.agreement_status,'payment_status',a.payment_status,
  'payment_satisfied',coalesce(private.enrollment_payment_satisfied(a),false),'activation_status',a.access_status,
  'agreement_publication_status',(SELECT config_value->>'status' FROM public.app_runtime_config WHERE config_key='production_client_agreement_publication' AND active),
  'agreement_publication_reason',(SELECT config_value->>'reason' FROM public.app_runtime_config WHERE config_key='production_client_agreement_publication' AND active),
  'agreement_mapping_ready',false,
  'billing_interval_months',coalesce((a.metadata->'enrollment_plan'->>'billing_interval_months')::integer,1),
  'agreement_count',(SELECT count(*) FROM public.client_agreements WHERE activation_id=a.id),'invitation',delivery,
  'ready_for_access',false,
  'member_access',(SELECT status FROM public.client_access WHERE contact_id=p_contact_id),
  'account_claimed',(SELECT user_id IS NOT NULL AND NOT needs_onboarding_claim FROM public.client_access WHERE contact_id=p_contact_id),
  'membership_status',(SELECT m.status FROM public.client_access ca JOIN public.client_memberships m ON m.id=ca.membership_id WHERE ca.contact_id=p_contact_id));
END $$;

REVOKE ALL ON FUNCTION private.production_client_plan_options(uuid), private.production_client_enrollment_state(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION private.production_client_plan_options(uuid), private.production_client_enrollment_state(uuid)
  TO authenticated;
COMMIT;
