'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {db,scenario:proof,asUser}=require('./enrollment-scenarios.cjs');

async function readBalances(f) {
  const staff = await asUser(f.staff_id,'SELECT public.production_client_enrollment_state($1) result',[f.contact_id]);
  const context = await asUser(f.member_id,'SELECT public.my_onboarding_context() result');
  const member = context.enrollments.find(item=>item.activation_id===f.activation_id);
  assert.equal(member.payment_status,staff.payment_status);
  assert.equal(member.payment_satisfied,staff.payment_satisfied);
  assert.deepEqual(member.payment_summary,staff.payment_summary);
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
