BEGIN;

CREATE TABLE private.enrollment_payment_deliveries (
  payment_request_id uuid PRIMARY KEY REFERENCES private.payment_requests(id),
  activation_id uuid NOT NULL REFERENCES public.journey_enrollment_activations(id),
  preview_origin text NOT NULL CHECK (preview_origin ~ '^https://deploy-preview-[1-9][0-9]*--revitalizedacademy\.netlify\.app$'),
  sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX enrollment_payment_deliveries_activation ON private.enrollment_payment_deliveries(activation_id);
ALTER TABLE private.enrollment_payment_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.enrollment_payment_deliveries FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.backoffice_enrollment_agreement_ready(a public.journey_enrollment_activations)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  WITH required AS (
    SELECT r.agreement_template_id,t.status,t.audience,t.document_type
    FROM public.program_agreement_requirements r
    JOIN public.agreement_templates t ON t.id=r.agreement_template_id
    WHERE r.program_code=a.program_code AND r.plan_code=a.plan_code
      AND (r.billing_choice IS NULL OR r.billing_choice=a.billing_choice)
      AND (r.currency IS NULL OR r.currency=a.currency)
      AND r.active AND r.required
  )
  SELECT coalesce(a.agreement_status IN ('signed','waived'),false)
    AND private.production_client_agreement_publication_released()
    AND EXISTS (SELECT 1 FROM required)
    AND NOT EXISTS (
      SELECT 1 FROM required r WHERE r.status IS DISTINCT FROM 'published'
        OR r.audience IS DISTINCT FROM 'client' OR r.document_type IS DISTINCT FROM 'client_contract' OR NOT EXISTS (
        SELECT 1 FROM public.client_agreements ca
        WHERE ca.activation_id=a.id AND ca.contact_id=a.contact_id
          AND ca.agreement_template_id=r.agreement_template_id AND private.agreement_signatures_satisfied(ca)
      )
    );
$$;

CREATE FUNCTION private.backoffice_enrollment_delivery_terms(p_contact uuid,p_activation uuid,p_actor uuid)
RETURNS public.journey_enrollment_activations LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE a public.journey_enrollment_activations;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.staff_access s WHERE s.user_id=p_actor AND s.role IN ('owner','admin')
      AND s.status='active' AND s.onboarding_status='complete'
      AND private.staff_action_allowed(s.user_id,'finance.manage',p_contact)
  ) THEN RAISE EXCEPTION 'enrollment_delivery_not_available' USING ERRCODE='42501'; END IF;

  SELECT * INTO a FROM public.journey_enrollment_activations WHERE contact_id=p_contact
    ORDER BY created_at DESC,id DESC LIMIT 1;
  IF a.id IS DISTINCT FROM p_activation OR a.plan_price_id IS NULL OR a.amount_cents<=0
    OR a.access_status='suspended' OR private.enrollment_payment_satisfied(a)
  THEN RAISE EXCEPTION 'enrollment_delivery_not_available'; END IF;
  IF NOT private.backoffice_enrollment_agreement_ready(a) THEN RAISE EXCEPTION 'enrollment_agreement_required'; END IF;
  RETURN a;
END;
$$;

CREATE FUNCTION public.staff_enrollment_delivery_context(p_contact uuid,p_activation uuid,p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path='' AS $$
DECLARE a public.journey_enrollment_activations; recipient text;
BEGIN
  a:=private.backoffice_enrollment_delivery_terms(p_contact,p_activation,p_actor);
  SELECT lower(c.email) INTO recipient FROM public.contacts c WHERE c.id=p_contact AND c.record_kind='crm';
  IF recipient IS NULL OR recipient !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    THEN RAISE EXCEPTION 'enrollment_recipient_unavailable'; END IF;
  RETURN jsonb_build_object('currency',a.currency,'recipient',recipient);
END;
$$;

CREATE FUNCTION public.staff_send_enrollment_payment_delivery(
  p_contact uuid,p_activation uuid,p_actor uuid,p_origin text,p_recipient text,p_nonce uuid,p_token_hash text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.journey_enrollment_activations; c public.contacts; request_id uuid;
BEGIN
  IF p_origin IS NULL OR p_origin !~ '^https://deploy-preview-[1-9][0-9]*--revitalizedacademy\.netlify\.app$'
    OR NOT EXISTS (SELECT 1 FROM private.payment_configuration WHERE singleton AND enabled AND provider_mode='sandbox')
  THEN RAISE EXCEPTION 'payments_unavailable'; END IF;

  -- Match the enrollment draft's lock order. Serialize retries before the request exists.
  PERFORM private.backoffice_enrollment_delivery_terms(p_contact,p_activation,p_actor);
  SELECT * INTO c FROM public.contacts WHERE id=p_contact AND record_kind='crm' FOR UPDATE;
  PERFORM 1 FROM public.journey_enrollment_activations WHERE id=p_activation AND contact_id=p_contact FOR UPDATE;
  a:=private.backoffice_enrollment_delivery_terms(p_contact,p_activation,p_actor);
  IF p_recipient IS NULL OR lower(c.email) IS DISTINCT FROM p_recipient THEN RAISE EXCEPTION 'enrollment_recipient_unavailable'; END IF;

  IF EXISTS (
    SELECT 1 FROM private.enrollment_payment_deliveries d
    JOIN private.payment_requests r ON r.id=d.payment_request_id
    WHERE d.activation_id=a.id AND d.preview_origin=p_origin AND r.payer_email=p_recipient
      AND r.expires_at>now() AND r.status NOT IN ('refunded','voided')
  ) THEN RETURN jsonb_build_object('status','sent'); END IF;

  -- The existing checkout insertion revalidates the saved plan snapshot, market,
  -- gateway, access and any outstanding payment request before creating a link.
  request_id:=private.insert_payment_request_for_gateway(p_contact,jsonb_build_object(
    'product','program_plan','activation_id',a.id,'plan_code',a.plan_code,'currency',a.currency,
    'plan',a.billing_choice,'expires_at',now()+interval '7 days',
    'schedule',jsonb_build_array(jsonb_build_object('amount_cents',a.amount_cents,'due_at',now()))
  ),p_token_hash,p_nonce,p_actor,'nmi','sandbox');

  INSERT INTO private.enrollment_payment_deliveries(payment_request_id,activation_id,preview_origin)
  VALUES (request_id,a.id,p_origin);
  INSERT INTO public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
  VALUES (p_contact,'enrollment_payment_delivered','Enrollment delivered to the member account',p_actor,
    jsonb_build_object('activation_id',a.id,'payment_request_id',request_id));
  RETURN jsonb_build_object('status','sent');
END;
$$;

CREATE FUNCTION public.member_enrollment_payment_deliveries(p_actor uuid,p_origin text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('activation_id',d.activation_id,'nonce',r.nonce,'token_hash',r.token_hash)
    ORDER BY d.sent_at DESC),'[]'::jsonb)
  FROM private.enrollment_payment_deliveries d
  JOIN private.payment_requests r ON r.id=d.payment_request_id
  JOIN public.contacts c ON c.id=r.contact_id AND c.record_kind='crm' AND lower(c.email)=r.payer_email
  JOIN public.journey_enrollment_activations a ON a.id=d.activation_id AND a.contact_id=c.id
  JOIN public.client_memberships m ON m.activation_id=a.id AND m.primary_contact_id=c.id
  JOIN public.client_access ca ON ca.membership_id=m.id AND ca.contact_id=c.id AND ca.user_id=p_actor
  JOIN private.payment_configuration cfg ON cfg.singleton AND cfg.enabled AND cfg.provider_mode='sandbox'
  WHERE d.preview_origin=p_origin AND r.provider_mode='sandbox' AND r.expires_at>now()
    AND r.status NOT IN ('refunded','voided','paid','settled')
    AND m.status NOT IN ('cancelled','completed') AND ca.status NOT IN ('inactive','suspended')
    AND private.nmi_enrollment_payer(r,p_actor) AND private.backoffice_enrollment_agreement_ready(a)
    AND NOT private.enrollment_payment_satisfied(a);
$$;

-- Limit only staff-delivered links. Self-serve checkout keeps its existing terms
-- and alternative initial-payment choice.
CREATE OR REPLACE FUNCTION private.nmi_initial_prepayment_available(r private.payment_requests)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT coalesce(
    r.country='CA' AND r.currency='CAD' AND r.merchant_route='CA_NMI'
    AND r.provider_mode='sandbox' AND r.product='program_plan' AND r.plan='monthly'
    AND r.activation_id IS NOT NULL AND r.minimum_commitment_months BETWEEN 2 AND 120
    AND r.minimum_contract_amount_cents::bigint=r.total_cents::bigint*r.minimum_commitment_months
    AND NOT EXISTS (SELECT 1 FROM private.enrollment_payment_deliveries d WHERE d.payment_request_id=r.id)
    AND EXISTS (
      SELECT 1 FROM public.program_plan_prices price
      JOIN private.selfserve_plan_offers offer ON offer.id=price.selfserve_offer_id
      WHERE price.id=r.plan_price_id AND offer.allow_initial_prepayment
    ), false
  );
$$;

CREATE FUNCTION private.guard_backoffice_enrollment_checkout(p_data jsonb)
RETURNS void LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE request private.payment_requests; delivery_origin text;
BEGIN
  SELECT r.* INTO request FROM private.payment_requests r
  JOIN private.enrollment_payment_deliveries d ON d.payment_request_id=r.id
  WHERE r.token_hash=p_data->>'token_hash';
  IF request.id IS NULL THEN RETURN; END IF;
  SELECT preview_origin INTO delivery_origin FROM private.enrollment_payment_deliveries WHERE payment_request_id=request.id;
  IF delivery_origin IS DISTINCT FROM p_data->>'preview_origin'
    OR NOT private.nmi_enrollment_payer(request,(p_data->>'actor_id')::uuid)
    OR NOT EXISTS (
      SELECT 1 FROM public.contacts c
      JOIN public.journey_enrollment_activations a ON a.id=request.activation_id AND a.contact_id=c.id
      JOIN public.client_memberships m ON m.activation_id=a.id AND m.primary_contact_id=c.id
      JOIN public.client_access ca ON ca.membership_id=m.id AND ca.contact_id=c.id
      WHERE c.id=request.contact_id AND c.record_kind='crm' AND lower(c.email)=request.payer_email
        AND m.status NOT IN ('cancelled','completed') AND ca.status NOT IN ('inactive','suspended')
        AND private.backoffice_enrollment_agreement_ready(a)
    ) THEN RAISE EXCEPTION 'link_unavailable'; END IF;
END;
$$;

ALTER FUNCTION public.payment_service_command(text,jsonb) SET SCHEMA private;
ALTER FUNCTION public.nmi_checkout_command(text,jsonb) SET SCHEMA private;

CREATE FUNCTION public.payment_service_command(p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF p_action IN ('summary','begin','poll','card_context') THEN
    PERFORM private.guard_backoffice_enrollment_checkout(p_data);
  END IF;
  RETURN private.payment_service_command(p_action,p_data);
END;
$$;

CREATE FUNCTION public.nmi_checkout_command(p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM private.guard_backoffice_enrollment_checkout(p_data);
  RETURN private.nmi_checkout_command(p_action,p_data);
END;
$$;

REVOKE ALL ON FUNCTION private.backoffice_enrollment_agreement_ready(public.journey_enrollment_activations),
  private.backoffice_enrollment_delivery_terms(uuid,uuid,uuid),private.guard_backoffice_enrollment_checkout(jsonb),
  private.payment_service_command(text,jsonb),private.nmi_checkout_command(text,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.staff_enrollment_delivery_context(uuid,uuid,uuid),
  public.staff_send_enrollment_payment_delivery(uuid,uuid,uuid,text,text,uuid,text),
  public.member_enrollment_payment_deliveries(uuid,text),public.payment_service_command(text,jsonb),
  public.nmi_checkout_command(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.staff_enrollment_delivery_context(uuid,uuid,uuid),
  public.staff_send_enrollment_payment_delivery(uuid,uuid,uuid,text,text,uuid,text),
  public.member_enrollment_payment_deliveries(uuid,text),public.payment_service_command(text,jsonb),
  public.nmi_checkout_command(text,jsonb) TO service_role;

COMMIT;
