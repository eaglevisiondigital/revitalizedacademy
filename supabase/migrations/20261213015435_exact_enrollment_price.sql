BEGIN;

-- The same plan may be offered at more than one interval in a market. Bind
-- the selection to an approved price in the server's current contact options.
-- Keep the correction, locking and audit checks from the enrollment migration.
CREATE FUNCTION private.save_production_client_plan_intent(p_contact_id uuid,p_plan_code text,p_price_id uuid)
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
  BEGIN
    SELECT value INTO STRICT plan FROM jsonb_array_elements(opts->'plans')
      WHERE value->>'plan_code'=p_plan_code
        AND (p_price_id IS NULL OR value->>'price_id'=p_price_id::text);
  EXCEPTION
    WHEN no_data_found THEN
      RAISE EXCEPTION 'Active program and approved plan required' USING ERRCODE='22023';
    WHEN too_many_rows THEN
      RAISE EXCEPTION 'Choose the exact price and billing interval. Reload the client record.' USING ERRCODE='22023';
  END;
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
    PERFORM private.withdraw_unsigned_terms(a);
    INSERT INTO public.contact_activity(contact_id,activity_type,title,detail,actor_user_id,metadata)
      VALUES(p_contact_id,'enrollment_terms_corrected','Unsigned enrollment corrected',
        format('%s (%s) → %s (%s)',a.program_name,coalesce(a.metadata#>>'{enrollment_plan,display_name}',a.plan_code,a.billing_choice),
               program.name,plan->>'display_name'),auth.uid(),
        jsonb_build_object('activation_id',a.id,'from_program',a.program_name,
          'from_plan',coalesce(a.metadata#>>'{enrollment_plan,display_name}',a.plan_code,a.billing_choice),
          'to_program',program.name,'to_plan',plan->>'display_name',
          'previous',coalesce(a.metadata->'enrollment_plan',jsonb_build_object('program_code',a.program_code,'plan_code',a.plan_code)),
          'replacement',plan));
    UPDATE public.journey_enrollment_activations SET
      agreement_status='not_sent',agreement_url=NULL,agreement_completion_method=NULL,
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
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Check the current membership before changing enrollment.' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
    VALUES(p_contact_id,'production_plan_intent_configured','Enrollment plan saved',auth.uid(),
      jsonb_build_object('program_code',program.program_code,'plan_code',p_plan_code,'price_id',price_id,
        'market_code',market,'currency',currency_code,'merchant_route',plan->>'merchant_route'));
  RETURN private.production_client_enrollment_state(p_contact_id);
END $$;

-- Legacy callers and catalog-only programs can still use the two-argument
-- API when their selection is unambiguous. Preserve its existing grants.
CREATE OR REPLACE FUNCTION private.save_production_client_plan_intent(p_contact_id uuid,p_plan_code text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
  SELECT private.save_production_client_plan_intent(p_contact_id,p_plan_code,NULL::uuid)
$$;

CREATE FUNCTION public.save_production_client_plan_intent(p_contact_id uuid,p_plan_code text,p_price_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.save_production_client_plan_intent(p_contact_id,p_plan_code,p_price_id)
$$;
REVOKE ALL ON FUNCTION private.save_production_client_plan_intent(uuid,text,uuid),
  public.save_production_client_plan_intent(uuid,text,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.save_production_client_plan_intent(uuid,text,uuid),
  public.save_production_client_plan_intent(uuid,text,uuid) TO authenticated;

COMMIT;
