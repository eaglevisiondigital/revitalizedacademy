-- Run after seeding the two published R2 versions and applying the migration
-- in a disposable database. Activations below exist only as local variables.
DO $test_intensive_catalog$
DECLARE
  product CONSTANT text := 'total_wellness_12_annual';
  program CONSTANT text := 'total-wellness-12';
  ready CONSTANT jsonb := '{"agreement_mapping_ready":true,"billing_interval_months":1}';
  market record;
  a public.journey_enrollment_activations;
  expected uuid;
  selected uuid[];
BEGIN
  IF NOT EXISTS (
    SELECT FROM public.program_product_plans p
    WHERE p.plan_code=product AND p.program_code=program AND p.active
      AND p.billing_cadence='annual' AND p.billing_interval_count=1
      AND p.minimum_commitment_months=12 AND p.coverage_months=12
      AND p.minimum_contract_amount_cents=3000000 AND p.post_commitment_behavior='ends'
      AND p.eligibility_months=0 AND p.effective_from<=now() AND p.effective_until IS NULL
  ) THEN RAISE EXCEPTION 'Wrong Intensive product terms'; END IF;

  a.contact_id:=gen_random_uuid();
  IF (private.plan_eligibility(a.contact_id,product)->>'eligible')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'The Intensive must not require a Foundations membership';
  END IF;
  IF (SELECT count(*) FROM public.program_plan_prices WHERE plan_code=product)<>2
    OR (SELECT count(*) FROM public.program_agreement_requirements WHERE plan_code=product)<>2 THEN
    RAISE EXCEPTION 'Expected only two exact market prices and requirements';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_trigger
    WHERE tgrelid='public.program_agreement_requirements'::regclass
      AND tgname='backfill_program_agreement_requirement_trigger' AND tgenabled='O') THEN
    RAISE EXCEPTION 'The agreement backfill trigger was not restored';
  END IF;
  FOR market IN SELECT * FROM (VALUES ('CA','CAD'),('US','USD')) AS m(country,ccy) LOOP
    SELECT x.id,x.amount_cents,x.merchant_route INTO STRICT a.plan_price_id,a.amount_cents,a.merchant_route
      FROM public.program_plan_prices x JOIN public.payment_merchant_routes r ON r.route_key=x.merchant_route
      WHERE x.plan_code=product AND x.active AND x.effective_from<=now() AND x.effective_until IS NULL
        AND x.market_code=market.country AND x.country_code=market.country AND x.currency=market.ccy
        AND x.amount_cents=3000000 AND x.checkout_state='sandbox_ready'
        AND r.market_code=x.market_code AND r.currency=x.currency AND r.country_code=x.country_code;
    SELECT t.id INTO STRICT expected FROM public.agreement_templates t
      WHERE t.agreement_key='revitalized-academy-client-contract'
        AND t.version='MK7-12-MONTH-INTENSIVE-'||market.ccy||'-R2'
        AND t.status='published' AND t.audience='client' AND t.document_type='client_contract'
        AND t.requires_signature;
    a.program_code:=program;
    a.market_code:=market.country;
    a.currency:=market.ccy;
    a.plan_code:=product;
    a.billing_cadence:='annual';
    a.billing_choice:='one_time';
    a.coverage_months:=12;
    a.commitment_months:=12;
    a.minimum_contract_amount_cents:=3000000;
    a.post_commitment_behavior:='ends';
    a.metadata:=jsonb_build_object('enrollment_plan',jsonb_build_object(
      'plan_code',product,'price_id',a.plan_price_id,'billing_cadence','annual','billing_interval_months',1));
    selected:=private.enrollment_template_ids(a,ready);
    IF selected IS DISTINCT FROM ARRAY[expected] OR private.enrollment_fixed_total(a) IS DISTINCT FROM 3000000 THEN
      RAISE EXCEPTION 'Wrong % Intensive contract or total',market.ccy;
    END IF;
    IF cardinality(private.enrollment_template_ids(a,'{"agreement_mapping_ready":false}')) IS DISTINCT FROM 0 THEN
      RAISE EXCEPTION 'A blocked plan must not resolve a contract';
    END IF;
    a.billing_choice:='monthly';
    IF cardinality(private.enrollment_template_ids(a,ready)) IS DISTINCT FROM 0 THEN
      RAISE EXCEPTION 'Monthly billing matched a one-time Intensive contract';
    END IF;
    a.billing_choice:='one_time';
    a.currency:='GBP';
    IF cardinality(private.enrollment_template_ids(a,ready)) IS DISTINCT FROM 0 THEN
      RAISE EXCEPTION 'Unsupported currency matched an Intensive agreement';
    END IF;
    a.currency:=market.ccy;
    a.plan_code:='holistic_foundations_annual';
    IF cardinality(private.enrollment_template_ids(a,ready)) IS DISTINCT FROM 0 THEN
      RAISE EXCEPTION 'Incorrect product matched an Intensive agreement';
    END IF;
    a.plan_code:=NULL;
    a.plan_price_id:=NULL;
    a.billing_cadence:=NULL;
    a.merchant_route:=NULL;
    a.metadata:='{"enrollment_plan":{"catalog_only":true,"billing_cadence":"one_time"}}';
    IF private.enrollment_template_ids(a,'{"agreement_mapping_ready":false}') IS DISTINCT FROM ARRAY[expected] THEN
      RAISE EXCEPTION 'Historical % null-plan resolution changed',market.ccy;
    END IF;
  END LOOP;
END;
$test_intensive_catalog$;
