const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '')
  || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Disposable loopback test database required');
}

const db = new Client();
before(() => db.connect());
after(() => db.end());

// The audited snapshot contains schema only. Supply synthetic staff permissions
// and the contact journey referenced by the owner enrollment RPCs.
const prerequisites = `
INSERT INTO public.staff_permission_catalog(permission_key,label,active,category,sensitive,sort_order,description)
 VALUES('finance.manage','Manage Financial',true,'Financial',true,80,'TEST finance'),
       ('finance.view','View Financial',true,'Financial',true,80,'TEST finance'),
       ('crm.manage','Manage CRM',true,'CRM',true,10,'TEST CRM'),
       ('crm.view','View CRM',true,'CRM',true,10,'TEST CRM')
 ON CONFLICT DO NOTHING;
INSERT INTO public.staff_role_permission_defaults(role,permission_key,allowed)
 VALUES('owner','finance.manage',true),('owner','finance.view',true),('owner','crm.view',true),('owner','crm.manage',true)
 ON CONFLICT DO NOTHING;
INSERT INTO public.journey_definitions(journey_key,name,audience)
 VALUES('direct_membership','Local membership','client') ON CONFLICT DO NOTHING;
INSERT INTO public.journey_step_definitions(journey_key,step_key,step_order,name,step_type,required)
 VALUES('direct_membership','application_capture',1,'Contact','form',true),('direct_membership','payment_agreement',2,'Agreement','form',true) ON CONFLICT DO NOTHING;
`;

for (const [file, title] of [
  ['catalog', 'Intensive binds each annual price to exactly one published agreement and preserves legacy matches'],
  ['creation-guard', 'Paid enrollment checks all programs and markets, including held prices and direct database writes'],
  ['external-creation', 'External schedules save atomically in CAD, USD and GBP and malformed schedules roll back'],
]) {
  test(title, async () => {
    const sql = readFileSync(path.resolve(__dirname, '../../supabase/tests/intensive', file + '.sql'), 'utf8');
    await db.query('BEGIN');
    try {
      await db.query(prerequisites);
      await db.query(sql);
      await db.query('SET CONSTRAINTS ALL IMMEDIATE');
    } finally {
      await db.query('ROLLBACK');
    }
  });
}

test('Live configuration sets just the two Intensive prices without enabling routes or changing legacy contracts', async () => {
  const migration = readFileSync(path.resolve(__dirname,
    '../../supabase/migrations/20261231160042_intensive_annual_catalog.sql'), 'utf8');
  const product = 'total_wellness_12_annual';
  const unaffected = async () => (await db.query(`
    SELECT
      (SELECT jsonb_agg(r ORDER BY route_key) FROM public.payment_merchant_routes r) AS routes,
      (SELECT jsonb_agg(x ORDER BY id) FROM public.program_plan_prices x WHERE plan_code<>$1) AS prices,
      (SELECT jsonb_agg(p ORDER BY plan_code) FROM public.program_product_plans p WHERE plan_code<>$1) AS plans,
      (SELECT jsonb_agg(r ORDER BY id) FROM public.program_agreement_requirements r WHERE plan_code IS DISTINCT FROM $1) AS agreements,
      (SELECT to_jsonb(c) FROM private.payment_configuration c WHERE singleton) AS config
  `, [product])).rows[0];
  await db.query('BEGIN');
  try {
    // Recreate the pre-migration state on this disposable fixture only.
    // The engine remains disabled throughout. There is no provider connection.
    await db.query('delete from public.program_agreement_requirements where plan_code=$1', [product]);
    await db.query('delete from public.program_plan_prices where plan_code=$1', [product]);
    await db.query('delete from public.program_product_plans where plan_code=$1', [product]);
    await db.query(`
      DROP INDEX public.program_agreement_requirement_intensive_scope;
      ALTER TABLE public.program_agreement_requirements ADD UNIQUE (program_code,agreement_template_id);
      UPDATE private.payment_configuration SET enabled=false,provider_mode='live' WHERE singleton;
    `);
    const before = await unaffected();
    await db.query(migration);
    assert.deepEqual(await unaffected(), before);
    const { rows } = await db.query(`
      SELECT market_code,currency,amount_cents,checkout_state,active
      FROM public.program_plan_prices WHERE plan_code=$1 ORDER BY market_code
    `, [product]);
    assert.deepEqual(rows, [
      { market_code: 'CA', currency: 'CAD', amount_cents: 3000000, checkout_state: 'live_ready', active: true },
      { market_code: 'US', currency: 'USD', amount_cents: 3000000, checkout_state: 'live_ready', active: true },
    ]);
  } finally {
    await db.query('ROLLBACK');
  }
});
