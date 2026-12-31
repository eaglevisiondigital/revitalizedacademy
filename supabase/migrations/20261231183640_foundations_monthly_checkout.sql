-- The recovered December NMI schema allowed only the old monthly CAD 89
-- contract. Preserve every existing route, including historical renewals.
-- Change only the known gateway and summary bodies. A newer installation
-- with its own monthly support must keep its own processor implementation.
BEGIN;
DO $monthly$
DECLARE
  gateway regprocedure:='private.insert_payment_request_for_gateway(uuid,jsonb,text,uuid,uuid,text,text)'::regprocedure;
  summary regprocedure:='private.payment_request_summary(uuid)'::regprocedure;
  definition text;
  original_check text;
  digest text;
  marker constant text:=$old$v_plan.plan_code IS DISTINCT FROM 'holistic_foundations_3_month'
      OR v_price.amount_cents IS DISTINCT FROM 8900
      OR v_plan.minimum_commitment_months IS DISTINCT FROM 3
      OR v_plan.minimum_contract_amount_cents IS DISTINCT FROM 26700$old$;
BEGIN
  SELECT pg_get_functiondef(oid),encode(sha256(convert_to(prosrc,'UTF8')),'hex')
    INTO STRICT definition,digest FROM pg_proc WHERE oid=gateway AND prosecdef;
  SELECT pg_get_expr(conbin,conrelid) INTO STRICT original_check FROM pg_constraint
    WHERE conrelid='private.payment_requests'::regclass AND conname='payment_requests_market_route'
      AND contype='c' AND convalidated;
  IF digest<>'7fd6086617285eb16be522746466cbd29840182613a29c0a7129679d485614d9' THEN
    IF strpos(definition,'holistic_foundations_monthly_99')>0
      AND strpos(original_check,'holistic_foundations_monthly_99')>0 THEN
      RAISE NOTICE 'Existing Foundations monthly checkout retained. Verify the CAD 99 walk before release.';
      RETURN;
    END IF;
    RAISE EXCEPTION 'Review the installed Foundations NMI gateway and route before release';
  END IF;
  IF strpos(definition,marker)=0 OR strpos(original_check,'holistic_foundations_3_month')=0
     OR strpos(original_check,'8900')=0 THEN
    RAISE EXCEPTION 'Unexpected Foundations monthly route';
  END IF;
  -- All mode, market, region, activation, eligibility, duplicate, consent
  -- and schedule checks still apply. No USD processor route is added here.
  EXECUTE replace(definition,marker,$new$v_plan.minimum_commitment_months IS DISTINCT FROM 3
      OR NOT ((
        (v_plan.plan_code='holistic_foundations_3_month' AND v_price.amount_cents=8900
          AND v_plan.minimum_contract_amount_cents=26700)
        OR (v_plan.program_code='holistic-foundations' AND v_plan.plan_code='holistic_foundations_monthly_99'
          AND v_market='CA' AND v_price.currency='CAD' AND v_price.amount_cents=9900
          AND v_plan.minimum_contract_amount_cents=29700 AND v_plan.billing_interval_count=1
          AND coalesce(v_price.metadata->>'nmi_billing_interval_months','1')='1')
      ) IS TRUE)$new$);
  EXECUTE format($route$ALTER TABLE private.payment_requests
    DROP CONSTRAINT payment_requests_market_route,
    ADD CONSTRAINT payment_requests_market_route CHECK ((%s) OR ((
      country='CA' AND currency='CAD' AND merchant_route='CA_NMI'
      AND product='program_plan' AND plan='monthly' AND plan_code='holistic_foundations_monthly_99'
      AND activation_id IS NOT NULL AND plan_price_id IS NOT NULL AND market_code='CA'
      AND total_cents=9900 AND minimum_commitment_months=3 AND minimum_contract_amount_cents=29700
      AND post_commitment_behavior='continues_month_to_month' AND initial_billing_months=1
    ) IS TRUE))$route$,original_check);
  -- The production checkout validates the interval as well as the first amount.
  SELECT pg_get_functiondef(oid),encode(sha256(convert_to(prosrc,'UTF8')),'hex')
    INTO STRICT definition,digest FROM pg_proc WHERE oid=summary AND prosecdef;
  IF digest='ab83b35d8df6b4bcefaca86c31f37ef4ccd34275f7e8bfd4bf665bc8984b12cd' THEN
    EXECUTE replace(definition,'|| CASE WHEN private.nmi_initial_prepayment_available(r)',
      $interval$|| CASE WHEN r.plan_code='holistic_foundations_monthly_99' AND r.merchant_route='CA_NMI'
        THEN jsonb_build_object('billing_interval_months',1) ELSE '{}'::jsonb END
      || CASE WHEN private.nmi_initial_prepayment_available(r)$interval$);
  ELSIF strpos(definition,'billing_interval_months')=0 THEN
    RAISE EXCEPTION 'Review the installed monthly checkout summary before release';
  END IF;
END $monthly$;
COMMIT;
