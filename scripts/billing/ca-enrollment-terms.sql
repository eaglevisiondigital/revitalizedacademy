-- Single atomic, forward-only upgrade for the four Canadian enrollment terms.
-- Deploy the matching payer-session change first. No client data is rewritten.
-- Preserve every existing row and route. Permit only the additional Canadian
-- monthly tuple with its actual three-payment minimum.
DO $release$
DECLARE
  old_rule text;
  n integer;
BEGIN
  PERFORM set_config('lock_timeout','2s',true);
  IF current_user <> 'postgres' OR NOT EXISTS (
    SELECT FROM public.app_runtime_config WHERE config_key='client_onboarding'
      AND active AND config_value->>'origin'='https://revitalizedacademy.com'
  ) OR NOT EXISTS (SELECT FROM private.payment_configuration WHERE singleton AND enabled AND provider_mode='live')
    THEN RAISE EXCEPTION 'Expected active production site and live configuration'; END IF;

  LOCK TABLE private.payment_requests IN ACCESS EXCLUSIVE MODE;
  SELECT pg_get_expr(conbin,conrelid) INTO STRICT old_rule FROM pg_constraint
    WHERE conrelid='private.payment_requests'::regclass AND conname='payment_requests_market_route'
      AND contype='c' AND convalidated;
  IF md5(old_rule) IS DISTINCT FROM 'd2b6064f521fe0fe77f1871467e2b59b'
    OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure(
       'private.nmi_tier_price_allowed(public.program_product_plans,public.program_plan_prices)'))
       IS DISTINCT FROM 'c21038b31f0ca9597258ba0c5926ba54'
    OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure(
       'private.nmi_checkout_link_command(text,jsonb)')) IS DISTINCT FROM '9fa161ef13936823e830f50a1c71f0e4'
  THEN RAISE EXCEPTION 'Payment rules differ from the reviewed versions'; END IF;
  IF EXISTS (SELECT FROM private.payment_requests
    WHERE merchant_route='CA_NMI' AND product='program_plan'
      AND recurring_state IS DISTINCT FROM 'cancelled')
  THEN RAISE EXCEPTION 'Review outstanding enrollment requests before release'; END IF;
  IF NOT private.production_client_agreement_publication_released()
    THEN RAISE EXCEPTION 'Agreement publication is on hold'; END IF;

  CREATE OR REPLACE FUNCTION private.nmi_tier_price_allowed(
      p public.program_product_plans, pp public.program_plan_prices)
    RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $tier$
    SELECT coalesce(
      CASE WHEN pp.currency='CAD' THEN
        p.program_code='holistic-foundations' AND pp.market_code='CA' AND pp.country_code='CA'
        AND pp.plan_code=p.plan_code AND p.billing_cadence='monthly'
        AND pp.metadata->'nmi_billing_interval_months'=p.metadata->'enrollment_offer'->'billing_interval_months'
        AND to_jsonb(pp.amount_cents)=p.metadata->'enrollment_offer'->'billing_amount_cents'
        AND (p.plan_code,pp.amount_cents,pp.metadata->'nmi_billing_interval_months',
             p.minimum_commitment_months,p.minimum_contract_amount_cents) IN (
          ('holistic_foundations_monthly_99',9900,'1'::jsonb,3,29700),
          ('holistic_foundations_3_month',26700,'3'::jsonb,3,26700),
          ('holistic_foundations_6_month',47400,'6'::jsonb,6,47400),
          ('holistic_foundations_annual',82800,'12'::jsonb,12,82800))
      WHEN pp.metadata ? 'nmi_billing_interval_months' THEN
        pp.metadata->'nmi_billing_interval_months'=p.metadata->'enrollment_offer'->'billing_interval_months'
        AND to_jsonb(pp.amount_cents)=p.metadata->'enrollment_offer'->'billing_amount_cents'
        AND p.minimum_commitment_months=(pp.metadata->>'nmi_billing_interval_months')::integer
      ELSE false END,false)
  $tier$;

  SELECT count(DISTINCT p.plan_code) INTO n
    FROM public.program_product_plans p JOIN public.program_plan_prices pp USING(plan_code)
    JOIN public.program_agreement_requirements ar ON ar.program_code=p.program_code AND ar.plan_code=p.plan_code
      AND ar.active AND ar.required AND ar.billing_choice='monthly' AND (ar.currency IS NULL OR ar.currency='CAD')
      AND private.agreement_requirement_matches_price(ar,pp.id)
    JOIN public.agreement_templates t ON t.id=ar.agreement_template_id AND t.status='published'
      AND t.requires_signature AND t.document_type='client_contract' AND t.audience='client'
    WHERE p.active AND pp.active AND pp.checkout_state='live_ready' AND pp.currency='CAD'
      AND p.effective_from<=now() AND (p.effective_until IS NULL OR p.effective_until>now())
      AND pp.effective_from<=now() AND (pp.effective_until IS NULL OR pp.effective_until>now())
      AND private.nmi_tier_price_allowed(p,pp);
  IF n <> 4 THEN RAISE EXCEPTION 'Four approved Canadian terms and matching contracts required'; END IF;

  -- The replacement validates every old row before the old check is removed.
  -- Use the exact catalog expression checked above to retain historical routes.
  EXECUTE format($rule$
    ALTER TABLE private.payment_requests ADD CONSTRAINT payment_requests_market_route_v2
      CHECK ((%s) OR (country='CA' AND currency='CAD' AND merchant_route='CA_NMI'
        AND provider_mode='live' AND product='program_plan' AND plan='monthly'
        AND activation_id IS NOT NULL AND plan_price_id IS NOT NULL
        AND plan_code IS NOT DISTINCT FROM 'holistic_foundations_monthly_99'
        AND total_cents=9900 AND billing_interval_months=1 AND initial_billing_months=1
        AND minimum_commitment_months IS NOT DISTINCT FROM 3
        AND minimum_contract_amount_cents IS NOT DISTINCT FROM 29700
        AND post_commitment_behavior IS NOT DISTINCT FROM 'continues_month_to_month') IS TRUE)
  $rule$,old_rule);
  ALTER TABLE private.payment_requests DROP CONSTRAINT payment_requests_market_route;
  ALTER TABLE private.payment_requests RENAME CONSTRAINT payment_requests_market_route_v2 TO payment_requests_market_route;

  -- Preserve the original private checkout contract and transaction lock. Require
  -- the real claimed member and their signed current agreement before either step.
  CREATE OR REPLACE FUNCTION private.nmi_checkout_link_command(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  request private.payment_requests;
  installment private.payment_installments;
  attempt private.nmi_payment_attempts;
  actor_id uuid := (p_data->>'actor_id')::uuid;
  checkout jsonb;
begin
  if p_action not in ('context', 'claim') then raise exception 'invalid_request'; end if;

  select * into request from private.payment_requests
    where token_hash = p_data->>'token_hash' for update;
  if request.id is null or request.expires_at <= now()
    or request.merchant_route not in ('CA_NMI', 'US_NMI')
    or request.provider_mode is distinct from p_data->>'provider_mode'
    or (actor_id is not null and lower(coalesce(p_data->>'actor_email', '')) <> lower(request.payer_email)
      and not exists (select 1 from public.profiles where user_id = actor_id and contact_id = request.contact_id)) then
    raise exception 'link_unavailable';
  end if;
  IF request.provider_mode='live' AND request.product='program_plan' AND request.currency='CAD' THEN
    IF NOT coalesce(private.nmi_enrollment_payer(request, actor_id),false)
      THEN RAISE EXCEPTION 'verified_sign_in_required'; END IF;
    IF NOT EXISTS (
      SELECT FROM public.journey_enrollment_activations a
      JOIN public.program_plan_prices pp ON pp.id=a.plan_price_id AND pp.id=request.plan_price_id
      JOIN public.program_product_plans p ON p.plan_code=pp.plan_code AND p.plan_code=a.plan_code
      JOIN public.program_agreement_requirements ar ON ar.program_code=p.program_code AND ar.plan_code=p.plan_code
        AND ar.active AND ar.required AND ar.billing_choice='monthly'
        AND (ar.currency IS NULL OR ar.currency=request.currency)
        AND private.agreement_requirement_matches_price(ar,pp.id)
      JOIN public.client_agreements ca ON ca.agreement_template_id=ar.agreement_template_id
        AND ca.activation_id=a.id AND ca.contact_id=request.contact_id AND ca.status='signed'
        AND ca.signed_at IS NOT NULL AND private.agreement_signatures_satisfied(ca)
      JOIN public.agreement_acceptances sig ON sig.client_agreement_id=ca.id
        AND sig.contact_id=request.contact_id AND sig.signer_role='primary_client'
        AND sig.signed_by_user_id=actor_id AND sig.accepted_terms AND sig.signed_at IS NOT NULL
        AND sig.content_hash=ca.rendered_content_hash
      WHERE a.id=request.activation_id AND a.contact_id=request.contact_id
        AND a.agreement_signed_at IS NOT NULL AND a.amount_cents=request.total_cents
        AND p.plan_code=request.plan_code AND pp.amount_cents=request.total_cents
        AND pp.metadata->'nmi_billing_interval_months'=to_jsonb(request.billing_interval_months)
        AND p.minimum_commitment_months=request.minimum_commitment_months
        AND p.minimum_contract_amount_cents=request.minimum_contract_amount_cents
        AND private.nmi_tier_price_allowed(p,pp)
    ) THEN RAISE EXCEPTION 'plan_not_available'; END IF;
  END IF;
  if request.status = 'review' then raise exception 'payment_processing'; end if;

  select * into installment from private.payment_installments where request_id = request.id
    and status not in ('paid', 'settled', 'refunded', 'voided') order by number limit 1 for update;
  if installment.id is null or installment.due_at > now() then raise exception 'nothing_due'; end if;
  if installment.status not in ('pending', 'failed', 'past_due') then raise exception 'payment_processing'; end if;

  checkout := jsonb_build_object('currency', request.currency, 'payer_email', request.payer_email,
    'description', request.description, 'amount_cents', installment.amount_cents);
  if p_action = 'context' then return checkout; end if;
  if p_data->>'consent_version' is distinct from 'payments-v1' then raise exception 'consent_required'; end if;

  select * into attempt from private.nmi_claim_attempt(request.contact_id, request.id, installment.id,
    null, 'sale', request.provider_mode, request.currency, installment.amount_cents);
  update private.payment_requests set consent_at = now(), consent_version = 'payments-v1', status = 'pending'
    where id = request.id;
  update private.payment_installments set status = 'processing' where id = installment.id;
  return checkout || jsonb_build_object('attempt', to_jsonb(attempt));
end;
$function$;
END
$release$;
