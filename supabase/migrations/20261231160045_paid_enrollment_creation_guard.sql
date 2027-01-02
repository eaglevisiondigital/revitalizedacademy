-- New paid enrollments must be collectible. Existing signed, unsigned and
-- legacy records retain their original terms and can still change status.
CREATE FUNCTION private.assert_enrollment_collection(a public.journey_enrollment_activations)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  market text;
  ccy text;
  ready text;
  schedule jsonb;
BEGIN
  SELECT private.normalized_contact_market(c.country) INTO market
    FROM public.contacts c WHERE c.id=a.contact_id FOR SHARE;
  ccy:=CASE market WHEN 'CA' THEN 'CAD' WHEN 'US' THEN 'USD' WHEN 'GB' THEN 'GBP' END;
  IF ccy IS NULL OR a.market_code IS DISTINCT FROM market OR a.currency IS DISTINCT FROM ccy THEN
    RAISE EXCEPTION 'Enrollment blocked for %. Check the client country, market and payment currency.',
      coalesce(a.program_name,a.program_code,'this program') USING ERRCODE='22023';
  END IF;
  SELECT CASE provider_mode WHEN 'live' THEN 'live_ready' WHEN 'sandbox' THEN 'sandbox_ready' END
    INTO ready FROM private.payment_configuration WHERE singleton FOR SHARE;

  -- The merchant route identifies the catalog market. NMI uses its own
  -- processor controls. This check neither changes those nor enables a route.
  PERFORM 1 FROM public.program_catalog c
    JOIN public.program_product_plans p USING(program_code)
    JOIN public.program_plan_prices x USING(plan_code)
    JOIN public.payment_merchant_routes r ON r.route_key=x.merchant_route
      AND r.market_code=x.market_code AND r.country_code=x.country_code AND r.currency=x.currency
    WHERE c.program_code=a.program_code AND c.active AND p.plan_code=a.plan_code AND p.active
      AND p.effective_from<=now() AND (p.effective_until IS NULL OR p.effective_until>now())
      AND x.id=a.plan_price_id AND x.active AND x.market_code=market AND x.country_code=market
      AND x.currency=ccy AND x.checkout_state=ready AND x.amount_cents=a.amount_cents
      AND x.merchant_route=a.merchant_route AND p.billing_cadence=a.billing_cadence
      AND a.billing_choice=CASE p.billing_cadence WHEN 'annual' THEN 'one_time' ELSE p.billing_cadence END
      AND x.effective_from<=now() AND (x.effective_until IS NULL OR x.effective_until>now())
      AND coalesce(a.metadata#>>'{enrollment_plan,catalog_only}','false')<>'true'
    FOR SHARE OF c,p,x,r;
  IF FOUND THEN RETURN; END IF;

  -- The existing recorder ties the obligation to this activation, contact,
  -- currency and fixed price. A client-supplied metadata flag cannot qualify.
  IF to_regclass('private.external_enrollment_deposits') IS NOT NULL THEN
    SELECT d.terms INTO schedule FROM private.external_enrollment_deposits d
      WHERE d.activation_id=a.id AND d.contact_id=a.contact_id AND d.currency=ccy
        AND d.total_cents=private.enrollment_fixed_total(a) AND d.recorded_by IS NOT NULL FOR SHARE;
    IF FOUND AND schedule=private.external_enrollment_plan(a,
      (schedule->>'deposit_cents')::integer,schedule->>'frequency',
      (schedule->>'installment_count')::integer,(schedule->>'first_due_date')::date,
      (schedule->>'threshold_cents')::integer,schedule->>'deposit_frequency',
      (schedule->>'deposit_installment_count')::integer,(schedule->>'deposit_first_due_date')::date)
      THEN RETURN; END IF;
  END IF;
  RAISE EXCEPTION 'Enrollment blocked for % (%). No active plan with a checkout-ready price or saved external payment schedule. Choose a ready plan or save the enrollment with a payment schedule.',
    coalesce(a.program_name,a.program_code,'this program'),ccy USING ERRCODE='22023';
END $$;

-- A deferred constraint covers all creation paths, including direct database
-- writes. Read the final row so an atomic schedule can reference its new ID.
CREATE FUNCTION private.check_enrollment_collection() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.journey_enrollment_activations;
BEGIN
  IF TG_OP='UPDATE' AND
    (OLD.contact_id,OLD.program_code,OLD.plan_code,OLD.plan_price_id,OLD.market_code,OLD.currency,
      OLD.amount_cents,OLD.billing_choice,OLD.billing_cadence,OLD.merchant_route,OLD.minimum_contract_amount_cents,
      OLD.metadata->'enrollment_plan') IS NOT DISTINCT FROM
    (NEW.contact_id,NEW.program_code,NEW.plan_code,NEW.plan_price_id,NEW.market_code,NEW.currency,
      NEW.amount_cents,NEW.billing_choice,NEW.billing_cadence,NEW.merchant_route,NEW.minimum_contract_amount_cents,
      NEW.metadata->'enrollment_plan') THEN RETURN NULL; END IF;
  SELECT * INTO a FROM public.journey_enrollment_activations WHERE id=NEW.id;
  IF FOUND THEN PERFORM private.assert_enrollment_collection(a); END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER paid_enrollment_requires_collection
  AFTER INSERT OR UPDATE OF contact_id,program_code,plan_code,plan_price_id,market_code,currency,amount_cents,
    billing_choice,billing_cadence,merchant_route,minimum_contract_amount_cents,metadata
  ON public.journey_enrollment_activations DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION private.check_enrollment_collection();
REVOKE ALL ON FUNCTION private.assert_enrollment_collection(public.journey_enrollment_activations),
  private.check_enrollment_collection() FROM PUBLIC,anon,authenticated,service_role;

-- Keep the existing owner, country, eligibility, correction and legal checks.
-- Validate within the normal save RPC as well as at transaction completion.
ALTER FUNCTION private.save_production_client_plan_intent(uuid,text) RENAME TO save_enrollment_terms;
REVOKE ALL ON FUNCTION private.save_enrollment_terms(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.save_production_client_plan_intent(p_contact_id uuid,p_plan_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; a public.journey_enrollment_activations;
BEGIN
  PERFORM private.require_production_enrollment_owner(p_contact_id);
  result:=private.save_enrollment_terms(p_contact_id,p_plan_code);
  SELECT * INTO STRICT a FROM public.journey_enrollment_activations
    WHERE id=(result->>'activation_id')::uuid AND contact_id=p_contact_id;
  PERFORM private.assert_enrollment_collection(a);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION private.save_production_client_plan_intent(uuid,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.save_production_client_plan_intent(uuid,text) TO authenticated;

-- Preview and save share the existing fixed-total and installment calculations.
-- Resolve the product, currency and market again on every call. A failure in
-- either part aborts both enrollment creation and schedule recording.
CREATE FUNCTION private.enroll_with_external_schedule(
  p_contact_id uuid,p_plan_code text,p_schedule jsonb,p_preview boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  options jsonb; item jsonb; a public.journey_enrollment_activations; result jsonb;
  expected integer:=(p_schedule->>'p_expected_total_cents')::integer;
  paid integer:=(p_schedule->>'p_deposit_cents')::integer;
  threshold integer:=(p_schedule->>'p_threshold_cents')::integer;
  frequency text:=p_schedule->>'p_frequency';
  installments integer:=(p_schedule->>'p_installment_count')::integer;
  first_due date:=(p_schedule->>'p_first_due_date')::date;
  deposit_frequency text:=p_schedule->>'p_deposit_frequency';
  deposit_count integer:=(p_schedule->>'p_deposit_installment_count')::integer;
  first_deposit date:=(p_schedule->>'p_deposit_first_due_date')::date;
BEGIN
  PERFORM private.require_production_enrollment_owner(p_contact_id);
  IF p_preview IS NULL OR expected IS NULL OR threshold IS NULL OR paid IS NULL THEN
    RAISE EXCEPTION 'Confirm the expected total, deposit and threshold.' USING ERRCODE='22023';
  END IF;
  PERFORM 1 FROM public.contacts WHERE id=p_contact_id FOR UPDATE;
  options:=private.production_client_plan_options(p_contact_id);
  SELECT value INTO item FROM jsonb_array_elements(options->'plans') WHERE value->>'plan_code'=p_plan_code;
  a.market_code:=options->>'market_code';
  a.currency:=CASE a.market_code WHEN 'US' THEN 'USD' WHEN 'CA' THEN 'CAD' WHEN 'GB' THEN 'GBP' END;
  IF a.currency IS NULL OR a.currency IS DISTINCT FROM item->>'currency'
    OR a.currency IS DISTINCT FROM p_schedule->>'currency'
    OR (item#>>'{eligibility,eligible}')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'The selected plan has no eligible price in the client currency.' USING ERRCODE='22023';
  END IF;
  a.program_code:=item->>'program_code';
  a.billing_choice:=item->>'billing_cadence';
  a.metadata:=jsonb_build_object('enrollment_plan',item);
  IF item->>'catalog_only'='true' THEN
    a.amount_cents:=(item->>'catalog_cents')::integer;
  ELSE
    a.plan_code:=p_plan_code;
    a.plan_price_id:=(item->>'price_id')::uuid;
    a.minimum_contract_amount_cents:=(item->>'minimum_contract_amount_cents')::integer;
  END IF;
  IF private.enrollment_fixed_total(a) IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'The fixed program total changed. Review the selected price.' USING ERRCODE='40001';
  END IF;
  IF p_preview THEN
    RETURN private.external_enrollment_plan(a,paid,frequency,installments,first_due,threshold,
      deposit_frequency,deposit_count,first_deposit)||jsonb_build_object('paid_cents',paid,'threshold_met',paid>=threshold);
  END IF;
  result:=private.save_enrollment_terms(p_contact_id,p_plan_code);
  SELECT * INTO STRICT a FROM public.journey_enrollment_activations
    WHERE id=(result->>'activation_id')::uuid AND contact_id=p_contact_id FOR UPDATE;
  IF a.currency IS DISTINCT FROM p_schedule->>'currency' THEN
    RAISE EXCEPTION 'Enrollment currency changed. Review the selected price.' USING ERRCODE='40001';
  END IF;
  result:=private.record_external_enrollment_deposit(p_contact_id,a.id,p_plan_code,paid,frequency,installments,
    first_due,threshold,deposit_frequency,deposit_count,first_deposit,expected);
  PERFORM private.assert_enrollment_collection(a);
  RETURN result;
END $$;
CREATE FUNCTION public.enroll_with_external_schedule(
  p_contact_id uuid,p_plan_code text,p_schedule jsonb,p_preview boolean)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.enroll_with_external_schedule(p_contact_id,p_plan_code,p_schedule,p_preview)
$$;
REVOKE ALL ON FUNCTION private.enroll_with_external_schedule(uuid,text,jsonb,boolean),
  public.enroll_with_external_schedule(uuid,text,jsonb,boolean) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.enroll_with_external_schedule(uuid,text,jsonb,boolean),
  public.enroll_with_external_schedule(uuid,text,jsonb,boolean) TO authenticated;
