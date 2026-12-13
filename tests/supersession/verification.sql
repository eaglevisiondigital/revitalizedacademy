-- Run with psql -X on a disposable seeded clone after catalog.sql.
\set ON_ERROR_STOP 1
BEGIN;
SET LOCAL plpgsql.check_asserts = on;
SET LOCAL lock_timeout='5s';
DO $guard$
BEGIN
  IF current_database() !~ '^rva_ss_[a-z0-9_]+$' OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
    OR inet_client_addr() IS DISTINCT FROM '127.0.0.1'::inet
    OR EXISTS (SELECT FROM public.contacts WHERE email IS NULL OR email NOT LIKE '%@example.invalid')
    OR EXISTS (SELECT FROM auth.users WHERE email IS NULL OR email NOT LIKE '%@example.invalid')
    OR EXISTS (SELECT FROM public.payment_merchant_routes WHERE payment_enabled)
    OR to_regclass('private.enrollment_supersessions') IS NOT NULL THEN
    RAISE EXCEPTION 'Use a fresh synthetic-only local test database with payments disabled.';
  END IF;
END $guard$;
\ir ../../supabase/migrations/20261213220820_signed_enrollment_supersession.sql

DO $proof$
DECLARE
  subject constant uuid:='4e8a3160-413d-40cf-a999-000000000001';
  client constant uuid:='4e8a3160-413d-40cf-a999-000000000002';
  staff uuid;
  original public.client_agreements;
  predecessor public.agreement_acceptances;
  replacement public.client_agreements;
  target constant text:='catalog:total-wellness-6:one_time';
  reason constant text:='Wrong six-month program selected during setup';
  first_due constant date:=current_date+20;
  payment jsonb;
  review jsonb;
  answer jsonb;
  link jsonb;
  result jsonb;
  terms jsonb;
  corrected uuid;
  statement_id uuid;
  receipt uuid:=gen_random_uuid();
  attempt integer;
BEGIN
  SELECT id INTO STRICT staff FROM auth.users WHERE email='test-owner@example.invalid';
  SELECT * INTO STRICT original FROM public.client_agreements WHERE contact_id=subject AND status='signed';
  SELECT * INTO STRICT predecessor FROM public.agreement_acceptances WHERE client_agreement_id=original.id;
  ASSERT NOT has_function_privilege('anon','public.issue_enrollment_payment_link(uuid,uuid,integer,integer,integer,text)','EXECUTE');
  ASSERT NOT has_function_privilege('service_role','public.supersede_signed_enrollment(uuid,uuid,text,integer,text,integer,date,text,text)','EXECUTE');
  ASSERT NOT has_table_privilege('authenticated','private.enrollment_payment_links','SELECT');
  ASSERT NOT has_table_privilege('authenticated','private.enrollment_supersessions','INSERT');
  PERFORM set_config('request.jwt.claim.role','authenticated',true);
  PERFORM set_config('request.jwt.claim.sub',staff::text,true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.save_production_client_plan_intent(subject,target);
    RAISE EXCEPTION 'Old signed lock bypassed';
  EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM LIKE 'Signed or activated enrollment terms are locked%'; END;
  BEGIN
    PERFORM public.issue_enrollment_payment_link(subject,original.activation_id,0,0);
    RAISE EXCEPTION 'Arbitrary zero payment issued on a pending approved price';
  EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM LIKE 'Check the verified account%'; END;
  BEGIN
    PERFORM public.preview_signed_enrollment_supersession(subject,original.activation_id,target,900000,'monthly',5,first_due,reason);
    RAISE EXCEPTION 'Invalid deposit allowed';
  EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM LIKE 'Record the actual%'; END;
  BEGIN
    PERFORM public.preview_signed_enrollment_supersession(subject,original.activation_id,target,300000,'monthly',5,current_date,reason);
    RAISE EXCEPTION 'Immediate due date allowed';
  EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM LIKE 'Record the actual%'; END;
  BEGIN
    PERFORM public.preview_signed_enrollment_supersession(subject,original.activation_id,target,300000,'monthly',5,first_due,'');
    RAISE EXCEPTION 'Missing reason accepted';
  EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM LIKE 'Review the terms%'; END;
  review:=public.preview_signed_enrollment_supersession(subject,original.activation_id,target,300000,'monthly',5,first_due,reason);
  PERFORM set_config('request.jwt.claim.sub',client::text,true);
  BEGIN
    PERFORM public.supersede_signed_enrollment(subject,original.activation_id,target,300000,'monthly',5,first_due,reason,review->>'review_hash');
    RAISE EXCEPTION 'Member could commit staff review';
  EXCEPTION WHEN insufficient_privilege THEN ASSERT SQLERRM LIKE 'Authorized Owner%'; END;
  PERFORM set_config('request.jwt.claim.sub',staff::text,true);
  FOR attempt IN 1..5 LOOP
    BEGIN
      PERFORM public.supersede_signed_enrollment(subject,original.activation_id,target,
        CASE WHEN attempt=1 THEN 300001 ELSE 300000 END,'monthly',CASE WHEN attempt=2 THEN 6 ELSE 5 END,
        CASE WHEN attempt=3 THEN first_due+1 ELSE first_due END,CASE WHEN attempt=4 THEN reason||' revised' ELSE reason END,
        CASE WHEN attempt=5 THEN repeat('0',64) ELSE review->>'review_hash' END);
      RAISE EXCEPTION 'Unreviewed terms or forged hash accepted';
    EXCEPTION WHEN serialization_failure THEN ASSERT SQLERRM LIKE 'Review expired%'; END;
  END LOOP;
  RESET ROLE;
  ASSERT NOT EXISTS (SELECT FROM private.external_enrollment_deposits WHERE contact_id=subject)
     AND NOT EXISTS (SELECT FROM private.enrollment_supersessions WHERE contact_id=subject)
     AND NOT EXISTS (SELECT FROM public.client_agreements WHERE contact_id=subject AND id<>original.id);
  RAISE NOTICE 'PASS permissions, signed lock, no arbitrary zero, deposit/date/reason validation, five stale/forged requests without side effects';

  SET LOCAL ROLE authenticated;
  answer:=public.supersede_signed_enrollment(subject,original.activation_id,target,300000,'monthly',5,first_due,reason,review->>'review_hash');
  corrected:=(answer->>'activation_id')::uuid;
  result:=public.production_client_enrollment_state(subject);
  terms:=result->'external_payment';
  ASSERT terms @> '{"balance_cents":600000,"paid_cents":300000,"due_today_cents":0,"total_cents":900000,"threshold_met":true}';
  ASSERT result->>'member_access'='onboarding' AND result->>'agreement_status'='sent'
    AND result->>'terms_locked'='true' AND result#>>'{supersession,status}'='superseded';
  BEGIN
    PERFORM public.supersede_signed_enrollment(subject,original.activation_id,target,300000,'monthly',5,first_due,reason,review->>'review_hash');
    RAISE EXCEPTION 'Replay accepted';
  EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM LIKE 'Reopen the current signed%'; END;
  BEGIN
    PERFORM public.save_production_client_plan_intent(subject,'holistic_foundations_6_month');
    RAISE EXCEPTION 'Replacement could be edited before signature';
  EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM LIKE 'Signed or activated enrollment terms are locked%'; END;
  BEGIN
    PERFORM public.issue_enrollment_payment_link(subject,corrected,0,47400);
    RAISE EXCEPTION 'Stale quote accepted';
  EXCEPTION WHEN serialization_failure THEN ASSERT SQLERRM LIKE 'The amount has changed%'; END;
  BEGIN
    PERFORM public.issue_enrollment_payment_link(subject,corrected,300000,0,100,'Charge before due');
    RAISE EXCEPTION 'Early payment forced';
  EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM LIKE 'Request up to%'; END;
  link:=public.issue_enrollment_payment_link(subject,corrected,300000,0);
  ASSERT link @> '{"amount_cents":0,"currency":"CAD","kind":"statement"}';
  statement_id:=split_part(link->>'path','/',4)::uuid;
  BEGIN
    PERFORM public.my_enrollment_payment_link(statement_id);
    RAISE EXCEPTION 'Staff could read private URL';
  EXCEPTION WHEN insufficient_privilege THEN ASSERT SQLERRM LIKE 'Statement unavailable%'; END;
  RESET ROLE;
  SELECT * INTO STRICT replacement FROM public.client_agreements WHERE supersedes_agreement_id=original.id;
  ASSERT replacement.rendered_content_text=review->>'rendered_content_text' AND replacement.sent_at IS NULL
    AND replacement.rendered_content_hash<>original.rendered_content_hash AND replacement.signed_at IS NULL;
  ASSERT EXISTS (SELECT FROM private.enrollment_supersession_reviews r JOIN private.enrollment_supersessions s USING(review_hash)
    WHERE r.original_agreement_id=original.id AND r.actor_id=staff AND r.reason='Wrong six-month program selected during setup'
      AND r.reviewed_at<=s.superseded_at AND s.actor_id=staff AND s.agreement_id=replacement.id AND s.status='superseded'
      AND r.old_terms->>'amount_cents'='47400' AND r.new_terms->>'total_cents'='900000'
      AND s.original_row_digest=encode(sha256(convert_to(to_jsonb(original)::text,'UTF8')),'hex')
      AND s.acceptance_digest=encode(sha256(convert_to(to_jsonb(predecessor)::text,'UTF8')),'hex'));
  ASSERT (SELECT count(*) FROM private.external_enrollment_deposits WHERE contact_id=subject)=1;
  ASSERT NOT EXISTS (SELECT FROM private.payment_requests WHERE contact_id=subject);
  ASSERT NOT EXISTS (SELECT FROM public.agreement_acceptances WHERE client_agreement_id=replacement.id);
  ASSERT (private.replacement_balance(terms,300000,first_due)->>'due_today_cents')::int=120000;
  ASSERT (private.replacement_balance(terms,360000,first_due)->>'due_today_cents')::int=60000;
  ASSERT (private.replacement_balance(terms,420000,first_due)->>'due_today_cents')::int=0;
  RAISE NOTICE 'PASS atomic replacement, audit identity/time/terms, replay prevention, retained lock, zero statement, no gateway, due date and partial payment math';

  BEGIN
    UPDATE public.client_agreements SET status='declined' WHERE id=original.id;
    RAISE EXCEPTION 'Original mutation accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.agreement_acceptances SET accepted_terms=false WHERE id=predecessor.id;
    RAISE EXCEPTION 'Acceptance mutation accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.client_agreements SET rendered_content_text='forged' WHERE id=replacement.id;
    RAISE EXCEPTION 'Replacement mutation accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE private.enrollment_supersessions SET status='superseded' WHERE contact_id=subject;
    RAISE EXCEPTION 'Audit edit accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.journey_enrollment_activations SET amount_cents=1 WHERE id=corrected;
    RAISE EXCEPTION 'Changed amount on a replacement';
  EXCEPTION WHEN insufficient_privilege OR invalid_parameter_value THEN NULL; END;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub',client::text,true);
  ASSERT public.my_enrollment_payment_link(statement_id)->>'activation_id'=corrected::text;
  result:=public.my_onboarding_context();
  ASSERT jsonb_array_length(result->'agreements')=1 AND result#>>'{agreements,0,client_agreement_id}'=replacement.id::text;
  BEGIN
    PERFORM public.sign_client_agreement_atomic(replacement.id,'[{"signer_role":"primary_client","signer_name":"Casey Supersession"}]',
      original.rendered_content_hash,'isolated stale signature');
    RAISE EXCEPTION 'Prior content hash accepted';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE 'Agreement content changed%'; END;
  PERFORM public.sign_client_agreement_atomic(replacement.id,'[{"signer_role":"primary_client","signer_name":"Casey Supersession"}]',
    replacement.rendered_content_hash,'isolated fresh signature');
  ASSERT public.my_onboarding_context()->>'access_state'='active';
  PERFORM set_config('request.jwt.claim.sub',staff::text,true);
  BEGIN
    PERFORM public.save_production_client_plan_intent(subject,'holistic_foundations_6_month');
    RAISE EXCEPTION 'Replacement could be edited after signature';
  EXCEPTION WHEN invalid_parameter_value THEN ASSERT SQLERRM='Issued or active enrollment terms are locked',SQLERRM; END;
  payment:=public.record_external_enrollment_receipt(subject,corrected,60000,receipt);
  ASSERT payment#>>'{external_payment,balance_cents}'='540000',payment->'external_payment';
  PERFORM public.record_external_enrollment_receipt(subject,corrected,60000,receipt);
  PERFORM set_config('request.jwt.claim.sub',client::text,true);
  BEGIN
    PERFORM public.my_enrollment_payment_link(statement_id);
    RAISE EXCEPTION 'Stale link accepted after another payment';
  EXCEPTION WHEN insufficient_privilege THEN ASSERT SQLERRM LIKE 'Statement unavailable%'; END;
  RESET ROLE;
  ASSERT (SELECT g=original FROM public.client_agreements g WHERE g.id=original.id);
  ASSERT (SELECT s=predecessor FROM public.agreement_acceptances s WHERE s.id=predecessor.id);
  ASSERT (SELECT count(*) FROM private.external_enrollment_receipts WHERE activation_id=corrected)=1;
  ASSERT EXISTS(SELECT FROM public.contact_activity WHERE contact_id=subject AND activity_type='replacement_agreement_signed'
    AND actor_user_id=client AND metadata->>'review_hash'=review->>'review_hash');
  RAISE NOTICE 'PASS direct-write guards, stale signature denial, fresh acceptance and activation, idempotent receipt, expired quote, unchanged original';
END $proof$;
ROLLBACK;
