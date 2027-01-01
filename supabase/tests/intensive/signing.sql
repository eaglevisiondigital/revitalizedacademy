-- Run only inside the TEST rollback harness. All provider outcomes below are synthetic.
CREATE OR REPLACE FUNCTION pg_temp.assert_signing_access(f jsonb,expected boolean)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE st jsonb; current_balance jsonb; currency_code text;
BEGIN
  PERFORM pg_temp.as_test_user((f->>'member_id')::uuid,f->>'email');
  IF public.member_paid_access_allowed() IS DISTINCT FROM expected OR private.full_member_access() IS DISTINCT FROM expected
    OR EXISTS(SELECT FROM public.client_access c JOIN public.client_memberships m ON m.id=c.membership_id
        WHERE m.activation_id=(f->>'activation_id')::uuid AND
          ((m.status='active')<>expected OR (c.status='active')<>expected))
    THEN RAISE EXCEPTION 'access state should be %',expected; END IF;
  -- The historical upgrade harness also calls this function before the
  -- balance migration. Exercise the Account tab after that migration.
  IF to_regprocedure('public.my_enrollment_balance()') IS NOT NULL THEN
    SELECT currency INTO STRICT currency_code FROM public.journey_enrollment_activations
      WHERE id=(f->>'activation_id')::uuid;
    SET LOCAL ROLE authenticated;
    SELECT public.my_enrollment_balance() INTO current_balance;
    RESET ROLE;
    IF (expected AND (current_balance->>'currency' IS DISTINCT FROM currency_code
         OR current_balance->>'credited_cents' IS DISTINCT FROM '1000000'
         OR current_balance->>'balance_cents' IS DISTINCT FROM '2000000'))
       OR (NOT expected AND coalesce((current_balance->>'credited_cents')::bigint,0)<>0)
      THEN RAISE EXCEPTION 'Member billing and the signing ledger disagree'; END IF;
  END IF;
  PERFORM pg_temp.as_test_user((f->>'staff_id')::uuid,(SELECT email FROM auth.users WHERE id=(f->>'staff_id')::uuid));
  st:=public.production_client_enrollment_state((f->>'contact_id')::uuid);
  IF st->>'activation_id' IS DISTINCT FROM f->>'activation_id' OR (st->>'payment_satisfied')::boolean IS DISTINCT FROM expected
    OR (expected AND ((st->>'balance_cents')::int IS DISTINCT FROM 2000000 OR st->>'signing_payment_state' IS DISTINCT FROM 'partially_paid'))
    OR (NOT expected AND st->>'agreement_mapping_ready' IS DISTINCT FROM 'true')
    THEN RAISE EXCEPTION 'staff state mismatch, expected paid %, mapping %, state %, balance %',
      expected,st->>'agreement_mapping_ready',st->>'payment_status',st->>'balance_cents'; END IF;
  PERFORM pg_temp.as_test_user(NULL,NULL);
END $$;

CREATE OR REPLACE FUNCTION pg_temp.prove_terminal(f jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE ref text:='TEST-'||gen_random_uuid(); receipt jsonb; client uuid:=(f->>'contact_id')::uuid;
  activation uuid:=(f->>'activation_id')::uuid; day date:=(clock_timestamp() AT TIME ZONE 'America/Toronto')::date;
  original jsonb; accepted jsonb;
BEGIN
  IF (SELECT provider_mode FROM private.payment_configuration WHERE singleton) IS DISTINCT FROM 'sandbox'
    OR NOT EXISTS (SELECT FROM public.contacts WHERE id=client AND email LIKE 'test-member-%@example.invalid')
    THEN RAISE EXCEPTION 'Sandbox TEST only'; END IF;
  SELECT to_jsonb(g),to_jsonb(s) INTO STRICT original,accepted FROM public.client_agreements g
    JOIN public.agreement_acceptances s ON s.client_agreement_id=g.id AND s.accepted_terms
    WHERE g.activation_id=activation AND g.status='signed' AND g.id=(f->>'agreement_id')::uuid;
  PERFORM pg_temp.assert_signing_access(f,false);
  PERFORM pg_temp.as_test_user((f->>'member_id')::uuid,f->>'email');
  BEGIN
    PERFORM public.record_intensive_terminal_receipt(client,activation,'Simulated',ref,day,1441237,1.441237);
    RAISE EXCEPTION 'Member recorded a receipt';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM pg_temp.as_test_user((f->>'staff_id')::uuid,(SELECT email FROM auth.users WHERE id=(f->>'staff_id')::uuid));
  BEGIN
    PERFORM public.record_intensive_terminal_receipt(client,activation,'Simulated',ref,day,1441238,1.441237);
    RAISE EXCEPTION 'mismatched FX accepted';
  EXCEPTION WHEN invalid_parameter_value THEN IF SQLERRM<>'invalid_terminal_receipt' THEN RAISE; END IF; END;
  receipt:=public.record_intensive_terminal_receipt(client,activation,'Simulated',ref,day,1441237,1.441237);
  BEGIN
    PERFORM public.record_intensive_terminal_receipt(client,activation,'simulated',lower(ref),day,1441237,1.441237);
    RAISE EXCEPTION 'duplicate credited';
  EXCEPTION WHEN unique_violation THEN IF SQLERRM<>'terminal_reference_already_recorded' THEN RAISE; END IF; END;
  IF (SELECT count(*) FROM private.intensive_signing_entries WHERE activation_id=activation)<>1
    OR NOT EXISTS (SELECT FROM private.intensive_signing_entries WHERE receipt_id=(receipt->>'receipt_id')::uuid
       AND delta_cents=1000000 AND cad_delta_cents=1441237)
    OR (SELECT to_jsonb(g) FROM public.client_agreements g WHERE g.id=(original->>'id')::uuid) IS DISTINCT FROM original
    OR (SELECT to_jsonb(s) FROM public.agreement_acceptances s WHERE s.id=(accepted->>'id')::uuid) IS DISTINCT FROM accepted
    THEN RAISE EXCEPTION 'terminal ledger or signature mismatch'; END IF;
  PERFORM pg_temp.assert_signing_access(f,true);
  RETURN receipt||jsonb_build_object('duplicate_rejected',true,'signature_preserved',true,'no_access_before',true,'full_access_after',true);
END $$;

CREATE OR REPLACE FUNCTION pg_temp.prove_signing(f jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  staff uuid:=(f->>'staff_id')::uuid;
  client uuid:=(f->>'contact_id')::uuid;
  activation uuid:=(f->>'activation_id')::uuid;
  agreement uuid:=(f->>'agreement_id')::uuid;
  invoice uuid:=gen_random_uuid();
  token text:=encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex');
  day date:=(clock_timestamp() AT TIME ZONE 'America/Toronto')::date;
  args jsonb:=jsonb_build_object('actor_id',staff,'invoice_id',invoice);
  payload jsonb:=jsonb_build_object('token_hash',token,'provider_mode','sandbox','consent_version','payments-v1');
  sale jsonb; draft jsonb; delivery jsonb; summary jsonb; opened jsonb; claim jsonb; reversal jsonb;
  original jsonb; acceptance jsonb; paid jsonb; copy_count int; result jsonb; currency_code text;
  rate numeric:=1.441237; expected int:=1441237;
BEGIN
  IF (SELECT provider_mode FROM private.payment_configuration WHERE singleton) IS DISTINCT FROM 'sandbox'
     OR NOT EXISTS(SELECT FROM public.contacts WHERE id=client AND email LIKE '%@example.invalid')
    THEN RAISE EXCEPTION 'Only sandbox synthetic clients are allowed'; END IF;
  SELECT to_jsonb(g) INTO STRICT original FROM public.client_agreements g
    WHERE id=agreement AND activation_id=activation AND status='signed' AND sent_at IS NOT NULL AND signed_at IS NOT NULL;
  SELECT jsonb_agg(to_jsonb(s) ORDER BY id) INTO acceptance FROM public.agreement_acceptances s
    WHERE client_agreement_id=agreement AND accepted_terms;
  SELECT count(*) INTO copy_count FROM public.client_agreements WHERE activation_id=activation;
  SELECT currency INTO currency_code FROM public.journey_enrollment_activations WHERE id=activation;
  IF currency_code='CAD' THEN rate:=1; expected:=1000000; END IF;
  IF acceptance IS NULL THEN RAISE EXCEPTION 'missing signature'; END IF;
  PERFORM pg_temp.assert_signing_access(f,false);
  IF has_function_privilege('authenticated','public.staff_create_intensive_invoice(uuid,uuid,uuid,uuid,text,text,numeric,date,text)','execute')
    OR has_table_privilege('authenticated','private.intensive_signing_invoices','select') THEN RAISE EXCEPTION 'privilege leak'; END IF;
  BEGIN
    PERFORM public.staff_create_intensive_invoice(client,activation,gen_random_uuid(),invoice,token,'sandbox',rate,day,'TEST');
    RAISE EXCEPTION 'unscoped issuer accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.staff_create_intensive_invoice(client,activation,staff,invoice,token,'sandbox',rate,day-1,'TEST');
    RAISE EXCEPTION 'stale rate accepted';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'invoice_fx_expired' THEN RAISE; END IF; END;
  draft:=public.staff_create_intensive_invoice(client,activation,staff,invoice,token,'sandbox',rate,day,'TEST fixture');
  IF draft->>'status' IS DISTINCT FROM 'draft' OR (draft->>'total_cents')::int IS DISTINCT FROM expected
    OR draft->>'merchant_route' IS DISTINCT FROM 'CA_NMI' OR draft->>'currency' IS DISTINCT FROM 'CAD'
    OR draft->>'activation_id' IS DISTINCT FROM activation::text OR (draft->>'fx_rate')::numeric IS DISTINCT FROM rate
    OR (draft->>'obligation_cents')::int IS DISTINCT FROM 1000000 THEN RAISE EXCEPTION 'draft mismatch %',draft; END IF;
  IF public.staff_create_intensive_invoice(client,activation,staff,invoice,token,'sandbox',rate,day,'TEST fixture')<>draft
    THEN RAISE EXCEPTION 'draft retry changed'; END IF;
  BEGIN
    PERFORM public.staff_create_intensive_invoice(client,activation,staff,gen_random_uuid(),token,'sandbox',rate,day,'TEST fixture');
    RAISE EXCEPTION 'duplicate accepted';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'enrollment_payment_request_exists' THEN RAISE; END IF; END;
  BEGIN
    PERFORM public.nmi_checkout_command('context',payload);
    RAISE EXCEPTION 'unsent invoice opened';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'link_unavailable' THEN RAISE; END IF; END;
  delivery:=public.payment_invoice_command('delivery_context',args);
  IF (delivery->>'intensive_signing')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'missing delivery guard'; END IF;
  delivery:=public.payment_invoice_command('claim_send',args||payload||jsonb_build_object('gateway','nmi','payer_email',delivery->>'payer_email'));
  BEGIN
    PERFORM public.payment_invoice_command('sent',args||jsonb_build_object('claim_id',delivery->>'claim_id'));
    RAISE EXCEPTION 'missing delivery receipt accepted';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'invoice_delivery_review' THEN RAISE; END IF; END;
  PERFORM public.payment_invoice_command('sent',args||jsonb_build_object('claim_id',delivery->>'claim_id',
    'mail_message_id','simulated-'||invoice::text));
  IF NOT EXISTS (SELECT FROM private.intensive_signing_invoices WHERE invoice_id=invoice
    AND mail_message_id='simulated-'||invoice::text) THEN RAISE EXCEPTION 'invoice receipt not recorded'; END IF;
  summary:=public.payment_service_command('summary',payload);
  IF summary->>'merchant_route' IS DISTINCT FROM 'CA_NMI' OR summary->>'currency' IS DISTINCT FROM 'CAD'
    THEN RAISE EXCEPTION 'checkout summary failed'; END IF;
  opened:=public.nmi_checkout_command('context',payload);
  IF opened->>'intensive_signing' IS DISTINCT FROM 'true' OR opened->>'currency' IS DISTINCT FROM 'CAD'
    OR (opened->>'amount_cents')::int IS DISTINCT FROM expected THEN RAISE EXCEPTION 'checkout quote mismatch'; END IF;
  claim:=public.nmi_checkout_command('claim',payload);
  sale:=jsonb_build_object('provider_mode','sandbox','reference',claim#>>'{attempt,reference}',
    'provider_transaction_id',floor(random()*1e14+1e14)::bigint::text,'status','paid','currency','CAD','amount_cents',expected);
  BEGIN
    PERFORM public.nmi_payment_command('outcome',sale||jsonb_build_object('amount_cents',expected+1));
    RAISE EXCEPTION 'mismatched collection accepted';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'transaction_mismatch' THEN RAISE; END IF; END;
  PERFORM public.nmi_payment_command('outcome',sale);
  PERFORM public.nmi_payment_command('outcome',sale);
  SELECT to_jsonb(a) INTO STRICT paid FROM public.journey_enrollment_activations a WHERE a.id=activation;
  IF paid->>'agreement_status' IS DISTINCT FROM 'signed' OR paid->>'payment_status'='paid'
    OR (paid->>'signing_credit_cents')::int IS DISTINCT FROM 1000000
    OR paid->>'signing_payment_state' IS DISTINCT FROM 'partially_paid'
    OR paid->>'amount_cents'<>'3000000' OR paid->>'currency'<>currency_code
    OR (SELECT count(*) FROM private.intensive_signing_entries WHERE activation_id=activation)<>1
    OR (SELECT to_jsonb(g) FROM public.client_agreements g WHERE id=agreement) IS DISTINCT FROM original
    OR (SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM public.agreement_acceptances s
         WHERE client_agreement_id=agreement AND accepted_terms) IS DISTINCT FROM acceptance
    THEN RAISE EXCEPTION 'credit/activation/signature assertion failed'; END IF;
  result:=jsonb_build_object('activation',activation,'signed_copy',agreement,'copies',copy_count,'invoice',invoice,
    'rate',rate,'currency',currency_code,'CAD_cents',expected,'credit_cents',paid->'signing_credit_cents',
    'balance_cents',(paid->>'amount_cents')::int-(paid->>'signing_credit_cents')::int,
    'status',paid->>'signing_payment_state','signature_preserved',true,'route',summary->>'merchant_route',
    'duplicate_outcome_count',1,'mode','sandbox');
  PERFORM pg_temp.assert_signing_access(f,true);
  IF NOT EXISTS(SELECT FROM private.payment_invoices WHERE id=invoice AND paid_at IS NOT NULL
     AND reconciled_at IS NOT NULL AND reconciled_entry_id=(claim#>>'{attempt,id}')::uuid)
    THEN RAISE EXCEPTION 'missing invoice reconciliation'; END IF;
  reversal:=public.nmi_payment_command('reversal_claim',args||jsonb_build_object('provider_mode','sandbox',
    'purpose','refund','attempt_id',claim#>>'{attempt,id}'));
  PERFORM public.nmi_payment_command('outcome',sale||jsonb_build_object('reference',reversal->>'reference',
    'provider_transaction_id',floor(random()*1e14+2e14)::bigint::text,'status','refunded'));
  PERFORM pg_temp.assert_signing_access(f,false);
  RETURN result||jsonb_build_object('full_access_after',true,'no_access_before',true,'refund_gated',true);
END $$;
