-- Manual release after the managed CAD schema. No grant of a collection permit,
-- no schedule change, no backfill and no invocation during installation.
BEGIN;
SET LOCAL lock_timeout='2s';

DO $preflight$
BEGIN
  IF current_user<>'postgres'
    OR NOT EXISTS (SELECT FROM public.app_runtime_config WHERE config_key='client_onboarding'
       AND active AND config_value->>'origin'='https://revitalizedacademy.com')
    OR to_regclass('private.managed_cad_permits') IS NULL
    OR to_regclass('private.nmi_receipt_claims') IS NULL
    OR to_regprocedure('public.managed_cad_command(text,jsonb)') IS NULL
    OR EXISTS (SELECT FROM unnest(ARRAY['anon','authenticated']) r(role_name)
         WHERE has_function_privilege(role_name,'public.managed_cad_command(text,jsonb)','EXECUTE'))
    THEN RAISE EXCEPTION 'managed_prerequisites_missing'; END IF;
END
$preflight$;

-- The existing command locks the schedule and authorizes the verified payer,
-- assigned Financial actor for retry, one expiring permit and one invoice.
-- Additional checks share its transaction. Any refusal rolls back the claim.
CREATE FUNCTION public.managed_cad_renewal_claim(p_action text,p_data jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $claim$
DECLARE
  claim jsonb;
  s private.managed_cad_schedules;
  p private.managed_cad_permits;
  deadline timestamptz;
BEGIN
  IF NOT EXISTS(SELECT FROM private.payment_configuration WHERE singleton AND enabled
      AND provider_mode='live' AND canadian_currency_verified)
    THEN RAISE EXCEPTION 'payments_unavailable'; END IF;
  IF p_action IS NULL OR p_action NOT IN ('due','retry') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object'
     OR (p_action='due' AND p_data<>'{}'::jsonb)
     OR (p_action='retry' AND (NOT (p_data ?& ARRAY['actor_id','actor_email','schedule_id','prior_decline'])
        OR p_data-ARRAY['actor_id','actor_email','schedule_id','prior_decline']<>'{}'::jsonb))
    THEN RAISE EXCEPTION 'invalid_action'; END IF;
  claim:=public.managed_cad_command(p_action,p_data);
  IF claim IS NULL AND p_action='due' THEN RETURN NULL; END IF;
  SELECT * INTO STRICT s FROM private.managed_cad_schedules WHERE id=(claim->>'schedule_id')::uuid FOR UPDATE;
  SELECT * INTO STRICT p FROM private.managed_cad_permits
    WHERE schedule_id=s.id AND cycle=s.cycle AND action=p_action
      AND attempt_id=(claim#>>'{attempt,id}')::uuid AND cents=s.cents FOR UPDATE;
  deadline:=s.anchor_at+make_interval(months=>s.months*s.cycle);
  IF s.state<>'processing' OR s.cycle<2 OR s.anchor_at IS NULL OR s.due_at IS NULL
     OR s.due_at>clock_timestamp() OR deadline<=clock_timestamp()
     OR s.consent_at IS NULL OR s.saved_method_consent_at IS NULL
     OR s.consent_at>s.anchor_at OR s.saved_method_consent_at>s.anchor_at
     OR p.query_transaction IS NOT NULL OR p.expires_at<=clock_timestamp()
     OR NOT EXISTS (
       SELECT FROM private.managed_cad_cycles c
       JOIN private.nmi_payment_attempts a ON a.id=p.attempt_id AND a.payment_request_id=c.request_id
         AND a.purpose='sale' AND a.status='processing' AND a.provider_transaction_id IS NULL
         AND a.provider_mode='live' AND a.contact_id=s.contact_id AND a.amount_cents=s.cents AND a.currency='CAD'
       JOIN private.payment_installments i ON i.request_id=c.request_id AND i.id=a.installment_id
         AND i.amount_cents=s.cents AND i.number=1 AND i.status='processing'
       WHERE c.schedule_id=s.id AND c.cycle=s.cycle AND c.invoice_cents=s.cents
         AND c.due_at=s.due_at AND c.paid_attempt IS NULL
     ) THEN RAISE EXCEPTION 'nothing_due'; END IF;
  -- A retry cannot spend a permit against a different decline or a sale
  -- contradicted by a later webhook, even if its failed row is still present.
  IF p_action='retry' AND NOT EXISTS (
     SELECT FROM private.nmi_payment_attempts a
     JOIN private.managed_cad_permits original ON original.attempt_id=a.id
        AND original.schedule_id=s.id AND original.cycle=s.cycle AND original.action='due'
        AND original.query_transaction IS NULL AND original.cents=s.cents
     JOIN private.nmi_payment_ledger l ON l.attempt_id=a.id AND l.status='failed'
        AND l.failure_code=a.failure_code AND l.signed_amount_cents=0
        AND l.provider_mode='live' AND l.currency='CAD' AND l.amount_cents=s.cents
     WHERE a.id=p.prior_decline AND a.status='failed' AND a.contact_id=s.contact_id
       AND a.payment_request_id=(claim#>>'{attempt,payment_request_id}')::uuid
       AND a.installment_id=(claim#>>'{attempt,installment_id}')::uuid
       AND a.occurred_at<=p.approved_at AND a.failure_code IN ('nmi_200','nmi_201','nmi_202')
       AND NOT EXISTS (SELECT FROM private.nmi_webhook_inbox w WHERE w.provider_mode='live'
         AND (w.attempt_id=a.id OR w.reference=a.reference) AND w.outcome<>'failed')
  ) THEN RAISE EXCEPTION 'nothing_due'; END IF;
  RETURN claim || jsonb_build_object('due_at',s.due_at,'deadline',deadline,
    'prior_decline',p.prior_decline,'approved_at',p.approved_at);
END
$claim$;
REVOKE ALL ON FUNCTION public.managed_cad_renewal_claim(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.managed_cad_renewal_claim(text,jsonb) TO service_role;
COMMIT;
