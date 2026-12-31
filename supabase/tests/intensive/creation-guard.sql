-- TEST only, inside BEGIN / ROLLBACK after catalog and enrollment migrations.
-- Use only generated contacts. Exercise every program for each supported
-- market, including programs with no currently selectable product.
DO $collection$
DECLARE
  staff uuid:=gen_random_uuid();
  staff_mail text:='collection-'||staff||'@example.invalid';
  client uuid;
  p record;
  m record;
  a public.journey_enrollment_activations;
  offer record;
  checks integer:=0;
  accepted integer:=0;
  status jsonb;
BEGIN
  IF (SELECT provider_mode FROM private.payment_configuration WHERE singleton) IS DISTINCT FROM 'sandbox'
    THEN RAISE EXCEPTION 'Synthetic sandbox checks only'; END IF;
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(staff,staff_mail,now());
  INSERT INTO public.staff_access(user_id,role,status,onboarding_status,contact_scope,display_name)
    VALUES(staff,'owner','active','complete','all','TEST collection');
  UPDATE public.staff_access SET onboarding_status='complete' WHERE user_id=staff;
  PERFORM set_config('request.jwt.claim.sub',staff::text,true);
  PERFORM set_config('request.jwt.claim.role','authenticated',true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff,'role','authenticated','email',staff_mail)::text,true);
  FOR m IN SELECT * FROM (VALUES ('CA','CAD'),('US','USD'),('GB','GBP')) t(country,ccy) LOOP
    INSERT INTO public.contacts(first_name,last_name,email,country,record_kind)
      VALUES('TEST','Collection',gen_random_uuid()||'@example.invalid',m.country,'crm') RETURNING id INTO client;
    FOR p IN SELECT program_code,name FROM public.program_catalog LOOP
      a:=NULL;
      a.contact_id:=client;
      a.id:=gen_random_uuid();
      a.program_name:=p.name;
      a.program_code:=p.program_code;
      a.market_code:=m.country;
      a.currency:=m.ccy;
      a.amount_cents:=100;
      a.billing_choice:='one_time';
      a.metadata:='{"enrollment_plan":{"catalog_only":true},"external_payment":{"schedule":[{"amount_cents":100}]}}';
      BEGIN
        PERFORM private.assert_enrollment_collection(a);
        RAISE EXCEPTION 'Accepted a catalog-only selection for % %',p.name,m.ccy;
      EXCEPTION WHEN invalid_parameter_value THEN
        IF strpos(SQLERRM,p.name)=0 OR strpos(SQLERRM,m.ccy)=0 OR strpos(SQLERRM,'checkout-ready')=0 THEN RAISE; END IF;
      END;
      a.amount_cents:=NULL;
      BEGIN
        PERFORM private.assert_enrollment_collection(a);
        RAISE EXCEPTION 'Missing catalog price was treated as complimentary';
      EXCEPTION WHEN invalid_parameter_value THEN IF strpos(SQLERRM,'checkout-ready')=0 THEN RAISE; END IF; END;
      a.amount_cents:=0;
      BEGIN
        PERFORM private.assert_enrollment_collection(a);
        RAISE EXCEPTION 'Zeroed catalog selection accepted';
      EXCEPTION WHEN invalid_parameter_value THEN IF strpos(SQLERRM,'checkout-ready')=0 THEN RAISE; END IF; END;
      a.metadata:='{}';
      BEGIN
        PERFORM private.assert_enrollment_collection(a);
        RAISE EXCEPTION 'Accepted an enrollment without a price or schedule';
      EXCEPTION WHEN invalid_parameter_value THEN IF strpos(SQLERRM,'checkout-ready')=0 THEN RAISE; END IF; END;
      checks:=checks+1;
      FOR offer IN
        SELECT x.*,q.billing_cadence,q.minimum_contract_amount_cents,
          c.active AND q.active AND x.active AND x.checkout_state='sandbox_ready'
          AND q.effective_from<=now() AND (q.effective_until IS NULL OR q.effective_until>now())
          AND x.effective_from<=now() AND (x.effective_until IS NULL OR x.effective_until>now()) AS usable
        FROM public.program_catalog c JOIN public.program_product_plans q USING(program_code)
        JOIN public.program_plan_prices x USING(plan_code)
        WHERE c.program_code=p.program_code AND x.market_code=m.country AND x.currency=m.ccy
      LOOP
        a.metadata:='{}';
        a.plan_price_id:=offer.id;
        a.plan_code:=offer.plan_code;
        a.billing_cadence:=offer.billing_cadence;
        a.billing_choice:=CASE offer.billing_cadence WHEN 'annual' THEN 'one_time' ELSE 'monthly' END;
        a.merchant_route:=offer.merchant_route;
        a.minimum_contract_amount_cents:=offer.minimum_contract_amount_cents;
        a.amount_cents:=offer.amount_cents;
        BEGIN
          PERFORM private.assert_enrollment_collection(a);
          IF NOT offer.usable THEN RAISE EXCEPTION 'Accepted unavailable offer % %',offer.plan_code,m.ccy; END IF;
          accepted:=accepted+1;
        EXCEPTION WHEN invalid_parameter_value THEN IF offer.usable THEN RAISE; END IF; END;
        a.merchant_route:='wrong-market';
        BEGIN
          PERFORM private.assert_enrollment_collection(a);
          RAISE EXCEPTION 'Mismatched route accepted';
        EXCEPTION WHEN invalid_parameter_value THEN IF strpos(SQLERRM,'checkout-ready')=0 THEN RAISE; END IF; END;
        a.merchant_route:=offer.merchant_route;
        a.amount_cents:=offer.amount_cents+1;
        BEGIN
          PERFORM private.assert_enrollment_collection(a);
          RAISE EXCEPTION 'Price drift accepted';
        EXCEPTION WHEN invalid_parameter_value THEN IF strpos(SQLERRM,'checkout-ready')=0 THEN RAISE; END IF; END;
      END LOOP;
    END LOOP;
    IF m.country IN ('CA','US') THEN
      status:=public.save_production_client_plan_intent(client,'total_wellness_12_annual');
      SELECT * INTO STRICT a FROM public.journey_enrollment_activations
        WHERE contact_id=client AND id=(status->>'activation_id')::uuid;
      IF (a.plan_code,a.billing_choice,a.billing_cadence,a.amount_cents,a.currency,a.commitment_months,a.coverage_months)
          IS DISTINCT FROM ('total_wellness_12_annual'::text,'one_time'::text,'annual'::text,3000000,m.ccy,12,12)
        OR a.plan_price_id IS NULL OR (status->>'agreement_mapping_ready')::boolean IS NOT TRUE
        OR a.metadata#>>'{enrollment_plan,catalog_only}'='true' THEN
        RAISE EXCEPTION 'Wrong saved Intensive terms for %',m.ccy;
      END IF;
      SET CONSTRAINTS public.paid_enrollment_requires_collection IMMEDIATE;
      SET CONSTRAINTS public.paid_enrollment_requires_collection DEFERRED;
      BEGIN
        UPDATE public.program_plan_prices SET checkout_state='held' WHERE id=a.plan_price_id;
        PERFORM public.save_production_client_plan_intent(client,'total_wellness_12_annual');
        RAISE EXCEPTION 'Held price accepted';
      EXCEPTION WHEN invalid_parameter_value THEN IF strpos(SQLERRM,'checkout-ready')=0 THEN RAISE; END IF; END;
      BEGIN
        UPDATE public.program_plan_prices SET checkout_state='live_ready' WHERE id=a.plan_price_id;
        PERFORM private.assert_enrollment_collection(a);
        RAISE EXCEPTION 'Live state accepted in sandbox';
      EXCEPTION WHEN invalid_parameter_value THEN IF strpos(SQLERRM,'checkout-ready')=0 THEN RAISE; END IF; END;
      BEGIN
        UPDATE public.journey_enrollment_activations SET plan_price_id=NULL WHERE id=a.id;
        SET CONSTRAINTS public.paid_enrollment_requires_collection IMMEDIATE;
        RAISE EXCEPTION 'Invalid direct DB change persisted';
      EXCEPTION WHEN invalid_parameter_value THEN
        IF strpos(SQLERRM,'checkout-ready')=0 THEN RAISE; END IF;
      END;
    END IF;
  END LOOP;
  IF checks<>(SELECT count(*)*3 FROM public.program_catalog) OR accepted<2 THEN
    RAISE EXCEPTION 'Expected all program and market combinations plus two ready Intensive prices';
  END IF;
  IF has_function_privilege('authenticated','private.save_enrollment_terms(uuid,text)','EXECUTE')
    OR has_function_privilege('anon','public.enroll_with_external_schedule(uuid,text,jsonb,boolean)','EXECUTE')
    THEN RAISE EXCEPTION 'Private or anonymous save exposed'; END IF;
  PERFORM set_config('rva.test_creation_result',jsonb_build_object(
    'unsupported_pairs_rejected',checks,'available_prices_accepted',accepted,'saved_intensives',2)::text,true);
END;
$collection$;
SELECT current_setting('rva.test_creation_result')::jsonb AS enrollment_checks;
