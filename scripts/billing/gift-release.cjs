'use strict';
// Produce SQL for human review only. No connection, environment, grant to a
// browser role, release switch or dependency on a payment credential.
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
function body(name) {
  const source=readFileSync(join(__dirname,name),'utf8');
  const match=source.match(/^(?:--[^\n]*\n)*BEGIN;([\s\S]+)COMMIT;\s*$/);
  if (!match || /^\s*(?:BEGIN|END TRANSACTION|COMMIT|ROLLBACK);/mi.test(match[1])) {
    throw Error('Expected one gift release transaction');
  }
  return match[1];
}
function candidate() {
  return `BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL search_path='';
DO $preflight$
BEGIN
  IF current_user <> 'postgres' OR NOT EXISTS (
    SELECT FROM public.app_runtime_config WHERE config_key='client_onboarding' AND active
      AND config_value->>'origin'='https://revitalizedacademy.com'
  ) OR NOT EXISTS (SELECT FROM private.payment_configuration
    WHERE singleton AND provider_mode='live' AND canadian_currency_verified)
  THEN RAISE EXCEPTION 'gift_target_not_verified'; END IF;
  IF to_regclass('private.gift_live_orders') IS NOT NULL OR to_regclass('private.gift_release') IS NOT NULL
    OR to_regprocedure('public.rva_gift_service(text,jsonb)') IS NOT NULL
  THEN RAISE EXCEPTION 'gift_existing_installation'; END IF;
END $preflight$;
${body('gift-live.sql')}
${body('gift-workflow.sql')}
DO $verify$
DECLARE
  rel regclass;
  rpc regprocedure:='public.rva_gift_service(text,jsonb)'::regprocedure;
BEGIN
  FOREACH rel IN ARRAY ARRAY[
    'private.gift_release'::regclass, 'private.gift_live_orders'::regclass,
    'private.gift_live_entries'::regclass, 'private.gift_live_allocations'::regclass,
    'private.gift_live_notices'::regclass
  ] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid=rel) OR EXISTS (
      SELECT FROM unnest(ARRAY['anon','authenticated','service_role']) AS member(role_name)
      WHERE has_table_privilege(role_name,rel,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    ) THEN RAISE EXCEPTION 'gift_table_access'; END IF;
  END LOOP;
  IF has_function_privilege('anon',rpc,'EXECUTE') OR has_function_privilege('authenticated',rpc,'EXECUTE')
    OR NOT has_function_privilege('service_role',rpc,'EXECUTE')
    OR NOT EXISTS (SELECT FROM private.gift_release WHERE singleton AND NOT enabled
      AND NOT reversal_ready AND deploy_id IS NULL AND code_key_stamp IS NULL)
    OR EXISTS (SELECT FROM private.gift_live_orders)
    OR NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='private.nmi_payment_attempts'::regclass
      AND tgname='gift_attempt_guard' AND tgenabled='O')
  THEN RAISE EXCEPTION 'gift_postcheck_failed'; END IF;
END $verify$;
COMMIT;
`;
}
module.exports={candidate};
if (require.main===module) {
  if (process.argv.length!==3 || process.argv[2]!=='--print-sql') throw Error('Use --print-sql for review only');
  process.stdout.write(candidate());
}
