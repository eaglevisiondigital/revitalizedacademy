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

async function readBalances(f) {
  const asUser = async (user, sql, params=[]) => {
    await db.query('SELECT pg_temp.as_test_user($1,(SELECT email FROM auth.users WHERE id=$1))',[user]);
    await db.query('SET LOCAL ROLE authenticated');
    const {rows:[{result}]} = await db.query(sql,params);
    await db.query('RESET ROLE');
    await db.query('SELECT pg_temp.as_test_user(NULL,NULL)');
    return result;
  };
  const staff = await asUser(f.staff_id,'SELECT public.production_client_enrollment_state($1) result',[f.contact_id]);
  const context = await asUser(f.member_id,'SELECT public.my_onboarding_context() result');
  const member = context.enrollments.find(item=>item.activation_id===f.activation_id);
  assert.equal(member.payment_status,staff.payment_status);
  assert.equal(member.payment_satisfied,staff.payment_satisfied);
  assert.deepEqual(member.payment_summary,staff.payment_summary);
  const billing=await asUser(f.member_id,'SELECT public.my_enrollment_balance() result');
  assert.deepEqual(billing,member.payment_summary);
  assert.equal(await asUser(f.staff_id,'SELECT public.my_enrollment_balance() result'),null);
  assert.doesNotMatch(JSON.stringify(member), /Example source|private receipt|reference|provider|nonce|example\.invalid|actor_id/);
  return {member,staff,context};
}

test('Staff and member see one Square receipt on the same signed enrollment and corrections clear stale status', () =>
  proof(async () => {
    const {rows:[{f}]} = await db.query("SELECT pg_temp.signed_enrollment('total_wellness_12_annual','US') f");
    await db.query(`SELECT pg_temp.finance_rpc($1,'receipt','TEST Square payment',
      jsonb_build_object('method','square','provider','Example source','reference','private receipt',
        'amount_cents',1000000,'currency','USD','fx_rate',1,'collected_on',current_date-1))`,[f]);
    const {member,context}=await readBalances(f);
    assert.equal(context.full_access,true);
    assert.equal(member.payment_status,'partially_paid');
    assert.equal(member.payment_satisfied,true);
    assert.equal(member.net_paid_cents,1000000);
    assert.deepEqual(member.payment_summary,{currency:'USD',credited_cents:1000000,balance_cents:2000000,
      total_cents:3000000,square_cents:1000000,staff_managed:true,schedule:[]});
    await db.query(`SELECT pg_temp.finance_rpc($1,'credit','TEST correct receipt','{"amount_cents":-1000000}')`,[f]);
    const corrected=await readBalances(f);
    assert.equal(corrected.context.full_access,false);
    assert.equal(corrected.member.payment_satisfied,false);
    assert.equal(corrected.member.payment_status,'pending');
    assert.equal(corrected.member.payment_summary.square_cents,0);
    assert.equal(corrected.member.payment_summary.balance_cents,3000000);
  }));

test('Terminal signing receipt in CAD displays the USD signing credit in both readers', () =>
  proof(async () => {
    const {rows:[{f}]} = await db.query("SELECT pg_temp.signed_enrollment('total_wellness_12_annual','US') f");
    await db.query('SELECT pg_temp.as_test_user($1,(SELECT email FROM auth.users WHERE id=$1))',[f.staff_id]);
    await db.query('SET LOCAL ROLE authenticated');
    await db.query(`SELECT public.record_intensive_terminal_receipt($1,$2,'Square','private receipt',
      (clock_timestamp() at time zone 'America/Toronto')::date,1441237,1.441237)`,[f.contact_id,f.activation_id]);
    await db.query('RESET ROLE');
    const {member,context}=await readBalances(f);
    assert.equal(context.full_access,true);
    assert.equal(member.payment_summary.square_cents,1000000);
    assert.equal(member.payment_summary.balance_cents,2000000);
    assert.equal(member.payment_summary.currency,'USD');
    assert.equal(member.payment_summary.staff_managed,false);
  }));
