BEGIN;

-- The generic staff RPC always chooses a retired route. The service-only
-- enrollment RPC resolves the approved plan and market independently.
DO $guard$
BEGIN
  IF to_regprocedure('public.staff_create_payment_request(uuid,jsonb,text,uuid)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.staff_create_payment_request(uuid,jsonb,text,uuid)
      FROM PUBLIC, anon, authenticated, service_role;
  ELSIF EXISTS (SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='staff_create_payment_request') THEN
    RAISE EXCEPTION 'Unexpected staff payment request signature';
  END IF;
END;
$guard$;

-- Cover server-side invoice creation and old webinar links, too. Leave
-- historical requests, refunds and ledger reconciliation available.
CREATE FUNCTION private.reject_retired_payment_route()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'payments_unavailable';
END;
$$;
REVOKE ALL ON FUNCTION private.reject_retired_payment_route() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER require_nmi_payment_route
  BEFORE INSERT OR UPDATE OF merchant_route ON private.payment_requests
  FOR EACH ROW WHEN (NEW.merchant_route NOT IN ('CA_NMI', 'US_NMI'))
  EXECUTE FUNCTION private.reject_retired_payment_route();

-- Only the retired hosted form and profile worker use this table.
-- NMI uses its own attempts and ledger.
CREATE TRIGGER reject_retired_payment_attempt
  BEFORE INSERT ON private.payment_attempts
  FOR EACH ROW EXECUTE FUNCTION private.reject_retired_payment_route();

-- A future-dated hosted checkout can save consent or claim a profile
-- without creating an attempt. Still permit reversal and history updates.
CREATE TRIGGER reject_retired_payment_setup
  BEFORE UPDATE OF consent_at, recurring_state ON private.payment_requests
  FOR EACH ROW WHEN (
    NEW.merchant_route NOT IN ('CA_NMI', 'US_NMI') AND
    (NEW.consent_at IS DISTINCT FROM OLD.consent_at OR
      (NEW.recurring_state IS DISTINCT FROM OLD.recurring_state AND
       NEW.recurring_state IN ('profile_processing','profile_ready','subscription_processing','active')))
  )
  EXECUTE FUNCTION private.reject_retired_payment_route();

-- The subscription RPC omits the optional provider on normal plan edits.
-- Reject new non-NMI assignments without rewriting existing links or IDs.
CREATE TRIGGER restrict_subscription_provider_insert
  BEFORE INSERT ON public.membership_subscriptions
  FOR EACH ROW WHEN (lower(NEW.provider) <> 'nmi')
  EXECUTE FUNCTION private.reject_retired_payment_route();
CREATE TRIGGER restrict_subscription_provider_update
  BEFORE UPDATE OF provider ON public.membership_subscriptions
  FOR EACH ROW WHEN (NEW.provider IS DISTINCT FROM OLD.provider AND lower(NEW.provider) <> 'nmi')
  EXECUTE FUNCTION private.reject_retired_payment_route();

-- Catalog route keys are historical price identifiers. Keep them in the
-- private eligibility checks and signed snapshots, out of portal responses.
CREATE FUNCTION private.portal_payment_terms(terms jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE STRICT SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF terms->>'merchant_route' NOT IN ('CA_NMI','US_NMI') THEN
    terms := jsonb_set(terms, '{merchant_route}', 'null');
  END IF;
  IF terms#>>'{enrollment_plan,merchant_route}' NOT IN ('CA_NMI','US_NMI') THEN
    terms := jsonb_set(terms, '{enrollment_plan,merchant_route}', 'null');
  END IF;
  IF jsonb_typeof(terms->'plans') = 'array' THEN
    SELECT jsonb_set(terms, '{plans}', coalesce(jsonb_agg(
      private.portal_payment_terms(plan) ORDER BY pos), '[]'))
    INTO terms FROM jsonb_array_elements(terms->'plans') WITH ORDINALITY AS items(plan,pos);
  END IF;
  RETURN terms;
END;
$$;
REVOKE ALL ON FUNCTION private.portal_payment_terms(jsonb) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION private.portal_payment_terms(jsonb) TO authenticated;

-- Preserve the existing invoker wrappers and their authorization checks.
CREATE OR REPLACE FUNCTION public.production_client_plan_options(p_contact_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.portal_payment_terms(private.production_client_plan_options(p_contact_id))
$$;
CREATE OR REPLACE FUNCTION public.preview_enrollment_plans(p_contact_id uuid,p_country text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.portal_payment_terms(private.preview_enrollment_plans(p_contact_id,p_country))
$$;
DO $guard$
BEGIN
  IF to_regprocedure('private.production_client_enrollment_state(uuid)') IS NULL
     AND to_regprocedure('private.beta_client_enrollment_state(uuid)') IS NOT NULL
     AND to_regprocedure('public.production_client_enrollment_state(uuid)') IS NOT NULL
     AND NOT EXISTS (SELECT FROM pg_proc WHERE proname='save_production_client_plan_intent') THEN
    -- Legacy TEST uses a distinct owner-gated beta state RPC and has no intent RPC.
    -- Preserve that implementation and never install wrappers with missing callees.
    NULL;
  ELSE
    CREATE OR REPLACE FUNCTION public.production_client_enrollment_state(p_contact_id uuid)
    RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
      SELECT private.portal_payment_terms(private.production_client_enrollment_state(p_contact_id))
    $$;
    CREATE OR REPLACE FUNCTION public.save_production_client_plan_intent(p_contact_id uuid,p_plan_code text)
    RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
      SELECT private.portal_payment_terms(private.save_production_client_plan_intent(p_contact_id,p_plan_code))
    $$;
  END IF;
END;
$guard$;

CREATE OR REPLACE FUNCTION public.record_external_enrollment_deposit(p_contact_id uuid,p_activation_id uuid,
  p_plan_code text,p_deposit_cents integer,p_frequency text,p_installment_count integer,p_first_due_date date,
  p_threshold_cents integer DEFAULT NULL,p_deposit_frequency text DEFAULT NULL,
  p_deposit_installment_count integer DEFAULT 0,p_deposit_first_due_date date DEFAULT NULL,
  p_expected_total_cents integer DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.portal_payment_terms(private.record_external_enrollment_deposit(p_contact_id,p_activation_id,p_plan_code,p_deposit_cents,
    p_frequency,p_installment_count,p_first_due_date,p_threshold_cents,p_deposit_frequency,
    p_deposit_installment_count,p_deposit_first_due_date,p_expected_total_cents))
$$;
CREATE OR REPLACE FUNCTION public.record_external_enrollment_receipt(p_contact_id uuid,p_activation_id uuid,
  p_received_cents integer,p_receipt_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.portal_payment_terms(private.record_external_enrollment_receipt(p_contact_id,p_activation_id,p_received_cents,p_receipt_id))
$$;

-- The staff invoice view owns the status and actions for invoice-backed requests.
create or replace function public.staff_list_payment_requests(p_contact uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_manage_payment_contact(p_contact, false) then raise exception 'Not authorized'; end if;
  return coalesce((
    select jsonb_agg(private.portal_payment_terms(private.payment_request_summary(r.id)) || jsonb_build_object(
      'id', r.id, 'created_at', r.created_at, 'sales_rep', r.sales_rep,
      'referral_source', r.referral_source, 'campaign_source', r.campaign_source
    ) order by r.created_at desc)
    from private.payment_requests r where r.contact_id = p_contact
      and not exists (select 1 from private.payment_invoices i where i.payment_request_id = r.id)
  ), '[]'::jsonb);
end;
$$;

COMMIT;
