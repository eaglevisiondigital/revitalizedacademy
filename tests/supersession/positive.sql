-- Run with psql -X on a fresh rva_ss_positive_* clone after synthetic
-- seed.sql and catalog.sql, before the migration. No gateway or HTTP calls.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL statement_timeout='30s';
SET LOCAL lock_timeout='3s';
SET LOCAL plpgsql.check_asserts=on;
DO $isolation$
BEGIN
  IF current_database() !~ '^rva_ss_positive_[a-z0-9_]+$'
    OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
    OR inet_client_addr() IS DISTINCT FROM '127.0.0.1'::inet
    OR current_setting('session_replication_role')<>'origin'
    OR to_regclass('private.enrollment_supersessions') IS NOT NULL
    OR EXISTS (SELECT FROM auth.users WHERE email IS NULL OR email NOT LIKE '%@example.invalid')
    OR EXISTS (SELECT FROM public.contacts WHERE email IS NULL OR email NOT LIKE '%@example.invalid')
    OR NOT EXISTS (SELECT FROM auth.users WHERE email='test-owner@example.invalid')
    OR NOT EXISTS (SELECT FROM auth.users WHERE email='supersede-client@example.invalid')
    OR EXISTS (SELECT FROM public.payment_merchant_routes WHERE payment_enabled)
    OR EXISTS (SELECT FROM private.payment_configuration WHERE enabled)
    OR EXISTS (SELECT FROM private.payment_requests)
    OR EXISTS (SELECT FROM private.nmi_payment_attempts)
    OR EXISTS (SELECT FROM public.payment_records)
  THEN RAISE EXCEPTION 'A fresh isolated #333 synthetic clone with payments disabled is required.'; END IF;
END $isolation$;
\ir ../../supabase/migrations/20261213220820_signed_enrollment_supersession.sql

-- Execute the actual approval and sign flow. The private helpers must not
-- be callable as entry points by staff, anonymous users or the NMI service.
DO $test$
DECLARE
  subject constant uuid:='4e8a3160-413d-40cf-a999-000000000001';
  owner_id constant uuid:=(SELECT id FROM auth.users WHERE email='test-owner@example.invalid');
  signer constant uuid:=(SELECT id FROM auth.users WHERE email='supersede-client@example.invalid');
  original uuid;
  a public.journey_enrollment_activations;
  agreement public.client_agreements;
  l private.enrollment_payment_links;
  r private.payment_requests;
  reviewed jsonb;
  applied jsonb;
  response jsonb;
  input jsonb;
  attempt jsonb;
  reversal jsonb;
  projected jsonb;
  scheduled jsonb;
  reason constant text:='Partial installment requested by synthetic client';
  correction constant text:='Correct signed terms in this isolated fixture';
  role_name text;
  kind text;
  test_id int:=1000;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    ASSERT NOT has_table_privilege(role_name,'private.enrollment_payment_links','INSERT,UPDATE,DELETE');
    ASSERT NOT has_function_privilege(role_name,'private.issue_positive_enrollment_link(private.enrollment_payment_links)','EXECUTE');
    ASSERT NOT has_function_privilege(role_name,'private.checkout_enrollment_installment(text,jsonb)','EXECUTE');
    ASSERT has_function_privilege(role_name,'public.nmi_checkout_command(text,jsonb)','EXECUTE')=(role_name='service_role');
  END LOOP;
  SELECT id INTO STRICT original FROM public.journey_enrollment_activations WHERE contact_id=subject;
  PERFORM set_config('request.jwt.claim.role','authenticated',true),set_config('request.jwt.claim.sub',owner_id::text,true);
  SET LOCAL ROLE authenticated;
  reviewed:=public.preview_signed_enrollment_supersession(subject,original,'catalog:total-wellness-6:one_time',
    300000,'monthly',5,current_date+20,correction);
  applied:=public.supersede_signed_enrollment(subject,original,'catalog:total-wellness-6:one_time',
    300000,'monthly',5,current_date+20,correction,reviewed->>'review_hash');
  RESET ROLE;
  SELECT * INTO STRICT agreement FROM public.client_agreements WHERE id=(applied->>'agreement_id')::uuid;
  SELECT * INTO STRICT a FROM public.journey_enrollment_activations WHERE id=agreement.activation_id;
  ASSERT private.external_enrollment_terms(a) @> '{"paid_cents":300000,"gateway_paid_cents":0,"due_today_cents":0}';
  BEGIN
    PERFORM public.issue_enrollment_payment_link(subject,a.id,300000,0,1,reason);
    RAISE EXCEPTION 'Collected a future installment early';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;

  -- Isolated clock fixture only. First prove that even a due installment
  -- cannot be collected until the member signs and access is active.
  UPDATE private.external_enrollment_deposits SET terms=jsonb_set(terms,'{schedule,0,due_date}',to_jsonb(current_date))
    WHERE activation_id=a.id RETURNING terms INTO STRICT scheduled;
  BEGIN
    PERFORM public.issue_enrollment_payment_link(subject,a.id,300000,120000);
    RAISE EXCEPTION 'Issued before signature';
  EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM LIKE 'Collect only after signature%'; END;
  PERFORM set_config('request.jwt.claim.sub',signer::text,true);
  SET LOCAL ROLE authenticated;
  PERFORM public.sign_client_agreement_atomic(agreement.id,'[{"signer_role":"primary_client","signer_name":"Casey Supersession"}]',
    public.my_onboarding_context()#>>'{agreements,0,content_hash}','synthetic local checkout test');
  BEGIN
    PERFORM public.issue_enrollment_payment_link(subject,a.id,300000,120000);
    RAISE EXCEPTION 'Member issued own request';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;
  SELECT * INTO STRICT a FROM public.journey_enrollment_activations WHERE id=agreement.activation_id;
  ASSERT a.access_status='active' AND a.agreement_status='signed';
  PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
  BEGIN
    PERFORM public.issue_enrollment_payment_link(subject,a.id,300000,120000);
    RAISE EXCEPTION 'Disabled collection was bypassed';
  EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM='Online collection is disabled.'; END;
  UPDATE private.payment_configuration SET enabled=true,provider_mode='sandbox' WHERE singleton;
  BEGIN
    PERFORM public.issue_enrollment_payment_link(subject,a.id,300001,120000);
    RAISE EXCEPTION 'Stale snapshot accepted';
  EXCEPTION WHEN serialization_failure THEN NULL; END;
  BEGIN
    PERFORM public.issue_enrollment_payment_link(subject,a.id,300000,120000,120001,reason);
    RAISE EXCEPTION 'Overcollection allowed';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.issue_enrollment_payment_link(subject,a.id,300000,120000,0,reason);
    RAISE EXCEPTION 'Client balance waived';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.issue_enrollment_payment_link(subject,a.id,300000,120000,50000,NULL);
    RAISE EXCEPTION 'Partial allowed without reason';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    UPDATE public.contacts SET state='QC' WHERE id=subject;
    PERFORM public.issue_enrollment_payment_link(subject,a.id,300000,120000);
    RAISE EXCEPTION 'Ineligible region accepted';
  EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM='link_unavailable'; END;
  ASSERT NOT EXISTS (SELECT FROM private.payment_requests);
  ASSERT NOT EXISTS (SELECT FROM private.enrollment_payment_links);
  RAISE NOTICE 'PASS role, signature, provider, region, future date, stale quote, amount and reason checks';

  -- A synthetic short-lived link uses the normal private writer and token.
  -- Wait through expiry without editing the audit row or disabling triggers.
  INSERT INTO private.enrollment_payment_links(actor_id,contact_id,activation_id,paid_cents,due_cents,amount_cents,
    currency,expires_at,request_id) VALUES (owner_id,subject,a.id,300000,120000,120000,'CAD',
    clock_timestamp()+interval '1 second',gen_random_uuid()) RETURNING * INTO l;
  input:=jsonb_build_object('provider_mode','sandbox','consent_version','payments-v1',
    'token_hash',encode(sha256(convert_to(substr(private.issue_positive_enrollment_link(l),6),'UTF8')),'hex'));
  PERFORM pg_sleep(1.05);
  BEGIN
    PERFORM public.nmi_checkout_command('claim',input);
    RAISE EXCEPTION 'Expired link could charge';
  EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM='link_unavailable'; END;
  ASSERT NOT EXISTS (SELECT FROM private.nmi_payment_attempts);

  FOREACH kind IN ARRAY ARRAY['refund','void'] LOOP
    SET LOCAL ROLE authenticated;
    response:=public.issue_enrollment_payment_link(subject,a.id,300000,120000,50000,reason);
    RESET ROLE;
    ASSERT response->>'path' ~ '^/pay/[A-Za-z0-9_-]{43}$' AND response @> '{"amount_cents":50000,"kind":"payment","currency":"CAD"}';
    input:=jsonb_build_object('provider_mode','sandbox','consent_version','payments-v1',
        'token_hash',encode(sha256(convert_to(substr(response->>'path',6),'UTF8')),'hex'));
    SELECT * INTO STRICT r FROM private.payment_requests WHERE token_hash=input->>'token_hash';
    SELECT * INTO STRICT l FROM private.enrollment_payment_links WHERE request_id=r.id;
    ASSERT r.product='enrollment_installment' AND r.activation_id=a.id AND r.total_cents=50000 AND r.plan='one_time';
    ASSERT l.actor_id=owner_id AND l.paid_cents=300000 AND l.due_cents=120000 AND l.amount_cents=50000 AND l.reason=reason;
    ASSERT (SELECT count(*)=1 FROM public.contact_activity WHERE activity_type='enrollment_payment_link_issued'
      AND contact_id=subject AND metadata=to_jsonb(l) AND actor_user_id=owner_id);
    ASSERT NOT EXISTS (SELECT FROM public.contact_activity WHERE metadata::text LIKE '%'||substr(response->>'path',6)||'%');
    BEGIN
      UPDATE private.payment_requests SET total_cents=100000 WHERE id=r.id;
      RAISE EXCEPTION 'Request repriced';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
      INSERT INTO private.payment_requests(id,activation_id,product)
        VALUES(gen_random_uuid(),original,'program_plan');
      RAISE EXCEPTION 'Superseded predecessor allowed';
    EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM LIKE 'This enrollment was superseded%'; END;
    BEGIN
      INSERT INTO private.payment_requests(id,activation_id,product)
        VALUES(gen_random_uuid(),a.id,'program_plan');
      RAISE EXCEPTION 'Ordinary checkout allowed on external deposit';
    EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM LIKE 'An external deposit%'; END;
    BEGIN
      INSERT INTO private.payment_requests(id,activation_id,product)
        VALUES(gen_random_uuid(),a.id,'enrollment_installment');
      RAISE EXCEPTION 'Unaudited installment accepted';
    EXCEPTION WHEN insufficient_privilege THEN ASSERT SQLERRM='Audited installment link required.'; END;
    BEGIN
      PERFORM public.issue_enrollment_payment_link(subject,a.id,300000,120000);
      RAISE EXCEPTION 'Overlapping open link';
    EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM LIKE 'An installment link is already open%'; END;
    BEGIN
      UPDATE public.contacts SET state=NULL WHERE id=subject;
      PERFORM public.nmi_checkout_command('claim',input);
      RAISE EXCEPTION 'Missing region after issue was accepted';
    EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM='link_unavailable'; END;
    BEGIN
      UPDATE private.payment_configuration SET enabled=false WHERE singleton;
      PERFORM public.nmi_checkout_command('claim',input);
      RAISE EXCEPTION 'Provider disabled after issue was accepted';
    EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM='link_unavailable'; END;
    BEGIN
      PERFORM public.nmi_checkout_command('claim',input-'consent_version');
      RAISE EXCEPTION 'Claim without consent';
    EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM='consent_required'; END;
    SET LOCAL ROLE service_role;
    ASSERT public.payment_service_command('summary',input) @> '{"product":"enrollment_installment","scheduled_cents":50000,"merchant_route":"CA_NMI"}';
    ASSERT public.nmi_checkout_command('context',input) @> '{"product":"program_plan","plan":"one_time","currency":"CAD","region":"ON","amount_cents":50000}';
    attempt:=public.nmi_checkout_command('claim',input)->'attempt';
    ASSERT attempt @> '{"purpose":"sale","status":"processing","amount_cents":50000,"provider_mode":"sandbox"}';
    BEGIN
      PERFORM public.nmi_checkout_command('claim',input);
      RAISE EXCEPTION 'Repeated claim';
    EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM='payment_processing'; END;
    RESET ROLE;
    BEGIN
      PERFORM public.record_external_enrollment_receipt(subject,a.id,1,gen_random_uuid());
      RAISE EXCEPTION 'Accepted receipt during an unresolved sale';
    EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM LIKE 'An installment is processing%'; END;
    SET LOCAL ROLE service_role;
    PERFORM public.nmi_payment_command('outcome',attempt||'{"status":"review"}');
    RESET ROLE;
    ASSERT private.external_enrollment_terms(a) @> '{"paid_cents":300000,"gateway_paid_cents":0,"due_today_cents":120000}';
    BEGIN
      PERFORM public.issue_enrollment_payment_link(subject,a.id,300000,120000);
      RAISE EXCEPTION 'Issued during review';
    EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM='payment_processing'; END;
    SET LOCAL ROLE service_role;
    test_id:=test_id+1;
    projected:=attempt||jsonb_build_object('status','paid','provider_transaction_id',test_id::text);
    PERFORM public.nmi_payment_command('outcome',projected);
    PERFORM public.nmi_payment_command('outcome',projected);
    RESET ROLE;
    ASSERT private.external_enrollment_terms(a) @> '{"paid_cents":350000,"gateway_paid_cents":50000,"balance_cents":550000,"due_today_cents":70000}';
    ASSERT (SELECT count(*)=1 FROM private.nmi_payment_ledger WHERE payment_request_id=r.id);
    BEGIN
      -- The isolated clone starts disabled in its default mode. A sandbox
      -- success must never credit that mode or permit a duplicate receipt.
      UPDATE private.payment_configuration SET enabled=false,provider_mode=DEFAULT WHERE singleton;
      ASSERT private.external_enrollment_terms(a) @> '{"paid_cents":300000,"gateway_paid_cents":0,"due_today_cents":120000}';
      PERFORM public.record_external_enrollment_receipt(subject,a.id,1,gen_random_uuid());
      RAISE EXCEPTION 'Accepted a cross-mode receipt';
    EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM LIKE 'An installment is processing%'; END;
    SET LOCAL ROLE service_role;
    reversal:=public.nmi_payment_command('reversal_claim',jsonb_build_object('actor_id',owner_id,'provider_mode','sandbox',
      'purpose',kind,'attempt_id',attempt->>'id'));
    test_id:=test_id+1;
    PERFORM public.nmi_payment_command('outcome',reversal||jsonb_build_object('provider_transaction_id',test_id::text,
        'status',CASE kind WHEN 'refund' THEN 'refunded' ELSE 'voided' END));
    RESET ROLE;
    ASSERT private.external_enrollment_terms(a) @> '{"paid_cents":300000,"gateway_paid_cents":0,"balance_cents":600000,"due_today_cents":120000}';
    ASSERT (SELECT count(*)=2 AND sum(signed_amount_cents)=0 FROM private.nmi_payment_ledger WHERE payment_request_id=r.id);
    RAISE NOTICE 'PASS partial, claim guard, review, replay-safe settlement, % and signed net balance',kind;
  END LOOP;

  response:=public.issue_enrollment_payment_link(subject,a.id,300000,120000);
  ASSERT response @> '{"kind":"payment","amount_cents":120000}';
  input:=jsonb_build_object('provider_mode','sandbox','consent_version','payments-v1',
    'token_hash',encode(sha256(convert_to(substr(response->>'path',6),'UTF8')),'hex'));
  PERFORM public.record_external_enrollment_receipt(subject,a.id,20000,gen_random_uuid());
  BEGIN
    PERFORM public.nmi_checkout_command('claim',input);
    RAISE EXCEPTION 'Accepted stale amount after external receipt';
  EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM='link_unavailable'; END;
  response:=public.issue_enrollment_payment_link(subject,a.id,320000,100000);
  ASSERT response @> '{"kind":"payment","amount_cents":100000}';
  input:=jsonb_build_object('provider_mode','sandbox','consent_version','payments-v1',
    'token_hash',encode(sha256(convert_to(substr(response->>'path',6),'UTF8')),'hex'));
  attempt:=public.nmi_checkout_command('claim',input)->'attempt';
  PERFORM public.nmi_payment_command('outcome',attempt||'{"status":"failed","failure_code":"nmi_200"}');
  ASSERT private.external_enrollment_terms(a) @> '{"paid_cents":320000,"gateway_paid_cents":0,"due_today_cents":100000}';
  attempt:=public.nmi_checkout_command('claim',input)->'attempt';
  PERFORM public.nmi_payment_command('outcome',attempt||'{"status":"paid","provider_transaction_id":"1009"}');
  ASSERT private.external_enrollment_terms(a) @> '{"paid_cents":420000,"gateway_paid_cents":100000,"balance_cents":480000,"due_today_cents":0}';
  ASSERT (SELECT terms=scheduled FROM private.external_enrollment_deposits WHERE activation_id=a.id);
  ASSERT (SELECT access_status='active' AND agreement_status='signed' AND payment_status='paid'
     AND amount_cents=900000 AND payment_waived_at IS NULL AND payment_waived_by IS NULL
     FROM public.journey_enrollment_activations WHERE id=a.id);
  ASSERT NOT EXISTS (SELECT FROM private.nmi_enrollment_billing);
  ASSERT NOT EXISTS (SELECT FROM public.payment_records);
  RAISE NOTICE 'PASS default outstanding amount, stale receipt rejection, decline retry, no waiver or schedule edit';
END $test$;
SET CONSTRAINTS ALL IMMEDIATE;
ROLLBACK;
