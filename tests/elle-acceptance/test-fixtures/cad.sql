-- New CAD enrollment offers on the isolated TEST project only.
-- Preserve all plan/price identities and historic terms. No processor changes.
DO $cad$
DECLARE
  host text := nullif(current_setting('app.settings.supabase_url',true),'');
BEGIN
  IF (host IS NOT NULL AND rtrim(host,'/') <> 'https://ferlxtisjxdvkjkgkqiy.supabase.co')
    OR NOT EXISTS (SELECT FROM supabase_migrations.schema_migrations WHERE version='20261228100717' AND name='test_elle_coach_calendar_hold')
    OR NOT EXISTS (SELECT FROM supabase_migrations.schema_migrations WHERE version='20261228094133' AND name='test_elle_coach_schedule')
    OR NOT EXISTS (SELECT FROM public.contacts WHERE id='ef8637f6-8b80-4195-a55d-8e17b670924b' AND email='rva-item2-791a80cec1d6-client@example.invalid' AND private.normalized_contact_market(country)='CA')
    OR NOT EXISTS (SELECT FROM public.payment_merchant_routes WHERE route_key='CA_AUTHORIZE_NET' AND NOT payment_enabled AND configuration_state='disabled' FOR SHARE)
  THEN RAISE EXCEPTION 'TEST or disabled CAD route guard failed'; END IF;
  LOCK TABLE public.program_product_plans, public.program_plan_prices IN SHARE ROW EXCLUSIVE MODE;
  UPDATE public.program_plan_prices pr SET active=false,updated_at=now()
    WHERE market_code='CA' AND currency='CAD' AND active AND merchant_route='CA_AUTHORIZE_NET'
      AND (plan_code,amount_cents) IN (('holistic_foundations_monthly_flex',10000),
        ('holistic_foundations_3_month',8900),('holistic_foundations_annual_established',94800));
  INSERT INTO public.program_product_plans(plan_code,program_code,display_name,billing_cadence,
    minimum_commitment_months,coverage_months,minimum_contract_amount_cents,
    post_commitment_behavior,eligibility_months,active,metadata)
  SELECT code,'holistic-foundations',label,cadence,minimum,coverage,total,after_term,0,true,
    '{"agreement_status":"held"}'::jsonb
  FROM (VALUES
    ('holistic_foundations_monthly_99','Holistic Foundations Monthly','monthly',3,NULL,29700,'continues_month_to_month'),
    ('holistic_foundations_6_month','Holistic Foundations 6-Month Prepaid','annual',6,6,47400,'ends'),
    ('holistic_foundations_annual','Holistic Foundations 12-Month Prepaid','annual',12,12,82800,'ends')
  ) AS v(code,label,cadence,minimum,coverage,total,after_term)
  ON CONFLICT DO NOTHING;
  INSERT INTO public.program_plan_prices(plan_code,market_code,country_code,currency,
    amount_cents,merchant_route,checkout_state,metadata)
  SELECT code,'CA','CA','CAD',amount,'CA_AUTHORIZE_NET','held','{"payment_release":"held","no_fx_conversion":true}'::jsonb
  FROM (VALUES ('holistic_foundations_monthly_99',9900),('holistic_foundations_6_month',47400),
    ('holistic_foundations_annual',82800)) v(code,amount)
  ON CONFLICT DO NOTHING;
  IF (SELECT count(*)=4 AND bool_and(pr.checkout_state='held' AND pr.currency='CAD' AND pr.merchant_route='CA_AUTHORIZE_NET'
    AND p.eligibility_months=0 AND p.effective_from<=now() AND pr.effective_from<=now()
    AND p.effective_until IS NULL AND pr.effective_until IS NULL
    AND (p.plan_code,pr.amount_cents,p.minimum_commitment_months,p.minimum_contract_amount_cents,
         p.billing_cadence,coalesce(p.coverage_months,0),p.post_commitment_behavior) IN
      (('holistic_foundations_monthly_99',9900,3,29700,'monthly',0,'continues_month_to_month'),
       ('holistic_foundations_3_month_prepaid',26700,3,26700,'annual',3,'ends'),
       ('holistic_foundations_6_month',47400,6,47400,'annual',6,'ends'),
       ('holistic_foundations_annual',82800,12,82800,'annual',12,'ends')))
    FROM public.program_product_plans p JOIN public.program_plan_prices pr USING(plan_code)
    WHERE p.program_code='holistic-foundations' AND p.active AND pr.active AND pr.market_code='CA') IS NOT TRUE
  THEN RAISE EXCEPTION 'Unexpected TEST options, all changes rolled back'; END IF;
END $cad$;
SELECT now() AS checked, p.plan_code,pr.currency,pr.amount_cents,p.minimum_commitment_months,
  p.coverage_months,pr.checkout_state,r.payment_enabled
FROM public.program_product_plans p JOIN public.program_plan_prices pr USING(plan_code)
JOIN public.payment_merchant_routes r ON r.route_key=pr.merchant_route
WHERE p.program_code='holistic-foundations' AND p.active AND pr.active AND pr.market_code='CA'
ORDER BY pr.amount_cents;
