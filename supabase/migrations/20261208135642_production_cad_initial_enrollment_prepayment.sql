-- Preserve the CAD monthly enrollment and give its first checkout one prepaid option.
-- The request and enrollment retain the monthly price. Only the first installment
-- can reserve the full commitment amount for the exact CAD NMI plan.
-- Existing sandbox enrollments retain their checkout behavior. This migration
-- leaves payment switches, merchant configuration, and catalog pricing untouched.
BEGIN;

ALTER TABLE private.payment_requests
  ADD COLUMN IF NOT EXISTS initial_billing_months smallint NOT NULL DEFAULT 1,
  DROP CONSTRAINT IF EXISTS payment_requests_initial_billing_months;

ALTER TABLE private.payment_requests
  ADD CONSTRAINT payment_requests_initial_billing_months CHECK (
    initial_billing_months=1 OR (
      initial_billing_months=3 AND country='CA' AND currency='CAD' AND merchant_route='CA_NMI'
      AND provider_mode IN ('live','sandbox') AND product='program_plan' AND plan='monthly'
      AND plan_code IS NOT DISTINCT FROM 'holistic_foundations_3_month'
      AND activation_id IS NOT NULL AND total_cents=8900
      AND minimum_commitment_months IS NOT DISTINCT FROM 3
      AND minimum_contract_amount_cents IS NOT DISTINCT FROM 26700
    )
  );

CREATE OR REPLACE FUNCTION private.nmi_initial_prepayment_available(r private.payment_requests)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT coalesce(
    r.country='CA' AND r.currency='CAD' AND r.merchant_route='CA_NMI'
    AND r.provider_mode IN ('live','sandbox') AND r.product='program_plan' AND r.plan='monthly'
    AND r.plan_code='holistic_foundations_3_month' AND r.activation_id IS NOT NULL
    AND r.total_cents=8900 AND r.minimum_commitment_months=3
    AND r.minimum_contract_amount_cents=26700,
    false
  );
$$;
REVOKE ALL ON FUNCTION private.nmi_initial_prepayment_available(private.payment_requests)
  FROM PUBLIC,anon,authenticated,service_role;

-- Match the activation's original monthly price before checking the net first payment.
-- A partial refund of a prepayment must never satisfy the original monthly amount.
CREATE OR REPLACE FUNCTION private.enrollment_initial_payment_balance(a public.journey_enrollment_activations)
RETURNS TABLE (net_cents bigint, required_cents int)
LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT balance.net_cents,
    CASE WHEN r.initial_billing_months=1 THEN a.amount_cents
      WHEN EXISTS (
        SELECT 1 FROM private.payment_installments i
        JOIN private.nmi_payment_ledger l ON l.installment_id=i.id AND l.payment_request_id=r.id
        WHERE i.request_id=r.id AND i.number=1 AND i.amount_cents=r.minimum_contract_amount_cents
          AND l.contact_id=r.contact_id AND l.currency=r.currency AND l.provider_mode=r.provider_mode
          AND l.signed_amount_cents=i.amount_cents
      ) THEN r.minimum_contract_amount_cents
    END
  FROM private.payment_requests r
  JOIN private.payment_configuration cfg ON cfg.singleton AND cfg.provider_mode=r.provider_mode
  CROSS JOIN LATERAL private.payment_invoice_ledger(r) balance
  WHERE r.activation_id=a.id
    AND r.contact_id=a.contact_id AND r.currency=a.currency AND r.market_code=a.market_code
    AND r.product='program_plan' AND r.plan_code=a.plan_code AND r.plan_price_id=a.plan_price_id
    AND r.total_cents=a.amount_cents
  ORDER BY balance.net_cents DESC, r.initial_billing_months DESC
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION private.enrollment_initial_payment_balance(public.journey_enrollment_activations)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.enrollment_initial_net_paid(a public.journey_enrollment_activations)
RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce((SELECT net_cents FROM private.enrollment_initial_payment_balance(a)),0);
$$;

CREATE OR REPLACE FUNCTION private.enrollment_payment_satisfied(a public.journey_enrollment_activations)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce((
    SELECT a.amount_cents>0 AND net_cents=required_cents
    FROM private.enrollment_initial_payment_balance(a)
  ),false);
$$;

CREATE OR REPLACE FUNCTION public.nmi_checkout_command(p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  request private.payment_requests;
  contact public.contacts;
  recurring private.nmi_enrollment_billing;
  is_recurring boolean;
  region text;
  checkout jsonb;
  selected_option text:=p_data->>'enrollment_payment_option';
  offered boolean;
  initial_due boolean;
BEGIN
  SELECT * INTO request FROM private.payment_requests WHERE token_hash=p_data->>'token_hash' FOR UPDATE;
  IF request.product='program_plan' THEN
    SELECT * INTO contact FROM public.contacts WHERE id=request.contact_id;
    IF request.country='CA' THEN region:=private.coaching_province(contact.state); END IF;
    IF lower(contact.email) IS DISTINCT FROM lower(request.payer_email)
      OR private.normalized_contact_market(contact.country) IS DISTINCT FROM request.country
      OR (request.country='CA' AND coalesce(region,'QC')='QC')
      OR NOT EXISTS (
        SELECT 1 FROM public.journey_enrollment_activations a
        JOIN public.client_memberships m ON m.activation_id=a.id AND m.primary_contact_id=a.contact_id
        JOIN public.client_access ca ON ca.membership_id=m.id AND ca.contact_id=a.contact_id
        JOIN private.payment_configuration cfg ON cfg.singleton AND cfg.enabled AND cfg.provider_mode=request.provider_mode
        WHERE a.id=request.activation_id AND a.contact_id=request.contact_id AND a.currency=request.currency
          AND a.plan_price_id=request.plan_price_id AND a.amount_cents=request.total_cents
          AND m.status NOT IN ('cancelled','completed') AND ca.status NOT IN ('inactive','suspended')
      )
    THEN RAISE EXCEPTION 'link_unavailable'; END IF;
  END IF;

  is_recurring:=request.product='program_plan' AND request.plan='monthly'
    AND request.merchant_route IN ('CA_NMI','US_NMI');
  IF is_recurring THEN
    IF p_data->'recurring_consent' IS DISTINCT FROM 'true'::jsonb
      OR p_data->>'consent_version' IS DISTINCT FROM 'payments-v1'
    THEN RAISE EXCEPTION 'consent_required'; END IF;
    SELECT * INTO recurring FROM private.nmi_enrollment_billing WHERE payment_request_id=request.id FOR UPDATE;
    IF recurring.status='payment_method_required'
      AND NOT private.nmi_enrollment_payer(request,(p_data->>'actor_id')::uuid)
    THEN RAISE EXCEPTION 'verified_sign_in_required'; END IF;
    IF recurring.status IN ('processing','review','hold') THEN RAISE EXCEPTION 'payment_processing'; END IF;
    IF recurring.status IN ('active','cancelled') THEN RAISE EXCEPTION 'subscription_managed'; END IF;
  END IF;

  offered:=private.nmi_initial_prepayment_available(request);
  initial_due:=offered AND EXISTS (
    SELECT 1 FROM private.payment_installments
    WHERE request_id=request.id AND number=1 AND status NOT IN ('paid','settled','refunded','voided')
  );
  IF p_data ? 'enrollment_payment_option' AND (
    selected_option IS NULL OR selected_option NOT IN ('monthly','prepaid')
  ) THEN RAISE EXCEPTION 'enrollment_payment_option_unavailable'; END IF;

  IF initial_due THEN
    IF selected_option IS NULL THEN
      selected_option:=CASE WHEN request.initial_billing_months=3 THEN 'prepaid' ELSE 'monthly' END;
    END IF;
    IF request.consent_at IS NOT NULL AND (selected_option='prepaid') IS DISTINCT FROM
      (request.initial_billing_months=3)
    THEN RAISE EXCEPTION 'enrollment_payment_option_locked'; END IF;

    IF p_action='claim' AND request.consent_at IS NULL AND selected_option='prepaid' THEN
      UPDATE private.payment_installments
      SET amount_cents=request.minimum_contract_amount_cents
      WHERE request_id=request.id AND number=1 AND amount_cents=request.total_cents AND status='pending';
      IF NOT FOUND THEN RAISE EXCEPTION 'enrollment_payment_option_unavailable'; END IF;
      UPDATE private.payment_requests SET initial_billing_months=3 WHERE id=request.id;
    END IF;
  ELSIF NOT offered AND selected_option='prepaid' THEN
    RAISE EXCEPTION 'enrollment_payment_option_unavailable';
  END IF;

  checkout:=private.nmi_checkout_link_command(p_action,p_data);
  IF initial_due THEN
    checkout:=checkout||jsonb_build_object('enrollment_payment_option',selected_option);
    IF p_action='context' AND request.consent_at IS NULL AND selected_option='prepaid' THEN
      checkout:=checkout||jsonb_build_object('amount_cents',request.minimum_contract_amount_cents);
    END IF;
  END IF;
  IF is_recurring AND p_action='claim' THEN
    INSERT INTO private.nmi_enrollment_billing(payment_request_id,status,current_attempt_id,current_card_tokenized)
      VALUES(request.id,'processing',(checkout#>>'{attempt,id}')::uuid,true)
    ON CONFLICT(payment_request_id) DO UPDATE
      SET status='processing',consent_at=now(),current_attempt_id=excluded.current_attempt_id,current_card_tokenized=true;
    UPDATE private.payment_requests SET recurring_state='subscription_processing' WHERE id=request.id;
  END IF;
  RETURN checkout||jsonb_build_object('product',request.product,'plan',request.plan,'country',request.country,'region',region);
END;
$$;

CREATE OR REPLACE FUNCTION private.nmi_enrollment_recurring_outcome() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
DECLARE
  request private.payment_requests;
  recurring private.nmi_enrollment_billing;
  installment private.payment_installments;
  paid_at timestamptz;
  anchor_at timestamptz;
  anchor_number integer;
  next_due timestamptz;
BEGIN
  SELECT * INTO request FROM private.payment_requests
  WHERE id=NEW.payment_request_id AND plan='monthly' AND merchant_route IN ('CA_NMI','US_NMI') FOR UPDATE;
  IF NOT FOUND THEN RETURN NEW; END IF;
  SELECT * INTO recurring FROM private.nmi_enrollment_billing WHERE payment_request_id=request.id FOR UPDATE;
  IF NOT FOUND THEN RETURN NEW; END IF;

  -- A charge already sent can still settle after autopay stops. Keep its ledger
  -- outcome while leaving the schedule stopped and the billing credential cleared.
  IF recurring.status IN ('cancelled','hold') THEN
    IF recurring.current_attempt_id=NEW.id AND NEW.status IN ('succeeded','failed') THEN
      UPDATE private.nmi_enrollment_billing SET current_attempt_id=NULL,current_card_tokenized=false
      WHERE payment_request_id=request.id;
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.original_attempt_id IS NOT NULL THEN
    IF NEW.status='succeeded' THEN
      UPDATE private.nmi_enrollment_billing SET status='hold' WHERE payment_request_id=request.id;
      UPDATE private.payment_requests SET recurring_state='attention',next_subscription_due_at=NULL WHERE id=request.id;
    END IF;
    RETURN NEW;
  END IF;

  IF recurring.current_attempt_id IS DISTINCT FROM NEW.id THEN RETURN NEW; END IF;
  IF NEW.status='review' OR (NEW.status='succeeded' AND recurring.current_card_tokenized AND NEW.vault_id IS NULL) THEN
    UPDATE private.nmi_enrollment_billing SET status='review' WHERE payment_request_id=request.id;
    UPDATE private.payment_requests SET recurring_state='attention' WHERE id=request.id;
  ELSIF NEW.status='failed' THEN
    UPDATE private.nmi_enrollment_billing SET status='payment_method_required',current_attempt_id=NULL,current_card_tokenized=false
    WHERE payment_request_id=request.id;
    UPDATE private.payment_requests SET recurring_state='payment_method_required' WHERE id=request.id;
  ELSIF NEW.status='succeeded' THEN
    SELECT * INTO STRICT installment FROM private.payment_installments
    WHERE id=NEW.installment_id AND request_id=request.id;
    paid_at:=coalesce(NEW.occurred_at,now());
    anchor_at:=coalesce(recurring.billing_anchor_at,paid_at);
    anchor_number:=coalesce(recurring.billing_anchor_number,installment.number);
    -- Adding coverage to the original anchor preserves month-end handling.
    next_due:=anchor_at+make_interval(months=>installment.number-anchor_number+
      CASE WHEN anchor_number=1 THEN request.initial_billing_months ELSE 1 END);
    IF next_due<=greatest(paid_at,now()) THEN
      anchor_at:=greatest(paid_at,now());
      anchor_number:=installment.number;
      next_due:=anchor_at+make_interval(months=>
        CASE WHEN installment.number=1 THEN request.initial_billing_months ELSE 1 END);
    END IF;

    INSERT INTO private.payment_installments(request_id,number,amount_cents,due_at)
    VALUES(request.id,installment.number+1,request.total_cents,next_due);
    UPDATE private.nmi_enrollment_billing SET
      status='active',current_attempt_id=NULL,current_card_tokenized=false,
      billing_anchor_at=anchor_at,billing_anchor_number=anchor_number,
      vault_id=coalesce(NEW.vault_id,recurring.vault_id),
      initial_transaction_id=CASE WHEN recurring.current_card_tokenized
        THEN NEW.provider_transaction_id ELSE recurring.initial_transaction_id END
    WHERE payment_request_id=request.id;
    UPDATE private.payment_requests SET recurring_state='active',next_subscription_due_at=next_due WHERE id=request.id;
  END IF;
  RETURN NEW;
END;
$$;

create or replace function private.payment_request_summary(p_request uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('description',r.description,'payer_name',r.payer_name,'product',r.product,'plan_code',r.plan_code,'plan_price_id',r.plan_price_id,
 'market_code',r.market_code,'merchant_route',r.merchant_route,'minimum_commitment_months',r.minimum_commitment_months,'coverage_months',r.coverage_months,
 'minimum_contract_amount_cents',r.minimum_contract_amount_cents,'post_commitment_behavior',r.post_commitment_behavior,'currency',r.currency,'provider_mode',r.provider_mode,
 'plan',r.plan,'status',r.status,'contract_total_cents',case when r.plan<>'monthly' then r.total_cents end,
 'monthly_amount_cents',case when r.plan='monthly' then r.total_cents end,'recurring_state',r.recurring_state,
 'paid_cents',coalesce((select sum(p.amount_cents) from public.payment_records p where p.payment_request_id=r.id and p.status='recorded' and p.transaction_type='payment'),0)
  +coalesce((select sum(p.signed_amount_cents) from private.nmi_payment_ledger p where p.payment_request_id=r.id),0),
 'scheduled_cents',case when r.plan='monthly' and r.recurring_state='active' then r.total_cents else coalesce((select sum(i.amount_cents) from private.payment_installments i where i.request_id=r.id and i.status in ('pending','past_due','failed')),0) end,
 'next_due_at',coalesce((select min(i.due_at) from private.payment_installments i where i.request_id=r.id and i.status in ('pending','past_due','failed')),r.next_subscription_due_at),
 'schedule',coalesce((select jsonb_agg(jsonb_build_object('number',i.number,'amount_cents',i.amount_cents,'due_at',i.due_at,'status',i.status,'paid_at',i.paid_at,'failed_at',i.failed_at) order by i.number) from private.payment_installments i where i.request_id=r.id),'[]'::jsonb),
 'event_date_label',case when r.product='webinar' then c.webinar_event_date_label end,
 'checkout_disclosure',case when r.product='webinar' then c.webinar_checkout_disclosure end,
 'terms_url',c.terms_url,'refund_url',c.refund_url)
 || CASE WHEN private.nmi_initial_prepayment_available(r) THEN jsonb_build_object(
   'enrollment_payment_options',jsonb_build_object(
     'monthly',jsonb_build_object('initial_amount_cents',r.total_cents,'prepaid_months',1),
     'prepaid',jsonb_build_object('initial_amount_cents',r.minimum_contract_amount_cents,'prepaid_months',3)),
   'enrollment_payment_option',CASE WHEN r.initial_billing_months=3 THEN 'prepaid' ELSE 'monthly' END,
   'enrollment_payment_option_locked',r.consent_at IS NOT NULL
 ) ELSE '{}'::jsonb END
 from private.payment_requests r cross join private.payment_configuration c where r.id=p_request;
$$;

COMMIT;
