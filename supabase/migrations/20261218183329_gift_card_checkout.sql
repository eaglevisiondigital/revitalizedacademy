-- TEST only. A payment installment retains its full contractual amount.
-- Only its NMI attempt is net of an atomically reserved gift. An uncertain
-- provider response keeps the reservation until reconciliation.
BEGIN;

CREATE TABLE private.gift_card_payments (
  installment_id uuid PRIMARY KEY REFERENCES private.payment_installments(id),
  payment_request_id uuid NOT NULL REFERENCES private.payment_requests(id),
  reference_type text NOT NULL CHECK (reference_type IN ('enrollment','invoice')),
  reference_id uuid NOT NULL,
  attempt_id uuid UNIQUE REFERENCES private.nmi_payment_attempts(id),
  applied_cents integer NOT NULL CHECK (applied_cents>0),
  balance_after_cents integer CHECK (balance_after_cents>=0),
  paid_at timestamptz,
  CHECK ((paid_at IS NULL)=(balance_after_cents IS NULL))
);
CREATE INDEX gift_card_payments_request ON private.gift_card_payments(payment_request_id);
ALTER TABLE private.gift_card_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.gift_card_payments FROM PUBLIC,anon,authenticated,service_role;

-- Keep the existing amount/market check. Reduce a new sale only for a hold
-- created in this transaction. A reversal can never include the gift amount.
create or replace function private.nmi_claim_attempt(
  p_contact uuid,p_request uuid,p_installment uuid,p_membership uuid,p_purpose text,p_provider_mode text,p_currency text,
  p_amount_cents int,p_original uuid default null,p_membership_cycle int default null
) returns private.nmi_payment_attempts language plpgsql security definer set search_path='' as $$
declare attempt private.nmi_payment_attempts; gift private.gift_card_payments;
begin
  if p_request is not null and p_provider_mode='sandbox' then
    select * into gift from private.gift_card_payments
    where installment_id=p_installment and payment_request_id=p_request;
  end if;
  if p_request is not null and not exists (
    select 1 from private.payment_requests r join private.payment_installments i on i.request_id=r.id
    where r.id=p_request and i.id=p_installment and r.contact_id=p_contact and r.provider_mode=p_provider_mode
      and r.currency=p_currency and (
        (gift.installment_id is null and i.amount_cents=p_amount_cents) or
        (p_purpose='sale' and gift.attempt_id is null and gift.paid_at is null and i.amount_cents=p_amount_cents) or
        (p_purpose in ('refund','void') and gift.attempt_id=p_original and gift.paid_at is not null
          and i.amount_cents-gift.applied_cents=p_amount_cents)
      )
      and r.merchant_route=case p_currency when 'CAD' then 'CA_NMI' when 'USD' then 'US_NMI' end
  ) then raise exception 'transaction_mismatch'; end if;

  if p_purpose='sale' and gift.installment_id is not null then
    p_amount_cents:=p_amount_cents-gift.applied_cents;
  end if;
  insert into private.nmi_payment_attempts(contact_id,payment_request_id,installment_id,membership_id,membership_cycle,purpose,
    provider_mode,currency,amount_cents,original_attempt_id)
  values(p_contact,p_request,p_installment,p_membership,p_membership_cycle,p_purpose,p_provider_mode,p_currency,p_amount_cents,p_original)
  on conflict do nothing returning * into attempt;
  if attempt.id is null then raise exception 'payment_processing'; end if;
  return attempt;
end;
$$;

-- The same trigger receives synchronous outcomes and signed webhook updates.
-- nmi_project_payment_outcome runs first, zz_enrollment_lifecycle runs last.
CREATE FUNCTION private.settle_gift_card_attempt() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  gift private.gift_card_payments;
  result jsonb;
BEGIN
  SELECT * INTO gift FROM private.gift_card_payments
  WHERE attempt_id=NEW.id AND paid_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN NEW; END IF;
  result:=private.gift_card_settle(gift.reference_type,gift.reference_id,NEW.status='succeeded',gift.installment_id);
  IF NEW.status='failed' THEN
    DELETE FROM private.gift_card_payments WHERE installment_id=gift.installment_id;
  ELSE
    IF (result->>'applied_cents')::int IS DISTINCT FROM gift.applied_cents THEN
      RAISE EXCEPTION 'transaction_mismatch';
    END IF;
    UPDATE private.gift_card_payments
    SET paid_at=NEW.occurred_at,balance_after_cents=(result->>'balance_after_cents')::int
    WHERE installment_id=gift.installment_id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.settle_gift_card_attempt() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER nmi_settle_gift_card AFTER UPDATE OF status ON private.nmi_payment_attempts
  FOR EACH ROW WHEN (NEW.provider_mode='sandbox' AND NEW.purpose='sale'
    AND NEW.status IN ('succeeded','failed') AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION private.settle_gift_card_attempt();

-- The billing preview also permits external receipts. Never infer a credit
-- from an edited installment. Verify recorded receipts when that ledger exists.
CREATE FUNCTION private.gift_invoice_external_cents(p_request_id uuid)
RETURNS bigint LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE
  amount bigint;
BEGIN
  IF to_regclass('private.payment_invoice_external_payments') IS NULL THEN RETURN 0; END IF;
  SELECT sum(p.amount_cents) INTO amount FROM private.payment_invoice_external_payments p
  JOIN private.payment_invoices v ON v.id=p.invoice_id WHERE v.payment_request_id=p_request_id;
  RETURN coalesce(amount,0);
END;
$$;
REVOKE ALL ON FUNCTION private.gift_invoice_external_cents(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Keep the existing staff reconciliation and first-obligation gates. Add only
-- a settled tender tied to this exact installment, never a held amount.
ALTER FUNCTION private.payment_invoice_ledger(private.payment_requests) RENAME TO payment_invoice_card_ledger;
CREATE FUNCTION private.payment_invoice_ledger(r private.payment_requests)
RETURNS TABLE (net_cents bigint,entry_id uuid,attempt_id uuid)
LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT card.net_cents+coalesce(gift.applied_cents,0)+
      CASE WHEN gift.reference_type='invoice' THEN private.gift_invoice_external_cents(r.id) ELSE 0 END,
    CASE WHEN gift.installment_id IS NULL THEN card.entry_id
      WHEN card.net_cents+gift.applied_cents=i.amount_cents THEN gift.installment_id END,
    CASE WHEN gift.installment_id IS NULL THEN card.attempt_id ELSE gift.attempt_id END
  FROM private.payment_invoice_card_ledger(r) card
  LEFT JOIN private.payment_installments i ON i.request_id=r.id AND i.number=1
  LEFT JOIN private.gift_card_payments gift ON gift.payment_request_id=r.id AND gift.installment_id=i.id
    AND gift.paid_at IS NOT NULL AND r.provider_mode='sandbox' AND r.merchant_route IN ('CA_NMI','US_NMI');
$$;
REVOKE ALL ON FUNCTION private.payment_invoice_ledger(private.payment_requests) FROM PUBLIC,anon,authenticated,service_role;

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
      ) OR EXISTS (
        SELECT 1 FROM private.payment_installments i
        JOIN private.gift_card_payments g ON g.installment_id=i.id AND g.payment_request_id=r.id
        WHERE r.provider_mode='sandbox' AND i.request_id=r.id AND i.number=1
          AND i.amount_cents=r.minimum_contract_amount_cents AND g.paid_at IS NOT NULL
          AND balance.net_cents=i.amount_cents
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

-- Installed NMI enrollment schedules recur monthly, including after an
-- optional prepaid first term. Do not shorten an explicitly different cadence.
CREATE FUNCTION private.gift_card_schedule_supported(r private.payment_requests)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT r.plan='one_time' OR (r.plan='monthly' AND r.product='program_plan' AND EXISTS (
    SELECT 1 FROM public.journey_enrollment_activations a
    WHERE a.id=r.activation_id AND a.billing_cadence='monthly'
      AND coalesce(a.metadata#>>'{enrollment_plan,billing_interval_months}','1')='1'
  ));
$$;
REVOKE ALL ON FUNCTION private.gift_card_schedule_supported(private.payment_requests)
  FROM PUBLIC,anon,authenticated,service_role;

ALTER FUNCTION private.payment_request_summary(uuid) RENAME TO payment_request_card_summary;
CREATE FUNCTION private.payment_request_summary(p_request uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT base.summary || CASE WHEN r.provider_mode='sandbox' AND r.product IN ('program_plan','custom','coaching')
    AND r.merchant_route IN ('CA_NMI','US_NMI') THEN
      -- The billing preview's own handler adds external receipts from
      -- public_details. Keep those out of the shared SQL paid amount.
      jsonb_build_object('gift_card_eligible',private.gift_card_schedule_supported(r),
        'paid_cents',(base.summary->>'paid_cents')::bigint+coalesce(g.total,0))
      || CASE WHEN r.product='custom' AND r.merchant_route='CA_NMI'
        AND to_regclass('private.payment_invoice_external_payments') IS NOT NULL
        THEN jsonb_build_object('gift_card_invoice_details',true) ELSE '{}'::jsonb END
      || CASE WHEN g.applied_cents IS NOT NULL THEN jsonb_build_object('gift_card',jsonb_build_object(
        'applied_cents',g.applied_cents,'balance_after_cents',g.balance_after_cents,'due_cents',g.due_cents))
      ELSE '{}'::jsonb END
    ELSE '{}'::jsonb END
  FROM private.payment_requests r
  CROSS JOIN LATERAL (SELECT private.payment_request_card_summary(r.id) AS summary) base
  LEFT JOIN LATERAL (
    SELECT sum(g.applied_cents) OVER () AS total,g.applied_cents,g.balance_after_cents,
      i.amount_cents-g.applied_cents AS due_cents
    FROM private.payment_installments i LEFT JOIN private.gift_card_payments g
      ON g.installment_id=i.id AND g.payment_request_id=i.request_id AND g.paid_at IS NOT NULL
    WHERE i.request_id=r.id AND i.status IN ('paid','settled','refunded','voided')
    ORDER BY i.number DESC LIMIT 1
  ) g ON true
  WHERE r.id=p_request;
$$;
REVOKE ALL ON FUNCTION private.payment_request_summary(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- A fully covered installment has no fabricated NMI transaction or vault.
-- Renewals stay at the contractual price and require a future payment method.
CREATE FUNCTION private.complete_gift_installment(r private.payment_requests,i private.payment_installments)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
DECLARE
  gift private.gift_card_payments;
  result jsonb;
  next_due timestamptz;
  anchor timestamptz;
  anchor_number int;
BEGIN
  SELECT * INTO STRICT gift FROM private.gift_card_payments
  WHERE installment_id=i.id AND payment_request_id=r.id AND attempt_id IS NULL
    AND paid_at IS NULL AND applied_cents=i.amount_cents;
  result:=private.gift_card_settle(gift.reference_type,gift.reference_id,true,i.id);
  IF (result->>'applied_cents')::int IS DISTINCT FROM i.amount_cents THEN
    RAISE EXCEPTION 'transaction_mismatch';
  END IF;
  UPDATE private.payment_installments SET status='paid',paid_at=now() WHERE id=i.id;
  UPDATE private.payment_requests SET status='paid',consent_at=now(),consent_version='payments-v1' WHERE id=r.id;
  IF r.plan='monthly' THEN
    SELECT billing_anchor_at,billing_anchor_number INTO anchor,anchor_number
    FROM private.nmi_enrollment_billing WHERE payment_request_id=r.id;
    anchor:=coalesce(anchor,now());
    anchor_number:=coalesce(anchor_number,i.number);
    next_due:=anchor+make_interval(months=>i.number-anchor_number+
      CASE WHEN anchor_number=1 THEN r.initial_billing_months ELSE 1 END);
    IF next_due<=now() THEN
      anchor:=now();
      anchor_number:=i.number;
      next_due:=anchor+make_interval(months=>CASE WHEN i.number=1 THEN r.initial_billing_months ELSE 1 END);
    END IF;
    INSERT INTO private.payment_installments(request_id,number,amount_cents,due_at)
    VALUES(r.id,i.number+1,r.total_cents,next_due);
    INSERT INTO private.nmi_enrollment_billing(payment_request_id,status,billing_anchor_at,billing_anchor_number)
    VALUES(r.id,'payment_method_required',anchor,anchor_number)
    ON CONFLICT (payment_request_id) DO UPDATE SET status='payment_method_required',consent_at=now(),
      billing_anchor_at=excluded.billing_anchor_at,billing_anchor_number=excluded.billing_anchor_number,
      current_attempt_id=NULL,current_card_tokenized=false,vault_id=NULL,initial_transaction_id=NULL;
    UPDATE private.payment_requests SET recurring_state='payment_method_required',next_subscription_due_at=next_due
    WHERE id=r.id;
  END IF;
  UPDATE private.gift_card_payments SET paid_at=now(),balance_after_cents=(result->>'balance_after_cents')::int
  WHERE installment_id=i.id;
END;
$$;
REVOKE ALL ON FUNCTION private.complete_gift_installment(private.payment_requests,private.payment_installments)
  FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER gift_only_enrollment_lifecycle AFTER UPDATE OF paid_at ON private.gift_card_payments
  FOR EACH ROW WHEN (NEW.paid_at IS NOT NULL AND NEW.attempt_id IS NULL)
  EXECUTE FUNCTION private.refresh_lifecycle_from_payment_ledger();


-- The isolated billing preview has a richer invoice snapshot than the base
-- repository. Preserve it and make its staff actions respect a settled gift.
DO $install$
BEGIN
  IF to_regprocedure('private.rva_billing_invoice_snapshot(private.payment_invoices,private.payment_requests)') IS NOT NULL THEN
    ALTER FUNCTION private.rva_billing_invoice_snapshot(private.payment_invoices,private.payment_requests)
      RENAME TO invoice_snapshot_before_gifts;
    EXECUTE $definition$
      CREATE FUNCTION private.rva_billing_invoice_snapshot(v private.payment_invoices,r private.payment_requests)
      RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $body$
      DECLARE
        snapshot jsonb:=private.invoice_snapshot_before_gifts(v,r);
        gift private.gift_card_payments;
        paid bigint;
      BEGIN
        SELECT g.* INTO gift FROM private.gift_card_payments g
        JOIN private.payment_installments i ON i.id=g.installment_id AND i.request_id=g.payment_request_id
        WHERE g.payment_request_id=r.id AND g.paid_at IS NOT NULL AND i.number=1;
        IF NOT FOUND THEN RETURN snapshot; END IF;
        paid:=(snapshot->>'ledger_paid_cents')::bigint+gift.applied_cents;
        RETURN snapshot||jsonb_build_object(
          'ledger_paid_cents',paid,'payments',jsonb_build_array(jsonb_build_object(
            'amount_cents',gift.applied_cents,'received_at',gift.paid_at,'method','gift_card',
            'method_note',null,'status','recorded'))||(snapshot->'payments'),
          'status',CASE WHEN paid=(snapshot->>'total_cents')::bigint THEN 'paid' ELSE 'payment_review' END,
          'paid_at',CASE WHEN paid=(snapshot->>'total_cents')::bigint THEN gift.paid_at END,
          'can_send',false,'can_external',false,'can_void',false,
          'can_reverse_void',gift.attempt_id IS NOT NULL AND (snapshot->>'can_reverse_void')::boolean
        );
      END;
      $body$;
    $definition$;
    REVOKE ALL ON FUNCTION private.rva_billing_invoice_snapshot(private.payment_invoices,private.payment_requests)
      FROM PUBLIC,anon,authenticated,service_role;
  END IF;
END;
$install$;

-- Delegate validation and split claims to the *installed* NMI checkout, including
-- its delivery, verified-payer, invoice, market and catalog guards. The original
-- NMI route remains intact. Only this service-only entry point reserves a gift.
CREATE FUNCTION public.gift_card_checkout_command(p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  request private.payment_requests;
  installment private.payment_installments;
  invoice private.payment_invoices;
  selected_option text:=p_data->>'enrollment_payment_option';
  checkout jsonb;
  summary jsonb;
  gift jsonb;
  due int;
  applied int;
  ref_type text;
  ref_id uuid;
BEGIN
  IF p_action IS NULL OR p_action NOT IN ('gift-quote','context','claim') OR p_data->>'gift_code_hash' IS NULL
    THEN RAISE EXCEPTION 'invalid_request'; END IF;
  SELECT * INTO request FROM private.payment_requests WHERE token_hash=p_data->>'token_hash' FOR UPDATE;
  IF request.provider_mode IS DISTINCT FROM 'sandbox' OR p_data->>'provider_mode' IS DISTINCT FROM 'sandbox'
    OR request.product NOT IN ('program_plan','custom','coaching') OR request.merchant_route NOT IN ('CA_NMI','US_NMI')
    OR NOT private.gift_card_schedule_supported(request)
    OR NOT EXISTS (SELECT 1 FROM private.payment_configuration WHERE singleton AND enabled AND provider_mode='sandbox')
  THEN RAISE EXCEPTION 'gift_card_unavailable'; END IF;

  SELECT * INTO invoice FROM private.payment_invoices WHERE payment_request_id=request.id;
  IF invoice.id IS NOT NULL AND (invoice.sent_at IS NULL OR to_jsonb(invoice)->>'voided_at' IS NOT NULL
    OR invoice.currency<>request.currency OR invoice.contact_id<>request.contact_id
    OR request.status IN ('voided','refunded')) THEN RAISE EXCEPTION 'link_unavailable'; END IF;

  IF p_action='gift-quote' AND request.plan='monthly' THEN
    -- No consent has been given yet. Use the authorized summary and link context
    -- for a read-only estimate. Consent is required at begin and claim.
    summary:=public.payment_service_command('summary',p_data);
    checkout:=private.nmi_checkout_link_command('context',p_data)||jsonb_build_object(
      'product',request.product,'plan',request.plan);
    IF summary ? 'enrollment_payment_options' AND EXISTS (
      SELECT 1 FROM private.payment_installments WHERE request_id=request.id AND number=1
        AND status IN ('pending','past_due','failed')
    ) THEN
      selected_option:=coalesce(selected_option,summary->>'enrollment_payment_option');
      IF NOT (summary->'enrollment_payment_options' ? selected_option)
        THEN RAISE EXCEPTION 'enrollment_payment_option_unavailable'; END IF;
      IF (summary->>'enrollment_payment_option_locked')::boolean AND
        selected_option IS DISTINCT FROM summary->>'enrollment_payment_option'
      THEN RAISE EXCEPTION 'enrollment_payment_option_locked'; END IF;
      checkout:=checkout||jsonb_build_object('enrollment_payment_option',selected_option,
        'amount_cents',summary->'enrollment_payment_options'->selected_option->'initial_amount_cents');
    END IF;
  ELSE
    checkout:=public.nmi_checkout_command('context',p_data);
  END IF;

  due:=(checkout->>'amount_cents')::int;
  IF invoice.id IS NOT NULL AND request.product='custom' AND (
    due IS DISTINCT FROM (p_data->>'invoice_amount_cents')::int OR
    due IS DISTINCT FROM invoice.total_cents-private.gift_invoice_external_cents(request.id)
  ) THEN RAISE EXCEPTION 'invoice_amount_changed'; END IF;

  IF p_action='claim' THEN
    IF p_data->>'consent_version' IS DISTINCT FROM 'payments-v1' THEN RAISE EXCEPTION 'consent_required'; END IF;
    SELECT * INTO STRICT installment FROM private.payment_installments
    WHERE request_id=request.id AND status NOT IN ('paid','settled','refunded','voided')
    ORDER BY number LIMIT 1 FOR UPDATE;
    IF request.product='program_plan' THEN
      ref_type:='enrollment';
      ref_id:=request.activation_id;
    ELSE
      ref_type:='invoice';
      -- Direct billing links use the request as their invoice identifier.
      ref_id:=coalesce(invoice.id,request.id);
    END IF;
    gift:=private.gift_card_hold(p_data->>'gift_code_hash',request.currency,due,ref_type,ref_id,
      coalesce(p_data->>'actor_id','member'),installment.id);
    applied:=(gift->>'applied_cents')::int;
    IF applied IS DISTINCT FROM (p_data->>'gift_applied_cents')::int
      OR due-applied IS DISTINCT FROM (p_data->>'gift_due_cents')::int
    THEN RAISE EXCEPTION 'gift_card_changed'; END IF;
    INSERT INTO private.gift_card_payments(installment_id,payment_request_id,reference_type,reference_id,applied_cents)
    VALUES(installment.id,request.id,ref_type,ref_id,applied);
    IF applied=due THEN
      IF checkout->>'enrollment_payment_option'='prepaid' AND request.consent_at IS NULL THEN
        UPDATE private.payment_installments SET amount_cents=request.minimum_contract_amount_cents
        WHERE id=installment.id AND number=1 AND amount_cents=request.total_cents AND status='pending'
        RETURNING * INTO STRICT installment;
        UPDATE private.payment_requests SET initial_billing_months=request.minimum_commitment_months
        WHERE id=request.id RETURNING * INTO request;
      END IF;
      PERFORM private.complete_gift_installment(request,installment);
    ELSE
      checkout:=public.nmi_checkout_command('claim',p_data);
      IF (checkout#>>'{attempt,amount_cents}')::int IS DISTINCT FROM due-applied
        OR (checkout#>>'{attempt,installment_id}')::uuid IS DISTINCT FROM installment.id
      THEN RAISE EXCEPTION 'transaction_mismatch'; END IF;
      UPDATE private.gift_card_payments SET attempt_id=(checkout#>>'{attempt,id}')::uuid
      WHERE installment_id=installment.id;
    END IF;
  ELSE
    gift:=private.gift_card_quote(p_data->>'gift_code_hash',request.currency,due);
  END IF;
  RETURN checkout||jsonb_build_object('gift_card',gift||jsonb_build_object('due_cents',due-(gift->>'applied_cents')::int));
END;
$$;
REVOKE ALL ON FUNCTION public.gift_card_checkout_command(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gift_card_checkout_command(text,jsonb) TO service_role;

COMMIT;
