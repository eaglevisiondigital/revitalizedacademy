-- Decide whether the legacy Authorize.Net scheduled worker can skip its claim
-- and provider calls. Evaluate one snapshot without taking queue reservations.
BEGIN;

CREATE FUNCTION public.payment_authorize_net_worker_can_idle(p_expected_mode text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM private.payment_configuration cfg
    WHERE cfg.singleton AND cfg.enabled
      AND cfg.provider_mode = p_expected_mode AND NOT cfg.canadian_currency_verified
      AND 2 = (
        SELECT count(*) FROM public.payment_merchant_routes
        WHERE route_key IN ('CA_AUTHORIZE_NET', 'US_AUTHORIZE_NET')
          AND provider_code = 'authorize_net' AND NOT payment_enabled
          AND configuration_state IN ('disabled', 'credentials_required')
      )
      -- The worker's webhook and receipt commands are shared across modes.
      -- Exhausted retries still require review until resolved or cancelled.
      AND NOT EXISTS (
        SELECT 1 FROM private.payment_webhook_inbox WHERE processed_at IS NULL
      )
      AND NOT EXISTS (
        SELECT 1 FROM private.payment_receipt_outbox
        WHERE sent_at IS NULL AND cancelled_at IS NULL
      )
      -- transaction_due and recurring_ready do not filter by merchant route.
      -- Include work that will become eligible when a short claim expires.
      AND NOT EXISTS (
        SELECT 1 FROM private.payment_provider_transactions
        WHERE provider_mode = cfg.provider_mode AND status IN ('pending', 'authorized', 'paid')
      )
      AND NOT EXISTS (
        SELECT 1 FROM private.payment_requests r
        WHERE r.provider_mode = cfg.provider_mode AND (
          (r.plan = 'monthly' AND r.recurring_state = 'profile_ready' AND r.payment_profile_id IS NOT NULL)
          OR (
            r.merchant_route IN ('CA_AUTHORIZE_NET', 'US_AUTHORIZE_NET') AND (
              r.status IN ('authorized', 'paid', 'past_due', 'review')
              OR (r.status = 'pending' AND (r.expires_at IS NULL OR r.expires_at > now() OR r.consent_at IS NOT NULL))
              OR r.recurring_state IN ('profile_processing', 'subscription_processing', 'active', 'attention')
              OR (r.plan = 'monthly' AND r.recurring_state = 'profile_ready')
              OR EXISTS (
                SELECT 1 FROM private.payment_installments i WHERE i.request_id = r.id AND (
                  i.status IN ('processing', 'authorized', 'paid', 'past_due', 'review')
                  OR (i.status = 'pending' AND r.plan = 'installments' AND r.consent_at IS NOT NULL AND r.payment_profile_id IS NOT NULL)
                  OR EXISTS (
                    SELECT 1 FROM private.payment_attempts a
                    WHERE a.installment_id = i.id AND a.status IN ('processing', 'pending', 'authorized', 'paid', 'review')
                  )
                )
              )
            )
          )
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.payment_authorize_net_worker_can_idle(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payment_authorize_net_worker_can_idle(text) TO service_role;

COMMIT;
