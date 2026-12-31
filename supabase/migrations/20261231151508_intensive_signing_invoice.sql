-- A signing invoice is a CAD collection against an existing contractual obligation.
-- Keep payment_requests' one-currency rules intact. The link below is the sole
-- authoritative association of this one-time invoice to its signed activation.
BEGIN;
CREATE TABLE private.intensive_signing_invoices (
  invoice_id uuid PRIMARY KEY REFERENCES private.payment_invoices(id),
  request_id uuid NOT NULL UNIQUE REFERENCES private.payment_requests(id),
  activation_id uuid NOT NULL REFERENCES public.journey_enrollment_activations(id),
  agreement_id uuid NOT NULL REFERENCES public.client_agreements(id),
  agreement_hash text NOT NULL,
  obligation_currency text NOT NULL CHECK (obligation_currency IN ('USD','CAD')),
  obligation_cents integer NOT NULL DEFAULT 1000000 CHECK (obligation_cents=1000000),
  fx_date date NOT NULL,
  fx_rate numeric(10,6) NOT NULL CHECK (fx_rate>0 AND fx_rate<=2000 AND (obligation_currency='USD' OR fx_rate=1)),
  fx_source text NOT NULL CHECK (length(btrim(fx_source)) BETWEEN 1 AND 160),
  cad_cents integer NOT NULL CHECK (cad_cents=round(fx_rate*obligation_cents) AND cad_cents>0),
  issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  mail_message_id text UNIQUE,
  UNIQUE (invoice_id,activation_id)
);
CREATE INDEX intensive_signing_activation ON private.intensive_signing_invoices(activation_id);
CREATE INDEX intensive_signing_agreement ON private.intensive_signing_invoices(agreement_id);
CREATE TABLE private.intensive_terminal_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  activation_id uuid NOT NULL UNIQUE REFERENCES public.journey_enrollment_activations(id),
  agreement_id uuid NOT NULL REFERENCES public.client_agreements(id),
  agreement_hash text NOT NULL,
  provider text NOT NULL CHECK(length(provider) BETWEEN 1 AND 80),
  reference text NOT NULL CHECK(length(reference) BETWEEN 1 AND 120),
  collected_on date NOT NULL,
  recorded_by uuid NOT NULL REFERENCES auth.users(id),
  reconciled_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  obligation_currency text NOT NULL DEFAULT 'USD' CHECK(obligation_currency='USD'),
  obligation_cents integer NOT NULL DEFAULT 1000000 CHECK(obligation_cents=1000000),
  fx_rate numeric(10,6) NOT NULL CHECK(fx_rate>0 AND fx_rate<=2000),
  cad_cents integer NOT NULL CHECK(cad_cents=round(fx_rate*obligation_cents) AND cad_cents>0),
  UNIQUE(id,activation_id)
);
CREATE UNIQUE INDEX intensive_receipt_reference ON private.intensive_terminal_receipts(lower(provider),lower(reference));
ALTER TABLE private.intensive_terminal_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.intensive_terminal_receipts FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE private.intensive_signing_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid UNIQUE REFERENCES private.nmi_payment_attempts(id),
  invoice_id uuid,
  receipt_id uuid UNIQUE,
  activation_id uuid NOT NULL,
  delta_cents integer NOT NULL CHECK (delta_cents IN (-1000000,1000000)),
  cad_delta_cents integer NOT NULL,
  occurred_at timestamptz NOT NULL,
  FOREIGN KEY (invoice_id,activation_id) REFERENCES private.intensive_signing_invoices(invoice_id,activation_id),
  FOREIGN KEY (receipt_id,activation_id) REFERENCES private.intensive_terminal_receipts(id,activation_id),
  CHECK ((receipt_id IS NULL AND invoice_id IS NOT NULL AND attempt_id IS NOT NULL)
    OR (receipt_id IS NOT NULL AND invoice_id IS NULL AND attempt_id IS NULL AND delta_cents>0)),
  UNIQUE (invoice_id,delta_cents)
);
CREATE INDEX intensive_entries_activation ON private.intensive_signing_entries(activation_id);
ALTER TABLE private.intensive_signing_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.intensive_signing_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.intensive_signing_invoices,private.intensive_signing_entries FROM PUBLIC,anon,authenticated,service_role;

-- The verified signing installment satisfies access, while the remaining
-- balance stays due and the full contract is never marked paid.
ALTER TABLE public.journey_enrollment_activations
  DROP CONSTRAINT journey_enrollment_activations_payment_status_check,
  ADD CONSTRAINT journey_enrollment_activations_payment_status_check CHECK
    (payment_status IN ('pending','authorized','paid','waived','failed','refunded','cancelled','partially_paid')),
  ADD COLUMN signing_credit_cents integer NOT NULL DEFAULT 0 CHECK(signing_credit_cents IN (0,1000000)),
  ADD COLUMN signing_payment_state text GENERATED ALWAYS AS
    (CASE WHEN signing_credit_cents>0 THEN 'partially_paid'::text END) STORED;

CREATE FUNCTION private.guard_signing_credit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.signing_credit_cents<>coalesce((SELECT sum(e.delta_cents)
        FROM private.intensive_signing_entries e WHERE e.activation_id=NEW.id),0)
    OR (NEW.signing_credit_cents>0 AND (NEW.payment_status IS DISTINCT FROM 'partially_paid'
        OR NEW.payment_url IS NOT NULL OR NEW.paid_at IS NOT NULL OR NEW.payment_waived_at IS NOT NULL
        OR NEW.payment_completion_method IS NOT NULL OR private.enrollment_payment_satisfied(NEW) IS NOT TRUE
        OR NEW.amount_cents IS DISTINCT FROM 3000000 OR
        NEW.program_code IS DISTINCT FROM 'total-wellness-12' OR NOT EXISTS (
          SELECT FROM (
            SELECT agreement_id,obligation_currency FROM private.intensive_signing_invoices WHERE activation_id=NEW.id
            UNION ALL SELECT agreement_id,obligation_currency FROM private.intensive_terminal_receipts WHERE activation_id=NEW.id
          ) x JOIN public.client_agreements g ON g.id=x.agreement_id
          WHERE g.contact_id=NEW.contact_id AND x.obligation_currency=NEW.currency)))
    THEN RAISE EXCEPTION 'Signing credit requires a reconciled invoice' USING ERRCODE='42501'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_signing_credit BEFORE INSERT OR UPDATE
  ON public.journey_enrollment_activations FOR EACH ROW EXECUTE FUNCTION private.guard_signing_credit();

CREATE FUNCTION private.intensive_binding(a public.journey_enrollment_activations)
RETURNS public.client_agreements LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE g public.client_agreements; linked boolean;
BEGIN
  IF a.id IS NULL OR a.program_code IS DISTINCT FROM 'total-wellness-12' OR a.billing_choice IS DISTINCT FROM 'one_time'
    OR a.amount_cents IS DISTINCT FROM 3000000 OR a.commitment_months IS DISTINCT FROM 12
    OR ((a.currency='USD' AND a.market_code='US') OR (a.currency='CAD' AND a.market_code='CA')) IS NOT TRUE
    OR a.agreement_status IS DISTINCT FROM 'signed' OR a.agreement_signed_at IS NULL
    OR a.payment_status IS DISTINCT FROM 'pending' OR a.paid_at IS NOT NULL OR a.payment_waived_at IS NOT NULL
    OR a.payment_completion_method IS NOT NULL OR a.access_status IS DISTINCT FROM 'pending'
    OR a.signing_credit_cents<>0 OR a.provider_payment_id IS NOT NULL OR a.provider_subscription_id IS NOT NULL
    OR NOT EXISTS (SELECT FROM public.contacts c WHERE c.id=a.contact_id AND c.record_kind='crm'
                   AND private.normalized_contact_market(c.country)=a.market_code)
    OR a.id IS DISTINCT FROM (SELECT id FROM public.journey_enrollment_activations
        WHERE contact_id=a.contact_id ORDER BY created_at DESC,id DESC LIMIT 1)
    OR EXISTS (SELECT FROM public.payment_records WHERE activation_id=a.id AND status NOT IN ('failed','voided'))
    OR EXISTS (SELECT FROM private.payment_requests WHERE activation_id=a.id AND status NOT IN ('voided','refunded'))
    THEN RAISE EXCEPTION 'plan_not_available'; END IF;
  IF a.plan_code IS NULL THEN
    IF a.plan_price_id IS NOT NULL OR (a.metadata->'enrollment_plan' @> jsonb_build_object(
        'catalog_only',true,'catalog_cents',3000000,'currency',a.currency,'program_code',a.program_code,
        'billing_cadence','one_time')) IS NOT TRUE THEN RAISE EXCEPTION 'plan_not_available'; END IF;
  ELSIF NOT EXISTS (
    SELECT FROM public.program_product_plans p JOIN public.program_plan_prices r ON r.plan_code=p.plan_code
    WHERE p.program_code=a.program_code AND p.plan_code=a.plan_code AND p.plan_code='total_wellness_12_annual'
      AND p.billing_cadence='annual' AND a.billing_cadence='annual' AND r.id=a.plan_price_id
      AND r.market_code=a.market_code AND r.currency=a.currency AND r.amount_cents=a.amount_cents
      AND r.checkout_state=(SELECT CASE provider_mode WHEN 'live' THEN 'live_ready' ELSE 'sandbox_ready' END
        FROM private.payment_configuration WHERE singleton)
    ) THEN RAISE EXCEPTION 'plan_not_available'; END IF;
  IF to_regclass('private.external_enrollment_deposits') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS(SELECT FROM private.external_enrollment_deposits WHERE activation_id=$1)'
      INTO linked USING a.id;
    IF linked THEN RAISE EXCEPTION 'plan_not_available'; END IF;
  END IF;
  -- A withdrawn unsigned copy does not invalidate the one signed R2.
  IF (SELECT count(*) FROM public.client_agreements WHERE activation_id=a.id AND status='signed')<>1
    OR EXISTS (SELECT FROM public.client_agreements WHERE activation_id=a.id AND status NOT IN ('signed','not_sent','withdrawn'))
    THEN RAISE EXCEPTION 'plan_not_available'; END IF;
  SELECT ca.* INTO g FROM public.client_agreements ca
    JOIN public.agreement_templates t ON t.id=ca.agreement_template_id
    JOIN public.client_memberships m ON m.id=ca.membership_id AND m.activation_id=a.id
    JOIN public.client_access access ON access.membership_id=m.id AND access.contact_id=a.contact_id
    WHERE ca.activation_id=a.id AND ca.contact_id=a.contact_id AND m.primary_contact_id=a.contact_id
      AND ca.status='signed' AND ca.signed_at IS NOT NULL AND m.status='pending'
      AND access.status IN ('invited','onboarding') AND m.currency=a.currency AND m.program_code=a.program_code
      AND t.agreement_key='revitalized-academy-client-contract'
      AND ca.template_version=t.version AND ca.content_hash=t.content_hash
      AND t.version='MK7-12-MONTH-INTENSIVE-'||a.currency||'-R2'
      AND ca.rendered_content_hash=encode(sha256(convert_to(ca.rendered_content_text,'UTF8')),'hex')
      AND private.agreement_signatures_satisfied(ca)
      AND EXISTS (SELECT FROM public.agreement_acceptances s WHERE s.client_agreement_id=ca.id
         AND s.contact_id=a.contact_id AND s.accepted_terms AND s.content_hash=ca.rendered_content_hash
         AND s.signer_role='primary_client')
      AND EXISTS (SELECT FROM public.program_agreement_requirements ar WHERE ar.agreement_template_id=t.id
        AND ar.program_code=a.program_code AND ar.active AND ar.required AND ar.currency=a.currency
        AND ar.billing_choice='one_time' AND ar.plan_code IS NOT DISTINCT FROM a.plan_code);
  IF g.id IS NULL THEN RAISE EXCEPTION 'plan_not_available'; END IF;
  RETURN g;
END $$;

CREATE FUNCTION private.intensive_invoice_snapshot(x private.intensive_signing_invoices)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT private.payment_invoice_snapshot(i) || jsonb_build_object(
    'kind','intensive_signing','activation_id',x.activation_id,'agreement_id',x.agreement_id,
    'obligation_currency',x.obligation_currency,'obligation_cents',x.obligation_cents,
    'fx_rate',x.fx_rate,'fx_date',x.fx_date,'fx_source',x.fx_source,
    'credited_cents',coalesce((SELECT sum(delta_cents) FROM private.intensive_signing_entries WHERE invoice_id=i.id),0),
    'balance_cents',a.amount_cents-a.signing_credit_cents,
    'status',CASE WHEN i.sent_at IS NULL AND i.send_claimed_at IS NULL THEN 'draft'
             ELSE private.payment_invoice_snapshot(i)->>'status' END)
  FROM private.payment_invoices i JOIN public.journey_enrollment_activations a ON a.id=x.activation_id
  WHERE i.id=x.invoice_id
$$;

CREATE FUNCTION public.staff_create_intensive_invoice(p_contact uuid,p_activation uuid,p_actor uuid,p_nonce uuid,
  p_token_hash text,p_mode text,p_fx_rate numeric,p_fx_date date,p_fx_source text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  a public.journey_enrollment_activations; c public.contacts; g public.client_agreements;
  x private.intensive_signing_invoices; r private.payment_requests; amount integer; descr text; expires timestamptz;
BEGIN
  IF NOT EXISTS (SELECT FROM public.staff_access s WHERE s.user_id=p_actor AND s.status='active'
    AND s.onboarding_status='complete' AND s.role IN ('owner','admin')
    AND private.staff_action_allowed(p_actor,'finance.manage',p_contact)) THEN
    RAISE EXCEPTION 'invoice_not_available' USING ERRCODE='42501'; END IF;
  SELECT * INTO c FROM public.contacts WHERE id=p_contact FOR UPDATE;
  SELECT * INTO a FROM public.journey_enrollment_activations WHERE id=p_activation AND contact_id=p_contact FOR UPDATE;
  IF NOT FOUND OR p_nonce IS NULL OR p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$'
    OR coalesce(c.email,'') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    OR NOT EXISTS (SELECT FROM private.payment_configuration WHERE singleton AND enabled AND provider_mode=p_mode)
    THEN RAISE EXCEPTION 'invoice_not_available'; END IF;
  IF p_fx_date IS DISTINCT FROM (clock_timestamp() AT TIME ZONE 'America/Toronto')::date
    THEN RAISE EXCEPTION 'invoice_fx_expired'; END IF;
  IF p_fx_rate IS NULL OR p_fx_rate<=0 OR p_fx_rate>2000 OR round(p_fx_rate,6)<>p_fx_rate
    OR (a.currency='CAD' AND p_fx_rate<>1) OR p_fx_source IS NULL OR length(btrim(p_fx_source)) NOT BETWEEN 1 AND 160
    OR p_fx_source ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'invalid_invoice'; END IF;
  amount:=round(1000000*p_fx_rate);
  SELECT * INTO x FROM private.intensive_signing_invoices WHERE invoice_id=p_nonce;
  IF FOUND THEN
    IF x.activation_id<>a.id OR x.fx_date<>p_fx_date OR x.fx_rate<>p_fx_rate OR x.fx_source<>btrim(p_fx_source)
      OR NOT EXISTS(SELECT FROM private.payment_requests WHERE id=x.request_id AND created_by=p_actor
        AND provider_mode=p_mode AND token_hash=p_token_hash) THEN RAISE EXCEPTION 'invalid_invoice'; END IF;
    RETURN private.intensive_invoice_snapshot(x);
  END IF;
  g:=private.intensive_binding(a);
  -- An expired link can be replaced only when no capture or uncertain attempt exists.
  IF EXISTS (SELECT FROM private.intensive_signing_invoices b JOIN private.payment_requests q ON q.id=b.request_id
      WHERE b.activation_id=a.id AND (q.expires_at>clock_timestamp() OR q.status NOT IN ('failed','pending','past_due')
        OR EXISTS(SELECT FROM private.nmi_payment_attempts t WHERE t.payment_request_id=q.id AND t.status<>'failed')))
    THEN RAISE EXCEPTION 'enrollment_payment_request_exists'; END IF;
  expires:=((p_fx_date+1)::timestamp AT TIME ZONE 'America/Toronto');
  descr:=format('12-Month Intensive signing payment. %s 10,000.00 due. %s CAD per %s on %s. Pay by Toronto day end.',
    a.currency,p_fx_rate,a.currency,p_fx_date);
  INSERT INTO private.payment_requests(contact_id,token_hash,nonce,product,description,payer_name,payer_email,
      country,currency,merchant_route,provider_mode,plan,total_cents,created_by,expires_at)
    VALUES(c.id,p_token_hash,gen_random_uuid(),'custom',descr,concat_ws(' ',c.first_name,c.last_name),
      lower(trim(c.email)),'CA','CAD','CA_NMI',p_mode,'one_time',amount,p_actor,expires) RETURNING * INTO r;
  INSERT INTO private.payment_installments(request_id,number,amount_cents,due_at) VALUES(r.id,1,amount,now());
  INSERT INTO private.payment_invoices(id,contact_id,created_by,nonce,description,total_cents,country,currency,payment_request_id)
    VALUES(p_nonce,c.id,p_actor,p_nonce,descr,amount,'CA','CAD',r.id);
  INSERT INTO private.intensive_signing_invoices(invoice_id,request_id,activation_id,agreement_id,agreement_hash,
        obligation_currency,fx_date,fx_rate,fx_source,cad_cents)
    VALUES(p_nonce,r.id,a.id,g.id,g.rendered_content_hash,a.currency,p_fx_date,p_fx_rate,btrim(p_fx_source),amount)
    RETURNING * INTO x;
  RETURN private.intensive_invoice_snapshot(x);
END $$;

-- Keep existing RPCs intact behind server-only wrappers, including any site's
-- extra checks on ordinary invoices, guest checkout and member identity.
ALTER FUNCTION public.payment_invoice_command(text,jsonb) RENAME TO invoice_command_before_intensive;
ALTER FUNCTION public.invoice_command_before_intensive(text,jsonb) SET SCHEMA private;
ALTER FUNCTION public.nmi_checkout_command(text,jsonb) RENAME TO checkout_before_intensive;
ALTER FUNCTION public.checkout_before_intensive(text,jsonb) SET SCHEMA private;
REVOKE ALL ON FUNCTION private.invoice_command_before_intensive(text,jsonb),private.checkout_before_intensive(text,jsonb)
 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.check_intensive_request(x private.intensive_signing_invoices)
RETURNS private.payment_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.journey_enrollment_activations; r private.payment_requests; g public.client_agreements;
BEGIN
  SELECT * INTO a FROM public.journey_enrollment_activations WHERE id=x.activation_id FOR UPDATE;
  SELECT * INTO STRICT r FROM private.payment_requests WHERE id=x.request_id FOR UPDATE;
  IF x.fx_date IS DISTINCT FROM (clock_timestamp() AT TIME ZONE 'America/Toronto')::date
    OR r.expires_at IS NULL OR r.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'invoice_fx_expired'; END IF;
  g:=private.intensive_binding(a);
  IF g.id<>x.agreement_id OR g.rendered_content_hash<>x.agreement_hash OR x.obligation_currency<>a.currency
    OR r.contact_id<>a.contact_id OR r.currency<>'CAD' OR r.merchant_route<>'CA_NMI' OR r.country<>'CA'
    OR r.total_cents<>x.cad_cents OR r.product<>'custom' OR r.plan<>'one_time'
    OR NOT EXISTS(SELECT FROM private.payment_configuration WHERE singleton AND enabled AND provider_mode=r.provider_mode)
    OR NOT EXISTS(SELECT FROM public.contacts WHERE id=a.contact_id AND lower(trim(email))=r.payer_email)
    OR NOT EXISTS(SELECT FROM private.payment_invoices WHERE id=x.invoice_id AND payment_request_id=r.id
       AND contact_id=r.contact_id AND currency=r.currency AND total_cents=r.total_cents)
    OR NOT EXISTS(SELECT FROM private.payment_installments WHERE request_id=r.id AND number=1 AND amount_cents=x.cad_cents)
    THEN RAISE EXCEPTION 'invoice_review_required'; END IF;
  RETURN r;
END $$;

CREATE FUNCTION public.payment_invoice_command(p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE x private.intensive_signing_invoices; v private.payment_invoices; r private.payment_requests;
  actor uuid; response jsonb;
BEGIN
  IF p_action='list' THEN
    response:=private.invoice_command_before_intensive(p_action,p_data);
    SELECT coalesce(jsonb_agg(CASE WHEN b.invoice_id IS NULL THEN item ELSE private.intensive_invoice_snapshot(b) END
      ORDER BY pos),'[]'::jsonb) INTO response
    FROM jsonb_array_elements(response) WITH ORDINALITY AS el(item,pos)
    LEFT JOIN private.intensive_signing_invoices b ON b.invoice_id=(item->>'id')::uuid;
    RETURN response;
  END IF;
  SELECT * INTO x FROM private.intensive_signing_invoices WHERE invoice_id=(p_data->>'invoice_id')::uuid;
  IF NOT FOUND THEN RETURN private.invoice_command_before_intensive(p_action,p_data); END IF;
  IF p_action IN ('reconcile','mark_paid') THEN
    PERFORM private.invoice_command_before_intensive(p_action,p_data);
    RETURN private.intensive_invoice_snapshot(x);
  END IF;
  actor:=(p_data->>'actor_id')::uuid;
  SELECT * INTO STRICT v FROM private.payment_invoices WHERE id=x.invoice_id;
  IF NOT EXISTS(SELECT FROM public.staff_access s WHERE s.user_id=actor AND s.role IN ('admin','owner')
    AND s.status='active' AND s.onboarding_status='complete'
    AND private.staff_action_allowed(actor,'finance.manage',v.contact_id))
    THEN RAISE EXCEPTION 'invoice_not_available' USING ERRCODE='42501'; END IF;
  IF p_action IN ('delivery_context','claim_send') THEN
    IF v.sent_at IS NOT NULL THEN RETURN jsonb_build_object('invoice',private.intensive_invoice_snapshot(x)); END IF;
    r:=private.check_intensive_request(x);
    IF p_action='delivery_context' THEN RETURN jsonb_build_object('payer_email',r.payer_email,
      'currency','CAD','gateway','nmi','intensive_signing',true); END IF;
    SELECT * INTO STRICT v FROM private.payment_invoices WHERE id=x.invoice_id FOR UPDATE;
    IF v.sent_at IS NOT NULL THEN RETURN jsonb_build_object('invoice',private.intensive_invoice_snapshot(x)); END IF;
    IF v.send_claimed_at>clock_timestamp()-interval '30 seconds' THEN RAISE EXCEPTION 'invoice_delivery_in_progress'; END IF;
    IF p_data->>'payer_email' IS DISTINCT FROM r.payer_email OR p_data->>'gateway' IS DISTINCT FROM 'nmi'
      OR p_data->>'token_hash' IS DISTINCT FROM r.token_hash OR p_data->>'provider_mode' IS DISTINCT FROM r.provider_mode
      OR v.send_started_at<clock_timestamp()-interval '23 hours' THEN RAISE EXCEPTION 'invoice_delivery_review'; END IF;
    UPDATE private.payment_invoices SET send_started_at=coalesce(send_started_at,clock_timestamp()),
      send_claim_id=gen_random_uuid(),send_claimed_at=clock_timestamp() WHERE id=x.invoice_id RETURNING * INTO v;
    RETURN jsonb_build_object('claim_id',v.send_claim_id,'payer_email',r.payer_email,
      'signing_quote',jsonb_build_object('currency',x.obligation_currency,'rate',x.fx_rate,'day',x.fx_date),
      'currency','CAD','description',v.description,'total_cents',x.cad_cents);
  END IF;
  IF p_action IN ('sent','release_send') THEN
    SELECT * INTO STRICT v FROM private.payment_invoices WHERE id=x.invoice_id FOR UPDATE;
    IF v.sent_at IS NOT NULL THEN RETURN private.intensive_invoice_snapshot(x); END IF;
    IF v.send_claim_id IS NULL OR v.send_claim_id IS DISTINCT FROM (p_data->>'claim_id')::uuid
      THEN RAISE EXCEPTION 'invoice_delivery_in_progress'; END IF;
    IF p_action='sent' THEN
      IF coalesce(p_data->>'mail_message_id','') !~ '^[a-zA-Z0-9_-]{1,100}$' THEN
        RAISE EXCEPTION 'invoice_delivery_review'; END IF;
      UPDATE private.intensive_signing_invoices SET mail_message_id=p_data->>'mail_message_id'
        WHERE invoice_id=x.invoice_id;
    END IF;
    UPDATE private.payment_invoices SET send_claim_id=NULL,send_claimed_at=NULL,
      sent_at=CASE WHEN p_action='sent' THEN clock_timestamp() END WHERE id=x.invoice_id;
    RETURN private.intensive_invoice_snapshot(x);
  END IF;
  RAISE EXCEPTION 'invalid_invoice';
END $$;

CREATE FUNCTION public.nmi_checkout_command(p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE x private.intensive_signing_invoices; r private.payment_requests; response jsonb;
BEGIN
  SELECT b.* INTO x FROM private.intensive_signing_invoices b
    JOIN private.payment_requests q ON q.id=b.request_id WHERE q.token_hash=p_data->>'token_hash';
  IF NOT FOUND THEN RETURN private.checkout_before_intensive(p_action,p_data); END IF;
  IF p_action NOT IN ('context','claim') OR NOT EXISTS (
      SELECT FROM private.payment_invoices WHERE id=x.invoice_id AND sent_at IS NOT NULL)
    THEN RAISE EXCEPTION 'link_unavailable'; END IF;
  r:=private.check_intensive_request(x);
  IF p_data->>'provider_mode' IS DISTINCT FROM r.provider_mode THEN RAISE EXCEPTION 'link_unavailable'; END IF;
  response:=private.checkout_before_intensive(p_action,p_data||jsonb_build_object('invoice_amount_cents',x.cad_cents));
  IF response->>'currency' IS DISTINCT FROM 'CAD' OR (response->>'amount_cents')::int IS DISTINCT FROM x.cad_cents
    THEN RAISE EXCEPTION 'invoice_review_required'; END IF;
  RETURN response||jsonb_build_object('intensive_signing',true,'obligation_currency',x.obligation_currency,
    'payer_country',CASE x.obligation_currency WHEN 'USD' THEN 'US' ELSE 'CA' END,
    'obligation_cents',x.obligation_cents,'fx_date',x.fx_date,'fx_rate',x.fx_rate);
END $$;

-- Executed after nmi_project_payment_outcome, for verified sales and their
-- exact full reversals only. Retries have a single immutable attempt ID.
CREATE FUNCTION private.post_intensive_credit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE x private.intensive_signing_invoices; r private.payment_requests;
  a public.journey_enrollment_activations; direction integer;
BEGIN
  SELECT * INTO x FROM private.intensive_signing_invoices WHERE request_id=NEW.payment_request_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  SELECT * INTO STRICT r FROM private.payment_requests WHERE id=x.request_id;
  SELECT * INTO STRICT a FROM public.journey_enrollment_activations WHERE id=x.activation_id FOR UPDATE;
  direction:=CASE WHEN NEW.purpose='sale' AND NEW.original_attempt_id IS NULL THEN 1
    WHEN NEW.purpose IN ('void','refund') AND EXISTS(
      SELECT FROM private.intensive_signing_entries e WHERE e.invoice_id=x.invoice_id
        AND e.attempt_id=NEW.original_attempt_id AND e.delta_cents=x.obligation_cents) THEN -1 END;
  IF direction IS NULL OR NEW.provider_transaction_id IS NULL OR NEW.occurred_at IS NULL
    OR NEW.amount_cents<>x.cad_cents OR NEW.currency<>'CAD' OR NEW.provider_mode<>r.provider_mode
    OR r.merchant_route<>'CA_NMI' OR r.contact_id<>a.contact_id OR NEW.contact_id<>a.contact_id
    OR NEW.currency<>r.currency OR r.total_cents<>x.cad_cents OR a.currency<>x.obligation_currency
    OR NOT EXISTS(SELECT FROM private.payment_configuration WHERE singleton AND provider_mode=r.provider_mode)
    OR NOT EXISTS(SELECT FROM private.payment_invoices WHERE id=x.invoice_id AND payment_request_id=r.id
        AND total_cents=r.total_cents AND sent_at IS NOT NULL AND contact_id=r.contact_id)
    OR NOT EXISTS(SELECT FROM private.nmi_payment_ledger l WHERE l.attempt_id=NEW.id AND l.payment_request_id=r.id
        AND l.status='succeeded' AND l.currency='CAD' AND l.contact_id=a.contact_id AND l.provider_mode=r.provider_mode
        AND l.signed_amount_cents=direction*x.cad_cents AND l.provider_transaction_id=NEW.provider_transaction_id)
    OR NOT EXISTS(SELECT FROM public.client_agreements g WHERE g.id=x.agreement_id AND g.activation_id=a.id
        AND g.status='signed' AND g.rendered_content_hash=x.agreement_hash AND g.contact_id=a.contact_id)
    THEN RAISE EXCEPTION 'invoice_ledger_unmatched'; END IF;
  INSERT INTO private.intensive_signing_entries(attempt_id,invoice_id,activation_id,delta_cents,cad_delta_cents,occurred_at)
    VALUES(NEW.id,x.invoice_id,a.id,direction*x.obligation_cents,direction*x.cad_cents,NEW.occurred_at)
    ON CONFLICT (attempt_id) DO NOTHING;
  IF NOT FOUND THEN RETURN NEW; END IF;
  UPDATE public.journey_enrollment_activations SET signing_credit_cents=signing_credit_cents+direction*x.obligation_cents,
    payment_status=CASE WHEN direction=1 THEN 'partially_paid' ELSE 'pending' END,
    updated_at=clock_timestamp() WHERE id=a.id;
  UPDATE private.payment_invoices SET
    paid_at=CASE WHEN direction=1 THEN NEW.occurred_at END,
    reconciled_at=CASE WHEN direction=1 THEN coalesce(reconciled_at,clock_timestamp()) END,
    reconciled_entry_id=CASE WHEN direction=1 THEN NEW.id END
    WHERE id=x.invoice_id;
  RETURN NEW;
END $$;
CREATE TRIGGER zzzz_post_intensive_credit AFTER UPDATE OF status ON private.nmi_payment_attempts
  FOR EACH ROW WHEN (NEW.status='succeeded' AND NEW.payment_request_id IS NOT NULL AND NEW.status IS DISTINCT FROM OLD.status)
  EXECUTE FUNCTION private.post_intensive_credit();

REVOKE ALL ON FUNCTION private.guard_signing_credit(),private.intensive_binding(public.journey_enrollment_activations),
  private.intensive_invoice_snapshot(private.intensive_signing_invoices),
  private.check_intensive_request(private.intensive_signing_invoices),private.post_intensive_credit()
  FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.staff_create_intensive_invoice(uuid,uuid,uuid,uuid,text,text,numeric,date,text),
  public.payment_invoice_command(text,jsonb),public.nmi_checkout_command(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.staff_create_intensive_invoice(uuid,uuid,uuid,uuid,text,text,numeric,date,text),
  public.payment_invoice_command(text,jsonb),public.nmi_checkout_command(text,jsonb) TO service_role;
-- The required initial installment is 10,000. The contract total stays 30,000.
ALTER FUNCTION private.enrollment_initial_payment_balance(public.journey_enrollment_activations)
  RENAME TO payment_balance_before_intensive;
CREATE FUNCTION private.enrollment_initial_payment_balance(a public.journey_enrollment_activations)
RETURNS TABLE(net_cents bigint,required_cents integer) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF a.program_code='total-wellness-12' AND EXISTS (
      SELECT FROM private.intensive_signing_entries WHERE activation_id=a.id) THEN
    RETURN QUERY SELECT coalesce(sum(delta_cents),0)::bigint,1000000
      FROM private.intensive_signing_entries WHERE activation_id=a.id;
  ELSE
    RETURN QUERY SELECT * FROM private.payment_balance_before_intensive(a);
  END IF;
END $$;
REVOKE ALL ON FUNCTION private.enrollment_initial_payment_balance(public.journey_enrollment_activations),
  private.payment_balance_before_intensive(public.journey_enrollment_activations)
  FROM PUBLIC,anon,authenticated,service_role;

-- The price describes the whole contract. Never create a full-fee payment
-- request through the ordinary product checkout for this signing-only plan.
CREATE FUNCTION private.intensive_payment_scope() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.plan_code='total_wellness_12_annual' OR EXISTS (
    SELECT FROM private.intensive_signing_invoices WHERE activation_id=NEW.activation_id)
    THEN RAISE EXCEPTION 'Use the signing invoice for this enrollment' USING ERRCODE='22023'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.intensive_payment_scope() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER intensive_payment_scope BEFORE INSERT OR UPDATE OF activation_id,plan_code
  ON private.payment_requests FOR EACH ROW WHEN (NEW.activation_id IS NOT NULL)
  EXECUTE FUNCTION private.intensive_payment_scope();

-- Keep owner scoping in the existing state reader. Older releases omit the
-- catalog snapshot from this response and only check product-plan mappings.
ALTER FUNCTION private.production_client_enrollment_state(uuid) RENAME TO state_before_signing_credit;
REVOKE ALL ON FUNCTION private.state_before_signing_credit(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.production_client_enrollment_state(p_contact_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; a public.journey_enrollment_activations;
BEGIN
  result:=private.state_before_signing_credit(p_contact_id);
  IF result->>'program_code' IS DISTINCT FROM 'total-wellness-12' THEN RETURN result; END IF;
  SELECT * INTO STRICT a FROM public.journey_enrollment_activations
    WHERE id=(result->>'activation_id')::uuid AND contact_id=p_contact_id;
  IF a.plan_code IS NULL AND NOT (result ? 'enrollment_plan') AND a.agreement_status='signed'
    AND private.production_client_agreement_publication_released() AND a.signing_credit_cents=0 THEN
    BEGIN
      PERFORM private.intensive_binding(a);
      result:=result||jsonb_build_object('enrollment_plan',a.metadata->'enrollment_plan','agreement_mapping_ready',true);
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM<>'plan_not_available' THEN RAISE; END IF;
    END;
  END IF;
  RETURN result||jsonb_build_object('signing_payment_state',a.signing_payment_state,
    'signing_credit_cents',a.signing_credit_cents,'balance_cents',a.amount_cents-a.signing_credit_cents,
    'terminal_receipt',(SELECT jsonb_build_object('provider',provider,'reference',reference,'cad_cents',cad_cents,
       'collected_on',collected_on,'fx_rate',fx_rate) FROM private.intensive_terminal_receipts WHERE activation_id=a.id));
END $$;
REVOKE ALL ON FUNCTION private.production_client_enrollment_state(uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.production_client_enrollment_state(uuid) TO authenticated;

-- Preserve the payment hold except for an exact, independently reconciled
-- signing credit. The existing lifecycle still checks signatures and identity.
-- Leave any installed waiver and processor checks in place for every
-- non-signing row. guard_signing_credit checks the ledger on every write.
CREATE OR REPLACE TRIGGER a0_production_payment_hold BEFORE INSERT OR UPDATE
  ON public.journey_enrollment_activations FOR EACH ROW
  WHEN (NEW.signing_credit_cents IS DISTINCT FROM 1000000)
  EXECUTE FUNCTION private.guard_production_payment_hold();

CREATE FUNCTION private.record_intensive_terminal_receipt(p_contact uuid,p_activation uuid,p_provider text,
  p_reference text,p_collected_on date,p_cad_cents integer,p_fx_rate numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.journey_enrollment_activations; g public.client_agreements; receipt private.intensive_terminal_receipts;
BEGIN
  PERFORM private.require_production_enrollment_owner(p_contact);
  IF NOT private.staff_action_allowed(auth.uid(),'finance.manage',p_contact) THEN
    RAISE EXCEPTION 'finance_permission_required' USING ERRCODE='42501'; END IF;
  p_reference:=btrim(p_reference); p_provider:=btrim(p_provider);
  IF coalesce(length(p_provider),0) NOT BETWEEN 1 AND 80 OR coalesce(length(p_reference),0) NOT BETWEEN 1 AND 120
    OR p_provider||p_reference ~ '[[:cntrl:]]' OR p_collected_on IS NULL
    OR p_collected_on>(clock_timestamp() AT TIME ZONE 'America/Toronto')::date
    OR p_fx_rate IS NULL OR p_fx_rate<=0 OR p_fx_rate>2000 OR round(p_fx_rate,6)<>p_fx_rate
    OR p_cad_cents IS DISTINCT FROM 1000000*p_fx_rate OR p_cad_cents<=0
    THEN RAISE EXCEPTION 'invalid_terminal_receipt' USING ERRCODE='22023'; END IF;
  PERFORM 1 FROM public.contacts WHERE id=p_contact FOR UPDATE;
  SELECT * INTO STRICT a FROM public.journey_enrollment_activations WHERE id=p_activation AND contact_id=p_contact FOR UPDATE;
  IF EXISTS (SELECT FROM private.intensive_terminal_receipts
     WHERE lower(provider)=lower(p_provider) AND lower(reference)=lower(p_reference))
    THEN RAISE EXCEPTION 'terminal_reference_already_recorded' USING ERRCODE='23505'; END IF;
  g:=private.intensive_binding(a);
  IF a.currency<>'USD' OR p_collected_on<(g.signed_at AT TIME ZONE 'America/Toronto')::date
    THEN RAISE EXCEPTION 'invalid_terminal_receipt' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT FROM private.intensive_signing_invoices b JOIN private.payment_requests r ON r.id=b.request_id
      WHERE b.activation_id=a.id AND (r.expires_at>clock_timestamp() OR r.status NOT IN ('failed','pending','past_due')
        OR EXISTS(SELECT FROM private.nmi_payment_attempts t WHERE t.payment_request_id=r.id AND t.status<>'failed')))
    THEN RAISE EXCEPTION 'enrollment_payment_request_exists'; END IF;
  BEGIN
    INSERT INTO private.intensive_terminal_receipts(activation_id,agreement_id,agreement_hash,recorded_by,
      provider,reference,collected_on,cad_cents,fx_rate)
      VALUES(a.id,g.id,g.rendered_content_hash,auth.uid(),p_provider,p_reference,p_collected_on,p_cad_cents,p_fx_rate)
      RETURNING * INTO receipt;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'terminal_reference_already_recorded' USING ERRCODE='23505';
  END;
  INSERT INTO private.intensive_signing_entries(receipt_id,activation_id,delta_cents,cad_delta_cents,occurred_at)
    VALUES(receipt.id,a.id,receipt.obligation_cents,receipt.cad_cents,receipt.reconciled_at);
  UPDATE public.journey_enrollment_activations SET signing_credit_cents=receipt.obligation_cents,
    payment_status='partially_paid',updated_at=clock_timestamp() WHERE id=a.id;
  RETURN jsonb_build_object('receipt_id',receipt.id,'activation_id',a.id,'agreement_id',g.id,'currency','USD',
    'signing_credit_cents',receipt.obligation_cents,'balance_cents',a.amount_cents-receipt.obligation_cents,
    'signing_payment_state','partially_paid','cad_cents',receipt.cad_cents,'fx_rate',receipt.fx_rate);
END $$;
CREATE FUNCTION public.record_intensive_terminal_receipt(p_contact uuid,p_activation uuid,p_provider text,
  p_reference text,p_collected_on date,p_cad_cents integer,p_fx_rate numeric)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.record_intensive_terminal_receipt(p_contact,p_activation,p_provider,p_reference,p_collected_on,p_cad_cents,p_fx_rate)
$$;
REVOKE ALL ON FUNCTION private.record_intensive_terminal_receipt(uuid,uuid,text,text,date,integer,numeric),
  public.record_intensive_terminal_receipt(uuid,uuid,text,text,date,integer,numeric) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.record_intensive_terminal_receipt(uuid,uuid,text,text,date,integer,numeric),
  public.record_intensive_terminal_receipt(uuid,uuid,text,text,date,integer,numeric) TO authenticated;
COMMIT;
