-- The owner reader can omit offer_billing_interval_months even after saving
-- the selected price interval. Both the picker and the assignment RPC call
-- this resolver. Preserve all existing publication and eligibility checks.
BEGIN;
ALTER FUNCTION private.enrollment_template_ids(public.journey_enrollment_activations,jsonb)
  RENAME TO enrollment_template_ids_before_foundations_interval;
REVOKE ALL ON FUNCTION private.enrollment_template_ids_before_foundations_interval(public.journey_enrollment_activations,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.enrollment_template_ids(a public.journey_enrollment_activations,prior jsonb)
RETURNS uuid[] LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE
  saved text:=a.metadata#>>'{enrollment_plan,billing_interval_months}';
  period integer;
BEGIN
  -- Older catalogs have no interval column. Keep those mappings and other
  -- programs on the existing path, including their null-interval rules.
  IF a.program_code='holistic-foundations' AND a.plan_code IN (
      'holistic_foundations_monthly_99','holistic_foundations_3_month',
      'holistic_foundations_6_month','holistic_foundations_annual')
    AND EXISTS (
    SELECT FROM public.program_agreement_requirements r
    WHERE r.program_code=a.program_code AND r.plan_code=a.plan_code AND r.active AND r.required
      AND (r.currency IS NULL OR r.currency=a.currency)
      AND (r.billing_choice IS NULL OR r.billing_choice=a.billing_choice)
      AND to_jsonb(r)->>'billing_interval_months' IS NOT NULL
  ) THEN
    SELECT months INTO period FROM (VALUES
      ('holistic_foundations_monthly_99',9900,1,29700),
      ('holistic_foundations_3_month',26700,3,26700),
      ('holistic_foundations_6_month',47400,6,47400),
      ('holistic_foundations_annual',82800,12,82800)
    ) offer(code,charge,months,minimum)
    WHERE a.plan_code=code AND a.amount_cents=charge AND a.minimum_contract_amount_cents=minimum
      AND a.commitment_months=greatest(3,months) AND a.billing_choice='monthly' AND a.billing_cadence='monthly'
      AND (a.market_code,a.currency) IN (('CA','CAD'),('US','USD'));

    -- A missing or conflicting snapshot must never select a different term
    -- or fall back to a generic contract. Honor any explicit prior interval.
    IF period IS NULL OR saved IS DISTINCT FROM period::text
      OR coalesce(prior->>'offer_billing_interval_months',saved) IS DISTINCT FROM saved
      OR coalesce(prior->>'billing_interval_months',saved) IS DISTINCT FROM saved
    THEN RETURN '{}'::uuid[]; END IF;
    prior:=prior||jsonb_build_object('offer_billing_interval_months',period,'billing_interval_months',period);
  END IF;
  RETURN private.enrollment_template_ids_before_foundations_interval(a,prior);
END $$;
REVOKE ALL ON FUNCTION private.enrollment_template_ids(public.journey_enrollment_activations,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
