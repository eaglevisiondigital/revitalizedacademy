-- Draft only. Requires foundations-cad-agreement.sql, foundations-markets.sql and the established
-- enrollment checks. Only the server supplies the confirmed Auth user and
-- the digest of a new random checkout link. No user-supplied price or route.
BEGIN;

-- Retire only the earlier, service-only CAD signature if present. Calls
-- from the prior release continue with the CAD-only default until updated.
DROP FUNCTION IF EXISTS public.foundations_checkout(uuid,uuid,text,text);
CREATE OR REPLACE FUNCTION public.foundations_checkout(
  p_actor uuid, p_activation uuid, p_token_hash text, p_mode text,
  p_currencies text[] DEFAULT ARRAY['CAD']
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  a public.journey_enrollment_activations;
  r private.payment_requests;
  m_id uuid;
  current_template uuid;
  months smallint;
  cad_verified boolean;
  approved_early_access boolean:=false;
  created_request_id uuid;
  self_label constant text := 'foundations-self-service-v1';
BEGIN
  IF p_actor IS NULL OR p_activation IS NULL OR p_token_hash IS NULL
    OR p_token_hash !~ '^[0-9a-f]{64}$' OR p_mode IS NULL OR p_mode NOT IN ('live','sandbox')
    OR p_currencies IS NULL OR NOT p_currencies <@ ARRAY['CAD','USD']
    OR private.production_client_agreement_publication_released() IS NOT TRUE
  THEN RAISE EXCEPTION 'payments_unavailable'; END IF;

  SELECT cfg.canadian_currency_verified INTO cad_verified FROM private.payment_configuration cfg
    WHERE cfg.singleton AND cfg.enabled AND cfg.provider_mode=p_mode FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'payments_unavailable'; END IF;

  -- Serialize with the existing issuer, signature and external-deposit writers.
  SELECT * INTO a FROM public.journey_enrollment_activations
    WHERE id=p_activation AND program_code='holistic-foundations'
      AND currency=ANY(p_currencies)
      AND ((market_code='CA' AND currency='CAD' AND (p_mode='sandbox' OR cad_verified))
        OR (market_code='US' AND currency='USD'))
      AND billing_choice='monthly' AND billing_cadence='monthly'
      AND agreement_status='signed' AND agreement_signed_at IS NOT NULL
      AND payment_status='pending' AND paid_at IS NULL AND payment_waived_at IS NULL
      AND provider_payment_id IS NULL AND provider_subscription_id IS NULL
      AND access_status IN ('pending','active') AND payment_url IS NULL
      AND (metadata#>>'{enrollment_plan,catalog_only}') IS DISTINCT FROM 'true'
    FOR UPDATE;
  IF NOT FOUND OR EXISTS (SELECT FROM public.journey_enrollment_activations newer
      WHERE newer.contact_id=a.contact_id AND (newer.created_at,newer.id)>(a.created_at,a.id))
    OR EXISTS (SELECT FROM private.external_enrollment_deposits d WHERE d.activation_id=a.id)
    OR EXISTS (SELECT FROM public.payment_records pr WHERE pr.activation_id=a.id)
    OR private.enrollment_payment_satisfied(a) IS DISTINCT FROM false
    OR private.enrollment_initial_net_paid(a) IS DISTINCT FROM 0
  THEN RAISE EXCEPTION 'plan_not_available'; END IF;

  -- The staff-access release is independent of checkout. Never infer a
  -- grant from a status alone or reissue the original amount after a change.
  IF a.access_status='active' AND
      to_regprocedure('private.has_early_access(public.journey_enrollment_activations)') IS NOT NULL THEN
    approved_early_access:=private.has_early_access(a);
  END IF;
  IF to_regclass('private.enrollment_finance_actions') IS NOT NULL THEN
    IF EXISTS (SELECT FROM private.enrollment_finance_actions f WHERE f.activation_id=a.id
         AND f.action IN ('terms','plan','credit','receipt'))
    THEN RAISE EXCEPTION 'plan_not_available'; END IF;
  END IF;

  SELECT m.id INTO m_id FROM public.client_memberships m
    JOIN public.client_access ca ON ca.membership_id=m.id AND ca.contact_id=m.primary_contact_id
    JOIN public.contacts c ON c.id=ca.contact_id
    JOIN auth.users u ON u.id=ca.user_id AND lower(u.email)=lower(c.email)
    WHERE m.activation_id=a.id AND m.primary_contact_id=a.contact_id
      AND ((a.access_status='pending' AND m.status='pending')
        OR (approved_early_access AND m.status='active' AND ca.status='active'))
      AND m.program_code=a.program_code AND m.plan_code=a.plan_code AND m.plan_price_id=a.plan_price_id
      AND m.amount_cents=a.amount_cents AND m.currency=a.currency AND m.market_code=a.market_code
      AND m.billing_choice=a.billing_choice AND m.commitment_months=a.commitment_months
      AND m.minimum_contract_amount_cents=a.minimum_contract_amount_cents
      AND ca.status IN ('ready','invited','onboarding','active') AND NOT ca.needs_onboarding_claim
      AND u.id=p_actor AND u.email_confirmed_at IS NOT NULL AND u.is_anonymous IS FALSE
      AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until<=now())
      AND NOT EXISTS (SELECT FROM public.staff_access s WHERE s.user_id=u.id)
      AND private.normalized_contact_market(c.country)=a.market_code
      AND (a.market_code='US' OR private.coaching_province(c.state)<>'QC')
    FOR SHARE OF m,ca,c;
  IF NOT FOUND THEN RAISE EXCEPTION 'plan_not_available'; END IF;

  -- Match exactly one current requirement before inspecting the signed copy.
  BEGIN
    SELECT t.id, req.billing_interval_months INTO STRICT current_template,months
      FROM public.program_product_plans p
      JOIN public.program_plan_prices pp ON pp.plan_code=p.plan_code AND pp.id=a.plan_price_id
      JOIN public.program_agreement_requirements req ON req.program_code=p.program_code
        AND req.plan_code=p.plan_code AND req.currency=pp.currency AND req.billing_choice='monthly'
        AND req.active AND req.required AND private.agreement_requirement_matches_price(req,pp.id)
      JOIN public.agreement_templates t ON t.id=req.agreement_template_id
        AND t.status='published' AND t.audience='client' AND t.document_type='client_contract'
        AND t.requires_signature
      WHERE p.program_code=a.program_code AND p.plan_code=a.plan_code AND p.active AND pp.active
        AND p.effective_from<=now() AND (p.effective_until IS NULL OR p.effective_until>now())
        AND pp.effective_from<=now() AND (pp.effective_until IS NULL OR pp.effective_until>now())
        AND pp.checkout_state=CASE WHEN p_mode='live' THEN 'live_ready' ELSE 'sandbox_ready' END
        AND pp.market_code=a.market_code AND pp.currency=a.currency AND pp.amount_cents=a.amount_cents
        AND p.minimum_commitment_months=a.commitment_months
        AND p.minimum_contract_amount_cents=a.minimum_contract_amount_cents
        AND p.post_commitment_behavior=a.post_commitment_behavior
        AND private.nmi_tier_price_allowed(p,pp)
        AND (private.plan_eligibility(a.contact_id,p.plan_code)->>'eligible')::boolean
      FOR SHARE OF p,pp,req,t;
  EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'plan_not_available'; END;

  IF NOT EXISTS (
    SELECT FROM public.client_agreements g
    JOIN public.agreement_templates t ON t.id=g.agreement_template_id
      AND t.version=g.template_version AND t.content_hash=g.content_hash
    JOIN public.agreement_acceptances sig ON sig.client_agreement_id=g.id AND sig.contact_id=g.contact_id
    WHERE g.activation_id=a.id AND g.contact_id=a.contact_id AND g.membership_id=m_id
      AND g.agreement_template_id=current_template AND g.status='signed' AND g.signed_at IS NOT NULL
      AND nullif(btrim(g.rendered_content_text),'') IS NOT NULL
      AND g.rendered_content_hash=encode(sha256(convert_to(g.rendered_content_text,'UTF8')),'hex')
      AND private.agreement_signatures_satisfied(g)
      AND sig.signer_role='primary_client' AND sig.signed_by_user_id=p_actor AND sig.accepted_terms
      AND sig.signed_at IS NOT NULL AND sig.content_hash=g.rendered_content_hash
    FOR SHARE OF g,sig
  ) THEN RAISE EXCEPTION 'plan_not_available'; END IF;

  -- A lost response may rotate the digest of this same untouched request.
  -- Never replace a staff link or recreate a request with financial history.
  BEGIN
    SELECT * INTO STRICT r FROM private.payment_requests prior
      WHERE prior.activation_id=a.id OR (prior.activation_id IS NULL AND prior.contact_id=a.contact_id
        AND prior.plan_price_id=a.plan_price_id AND prior.product='program_plan')
      FOR UPDATE;
  EXCEPTION
    WHEN no_data_found THEN r.id:=NULL;
    WHEN too_many_rows THEN RAISE EXCEPTION 'enrollment_payment_request_exists';
  END;
  IF r.id IS NULL THEN
    created_request_id:=private.insert_payment_request_for_gateway(a.contact_id,jsonb_build_object(
      'product','program_plan','plan','monthly','activation_id',a.id,'plan_code',a.plan_code,
      'currency',a.currency,'internal_reference',self_label,'expires_at',now()+interval '30 minutes',
      'schedule',jsonb_build_array(jsonb_build_object('amount_cents',a.amount_cents,'due_at',now()))
    ),p_token_hash,gen_random_uuid(),p_actor,'nmi',p_mode);
    SELECT * INTO STRICT r FROM private.payment_requests WHERE id=created_request_id FOR UPDATE;
  END IF;
  IF (r.activation_id,r.contact_id,r.created_by,r.internal_reference,r.provider_mode,r.merchant_route,
      r.product,r.plan,r.country,r.currency,r.plan_code,r.plan_price_id,r.total_cents,r.billing_interval_months,
      r.minimum_commitment_months,r.minimum_contract_amount_cents,r.status,r.recurring_state)
    IS DISTINCT FROM
     (a.id,a.contact_id,p_actor,self_label,p_mode,a.market_code||'_NMI','program_plan'::text,'monthly'::text,
      a.market_code,a.currency,a.plan_code,a.plan_price_id,a.amount_cents,months,
      a.commitment_months,a.minimum_contract_amount_cents,'pending'::text,'not_started'::text)
    OR r.consent_at IS NOT NULL OR r.consent_version IS NOT NULL OR r.expires_at IS NULL
    OR private.nmi_enrollment_payer(r,p_actor) IS NOT TRUE
    OR EXISTS (SELECT FROM private.nmi_payment_attempts WHERE payment_request_id=r.id)
    OR EXISTS (SELECT FROM private.nmi_enrollment_billing WHERE payment_request_id=r.id)
    OR EXISTS (SELECT FROM private.nmi_payment_ledger WHERE payment_request_id=r.id)
    OR (SELECT count(*) FROM private.payment_installments WHERE request_id=r.id)<>1
    OR NOT EXISTS (SELECT FROM private.payment_installments WHERE request_id=r.id AND number=1
       AND status='pending' AND due_at<=now() AND amount_cents=a.amount_cents FOR UPDATE)
  THEN RAISE EXCEPTION 'enrollment_payment_request_exists'; END IF;
  IF created_request_id IS NULL THEN
    UPDATE private.payment_requests SET token_hash=p_token_hash, expires_at=now()+interval '30 minutes'
      WHERE id=r.id;
  END IF;
  RETURN jsonb_build_object('activation_id',a.id,'plan_code',r.plan_code,'amount_cents',r.total_cents,
    'merchant_route',r.merchant_route,'currency',r.currency,'provider_mode',r.provider_mode);
END;
$$;
REVOKE ALL ON FUNCTION public.foundations_checkout(uuid,uuid,text,text,text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.foundations_checkout(uuid,uuid,text,text,text[]) TO service_role;
COMMIT;
