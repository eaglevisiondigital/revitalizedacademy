-- Disposable local clone of the #333 rehearsal only. No credentials from a hosted environment.
-- Run once, before the forward migration, to exercise a genuinely pre-existing signature.
BEGIN;
DO $setup$
DECLARE
  subject uuid;
  signer uuid;
  -- A second, separate counterfactual run can specify SET rva_fixture.monthly='yes'.
  -- It uses a different synthetic price, never changes the approved six-month price.
  literal_monthly constant boolean := coalesce(current_setting('rva_fixture.monthly',true)='yes',false);
  interval_months constant integer := CASE WHEN literal_monthly THEN 1 ELSE 6 END;
  minimum_cents constant integer := CASE WHEN literal_monthly THEN 284400 ELSE 47400 END;
  price constant uuid := CASE WHEN literal_monthly THEN '4e8a3160-413d-40cf-a999-000000000003'::uuid
                    ELSE '0e85c788-462b-415b-a915-54c239f24ff1'::uuid END;
  staff uuid;
  addr text;
  given text;
  surname text;
  tpl constant uuid := 'eb0dabbf-1f08-4543-9720-24df1e666a50';
  template_copy constant text := $fixture$SYNTHETIC TEST ONLY. No legal effect.
Date {{effective_date}}
Member {{client_name}}
Program {{program_level}}
Term {{term_duration}}
Deposit {{good_faith_deposit}}
Payment {{adjusted_billing_payment}}
Billing interval in months {{billing_interval_months}}
Approved by {{company_approver_name}} on {{company_approval_date}}
{{appendix_a_plan_structure}}
{{secondary_client_name}}{{secondary_client_clause}}{{special_conditions}}$fixture$;
  outcome jsonb;
  original uuid;
  rendered_hash text;
  accepted uuid;
BEGIN
  IF current_database() !~ '^rva_ss_[a-z0-9_]+$' OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
     OR inet_client_addr() IS DISTINCT FROM '127.0.0.1'::inet OR current_setting('session_replication_role')<>'origin'
     OR EXISTS (SELECT FROM auth.users WHERE email IS NULL OR email NOT LIKE '%@example.invalid')
     OR EXISTS (SELECT FROM public.contacts WHERE email IS NULL OR email NOT LIKE '%@example.invalid')
     OR NOT private.production_client_agreement_publication_released()
     OR EXISTS (SELECT FROM public.payment_merchant_routes WHERE payment_enabled)
  THEN RAISE EXCEPTION 'Use a fresh, synthetic-only #333 rehearsal database on loopback with payments disabled'; END IF;

  SELECT id INTO STRICT staff FROM auth.users WHERE email='test-owner@example.invalid';
  INSERT INTO public.program_product_plans(plan_code,program_code,display_name,billing_cadence,
    minimum_commitment_months,coverage_months,minimum_contract_amount_cents,post_commitment_behavior,active)
  VALUES('holistic_foundations_6_month','holistic-foundations','6-Month Holistic Foundations','monthly',6,6,minimum_cents,'ends',true);
  INSERT INTO public.program_plan_prices(id,plan_code,market_code,country_code,currency,amount_cents,
    merchant_route,checkout_state,metadata)
  VALUES(price,'holistic_foundations_6_month','CA','CA','CAD',47400,
    'CA_AUTHORIZE_NET','held',jsonb_build_object('nmi_billing_interval_months',interval_months));
  -- Synthetic text. The published template identity, version and merge-field names match the approved mapping.
  INSERT INTO public.agreement_templates(id,agreement_key,name,version,content_text,status,audience,document_type,merge_schema)
  VALUES(tpl,'revitalized-academy-client-contract','ReVitalized Academy New Client Agreement','MK7-6-MONTH',
    template_copy,'published','client','client_contract',
    '{"optional":["secondary_client_name","secondary_client_clause","special_conditions"],
     "required":["effective_date","client_name","program_level","term_duration","good_faith_deposit","company_approver_name",
       "company_approval_date","appendix_a_plan_structure","adjusted_billing_payment","billing_interval_months"]}');
  INSERT INTO public.program_agreement_requirements(program_code,agreement_template_id,required,active,billing_choice,
    currency,plan_code,billing_interval_months)
  VALUES('holistic-foundations',tpl,true,true,'monthly',NULL,'holistic_foundations_6_month',interval_months);

  -- The cloned #333 fixture had a synthetic Intensive contract. Restore the pre-config state here.
  UPDATE public.program_agreement_requirements SET active=false
    WHERE program_code='total-wellness-6' AND agreement_template_id IN
      (SELECT id FROM public.agreement_templates WHERE agreement_key='test-intensive');
  UPDATE public.program_catalog SET name='6-Month Intensive',pricing=pricing-'currency'
    WHERE program_code='total-wellness-6' AND (pricing->>'one_time_cents')::int=900000;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing synthetic Intensive program'; END IF;

  -- Two different verified users, same signed terms and price. Only the first is corrected.
  FOR subject, signer, addr, given, surname IN
    VALUES ('4e8a3160-413d-40cf-a999-000000000001'::uuid,'4e8a3160-413d-40cf-a999-000000000002'::uuid,
            'supersede-client@example.invalid','Casey','Supersession'),
           ('4e8a3160-413d-40cf-a999-000000000004'::uuid,'4e8a3160-413d-40cf-a999-000000000005'::uuid,
            'unchanged-control@example.invalid','Riley','Control')
  LOOP
    PERFORM set_config('request.jwt.claim.sub',staff::text,true);
    INSERT INTO public.contacts(id,first_name,last_name,email,country,state,record_kind)
    VALUES(subject,given,surname,addr,'CA','ON','crm');
    INSERT INTO auth.users(instance_id,id,aud,role,email,email_confirmed_at,encrypted_password,
      confirmation_token,recovery_token,email_change_token_new,email_change,raw_app_meta_data,
      raw_user_meta_data,created_at,updated_at)
    VALUES('00000000-0000-0000-0000-000000000000',signer,'authenticated','authenticated',addr,now(),
      extensions.crypt(gen_random_uuid()::text,extensions.gen_salt('bf')),'','','','',
      '{"provider":"email","providers":["email"]}',jsonb_build_object('first_name',given,'last_name',surname),now(),now());
    INSERT INTO auth.identities(provider_id,user_id,provider,identity_data,created_at,updated_at)
    VALUES(signer::text, signer,'email',jsonb_build_object('sub',signer::text,'email',addr,'email_verified',true),now(),now());
    INSERT INTO public.notification_preferences(user_id) VALUES(signer) ON CONFLICT DO NOTHING;
    UPDATE public.notification_preferences SET email_messages=false,sms_messages=false,email_coaching_reminders=false,
      sms_coaching_reminders=false,email_program_updates=false,sms_program_updates=false,email_billing_alerts=false,
      sms_billing_alerts=false,push_messages=false,push_coaching_reminders=false,push_program_updates=false,push_billing_alerts=false
    WHERE user_id=signer;

    outcome:=public.save_production_client_plan_intent(subject,'holistic_foundations_6_month');
    original:=public.assign_enrollment_agreement(subject,tpl,jsonb_build_object(
      'effective_date',current_date,'client_name',given||' '||surname,'program_level','6-Month Holistic Foundations',
      'term_duration','6 months','good_faith_deposit','CAD 0.00','company_approver_name','TEST Owner',
      'company_approval_date',current_date,'appendix_a_plan_structure',
      CASE WHEN literal_monthly THEN 'CAD 474.00 monthly for six months' ELSE 'CAD 474.00 for six months' END,
      'adjusted_billing_payment','CAD 474.00','billing_interval_months',interval_months,
      'secondary_client_name','','secondary_client_clause','','special_conditions',''),false);
    SELECT rendered_content_hash INTO STRICT rendered_hash FROM public.client_agreements WHERE id=original;
    PERFORM set_config('request.jwt.claim.sub',signer::text,true);
    accepted:=public.sign_client_agreement_atomic(original,
      jsonb_build_array(jsonb_build_object('signer_role','primary_client','signer_name',given||' '||surname)),
      rendered_hash,'local pre-existing signature');
    IF NOT EXISTS (
      SELECT FROM public.journey_enrollment_activations a JOIN public.client_agreements g ON g.activation_id=a.id
      JOIN public.agreement_acceptances accepted_row ON accepted_row.client_agreement_id=g.id
      JOIN public.client_memberships m ON m.id=g.membership_id JOIN public.client_access ca ON ca.membership_id=m.id
      WHERE a.contact_id=subject AND a.program_code='holistic-foundations' AND a.plan_code='holistic_foundations_6_month'
        AND a.plan_price_id=price AND a.minimum_contract_amount_cents=minimum_cents
        AND (outcome->>'billing_interval_months')::int=interval_months AND a.amount_cents=47400 AND a.currency='CAD' AND a.billing_choice='monthly'
        AND a.payment_status='pending' AND a.access_status='pending' AND a.agreement_status='signed' AND a.agreement_signed_at IS NOT NULL
        AND g.id=original AND g.status='signed' AND accepted_row.id=accepted AND accepted_row.content_hash=rendered_hash
        AND m.status='pending' AND ca.user_id=signer AND NOT ca.needs_onboarding_claim AND private.enrollment_terms_locked(a)
    ) THEN RAISE EXCEPTION 'Original signed fixture shape mismatch'; END IF;
  END LOOP;
  RAISE NOTICE 'PASS two independent signed Foundations records, CAD 474.00, monthly cadence, interval % month(s), pending access and payment.',interval_months;
END
$setup$;
COMMIT;
