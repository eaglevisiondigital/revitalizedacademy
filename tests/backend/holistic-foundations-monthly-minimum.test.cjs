'use strict';
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {test} = require('node:test');
const {Client} = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Disposable loopback database required');
}

const migration = readFileSync(resolve(__dirname,
  '../../supabase/migrations/20261221144437_holistic_foundations_monthly_minimum.sql'), 'utf8');
const code = 'holistic_foundations_monthly_99';

test('only the $99 monthly plan minimum changes, once, from $99 to three payments totaling $297', async () => {
  const db = new Client();
  const snapshot = async () => (await db.query(`
    SELECT (SELECT jsonb_object_agg(p.plan_code, p) FROM public.program_product_plans p) AS plans,
           (SELECT jsonb_agg(r ORDER BY r.id) FROM public.program_plan_prices r) AS prices,
           (SELECT jsonb_agg(c ORDER BY c.program_code) FROM public.program_catalog c) AS catalog
  `)).rows[0];
  await db.connect();
  try {
    await db.query('BEGIN');
    const legacy = await snapshot();
    await db.query(migration);
    assert.deepEqual(await snapshot(), legacy);

    // The recovered catalog predates this product. A fixed timestamp catches incidental writes.
    const insertPlan = (key, months, cents) => db.query(`
      INSERT INTO public.program_product_plans
        (plan_code, program_code, display_name, billing_cadence, minimum_commitment_months,
         minimum_contract_amount_cents, post_commitment_behavior, active, metadata, updated_at)
      VALUES ($1, 'holistic-foundations', $1, 'monthly', $2,
              $3, 'continues_month_to_month', true, '{"fixture":true}', '2026-12-09 00:00:00+00')
    `, [key, months, cents]);
    await insertPlan('holistic_foundations_6_month', 6, 47400);
    await db.query('SAVEPOINT missing_monthly');
    await assert.rejects(db.query(migration), /Unexpected/);
    await db.query('ROLLBACK TO missing_monthly');
    await insertPlan(code, 1, 9900);
    const prices = await db.query(`
      INSERT INTO public.program_plan_prices
        (plan_code, market_code, country_code, currency, amount_cents, merchant_route, checkout_state)
      SELECT $1, market_code, country_code, currency, 9900, route_key, 'held'
      FROM public.payment_merchant_routes WHERE market_code IN ('CA','US')
    `, [code]);
    assert.equal(prices.rowCount, 2);

    const expected = await snapshot();
    const plan = expected.plans[code];
    assert.equal(plan.minimum_commitment_months, 1);
    assert.equal(plan.minimum_contract_amount_cents, 9900);
    plan.minimum_commitment_months = 3;
    plan.minimum_contract_amount_cents = 29700;
    await db.query(migration);
    assert.deepEqual(await snapshot(), expected);
    await db.query(migration);
    assert.deepEqual(await snapshot(), expected);

    for (const [months, cents] of [[2, 9900], [1, 9800], [3, 9800]]) {
      await db.query('SAVEPOINT drift');
      await db.query(`UPDATE public.program_product_plans SET minimum_commitment_months = $2,
        minimum_contract_amount_cents = $3 WHERE plan_code = $1`, [code, months, cents]);
      await assert.rejects(db.query(migration), /Unexpected/);
      await db.query('ROLLBACK TO drift');
    }
  } finally {
    await db.query('ROLLBACK');
    await db.end();
  }
});
