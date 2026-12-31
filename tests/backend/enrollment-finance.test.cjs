const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '')
  || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Disposable loopback test database required');
}
const fixture = name => readFileSync(resolve(__dirname, '../../supabase/tests/intensive', name + '.sql'), 'utf8');
const db = new Client();
before(() => db.connect());
after(() => db.end());

async function proof(run) {
  await db.query('BEGIN');
  try {
    const { rows: [guard] } = await db.query(`SELECT current_database() AS name, provider_mode
      FROM private.payment_configuration WHERE singleton`);
    assert.equal(guard.name, process.env.RVA_TEST_DATABASE);
    assert.equal(guard.provider_mode, 'sandbox');
    await db.query(readFileSync(resolve(__dirname, 'intensive-provision.sql'), 'utf8'));
    for (const file of ['legacy', 'fixtures', 'finance']) await db.query(fixture(file));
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
    EXISTS(SELECT FROM private.enrollment_finance_actions) AS actions`);
  assert.deepEqual(left, {member: false, actions: false});
}

test('Square payment before agreement preparation stays gated until a paper original is recorded', () =>
  proof(async () => {
    const { rows: [{ result }] } = await db.query('SELECT pg_temp.prove_before_agreement() result');
    assert.deepEqual(result, { payment_before_agreement: 'PASS', access_after_paper_only: 'PASS' });
  }));

for (const method of ['Paper', 'POA']) {
  test('Payment before ' + method + ' signature stays gated, signed evidence unlocks access once', () =>
    proof(async () => {
      const { rows: [{ result }] } = await db.query('SELECT pg_temp.prove_finance_signature($1) result', [method]);
      assert.equal(result.method, method);
      assert.equal(result.access_before_signature_blocked, 'PASS');
      assert.equal(result.member_access_after_signature, 'PASS');
      assert.equal(result.nonce_replay, 'PASS');
      assert.equal(result.actor_history, 'PASS');
    }));
}

test('Effective program, price and outstanding installments change without rewriting signed terms', () =>
  proof(async () => {
    const { rows: [{ result }] } = await db.query('SELECT pg_temp.prove_finance_terms() result');
    assert.equal(result.schedule_equals_outstanding, 'PASS');
    assert.equal(result.original_signature_and_terms_preserved, 'PASS');
    assert.equal(result.membership_updated, 'PASS');
    assert.equal(result.access_preserved, 'PASS');
  }));

test('Late receipt settles the single scheduled installment and leaves full access in place', () =>
  proof(async () => {
    const { rows: [{ result }] } = await db.query('SELECT pg_temp.prove_late_receipt() result');
    assert.equal(result.settled, 'PASS');
    assert.equal(result.balance_cents, 0);
    assert.equal(result.schedule_remaining, 0);
    assert.equal(result.access_preserved, 'PASS');
  }));

test('Manual credit remains gated until a verified user has the matching profile and contact', () =>
  proof(async () => {
    const { rows: [{ result }] } = await db.query('SELECT pg_temp.prove_finance_identity() result');
    assert.equal(result.unverified_blocked, 'PASS');
    assert.equal(result.unrelated_profile_blocked, 'PASS');
    assert.equal(result.verified_identity_restored, 'PASS');
  }));

test('Manual payment makes an unclaimed enrollment ready, then verified claim activates it', () =>
  proof(async () => {
    const { rows: [{ result }] } = await db.query('SELECT pg_temp.prove_finance_claim() result');
    assert.equal(result.ready_before_claim, 'PASS');
    assert.equal(result.verified_account_claim, 'PASS');
    assert.equal(result.active_after_claim, 'PASS');
  }));

test('Foundations CAD 99 monthly signs, opens checkout, posts once and schedules the next payment', () =>
  proof(async () => {
    await db.query(fixture('foundations'));
    const { rows: [{ result }] } = await db.query('SELECT pg_temp.prove_local_foundations(true) result');
    assert.equal(result.plan, 'holistic_foundations_monthly_99');
    assert.equal(result.amount_cents, 9900);
    assert.equal(result.currency, 'CAD');
    for (const step of ['enrollment', 'agreement_sent', 'agreement_signed', 'payment_open',
      'simulated_sale', 'one_ledger_credit', 'next_installment', 'signature_preserved', 'full_member_access']) {
      assert.equal(result[step], 'PASS', step);
    }
  }));

test('Foundations sandbox payment and separate signed account invitation preserve their access gates', () =>
  proof(async () => {
    await db.query(fixture('foundations'));
    const { rows: [{ result }] } = await db.query('SELECT pg_temp.prove_local_foundations() result');
    assert.equal(result.full_member_access, 'PASS');
    assert.equal(result.one_ledger_credit, 'PASS');
    const sequence = await db.query(fixture('signed-invitation'));
    const invitation = sequence.at(-1).rows[0].prove_signed_account_invitation;
    assert.equal(invitation.payment_required, true);
    assert.equal(invitation.claim_once, true);
    assert.equal(invitation.signature_unchanged, true);
  }));
