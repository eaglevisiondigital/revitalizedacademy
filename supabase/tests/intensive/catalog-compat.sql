-- TEST-only bridge for the pre-December selector. This fixture runs inside
-- rollback and must never be included in a deployment. Preserve all installed
-- role, lock, eligibility, market and issuance checks in the earlier RPCs.
DO $compat$
DECLARE
  fn text;
  original text;
  revised text;
BEGIN
  IF (SELECT provider_mode FROM private.payment_configuration WHERE singleton) IS DISTINCT FROM 'sandbox'
    THEN RAISE EXCEPTION 'Sandbox fixtures only'; END IF;
  FOREACH fn IN ARRAY ARRAY['private.production_client_plan_options(uuid)',
                            'private.save_production_client_plan_intent(uuid,text)'] LOOP
    original:=pg_get_functiondef(fn::regprocedure);
    revised:=replace(original, 'program_code=''holistic-foundations''',
                               'program_code IN (''holistic-foundations'',''total-wellness-12'')');
    IF original=revised THEN RAISE EXCEPTION 'Review updated TEST function %', fn; END IF;
    EXECUTE revised;
  END LOOP;
END;
$compat$;
