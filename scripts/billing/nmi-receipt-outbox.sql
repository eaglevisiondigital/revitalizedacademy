-- Manual installation or upgrade from the reviewed prior version. Verify the project independently and deploy the
-- matching worker first. One service-only receipt RPC. No backfill or payment changes.
-- The hosted webhook handler authenticates the raw signature. The restricted
-- nmi_payment_command('webhook', ...) applies the outcome, projects the ledger
-- and installment, then links the verified inbox row to the locked attempt.
-- Only that last transition can enqueue a notice. Do not import raw events.
DO $migration$
DECLARE
  upgrading boolean := to_regclass('private.nmi_receipt_claims') IS NOT NULL;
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

  IF upgrading THEN
    -- Refuse a partial deployment, a second upgrade or an unreviewed definition.
    IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('private.register_nmi_receipt_claim()'))
        IS DISTINCT FROM 'd00f62001a00fea48032cb8b38f982f6'
      OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('private.nmi_receipt_context(uuid,text)'))
        IS DISTINCT FROM 'b7162baf1b56a1d70b367eebae4bc711'
      OR to_regprocedure('public.nmi_receipt_command(text,jsonb)') IS NULL
    THEN RAISE EXCEPTION 'Review the installed receipt functions before upgrading'; END IF;
  ELSE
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
    ADD COLUMN nmi_event_id text,
    ADD COLUMN nmi_lease_id uuid,
    ADD COLUMN nmi_dispatch_id text UNIQUE,
    ADD COLUMN kind text,
    ADD CONSTRAINT nmi_receipt_fields CHECK (
      (nmi_attempt_id IS NULL AND kind IS NULL AND nmi_binding_sha256 IS NULL)
      OR (nmi_attempt_id IS NOT NULL AND provider_mode='live' AND amount_cents>0
        AND kind IS NOT NULL AND kind IN ('receipt','invoice_paid','enrollment','membership','renewal','webinar','void','refund')
        AND nmi_event_id IS NOT NULL AND nmi_event_id ~ '^[A-Za-z0-9_-]{1,100}$'
        AND nmi_binding_sha256 IS NOT NULL AND nmi_binding_sha256 ~ '^[a-f0-9]{64}$'
        -- A legacy claim without a lease or completion without a dispatch ID
        -- can never consume one of these jobs, even during a worker rollback.
        AND (sent_at IS NULL)=(nmi_dispatch_id IS NULL)
        AND ((attempts=0 AND claimed_at IS NULL AND nmi_lease_id IS NULL AND sent_at IS NULL)
          OR (attempts BETWEEN 1 AND 5 AND claimed_at IS NOT NULL AND (sent_at IS NULL)=(nmi_lease_id IS NOT NULL))))
    );
  CREATE INDEX nmi_receipt_pending ON private.payment_receipt_outbox(created_at,id)
    WHERE nmi_attempt_id IS NOT NULL AND sent_at IS NULL AND cancelled_at IS NULL AND attempts<5;

  -- This separate one-time product is issued against an existing signed
  -- external-deposit agreement. Capture the approved balance at sale claim,
  -- before the ledger payment changes what is due. Never issue a new link.
  CREATE FUNCTION private.receipt_installment_terms(a public.journey_enrollment_activations,
    terms jsonb,paid bigint,due bigint,cents int) RETURNS boolean
    LANGUAGE sql IMMUTABLE SET search_path='' AS $terms$
    SELECT coalesce(a.market_code='CA' AND a.currency='CAD' AND a.agreement_status='signed'
      AND a.agreement_signed_at IS NOT NULL AND a.payment_completion_method='external_deposit'
      AND a.payment_status='paid' AND a.access_status='active'
      AND (a.plan_code,a.amount_cents,a.minimum_contract_amount_cents) IN (
        ('holistic_foundations_monthly_99',9900,29700),('holistic_foundations_3_month',26700,26700),
        ('holistic_foundations_6_month',47400,47400),('holistic_foundations_annual',82800,82800))
      AND cents>0 AND cents<>8900 AND cents<=due AND paid>=0 AND paid+due<=a.minimum_contract_amount_cents
      AND terms @> jsonb_build_object('supersession',true,'threshold_met',true,'paid_cents',paid,
        'due_today_cents',due,'total_cents',a.minimum_contract_amount_cents)
      AND (terms->>'balance_cents')::bigint>=cents,false)
  $terms$;
  CREATE FUNCTION private.receipt_installment_due(r private.payment_requests) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $due$
  BEGIN
    IF r.product<>'enrollment_installment' OR to_regclass('private.enrollment_payment_links') IS NULL
      OR to_regprocedure('private.external_enrollment_terms(public.journey_enrollment_activations)') IS NULL
      THEN RETURN false; END IF;
    RETURN EXISTS (
      SELECT FROM private.enrollment_payment_links l
      JOIN public.journey_enrollment_activations a ON a.id=l.activation_id AND a.contact_id=l.contact_id
      WHERE l.request_id=r.id AND l.activation_id=r.activation_id AND l.contact_id=r.contact_id
        AND l.actor_id=r.created_by AND l.currency='CAD' AND r.currency='CAD' AND r.plan='one_time'
        AND l.amount_cents=r.total_cents AND l.expires_at=r.expires_at AND l.expires_at>now()
        AND l.id=(SELECT id FROM private.enrollment_payment_links WHERE activation_id=a.id
                   AND request_id IS NOT NULL ORDER BY created_at DESC,id DESC LIMIT 1)
        AND private.receipt_installment_terms(a,private.external_enrollment_terms(a),
          l.paid_cents,l.due_cents,r.total_cents)
    );
  END
  $due$;

  -- Managed collection installs after this outbox. Never hold up another
  -- payer while the managed cycle waits for the matching Query response.
  CREATE FUNCTION private.receipt_managed_ready(ref text,req uuid,attempt uuid,txn text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $ready$
  BEGIN
    IF ref IS NULL OR ref NOT LIKE 'managed-cad:%' THEN RETURN true; END IF;
    IF to_regclass('private.managed_cad_cycles') IS NULL OR to_regclass('private.managed_cad_permits') IS NULL
      THEN RETURN false; END IF;
    RETURN EXISTS (
      SELECT FROM private.managed_cad_cycles c JOIN private.managed_cad_permits p
        ON p.schedule_id=c.schedule_id AND p.cycle=c.cycle AND p.attempt_id=c.paid_attempt
      WHERE c.request_id=req AND c.paid_attempt=attempt AND p.query_transaction=txn
        AND ref='managed-cad:'||c.schedule_id||':'||c.cycle
    );
  END
  $ready$;
  REVOKE ALL ON FUNCTION private.receipt_managed_ready(text,uuid,uuid,text),
    private.receipt_installment_terms(public.journey_enrollment_activations,jsonb,bigint,bigint,int),
    private.receipt_installment_due(private.payment_requests) FROM PUBLIC,anon,authenticated,service_role;

  END IF;

  -- Only invoices already issued when a new sale is claimed are eligible.
  -- Existing rows intentionally remain unbound, even for a delayed webhook.
  ALTER TABLE private.nmi_receipt_claims ADD COLUMN enrollment_invoice_id uuid;

  CREATE OR REPLACE FUNCTION private.register_nmi_receipt_claim() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $register$
  BEGIN
    INSERT INTO private.nmi_receipt_claims(attempt_id,request_id,contact_id,installment_id,currency,amount_cents,recipient_sha256,enrollment_invoice_id)
    SELECT NEW.id,r.id,r.contact_id,i.id,r.currency,NEW.amount_cents,encode(sha256(convert_to(r.payer_email,'UTF8')),'hex'),v.id
    FROM private.payment_requests r
    LEFT JOIN private.payment_invoices v ON r.product='program_plan' AND v.payment_request_id=r.id
    JOIN private.payment_installments i ON i.request_id=r.id AND i.id=NEW.installment_id
    JOIN private.payment_configuration cfg ON cfg.singleton AND cfg.enabled AND cfg.provider_mode=r.provider_mode
    WHERE r.id=NEW.payment_request_id AND r.provider_mode='live' AND r.contact_id=NEW.contact_id
      AND r.currency=NEW.currency AND r.merchant_route=CASE r.currency WHEN 'CAD' THEN 'CA_NMI' WHEN 'USD' THEN 'US_NMI' END
      AND (v.id IS NULL OR (v.sent_at<=now() AND v.contact_id=r.contact_id AND v.created_by=r.created_by
        AND v.currency=r.currency AND v.total_cents=r.total_cents AND v.country=r.country))
      AND (r.product IN ('program_plan','custom','webinar','coaching')
        OR (r.product='enrollment_installment' AND i.number=1 AND i.due_at<=now() AND
          (NEW.original_attempt_id IS NOT NULL OR private.receipt_installment_due(r))))
      AND (r.product<>'program_plan' OR r.currency<>'CAD' OR (
        r.total_cents=i.amount_cents AND (r.plan_code,i.amount_cents) IN (
          ('holistic_foundations_monthly_99',9900),('holistic_foundations_3_month',26700),
          ('holistic_foundations_6_month',47400),('holistic_foundations_annual',82800))))
      AND length(r.payer_email)<=254 AND r.payer_email ~ '^[^[:space:],;<>@]+@[^[:space:],;<>@]+[.][^[:space:],;<>@]+$'
      AND ((NEW.purpose='sale' AND i.amount_cents=NEW.amount_cents)
        OR (NEW.purpose IN ('refund','void') AND EXISTS (
          SELECT FROM private.nmi_payment_attempts orig
          JOIN private.nmi_receipt_claims c ON c.attempt_id=orig.id
          WHERE orig.id=NEW.original_attempt_id AND orig.purpose='sale' AND orig.status='succeeded'
            AND orig.provider_mode='live' AND orig.reference NOT LIKE 'gift-%'
            AND c.request_id=r.id AND c.contact_id=r.contact_id AND c.installment_id=i.id
            AND c.currency=r.currency AND c.amount_cents=i.amount_cents
            AND c.enrollment_invoice_id IS NOT DISTINCT FROM v.id
            AND c.recipient_sha256=encode(sha256(convert_to(r.payer_email,'UTF8')),'hex')
            AND (NEW.amount_cents=i.amount_cents OR (NEW.purpose='refund' AND NEW.amount_cents<i.amount_cents))
        )))
    ON CONFLICT DO NOTHING;
    RETURN NULL;
  END
  $register$;

  -- Re-evaluate the same private evidence both when enqueuing and immediately
  -- before dispatch. A later recipient edit or reversal must stop stale mail.
  CREATE OR REPLACE FUNCTION private.nmi_receipt_context(p_attempt uuid,p_event text)
    RETURNS TABLE (id uuid,purpose text,provider_transaction_id text,request_id uuid,
      contact_id uuid,payer_email text,currency text,amount_cents int,kind text)
    LANGUAGE sql SECURITY DEFINER SET search_path='' AS $context$
      SELECT a.id,a.purpose,a.provider_transaction_id,r.id AS request_id,r.contact_id,
        r.payer_email,r.currency,a.amount_cents,
        CASE WHEN a.purpose IN ('void','refund') THEN a.purpose
             WHEN v.id IS NOT NULL AND i.number=1 THEN 'invoice_paid'
             WHEN r.product='coaching' AND r.internal_reference ~ '^managed-cad:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}:[1-9][0-9]*$'
               THEN CASE WHEN split_part(r.internal_reference,':',3)='1' THEN 'membership' ELSE 'renewal' END
             WHEN r.product='program_plan' AND i.number>1 AND r.plan='monthly' THEN 'renewal'
             WHEN r.product IN ('program_plan','enrollment_installment') THEN 'enrollment'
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
      JOIN public.contacts payer ON payer.id=c.contact_id AND lower(payer.email)=lower(r.payer_email)
      JOIN private.nmi_webhook_inbox w ON w.provider_mode='live' AND w.event_id=p_event
        AND w.attempt_id=a.id AND w.failure_code IS NULL
      LEFT JOIN private.payment_invoices v ON v.payment_request_id=r.id
      WHERE a.id=p_attempt AND a.provider_mode='live' AND a.status='succeeded'
        AND a.provider_transaction_id=w.provider_transaction_id AND a.provider_transaction_id !~ '^0+$'
        AND a.purpose=w.operation AND a.amount_cents=w.amount_cents AND a.currency=w.currency
        AND a.reference NOT LIKE 'gift-%'
        AND ((v.id IS NULL AND c.enrollment_invoice_id IS NULL) OR (
          v.contact_id=r.contact_id AND v.currency=r.currency AND v.total_cents=r.total_cents
          AND v.total_cents=i.amount_cents AND v.sent_at IS NOT NULL
          AND ((r.product='custom' AND i.number=1) OR (
            r.product='program_plan' AND r.plan='monthly' AND r.currency='CAD' AND r.market_code='CA'
            AND v.id=c.enrollment_invoice_id AND v.created_by=r.created_by AND v.country=r.country
            AND EXISTS (SELECT FROM public.journey_enrollment_activations enrolled
              WHERE enrolled.id=r.activation_id AND enrolled.contact_id=r.contact_id
                AND enrolled.program_code='holistic-foundations' AND enrolled.currency=r.currency
                AND enrolled.plan_code=r.plan_code AND enrolled.plan_price_id=r.plan_price_id
                AND enrolled.amount_cents=r.total_cents AND enrolled.agreement_status IN ('signed','waived'))
          ))
          -- The invoice ledger covers the first installment. Every renewal
          -- must separately match its own attempt, ledger and webhook above.
          AND (a.purpose<>'sale' OR EXISTS (
            SELECT FROM private.payment_invoice_ledger(r) iv WHERE iv.net_cents=v.total_cents
              AND iv.attempt_id IS NOT NULL AND (i.number>1 OR iv.attempt_id=a.id)
          ))))
        AND (a.purpose<>'sale' OR NOT EXISTS (
          SELECT FROM private.nmi_payment_attempts reversal WHERE reversal.original_attempt_id=a.id AND reversal.status<>'failed'
        ))
        AND (w.reference=a.reference OR (a.purpose IN ('refund','void') AND w.reference IS NULL) OR EXISTS (
          SELECT FROM private.nmi_payment_attempts orig WHERE orig.id=a.original_attempt_id AND orig.reference=w.reference
        ))
        AND ((a.purpose='sale' AND w.outcome='paid' AND i.status IN ('paid','settled') AND i.amount_cents=a.amount_cents)
          OR (a.purpose='refund' AND w.outcome='refunded' AND i.status='refunded')
          OR (a.purpose='void' AND w.outcome='voided' AND i.status='voided'))

  $context$;
  REVOKE ALL ON FUNCTION private.nmi_receipt_context(uuid,text) FROM PUBLIC,anon,authenticated,service_role;

  -- The original trigger and worker RPC continue to use the same function IDs.
  IF upgrading THEN RETURN; END IF;

  CREATE FUNCTION private.enqueue_nmi_receipt() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $enqueue$
  BEGIN
    INSERT INTO private.payment_receipt_outbox(request_id,transaction_id,amount_cents,provider_mode,nmi_attempt_id,kind,
       nmi_event_id,nmi_binding_sha256)
    SELECT request_id,CASE WHEN purpose='sale' THEN provider_transaction_id ELSE purpose||':'||provider_transaction_id END,
      amount_cents,'live',id,kind,NEW.event_id,encode(sha256(convert_to(concat_ws(chr(10),id,request_id,contact_id,
        payer_email,currency,amount_cents,kind),'UTF8')),'hex')
    FROM private.nmi_receipt_context(NEW.attempt_id,NEW.event_id)
    ON CONFLICT DO NOTHING;
    RETURN NULL;
  END
  $enqueue$;

  -- A rotating lease permits exactly one current acknowledgement. The worker's
  -- delivery key instead uses the stable job ID through all retries.
  CREATE FUNCTION public.nmi_receipt_command(p_action text,p_data jsonb)
    RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $worker$
  DECLARE
    result jsonb;
  BEGIN
    IF p_action='sent' THEN
      IF p_data->>'dispatch_id' IS NULL OR p_data->>'dispatch_id' !~ '^[A-Za-z0-9_-]{1,100}$'
        THEN RAISE EXCEPTION 'invalid_dispatch_id'; END IF;
      UPDATE private.payment_receipt_outbox
      SET sent_at=now(),nmi_dispatch_id=p_data->>'dispatch_id',nmi_lease_id=NULL,error_code=NULL
      WHERE id=(p_data->>'id')::uuid AND nmi_lease_id=(p_data->>'lease')::uuid
        AND claimed_at>now()-interval '5 minutes' AND sent_at IS NULL AND cancelled_at IS NULL
        AND nmi_attempt_id IS NOT NULL AND provider_mode='live' AND nmi_dispatch_id IS NULL;
      IF NOT FOUND THEN RAISE EXCEPTION 'receipt_claim_lost'; END IF;
      RETURN '{}'::jsonb;
    END IF;
    IF p_action IS DISTINCT FROM 'claim' OR p_data IS DISTINCT FROM '{}'::jsonb
      THEN RAISE EXCEPTION 'invalid_action'; END IF;
    IF NOT EXISTS (SELECT FROM public.app_runtime_config WHERE config_key='client_onboarding'
        AND active AND config_value->>'origin'='https://revitalizedacademy.com')
      OR NOT EXISTS (SELECT FROM private.payment_configuration WHERE singleton AND enabled AND provider_mode='live')
      THEN RAISE EXCEPTION 'payments_unavailable'; END IF;

    WITH picked AS (
      SELECT o.id,e.contact_id,e.payer_email,e.currency
      FROM private.payment_receipt_outbox o
      CROSS JOIN LATERAL private.nmi_receipt_context(o.nmi_attempt_id,o.nmi_event_id) e
      JOIN private.payment_requests req ON req.id=e.request_id
      WHERE o.provider_mode='live' AND o.nmi_attempt_id IS NOT NULL
        AND (e.purpose<>'sale' OR private.receipt_managed_ready(req.internal_reference,e.request_id,e.id,e.provider_transaction_id))
        AND o.request_id=e.request_id AND o.kind=e.kind AND o.amount_cents=e.amount_cents
        AND o.nmi_binding_sha256=encode(sha256(convert_to(concat_ws(chr(10),e.id,e.request_id,e.contact_id,
          e.payer_email,e.currency,e.amount_cents,e.kind),'UTF8')),'hex')
        AND o.sent_at IS NULL AND o.nmi_dispatch_id IS NULL AND o.cancelled_at IS NULL
        AND o.created_at>now()-interval '23 hours' AND o.attempts<5
        AND (o.claimed_at IS NULL OR o.claimed_at<=now()-interval '5 minutes')
      ORDER BY o.created_at,o.id LIMIT 1 FOR UPDATE OF o SKIP LOCKED
    )
    UPDATE private.payment_receipt_outbox o
      SET claimed_at=now(),attempts=o.attempts+1,nmi_lease_id=gen_random_uuid()
    FROM picked p WHERE o.id=p.id
    RETURNING jsonb_build_object('id',o.id,'lease',o.nmi_lease_id,'provider_mode',o.provider_mode,
      'kind',o.kind,'amount_cents',o.amount_cents,'request_id',o.request_id,
      'nmi_attempt_id',o.nmi_attempt_id,'nmi_binding_sha256',o.nmi_binding_sha256,
      'request',jsonb_build_object('id',o.request_id,'contact_id',p.contact_id,'payer_email',p.payer_email,
        'currency',p.currency,'provider_mode',o.provider_mode,
        'merchant_route',CASE p.currency WHEN 'CAD' THEN 'CA_NMI' WHEN 'USD' THEN 'US_NMI' END))
    INTO result;
    RETURN result;
  END
  $worker$;
  REVOKE ALL ON FUNCTION public.nmi_receipt_command(text,jsonb) FROM PUBLIC,anon,authenticated;
  GRANT EXECUTE ON FUNCTION public.nmi_receipt_command(text,jsonb) TO service_role;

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
