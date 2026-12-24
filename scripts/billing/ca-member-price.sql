-- Update only the two reviewed display expressions in the private member read.
-- Source drift, a missing member function or a stale coaching price stops this release.
DO $release$
DECLARE
  target regprocedure:='private.member_billing_snapshot()'::regprocedure;
  source_text text;
BEGIN
  IF current_user <> 'postgres' OR NOT EXISTS (
    SELECT FROM public.app_runtime_config WHERE config_key='client_onboarding' AND active
      AND config_value->>'origin'='https://revitalizedacademy.com'
  ) OR NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='private.coaching_memberships'::regclass
        AND conname='coaching_memberships_amount_cents_check' AND convalidated
        AND pg_get_constraintdef(oid) LIKE '%amount_cents = 9900%')
  THEN RAISE EXCEPTION 'Check coaching price and target'; END IF;
  SELECT pg_get_functiondef(oid) INTO STRICT source_text FROM pg_proc WHERE oid=target
    AND prosecdef AND md5(prosrc)='4c396b18484823ff77fc56c2f3cb5783';
  source_text:=replace(source_text,'and amount_cents = 8900','and amount_cents = 9900');
  source_text:=replace(source_text,'then 8900 end','then 9900 end');
  IF source_text LIKE '%8900%' THEN RAISE EXCEPTION 'Unmatched prior price'; END IF;
  EXECUTE source_text;
END
$release$;
