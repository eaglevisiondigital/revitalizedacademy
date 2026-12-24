-- Candidate only, after the reviewed gift-live.sql. Never auto-install.
-- Both live capability and a separate reviewed release are required.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL search_path='';
CREATE TABLE private.gift_release (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  enabled boolean NOT NULL DEFAULT false,
  deploy_id text CHECK (deploy_id ~ '^[0-9a-f]{24}$'),
  code_key_stamp text CHECK (code_key_stamp ~ '^[0-9a-f]{64}$'),
  CHECK (NOT enabled OR (deploy_id IS NOT NULL AND code_key_stamp IS NOT NULL))
);
ALTER TABLE private.gift_release ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.gift_release FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO private.gift_release(singleton) VALUES(true);
ALTER TABLE private.gift_live_orders
  ADD COLUMN buyer_id uuid REFERENCES auth.users(id),
  ADD COLUMN recipient_id uuid REFERENCES auth.users(id),
  ADD COLUMN checkout_nonce uuid UNIQUE,
  ADD COLUMN response_tx text UNIQUE CHECK (response_tx ~ '^[1-9][0-9]{0,39}$');
CREATE UNIQUE INDEX gift_one_pending_buyer ON private.gift_live_orders(buyer_id) WHERE status='pending';
ALTER TABLE private.gift_live_notices ADD COLUMN provider_ack text UNIQUE
  CHECK (provider_ack ~ '^[A-Za-z0-9_-]{1,150}$');

-- Block ordinary reversals of stored value and card claims against gift-paid
-- dues. No general-purpose reversal can consume or restore gift value.
CREATE FUNCTION private.gift_attempt_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.provider_mode='live' AND (
    EXISTS(SELECT FROM private.gift_live_orders WHERE funding_attempt=NEW.original_attempt_id)
    OR EXISTS(SELECT FROM private.gift_live_allocations WHERE installment_id=NEW.installment_id
         AND state IN ('held','redeemed')))
  THEN RAISE EXCEPTION 'gift_locked'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.gift_attempt_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER gift_attempt_guard BEFORE INSERT ON private.nmi_payment_attempts
  FOR EACH ROW EXECUTE FUNCTION private.gift_attempt_guard();

-- Reuse the existing cash ledger without representing redeemed value as a
-- second gateway receipt. No card reversal attempt ID exists for gift credit.
-- Do not overwrite a newer cash projection. Keep the original function OID
-- so existing invoice callers and dependent views see the same accounting.
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_proc WHERE oid='private.payment_invoice_ledger(private.payment_requests)'::regprocedure
     AND encode(sha256(convert_to(prosrc,'UTF8')),'hex')='9a8c9d84d121bf09c5bf7430fd56cef680a94dfaa344027b5d0f679f9e6d3a40')
 THEN RAISE EXCEPTION 'gift_invoice_projection_changed'; END IF;
END $guard$;
CREATE OR REPLACE FUNCTION private.payment_invoice_ledger(r private.payment_requests)
RETURNS TABLE (net_cents bigint,entry_id uuid,attempt_id uuid)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 WITH cash(net_cents,entry_id,attempt_id) AS (
  with entries as (
    select l.attempt_id as id, l.attempt_id, l.signed_amount_cents as amount_cents
    from private.nmi_payment_ledger l
    where r.merchant_route in ('CA_NMI', 'US_NMI')
      and l.payment_request_id = r.id and l.contact_id = r.contact_id
      and l.currency = r.currency and l.provider_mode = r.provider_mode
      and exists (
        select 1 from private.payment_installments i
        where i.id = l.installment_id and i.request_id = r.id and i.number = 1
      )
    union all
    select p.id, null::uuid,
      case when p.transaction_type = 'payment' then p.amount_cents else -p.amount_cents end
    from public.payment_records p
    where r.merchant_route = 'CA_AUTHORIZE_NET'
      and p.status = 'recorded' and p.transaction_type in ('payment', 'refund', 'reversal')
      and p.payment_request_id = r.id and p.contact_id = r.contact_id
      and p.currency = r.currency and p.provider_mode = r.provider_mode
      and p.merchant_route = r.merchant_route
      and exists (
        select 1 from private.payment_installments i
        where i.id = p.installment_id and i.request_id = r.id and i.number = 1
      )
  )
  select coalesce(sum(amount_cents), 0),
    case when count(*) filter (where amount_cents > 0) = 1
      then (array_agg(id) filter (where amount_cents = r.total_cents))[1] end,
    case when count(*) filter (where amount_cents > 0) = 1
      then (array_agg(attempt_id) filter (where amount_cents = r.total_cents))[1] end
  from entries
 )
 SELECT cash.net_cents+coalesce(gift.credit_cents,0),
    CASE WHEN gift.id IS NULL THEN cash.entry_id WHEN cash.net_cents=0 THEN gift.id END,
    CASE WHEN gift.id IS NULL THEN cash.attempt_id END
 FROM cash
 LEFT JOIN LATERAL (
   SELECT a.id,a.credit_cents FROM private.gift_live_allocations a
   JOIN private.gift_live_entries e ON e.allocation_id=a.id AND e.order_id=a.order_id
   WHERE r.provider_mode='live' AND r.product='custom' AND r.merchant_route='CA_NMI' AND r.currency='CAD'
     AND a.request_id=r.id AND a.state='redeemed' AND a.credit_cents=r.total_cents
     AND e.operation='redeem' AND e.signed_cents=-a.credit_cents
 ) gift ON true
$$;
REVOKE ALL ON FUNCTION private.payment_invoice_ledger(private.payment_requests) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.gift_snapshot(g private.gift_live_orders)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT jsonb_build_object(
 'id',g.id,'reference','gift-'||g.id,'status',g.status,'currency',g.currency,
 'version',g.version,'provider_mode',g.provider_mode,'amount_cents',g.amount_cents,
 'transaction_id',coalesce(g.original_tx,g.response_tx),'consent_at',g.consent_at,
 'purchaser_email',g.purchaser_email,'recipient_email',g.recipient_email,'reversal',null,
 'hold',(SELECT id FROM private.gift_live_allocations WHERE order_id=g.id AND state='held'),
 'notices',(SELECT jsonb_object_agg(n.kind,CASE WHEN n.accepted_at IS NOT NULL THEN 'accepted'
      WHEN n.claimed_at IS NOT NULL THEN 'claimed' ELSE 'queued' END)
      FROM private.gift_live_notices n WHERE n.order_id=g.id),
 'card',CASE WHEN g.status='issued' THEN jsonb_build_object('order_id',g.id,'status','active',
    'currency','CAD','balance_cents',g.balance_cents,'initial_amount_cents',g.amount_cents,
    'code_hash',g.code_hash,'code_last4',g.code_last4) END)
$$;
REVOKE ALL ON FUNCTION private.gift_snapshot(private.gift_live_orders) FROM PUBLIC,anon,authenticated,service_role;

-- Only the private adapter can invoke this. It authenticates the browser token
-- with Auth before supplying actor. The verified user and payer are checked again.
CREATE FUNCTION public.rva_gift_service(p_action text,p_data jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor uuid:=(p_data->>'actor')::uuid;
  member uuid;
  beneficiary uuid;
  calls integer;
  email text;
  recipient text:=lower(p_data->>'recipient');
  amount integer:=(p_data->>'cents')::integer;
  oid_gift uuid:=(p_data->>'id')::uuid;
  req private.payment_requests;
  inst private.payment_installments;
  v private.payment_invoices;
  g private.gift_live_orders;
  attempt uuid;
  alloc uuid;
  ev jsonb:=p_data->'event';
  ref text:='gift-'||oid_gift::text;
  t timestamptz:=clock_timestamp();
  k text;
BEGIN
  IF NOT private.gift_live_ready() OR NOT EXISTS (
      SELECT FROM private.gift_release WHERE enabled AND deploy_id=p_data->>'deploy_id' AND code_key_stamp=p_data->>'stamp')
  THEN RAISE EXCEPTION 'gift_disabled'; END IF;
  IF p_action='ready' THEN RETURN 'true'::jsonb; END IF;
  IF p_action IN ('purchase_access','redeem_access') AND actor IS NOT NULL THEN
    INSERT INTO private.payment_start_limits(key_hash,window_at,count)
      VALUES(encode(sha256(convert_to('gift:'||p_action||':'||actor::text,'UTF8')),'hex'),t,1)
      ON CONFLICT(key_hash) DO UPDATE SET
        window_at=CASE WHEN private.payment_start_limits.window_at<t-interval '15 minutes' THEN t ELSE private.payment_start_limits.window_at END,
        count=CASE WHEN private.payment_start_limits.window_at<t-interval '15 minutes' THEN 1 ELSE least(100,private.payment_start_limits.count+1) END
      RETURNING count INTO calls;
    RETURN to_jsonb(calls<=12);
  END IF;
  IF p_action IN ('create','redeem','invoices') THEN
    SELECT p.contact_id,lower(u.email) INTO STRICT member,email
    FROM auth.users u JOIN public.profiles p ON p.user_id=u.id
    JOIN public.contacts c ON c.id=p.contact_id
    JOIN public.client_access a ON a.user_id=u.id AND a.contact_id=p.contact_id
    WHERE u.id=actor AND NOT u.is_anonymous AND u.deleted_at IS NULL AND u.email_confirmed_at IS NOT NULL
      AND lower(c.email)=lower(u.email) AND a.status='active' AND NOT a.needs_onboarding_claim
      AND a.activated_at IS NOT NULL AND private.normalized_contact_market(c.country)='CA'
      AND coalesce(private.coaching_province(c.state),'QC')<>'QC'
      AND NOT EXISTS (SELECT FROM public.staff_access WHERE user_id=u.id) FOR SHARE OF u,p,a;
  END IF;
  IF p_action='invoices' THEN
    RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'cents',i.total_cents,'sent',i.sent_at))
      FROM private.payment_invoices i JOIN private.payment_requests r ON i.payment_request_id=r.id
      WHERE i.contact_id=member AND r.contact_id=member AND lower(r.payer_email)=email
        AND i.total_cents=r.total_cents AND i.currency='CAD' AND r.merchant_route='CA_NMI' AND r.provider_mode='live'
        AND i.sent_at IS NOT NULL AND i.paid_at IS NULL AND i.reconciled_at IS NULL
        AND r.status='pending' AND r.plan='one_time' AND r.product='custom'
        AND (r.expires_at IS NULL OR r.expires_at>t)),'[]'::jsonb);
  END IF;
  IF p_action='create' THEN
    IF p_data->'consent' IS DISTINCT FROM 'true'::jsonb OR amount NOT BETWEEN 1000 AND 100000
      OR recipient IS NULL OR recipient !~ '^[^[:space:],;<>@]+@[^[:space:],;<>@]+[.][^[:space:],;<>@]+$'
      OR length(recipient)>254 OR recipient=email OR p_data->>'nonce' IS NULL
      OR email !~ '^[^[:space:],;<>@]+@[^[:space:],;<>@]+[.][^[:space:],;<>@]+$'
    THEN RAISE EXCEPTION 'gift_invalid'; END IF;
    SELECT u.id INTO STRICT beneficiary FROM auth.users u
        JOIN public.profiles p ON p.user_id=u.id JOIN public.contacts c ON c.id=p.contact_id
        JOIN public.client_access a ON a.contact_id=p.contact_id AND a.user_id=u.id
        WHERE lower(u.email)=recipient AND lower(c.email)=recipient AND u.email_confirmed_at IS NOT NULL
          AND NOT u.is_anonymous AND u.deleted_at IS NULL AND a.status='active' AND a.activated_at IS NOT NULL
          AND NOT a.needs_onboarding_claim AND private.normalized_contact_market(c.country)='CA'
          AND coalesce(private.coaching_province(c.state),'QC')<>'QC'
          AND NOT EXISTS (SELECT FROM public.staff_access WHERE user_id=u.id) FOR SHARE OF u,c,a,p;
    -- Serialize browser reloads across a successful but unacknowledged sale.
    PERFORM pg_advisory_xact_lock(hashtextextended('gift-order:'||actor::text,0));
    IF EXISTS(SELECT FROM private.gift_live_orders WHERE buyer_id=actor
      AND recipient_email=recipient AND amount_cents=amount AND consent_at>t-interval '5 minutes')
    THEN RAISE EXCEPTION 'gift_duplicate'; END IF;
    INSERT INTO private.payment_requests(contact_id,token_hash,nonce,product,description,payer_name,payer_email,
      country,currency,merchant_route,provider_mode,plan,total_cents,internal_reference,consent_at,consent_version)
      VALUES(member,encode(extensions.gen_random_bytes(32),'hex'),oid_gift,'custom','Gift card','Member',email,
         'CA','CAD','CA_NMI','live','one_time',amount,ref,t,'gift-cad-v1') RETURNING * INTO req;
    INSERT INTO private.payment_installments(request_id,number,amount_cents,due_at,status)
      VALUES(req.id,1,amount,t,'processing') RETURNING * INTO inst;
    INSERT INTO private.nmi_payment_attempts(reference,contact_id,payment_request_id,installment_id,purpose,
       provider_mode,currency,amount_cents,created_at)
      VALUES(ref,member,req.id,inst.id,'sale','live','CAD',amount,t) RETURNING id INTO attempt;
    INSERT INTO private.gift_live_orders(id,funding_attempt,amount_cents,currency,provider_mode,purchaser_email,
      recipient_email,consent_at,code_hash,code_last4,buyer_id,recipient_id,checkout_nonce)
      VALUES(oid_gift,attempt,amount,'CAD','live',email,recipient,t,p_data->>'digest',p_data->>'last4',actor,beneficiary,
          (p_data->>'nonce')::uuid) RETURNING * INTO g;
    RETURN private.gift_snapshot(g);
  END IF;
  IF p_action='redeem' THEN
    SELECT * INTO STRICT g FROM private.gift_live_orders
      WHERE code_hash=p_data->>'digest' AND recipient_email=email AND recipient_id=actor AND status='issued' FOR UPDATE;
    SELECT * INTO STRICT v FROM private.payment_invoices WHERE id=(p_data->>'invoice')::uuid AND contact_id=member
      AND total_cents=amount AND total_cents<=g.balance_cents AND currency='CAD' AND paid_at IS NULL FOR UPDATE;
    alloc:=private.gift_live_reserve(g.id,g.version,g.code_hash,v.payment_request_id,amount,
      p_data->'consent'='true'::jsonb,actor);
    UPDATE private.payment_installments SET status='paid',paid_at=t WHERE request_id=v.payment_request_id;
    UPDATE private.payment_requests SET status='paid' WHERE id=v.payment_request_id;
    PERFORM private.gift_live_finish(g.id,g.version+1,alloc);
    UPDATE private.payment_invoices SET paid_at=t,reconciled_at=t,reconciled_entry_id=alloc WHERE id=v.id;
    RETURN jsonb_build_object('applied_cents',amount,'balance_cents',g.balance_cents-amount);
  END IF;
  SELECT * INTO STRICT g FROM private.gift_live_orders WHERE id=oid_gift FOR UPDATE;
  IF p_action='inspect' THEN RETURN private.gift_snapshot(g); END IF;
  IF p_action='response' THEN
    UPDATE private.gift_live_orders SET response_tx=p_data->>'tx'
      WHERE id=g.id AND response_tx IS NULL AND (original_tx IS NULL OR original_tx=p_data->>'tx');
    IF NOT FOUND THEN RAISE EXCEPTION 'gift_response_mismatch'; END IF;
    RETURN 'true'::jsonb;
  END IF;
  IF p_action='post' THEN
    IF ev->>'operation' IS DISTINCT FROM 'sale' OR ev->>'status' IS DISTINCT FROM 'paid'
      OR ev->>'provider_mode' IS DISTINCT FROM 'live' OR ev->>'reference' IS DISTINCT FROM ref
      OR ev->>'currency' IS DISTINCT FROM 'CAD' OR (ev->>'amount_cents')::integer IS DISTINCT FROM g.amount_cents
      OR (g.response_tx IS NOT NULL AND g.response_tx IS DISTINCT FROM ev->>'provider_transaction_id')
    THEN RAISE EXCEPTION 'gift_event_mismatch'; END IF;
    PERFORM public.nmi_payment_command('webhook',ev);
    PERFORM private.gift_live_post(g.id,(p_data->>'version')::bigint,g.funding_attempt,ev->>'event_id');
    RETURN 'true'::jsonb;
  END IF;
  IF p_action='claim' THEN
    PERFORM FROM auth.users u WHERE u.id=CASE WHEN p_data->>'kind'='recipient' THEN g.recipient_id ELSE g.buyer_id END
      AND lower(u.email)=CASE WHEN p_data->>'kind'='recipient' THEN g.recipient_email ELSE g.purchaser_email END
      AND u.email_confirmed_at IS NOT NULL AND NOT u.is_anonymous AND u.deleted_at IS NULL FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'gift_destination_unavailable'; END IF;
    k:=private.gift_live_claim_notice(g.id,(p_data->>'version')::bigint,p_data->>'kind');
    IF k IS DISTINCT FROM p_data->>'key' THEN RAISE EXCEPTION 'gift_key_mismatch'; END IF;
    RETURN 'true'::jsonb;
  END IF;
  IF p_action='ack' AND p_data->>'ack' IS NOT NULL THEN
    UPDATE private.gift_live_notices SET provider_ack=p_data->>'ack'
      WHERE order_id=g.id AND delivery_key=p_data->>'key' AND claimed_at IS NOT NULL AND accepted_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'gift_ack_mismatch'; END IF;
    RETURN to_jsonb(private.gift_live_accepted(p_data->>'key'));
  END IF;
  RAISE EXCEPTION 'gift_invalid';
END $$;
REVOKE ALL ON FUNCTION public.rva_gift_service(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rva_gift_service(text,jsonb) TO service_role;
COMMIT;
