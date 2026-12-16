-- Manual owner operation. Verify the target and the managed billing release first (README.md).
-- One atomic statement. No enrollment, agreement, schedule, payment switch or ledger writes.
DO $seed$
DECLARE
  approved record;
  before_count integer;
  after_count integer;
BEGIN
  SET LOCAL search_path = pg_catalog;
  SET LOCAL lock_timeout = '5s';
  IF current_user <> 'postgres' OR row_security_active('public.billing_plans') THEN
    RAISE EXCEPTION 'Run through the verified database owner session' USING ERRCODE = '42501';
  END IF;
  IF to_regprocedure('public.staff_billing_subscription_list(uuid)') IS NULL
     OR has_function_privilege('service_role',
          to_regprocedure('public.nmi_billing_subscription_command(text,jsonb)'), 'EXECUTE') IS NOT TRUE
     OR has_function_privilege('service_role',
          to_regprocedure('private.nmi_billing_subscription_command(text,jsonb)'), 'EXECUTE') IS NOT FALSE
     OR has_function_privilege('authenticated', to_regprocedure(
       'public.create_membership_subscription(uuid,uuid,text,text,text,text,timestamptz,timestamptz)'
     ), 'EXECUTE') IS NOT FALSE THEN
    RAISE EXCEPTION 'Reconcile managed billing and its access controls before seeding';
  END IF;

  -- Serializes concurrent seeds and plan edits. Ordinary SELECTs still work.
  LOCK TABLE public.billing_plans IN SHARE ROW EXCLUSIVE MODE;
  SELECT count(*) INTO before_count FROM public.billing_plans WHERE active;

  -- The catalog records the full amount due each cycle, in CAD cents.
  FOR approved IN SELECT * FROM (VALUES
    ('rva_coaching_monthly',   'Monthly Coaching Membership',  9900, 'monthly',  1, NULL),
    ('rva_flex',               'Flex',                        10000, 'monthly',  1, NULL),
    ('rva_3_month',            '3-Month',                     26700, 'custom',   3, NULL),
    ('rva_6_month',            '6-Month',                     47400, 'custom',   6, NULL),
    ('rva_annual',             'Annual',                      82800, 'custom',  12, NULL),
    ('rva_established_annual', 'Established Member Annual',   94800, 'custom',  12, 'holistic-foundations')
  ) AS plans(plan_key, name, amount_cents, billing_interval, months, program_code)
  LOOP
    IF EXISTS (
      SELECT FROM public.billing_plans AS p
      WHERE lower(btrim(p.name)) = lower(approved.name) AND p.plan_key <> approved.plan_key
    ) THEN
      RAISE EXCEPTION 'Conflicting plan name for %. Review the existing catalog.', approved.plan_key;
    END IF;

    INSERT INTO public.billing_plans (
      plan_key, name, amount_cents, currency, billing_interval, interval_count,
      commitment_months, program_code, active
    ) VALUES (
      approved.plan_key, approved.name, approved.amount_cents, 'CAD', approved.billing_interval,
      approved.months, approved.months, approved.program_code, true
    ) ON CONFLICT (plan_key) DO NOTHING;

    -- Never reprice, reactivate, replace a referenced UUID or silently accept drift.
    IF NOT EXISTS (
      SELECT FROM public.billing_plans AS p
      WHERE p.plan_key = approved.plan_key AND p.name = approved.name AND p.active
        AND p.amount_cents = approved.amount_cents AND p.currency = 'CAD'
        AND p.billing_interval = approved.billing_interval AND p.interval_count = approved.months
        AND p.commitment_months = approved.months AND p.program_code IS NOT DISTINCT FROM approved.program_code
    ) THEN
      RAISE EXCEPTION 'Inactive or mismatched plan %. Review the existing catalog.', approved.plan_key;
    END IF;
  END LOOP;

  SELECT count(*) INTO after_count FROM public.billing_plans WHERE active;
  IF after_count <> 6 THEN
    RAISE EXCEPTION 'Unapproved active plans present. Review the existing catalog.';
  END IF;
  RAISE NOTICE 'Active billing plans before=%, inserted=%, after=%',
    before_count, after_count - before_count, after_count;
END;
$seed$;
