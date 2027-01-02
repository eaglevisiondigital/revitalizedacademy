'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { existsSync } = require('node:fs');
const { resolve } = require('node:path');
const { db, first, scenario: proof, asUser } = require('./enrollment-scenarios.cjs');

// Match the checked-in migration set to the restored schema. If finance
// ships, its SQL fixtures are required and both receipt tests must run.
const finance = existsSync(resolve(__dirname, '../../supabase/migrations/20261231181501_enrollment_finance_actions.sql'));

test('Summary readers keep the original grants and deny direct access to receipts and underlying readers', async () => {
  assert.equal(await first('SELECT current_database()'), process.env.RVA_TEST_DATABASE);
  for (const object of [
    "to_regclass('private.enrollment_finance_actions')",
    "to_regclass('private.intensive_terminal_receipts')",
    "to_regprocedure('private.enrollment_finance_projection(public.journey_enrollment_activations)')",
  ]) {
    assert.equal(await first('SELECT ' + object + ' IS NOT NULL'), finance, object);
  }
  for (const role of ['anon', 'authenticated', 'service_role']) {
    for (const name of ['enrollment_payment_summary(public.journey_enrollment_activations)',
      'state_before_payment_summary(uuid)', 'onboarding_before_payment_summary()',
      'production_client_enrollment_state(uuid)', 'client_onboarding_context()']) {
      const allowed = role === 'authenticated' &&
        ['production_client_enrollment_state(uuid)', 'client_onboarding_context()'].includes(name);
      assert.equal(await first("SELECT has_function_privilege($1,$2,'EXECUTE')", [role, 'private.' + name]),
        allowed, role + ' ' + name);
    }
  }
});

test('A pending Foundations enrollment preserves both original readers and stays scoped to the verified account', async () => {
  await db.query('BEGIN');
  try {
    assert.equal(await first('SELECT current_database()'), process.env.RVA_TEST_DATABASE);
    await db.query(`INSERT INTO public.staff_permission_catalog(permission_key,label,category)
      SELECT k,k,'Finance' FROM unnest(ARRAY['finance.view','finance.manage','crm.view']) k ON CONFLICT DO NOTHING;
      INSERT INTO public.staff_role_permission_defaults(role,permission_key,allowed)
      SELECT 'owner',k,true FROM unnest(ARRAY['finance.view','finance.manage','crm.view']) k ON CONFLICT DO NOTHING`);
    const owner = randomUUID(), member = randomUUID(), stranger = randomUUID();
    await db.query(`INSERT INTO auth.users(id,email,email_confirmed_at)
      SELECT id,id::text || '@example.invalid',now() FROM unnest($1::uuid[]) id`, [[owner, member, stranger]]);
    await db.query(`INSERT INTO public.staff_access(user_id,role,status,onboarding_status,contact_scope)
      VALUES ($1,'owner','active','complete','all')`, [owner]);
    const contact = await first("UPDATE public.contacts SET record_kind='crm',country='CA',state='ON' WHERE email=$1 RETURNING id",
      [member + '@example.invalid']);
    await db.query(`INSERT INTO public.journey_definitions(journey_key,name,audience)
      VALUES ('direct_membership','TEST membership','client') ON CONFLICT DO NOTHING;
      INSERT INTO public.journey_step_definitions(journey_key,step_key,step_order,name,step_type,required)
      VALUES ('direct_membership','application_capture',1,'Contact','form',true),
        ('direct_membership','payment_agreement',2,'Agreement','form',true) ON CONFLICT DO NOTHING;
      UPDATE public.program_plan_prices SET checkout_state='sandbox_ready'
        WHERE plan_code='holistic_foundations_3_month' AND market_code='CA'`);

    async function read(actor, sql, args) {
      await db.query("SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role','authenticated',true)", [actor]);
      await db.query('SET LOCAL ROLE authenticated');
      const result = await first(sql, args);
      await db.query('RESET ROLE');
      return result;
    }
    const saved = await read(owner,
      "SELECT public.save_production_client_plan_intent($1,'holistic_foundations_3_month')", [contact]);
    assert.ok(saved.activation_id);
    await db.query('UPDATE public.client_access SET user_id=$1,needs_onboarding_claim=false WHERE contact_id=$2', [member, contact]);
    const staffQuery = 'SELECT public.production_client_enrollment_state($1)';
    const memberQuery = 'SELECT public.my_onboarding_context()';
    const staff = await read(owner, staffQuery, [contact]);
    assert.deepEqual(staff, await first('SELECT private.state_before_payment_summary($1)', [contact]));
    const context = await read(member, memberQuery);
    assert.deepEqual(context, await first('SELECT private.onboarding_before_payment_summary()'));
    assert.equal(context.full_access, false);
    assert.equal(context.enrollments.length, 1);
    for (const row of [staff, context.enrollments[0]]) {
      assert.equal(row.activation_id, saved.activation_id);
      assert.equal(row.payment_status, 'pending');
      assert.equal(row.payment_satisfied, false);
      assert.equal(row.payment_summary, undefined);
    }
    assert.deepEqual((await read(stranger, memberQuery)).enrollments, []);
    // A null argument must still reach the underlying authorization check.
    for (const id of [contact, null]) {
      await db.query('SAVEPOINT denied');
      await assert.rejects(read(member, staffQuery, [id]), { code: '42501' });
      await db.query('ROLLBACK TO denied');
    }
    await db.query('SET CONSTRAINTS ALL IMMEDIATE');
  } finally {
    await db.query('ROLLBACK');
  }
});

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

if (finance) test('Staff and member see one Square receipt on the same signed enrollment and corrections clear stale status', () =>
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

if (finance) test('Terminal signing receipt in CAD displays the USD signing credit in both readers', () =>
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
