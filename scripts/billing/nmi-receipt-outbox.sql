-- Manual one-time migration. Verify the project independently and deploy the
-- matching worker first. No grants, backfill, payment or scheduler changes.
-- The hosted webhook handler authenticates the raw signature. The restricted
-- nmi_payment_command('webhook', ...) applies the outcome, projects the ledger
-- and installment, then links the verified inbox row to the locked attempt.
-- Only that last transition can enqueue a notice. Do not import raw events.
DO $migration$
BEGIN
  PERFORM set_config('lock_timeout','2s',true);
  IF current_user <> 'postgres' OR NOT EXISTS (
    SELECT FROM public.app_runtime_config WHERE config_key='client_onboarding'
      AND active AND config_value->>'origin'='https://revitalizedacademy.com'
  ) THEN
    RAISE EXCEPTION 'Verify the project owner and onboarding origin before applying';
  END IF;

  LOCK TABLE private.nmi_payment_attempts,private.nmi_webhook_inbox,private.payment_receipt_outbox
    IN SHARE ROW EXCLUSIVE MODE;
  IF EXISTS (SELECT FROM private.payment_receipt_outbox WHERE sent_at IS NULL AND cancelled_at IS NULL)
     OR EXISTS (SELECT FROM pg_class WHERE oid IN ('private.nmi_payment_attempts'::regclass,
        'private.nmi_webhook_inbox'::regclass,'private.payment_receipt_outbox'::regclass,
        'private.nmi_payment_ledger'::regclass) AND NOT relrowsecurity)
     OR EXISTS (
       SELECT FROM unnest(ARRAY['anon','authenticated']) AS roles(role_name)
       WHERE has_function_privilege(role_name,'public.nmi_payment_command(text,jsonb)','execute')
          OR has_function_privilege(role_name,'public.payment_service_command(text,jsonb)','execute')
     )
  THEN RAISE EXCEPTION 'Review outstanding receipts or payment access before applying'; END IF;

  -- The registry starts empty. A delayed, duplicated or newly matched webhook
  -- cannot enroll an earlier attempt. No copy of the payer address is stored.
  CREATE TABLE private.nmi_receipt_claims (
    attempt_id uuid PRIMARY KEY REFERENCES private.nmi_payment_attempts(id),
    request_id uuid NOT NULL REFERENCES private.payment_requests(id),
    contact_id uuid NOT NULL REFERENCES public.contacts(id),
    installment_id uuid NOT NULL REFERENCES private.payment_installments(id),
    currency text NOT NULL CHECK(currency IN ('CAD','USD')),
    amount_cents integer NOT NULL CHECK(amount_cents > 0),
    recipient_sha256 text NOT NULL CHECK(recipient_sha256 ~ '^[a-f0-9]{64}$')
  );
  ALTER TABLE private.nmi_receipt_claims ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON private.nmi_receipt_claims FROM PUBLIC,anon,authenticated,service_role;
  ALTER TABLE private.payment_receipt_outbox
    ADD COLUMN nmi_attempt_id uuid UNIQUE REFERENCES private.nmi_receipt_claims(attempt_id),
    ADD COLUMN nmi_binding_sha256 text,
    ADD COLUMN kind text,
    ADD CONSTRAINT nmi_receipt_fields CHECK (
      (nmi_attempt_id IS NULL AND kind IS NULL AND nmi_binding_sha256 IS NULL)
      OR (nmi_attempt_id IS NOT NULL AND provider_mode='live' AND amount_cents>0
        AND kind IS NOT NULL AND kind IN ('receipt','enrollment','renewal','webinar','void','refund')
        AND nmi_binding_sha256 IS NOT NULL AND nmi_binding_sha256 ~ '^[a-f0-9]{64}$')
    );

  CREATE FUNCTION private.register_nmi_receipt_claim() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $register$
  BEGIN
    INSERT INTO private.nmi_receipt_claims(attempt_id,request_id,contact_id,installment_id,currency,amount_cents,recipient_sha256)
    SELECT NEW.id,r.id,r.contact_id,i.id,r.currency,NEW.amount_cents,encode(sha256(convert_to(r.payer_email,'UTF8')),'hex')
    FROM private.payment_requests r
    JOIN private.payment_installments i ON i.request_id=r.id AND i.id=NEW.installment_id
    JOIN private.payment_configuration cfg ON cfg.singleton AND cfg.enabled AND cfg.provider_mode=r.provider_mode
    WHERE r.id=NEW.payment_request_id AND r.provider_mode='live' AND r.contact_id=NEW.contact_id
      AND r.currency=NEW.currency AND r.merchant_route=CASE r.currency WHEN 'CAD' THEN 'CA_NMI' WHEN 'USD' THEN 'US_NMI' END
      AND r.product IN ('program_plan','custom','webinar','coaching')
      AND length(r.payer_email)<=254 AND r.payer_email ~ '^[^[:space:],;<>@]+@[^[:space:],;<>@]+[.][^[:space:],;<>@]+$'
      AND ((NEW.purpose='sale' AND i.amount_cents=NEW.amount_cents)
        OR (NEW.purpose IN ('refund','void') AND EXISTS (
          SELECT FROM private.nmi_payment_attempts orig
          JOIN private.nmi_receipt_claims c ON c.attempt_id=orig.id
          WHERE orig.id=NEW.original_attempt_id AND orig.purpose='sale' AND orig.status='succeeded'
            AND orig.provider_mode='live' AND orig.reference NOT LIKE 'gift-%'
            AND c.request_id=r.id AND c.contact_id=r.contact_id AND c.installment_id=i.id
            AND c.currency=r.currency AND c.amount_cents=i.amount_cents
            AND c.recipient_sha256=encode(sha256(convert_to(r.payer_email,'UTF8')),'hex')
            AND (NEW.amount_cents=i.amount_cents OR (NEW.purpose='refund' AND NEW.amount_cents<i.amount_cents))
        )))
    ON CONFLICT DO NOTHING;
    RETURN NULL;
  END
  $register$;

  CREATE FUNCTION private.enqueue_nmi_receipt() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $enqueue$
  BEGIN
    WITH eligible AS (
      SELECT a.id,a.purpose,a.provider_transaction_id,r.id AS request_id,r.contact_id,
        r.payer_email,r.currency,a.amount_cents,
        CASE WHEN a.purpose IN ('void','refund') THEN a.purpose
             WHEN r.product='program_plan' AND i.number>1 AND r.plan='monthly' THEN 'renewal'
             WHEN r.product='program_plan' THEN 'enrollment'
             WHEN r.product='webinar' THEN 'webinar'
             ELSE 'receipt' END AS kind
      FROM private.nmi_receipt_claims c
      JOIN private.nmi_payment_attempts a ON a.id=c.attempt_id
        AND a.payment_request_id=c.request_id AND a.installment_id=c.installment_id
        AND a.contact_id=c.contact_id AND a.currency=c.currency AND a.amount_cents=c.amount_cents
      JOIN private.nmi_payment_ledger l ON l.attempt_id=a.id AND l.status='succeeded'
        AND l.provider_mode='live' AND l.contact_id=a.contact_id AND l.payment_request_id=a.payment_request_id
        AND l.installment_id=a.installment_id AND l.provider_transaction_id=a.provider_transaction_id
        AND l.purpose=a.purpose AND l.currency=a.currency AND l.amount_cents=a.amount_cents
        AND l.signed_amount_cents=CASE WHEN a.purpose='sale' THEN a.amount_cents ELSE -a.amount_cents END
      JOIN private.payment_requests r ON r.id=c.request_id AND r.contact_id=c.contact_id
        AND r.provider_mode='live' AND r.currency=c.currency AND r.merchant_route=l.merchant_route
        AND r.consent_at IS NOT NULL AND r.consent_version='payments-v1'
        AND encode(sha256(convert_to(r.payer_email,'UTF8')),'hex')=c.recipient_sha256
      JOIN private.payment_installments i ON i.id=c.installment_id AND i.request_id=r.id
      JOIN private.payment_configuration cfg ON cfg.singleton AND cfg.enabled AND cfg.provider_mode=r.provider_mode
      WHERE a.id=NEW.attempt_id AND a.provider_mode='live' AND a.status='succeeded'
        AND a.provider_transaction_id=NEW.provider_transaction_id AND a.provider_transaction_id !~ '^0+$'
        AND a.purpose=NEW.operation AND a.amount_cents=NEW.amount_cents AND a.currency=NEW.currency
        AND a.reference NOT LIKE 'gift-%'
        AND (NEW.reference IS NULL OR NEW.reference=a.reference OR EXISTS (
          SELECT FROM private.nmi_payment_attempts orig WHERE orig.id=a.original_attempt_id AND orig.reference=NEW.reference
        ))
        AND ((a.purpose='sale' AND NEW.outcome='paid' AND i.status IN ('paid','settled') AND i.amount_cents=a.amount_cents)
          OR (a.purpose='refund' AND NEW.outcome='refunded' AND i.status='refunded')
          OR (a.purpose='void' AND NEW.outcome='voided' AND i.status='voided'))
    )
    INSERT INTO private.payment_receipt_outbox(request_id,transaction_id,amount_cents,provider_mode,nmi_attempt_id,kind,nmi_binding_sha256)
    SELECT request_id,CASE WHEN purpose='sale' THEN provider_transaction_id ELSE purpose||':'||provider_transaction_id END,
      amount_cents,'live',id,kind,encode(sha256(convert_to(concat_ws(chr(10),id,request_id,contact_id,
        payer_email,currency,amount_cents,kind),'UTF8')),'hex')
    FROM eligible
    ON CONFLICT DO NOTHING;
    RETURN NULL;
  END
  $enqueue$;

  REVOKE ALL ON FUNCTION private.register_nmi_receipt_claim(),private.enqueue_nmi_receipt()
    FROM PUBLIC,anon,authenticated,service_role;
  CREATE TRIGGER register_nmi_receipt_claim AFTER INSERT ON private.nmi_payment_attempts
    FOR EACH ROW WHEN (NEW.provider_mode='live' AND NEW.status='processing' AND NEW.payment_request_id IS NOT NULL
      AND NEW.purpose IN ('sale','refund','void') AND NEW.reference NOT LIKE 'gift-%')
    EXECUTE FUNCTION private.register_nmi_receipt_claim();
  CREATE TRIGGER enqueue_nmi_receipt AFTER UPDATE OF attempt_id ON private.nmi_webhook_inbox
    FOR EACH ROW WHEN (NEW.provider_mode='live' AND OLD.attempt_id IS NULL AND NEW.attempt_id IS NOT NULL
      AND NEW.outcome IN ('paid','refunded','voided') AND NEW.failure_code IS NULL
      AND NEW.event_id ~ '^[A-Za-z0-9_-]{1,100}$')
    EXECUTE FUNCTION private.enqueue_nmi_receipt();
END
$migration$;
