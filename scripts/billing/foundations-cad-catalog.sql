-- Manual, atomic catalog migration. Apply via the reviewed release only after
-- independently checking the target project and its app origin. No scheduling,
-- mandates, member edits, agreement changes or new permissions. The legacy
-- save RPC accepts an arbitrary status. It must stay closed for these plans
-- until a separately reviewed path verifies both consent and payment.
DO $catalog$
DECLARE
  terms CONSTANT jsonb := '[
    {"code":"holistic_foundations_monthly_99","label":"Monthly","months":1, "minimum":3, "cents":9900},
    {"code":"holistic_foundations_3_month",   "label":"3 months prepaid","months":3,"minimum":3,"cents":26700},
    {"code":"holistic_foundations_6_month",   "label":"6 months prepaid","months":6,"minimum":6,"cents":47400},
    {"code":"holistic_foundations_annual",    "label":"12 months prepaid","months":12,"minimum":12,"cents":82800}
  ]';
  -- Compare the installed function body on replay. Never replace a newer guard.
  guard_body CONSTANT text := $guard$
BEGIN
  IF TG_RELID = 'public.billing_plans'::regclass THEN
    IF TG_OP = 'TRUNCATE'
       OR (TG_OP <> 'INSERT' AND OLD.program_code = 'holistic-foundations')
       OR (TG_OP <> 'DELETE' AND NEW.program_code = 'holistic-foundations') THEN
      RAISE EXCEPTION 'Holistic Foundations uses fixed prices.' USING ERRCODE = '42501';
    END IF;
  ELSIF TG_RELID = 'public.membership_subscriptions'::regclass THEN
    IF EXISTS (SELECT FROM public.billing_plans
               WHERE id = NEW.billing_plan_id AND program_code = 'holistic-foundations')
       OR EXISTS (SELECT FROM public.client_memberships
                  WHERE id = NEW.membership_id AND program_code = 'holistic-foundations') THEN
      RAISE EXCEPTION 'Holistic Foundations subscriptions require member payment and saved method approval.'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    RAISE EXCEPTION 'Unexpected billing guard target';
  END IF;
  RETURN NULL; -- AFTER ROW or BEFORE TRUNCATE
END
$guard$;
  installed oid;
  matched integer;
BEGIN
  PERFORM set_config('lock_timeout','2s',true);
  IF current_user <> 'postgres' OR NOT EXISTS (
    SELECT FROM public.app_runtime_config WHERE config_key='client_onboarding'
      AND active AND config_value->>'origin'='https://revitalizedacademy.com'
  ) THEN
    RAISE EXCEPTION 'Verify the project owner and onboarding origin before applying';
  END IF;

  LOCK TABLE public.program_product_plans,public.program_plan_prices IN SHARE MODE;
  LOCK TABLE public.billing_plans,public.membership_subscriptions IN SHARE ROW EXCLUSIVE MODE;
  IF EXISTS (SELECT FROM pg_class WHERE oid IN ('public.billing_plans'::regclass,
        'public.membership_subscriptions'::regclass,'public.client_memberships'::regclass)
        AND (NOT relrowsecurity OR row_security_active(oid))) THEN
    RAISE EXCEPTION 'Expected RLS and an unrestricted owner for inspection';
  END IF;

  SELECT count(*) INTO matched
    FROM jsonb_to_recordset(terms) t(code text,months int,minimum int,cents int)
    JOIN public.program_product_plans p ON p.plan_code=t.code
    JOIN public.program_plan_prices r ON r.plan_code=t.code
   WHERE p.program_code='holistic-foundations' AND p.active AND p.billing_cadence='monthly'
     AND p.minimum_commitment_months=t.minimum
     AND p.minimum_contract_amount_cents=t.cents*t.minimum/t.months
     AND p.effective_from<=now() AND (p.effective_until IS NULL OR p.effective_until>now())
     AND r.market_code='CA' AND r.country_code='CA' AND r.currency='CAD' AND r.active
     AND r.amount_cents=t.cents AND r.checkout_state='live_ready'
     AND r.effective_from<=now() AND (r.effective_until IS NULL OR r.effective_until>now());
  IF matched <> 4 THEN RAISE EXCEPTION 'Four exact current CAD prices and commitments required'; END IF;

  installed := to_regprocedure('private.guard_foundations_catalog()');
  IF installed IS NULL THEN
    IF EXISTS (SELECT FROM public.billing_plans) OR EXISTS (SELECT FROM public.membership_subscriptions)
       OR EXISTS (SELECT FROM pg_trigger WHERE tgrelid='public.billing_plans'::regclass AND NOT tgisinternal)
       OR EXISTS (SELECT FROM pg_rewrite WHERE ev_class='public.billing_plans'::regclass) THEN
      RAISE EXCEPTION 'Expected empty legacy billing tables and no catalog hooks. Review before applying.';
    END IF;

    -- The existing interval engine adds interval_count calendar months.
    INSERT INTO public.billing_plans(plan_key,program_code,name,billing_interval,interval_count,
                                     amount_cents,currency,commitment_months,active)
    SELECT code,'holistic-foundations','Holistic Foundations '||label,'monthly',months,cents,'CAD',minimum,true
      FROM jsonb_to_recordset(terms) t(code text,label text,months int,minimum int,cents int);

    EXECUTE format('CREATE FUNCTION private.guard_foundations_catalog() RETURNS trigger
                    LANGUAGE plpgsql SECURITY DEFINER SET search_path = '''' AS %L',guard_body);
    REVOKE ALL ON FUNCTION private.guard_foundations_catalog() FROM PUBLIC,anon,authenticated,service_role;
    CREATE TRIGGER guard_foundations_prices AFTER INSERT OR UPDATE OR DELETE ON public.billing_plans
      FOR EACH ROW EXECUTE FUNCTION private.guard_foundations_catalog();
    CREATE TRIGGER guard_foundations_truncate BEFORE TRUNCATE ON public.billing_plans
      FOR EACH STATEMENT EXECUTE FUNCTION private.guard_foundations_catalog();
    CREATE TRIGGER guard_foundations_assignment AFTER INSERT OR UPDATE ON public.membership_subscriptions
      FOR EACH ROW EXECUTE FUNCTION private.guard_foundations_catalog();
    installed := 'private.guard_foundations_catalog()'::regprocedure;
  END IF;

  -- Exact replay is a read-only validation. Reject drift or a partial installation.
  SELECT count(*) INTO matched
    FROM jsonb_to_recordset(terms) t(code text,label text,months int,minimum int,cents int)
    JOIN public.billing_plans b ON b.plan_key=t.code
   WHERE b.program_code='holistic-foundations' AND b.name='Holistic Foundations '||t.label
     AND b.billing_interval='monthly' AND b.interval_count=t.months AND b.amount_cents=t.cents
     AND b.currency='CAD' AND b.commitment_months=t.minimum AND b.active;
  IF matched <> 4 OR (SELECT count(*) FROM public.billing_plans WHERE program_code='holistic-foundations')<>4
     OR NOT EXISTS (SELECT FROM pg_proc WHERE oid=installed AND prosrc=guard_body AND prosecdef
                     AND proowner=current_user::regrole AND proconfig=ARRAY['search_path=""'])
     OR EXISTS (SELECT FROM (VALUES ('anon'),('authenticated'),('service_role')) roles(name)
                 WHERE has_function_privilege(roles.name,installed,'EXECUTE'))
     OR (SELECT count(*) FROM pg_trigger WHERE tgfoid=installed AND tgenabled='O' AND tgqual IS NULL
         AND (tgrelid,tgname,tgtype) IN (
            ('public.billing_plans'::regclass,'guard_foundations_prices',29),
            ('public.billing_plans'::regclass,'guard_foundations_truncate',34),
            ('public.membership_subscriptions'::regclass,'guard_foundations_assignment',21))) <> 3 THEN
    RAISE EXCEPTION 'Billing catalog or assignment protections do not match the reviewed release';
  END IF;
END
$catalog$;
