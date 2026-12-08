BEGIN;

ALTER TABLE private.payment_invoices
  ADD COLUMN activation_id uuid UNIQUE REFERENCES public.journey_enrollment_activations(id),
  ADD COLUMN plan_price_id uuid REFERENCES public.program_plan_prices(id),
  ADD CONSTRAINT enrollment_invoice_drafts_only CHECK (
    (activation_id IS NULL AND plan_price_id IS NULL)
    OR (activation_id IS NOT NULL AND plan_price_id IS NOT NULL AND payment_request_id IS NULL)
  );

-- Record the lock on the same row that plan selection updates. The invoice and lock
-- commit together, so concurrent writers cannot change the terms being invoiced.
ALTER TABLE public.journey_enrollment_activations
  ADD COLUMN invoice_terms_locked boolean NOT NULL DEFAULT false;

CREATE FUNCTION private.lock_enrollment_invoice_terms() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.invoice_terms_locked AND (
    NOT NEW.invoice_terms_locked OR
    (NEW.contact_id, NEW.program_code, NEW.program_name, NEW.plan_code, NEW.plan_price_id,
     NEW.amount_cents, NEW.currency, NEW.market_code, NEW.merchant_route, NEW.billing_choice,
     NEW.billing_cadence, NEW.commitment_months, NEW.coverage_months,
     NEW.minimum_contract_amount_cents, NEW.post_commitment_behavior)
    IS DISTINCT FROM
    (OLD.contact_id, OLD.program_code, OLD.program_name, OLD.plan_code, OLD.plan_price_id,
     OLD.amount_cents, OLD.currency, OLD.market_code, OLD.merchant_route, OLD.billing_choice,
     OLD.billing_cadence, OLD.commitment_months, OLD.coverage_months,
     OLD.minimum_contract_amount_cents, OLD.post_commitment_behavior)
  ) THEN
    RAISE EXCEPTION 'Invoiced enrollment terms are locked' USING ERRCODE = '22023';
  END IF;
  IF NOT OLD.invoice_terms_locked AND NOT EXISTS (
    SELECT 1 FROM private.payment_invoices WHERE activation_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'An enrollment invoice is required to lock its terms' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.lock_enrollment_invoice_terms() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER lock_enrollment_invoice_terms
  BEFORE UPDATE ON public.journey_enrollment_activations
  FOR EACH ROW WHEN (OLD.invoice_terms_locked OR NEW.invoice_terms_locked)
  EXECUTE FUNCTION private.lock_enrollment_invoice_terms();

CREATE FUNCTION private.enrollment_invoice_snapshot(invoice private.payment_invoices)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT private.payment_invoice_snapshot(invoice) || jsonb_build_object(
    'activation_id', invoice.activation_id, 'plan_price_id', invoice.plan_price_id, 'provider_mode', 'sandbox'
  );
$$;

CREATE FUNCTION private.create_enrollment_invoice(p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor_id uuid := (p_data->>'actor_id')::uuid;
  client_id uuid := (p_data->>'contact_id')::uuid;
  requested_activation uuid := (p_data->>'activation_id')::uuid;
  request_nonce uuid := (p_data->>'nonce')::uuid;
  activation public.journey_enrollment_activations;
  invoice private.payment_invoices;
  plan_title text;
BEGIN
  IF p_data->>'provider_mode' IS DISTINCT FROM 'sandbox' OR NOT EXISTS (
    SELECT 1 FROM private.payment_configuration WHERE singleton AND provider_mode = 'sandbox'
  ) THEN
    RAISE EXCEPTION 'invoice_not_available' USING ERRCODE = '42501';
  END IF;
  PERFORM private.require_production_delivery_actor(actor_id, client_id);

  PERFORM 1 FROM public.contacts WHERE id = client_id AND record_kind = 'crm' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invoice_not_available'; END IF;

  SELECT * INTO activation FROM public.journey_enrollment_activations
    WHERE contact_id = client_id ORDER BY created_at DESC, id DESC LIMIT 1 FOR UPDATE;
  IF activation.id IS NULL OR activation.id IS DISTINCT FROM requested_activation OR request_nonce IS NULL THEN
    RAISE EXCEPTION 'invoice_not_available';
  END IF;

  SELECT * INTO invoice FROM private.payment_invoices WHERE activation_id = activation.id;
  IF FOUND THEN RETURN private.enrollment_invoice_snapshot(invoice); END IF;

  IF activation.plan_code IS NULL OR activation.plan_price_id IS NULL OR coalesce(activation.amount_cents, 0) <= 0
    OR activation.access_status IN ('active', 'suspended') OR activation.payment_status = 'paid'
    OR EXISTS (SELECT 1 FROM public.client_access WHERE contact_id = client_id
      AND status IN ('active', 'inactive', 'suspended', 'payment_suspended')) THEN
    RAISE EXCEPTION 'invoice_not_available';
  END IF;
  IF NOT coalesce((activation.market_code, activation.currency) IN (('CA', 'CAD'), ('US', 'USD')), false) THEN
    RAISE EXCEPTION 'invoice_market_unavailable';
  END IF;

  SELECT display_name INTO plan_title FROM public.program_product_plans WHERE plan_code = activation.plan_code;
  INSERT INTO private.payment_invoices (contact_id, created_by, nonce, activation_id, plan_price_id,
    description, total_cents, country, currency)
  VALUES (client_id, actor_id, request_nonce, activation.id, activation.plan_price_id,
    left(coalesce(plan_title, activation.program_name) || ' enrollment', 500),
    activation.amount_cents, activation.market_code, activation.currency)
  ON CONFLICT (created_by, nonce) DO NOTHING
  RETURNING * INTO invoice;
  IF NOT FOUND THEN RAISE EXCEPTION 'invalid_invoice'; END IF;

  UPDATE public.journey_enrollment_activations SET invoice_terms_locked = true WHERE id = activation.id;
  RETURN private.enrollment_invoice_snapshot(invoice);
END;
$$;

-- Preserve the generic invoice implementation and keep it internal. Enrollment drafts
-- cannot produce a custom-payment link, which would omit the enrollment's payment terms.
ALTER FUNCTION public.payment_invoice_command(text, jsonb) RENAME TO generic_payment_invoice_command;
ALTER FUNCTION public.generic_payment_invoice_command(text, jsonb) SET SCHEMA private;

CREATE FUNCTION public.payment_invoice_command(p_action text, p_data jsonb)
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
      SELECT jsonb_agg(CASE WHEN draft.activation_id IS NULL THEN item.snapshot
        ELSE item.snapshot || jsonb_build_object('activation_id', draft.activation_id,
          'plan_price_id', draft.plan_price_id, 'provider_mode', 'sandbox') END ORDER BY item.position)
      FROM jsonb_array_elements(invoices) WITH ORDINALITY AS item(snapshot, position)
      LEFT JOIN private.payment_invoices draft ON draft.id = (item.snapshot->>'id')::uuid
        AND draft.activation_id IS NOT NULL
    ), '[]'::jsonb);
  END IF;
  IF p_action <> 'create' AND EXISTS (
    SELECT 1 FROM private.payment_invoices WHERE id = (p_data->>'invoice_id')::uuid AND activation_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'invoice_not_available' USING ERRCODE = '42501';
  END IF;
  RETURN private.generic_payment_invoice_command(p_action, p_data);
END;
$$;

REVOKE ALL ON FUNCTION private.enrollment_invoice_snapshot(private.payment_invoices),
  private.create_enrollment_invoice(jsonb), private.generic_payment_invoice_command(text, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.payment_invoice_command(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payment_invoice_command(text, jsonb) TO service_role;

COMMIT;
