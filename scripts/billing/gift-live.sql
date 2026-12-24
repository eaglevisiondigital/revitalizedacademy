-- REVIEW CANDIDATE ONLY. Outside automatic migrations. No payment routes or grants.
-- Reconcile the installed schema and payment history before release. This is a
-- private transaction model, not an authorization to charge, send, or issue.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL search_path = '';

CREATE FUNCTION private.gift_live_ready() RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT EXISTS (SELECT FROM public.app_runtime_config
                 WHERE config_key='client_onboarding' AND active
                 AND config_value->>'origin'='https://revitalizedacademy.com')
     AND EXISTS (SELECT FROM private.payment_configuration
                 WHERE singleton AND enabled AND provider_mode='live' AND canadian_currency_verified)
$$;
REVOKE ALL ON FUNCTION private.gift_live_ready() FROM PUBLIC, anon, authenticated, service_role;

-- A separate, server-created order must own a dedicated payment attempt before
-- funding. No function here may create a sale or turn an ordinary invoice into a gift.
CREATE TABLE private.gift_live_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  funding_attempt uuid NOT NULL UNIQUE REFERENCES private.nmi_payment_attempts(id),
  amount_cents integer NOT NULL CHECK (amount_cents BETWEEN 1000 AND 100000),
  currency text NOT NULL CHECK (currency='CAD'),
  provider_mode text NOT NULL CHECK (provider_mode='live'),
  purchaser_email text NOT NULL CHECK (length(purchaser_email) BETWEEN 3 AND 254),
  recipient_email text NOT NULL CHECK (length(recipient_email) BETWEEN 3 AND 254),
  consent_at timestamptz NOT NULL,
  code_hash text NOT NULL UNIQUE CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  code_last4 text NOT NULL CHECK (code_last4 ~ '^[A-HJ-NP-Z2-9]{4}$'),
  version bigint NOT NULL DEFAULT 0 CHECK (version>=0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','issued','reversing','voided','refunded')),
  balance_cents integer NOT NULL DEFAULT 0 CHECK (balance_cents BETWEEN 0 AND amount_cents),
  original_tx text UNIQUE CHECK (original_tx ~ '^[0-9]{1,40}$' AND original_tx !~ '^0+$'),
  reversal_kind text CHECK (reversal_kind IN ('refund','void')),
  reversal_actor uuid REFERENCES auth.users(id),
  CHECK ((status='pending')=(original_tx IS NULL)),
  CHECK ((status IN ('reversing','voided','refunded'))=(reversal_kind IS NOT NULL)),
  CHECK ((reversal_kind IS NULL)=(reversal_actor IS NULL)),
  CHECK (status<>'reversing' OR balance_cents=amount_cents),
  CHECK (status IN ('issued','reversing') OR balance_cents=0)
);

-- A pending split is a reservation only. An ambiguous outcome retains the lock.
CREATE TABLE private.gift_live_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES private.gift_live_orders(id),
  request_id uuid NOT NULL REFERENCES private.payment_requests(id),
  installment_id uuid NOT NULL REFERENCES private.payment_installments(id),
  member_id uuid NOT NULL REFERENCES auth.users(id),
  due_cents integer NOT NULL CHECK (due_cents>0),
  credit_cents integer NOT NULL CHECK (credit_cents BETWEEN 1 AND due_cents),
  remainder_cents integer GENERATED ALWAYS AS (due_cents-credit_cents) STORED,
  state text NOT NULL DEFAULT 'held' CHECK (state IN ('held','redeemed','released')),
  consent_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX gift_live_one_hold ON private.gift_live_allocations(order_id) WHERE state='held';
CREATE UNIQUE INDEX gift_live_once_per_due ON private.gift_live_allocations(installment_id)
  WHERE state IN ('held','redeemed');

-- Cash remains in the existing payment ledger. This journal tracks stored value.
CREATE TABLE private.gift_live_entries (
  order_id uuid NOT NULL REFERENCES private.gift_live_orders(id),
  version bigint NOT NULL CHECK (version>0),
  operation text NOT NULL CHECK (operation IN ('sale','redeem','refund','void')),
  signed_cents integer NOT NULL CHECK (signed_cents BETWEEN -100000 AND 100000 AND signed_cents<>0),
  balance_after integer NOT NULL CHECK (balance_after BETWEEN 0 AND 100000),
  allocation_id uuid UNIQUE REFERENCES private.gift_live_allocations(id),
  attempt_id uuid UNIQUE REFERENCES private.nmi_payment_ledger(attempt_id),
  provider_mode text NOT NULL DEFAULT 'live' CHECK (provider_mode='live'),
  event_id text UNIQUE,
  posted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(order_id,version),
  FOREIGN KEY(provider_mode,event_id) REFERENCES private.nmi_webhook_inbox(provider_mode,event_id),
  CHECK ((operation='sale')=(signed_cents>0)),
  CHECK ((operation='redeem')=(allocation_id IS NOT NULL)),
  CHECK ((operation='redeem')=(attempt_id IS NULL)),
  CHECK ((attempt_id IS NULL)=(event_id IS NULL)),
  CHECK (operation NOT IN ('refund','void') OR balance_after=0)
);
CREATE UNIQUE INDEX gift_live_one_funding ON private.gift_live_entries(order_id) WHERE operation='sale';
CREATE UNIQUE INDEX gift_live_one_reversal ON private.gift_live_entries(order_id)
  WHERE operation IN ('refund','void');

CREATE TABLE private.gift_live_notices (
  order_id uuid NOT NULL REFERENCES private.gift_live_orders(id),
  kind text NOT NULL CHECK (kind IN ('buyer','recipient','refund','void')),
  delivery_key text GENERATED ALWAYS AS ('rva-gift-'||order_id::text||'-'||kind) STORED UNIQUE,
  claimed_at timestamptz,
  accepted_at timestamptz,
  PRIMARY KEY (order_id,kind),
  CHECK (accepted_at IS NULL OR (claimed_at IS NOT NULL AND accepted_at>=claimed_at))
);
ALTER TABLE private.gift_live_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.gift_live_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.gift_live_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.gift_live_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.gift_live_orders, private.gift_live_allocations,
  private.gift_live_entries, private.gift_live_notices FROM PUBLIC, anon, authenticated, service_role;

-- The private backend verifies the raw signed event and an independent live
-- Query before invoking this function. Recheck against both persisted records.
CREATE FUNCTION private.gift_live_post(p_order uuid,p_version bigint,p_attempt uuid,p_event text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
  g private.gift_live_orders;
  a private.nmi_payment_attempts;
  new_status text;
  movement integer;
BEGIN
  IF NOT private.gift_live_ready() THEN RAISE EXCEPTION 'gift_unavailable'; END IF;
  SELECT * INTO STRICT g FROM private.gift_live_orders
    WHERE id=p_order AND version=p_version AND status IN ('pending','reversing') FOR UPDATE;
  SELECT * INTO STRICT a FROM private.nmi_payment_attempts
    WHERE id=p_attempt AND provider_mode='live' AND currency='CAD' AND status='succeeded'
      AND amount_cents=g.amount_cents AND provider_transaction_id IS NOT NULL FOR UPDATE;
  IF g.status='pending' THEN
    IF a.id<>g.funding_attempt OR a.purpose<>'sale' OR a.original_attempt_id IS NOT NULL
      OR a.reference<>'gift-'||g.id::text OR a.created_at<g.consent_at
      OR NOT EXISTS (SELECT FROM private.payment_requests r
        JOIN private.payment_installments i ON i.request_id=r.id AND i.id=a.installment_id
        WHERE r.id=a.payment_request_id AND r.contact_id=a.contact_id AND r.nonce=g.id
          AND r.internal_reference=a.reference AND r.provider_mode='live' AND r.merchant_route='CA_NMI'
          AND r.product='custom' AND r.plan='one_time' AND r.currency='CAD' AND r.country='CA'
          AND lower(r.payer_email)=lower(g.purchaser_email) AND r.total_cents=g.amount_cents
          AND i.amount_cents=g.amount_cents AND i.number=1 AND i.status IN ('paid','settled')
          AND NOT EXISTS (SELECT FROM private.payment_invoices WHERE payment_request_id=r.id))
      OR EXISTS (SELECT FROM private.nmi_payment_attempts WHERE original_attempt_id=a.id)
    THEN RAISE EXCEPTION 'gift_funding_mismatch'; END IF;
    movement:=g.amount_cents;
    new_status:='issued';
  ELSE
    IF a.original_attempt_id IS DISTINCT FROM g.funding_attempt OR a.purpose<>g.reversal_kind
      OR NOT EXISTS (SELECT FROM private.nmi_payment_attempts f
        WHERE f.id=g.funding_attempt AND f.provider_transaction_id=g.original_tx
          AND f.contact_id=a.contact_id AND f.payment_request_id=a.payment_request_id
          AND f.installment_id=a.installment_id)
    THEN RAISE EXCEPTION 'gift_reversal_mismatch'; END IF;
    movement:=-g.amount_cents;
    new_status:=CASE a.purpose WHEN 'refund' THEN 'refunded' ELSE 'voided' END;
  END IF;
  IF NOT EXISTS (SELECT FROM private.nmi_payment_ledger l
      JOIN private.nmi_webhook_inbox w ON w.attempt_id=l.attempt_id AND w.provider_mode=l.provider_mode
      WHERE l.attempt_id=a.id AND l.provider_mode='live' AND l.currency='CAD' AND l.status='succeeded'
        AND l.contact_id=a.contact_id AND l.payment_request_id=a.payment_request_id
        AND l.installment_id=a.installment_id AND l.purpose=a.purpose AND l.signed_amount_cents=movement
        AND l.provider_transaction_id=a.provider_transaction_id AND w.event_id=p_event
        AND w.operation=a.purpose AND w.provider_transaction_id=a.provider_transaction_id
        AND w.reference='gift-'||g.id::text AND w.currency='CAD' AND w.amount_cents=g.amount_cents
        AND w.outcome=CASE WHEN new_status='issued' THEN 'paid' ELSE new_status END)
  THEN RAISE EXCEPTION 'gift_event_mismatch'; END IF;
  UPDATE private.gift_live_orders SET version=version+1,status=new_status,
    original_tx=coalesce(original_tx,a.provider_transaction_id),balance_cents=balance_cents+movement
    WHERE id=g.id;
  INSERT INTO private.gift_live_entries(order_id,version,operation,signed_cents,balance_after,attempt_id,event_id)
    VALUES(g.id,g.version+1,a.purpose,movement,g.balance_cents+movement,a.id,p_event);
  IF new_status='issued' THEN
    INSERT INTO private.gift_live_notices(order_id,kind) VALUES(g.id,'recipient'),(g.id,'buyer');
  ELSE
    INSERT INTO private.gift_live_notices(order_id,kind) VALUES(g.id,a.purpose);
  END IF;
END $$;
REVOKE ALL ON FUNCTION private.gift_live_post(uuid,bigint,uuid,text) FROM PUBLIC, anon, authenticated, service_role;

-- Financial authority is independent of the purchaser. This locks the balance
-- before the original-card operation. A freeze never marks a payment reversed.
CREATE FUNCTION private.gift_live_freeze(p_order uuid,p_version bigint,p_kind text,p_staff uuid DEFAULT auth.uid())
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE g private.gift_live_orders;
BEGIN
  IF NOT private.gift_live_ready() OR p_kind IS NULL OR p_kind NOT IN ('refund','void')
  THEN RAISE EXCEPTION 'gift_unavailable'; END IF;
  SELECT * INTO STRICT g FROM private.gift_live_orders WHERE id=p_order AND version=p_version
    AND status='issued' AND balance_cents=amount_cents FOR UPDATE;
  IF NOT EXISTS (SELECT FROM private.nmi_payment_attempts a
      JOIN public.staff_access s ON s.user_id=p_staff AND s.status='active' AND s.onboarding_status='complete'
      WHERE a.id=g.funding_attempt AND a.provider_mode='live' AND a.status='succeeded'
        AND a.provider_transaction_id=g.original_tx AND private.staff_action_allowed(s.user_id,'finance.manage',a.contact_id))
    OR EXISTS (SELECT FROM private.nmi_payment_attempts WHERE original_attempt_id=g.funding_attempt)
    OR EXISTS (SELECT FROM private.gift_live_allocations WHERE order_id=g.id AND state='held')
    OR EXISTS (SELECT FROM private.gift_live_notices WHERE order_id=g.id AND claimed_at IS NOT NULL AND accepted_at IS NULL)
  THEN RAISE EXCEPTION 'gift_reversal_unavailable' USING ERRCODE='42501'; END IF;
  UPDATE private.gift_live_orders SET version=version+1,status='reversing',reversal_kind=p_kind,
    reversal_actor=p_staff WHERE id=g.id;
END $$;
REVOKE ALL ON FUNCTION private.gift_live_freeze(uuid,bigint,text,uuid) FROM PUBLIC, anon, authenticated, service_role;

-- The caller must first resolve the public document or invoice to its payment
-- request. Never trust a supplied member ID, amount due, or remaining balance.
CREATE FUNCTION private.gift_live_member(r private.payment_requests,p_member uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT EXISTS (
    SELECT FROM auth.users u
    JOIN public.profiles p ON p.user_id=u.id AND p.contact_id=r.contact_id
    JOIN public.client_access ca ON ca.user_id=u.id AND ca.contact_id=r.contact_id
    WHERE u.id=p_member AND u.email_confirmed_at IS NOT NULL AND u.is_anonymous=false
      AND u.deleted_at IS NULL AND lower(u.email)=lower(r.payer_email)
      AND NOT ca.needs_onboarding_claim AND NOT EXISTS (SELECT FROM public.staff_access s WHERE s.user_id=u.id)
      AND ( (r.product='custom' AND ca.status='active' AND ca.activated_at IS NOT NULL
               AND EXISTS (SELECT FROM private.payment_invoices v WHERE v.payment_request_id=r.id
                 AND v.contact_id=r.contact_id AND v.total_cents=r.total_cents AND v.currency='CAD'
                 AND v.country='CA' AND v.sent_at IS NOT NULL))
          OR (r.product='program_plan' AND ca.status IN ('active','onboarding','ready')
               AND private.nmi_enrollment_payer(r,u.id)
               AND EXISTS (SELECT FROM public.client_agreements d
                 JOIN public.agreement_acceptances a ON a.client_agreement_id=d.id
                 WHERE d.activation_id=r.activation_id AND d.contact_id=r.contact_id
                   AND d.membership_id=ca.membership_id AND a.signer_role='primary_client'
                   AND a.signed_by_user_id=u.id AND a.accepted_terms AND a.content_hash=d.rendered_content_hash)
               AND NOT EXISTS (SELECT FROM public.client_agreements d WHERE d.activation_id=r.activation_id
                 AND (d.status IS DISTINCT FROM 'signed' OR private.agreement_signatures_satisfied(d) IS NOT TRUE))))
  )
$$;
REVOKE ALL ON FUNCTION private.gift_live_member(private.payment_requests,uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.gift_live_reserve(p_order uuid,p_version bigint,p_code_hash text,
  p_request uuid,p_accepted integer,p_consent boolean,p_member uuid DEFAULT auth.uid())
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
  g private.gift_live_orders;
  r private.payment_requests;
  i private.payment_installments;
  credit integer;
  allocation uuid;
BEGIN
  IF NOT private.gift_live_ready() OR p_consent IS NOT TRUE OR p_member IS NULL
  THEN RAISE EXCEPTION 'gift_unavailable'; END IF;
  SELECT * INTO STRICT g FROM private.gift_live_orders
    WHERE id=p_order AND version=p_version AND status='issued' AND balance_cents>0
      AND code_hash=p_code_hash FOR UPDATE;
  SELECT * INTO STRICT r FROM private.payment_requests
    WHERE id=p_request AND status='pending' AND plan='one_time' AND provider_mode='live'
      AND country='CA' AND currency='CAD' AND merchant_route='CA_NMI'
      AND (expires_at IS NULL OR expires_at>clock_timestamp()) FOR UPDATE;
  IF private.gift_live_member(r,p_member) IS NOT TRUE
    OR EXISTS (SELECT FROM private.payment_invoices WHERE payment_request_id=r.id
        AND (paid_at IS NOT NULL OR reconciled_at IS NOT NULL))
  THEN RAISE EXCEPTION 'gift_member_unavailable' USING ERRCODE='42501'; END IF;
  SELECT * INTO STRICT i FROM private.payment_installments WHERE request_id=r.id AND number=1
    AND status='pending' AND paid_at IS NULL AND amount_cents=r.total_cents AND due_at<=clock_timestamp() FOR UPDATE;
  credit:=least(g.balance_cents,i.amount_cents);
  IF p_accepted IS DISTINCT FROM credit
    OR EXISTS (SELECT FROM private.payment_installments WHERE request_id=r.id AND id<>i.id)
    OR EXISTS (SELECT FROM private.payment_attempts WHERE installment_id=i.id)
    OR EXISTS (SELECT FROM private.nmi_payment_attempts WHERE installment_id=i.id OR original_attempt_id=g.funding_attempt)
    OR EXISTS (SELECT FROM private.gift_live_notices WHERE order_id=g.id AND kind='recipient'
                 AND claimed_at IS NOT NULL AND accepted_at IS NULL)
  THEN RAISE EXCEPTION 'gift_quote_unavailable'; END IF;
  INSERT INTO private.gift_live_allocations(order_id,request_id,installment_id,member_id,due_cents,credit_cents)
    VALUES (g.id,r.id,i.id,p_member,i.amount_cents,credit) RETURNING id INTO allocation;
  UPDATE private.gift_live_orders SET version=version+1 WHERE id=g.id;
  RETURN allocation;
END $$;
REVOKE ALL ON FUNCTION private.gift_live_reserve(uuid,bigint,text,uuid,integer,boolean,uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Invoke within the payment projection transaction. A gift-only checkout must
-- project paid status atomically with this debit. A split requires the signed
-- and independently checked remainder. This function cannot mark an invoice paid.
CREATE FUNCTION private.gift_live_finish(p_order uuid,p_version bigint,p_allocation uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
  g private.gift_live_orders;
  h private.gift_live_allocations;
  r private.payment_requests;
BEGIN
  IF NOT private.gift_live_ready() THEN RAISE EXCEPTION 'gift_unavailable'; END IF;
  SELECT * INTO STRICT g FROM private.gift_live_orders
    WHERE id=p_order AND version=p_version AND status='issued' FOR UPDATE;
  SELECT * INTO STRICT h FROM private.gift_live_allocations
    WHERE order_id=g.id AND id=p_allocation AND state='held' FOR UPDATE;
  SELECT * INTO STRICT r FROM private.payment_requests
    WHERE id=h.request_id AND total_cents=h.due_cents AND plan='one_time' AND status IN ('paid','settled')
      AND country='CA' AND currency='CAD' AND merchant_route='CA_NMI' AND provider_mode='live' FOR UPDATE;
  PERFORM FROM private.payment_installments WHERE id=h.installment_id AND request_id=r.id
    AND number=1 AND amount_cents=h.due_cents AND status IN ('paid','settled') AND paid_at IS NOT NULL FOR UPDATE;
  IF NOT FOUND OR private.gift_live_member(r,h.member_id) IS NOT TRUE
    OR h.credit_cents<>least(g.balance_cents,h.due_cents)
    OR EXISTS (SELECT FROM private.nmi_payment_attempts WHERE original_attempt_id=g.funding_attempt)
    OR EXISTS (SELECT FROM private.payment_attempts WHERE installment_id=h.installment_id)
    OR (SELECT count(*) FROM private.nmi_payment_attempts WHERE installment_id=h.installment_id)
         <> (CASE WHEN h.remainder_cents=0 THEN 0 ELSE 1 END)
  THEN RAISE EXCEPTION 'gift_checkout_mismatch'; END IF;
  IF h.remainder_cents>0 AND NOT EXISTS (
    SELECT FROM private.nmi_payment_ledger l
    JOIN private.nmi_payment_attempts a ON a.id=l.attempt_id
    JOIN private.nmi_webhook_inbox w ON w.attempt_id=l.attempt_id AND w.provider_mode=l.provider_mode
    WHERE l.installment_id=h.installment_id AND l.payment_request_id=r.id AND l.contact_id=r.contact_id
      AND l.status='succeeded' AND l.purpose='sale' AND l.provider_mode='live' AND l.currency='CAD'
      AND l.signed_amount_cents=h.remainder_cents AND a.reference='gift-balance-'||h.id::text
      AND a.created_at>=h.consent_at AND a.status='succeeded' AND a.provider_mode=l.provider_mode
      AND a.provider_transaction_id=l.provider_transaction_id AND w.reference=a.reference
      AND w.operation='sale' AND w.outcome='paid' AND w.currency='CAD' AND w.amount_cents=h.remainder_cents
      AND w.provider_transaction_id=l.provider_transaction_id
      AND NOT EXISTS (SELECT FROM private.nmi_payment_attempts WHERE original_attempt_id=a.id))
  THEN RAISE EXCEPTION 'gift_remainder_unverified'; END IF;
  UPDATE private.gift_live_orders SET balance_cents=balance_cents-h.credit_cents,version=version+1 WHERE id=g.id;
  UPDATE private.gift_live_allocations SET state='redeemed' WHERE id=h.id;
  INSERT INTO private.gift_live_entries(order_id,version,operation,signed_cents,balance_after,allocation_id)
    VALUES(g.id,g.version+1,'redeem',-h.credit_cents,g.balance_cents-h.credit_cents,h.id);
END $$;
REVOKE ALL ON FUNCTION private.gift_live_finish(uuid,bigint,uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.gift_live_claim_notice(p_order uuid,p_version bigint,p_kind text)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE g private.gift_live_orders; k text;
BEGIN
  IF NOT private.gift_live_ready() THEN RAISE EXCEPTION 'gift_unavailable'; END IF;
  SELECT * INTO STRICT g FROM private.gift_live_orders WHERE id=p_order AND version=p_version
    AND ((status='issued' AND p_kind IN ('buyer','recipient'))
      OR (status='refunded' AND p_kind='refund') OR (status='voided' AND p_kind='void')) FOR UPDATE;
  IF p_kind='recipient' AND (g.balance_cents=0
      OR EXISTS (SELECT FROM private.gift_live_allocations WHERE order_id=g.id AND state='held'))
    OR g.status='issued' AND EXISTS (SELECT FROM private.nmi_payment_attempts WHERE original_attempt_id=g.funding_attempt)
  THEN RAISE EXCEPTION 'gift_delivery_unavailable'; END IF;
  UPDATE private.gift_live_notices SET claimed_at=clock_timestamp()
    WHERE order_id=g.id AND kind=p_kind AND claimed_at IS NULL AND accepted_at IS NULL
    RETURNING delivery_key INTO STRICT k;
  UPDATE private.gift_live_orders SET version=version+1 WHERE id=g.id;
  RETURN k;
END $$;
REVOKE ALL ON FUNCTION private.gift_live_claim_notice(uuid,bigint,text) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.gift_live_accepted(p_key text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
  UPDATE private.gift_live_notices SET accepted_at=clock_timestamp()
    WHERE delivery_key=p_key AND claimed_at IS NOT NULL AND accepted_at IS NULL;
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION private.gift_live_accepted(text) FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
