// Entirely in memory, using the checked-in issuer definition and synthetic rows.
import '../managed-setup/offline.cjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {plans} from './check.mjs';
import {seed} from './fixture.mjs';

const sql = file => readFileSync(new URL(file, import.meta.url),'utf8');
const patch = sql('../../billing/foundations-cad-agreement.sql');
const monthly = plans[0].code;
const current = 'MK7-MONTHLY-99-CAD';
const legacy = 'MK7-MONTHLY-99';

test('Foundations CAD agreement and draft creation', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(sql('schema.sql'));
  await db.exec(sql('routines.sql'));
  const {actor, enrollments} = await seed(db, plans, '0'.repeat(64));
  // Add the two contract fields absent from the older minimal invoice fixture.
  await db.exec(`
    ALTER TABLE public.agreement_templates ADD COLUMN requires_signature boolean DEFAULT true;
    ALTER TABLE public.program_agreement_requirements ADD COLUMN billing_interval_months smallint;
    UPDATE public.program_agreement_requirements r
      SET billing_interval_months=(pp.metadata->>'nmi_billing_interval_months')::smallint
      FROM public.program_plan_prices pp WHERE pp.plan_code=r.plan_code;
    UPDATE public.agreement_templates t SET version='${current}', merge_schema='{}'
      FROM public.program_agreement_requirements r
      WHERE r.plan_code='${monthly}' AND r.agreement_template_id=t.id;
    INSERT INTO public.payment_merchant_routes (route_key) VALUES ('CA_AUTHORIZE_NET');
    UPDATE public.program_plan_prices SET merchant_route='CA_AUTHORIZE_NET';
    DELETE FROM public.payment_merchant_routes WHERE route_key='CA_NMI';
    REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC,authenticated,anon;
  `);
  async function issue(i=0) {
    const {contact_id, activation_id, plan_code} = enrollments[i];
    const packet = {
      product:'program_plan', gateway:'nmi', provider_mode:'sandbox',
      plan:'monthly', plan_code, activation_id, actor_id:actor, currency:'CAD',
      schedule:[{amount_cents:plans[i].cents,due_at:new Date().toISOString()}],
    };
    await db.query(
      'select public.staff_create_enrollment_payment_request($1,$2,$3,$4)',
      [contact_id,packet,'1'.repeat(64),randomUUID()]);
  }
  async function isolated(name, fn) {
    await t.test(name, async () => {
      await db.exec('BEGIN');
      try { await fn(); } finally { await db.exec('ROLLBACK'); }
    });
  }
  const updateTemplate = changes =>
    `UPDATE public.agreement_templates SET ${changes} WHERE version='${current}'`;
  const updateRule = changes =>
    `UPDATE public.program_agreement_requirements SET ${changes} WHERE plan_code='${monthly}'`;
  await isolated('old issuer rejects current contract', () =>
    assert.rejects(issue(), /plan_not_available/));
  await db.exec(patch);
  await isolated('unreviewed issuer definition is rejected', () =>
    assert.rejects(db.exec(patch), /Unexpected enrollment issuer definition/));
  for (const [i,plan] of plans.entries()) {
    await isolated(`sandbox issue and reload ${plan.code}`, async () => {
      await issue(i);
      const {rows} = await db.query(`SELECT r.merchant_route, r.total_cents,
        r.billing_interval_months,r.currency,r.provider_mode,i.amount_cents
        FROM private.payment_requests r JOIN private.payment_installments i ON i.request_id=r.id`);
      assert.deepEqual(rows, [{merchant_route:'CA_NMI',total_cents:plan.cents,
        billing_interval_months:plan.months,currency:'CAD',provider_mode:'sandbox',
        amount_cents:plan.cents}]);
      await assert.rejects(issue(i), /enrollment_payment_request_exists/);
    });
  }
  await isolated('existing legacy mapping remains valid',async () => {
    await db.exec(updateTemplate(`version='${legacy}'`));
    await issue();
  });
  const invalid = [
    ['inactive',updateRule('active=false')],
    ['optional',updateRule('required=false')],
    ['wrong interval',updateRule('billing_interval_months=3')],
    ['missing interval',updateRule('billing_interval_months=NULL')],
    ['wrong currency',updateRule("currency='USD'")],
    ['missing currency',updateRule('currency=NULL')],
    ['wrong plan',updateRule("plan_code='holistic_foundations_3_month'")],
    ['wrong program',updateRule("program_code='coaching'")],
    ['draft',updateTemplate("status='draft'")],
    ['staff',updateTemplate("audience='staff'")],
    ['waiver',updateTemplate("document_type='waiver'")],
    ['signature not required',updateTemplate('requires_signature=false')],
    ['wrong contract',updateTemplate("version='MK7-MONTHLY-99-USD'")],
    ['unknown version cannot pass using a merge field',
      updateTemplate(`version='wrong', merge_schema='{"required":["billing_interval_months"]}'`)],
    ['new CAD version cannot use a wildcard mapping with a merge field',
      updateTemplate(`merge_schema='{"required":["billing_interval_months"]}'`) + ';' + updateRule('currency=NULL')],
    ['monthly contract on prepaid',
      `UPDATE public.agreement_templates SET version='${current}' WHERE version='fixture-455-three'`,1],
    ['duplicate mapping', `WITH copy AS (
        INSERT INTO public.agreement_templates (status,audience,document_type,version)
        VALUES ('published','client','client_contract','${legacy}') RETURNING id)
      INSERT INTO public.program_agreement_requirements (program_code,plan_code,agreement_template_id,
        billing_choice,currency,active,required,billing_interval_months)
      SELECT 'holistic-foundations','${monthly}',id,'monthly','CAD',true,true,1 FROM copy`],
  ];
  for (const [name, change, index] of invalid) {
    await isolated(name, async () => {
      await db.exec(change);
      await assert.rejects(issue(index), /plan_not_available/);
    });
  }
  await t.test('no direct grant, enabled legacy route or financial activity',async () => {
    const {rows} = await db.query(`SELECT
      has_function_privilege('authenticated',oid,'execute') AS direct,
      (SELECT count(*)::int FROM public.payment_merchant_routes WHERE payment_enabled OR configuration_state<>'disabled') AS enabled,
      (SELECT count(*)::int FROM private.payment_requests) AS requests,
      (SELECT count(*)::int FROM private.nmi_payment_attempts) AS attempts
      FROM pg_proc WHERE proname='insert_payment_request_for_gateway'`);
    assert.deepEqual(rows,[{direct:false,enabled:0,requests:0,attempts:0}]);
  });
});
