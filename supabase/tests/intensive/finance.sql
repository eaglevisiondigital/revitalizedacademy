-- Synthetic TEST only. Include in BEGIN / ROLLBACK with legacy.sql and fixtures.sql.
-- Before installing the creation guard, preserve a synthetic historical signer:
--   CREATE TEMP TABLE legacy_finance AS SELECT pg_temp.signed_enrollment(
--     'catalog:total-wellness-12:one_time','US',true) f;
-- After installing the guard, staff evidence and finance migrations:
--   SELECT pg_temp.prove_finance_credit(f) FROM legacy_finance;
--   SELECT pg_temp.prove_finance_signature('Paper'), pg_temp.prove_finance_signature('POA');
--   SELECT pg_temp.prove_finance_terms();
--   SELECT pg_temp.prove_late_receipt();
--   SELECT pg_temp.prove_finance_identity();
--   SELECT pg_temp.prove_finance_claim(); -- requires the signed invitation migration
--   SET CONSTRAINTS ALL IMMEDIATE;
-- All transfers, paper documents and point-of-sale references are synthetic.
-- Exercise the public RPC as an authenticated principal for each call.
CREATE OR REPLACE FUNCTION pg_temp.finance_rpc(f jsonb, action text DEFAULT NULL, reason text DEFAULT NULL,
    payload jsonb DEFAULT NULL, nonce uuid DEFAULT gen_random_uuid(), as_member boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  client uuid:=(f->>'contact_id')::uuid;
  activation uuid:=(f->>'activation_id')::uuid;
  actor uuid:=(f->>CASE WHEN as_member THEN 'member_id' ELSE 'staff_id' END)::uuid;
  mail text; ctx jsonb; item jsonb;
BEGIN
  IF NOT EXISTS(SELECT FROM private.payment_configuration WHERE singleton AND provider_mode='sandbox')
     OR NOT EXISTS(SELECT FROM public.contacts c JOIN public.journey_enrollment_activations a ON a.contact_id=c.id
       WHERE c.id=client AND a.id=activation AND c.email='test-member-'||(f->>'member_id')||'@example.invalid')
     THEN RAISE EXCEPTION 'Sandbox synthetic enrollment required'; END IF;
  SELECT email INTO STRICT mail FROM auth.users WHERE id=actor AND
    email=(CASE WHEN as_member THEN 'test-member-' ELSE 'test-staff-' END)||actor::text||'@example.invalid';
  PERFORM pg_temp.as_test_user(actor,mail);
  SET LOCAL ROLE authenticated;
  IF action IS NULL THEN
    ctx:=public.enrollment_finance_context(client);
  ELSE
    ctx:=public.record_enrollment_finance_action(client,activation,action,reason,payload,nonce);
  END IF;
  RESET ROLE;
  PERFORM pg_temp.as_test_user(NULL,NULL);
  IF jsonb_typeof(ctx->'programs') IS DISTINCT FROM 'array'
     OR jsonb_typeof(ctx->'enrollments') IS DISTINCT FROM 'array'
     THEN RAISE EXCEPTION 'Missing finance context'; END IF;
  SELECT e INTO STRICT item FROM jsonb_array_elements(ctx->'enrollments') e
    WHERE e->>'activation_id'=activation::text;
  IF jsonb_typeof(item->'agreements') IS DISTINCT FROM 'array'
    OR jsonb_typeof(item->'history') IS DISTINCT FROM 'array'
    OR jsonb_typeof(item->'schedule') IS DISTINCT FROM 'array'
    OR nullif(item->>'program_name','') IS NULL OR item->>'currency' IS DISTINCT FROM 'USD'
    THEN RAISE EXCEPTION 'Incomplete finance enrollment context'; END IF;
  IF action IS NOT NULL AND (SELECT count(*) FROM jsonb_array_elements(item->'history') h
      WHERE h->>'action'=action AND h->>'reason'=reason AND h->>'actor'=actor::text
      AND (h->>'created_at')::timestamptz IS NOT NULL)<>1
    THEN RAISE EXCEPTION 'Missing or repeated % history, actor or reason',action; END IF;
  RETURN item;
END $$;

CREATE OR REPLACE FUNCTION pg_temp.finance_rejected(f jsonb,action text,reason text,payload jsonb,
  expected text,nonce uuid DEFAULT gen_random_uuid(),as_member boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    PERFORM pg_temp.finance_rpc(f,action,reason,payload,nonce,as_member);
  EXCEPTION WHEN invalid_parameter_value OR insufficient_privilege OR unique_violation OR serialization_failure THEN
    IF SQLSTATE=expected THEN RETURN; END IF;
    RAISE;
  END;
  RAISE EXCEPTION 'Unexpectedly accepted % instead of %',action,expected;
END $$;

CREATE OR REPLACE FUNCTION pg_temp.finance_access(f jsonb,expected boolean)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  member uuid:=(f->>'member_id')::uuid;
  client uuid:=(f->>'contact_id')::uuid;
  is_open boolean;
BEGIN
  -- Match the exact verified profile, contact, claimed account and activation.
  IF NOT EXISTS (
    SELECT FROM public.journey_enrollment_activations a
    JOIN public.client_memberships m ON m.activation_id=a.id AND m.primary_contact_id=a.contact_id
    JOIN public.client_access c ON c.membership_id=m.id AND c.contact_id=a.contact_id
    JOIN public.profiles p ON p.user_id=c.user_id AND p.contact_id=c.contact_id
    JOIN auth.users u ON u.id=p.user_id AND u.email_confirmed_at IS NOT NULL
    JOIN public.contacts t ON t.id=p.contact_id AND t.email=u.email
    WHERE a.id=(f->>'activation_id')::uuid AND a.contact_id=client AND c.user_id=member
      AND NOT c.needs_onboarding_claim AND u.email=f->>'email'
      AND (a.access_status='active')=expected AND (m.status='active')=expected AND (c.status='active')=expected)
    THEN RAISE EXCEPTION 'Activation, membership, access or identity mismatch, expected active %',expected; END IF;
  PERFORM pg_temp.as_test_user(member,f->>'email');
  SET LOCAL ROLE authenticated;
  is_open:=public.member_paid_access_allowed();
  RESET ROLE;
  PERFORM pg_temp.as_test_user(NULL,NULL);
  IF is_open IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Member read mismatch, expected %',expected; END IF;
END $$;

CREATE OR REPLACE FUNCTION pg_temp.prove_before_agreement()
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  f jsonb:=pg_temp.signed_enrollment('total_wellness_12_annual','US',false,true,true);
  act uuid:=(f->>'activation_id')::uuid;
  original jsonb; item jsonb;
BEGIN
  IF EXISTS (SELECT FROM public.client_agreements WHERE activation_id=act AND
    (status<>'not_sent' OR rendered_content_text IS NOT NULL OR sent_at IS NOT NULL OR signed_at IS NOT NULL))
    THEN RAISE EXCEPTION 'The test must start before any agreement is prepared'; END IF;
  SELECT jsonb_agg(to_jsonb(g) ORDER BY id) INTO original FROM public.client_agreements g WHERE activation_id=act;
  item:=pg_temp.finance_rpc(f,'receipt','TEST receipt before any contract was prepared',
    jsonb_build_object('method','square','provider','TEST Square','reference',gen_random_uuid(),
      'currency','USD','amount_cents',1000000,'fx_rate',1,'collected_on',
      (clock_timestamp() AT TIME ZONE 'America/Toronto')::date));
  PERFORM pg_temp.finance_access(f,false);
  IF (item->>'credited_cents')::int IS DISTINCT FROM 1000000 OR item->>'agreement_status'='signed'
    THEN RAISE EXCEPTION 'Unexpected pre-contract status'; END IF;
  item:=pg_temp.finance_rpc(f,'signature','TEST staff confirmed an original paper agreement',
    jsonb_build_object('signer_name','TEST member','signed_at',clock_timestamp(),
       'method','Paper','reference',gen_random_uuid(),'expected_revision',1));
  PERFORM pg_temp.finance_access(f,true);
  IF (item->>'balance_cents')::int IS DISTINCT FROM 2000000 OR item->>'agreement_status' IS DISTINCT FROM 'signed'
    OR (SELECT jsonb_agg(to_jsonb(g) ORDER BY id) FROM public.client_agreements g WHERE activation_id=act)
      IS DISTINCT FROM original THEN RAISE EXCEPTION 'Missing evidence or portal copy was modified'; END IF;
  RETURN jsonb_build_object('payment_before_agreement','PASS','access_after_paper_only','PASS');
END $$;

CREATE OR REPLACE FUNCTION pg_temp.prove_finance_signature(method text)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  f jsonb:=pg_temp.signed_enrollment('total_wellness_12_annual','US',false,true);
  agreement uuid:=(f->>'agreement_id')::uuid;
  act uuid:=(f->>'activation_id')::uuid;
  collected date:=(clock_timestamp() AT TIME ZONE 'America/Toronto')::date;
  pay jsonb; evidence jsonb; outcome jsonb; received jsonb; original jsonb;
  ref text:='TEST-'||gen_random_uuid(); key uuid:=gen_random_uuid();
  memo text:='TEST payment received before signing'; signed_memo text:='TEST staff verified prior signature';
BEGIN
  IF method NOT IN ('Paper','POA') THEN RAISE EXCEPTION 'Unsupported TEST method'; END IF;
  SELECT to_jsonb(g) INTO STRICT original FROM public.client_agreements g
    WHERE g.id=agreement AND g.activation_id=act AND g.status='sent' AND g.signed_at IS NULL;
  PERFORM pg_temp.finance_access(f,false);
  pay:=jsonb_build_object('provider','TEST register','reference',ref,'collected_on',collected,'expected_revision',0) ||
    CASE WHEN method='Paper' THEN
      '{"method":"cash","currency":"USD","amount_cents":1000000,"fx_rate":1}'::jsonb
    ELSE '{"method":"terminal","currency":"CAD","amount_cents":1441237,"fx_rate":1.441237}'::jsonb END;
  PERFORM pg_temp.finance_rejected(f,'receipt',memo,pay,'42501',gen_random_uuid(),true);
  PERFORM pg_temp.finance_rejected(f,'receipt','  ',pay,'22023');
  received:=pg_temp.finance_rpc(f,'receipt',memo,pay,key);
  IF (received->>'credited_cents')::integer IS DISTINCT FROM 1000000
     OR (received->>'signing_credit_cents')::integer IS DISTINCT FROM 1000000
     OR received->>'signing_payment_state' IS DISTINCT FROM 'partially_paid'
     OR (received->>'balance_cents')::integer IS DISTINCT FROM 2000000
     OR received->>'access_status'='active' OR received->>'agreement_status'='signed'
     OR NOT EXISTS(SELECT FROM jsonb_array_elements(received->'agreements') d
       WHERE d->>'agreement_id'=agreement::text AND d->>'status'='sent' AND nullif(d->>'name','') IS NOT NULL)
     THEN RAISE EXCEPTION 'Pre-signature payment projection mismatch'; END IF;
  outcome:=pg_temp.finance_rpc(f,'receipt',memo,pay,key);
  IF outcome->'history' IS DISTINCT FROM received->'history' OR outcome->'credited_cents' IS DISTINCT FROM received->'credited_cents'
    THEN RAISE EXCEPTION 'Nonce replay changed payment or history'; END IF;
  PERFORM pg_temp.finance_rejected(f,'receipt','Changed nonce payload',pay,'23505',key);
  PERFORM pg_temp.finance_rejected(f,'receipt',memo,pay,'40001');
  PERFORM pg_temp.finance_rejected(f,'receipt',memo,pay||'{"expected_revision":1}','23505');
  PERFORM pg_temp.finance_access(f,false);
  evidence:=jsonb_build_object('signer_name','TEST Signer','signed_at',clock_timestamp(),
    'method',method,'reference','TEST document '||gen_random_uuid(),'agreement_id',agreement,'expected_revision',1);
  PERFORM pg_temp.finance_rejected(f,'signature',signed_memo,evidence||jsonb_build_object('agreement_id',gen_random_uuid()),'22023');
  PERFORM pg_temp.finance_rejected(f,'signature',signed_memo,evidence||jsonb_build_object('signed_at',now()+interval '1 day'),'22023');
  outcome:=pg_temp.finance_rpc(f,'signature',signed_memo,evidence);
  PERFORM pg_temp.finance_access(f,true);
  IF outcome->>'access_status' IS DISTINCT FROM 'active' OR outcome->>'agreement_status' IS DISTINCT FROM 'signed'
    OR (outcome->>'credited_cents')::integer IS DISTINCT FROM 1000000
    OR (SELECT to_jsonb(g) FROM public.client_agreements g WHERE id=agreement) IS DISTINCT FROM original
    OR EXISTS (SELECT FROM public.agreement_acceptances WHERE client_agreement_id=agreement)
    OR NOT EXISTS (SELECT FROM private.staff_signature_evidence s
      WHERE s.activation_id=act AND s.agreement_id=agreement AND s.actor_id=(f->>'staff_id')::uuid
        AND s.method=evidence->>'method' AND s.reference=evidence->>'reference' AND s.reason=signed_memo
        AND s.agreement_hash=original->>'rendered_content_hash')
    THEN RAISE EXCEPTION 'Manual evidence failed, fabricated portal signature or altered agreement'; END IF;
  RETURN jsonb_build_object('method',method,'receipt_before_signature','PASS','access_before_signature_blocked','PASS',
    'staff_evidence','PASS','member_access_after_signature','PASS','original_agreement_unchanged','PASS',
    'unauthorized_denied','PASS','reference_duplicate_denied','PASS','nonce_replay','PASS','actor_history','PASS');
END $$;

-- Check a genuinely pre-existing catalog enrollment created before the guard.
-- Its original terms, portal acceptance and both agreement copies must survive.
CREATE OR REPLACE FUNCTION pg_temp.prove_finance_credit(f jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  act uuid:=(f->>'activation_id')::uuid; item jsonb; copies jsonb; accepted jsonb; original jsonb;
  memo text:='TEST reconciled historical signing credit'; credit jsonb:='{"amount_cents":1000000}';
  reversal text:='TEST reversal of duplicate off-platform funds';
BEGIN
  SELECT private.staff_signature_terms(a) INTO STRICT original
    FROM public.journey_enrollment_activations a WHERE a.id=act AND a.plan_code IS NULL
    AND a.metadata#>>'{enrollment_plan,catalog_only}'='true' AND a.agreement_status='signed'
    AND a.amount_cents=3000000 AND a.currency='USD';
  SELECT jsonb_agg(to_jsonb(g) ORDER BY g.id) INTO copies FROM public.client_agreements g
    WHERE g.activation_id=act;
  SELECT to_jsonb(s) INTO STRICT accepted FROM public.agreement_acceptances s
    WHERE s.id=(f->>'accepted_id')::uuid AND s.client_agreement_id=(f->>'agreement_id')::uuid
      AND s.accepted_terms AND s.signed_by_user_id=(f->>'member_id')::uuid;
  IF jsonb_array_length(copies) IS DISTINCT FROM 2 OR NOT EXISTS(SELECT FROM public.client_agreements
    WHERE id=(f->>'withdrawn_id')::uuid AND activation_id=act AND status IN ('withdrawn','not_sent'))
    THEN RAISE EXCEPTION 'Legacy original or signed replacement missing'; END IF;
  PERFORM pg_temp.finance_access(f,false);
  item:=pg_temp.finance_rpc(f,'credit',memo,credit);
  IF item->>'access_status' IS DISTINCT FROM 'active' OR (item->>'credited_cents')::int IS DISTINCT FROM 1000000
    OR (item->>'signing_credit_cents')::int IS DISTINCT FROM 1000000
    OR item->>'signing_payment_state' IS DISTINCT FROM 'partially_paid'
    OR (item->>'balance_cents')::int IS DISTINCT FROM 2000000
    THEN RAISE EXCEPTION 'Legacy credit mismatch'; END IF;
  PERFORM pg_temp.finance_access(f,true);
  item:=pg_temp.finance_rpc(f,'credit',reversal,'{"amount_cents":-1000000}');
  IF (item->>'credited_cents')::int IS DISTINCT FROM 0 OR (item->>'balance_cents')::int IS DISTINCT FROM 3000000
    OR item->>'access_status' IS DISTINCT FROM 'suspended'
    OR NOT EXISTS(SELECT FROM public.journey_enrollment_activations WHERE id=act AND access_status='suspended')
    OR NOT EXISTS(SELECT FROM jsonb_array_elements(item->'history') h WHERE h->>'reason'=memo)
    OR (SELECT private.staff_signature_terms(a) FROM public.journey_enrollment_activations a WHERE a.id=act)
       IS DISTINCT FROM original
    OR (SELECT jsonb_agg(to_jsonb(g) ORDER BY g.id) FROM public.client_agreements g WHERE g.activation_id=act)
       IS DISTINCT FROM copies
    OR (SELECT to_jsonb(s) FROM public.agreement_acceptances s WHERE s.id=(f->>'accepted_id')::uuid)
       IS DISTINCT FROM accepted THEN RAISE EXCEPTION 'Legacy reversal, history or signed terms mismatch'; END IF;
  PERFORM pg_temp.finance_access(f,false);
  RETURN jsonb_build_object('legacy_credit','PASS','member_access_after_credit','PASS',
    'suspended_after_reversal','PASS','both_agreement_copies_preserved','PASS','acceptance_preserved','PASS');
END $$;

CREATE OR REPLACE FUNCTION pg_temp.prove_finance_terms()
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  f jsonb:=pg_temp.signed_enrollment('total_wellness_12_annual','US');
  act uuid:=(f->>'activation_id')::uuid;
  original jsonb; agreement jsonb; accepted jsonb; plan jsonb; amended jsonb; item jsonb;
  day date:=(clock_timestamp() AT TIME ZONE 'America/Toronto')::date;
  reason text:='TEST client approved a revised program, price and schedule';
BEGIN
  SELECT private.staff_signature_terms(a),to_jsonb(g),to_jsonb(s)
    INTO STRICT original,agreement,accepted FROM public.journey_enrollment_activations a
    JOIN public.client_agreements g ON g.activation_id=a.id AND g.contact_id=a.contact_id
    JOIN public.agreement_acceptances s ON s.client_agreement_id=g.id AND s.accepted_terms
    WHERE a.id=act AND a.plan_code='total_wellness_12_annual' AND g.id=(f->>'agreement_id')::uuid
      AND g.status='signed' AND s.id=(f->>'accepted_id')::uuid;
  PERFORM pg_temp.finance_access(f,false);
  item:=pg_temp.finance_rpc(f,'credit','TEST verified signing credit','{"amount_cents":1000000}');
  PERFORM pg_temp.finance_access(f,true);
  plan:=jsonb_build_object('schedule',jsonb_build_array(
    jsonb_build_object('due_on',day+10,'amount_cents',800000),
    jsonb_build_object('due_on',day+40,'amount_cents',1200000)));
  PERFORM pg_temp.finance_rejected(f,'plan','TEST off by one cent',
    jsonb_set(plan,'{schedule,1,amount_cents}','1200001'),'22023');
  item:=pg_temp.finance_rpc(f,'plan','TEST approved two outstanding installments',plan);
  IF item->'schedule' IS DISTINCT FROM plan->'schedule' OR (item->>'balance_cents')::int IS DISTINCT FROM 2000000
    THEN RAISE EXCEPTION 'Installment projection mismatch'; END IF;
  amended:=jsonb_set(plan,'{schedule,1,amount_cents}','900000')||
    jsonb_build_object('program_code','holistic-foundations','total_cents',2700000);
  PERFORM pg_temp.finance_rejected(f,'terms','',amended,'22023');
  PERFORM pg_temp.finance_rejected(f,'terms',reason,amended||plan,'22023');
  PERFORM pg_temp.finance_rpc(f,'terms',reason,amended);
  item:=pg_temp.finance_rpc(f);
  PERFORM pg_temp.finance_access(f,true);
  IF item->>'program_code' IS DISTINCT FROM 'holistic-foundations'
     OR (item->>'signing_credit_cents')::int IS DISTINCT FROM 1000000
     OR item->>'access_status' IS DISTINCT FROM 'active'
     OR NOT EXISTS(SELECT FROM public.client_memberships m WHERE m.activation_id=act
       AND m.primary_contact_id=(f->>'contact_id')::uuid AND m.status='active'
       AND m.program_code='holistic-foundations' AND m.amount_cents=2700000 AND m.currency='USD')
     OR (item->>'total_cents')::int IS DISTINCT FROM 2700000
     OR (item->>'balance_cents')::int IS DISTINCT FROM 1700000
     OR (item->>'credited_cents')::int IS DISTINCT FROM 1000000
     OR item->'schedule' IS DISTINCT FROM amended->'schedule'
     OR NOT EXISTS(SELECT FROM jsonb_array_elements(item->'history') h WHERE h->>'reason'=reason
       AND h->>'action'='terms' AND h->>'actor'=f->>'staff_id')
     OR (SELECT private.staff_signature_terms(a) FROM public.journey_enrollment_activations a WHERE a.id=act)
        IS DISTINCT FROM original
     OR (SELECT to_jsonb(g) FROM public.client_agreements g WHERE g.id=(f->>'agreement_id')::uuid)
        IS DISTINCT FROM agreement
     OR (SELECT to_jsonb(s) FROM public.agreement_acceptances s WHERE s.id=(f->>'accepted_id')::uuid)
        IS DISTINCT FROM accepted THEN RAISE EXCEPTION 'Effective terms, history or original snapshot mismatch'; END IF;
  RETURN jsonb_build_object('plan','PASS','schedule_equals_outstanding','PASS','reason_required','PASS',
    'effective_program_price_and_schedule','PASS','original_signature_and_terms_preserved','PASS',
    'membership_updated','PASS','access_preserved','PASS','history','PASS');
END $$;

CREATE OR REPLACE FUNCTION pg_temp.prove_late_receipt()
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  f jsonb:=pg_temp.signed_enrollment('total_wellness_12_annual','US');
  day date:=(clock_timestamp() AT TIME ZONE 'America/Toronto')::date;
  item jsonb; payment jsonb; schedule jsonb;
BEGIN
  item:=pg_temp.finance_rpc(f,'credit','TEST signing credit','{"amount_cents":1000000,"expected_revision":0}');
  schedule:=jsonb_build_array(jsonb_build_object('due_on',day-10,'amount_cents',2000000));
  item:=pg_temp.finance_rpc(f,'plan','TEST one outstanding installment',
    jsonb_build_object('schedule',schedule,'expected_revision',1));
  IF item->'schedule' IS DISTINCT FROM schedule OR (item->>'balance_cents')::int IS DISTINCT FROM 2000000
    THEN RAISE EXCEPTION 'Incorrect single installment'; END IF;
  payment:=jsonb_build_object('amount_cents',2000000,'method','check','currency','USD','fx_rate',1,
    'collected_on',day,'provider','TEST register','reference','TEST-'||gen_random_uuid(),'expected_revision',2);
  PERFORM pg_temp.finance_rpc(f,'receipt','TEST collected overdue balance',payment);
  item:=pg_temp.finance_rpc(f);
  IF item->>'signing_payment_state' IS DISTINCT FROM 'paid' OR item->'schedule' IS DISTINCT FROM '[]'::jsonb
     OR (item->>'balance_cents')::int IS DISTINCT FROM 0 OR (item->>'credited_cents')::int IS DISTINCT FROM 3000000
     OR (item->>'signing_credit_cents')::int IS DISTINCT FROM 1000000
    THEN RAISE EXCEPTION 'Late payment failed to settle remaining balance'; END IF;
  PERFORM pg_temp.finance_access(f,true);
  RETURN jsonb_build_object('overdue_installment','PASS','settled','PASS','balance_cents',0,
    'schedule_remaining',jsonb_array_length(item->'schedule'),'access_preserved','PASS');
END $$;

-- Exercise delayed verification and a profile linked to the wrong contact.
-- Change only synthetic data. Never infer a verified identity from an email.
CREATE OR REPLACE FUNCTION pg_temp.prove_finance_identity()
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  f jsonb:=pg_temp.signed_enrollment('total_wellness_12_annual','US');
  act uuid:=(f->>'activation_id')::uuid; client uuid:=(f->>'contact_id')::uuid;
  member uuid:=(f->>'member_id')::uuid; other uuid; item jsonb;
BEGIN
  UPDATE auth.users SET email_confirmed_at=NULL WHERE id=member AND email=f->>'email';
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing TEST identity'; END IF;
  item:=pg_temp.finance_rpc(f,'credit','TEST verified settlement with pending identity','{"amount_cents":1000000}');
  PERFORM pg_temp.as_test_user(member,f->>'email');
  IF item->>'access_status' IS DISTINCT FROM 'pending' OR public.member_paid_access_allowed() IS DISTINCT FROM false
    OR (item->>'credited_cents')::int IS DISTINCT FROM 1000000
    THEN RAISE EXCEPTION 'Unverified account received access or lost settled funds'; END IF;
  PERFORM pg_temp.as_test_user(NULL,NULL);
  UPDATE auth.users SET email_confirmed_at=now() WHERE id=member AND email=f->>'email';
  INSERT INTO public.contacts(first_name,last_name,email,country,record_kind)
    VALUES('TEST','Unrelated','test-unrelated-'||gen_random_uuid()||'@example.invalid','US','crm') RETURNING id INTO other;
  UPDATE public.profiles SET contact_id=other WHERE user_id=member AND contact_id=client;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing TEST profile'; END IF;
  PERFORM private.refresh_client_lifecycle(act);
  PERFORM pg_temp.as_test_user(member,f->>'email');
  IF public.member_paid_access_allowed() IS DISTINCT FROM false
    OR NOT EXISTS(SELECT FROM public.journey_enrollment_activations WHERE id=act AND access_status='pending')
    THEN RAISE EXCEPTION 'Wrong profile received access'; END IF;
  PERFORM pg_temp.as_test_user(NULL,NULL);
  UPDATE public.profiles SET contact_id=client WHERE user_id=member AND contact_id=other;
  PERFORM private.refresh_client_lifecycle(act);
  PERFORM pg_temp.finance_access(f,true);
  RETURN jsonb_build_object('unverified_blocked','PASS','unrelated_profile_blocked','PASS',
    'verified_identity_restored','PASS');
END $$;

-- Receive a manual payment while the member still needs to claim the account.
-- Simulate mail acceptance at the database boundary and redeem the real token
-- through the authenticated claim RPC. No token leaves this transaction.
CREATE OR REPLACE FUNCTION pg_temp.prove_finance_claim()
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  f jsonb:=pg_temp.signed_enrollment('total_wellness_12_annual','US');
  act uuid:=(f->>'activation_id')::uuid; client uuid:=(f->>'contact_id')::uuid;
  member uuid:=(f->>'member_id')::uuid; staff uuid:=(f->>'staff_id')::uuid;
  item jsonb; delivery jsonb; doc uuid; token text; claimed uuid;
BEGIN
  UPDATE public.client_access SET needs_onboarding_claim=true WHERE user_id=member AND contact_id=client;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing TEST account'; END IF;
  item:=pg_temp.finance_rpc(f,'receipt','TEST payment while account claim pending',
    jsonb_build_object('method','cash','currency','USD','amount_cents',1000000,'fx_rate',1,
      'provider','TEST register','reference','TEST-'||gen_random_uuid(),
      'collected_on',(clock_timestamp() AT TIME ZONE 'America/Toronto')::date));
  PERFORM pg_temp.as_test_user(member,f->>'email');
  IF item->>'access_status' IS DISTINCT FROM 'ready' OR public.member_paid_access_allowed() IS DISTINCT FROM false
     OR NOT EXISTS (SELECT FROM public.client_access WHERE contact_id=client AND user_id=member
       AND needs_onboarding_claim AND status='ready' AND activated_at IS NULL)
    THEN RAISE EXCEPTION 'Paid unclaimed enrollment must be ready and still inaccessible'; END IF;
  PERFORM pg_temp.as_test_user(staff,(SELECT email FROM auth.users WHERE id=staff));
  doc:=public.issue_signed_account_invitation(client,act,f->>'email');
  IF doc IS DISTINCT FROM (f->>'agreement_id')::uuid THEN RAISE EXCEPTION 'Wrong invitation agreement'; END IF;
  delivery:=public.claim_production_agreement_delivery(staff,doc);
  token:=substring(delivery->>'body' FROM '#enroll=([a-f0-9]{64})');
  IF token IS NULL OR delivery->>'recipient' IS DISTINCT FROM f->>'email'
     OR delivery->>'account_setup' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Invalid TEST delivery'; END IF;
  PERFORM public.finish_production_agreement_delivery(staff,(delivery->>'id')::uuid,'simulated:'||gen_random_uuid());
  PERFORM pg_temp.as_test_user(member,f->>'email');
  SET LOCAL ROLE authenticated;
  claimed:=public.claim_onboarding_enrollment(token);
  RESET ROLE;
  IF claimed IS DISTINCT FROM act THEN RAISE EXCEPTION 'Claim did not match paid enrollment'; END IF;
  PERFORM pg_temp.finance_access(f,true);
  RETURN jsonb_build_object('manual_payment','PASS','ready_before_claim','PASS','simulated_invitation','PASS',
    'verified_account_claim','PASS','active_after_claim','PASS');
END $$;
