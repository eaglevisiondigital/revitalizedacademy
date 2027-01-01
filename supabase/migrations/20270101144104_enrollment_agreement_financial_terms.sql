-- Only new renders use these terms. Never rewrite an issued document, signature,
-- legal template, route or payment. Keep the existing two-phase schedule renderer.
BEGIN;
ALTER FUNCTION private.enrollment_contract_values(public.journey_enrollment_activations,jsonb)
  RENAME TO enrollment_scheduled_contract_values;

CREATE FUNCTION private.enrollment_contract_values(a public.journey_enrollment_activations, fields jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE
  term text;
  appendix text;
  amount text;
  monthly text;
  period integer;
  expected integer;
  deposit text;
BEGIN
  fields:=fields||jsonb_build_object('currency',a.currency);
  IF private.external_enrollment_terms(a) IS NOT NULL THEN
    RETURN private.enrollment_scheduled_contract_values(a,fields);
  END IF;

  IF a.program_code='total-wellness-12' AND a.plan_code='total_wellness_12_annual' THEN
    IF (a.amount_cents=3000000 AND a.minimum_contract_amount_cents=3000000
        AND a.commitment_months=12 AND a.coverage_months=12 AND a.billing_choice='one_time'
        AND a.billing_cadence='annual' AND a.currency IN ('CAD','USD')) IS NOT TRUE THEN
      RAISE EXCEPTION 'Review the saved Intensive total, duration and currency before assigning the agreement.'
        USING ERRCODE='22023';
    END IF;
    term:='12 months';
    deposit:=a.currency||' 10000.00';
    appendix:=a.program_name||' · Total '||a.currency||' 30000.00'||
      E'\nDue at signing: '||deposit||E'\nRemaining after signing payment: '||a.currency||' 20000.00';
    RETURN fields||jsonb_build_object('program_name',a.program_name,'term_duration',term,
      'monthly_fee','Not applicable','adjusted_monthly_payment','Not applicable',
      'good_faith_deposit',deposit,'adjusted_billing_payment','Not applicable',
      'payment_schedule',appendix,'appendix_a_plan_structure',appendix);
  END IF;

  IF a.program_code='holistic-foundations' AND a.currency IN ('CAD','USD') THEN
    SELECT m,c INTO period,expected FROM (VALUES
      ('holistic_foundations_monthly_99',1,9900),
      ('holistic_foundations_3_month',3,26700),
      ('holistic_foundations_6_month',6,47400),
      ('holistic_foundations_annual',12,82800)
    ) AS plan(code,m,c) WHERE code=a.plan_code;
  END IF;
  IF period IS NULL THEN
    RETURN private.enrollment_scheduled_contract_values(a,fields);
  END IF;

  -- The recovered catalog also used the three-month code for installments.
  -- Keep non-financial legacy documents readable without quoting the retired rate.
  IF a.plan_code='holistic_foundations_3_month' AND a.amount_cents=8900 THEN
    IF fields ?| ARRAY['monthly_fee','adjusted_monthly_payment','adjusted_billing_payment',
                        'billing_interval_months','good_faith_deposit','payment_schedule','appendix_a_plan_structure'] THEN
      RAISE EXCEPTION 'Retired Foundations price. Review and correct the saved plan before assigning new terms.'
        USING ERRCODE='22023';
    END IF;
    RETURN fields;
  END IF;
  IF (a.amount_cents=expected AND a.billing_choice='monthly' AND a.billing_cadence='monthly'
      AND a.commitment_months=greatest(3,period)
      AND a.minimum_contract_amount_cents=CASE WHEN period=1 THEN 29700 ELSE expected END
      AND coalesce((a.metadata#>>'{enrollment_plan,billing_interval_months}')::integer,1)=period) IS NOT TRUE THEN
    RAISE EXCEPTION 'Review the saved Foundations price, interval and minimum before assigning the agreement.'
      USING ERRCODE='22023';
  END IF;

  amount:=a.currency||' '||to_char(expected/100.0,'FM9999999990.00');
  monthly:=CASE WHEN period=1 THEN amount ELSE 'Not applicable' END;
  term:=CASE WHEN period=1 THEN '3-month minimum' WHEN period=3 THEN '3 months paid up front'
        ELSE period||' months' END;
  appendix:=a.program_name||E'\n'||CASE WHEN period=1 THEN amount||'/month · '||term
              ELSE amount||' for '||term END;
  RETURN fields||jsonb_build_object('program_name',a.program_name,'term_duration',term,
    'minimum_commitment_months',a.commitment_months,'billing_interval_months',period,
    'adjusted_billing_payment',amount,'monthly_fee',monthly,'adjusted_monthly_payment',monthly,
    'good_faith_deposit','Not applicable','payment_schedule',appendix,'appendix_a_plan_structure',appendix);
END $$;

REVOKE ALL ON FUNCTION private.enrollment_contract_values(public.journey_enrollment_activations,jsonb),
  private.enrollment_scheduled_contract_values(public.journey_enrollment_activations,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
