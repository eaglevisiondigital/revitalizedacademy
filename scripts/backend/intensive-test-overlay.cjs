// Emit TEST-only SQL for the older sandbox. The caller supplies the outer
// BEGIN and ROLLBACK. Never execute this against a deployed live database.
// Use this instead of catalog-compat.sql, before the enrollment guard. Source
// the December picker, save, external record and template code from main so
// the hosted checks exercise the same computations as local PostgreSQL.
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const source = file => readFileSync(resolve(__dirname, '../../supabase/migrations', file), 'utf8');
const choices = source('20261212192209_program_enrollment_choices.sql');
const terms = source('20261212233938_enrollment_terms_and_agreement.sql');
function section(sql, start, end) {
  const i = sql.indexOf(start);
  const j = sql.indexOf(end, i);
  if (i < 0 || j <= i) throw new Error('Check December overlay section ' + start);
  return sql.slice(i, j);
}
const sql = [
  `-- TEST rollback only. No role, agreement or processor checks are disabled.
DO $fixture$ BEGIN
  IF (SELECT provider_mode FROM private.payment_configuration WHERE singleton) IS DISTINCT FROM 'sandbox'
    OR to_regclass('private.external_enrollment_deposits') IS NOT NULL
    OR to_regprocedure('private.save_enrollment_terms(uuid,text)') IS NOT NULL
    THEN RAISE EXCEPTION 'Expected pre-December sandbox schema before the creation guard'; END IF;
END $fixture$;
ALTER FUNCTION private.production_client_plan_options(uuid) RENAME TO enrollment_market_options;
REVOKE ALL ON FUNCTION private.enrollment_market_options(uuid) FROM PUBLIC,anon,authenticated,service_role;`,
  section(choices, 'CREATE FUNCTION private.enrollment_options_for_market(', 'CREATE FUNCTION private.preview_enrollment_plans('),
  `REVOKE ALL ON FUNCTION private.production_client_plan_options(uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.production_client_plan_options(uuid) TO authenticated;`,
  section(terms, 'CREATE FUNCTION private.retire_unpaid_enrollment_links(', '-- Keep the trigger for edits'),
  section(terms, 'CREATE FUNCTION private.enrollment_terms_locked(', '-- Keep the installed gateway reconciliation'),
  // The sandbox uses a balance function, so retain that processor path and
  // wrap only its payment gate with the December external payment branch.
  section(terms, 'ALTER FUNCTION private.enrollment_payment_satisfied(', 'CREATE FUNCTION private.enrollment_initial_net_paid('),
  section(terms, 'CREATE FUNCTION private.enrollment_payment_satisfied(', 'REVOKE ALL ON FUNCTION private.enrollment_initial_net_paid('),
  `REVOKE ALL ON FUNCTION private.enrollment_payment_satisfied(public.journey_enrollment_activations),
  private.processor_enrollment_payment_satisfied(public.journey_enrollment_activations)
  FROM PUBLIC,anon,authenticated,service_role;`,
  section(terms, 'CREATE FUNCTION private.guard_external_enrollment_terms()', 'CREATE FUNCTION private.record_external_enrollment_receipt('),
  section(terms, 'CREATE OR REPLACE FUNCTION private.save_production_client_plan_intent(', '-- An existing account can receive an assignment'),
  section(terms, 'CREATE FUNCTION private.enrollment_template_ids(', '-- Explicit in-app assignment'),
];
process.stdout.write(sql.join('\n'));
