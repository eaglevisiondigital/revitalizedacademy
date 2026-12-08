-- PR 301 backoffice preview only. The regular migration set keeps enrollment invoices as drafts.
BEGIN;

ALTER TABLE private.payment_invoices
  DROP CONSTRAINT enrollment_invoice_drafts_only,
  ADD COLUMN mail_message_id uuid,
  ADD COLUMN mail_provider text,
  ADD CONSTRAINT enrollment_invoice_terms_required CHECK ((activation_id IS NULL) = (plan_price_id IS NULL)),
  ADD CONSTRAINT enrollment_invoice_mail_receipt CHECK (
    (mail_message_id IS NULL) = (mail_provider IS NULL)
    AND (mail_provider IS NULL OR mail_provider = 'resend')
    AND (activation_id IS NULL OR (sent_at IS NULL) = (mail_message_id IS NULL))
  );

-- Project PAID from the invoice's first installment. Later recurring installments
-- change the request's status, so that status alone cannot identify the paid invoice.
CREATE OR REPLACE FUNCTION private.enrollment_invoice_snapshot(invoice private.payment_invoices)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT private.payment_invoice_snapshot(invoice) || jsonb_build_object(
    'activation_id', a.id, 'plan_price_id', invoice.plan_price_id, 'provider_mode', 'sandbox',
    'agreement_ready', private.backoffice_enrollment_agreement_ready(a),
    'payment_request_id', request.id, 'mail_provider', invoice.mail_provider, 'mail_message_id', invoice.mail_message_id,
    'payment_satisfied', private.enrollment_payment_satisfied(a), 'access_open', a.access_status = 'active',
    'paid_at', CASE WHEN payment.complete THEN installment.paid_at END,
    'attempt_id', CASE WHEN payment.complete THEN balance.attempt_id END,
    'transaction_id', CASE WHEN payment.complete THEN sale.provider_transaction_id END,
    'status', CASE
      WHEN invoice.sent_at IS NULL THEN
        CASE WHEN invoice.send_claim_id IS NULL THEN 'draft' ELSE 'sending' END
      WHEN payment.complete THEN 'paid'
      WHEN installment.status IN ('refunded', 'voided') AND balance.net_cents = 0 THEN installment.status
      WHEN balance.net_cents <> 0 OR installment.status = 'review' THEN 'payment_review'
      WHEN installment.status = 'failed' THEN 'payment_failed'
      ELSE 'sent'
    END
  )
  FROM public.journey_enrollment_activations a
  LEFT JOIN private.payment_requests request ON request.id = invoice.payment_request_id
  LEFT JOIN private.payment_installments installment ON installment.request_id = request.id AND installment.number = 1
  CROSS JOIN LATERAL private.payment_invoice_ledger(request) balance
  LEFT JOIN private.nmi_payment_ledger sale ON sale.attempt_id = balance.attempt_id
  CROSS JOIN LATERAL (SELECT
    invoice.sent_at IS NOT NULL AND balance.net_cents = invoice.total_cents
    AND sale.provider_transaction_id IS NOT NULL AND installment.status IN ('paid', 'settled') AS complete
  ) payment
  WHERE a.id = invoice.activation_id;
$$;

CREATE FUNCTION private.backoffice_enrollment_invoice_delivery(p_action text, p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  actor_id uuid := (p_data->>'actor_id')::uuid;
  invoice_id uuid := (p_data->>'invoice_id')::uuid;
  preview_origin constant text := 'https://deploy-preview-301--revitalizedacademy.netlify.app';
  invoice private.payment_invoices;
  activation public.journey_enrollment_activations;
  contact public.contacts;
  request private.payment_requests;
  recipient text;
  message_id text := p_data->>'mail_message_id';
BEGIN
  IF p_data->>'preview_origin' IS DISTINCT FROM preview_origin OR NOT EXISTS (
    SELECT 1 FROM private.payment_configuration WHERE singleton AND enabled AND provider_mode = 'sandbox'
  ) THEN RAISE EXCEPTION 'invoice_not_available' USING ERRCODE = '42501'; END IF;

  SELECT * INTO invoice FROM private.payment_invoices WHERE id = invoice_id AND activation_id IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'invoice_not_available' USING ERRCODE = '42501'; END IF;
  PERFORM private.require_production_delivery_actor(actor_id, invoice.contact_id);

  -- Use the same lock order as draft creation and legacy staff delivery.
  SELECT * INTO contact FROM public.contacts WHERE id = invoice.contact_id AND record_kind = 'crm' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invoice_not_available' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM public.journey_enrollment_activations WHERE id = invoice.activation_id FOR UPDATE;
  SELECT * INTO STRICT invoice FROM private.payment_invoices WHERE id = invoice_id FOR UPDATE;
  SELECT * INTO request FROM private.payment_requests WHERE id = invoice.payment_request_id;

  IF invoice.sent_at IS NOT NULL THEN
    IF p_action IN ('delivery_context', 'claim_send') THEN
      RETURN jsonb_build_object('invoice', private.enrollment_invoice_snapshot(invoice));
    END IF;
    RETURN private.enrollment_invoice_snapshot(invoice);
  END IF;

  IF p_action IN ('delivery_context', 'claim_send') THEN
    activation := private.backoffice_enrollment_delivery_terms(contact.id, invoice.activation_id, actor_id);
    recipient := lower(contact.email);
    IF recipient IS NULL OR length(recipient) > 254 OR recipient !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
      RAISE EXCEPTION 'enrollment_recipient_unavailable';
    END IF;
    IF p_action = 'delivery_context' THEN
      RETURN jsonb_build_object('payer_email', recipient, 'currency', invoice.currency, 'gateway', 'nmi');
    END IF;

    IF invoice.send_claimed_at > now() - interval '30 seconds' THEN RAISE EXCEPTION 'invoice_delivery_in_progress'; END IF;
    IF invoice.send_started_at < now() - interval '23 hours' THEN RAISE EXCEPTION 'invoice_delivery_review'; END IF;
    IF p_data->>'provider_mode' IS DISTINCT FROM 'sandbox' OR p_data->>'gateway' IS DISTINCT FROM 'nmi'
      OR p_data->>'payer_email' IS DISTINCT FROM recipient
      OR NOT coalesce(p_data->>'token_hash' ~ '^[a-f0-9]{64}$', false)
    THEN RAISE EXCEPTION 'invoice_not_available'; END IF;

    IF request.id IS NULL THEN
      invoice.payment_request_id := private.insert_payment_request_for_gateway(contact.id, jsonb_build_object(
        'product', 'program_plan', 'activation_id', activation.id, 'plan_code', activation.plan_code,
        'currency', activation.currency, 'plan', activation.billing_choice, 'expires_at', now() + interval '7 days',
        'schedule', jsonb_build_array(jsonb_build_object('amount_cents', activation.amount_cents, 'due_at', now()))
      ), p_data->>'token_hash', gen_random_uuid(), actor_id, 'nmi', 'sandbox');
    ELSIF (request.token_hash, request.payer_email, request.provider_mode, request.merchant_route)
        IS DISTINCT FROM (p_data->>'token_hash', recipient, 'sandbox', invoice.country || '_NMI')
    THEN RAISE EXCEPTION 'invoice_delivery_review'; END IF;

    UPDATE private.payment_invoices SET payment_request_id = invoice.payment_request_id,
      send_started_at = coalesce(send_started_at, now()), send_claim_id = gen_random_uuid(), send_claimed_at = now()
    WHERE id = invoice.id RETURNING * INTO invoice;
    RETURN jsonb_build_object('claim_id', invoice.send_claim_id, 'description', invoice.description,
      'payer_email', recipient, 'total_cents', invoice.total_cents, 'currency', invoice.currency);
  END IF;

  IF invoice.send_claim_id IS NULL OR invoice.send_claim_id IS DISTINCT FROM (p_data->>'claim_id')::uuid THEN
    RAISE EXCEPTION 'invoice_delivery_in_progress';
  END IF;
  IF p_action = 'release_send' THEN
    UPDATE private.payment_invoices SET send_claim_id = NULL, send_claimed_at = NULL
    WHERE id = invoice.id RETURNING * INTO invoice;
    RETURN private.enrollment_invoice_snapshot(invoice);
  END IF;

  IF p_data->>'mail_provider' IS DISTINCT FROM 'resend' OR NOT coalesce(
    message_id ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$', false
  ) THEN RAISE EXCEPTION 'invoice_email_unavailable'; END IF;

  UPDATE private.payment_invoices SET send_claim_id = NULL, send_claimed_at = NULL,
    sent_at = now(), mail_message_id = message_id::uuid, mail_provider = 'resend'
  WHERE id = invoice.id RETURNING * INTO invoice;
  INSERT INTO private.enrollment_payment_deliveries(payment_request_id, activation_id, preview_origin, sent_at)
  VALUES (request.id, invoice.activation_id, preview_origin, invoice.sent_at);
  INSERT INTO public.contact_activity(contact_id, activity_type, title, actor_user_id, metadata)
  VALUES (contact.id, 'enrollment_payment_delivered', 'Enrollment invoice emailed to client', actor_id,
    jsonb_build_object('activation_id', invoice.activation_id, 'invoice_id', invoice.id,
      'payment_request_id', request.id, 'mail_provider', invoice.mail_provider, 'mail_message_id', invoice.mail_message_id));
  RETURN private.enrollment_invoice_snapshot(invoice);
END;
$$;

CREATE OR REPLACE FUNCTION public.payment_invoice_command(p_action text, p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  invoices jsonb;
BEGIN
  IF p_action = 'create_enrollment_draft' THEN
    RETURN private.create_enrollment_invoice(p_data);
  END IF;
  IF p_action = 'list' THEN
    invoices := private.generic_payment_invoice_command(p_action, p_data);
    RETURN coalesce((
      SELECT jsonb_agg(CASE WHEN enrollment.id IS NULL THEN item.snapshot
        ELSE private.enrollment_invoice_snapshot(enrollment) END ORDER BY item.position)
      FROM jsonb_array_elements(invoices) WITH ORDINALITY AS item(snapshot, position)
      LEFT JOIN private.payment_invoices enrollment ON enrollment.id = (item.snapshot->>'id')::uuid
        AND enrollment.activation_id IS NOT NULL
    ), '[]'::jsonb);
  END IF;
  IF p_action IN ('delivery_context', 'claim_send', 'sent', 'release_send') AND p_data ? 'preview_origin' THEN
    RETURN private.backoffice_enrollment_invoice_delivery(p_action, p_data);
  END IF;
  IF p_action <> 'create' AND EXISTS (
    SELECT 1 FROM private.payment_invoices WHERE id = (p_data->>'invoice_id')::uuid AND activation_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'invoice_not_available' USING ERRCODE = '42501';
  END IF;
  RETURN private.generic_payment_invoice_command(p_action, p_data);
END;
$$;

-- Keep pending invoice URLs closed until the mail service acknowledges the send.
-- The legacy guard then applies the same signed-in payer, origin and agreement rules.
CREATE OR REPLACE FUNCTION private.guard_backoffice_enrollment_checkout(p_data jsonb)
RETURNS void LANGUAGE plpgsql STABLE SET search_path = '' AS $$
DECLARE
  request private.payment_requests;
  delivery_origin text;
BEGIN
  IF EXISTS (
    SELECT 1 FROM private.payment_invoices invoice
    JOIN private.payment_requests pending ON pending.id = invoice.payment_request_id
    WHERE pending.token_hash = p_data->>'token_hash' AND invoice.activation_id IS NOT NULL AND invoice.sent_at IS NULL
  ) THEN RAISE EXCEPTION 'link_unavailable'; END IF;
  SELECT r.* INTO request FROM private.payment_requests r
  JOIN private.enrollment_payment_deliveries d ON d.payment_request_id = r.id
  WHERE r.token_hash = p_data->>'token_hash';
  IF request.id IS NULL THEN RETURN; END IF;
  SELECT preview_origin INTO delivery_origin FROM private.enrollment_payment_deliveries WHERE payment_request_id = request.id;
  IF delivery_origin IS DISTINCT FROM p_data->>'preview_origin'
    OR NOT private.nmi_enrollment_payer(request, (p_data->>'actor_id')::uuid)
    OR NOT EXISTS (
      SELECT 1 FROM public.contacts c
      JOIN public.journey_enrollment_activations a ON a.id = request.activation_id AND a.contact_id = c.id
      JOIN public.client_memberships m ON m.activation_id = a.id AND m.primary_contact_id = c.id
      JOIN public.client_access ca ON ca.membership_id = m.id AND ca.contact_id = c.id
      WHERE c.id = request.contact_id AND c.record_kind = 'crm' AND lower(c.email) = request.payer_email
        AND m.status NOT IN ('cancelled', 'completed') AND ca.status NOT IN ('inactive', 'suspended')
        AND private.backoffice_enrollment_agreement_ready(a)
    ) THEN RAISE EXCEPTION 'link_unavailable'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.member_enrollment_payment_deliveries(p_actor uuid, p_origin text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('activation_id', d.activation_id, 'nonce', r.nonce, 'token_hash', r.token_hash)
    || CASE WHEN invoice.id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('invoice_id', invoice.id) END
    ORDER BY d.sent_at DESC), '[]'::jsonb)
  FROM private.enrollment_payment_deliveries d
  JOIN private.payment_requests r ON r.id = d.payment_request_id
  LEFT JOIN private.payment_invoices invoice ON invoice.payment_request_id = r.id
  JOIN public.contacts c ON c.id = r.contact_id AND c.record_kind = 'crm' AND lower(c.email) = r.payer_email
  JOIN public.journey_enrollment_activations a ON a.id = d.activation_id AND a.contact_id = c.id
  JOIN public.client_memberships m ON m.activation_id = a.id AND m.primary_contact_id = c.id
  JOIN public.client_access ca ON ca.membership_id = m.id AND ca.contact_id = c.id AND ca.user_id = p_actor
  JOIN private.payment_configuration cfg ON cfg.singleton AND cfg.enabled AND cfg.provider_mode = 'sandbox'
  WHERE d.preview_origin = p_origin AND r.provider_mode = 'sandbox' AND r.expires_at > now()
    AND r.status NOT IN ('refunded', 'voided', 'paid', 'settled')
    AND m.status NOT IN ('cancelled', 'completed') AND ca.status NOT IN ('inactive', 'suspended')
    AND private.nmi_enrollment_payer(r, p_actor) AND private.backoffice_enrollment_agreement_ready(a)
    AND NOT private.enrollment_payment_satisfied(a);
$$;

REVOKE ALL ON FUNCTION private.backoffice_enrollment_invoice_delivery(text, jsonb),
  private.guard_backoffice_enrollment_checkout(jsonb) FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
