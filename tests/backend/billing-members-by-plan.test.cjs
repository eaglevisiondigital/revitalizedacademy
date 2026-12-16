const assert = require('node:assert/strict');
const {randomUUID, randomBytes} = require('node:crypto');
const {before, after, beforeEach, afterEach, test} = require('node:test');
const {Client} = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE) {
  throw Error('Isolated local database required');
}

const db = new Client();
const query = (sql, args) => db.query(sql, args);
const value = async (sql, args) => Object.values((await query(sql, args)).rows[0])[0];
const email = 'roster-client@example.invalid';
const code = 'holistic_foundations_3_month';
const token = () => randomBytes(32).toString('hex');
let owner, coach, contact;

async function asUser(actor, sql, args = [], role = 'authenticated') {
  await query('savepoint roster_actor');
  try {
    await query('set local role ' + role);
    await query("select set_config('request.jwt.claim.sub',$1,true)", [actor || '']);
    return await value(sql, args);
  } finally {
    await query('rollback to savepoint roster_actor');
    await query('release savepoint roster_actor');
  }
}

const list = (actor = owner, role) => asUser(actor, 'select public.staff_billing_members_by_plan()', [], role);
const row = async () => (await list()).find(member => member.contact_id === contact);
const subscription = (action, data) => value('select public.nmi_billing_subscription_command($1,$2)', [
  action, {provider_mode: 'sandbox', sandbox_recipients: [email], actor_id: owner, ...data},
]);
const pay = (attempt, status, transaction) => value("select public.nmi_payment_command('outcome',$1)", [{
  reference: attempt.reference, provider_mode: 'sandbox', currency: 'CAD', amount_cents: attempt.amount_cents,
  status, provider_transaction_id: transaction, vault_id: status === 'paid' ? 'test-vault' : undefined,
}]);

async function assign() {
  const membership_id = await value(`insert into public.client_memberships(primary_contact_id,program_code,currency)
    values ($1,'holistic-foundations','CAD') returning id`, [contact]);
  const billing_plan_id = await value(`insert into public.billing_plans(plan_key,name,amount_cents,billing_interval)
    values ($1,'Test recurring',4900,'monthly') returning id`, [randomUUID()]);
  const token_hash = token();
  const {subscription_id} = await subscription('staff_assign', {membership_id, billing_plan_id, token_hash});
  return {subscription_id, billing_plan_id, token_hash};
}

async function enroll() {
  await query(`insert into public.journey_definitions(journey_key,name,audience)
    values ('direct_membership','Test membership','client') on conflict do nothing`);
  await query(`insert into public.journey_step_definitions(journey_key,step_key,step_order,name,step_type,required)
    values ('direct_membership','application_capture',1,'Contact','form',true),
      ('direct_membership','payment_agreement',2,'Agreement','form',true) on conflict do nothing`);
  await query("update public.program_plan_prices set checkout_state='sandbox_ready' where currency='CAD' and plan_code=$1", [code]);
  await query("select set_config('request.jwt.claim.sub',$1,true)", [owner]);
  return value("select public.save_production_client_plan_intent($1,$2)->>'activation_id'", [contact, code]);
}

before(() => db.connect());
after(() => db.end());
beforeEach(async () => {
  await query('begin');
  owner = randomUUID();
  coach = randomUUID();
  await query(`insert into auth.users(id,email,email_confirmed_at)
    values ($1,'roster-owner@example.invalid',now()),($2,'roster-coach@example.invalid',now())`, [owner, coach]);
  await query(`insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope)
    values ($1,'owner','active','complete','all'), ($2,'coach','active','complete','assigned')`, [owner, coach]);
  await query("update public.staff_access set onboarding_status='complete' where user_id in ($1,$2)", [owner, coach]);
  for (const key of ['finance.manage', 'finance.view', 'crm.view']) {
    await query(`insert into public.staff_permission_catalog(permission_key,label,category)
      values($1,$1,'Finance') on conflict do nothing`, [key]);
    await query(`insert into public.staff_role_permission_defaults(role,permission_key,allowed)
      values ('owner',$1,true),('coach',$1,true) on conflict(role,permission_key) do update set allowed=true`, [key]);
  }
  await query("update private.payment_configuration set enabled=true,provider_mode='sandbox',canadian_currency_verified=true");
  contact = await value(`insert into public.contacts(first_name,last_name,email,country,state,assigned_to)
    values ('Roster','Member',$1,'CA','ON',$2) returning id`, [email, coach]);
});
afterEach(() => query('rollback'));

test('only finance managers see memberships in their contact scope, including members without billing', async () => {
  const other = await value("insert into public.contacts(first_name,email) values ('Other','other-roster@example.invalid') returning id");
  await query(`insert into public.client_memberships(primary_contact_id,program_code,status)
    values ($1,'holistic-foundations','active'), ($2,'holistic-foundations','paused'), ($1,'holistic-foundations','completed')`,
  [contact, other]);
  assert.deepEqual((await list(coach)).map(r => [r.contact_id, r.billing_state]), [[contact, 'no_billing_set']]);
  assert.ok((await list(owner)).some(r => r.contact_id === other));
  await query(`insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
    values ($1,'finance.manage',false,$2)`, [coach, owner]);
  await assert.rejects(list(coach), {code: '42501'});
  await assert.rejects(list(randomUUID()), {code: '42501'});
  await assert.rejects(list(null, 'anon'), {code: '42501'});
  await assert.rejects(list(null, 'service_role'), {code: '42501'});
});

test('assigned terms stay visible and the latest paid cycle becomes unpaid after its refund', async () => {
  const {subscription_id, billing_plan_id, token_hash} = await assign();
  await query("update public.billing_plans set name='Renamed' where id=$1", [billing_plan_id]);
  const pending = await row();
  assert.equal(pending.billing_state, 'unpaid');
  assert.equal(pending.billing_plan_id, billing_plan_id);
  assert.equal(pending.billing_plan_name, 'Test recurring');
  const {attempt} = await subscription('token_claim', {
    token_hash, recurring_consent: true, consent_cents: 4900, consent_interval_months: 1,
  });
  await pay(attempt, 'paid', '90001');
  assert.equal((await row()).billing_state, 'current');
  assert.doesNotMatch(JSON.stringify(await row()), /vault|provider|token_hash|transaction_id|nmi/i);
  const refund = await subscription('staff_refund_claim', {
    subscription_id, contact_id: contact, attempt_id: attempt.id, reason: 'Roster refund test',
  });
  assert.equal((await row()).billing_state, 'current');
  await pay(refund, 'refunded', '90002');
  assert.equal((await row()).billing_state, 'unpaid');
  assert.equal((await row()).billing_detail, 'refunded');
});

test('a recorded external receipt covers the assigned period without requiring a stored card', async () => {
  const {subscription_id} = await assign();
  await subscription('staff_external', {
    subscription_id, amount_cents: 4900, received_at: await value('select now()'), method_note: 'Test receipt',
  });
  assert.equal((await row()).billing_state, 'current');
  assert.equal((await row()).billing_detail, 'external');
  await query("update private.nmi_billing_schedules set period_due_at=now()-interval '1 day' where subscription_id=$1", [subscription_id]);
  assert.equal((await row()).billing_state, 'past_due');
  await subscription('staff_cancel', {subscription_id});
  assert.equal((await row()).billing_state, 'no_billing_set');
});

test('an enrollment plan without a subscription follows the linked invoice and renewal', async () => {
  const activation_id = await enroll();
  const member = await row();
  assert.equal(member.enrollment_plan_code, code);
  assert.equal(member.billing_state, 'no_billing_set');
  const token_hash = token();
  const request = await value('select public.staff_create_enrollment_payment_request($1,$2,$3,$4)', [contact, {
    actor_id: owner, gateway: 'nmi', provider_mode: 'sandbox', activation_id, currency: 'CAD', plan_code: code,
    product: 'program_plan', plan: 'monthly', schedule: [{amount_cents: 8900, due_at: await value('select now()')}],
  }, token_hash, randomUUID()]);
  assert.equal((await row()).billing_state, 'unpaid');
  const {attempt} = await value("select public.nmi_checkout_command('claim',$1)", [{
    token_hash, provider_mode: 'sandbox', consent_version: 'payments-v1', recurring_consent: true,
  }]);
  await pay(attempt, 'paid', '90003');
  assert.equal((await row()).billing_state, 'current');
  await query("update private.payment_installments set due_at=now()-interval '1 second' where request_id=$1 and number=2", [request]);
  assert.equal((await row()).billing_state, 'past_due');
  await query("update private.payment_requests set recurring_state='cancelled',next_subscription_due_at=null where id=$1", [request]);
  assert.equal((await row()).billing_state, 'no_billing_set');
});

test('external enrollment billing considers due installments even once the deposit threshold is satisfied', async () => {
  const activation = await enroll();
  await value("select public.record_external_enrollment_deposit($1,$2,$3,8900,'monthly',2,current_date-1)",
    [contact, activation, code]);
  assert.equal((await row()).billing_state, 'past_due');
  await value('select public.record_external_enrollment_receipt($1,$2,8900,$3)', [contact, activation, randomUUID()]);
  assert.equal((await row()).billing_state, 'current');
  assert.equal((await row()).billing_detail, 'external_schedule');
});

test('managed assignment checks each saved enrollment term, preserves both records, and never starts a payment', async () => {
  const activation = await enroll();
  const snapshot = () => value(`select jsonb_build_object('membership',to_jsonb(m),'activation',to_jsonb(a))
    from public.client_memberships m join public.journey_enrollment_activations a on a.id=m.activation_id
    where a.id=$1`, [activation]);
  const before = await snapshot();
  const membership_id = before.membership.id;
  const billing_plan_id = await value(`insert into public.billing_plans
    (plan_key,name,billing_interval,amount_cents,commitment_months)
    values ($1,'Test monthly installment','monthly',8900,3) returning id`, [randomUUID()]);
  const details = {membership_id, billing_plan_id, token_hash: token(), actor_id: owner,
    provider_mode: 'sandbox', sandbox_recipients: [email]};
  const save = () => asUser(null, "select public.nmi_billing_subscription_command('staff_assign',$1)", [details], 'service_role');

  for (const [amount, cadence, count, term] of [
    [8901, 'monthly', 1, 3], [8900, 'custom', 3, 3], [8900, 'monthly', 1, 6], [26700, 'custom', 3, 3],
  ]) {
    await query(`update public.billing_plans set amount_cents=$1,billing_interval=$2,interval_count=$3,
      commitment_months=$4 where id=$5`, [amount, cadence, count, term, billing_plan_id]);
    await assert.rejects(save(), /billing_plan_unavailable/);
  }
  await query(`update public.billing_plans set amount_cents=8900,billing_interval='monthly',interval_count=1
    where id=$1`, [billing_plan_id]);
  assert.equal((await save()).status, 'pending');
  const assigned = await subscription('staff_assign', details);
  assert.equal((await row()).billing_plan_id, billing_plan_id);
  assert.deepEqual(await value(`select array_agg(action) from private.nmi_billing_history
    where subscription_id=$1 and recorded_by=$2`, [assigned.subscription_id, owner]), ['plan_assigned']);
  assert.equal(await value('select count(*)::int from private.nmi_payment_attempts where contact_id=$1', [contact]), 0);
  assert.deepEqual(await snapshot(), before);
});
