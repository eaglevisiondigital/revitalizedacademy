-- One-time, forward-only installation after the approved CA$99 coaching and
-- consent change. Does not create a charge, activate a member or change terms.
-- The signed webhook handler alone authenticates the raw bytes. The restricted
-- payment RPC links its validated event to the attempt after ledger projection.
-- Require that linked row AND the finalized membership before claiming mail,
-- including when the signed event arrives before the sale's vault response.
DO $migration$
BEGIN
  PERFORM set_config('lock_timeout','2s',true);
  IF current_user <> 'postgres' OR NOT EXISTS (
    SELECT FROM public.app_runtime_config WHERE config_key='client_onboarding' AND active
      AND config_value->>'origin'='https://revitalizedacademy.com'
  ) THEN RAISE EXCEPTION 'Verify the project owner and onboarding origin before applying'; END IF;
  LOCK TABLE private.nmi_payment_attempts IN SHARE ROW EXCLUSIVE MODE;
  IF NOT EXISTS (SELECT FROM pg_attribute WHERE attrelid='private.coaching_memberships'::regclass
                 AND attname='saved_method_consent_at' AND atttypid='timestamptz'::regtype AND NOT attisdropped)
    OR NOT EXISTS (SELECT FROM pg_attribute WHERE attrelid='private.coaching_memberships'::regclass
                 AND attname='consent_user_id' AND atttypid='uuid'::regtype AND NOT attisdropped)
    OR EXISTS (SELECT FROM pg_class WHERE oid IN ('private.nmi_payment_attempts'::regclass,
      'private.nmi_webhook_inbox'::regclass,'private.nmi_payment_ledger'::regclass,
      'private.coaching_memberships'::regclass) AND NOT relrowsecurity)
    OR EXISTS (SELECT FROM unnest(ARRAY['anon','authenticated']) AS roles(role_name)
      WHERE has_function_privilege(role_name,'public.nmi_payment_command(text,jsonb)','execute')
        OR has_function_privilege(role_name,'public.coaching_membership_command(text,jsonb)','execute'))
  THEN RAISE EXCEPTION 'Verify coaching consent and restricted payment functions'; END IF;

  -- Empty at install. No pre-install attempt can be registered by a replay.
  CREATE TABLE private.coaching_receipt_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id uuid NOT NULL UNIQUE REFERENCES private.nmi_payment_attempts(id),
    payer_sha256 text NOT NULL CHECK(payer_sha256 ~ '^[a-f0-9]{64}$'),
    created_at timestamptz NOT NULL DEFAULT now(),
    tries int NOT NULL DEFAULT 0 CHECK(tries BETWEEN 0 AND 5),
    lease_id uuid,
    leased_at timestamptz,
    sent_at timestamptz,
    CHECK((leased_at IS NULL)=(lease_id IS NULL))
  );
  ALTER TABLE private.coaching_receipt_jobs ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON private.coaching_receipt_jobs FROM PUBLIC,anon,authenticated,service_role;
  CREATE INDEX coaching_receipt_pending ON private.coaching_receipt_jobs(created_at,id)
    WHERE sent_at IS NULL AND tries<5;

  CREATE FUNCTION private.register_coaching_receipt() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $register$
  BEGIN
    INSERT INTO private.coaching_receipt_jobs(attempt_id,payer_sha256)
    SELECT NEW.id,encode(sha256(convert_to(m.payer_email,'UTF8')),'hex')
    FROM private.coaching_memberships m
    WHERE m.id=NEW.membership_id AND m.contact_id=NEW.contact_id AND m.cycle=NEW.membership_cycle
      AND m.provider_mode='live' AND m.country='CA' AND m.currency='CAD' AND m.amount_cents=9900
      AND NEW.purpose=CASE WHEN m.cycle=1 THEN 'membership_start' ELSE 'membership_renewal' END
    ON CONFLICT(attempt_id) DO NOTHING;
    RETURN NULL;
  END
  $register$;
  REVOKE ALL ON FUNCTION private.register_coaching_receipt() FROM PUBLIC,anon,authenticated,service_role;
  CREATE TRIGGER register_coaching_receipt AFTER INSERT ON private.nmi_payment_attempts
    FOR EACH ROW WHEN (NEW.provider_mode='live' AND NEW.status='processing'
      AND NEW.amount_cents=9900 AND NEW.currency='CAD' AND NEW.membership_id IS NOT NULL
      AND NEW.payment_request_id IS NULL AND NEW.original_attempt_id IS NULL
      AND NEW.purpose IN ('membership_start','membership_renewal'))
    EXECUTE FUNCTION private.register_coaching_receipt();

  CREATE FUNCTION public.coaching_receipt_command(p_action text,p_data jsonb)
    RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $command$
  DECLARE
    result jsonb;
  BEGIN
    IF p_action='sent' THEN
      UPDATE private.coaching_receipt_jobs SET sent_at=now(),lease_id=NULL,leased_at=NULL
      WHERE id=(p_data->>'id')::uuid AND lease_id=(p_data->>'lease')::uuid
        AND sent_at IS NULL AND leased_at>now()-interval '5 minutes';
      IF NOT FOUND THEN RAISE EXCEPTION 'receipt_claim_lost'; END IF;
      RETURN '{}'::jsonb;
    END IF;
    IF p_action IS DISTINCT FROM 'claim' OR p_data IS DISTINCT FROM '{}'::jsonb
      THEN RAISE EXCEPTION 'invalid_action'; END IF;
    IF NOT EXISTS (SELECT FROM public.app_runtime_config WHERE config_key='client_onboarding'
        AND active AND config_value->>'origin'='https://revitalizedacademy.com')
      OR NOT EXISTS (SELECT FROM private.payment_configuration WHERE singleton AND enabled
        AND provider_mode='live')
      THEN RAISE EXCEPTION 'payments_unavailable'; END IF;

    WITH eligible AS (
      SELECT j.id,m.payer_email,a.purpose
      FROM private.coaching_receipt_jobs j
      JOIN private.nmi_payment_attempts a ON a.id=j.attempt_id
        AND a.status='succeeded' AND a.provider_mode='live' AND a.currency='CAD' AND a.amount_cents=9900
        AND a.payment_request_id IS NULL AND a.installment_id IS NULL AND a.original_attempt_id IS NULL
        AND a.provider_transaction_id !~ '^0+$' AND a.occurred_at IS NOT NULL
        AND a.purpose=CASE WHEN a.membership_cycle=1 THEN 'membership_start' ELSE 'membership_renewal' END
      JOIN private.nmi_payment_ledger l ON l.attempt_id=a.id AND l.membership_id=a.membership_id
        AND l.payment_request_id IS NULL AND l.installment_id IS NULL AND l.contact_id=a.contact_id
        AND l.provider_mode='live' AND l.status='succeeded' AND l.purpose=a.purpose
        AND l.merchant_route='CA_NMI' AND l.currency='CAD' AND l.amount_cents=9900 AND l.signed_amount_cents=9900
        AND l.provider_transaction_id=a.provider_transaction_id
      JOIN private.coaching_memberships m ON m.id=a.membership_id AND m.contact_id=a.contact_id
        AND m.provider_mode='live' AND m.country='CA' AND m.currency='CAD' AND m.amount_cents=9900
        AND m.status='active' AND m.cycle=a.membership_cycle+1 AND m.last_paid_attempt_id=a.id
        AND m.vault_id IS NOT NULL AND m.initial_transaction_id IS NOT NULL
        AND m.consent_at<=a.occurred_at AND m.saved_method_consent_at<=a.occurred_at
        AND encode(sha256(convert_to(m.payer_email,'UTF8')),'hex')=j.payer_sha256
      JOIN auth.users u ON u.id=m.consent_user_id AND u.email_confirmed_at IS NOT NULL AND lower(u.email)=m.payer_email
      JOIN public.contacts c ON c.id=m.contact_id AND lower(c.email)=m.payer_email
      WHERE j.sent_at IS NULL AND j.tries<5 AND j.created_at>now()-interval '23 hours'
        AND (j.leased_at IS NULL OR j.leased_at<=now()-interval '5 minutes')
        AND EXISTS (
          SELECT FROM private.nmi_webhook_inbox w WHERE w.attempt_id=a.id AND w.provider_mode='live'
            AND w.event_id ~ '^[A-Za-z0-9_-]{1,100}$' AND w.operation='sale' AND w.outcome='paid'
            AND w.reference=a.reference AND w.provider_transaction_id=a.provider_transaction_id
            AND w.amount_cents=9900 AND w.currency='CAD' AND w.failure_code IS NULL
        )
        AND NOT EXISTS (SELECT FROM private.nmi_payment_attempts r
                        WHERE r.original_attempt_id=a.id AND r.status<>'failed')
      ORDER BY j.created_at,j.id LIMIT 1 FOR UPDATE OF j SKIP LOCKED
    )
    UPDATE private.coaching_receipt_jobs j
    SET tries=j.tries+1,lease_id=gen_random_uuid(),leased_at=now()
    FROM eligible e WHERE j.id=e.id
    RETURNING jsonb_build_object('id',j.id,'lease',j.lease_id,'provider_mode','live','currency','CAD',
      'amount_cents',9900,'payer_email',e.payer_email,
      'kind',CASE e.purpose WHEN 'membership_start' THEN 'membership' ELSE 'renewal' END) INTO result;
    RETURN result;
  END
  $command$;
  REVOKE ALL ON FUNCTION public.coaching_receipt_command(text,jsonb) FROM PUBLIC,anon,authenticated;
  GRANT EXECUTE ON FUNCTION public.coaching_receipt_command(text,jsonb) TO service_role;
END
$migration$;
