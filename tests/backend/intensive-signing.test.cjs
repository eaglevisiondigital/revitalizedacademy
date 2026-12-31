const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test, before, after } = require('node:test');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '')
  || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Disposable loopback test database required');
}
const db = new Client();
before(() => db.connect());
after(() => db.end());
const fixture = name => readFileSync(resolve(__dirname, '../../supabase/tests/intensive', name + '.sql'), 'utf8');

// The schema restore omits managed Auth columns and reference data. No mail,
// gateway or external service is contacted. Keep all enrollment triggers active.
const prerequisites = readFileSync(resolve(__dirname, "intensive-provision.sql"), "utf8");

async function rollbackProof(run) {
  await db.query('BEGIN');
  try {
    const { rows: [guard] } = await db.query(`SELECT current_database() AS name, provider_mode
      FROM private.payment_configuration WHERE singleton`);
    assert.equal(guard.name, process.env.RVA_TEST_DATABASE);
    assert.equal(guard.provider_mode, 'sandbox');
    await db.query(prerequisites);
    for (const file of ['legacy', 'fixtures', 'signing']) await db.query(fixture(file));
    await run();
    await db.query('SET CONSTRAINTS ALL IMMEDIATE');
  } catch (error) {
    if (error.where) error.message += '\n' + error.where;
    throw error;
  } finally {
    await db.query('ROLLBACK');
  }
  const { rows: [left] } = await db.query(`SELECT
    EXISTS(SELECT FROM auth.users WHERE email LIKE 'test-member-%@example.invalid') AS member,
    EXISTS(SELECT FROM private.intensive_signing_entries) AS credits`);
  assert.deepEqual(left, {member: false, credits: false});
}

const annual = 'total_wellness_12_annual';
async function readAsOwner(f) {
  await db.query('SELECT pg_temp.as_test_user($1, (SELECT email FROM auth.users WHERE id=$1))', [f.staff_id]);
  await db.query('SET LOCAL ROLE authenticated');
  const { rows: [{ state }] } = await db.query(
    'SELECT public.production_client_enrollment_state($1) state', [f.contact_id]);
  await db.query('RESET ROLE');
  await db.query('SELECT pg_temp.as_test_user(NULL,NULL)');
  return state;
}

async function sign(market) {
  const { rows: [{ f }] } = await db.query('SELECT pg_temp.signed_enrollment($1,$2) f', [annual, market]);
  assert.equal(f.enrollment, 'PASS');
  assert.equal(f.agreement_sent, 'PASS');
  assert.equal(f.agreement_signed, 'PASS');
  const a = await readAsOwner(f);
  assert.equal(a.activation_id, f.activation_id);
  assert.equal(a.plan_code, annual);
  assert.equal(a.market_code, market);
  assert.equal(a.billing_choice, 'one_time');
  assert.equal(a.billing_cadence, 'annual');
  assert.equal(a.commitment_months, 12);
  assert.equal(a.amount_cents, 3_000_000);
  assert.equal(a.agreement_status, 'signed');
  assert.equal(a.payment_status, 'pending');
  assert.equal(a.activation_status, 'pending');
  assert.equal(a.membership_status, 'pending');
  assert.ok(['invited', 'onboarding'].includes(a.member_access));
  assert.equal(a.signing_credit_cents, 0);
  assert.equal(a.terminal_receipt, null);
  return f;
}

for (const [market, currency, rate, cad] of [['US', 'USD', 1.441237, 1_441_237], ['CA', 'CAD', 1, 1_000_000]]) {
  test('New ' + currency + ' Intensive signs and verifies access through simulated invoice send, CAD approval and refund', () =>
    rollbackProof(async () => {
      const f = await sign(market);
      const { rows: [{ result: { invoice, ...result } }] } = await db.query('SELECT pg_temp.prove_signing($1::jsonb) result', [f]);
      assert.deepEqual(result, {
        activation: f.activation_id, signed_copy: f.agreement_id, copies: 1,
        rate, currency, CAD_cents: cad, credit_cents: 1_000_000, balance_cents: 2_000_000,
        status: 'partially_paid', signature_preserved: true, route: 'CA_NMI', duplicate_outcome_count: 1,
        mode: 'sandbox', full_access_after: true, no_access_before: true, refund_gated: true,
      });
      const { rows } = await db.query(`SELECT delta_cents,cad_delta_cents FROM private.intensive_signing_entries
        WHERE invoice_id=$1 AND activation_id=$2 ORDER BY delta_cents DESC`, [invoice, f.activation_id]);
      assert.deepEqual(rows, [{delta_cents: 1_000_000, cad_delta_cents: cad},
        {delta_cents: -1_000_000, cad_delta_cents: -cad}]);
    }));
}

test('New USD Intensive records one simulated terminal receipt and verifies signing credit and access', () =>
  rollbackProof(async () => {
    const f = await sign('US');
    const { rows: [{ result: { receipt_id, ...result } }] } = await db.query('SELECT pg_temp.prove_terminal($1::jsonb) result', [f]);
    assert.deepEqual(result, {
      activation_id: f.activation_id, agreement_id: f.agreement_id, currency: 'USD',
      signing_credit_cents: 1_000_000, balance_cents: 2_000_000, signing_payment_state: 'partially_paid',
      cad_cents: 1_441_237, fx_rate: 1.441237, duplicate_rejected: true, signature_preserved: true,
      no_access_before: true, full_access_after: true,
    });
    const { rows: [receipt] } = await db.query(`SELECT recorded_by,agreement_id,provider,cad_cents
      FROM private.intensive_terminal_receipts WHERE id=$1 AND activation_id=$2`, [receipt_id, f.activation_id]);
    assert.deepEqual(receipt, {recorded_by: f.staff_id, agreement_id: f.agreement_id,
      provider: 'Simulated', cad_cents: 1_441_237});
    const state = await readAsOwner(f);
    assert.equal(state.payment_status, 'partially_paid');
    assert.equal(state.balance_cents, 2_000_000);
    assert.equal(state.member_access, 'active');
    assert.equal(state.terminal_receipt.cad_cents, 1_441_237);
    assert.equal(state.terminal_receipt.fx_rate, 1.441237);
    assert.match(state.terminal_receipt.reference, /^TEST-/);
  }));

test('Historical catalog fixture refuses to create a new enrollment after installation of the guard', () =>
  rollbackProof(async () => {
    await db.query('SAVEPOINT legacy');
    await assert.rejects(db.query("SELECT pg_temp.signed_enrollment('catalog:total-wellness-12:one_time','US',true)"),
      /Legacy fixture requires a new synthetic sandbox client before the creation guard/);
    await db.query('ROLLBACK TO legacy');
  }));
