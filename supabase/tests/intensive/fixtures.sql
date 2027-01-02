-- TEST only. Concatenate inside a single BEGIN / ROLLBACK harness.
-- Use random TEST identities. No SMTP or provider calls occur in this file.
CREATE OR REPLACE FUNCTION pg_temp.as_test_user(p_id uuid,p_email text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub',coalesce(p_id::text,''),true);
  PERFORM set_config('request.jwt.claim.role',CASE WHEN p_id IS NULL THEN '' ELSE 'authenticated' END,true);
  PERFORM set_config('request.jwt.claims',CASE WHEN p_id IS NULL THEN '{}' ELSE
    jsonb_build_object('sub',p_id,'role','authenticated','email',p_email,'aal','aal1')::text END,true);
END $$;

CREATE OR REPLACE FUNCTION pg_temp.signed_enrollment(p_plan_code text,p_country text DEFAULT 'CA',
  p_reissue boolean DEFAULT false,p_unsigned boolean DEFAULT false,p_before_contract boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  staff uuid:=gen_random_uuid(); member uuid:=gen_random_uuid(); client uuid;
  staff_mail text:='test-staff-'||staff::text||'@example.invalid';
  member_mail text:='test-member-'||member::text||'@example.invalid';
  state jsonb; a public.journey_enrollment_activations; tpl public.agreement_templates;
  fields jsonb; agreement uuid; accepted uuid; rendered_hash text; old_copy uuid;
BEGIN
  IF (SELECT provider_mode FROM private.payment_configuration WHERE singleton) IS DISTINCT FROM 'sandbox'
     OR p_country NOT IN ('CA','US') THEN RAISE EXCEPTION 'Sandbox TEST only'; END IF;
  INSERT INTO auth.users(id,email,email_confirmed_at,role,aud,is_anonymous)
    VALUES (staff,staff_mail,now(),'authenticated','authenticated',false),
           (member,member_mail,now(),'authenticated','authenticated',false);
  INSERT INTO public.staff_access(user_id,role,status,onboarding_status,contact_scope,display_name)
    VALUES(staff,'owner','active','complete','all','TEST Staff');
  UPDATE public.staff_access SET onboarding_status='complete' WHERE user_id=staff;
  SELECT contact_id INTO client FROM public.profiles WHERE user_id=member;
  IF client IS NULL THEN
    INSERT INTO public.contacts(first_name,last_name,email,country,state,record_kind)
      VALUES('TEST','Member',member_mail,p_country,CASE WHEN p_country='CA' THEN 'ON' ELSE 'NY' END,'crm')
      RETURNING id INTO client;
    INSERT INTO public.profiles(user_id,contact_id) VALUES(member,client);
  ELSE
    UPDATE public.contacts SET first_name='TEST',last_name='Member',country=p_country,
       state=CASE WHEN p_country='CA' THEN 'ON' ELSE 'NY' END,record_kind='crm' WHERE id=client AND email=member_mail;
  END IF;
  PERFORM pg_temp.as_test_user(staff,staff_mail);
  IF p_plan_code='catalog:total-wellness-12:one_time' THEN
    state:=pg_temp.create_legacy(client,p_country,staff);
  ELSIF p_plan_code='catalog:test-coaching:one_time' AND current_database() ~ '^rva_gate_[0-9]+_[0-9]+$' THEN
    state:=public.enroll_with_external_schedule(client,p_plan_code,jsonb_build_object(
      'currency',CASE WHEN p_country='CA' THEN 'CAD' ELSE 'USD' END,
      'p_expected_total_cents',120000,'p_deposit_cents',0,'p_threshold_cents',40000,
      'p_deposit_frequency','weekly','p_deposit_installment_count',2,'p_deposit_first_due_date',current_date+7,
      'p_frequency','monthly','p_installment_count',4,'p_first_due_date',current_date+35),false);
  ELSE
    state:=public.save_production_client_plan_intent(client,p_plan_code);
  END IF;
  SELECT * INTO STRICT a FROM public.journey_enrollment_activations
    WHERE contact_id=client AND id=(state->>'activation_id')::uuid AND payment_status='pending';
  UPDATE public.client_access SET user_id=member,needs_onboarding_claim=false
    WHERE contact_id=client AND status IN ('onboarding','invited','ready');
  IF NOT FOUND THEN RAISE EXCEPTION 'TEST onboarding not provisioned'; END IF;
  IF p_before_contract THEN
    PERFORM pg_temp.as_test_user(NULL,NULL);
    RETURN jsonb_build_object('staff_id',staff,'member_id',member,'email',member_mail,
      'contact_id',client,'activation_id',a.id,'agreement_sent','PENDING','agreement_signed','PENDING');
  END IF;
  SELECT t.* INTO STRICT tpl FROM public.program_agreement_requirements r
    JOIN public.agreement_templates t ON t.id=r.agreement_template_id
    WHERE r.program_code=a.program_code AND r.plan_code IS NOT DISTINCT FROM a.plan_code
      AND r.active AND r.required AND (r.currency IS NULL OR r.currency=a.currency)
      AND (r.billing_choice IS NULL OR r.billing_choice=a.billing_choice)
      AND t.status='published' AND t.audience='client' AND t.document_type='client_contract';
  SELECT coalesce(jsonb_object_agg(k,CASE k WHEN 'client_name' THEN 'TEST Member'
    WHEN 'client_email' THEN member_mail WHEN 'program_name' THEN a.program_name
    WHEN 'currency' THEN a.currency WHEN 'effective_date' THEN current_date::text
    ELSE 'TEST fixture' END),'{}'::jsonb)
    INTO fields FROM jsonb_array_elements_text(tpl.merge_schema->'required') AS x(k);
  IF p_reissue THEN
    INSERT INTO public.client_agreements(contact_id,activation_id,membership_id,agreement_template_id,
      agreement_key,template_version,content_hash,status,sent_at,created_by)
    SELECT client,a.id,m.id,t.id,t.agreement_key,t.version,t.content_hash,'not_sent',now(),staff
    FROM public.client_memberships m CROSS JOIN public.agreement_templates t
    WHERE m.activation_id=a.id AND t.id<>tpl.id AND t.agreement_key=tpl.agreement_key
    ORDER BY t.created_at DESC LIMIT 1 RETURNING id INTO old_copy;
    IF old_copy IS NULL THEN RAISE EXCEPTION 'Missing TEST original'; END IF;
  END IF;
  agreement:=public.prepare_client_contract(client,tpl.id,fields,true);
  SELECT rendered_content_hash INTO STRICT rendered_hash FROM public.client_agreements
    WHERE id=agreement AND activation_id=a.id AND status='sent' AND sent_at IS NOT NULL;
  IF NOT p_unsigned THEN
    PERFORM pg_temp.as_test_user(member,member_mail);
    accepted:=public.sign_client_agreement_atomic(agreement,
      '[{"signer_role":"primary_client","signer_name":"TEST Member"}]'::jsonb,rendered_hash);
    IF NOT EXISTS(SELECT FROM public.agreement_acceptances s JOIN public.client_agreements g
      ON g.id=s.client_agreement_id WHERE s.id=accepted AND s.signed_by_user_id=member
      AND s.accepted_terms AND s.content_hash=rendered_hash AND g.id=agreement AND g.status='signed')
      THEN RAISE EXCEPTION 'TEST signature missing'; END IF;
  END IF;
  PERFORM pg_temp.as_test_user(NULL,NULL);
  RETURN jsonb_build_object('staff_id',staff,'member_id',member,'email',member_mail,'contact_id',client,
    'activation_id',a.id,'agreement_id',agreement,'template_id',tpl.id,'withdrawn_id',old_copy,
    'accepted_id',accepted,'enrollment','PASS','agreement_sent','PASS',
    'agreement_signed',CASE WHEN p_unsigned THEN 'PENDING' ELSE 'PASS' END);
END $$;
