-- psql -X -d rva_ss_regression_<name> -f tests/supersession/regressions.sql
-- Use a fresh local clone of the synthetic pre-supersession #333 rehearsal.
-- The fixture simulates founder eligibility. No production credentials or real identities.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
SET LOCAL plpgsql.check_asserts = on;

DO $isolation$
BEGIN
  IF current_database() !~ '^rva_ss_regression_[a-z0-9_]+$'
     OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
     OR inet_client_addr() IS DISTINCT FROM '127.0.0.1'::inet
     OR current_setting('session_replication_role') <> 'origin' THEN
    RAISE EXCEPTION 'A named, disposable local TCP rehearsal clone is required.';
  END IF;
  IF to_regclass('private.enrollment_supersessions') IS NOT NULL
     OR EXISTS (SELECT FROM auth.users WHERE email IS NULL OR email NOT LIKE '%@example.invalid')
     OR EXISTS (SELECT FROM public.contacts WHERE email IS NULL OR email NOT LIKE '%@example.invalid')
     OR NOT EXISTS (SELECT FROM auth.users WHERE email='test-owner@example.invalid')
     OR EXISTS (SELECT FROM public.payment_merchant_routes WHERE payment_enabled)
     OR EXISTS (SELECT FROM private.payment_requests)
     OR EXISTS (SELECT FROM public.payment_records)
     OR EXISTS (SELECT FROM private.complimentary_agreement_offers)
     OR EXISTS (SELECT FROM public.agreement_acceptances)
     OR (SELECT count(*) FROM public.client_agreements)<>2
     OR (SELECT count(*) FROM public.client_agreements g JOIN public.contacts c ON c.id=g.contact_id
         WHERE g.status='sent' AND g.agreement_key='test-foundations'
           AND c.email IN ('test-carpenter@example.invalid','test-franklin@example.invalid'))<>2 THEN
    RAISE EXCEPTION 'Expected only the synthetic #333 pre-migration fixtures with payments disabled.';
  END IF;
  IF encode(sha256(convert_to(pg_get_functiondef('private.sync_client_agreement_to_activation()'::regprocedure),
      'UTF8')),'hex') <> '5e4148550deeb2f5219e62551fdf2316784316ad77fa591a09b287936adb7db5' THEN
    RAISE EXCEPTION 'Unexpected synchronization function.';
  END IF;
END $isolation$;

CREATE TEMP TABLE expected_behavior ON COMMIT DROP AS
  SELECT oid,proowner,proacl,prosecdef,proconfig,pg_get_functiondef(oid) AS definition
  FROM pg_proc WHERE pronamespace='private'::regnamespace AND prokind='f'
    AND (proname LIKE 'full_member_trial_%' OR proname LIKE 'complimentary_%'
      OR proname IN ('sign_client_agreement','sync_client_agreement_to_activation',
        'queue_primary_client_agreement_email','agreement_requirement_matches_price','enrollment_gates_complete'));

\ir ../../supabase/migrations/20261213220820_signed_enrollment_supersession.sql

DO $permissions$
DECLARE
  p regprocedure;
  who uuid;
  subject uuid;
  activation uuid;
BEGIN
  ASSERT NOT EXISTS (
    SELECT FROM expected_behavior b LEFT JOIN pg_proc f ON f.oid=b.oid
    WHERE (f.proowner,f.proacl,f.prosecdef,f.proconfig,pg_get_functiondef(f.oid))
      IS DISTINCT FROM (b.proowner,b.proacl,b.prosecdef,b.proconfig,b.definition)
  ), 'Changed synchronization, signature, trial or complimentary implementation or privileges';
  FOREACH p IN ARRAY ARRAY[
      'public.preview_signed_enrollment_supersession(uuid,uuid,text,integer,text,integer,date,text)'::regprocedure,
      'public.supersede_signed_enrollment(uuid,uuid,text,integer,text,integer,date,text,text)'::regprocedure,
      'private.signed_enrollment_supersession(uuid,uuid,text,integer,text,integer,date,text,boolean,text)'::regprocedure
  ] LOOP
    ASSERT has_function_privilege('authenticated',p,'EXECUTE')
      AND NOT has_function_privilege('anon',p,'EXECUTE')
      AND NOT has_function_privilege('service_role',p,'EXECUTE'), 'Unexpected RPC grants';
  END LOOP;
  ASSERT NOT EXISTS (
    SELECT FROM pg_class t CROSS JOIN (VALUES ('authenticated'),('anon'),('service_role')) AS actor(role)
    WHERE t.oid IN ('private.enrollment_supersession_reviews'::regclass,'private.enrollment_supersessions'::regclass)
      AND (NOT t.relrowsecurity OR has_table_privilege(actor.role,t.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))
  ), 'Audit table exposed';
  SELECT g.contact_id,g.activation_id,ca.user_id INTO STRICT subject,activation,who
    FROM public.client_agreements g JOIN public.client_access ca ON ca.contact_id=g.contact_id
    JOIN public.contacts c ON c.id=g.contact_id WHERE c.email='test-franklin@example.invalid';
  PERFORM set_config('request.jwt.claim.sub',who::text,true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.preview_signed_enrollment_supersession(subject,activation,'catalog:total-wellness-6:one_time',
      300000,'monthly',5,current_date+30,'Unauthorized signed correction');
    RAISE EXCEPTION 'Member accessed the staff preview';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.supersede_signed_enrollment(subject,activation,'catalog:total-wellness-6:one_time',
      300000,'monthly',5,current_date+30,'Unauthorized signed correction',repeat('a',64));
    RAISE EXCEPTION 'Member accessed the staff commit';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
  ASSERT NOT EXISTS (SELECT FROM private.enrollment_supersession_reviews)
    AND NOT EXISTS (SELECT FROM private.enrollment_supersessions), 'Denied request wrote to audit';
  RAISE NOTICE 'PASS preserved definitions and security, RPC grants, private audit, member denied';
END $permissions$;

SAVEPOINT clean;
DO $price$
DECLARE
  a public.journey_enrollment_activations;
  g public.client_agreements;
  req public.program_agreement_requirements;
BEGIN
  SELECT x.* INTO STRICT a FROM public.journey_enrollment_activations x JOIN public.contacts c ON c.id=x.contact_id
    WHERE c.email='test-franklin@example.invalid';
  SELECT * INTO STRICT g FROM public.client_agreements WHERE activation_id=a.id AND status='sent';
  SELECT * INTO STRICT req FROM public.program_agreement_requirements
    WHERE agreement_template_id=g.agreement_template_id AND plan_code=a.plan_code;
  ASSERT private.enrollment_price_matches(req,a,'{"offer_billing_interval_months":9}'),'null vs null';
  UPDATE public.program_plan_prices SET metadata=metadata||'{"nmi_billing_interval_months":3}' WHERE id=a.plan_price_id;
  ASSERT NOT private.enrollment_price_matches(req,a,'{}'),'null wildcard';
  UPDATE public.client_agreements SET status='viewed' WHERE id=g.id;
  ASSERT (SELECT agreement_status='not_sent' FROM public.journey_enrollment_activations WHERE id=a.id),'wrong interval counted';
  UPDATE public.program_agreement_requirements SET billing_interval_months=3 WHERE id=req.id RETURNING * INTO req;
  ASSERT private.enrollment_price_matches(req,a,'{"offer_billing_interval_months":6}'),'wrong snapshot';
  UPDATE public.client_agreements SET status='viewed' WHERE id=g.id;
  ASSERT (SELECT agreement_status='sent' FROM public.journey_enrollment_activations WHERE id=a.id),'matching interval missed';
  UPDATE public.client_agreements SET status='declined' WHERE id=g.id;
  ASSERT (SELECT agreement_status='declined' FROM public.journey_enrollment_activations WHERE id=a.id),'decline ignored';
  RAISE NOTICE 'PASS selected price, exact null, stale snapshot, counted requirements, decline';
END $price$;
ROLLBACK TO clean;

-- Recreate each previously approved offer in isolation. Only the fixture seed
-- loads historical authorization and price records. All agreement actions run
-- with the normal triggers enabled, including signature, status and cutover.
CREATE FUNCTION pg_temp.check_offer(kind text) RETURNS void LANGUAGE plpgsql AS $fixture$
DECLARE
  trial boolean:=kind IN ('trial','single_trial');
  single_trial boolean:=kind='single_trial';
  course_only boolean:=kind='course';
  offer uuid:=gen_random_uuid();
  course uuid:=gen_random_uuid();
  template uuid:=CASE WHEN trial THEN '7b7d2e6b-54b1-45d4-a646-c54f946df301' ELSE 'a13b9079-2751-4c95-a6d7-bfc4056ffed2' END;
  version_ text:=CASE WHEN trial THEN 'COMP-20261210-FULL30-1' ELSE 'COMP-20261210-1' END;
  basehash text:='e89386bce5f75ad4d2b7d94bb0dc990532cef95484f3b62d7e290b871859f06e';
  price constant uuid:='cf832891-75af-4d48-9beb-3f61e7405128';
  a public.journey_enrollment_activations;
  m public.client_memberships;
  ca public.client_access;
  previous_member uuid:=gen_random_uuid();
  previous_grant uuid:=gen_random_uuid();
  authorized timestamptz:=now()-interval '1 hour';
  content text:='Synthetic agreement';
  h text:=encode(sha256(convert_to(content,'UTF8')),'hex');
  cg public.client_agreements;
  terms jsonb:=jsonb_build_object('client_name','Synthetic Adult','zero_due','CAD $0.00',
     'term_end','This grant ends 30 days after the Client signs, unless revoked sooner.');
  actual jsonb;
  before_counts jsonb;
  result jsonb;
  acceptance uuid;
  source_member public.client_memberships;
  source_account public.client_access;
  activity_count bigint;
  statement_id uuid;
BEGIN
  ASSERT kind IN ('trial','single_trial','founder','course');
  SELECT x.* INTO STRICT a FROM public.journey_enrollment_activations x JOIN public.contacts c ON c.id=x.contact_id
    WHERE c.email='test-franklin@example.invalid';
  SELECT * INTO STRICT ca FROM public.client_access WHERE contact_id=a.contact_id;
  SELECT * INTO STRICT m FROM public.client_memberships WHERE activation_id=a.id;
  before_counts:=private.full_member_trial_outbound_counts(ca.user_id,a.contact_id);

  SET LOCAL session_replication_role=replica;
  IF (trial AND NOT single_trial) OR course_only THEN
    INSERT INTO public.learning_courses(id,course_key,title,status) VALUES(course,'regression-course','Synthetic course','published');
  END IF;
  IF trial THEN
    UPDATE public.program_plan_prices SET id=price WHERE id=a.plan_price_id;
    UPDATE public.client_memberships SET plan_price_id=price WHERE plan_price_id=a.plan_price_id;
    UPDATE public.journey_enrollment_activations SET plan_price_id=price WHERE plan_price_id=a.plan_price_id;
    IF single_trial THEN
      previous_member:=NULL;
      previous_grant:=NULL;
      UPDATE public.client_access SET status='onboarding',activated_at=NULL WHERE contact_id=a.contact_id;
    ELSE
      INSERT INTO public.client_memberships(id,primary_contact_id,program_code,status)
        VALUES(previous_member,a.contact_id,a.program_code,'active');
      INSERT INTO public.client_course_enrollments(contact_id,membership_id,course_id)
        VALUES(a.contact_id,previous_member,course);
    END IF;
    INSERT INTO private.full_member_trial_grants
      (activation_id,contact_id,user_id,previous_membership_id,previous_course_grant_id,authorized_at,authorized_by,account_email,signer_name)
      VALUES(a.id,a.contact_id,ca.user_id,previous_member,previous_grant,authorized,'Fixture',
        (SELECT lower(email) FROM auth.users WHERE id=ca.user_id),'Synthetic Adult');
    IF NOT single_trial THEN
      INSERT INTO private.complimentary_enrollment_grants(grant_id,contact_id,user_id,course_id)
        VALUES(previous_grant,a.contact_id,ca.user_id,course);
    END IF;
  ELSIF course_only THEN
    INSERT INTO private.complimentary_enrollment_grants(grant_id,contact_id,user_id,course_id,activation_id,authorized_at,authorized_by)
      VALUES(previous_grant,a.contact_id,ca.user_id,course,a.id,authorized,'Fixture');
    UPDATE public.client_memberships SET plan_code=NULL,plan_price_id=NULL WHERE id=m.id;
  END IF;
  UPDATE public.journey_enrollment_activations SET amount_cents=0,payment_status='waived',payment_waived_at=authorized,
    metadata=CASE WHEN trial THEN '{"source":"full_member_trial"}'::jsonb WHEN course_only THEN '{"source":"free_trial"}'::jsonb
      ELSE '{"fixture":"founder"}'::jsonb END,
    plan_code=CASE WHEN course_only THEN NULL ELSE plan_code END,
    plan_price_id=CASE WHEN course_only THEN NULL ELSE plan_price_id END,
    agreement_status='not_sent',merchant_route=NULL,payment_provider=NULL,
    payment_waiver_reason=CASE WHEN course_only THEN 'course-only free trial' ELSE '30-day full member trial' END
    WHERE id=a.id RETURNING * INTO a;
  UPDATE public.client_access SET membership_id=CASE WHEN trial AND NOT single_trial THEN previous_member ELSE m.id END,
    needs_onboarding_claim=false WHERE contact_id=a.contact_id;
  INSERT INTO public.agreement_templates(id,name,agreement_key,version,content_text,content_hash,status,audience,document_type,requires_signature)
    VALUES(template,'Synthetic agreement','revitalized-academy-complimentary-client-contract',version_,content,basehash,'published','client','client_contract',true);
  INSERT INTO private.complimentary_agreement_offers(agreement_id,activation_id,contact_id,template_id,membership_id,
      recipient_user_id,grant_kind,authorized_at,authorized_by,merge_values,rendered_content_hash,course_trial_grant_id,course_id)
    VALUES(offer,a.id,a.contact_id,template,m.id,ca.user_id,CASE WHEN course_only THEN 'free_trial' ELSE 'founder_comp' END,
      authorized,'Fixture',terms,h,CASE WHEN course_only THEN previous_grant END,CASE WHEN course_only THEN course END);
  SET LOCAL session_replication_role=origin;
  ASSERT private.complimentary_enrollment_grant_is_valid(a),'grant setup';
  INSERT INTO public.client_agreements(id,contact_id,membership_id,activation_id,agreement_template_id,agreement_key,template_version,
      content_hash,status,required_client_signatures,merge_values,rendered_content_text,rendered_content_hash,company_approved_at,company_approver_name)
    VALUES(offer,a.contact_id,m.id,a.id,template,'revitalized-academy-complimentary-client-contract',version_,basehash,
      'not_sent',1,terms,content,h,authorized,'Fixture') RETURNING * INTO cg;
  ASSERT private.enrollment_terms_locked(a),'grant not protected';
  IF trial THEN
    -- A pending waived full-member trial must never be converted to paid terms.
    SELECT * INTO STRICT a FROM public.journey_enrollment_activations WHERE id=a.id;
    SELECT * INTO STRICT source_member FROM public.client_memberships WHERE id=m.id;
    SELECT * INTO STRICT source_account FROM public.client_access WHERE contact_id=a.contact_id;
    SELECT count(*) INTO activity_count FROM public.contact_activity WHERE contact_id=a.contact_id;
    ASSERT private.full_member_trial_waiver_is_valid(a) AND a.amount_cents=0 AND a.payment_status='waived'
      AND a.agreement_status='not_sent' AND a.access_status='pending' AND cg.status='not_sent'
      AND private.enrollment_terms_locked(a) AND source_account.membership_id=coalesce(previous_member,m.id),
      'requires a pending, valid zero-dollar full-member trial';
    PERFORM set_config('request.jwt.claim.sub',(SELECT id::text FROM auth.users WHERE email='test-owner@example.invalid'),true);
    PERFORM private.require_production_enrollment_owner(a.contact_id);
    SET LOCAL ROLE authenticated;
    BEGIN
      PERFORM public.preview_signed_enrollment_supersession(a.contact_id,a.id,'catalog:total-wellness-6:one_time',
          300000,'monthly',5,current_date+30,'Denied trial conversion test');
      RAISE EXCEPTION 'Owner was allowed to preview replacement of an unsigned trial';
    EXCEPTION WHEN invalid_parameter_value THEN
      ASSERT SQLERRM LIKE 'Reopen the current signed enrollment.%','Wrong reason for trial refusal';
    END;
    RESET ROLE;
    ASSERT (SELECT x=a FROM public.journey_enrollment_activations x WHERE x.id=a.id)
      AND (SELECT x=source_member FROM public.client_memberships x WHERE x.id=m.id)
      AND (SELECT x=source_account FROM public.client_access x WHERE x.contact_id=a.contact_id)
      AND (SELECT x=cg FROM public.client_agreements x WHERE x.id=offer)
      AND (SELECT count(*)=activity_count FROM public.contact_activity WHERE contact_id=a.contact_id)
      AND NOT EXISTS (SELECT FROM private.enrollment_supersession_reviews)
      AND NOT EXISTS (SELECT FROM private.enrollment_supersessions)
      AND NOT EXISTS (SELECT FROM public.agreement_acceptances)
      AND NOT EXISTS (SELECT FROM private.external_enrollment_deposits)
      AND NOT EXISTS (SELECT FROM private.external_enrollment_receipts)
      AND private.full_member_trial_outbound_counts(ca.user_id,a.contact_id)=before_counts,
      'Denied trial preview changed terms, member records, payments, audit, signatures or outbound activity';
    RAISE NOTICE 'PASS unsigned full-member trial remains locked, owner preview denied, no changes';
    ASSERT private.verified_zero_enrollment(a),'verified waiver must support a zero statement';
    ASSERT public.production_client_enrollment_state(a.contact_id)->>'verified_zero_due'='true','staff cannot verify zero';
    -- An unverified, unreserved login cannot issue a statement or start the trial.
    BEGIN
      UPDATE auth.users SET email_confirmed_at=NULL WHERE id=ca.user_id;
      IF single_trial THEN
        ASSERT private.enrollment_identity_issue(a) LIKE '%verify their account email%';
        ASSERT private.full_member_trial_signed_at(a) IS NULL AND NOT private.full_member_trial_term_open(a);
        ASSERT public.production_client_enrollment_state(a.contact_id)->>'signing_blocker' LIKE '%verify their account email%';
      END IF;
      ASSERT NOT private.verified_zero_enrollment(a),'unverified account must be blocked';
      ASSERT NOT private.full_member_trial_offer_matches(cg),'blocked trial should not pass offer verification';
      PERFORM public.issue_enrollment_payment_link(a.contact_id,a.id,0,0);
      RAISE EXCEPTION 'Unexpected statement on invalid waiver';
    EXCEPTION WHEN invalid_parameter_value THEN
      ASSERT SQLERRM LIKE 'Check the verified account%','unexpected invalid-waiver error';
    END;
    BEGIN
      PERFORM public.issue_enrollment_payment_link(a.contact_id,a.id,0,0,100,'Cannot charge a trial');
      RAISE EXCEPTION 'Owner could set an amount on waived terms';
    EXCEPTION WHEN invalid_parameter_value THEN
      ASSERT SQLERRM LIKE 'Request up to%','unexpected trial amount error';
    END;
    SET LOCAL ROLE authenticated;
    result:=public.issue_enrollment_payment_link(a.contact_id,a.id,0,0);
    ASSERT result @> '{"amount_cents":0,"kind":"statement","currency":"CAD"}' AND result->>'path' LIKE '/member/#payment/%';
    statement_id:=split_part(result->>'path','/',4)::uuid;
    PERFORM set_config('request.jwt.claim.sub',ca.user_id::text,true);
    ASSERT public.my_enrollment_payment_link(statement_id)->>'activation_id'=a.id::text,'trial statement scope';
    RESET ROLE;
    ASSERT NOT EXISTS(SELECT FROM private.payment_requests WHERE activation_id=a.id);
    RAISE NOTICE 'PASS trial unverified denied, positive amount denied, verified $0 statement without gateway';
  END IF;
  PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  ASSERT NOT private.enrollment_portal_offer(cg),'wrong account offer';
  PERFORM set_config('request.jwt.claim.sub',ca.user_id::text,true);
  result:=public.my_onboarding_context();
  ASSERT jsonb_array_length(result->'agreements')=1,'hidden or paid draft exposed';
  actual:=result#>'{agreements,0}';
  ASSERT actual->>'client_agreement_id'=offer::text AND actual->>'status'='not_sent'
    AND actual->>'portal_offer'='true' AND actual->>'signer_role'='primary_client','portal-only offer';
  UPDATE public.client_agreements SET status='viewed' WHERE id=offer;
  ASSERT public.my_onboarding_context()#>>'{agreements,0,signer_role}'='primary_client','viewed offer';
  ASSERT (SELECT agreement_status='not_sent' FROM public.journey_enrollment_activations WHERE id=a.id),'early sync';
  acceptance:=public.sign_client_agreement_atomic(offer,
    '[{"signer_role":"primary_client","signer_name":"Synthetic Adult"}]',h,'local verification');
  SELECT * INTO STRICT a FROM public.journey_enrollment_activations WHERE id=a.id;
  ASSERT a.agreement_status='signed' AND a.agreement_signed_at IS NOT NULL,'signed';
  ASSERT (SELECT content_hash=h AND signed_by_user_id=ca.user_id FROM public.agreement_acceptances WHERE id=acceptance);
  ASSERT private.enrollment_gates_complete(a)=NOT course_only,'incorrect gate';
  ASSERT a.access_status=CASE WHEN course_only THEN 'pending' ELSE 'active' END,'incorrect access';
  IF trial THEN
    ASSERT (SELECT membership_id=m.id FROM public.client_access WHERE contact_id=a.contact_id),'new membership';
    IF NOT single_trial THEN
      ASSERT (SELECT membership_id=m.id FROM public.client_course_enrollments WHERE contact_id=a.contact_id AND course_id=course),'course transfer';
      ASSERT (SELECT revoked_at IS NOT NULL FROM private.complimentary_enrollment_grants WHERE grant_id=previous_grant),'grant revoked';
    END IF;
    ASSERT (SELECT ends_at-starts_at=interval '720 hours' AND starts_at=a.agreement_signed_at FROM public.client_memberships WHERE id=m.id),'term';
  END IF;
  ASSERT private.full_member_trial_outbound_counts(ca.user_id,a.contact_id)=before_counts,'unexpected dispatch or payment';
  -- An unrelated decline has its own normal staff notification. Test it separately.
  UPDATE public.client_agreements SET status='declined' WHERE activation_id=a.id AND id<>offer;
  ASSERT FOUND,'missing paid draft';
  ASSERT (SELECT agreement_status='signed' AND agreement_signed_at=a.agreement_signed_at
    FROM public.journey_enrollment_activations WHERE id=a.id),'unrelated paid change';
  RAISE NOTICE 'PASS % portal offer, recipient, signed state, access, unrelated draft and outbound counts',kind;
END $fixture$;

SAVEPOINT before_offer;
SELECT pg_temp.check_offer('single_trial');
ROLLBACK TO before_offer;
SELECT pg_temp.check_offer('trial');
ROLLBACK TO before_offer;
SELECT pg_temp.check_offer('founder');
ROLLBACK TO before_offer;
SELECT pg_temp.check_offer('course');
ROLLBACK;
