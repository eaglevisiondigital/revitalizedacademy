-- Rollback-only TEST fixture. Create the historical catalog assignment BEFORE
-- installing the creation guard. Do not disable constraints to manufacture it.
CREATE OR REPLACE FUNCTION pg_temp.create_legacy(client uuid,country text,staff uuid)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  code CONSTANT text:='total-wellness-12';
  choice CONSTANT text:='catalog:total-wellness-12:one_time';
  market text:=country;
  ccy text:=CASE country WHEN 'CA' THEN 'CAD' WHEN 'US' THEN 'USD' END;
  program public.program_catalog;
  snapshot jsonb;
  j uuid;
  step uuid;
  activation uuid;
BEGIN
  IF (SELECT provider_mode FROM private.payment_configuration WHERE singleton) IS DISTINCT FROM 'sandbox'
    OR ccy IS NULL OR auth.uid() IS DISTINCT FROM staff
    OR NOT EXISTS(SELECT FROM public.contacts c WHERE c.id=client AND c.email LIKE '%@example.invalid'
      AND private.normalized_contact_market(c.country)=market)
    OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=staff AND u.email LIKE '%@example.invalid')
    OR EXISTS(SELECT FROM public.journey_enrollment_activations WHERE contact_id=client)
    OR EXISTS(SELECT FROM pg_catalog.pg_trigger
      WHERE tgrelid='public.journey_enrollment_activations'::regclass AND tgname='paid_enrollment_requires_collection')
    THEN RAISE EXCEPTION 'Legacy fixture requires a new synthetic sandbox client before the creation guard'; END IF;
  PERFORM private.require_production_enrollment_owner(client);
  SELECT * INTO STRICT program FROM public.program_catalog WHERE program_code=code AND active;
  -- Same catalog-only option and snapshot as the December picker and save
  -- functions. The old TEST catalog has no prices, so supply the fixed terms
  -- for this generated record only. Leave the catalog and all other rows alone.
  snapshot:=jsonb_build_object('enrollment_plan',jsonb_build_object(
    'program_code',code,'plan_code',choice,'display_name',program.name||' - One time',
    'catalog_only',true,'billing_cadence','one_time','minimum_commitment_months',12,
    'duration_days',program.metadata->'duration_days','catalog_cents',3000000,'market_code',market,
    'currency',ccy,'payment_enabled',false,'checkout_state','held','eligibility',jsonb_build_object('eligible',true)));
  SELECT cj.id INTO j FROM public.contact_journeys cj
    WHERE cj.contact_id=client AND cj.status IN ('active','paused','nurture')
      AND EXISTS (SELECT FROM public.contact_journey_steps WHERE journey_id=cj.id AND step_key='payment_agreement')
    ORDER BY cj.created_at DESC LIMIT 1;
  IF j IS NULL THEN
    j:=public.ensure_contact_journey(client,'direct_membership',jsonb_build_object('source','production_owner_enrollment'));
  END IF;
  SELECT id INTO STRICT step FROM public.contact_journey_steps WHERE journey_id=j AND step_key='payment_agreement';
  INSERT INTO public.journey_enrollment_activations(contact_id,journey_id,journey_step_id,program_code,program_name,
    plan_code,plan_price_id,market_code,merchant_route,billing_choice,billing_cadence,amount_cents,currency,
    commitment_months,coverage_months,minimum_contract_amount_cents,post_commitment_behavior,created_by,metadata)
  VALUES(client,j,step,code,program.name,NULL,NULL,market,NULL,'one_time',NULL,3000000,ccy,
    12,NULL,NULL,NULL,staff,snapshot) RETURNING id INTO activation;
  UPDATE public.client_memberships m SET
    program_code=code,plan_code=NULL,plan_price_id=NULL,market_code=market,merchant_route=NULL,
    billing_choice='one_time',billing_cadence=NULL,amount_cents=3000000,currency=ccy,commitment_months=12,
    commitment_ends_at=m.starts_at+make_interval(months=>12),coverage_months=NULL,
    minimum_contract_amount_cents=NULL,post_commitment_behavior=NULL,metadata=m.metadata||snapshot,updated_at=now()
  WHERE m.activation_id=activation AND m.primary_contact_id=client AND m.status='pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'No pending membership for legacy TEST enrollment'; END IF;
  INSERT INTO public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
    VALUES(client,'production_plan_intent_configured','Enrollment plan saved',staff,
      jsonb_build_object('program_code',code,'plan_code',choice,'price_id',NULL,'market_code',market,
        'currency',ccy,'merchant_route',NULL));
  RETURN jsonb_build_object('activation_id',activation,'market_code',market,'currency',ccy)||snapshot;
END $$;
