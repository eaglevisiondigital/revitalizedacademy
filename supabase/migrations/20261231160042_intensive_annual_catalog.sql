-- Run inside the enclosing migration transaction. Only future US and CA
-- selections use this product. Keep both the catalog and legacy contracts.
DO $intensive_catalog$
DECLARE
  product CONSTANT text := 'total_wellness_12_annual';
  program CONSTANT text := 'total-wellness-12';
  market record;
  template_id uuid;
  route text;
  old_key name;
  readiness text;
BEGIN
  SELECT CASE provider_mode WHEN 'live' THEN 'live_ready' WHEN 'sandbox' THEN 'sandbox_ready' END
    INTO STRICT readiness FROM private.payment_configuration WHERE singleton FOR SHARE;
  IF readiness IS NULL THEN RAISE EXCEPTION 'Unknown provider mode for Intensive'; END IF;
  PERFORM 1 FROM public.program_catalog WHERE program_code=program AND active FOR UPDATE;
  IF NOT FOUND OR private.production_client_agreement_publication_released() IS NOT TRUE THEN
    RAISE EXCEPTION 'An active 12-Month Intensive and released agreements are required';
  END IF;

  -- Fail on a pre-existing offer rather than replacing prices, terms or a route.
  IF EXISTS (SELECT FROM public.program_product_plans WHERE program_code=program AND active) THEN
    RAISE EXCEPTION 'Review the existing 12-Month Intensive product before adding a new one';
  END IF;
  INSERT INTO public.program_product_plans(
    program_code,plan_code,display_name,billing_cadence,minimum_commitment_months,coverage_months,
    minimum_contract_amount_cents,post_commitment_behavior,eligibility_months,active,metadata)
  VALUES (program,product,'12-Month Intensive','annual',12,12,3000000,'ends',0,true,
    '{"description":"One 12-month term. No automatic renewal."}');

  -- The old two-column key permits only one requirement for each template.
  -- Keep that invariant outside this exact product. Never re-key the original
  -- rows, which still serve existing enrollments without a plan code.
  LOCK TABLE public.program_agreement_requirements IN ACCESS EXCLUSIVE MODE NOWAIT;
  SELECT c.conname INTO old_key FROM pg_catalog.pg_constraint c
    WHERE c.conrelid='public.program_agreement_requirements'::regclass
      AND c.contype='u' AND pg_catalog.pg_get_constraintdef(c.oid)='UNIQUE (program_code, agreement_template_id)';
  IF old_key IS NOT NULL THEN
    CREATE UNIQUE INDEX program_agreement_requirement_intensive_scope
      ON public.program_agreement_requirements(program_code,agreement_template_id,
        ((program_code='total-wellness-12' AND plan_code IS NOT DISTINCT FROM 'total_wellness_12_annual')));
    EXECUTE format('ALTER TABLE public.program_agreement_requirements DROP CONSTRAINT %I',old_key);
  END IF;

  -- This AFTER trigger can issue or rebind agreements on historical memberships.
  -- Hold the lock across the two inserts and restore the exact prior state. Any
  -- failure rolls back both DDL and DML. All validation triggers stay enabled.
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_trigger WHERE tgrelid='public.program_agreement_requirements'::regclass
      AND tgname='backfill_program_agreement_requirement_trigger' AND tgenabled='O') THEN
    RAISE EXCEPTION 'Unexpected agreement backfill trigger state';
  END IF;
  ALTER TABLE public.program_agreement_requirements DISABLE TRIGGER backfill_program_agreement_requirement_trigger;
  FOR market IN SELECT * FROM (VALUES ('CA','CAD'),('US','USD')) AS m(country,ccy) LOOP
    -- Completion checks also consider unscoped requirements. Fail closed if a
    -- second contract could be required for either currency.
    IF (SELECT count(*) FROM public.program_agreement_requirements r
          WHERE r.program_code=program AND r.plan_code IS NULL AND r.active AND r.required
            AND (r.currency IS NULL OR r.currency=market.ccy)
            AND (r.billing_choice IS NULL OR r.billing_choice='one_time'))<>1 THEN
      RAISE EXCEPTION 'Missing or ambiguous prior Intensive contract for %',market.ccy;
    END IF;
    SELECT r.route_key INTO STRICT route FROM public.payment_merchant_routes r
      WHERE r.market_code=market.country AND r.country_code=market.country AND r.currency=market.ccy FOR SHARE;
    INSERT INTO public.program_plan_prices(
      plan_code,market_code,country_code,currency,amount_cents,merchant_route,checkout_state,active,metadata)
    VALUES(product,market.country,market.country,market.ccy,3000000,route,readiness,true,
      '{"no_fx_conversion":true}');

    SELECT t.id INTO STRICT template_id
    FROM public.program_agreement_requirements r
    JOIN public.agreement_templates t ON t.id=r.agreement_template_id
    WHERE r.program_code=program AND r.plan_code IS NULL AND r.currency=market.ccy
      AND r.active AND r.required AND r.billing_choice='one_time'
      AND to_jsonb(r)->>'billing_interval_months' IS NULL
      AND t.agreement_key='revitalized-academy-client-contract'
      AND t.version='MK7-12-MONTH-INTENSIVE-'||market.ccy||'-R2'
      AND t.status='published' AND t.audience='client' AND t.document_type='client_contract'
      AND t.requires_signature FOR SHARE OF t;
    INSERT INTO public.program_agreement_requirements(
      program_code,plan_code,agreement_template_id,billing_choice,currency,required,active)
    VALUES (program,product,template_id,'one_time',market.ccy,true,true);
  END LOOP;
  ALTER TABLE public.program_agreement_requirements ENABLE TRIGGER backfill_program_agreement_requirement_trigger;
END;
$intensive_catalog$;
