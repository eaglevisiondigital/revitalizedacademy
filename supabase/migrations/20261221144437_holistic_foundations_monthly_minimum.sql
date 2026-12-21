-- Three monthly payments of $99. The prepaid offer has its own plan code.
DO $$
BEGIN
  UPDATE public.program_product_plans
     SET minimum_commitment_months = 3,
         minimum_contract_amount_cents = 29700
   WHERE plan_code = 'holistic_foundations_monthly_99'
     AND program_code = 'holistic-foundations'
     AND billing_cadence = 'monthly'
     AND minimum_commitment_months = 1
     AND minimum_contract_amount_cents = 9900;

  IF FOUND OR EXISTS (
    SELECT FROM public.program_product_plans
     WHERE plan_code = 'holistic_foundations_monthly_99'
       AND program_code = 'holistic-foundations'
       AND billing_cadence = 'monthly'
       AND minimum_commitment_months = 3
       AND minimum_contract_amount_cents = 29700
  ) THEN
    RETURN;
  END IF;

  -- The recovered schema predates these products. Never create a missing plan.
  IF EXISTS (
    SELECT FROM public.program_product_plans
     WHERE plan_code IN ('holistic_foundations_monthly_99',
                         'holistic_foundations_6_month', 'holistic_foundations_annual')
  ) THEN
    RAISE EXCEPTION 'Unexpected or missing terms for holistic_foundations_monthly_99';
  END IF;
END
$$;
