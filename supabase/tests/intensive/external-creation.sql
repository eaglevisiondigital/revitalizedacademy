-- Requires the December enrollment terms migration. Run transactionally on
-- a disposable sandbox. Pending state and private receipts are checked in SQL.
DO $external$
DECLARE
  staff uuid:=gen_random_uuid();
  client uuid;
  code text;
  p text;
  s jsonb;
  offer record;
  result jsonb;
  cents integer:=120000;
  a public.journey_enrollment_activations;
BEGIN
  IF (SELECT provider_mode FROM private.payment_configuration WHERE singleton) IS DISTINCT FROM 'sandbox'
    THEN RAISE EXCEPTION 'Synthetic sandbox checks only'; END IF;
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(staff,staff||'@example.invalid',now());
  INSERT INTO public.staff_access(user_id,role,status,onboarding_status,contact_scope,display_name)
    VALUES(staff,'owner','active','complete','all','TEST installments');
  UPDATE public.staff_access SET onboarding_status='complete' WHERE user_id=staff;
  PERFORM set_config('request.jwt.claim.sub',staff::text,true);
  PERFORM set_config('request.jwt.claim.role','authenticated',true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff,'role','authenticated')::text,true);
  FOR offer IN SELECT * FROM (VALUES ('CA','CAD'),('US','USD'),('GB','GBP')) m(country,ccy) LOOP
    code:='test-schedule-'||lower(offer.ccy);
    INSERT INTO public.program_catalog(program_code,name,program_type,active,pricing)
      VALUES(code,'TEST external '||offer.ccy,'coaching',true,
        jsonb_build_object('one_time_cents',cents,'currency',offer.ccy));
    INSERT INTO public.contacts(first_name,last_name,email,country,record_kind)
      VALUES('TEST','Installments',gen_random_uuid()||'@example.invalid',offer.country,'crm') RETURNING id INTO client;
    p:='catalog:'||code||':one_time';
    s:=jsonb_build_object('currency',offer.ccy,'p_expected_total_cents',cents,'p_deposit_cents',0,
      'p_threshold_cents',40000,'p_deposit_frequency','weekly','p_deposit_installment_count',2,
      'p_deposit_first_due_date',current_date+7,'p_frequency','monthly','p_installment_count',4,
      'p_first_due_date',current_date+35);
    BEGIN
      PERFORM public.save_production_client_plan_intent(client,p);
      RAISE EXCEPTION 'Standalone catalog assignment accepted';
    EXCEPTION WHEN invalid_parameter_value THEN
      IF strpos(SQLERRM,'checkout-ready')=0 OR strpos(SQLERRM,offer.ccy)=0 THEN RAISE; END IF;
    END;
    result:=public.enroll_with_external_schedule(client,p,s,true);
    IF (result->>'total_cents')::int IS DISTINCT FROM cents
      OR jsonb_array_length(result->'schedule') IS DISTINCT FROM 4
      OR jsonb_array_length(result->'deposit_schedule') IS DISTINCT FROM 2
      THEN RAISE EXCEPTION 'Unexpected external schedule preview'; END IF;
    BEGIN
      PERFORM public.enroll_with_external_schedule(client,p,s||'{"p_installment_count":0}',false);
      RAISE EXCEPTION 'Malformed schedule accepted';
    EXCEPTION WHEN invalid_parameter_value THEN
      IF strpos(SQLERRM,'installments')=0 THEN RAISE; END IF;
    END;
    IF EXISTS(SELECT FROM public.journey_enrollment_activations WHERE contact_id=client)
      OR EXISTS(SELECT FROM public.client_memberships WHERE primary_contact_id=client)
      OR EXISTS(SELECT FROM private.external_enrollment_deposits WHERE contact_id=client)
    THEN RAISE EXCEPTION 'Failed validation or preview left partial state'; END IF;
    result:=public.enroll_with_external_schedule(client,p,s,false);
    SELECT * INTO STRICT a FROM public.journey_enrollment_activations
      WHERE id=(result->>'activation_id')::uuid AND contact_id=client;
    IF a.payment_status IS DISTINCT FROM 'pending' OR a.access_status IS DISTINCT FROM 'pending'
      OR private.enrollment_payment_satisfied(a) IS NOT FALSE
      OR NOT EXISTS (SELECT FROM private.external_enrollment_deposits d WHERE d.activation_id=a.id
        AND d.contact_id=client AND d.currency=offer.ccy AND d.recorded_by=staff AND d.total_cents=cents
        AND d.deposit_cents=0 AND d.threshold_cents=40000
        AND jsonb_array_length(d.terms->'schedule')=4 AND jsonb_array_length(d.terms->'deposit_schedule')=2)
    THEN RAISE EXCEPTION 'Missing real schedule or incorrect activation state for %',offer.ccy; END IF;
    SET CONSTRAINTS public.paid_enrollment_requires_collection IMMEDIATE;
    SET CONSTRAINTS public.paid_enrollment_requires_collection DEFERRED;
    BEGIN
      UPDATE private.external_enrollment_deposits SET terms=terms||'{"schedule":[]}' WHERE activation_id=a.id;
      PERFORM private.assert_enrollment_collection(a);
      RAISE EXCEPTION 'Tampered external installments accepted';
    EXCEPTION WHEN invalid_parameter_value THEN
      IF strpos(SQLERRM,'checkout-ready')=0 THEN RAISE; END IF;
    END;
  END LOOP;
END;
$external$;
SELECT 'External schedules accepted atomically in CAD, USD and GBP' AS external_checks;
