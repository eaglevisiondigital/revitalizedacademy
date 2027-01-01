-- Forward review artifact after ca-enrollment-terms.sql. No price, flag,
-- route, agreement or client data updates. Both markets need a published
-- matching contract and a current price before links can be created.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $markets$
DECLARE
  link_command regprocedure:='private.nmi_checkout_link_command(text,jsonb)'::regprocedure;
  tier regprocedure:='private.nmi_tier_price_allowed(public.program_product_plans,public.program_plan_prices)'::regprocedure;
  old_rule text;
  definition text;
  guard constant text:='request.provider_mode=''live'' AND request.product=''program_plan'' AND request.currency=''CAD''';
BEGIN
  IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=tier)
       IS DISTINCT FROM '5497693088675d179a3a581cd1e5efd905dd9f7faf5f72741727f4f65765570f'
    OR (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=link_command AND prosecdef)
       IS DISTINCT FROM '74301a01086d2f4f6be3496a6540e3823c9802497ad65d7512c0be4e2fa4f744'
  THEN RAISE EXCEPTION 'Reconcile checkout rules against the reviewed enrollment release'; END IF;

  -- The original fallback compared the billing interval with the minimum.
  -- They differ for the one-month charge with a three-month minimum.
  CREATE OR REPLACE FUNCTION private.nmi_tier_price_allowed(
      p public.program_product_plans, pp public.program_plan_prices)
    RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $tier$
    SELECT coalesce(
      p.program_code='holistic-foundations' AND pp.country_code=pp.market_code
      AND (pp.market_code,pp.currency) IN (('CA','CAD'),('US','USD'))
      AND pp.plan_code=p.plan_code AND p.billing_cadence='monthly'
      AND pp.metadata->'nmi_billing_interval_months'=p.metadata->'enrollment_offer'->'billing_interval_months'
      AND to_jsonb(pp.amount_cents)=p.metadata->'enrollment_offer'->'billing_amount_cents'
      AND (p.plan_code,pp.amount_cents,pp.metadata->'nmi_billing_interval_months',
           p.minimum_commitment_months,p.minimum_contract_amount_cents) IN (
        ('holistic_foundations_monthly_99',9900,'1'::jsonb,3,29700),
        ('holistic_foundations_3_month',26700,'3'::jsonb,3,26700),
        ('holistic_foundations_6_month',47400,'6'::jsonb,6,47400),
        ('holistic_foundations_annual',82800,'12'::jsonb,12,82800)),false)
  $tier$;

  -- Apply the same signed-payer check at context AND claim. The browser
  -- receives no authority to choose a country, price or checkout route.
  definition:=pg_get_functiondef(link_command);
  IF cardinality(string_to_array(definition,guard))<>2 THEN
    RAISE EXCEPTION 'Review the signed enrollment check'; END IF;
  EXECUTE replace(definition,guard,
    'request.provider_mode=''live'' AND request.product=''program_plan'' AND request.currency IN (''CAD'',''USD'')');

  LOCK TABLE private.payment_requests IN ACCESS EXCLUSIVE MODE;
  SELECT pg_get_expr(conbin,conrelid) INTO STRICT old_rule FROM pg_constraint
    WHERE conrelid='private.payment_requests'::regclass AND conname='payment_requests_market_route'
      AND contype='c' AND convalidated;
  IF strpos(old_rule,'holistic_foundations_monthly_99')=0 OR strpos(old_rule,'US_NMI')=0 OR
     strpos(old_rule,'billing_interval_months')=0 OR strpos(old_rule,'holistic_foundations_annual')=0 THEN
    RAISE EXCEPTION 'Review the installed enrollment route constraint'; END IF;
  -- Preserve all prior transactions. Add only the exact one-month offer,
  -- including the first sandbox charge for TEST in both markets.
  EXECUTE format($rule$
    ALTER TABLE private.payment_requests ADD CONSTRAINT payment_requests_foundations_markets
      CHECK ((%s) OR (market_code=country AND
        ((country='CA' AND currency='CAD' AND merchant_route='CA_NMI')
          OR (country='US' AND currency='USD' AND merchant_route='US_NMI'))
        AND provider_mode IN ('sandbox','live') AND product='program_plan' AND plan='monthly'
        AND activation_id IS NOT NULL AND plan_price_id IS NOT NULL
        AND plan_code='holistic_foundations_monthly_99'
        AND total_cents=9900 AND billing_interval_months=1 AND initial_billing_months=1
        AND minimum_commitment_months=3 AND minimum_contract_amount_cents=29700
        AND post_commitment_behavior='continues_month_to_month') IS TRUE)
  $rule$,old_rule);
  ALTER TABLE private.payment_requests DROP CONSTRAINT payment_requests_market_route;
  ALTER TABLE private.payment_requests RENAME CONSTRAINT payment_requests_foundations_markets TO payment_requests_market_route;
END
$markets$;
COMMIT;
