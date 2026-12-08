const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const { after, afterEach, before, beforeEach, test } = require('node:test');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE) {
  throw new Error('Disposable loopback database required');
}

const db = new Client();
const query = (sql, params) => db.query(sql, params);
const value = async (sql, params) => Object.values((await query(sql, params)).rows[0])[0];
let first;
let second;
let membership;

async function actor(userId, sql, params, role = 'authenticated') {
  await query('savepoint billing_actor');
  try {
    await query('set local role ' + role);
    await query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claim.role',$2,true)", [userId || '', role]);
    return await value(sql, params);
  } finally {
    await query('rollback to savepoint billing_actor');
    await query('release savepoint billing_actor');
  }
}

const billing = user => actor(user.id, 'select public.get_my_member_billing()');

async function createUser() {
  const id = randomUUID();
  const email = `member-${id}@example.invalid`;
  await query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, email]);
  const contact = await value('select contact_id from public.profiles where user_id=$1', [id]);
  return { id, email, contact };
}

async function coaching(user, { mode = 'live', saved = false } = {}) {
  return value(`insert into private.coaching_memberships
    (contact_id,payer_email,token_hash,provider_mode,country,region,currency,status,vault_id,initial_transaction_id)
    values($1,$2,$3,$4,'CA','ON','CAD','active',$5,$6) returning id`, [
    user.contact, user.email, createHash('sha256').update(randomUUID()).digest('hex'), mode,
    saved ? 'vault-private-fixture' : null, saved ? '10000001' : null,
  ]);
}

async function nmiPayment(user, coachingId, { mode = 'live', transaction = '10000001', date = '2026-12-04T10:00:00Z', status = 'succeeded' } = {}) {
  await query(`insert into private.nmi_payment_attempts
    (contact_id,membership_id,membership_cycle,purpose,provider_mode,currency,amount_cents,status,provider_transaction_id,occurred_at)
    values($1,$2,1,'membership_start',$3,'CAD',8900,$4,$5,$6)`, [user.contact, coachingId, mode, status, transaction, date]);
}

async function recordedPayment(user, amount, date, mode = null) {
  // Model existing ledger data, then restore the release hold before exercising the member role.
  await query('alter table public.payment_records disable trigger a_production_payment_record_hold');
  await query(`insert into public.payment_records
    (contact_id,amount_cents,currency,received_at,payment_method,recorded_by,provider_mode,notes)
    values($1,$2,'USD',$3,'cash',$4,$5,'staff-only fixture note')`, [user.contact, amount, date, user.id, mode]);
  await query('alter table public.payment_records enable trigger a_production_payment_record_hold');
}

before(() => db.connect());
after(() => db.end());
beforeEach(async () => {
  await query('begin');
  first = await createUser();
  second = await createUser();
  const household = await value("insert into public.households(primary_contact_id,household_type) values($1,'family') returning id", [first.contact]);
  membership = await value(`insert into public.client_memberships
    (primary_contact_id,household_id,program_code,billing_choice,amount_cents,currency)
    values($1,$2,'holistic-foundations','monthly',8900,'USD') returning id`, [first.contact, household]);
  await query(`insert into public.client_access(user_id,contact_id,household_id,membership_id,status)
    values($1,$2,$3,$4,'onboarding'),($5,$6,$3,$4,'active')`, [first.id, first.contact, household, membership, second.id, second.contact]);
});
afterEach(() => query('rollback'));

test('Billing uses the exact claimed contact even if another client shares the household and membership', async () => {
  await recordedPayment(first, 8900, '2026-12-01T10:00:00Z');
  await nmiPayment(first, await coaching(first, { saved: true }));
  await recordedPayment(second, 2300, '2026-12-02T10:00:00Z');
  const firstBilling = await billing(first);
  assert.equal(firstBilling.plan.name, 'Holistic Foundations');
  assert.equal(firstBilling.payment_method_present, true);
  assert.deepEqual(firstBilling.payments.map(payment => payment.amount_cents), [8900, 8900]);
  const secondBilling = await billing(second);
  assert.equal(secondBilling.plan, null);
  assert.equal(secondBilling.payment_method_present, false);
  assert.deepEqual(secondBilling.payments.map(payment => payment.amount_cents), [2300]);
  assert.equal(await actor(second.id, 'select count(*)::int from public.payment_records where contact_id=$1', [first.contact]), 0);
  await assert.rejects(actor(second.id, 'select count(*) from private.nmi_payment_ledger'), { code: '42501' });
});

test('Billing history is newest first with actual currencies, safe status details and only live or manual records', async () => {
  await recordedPayment(first, 2300, '2026-11-01T10:00:00Z');
  await recordedPayment(first, 9900, '2026-12-02T10:00:00Z', 'sandbox');
  const liveMembership = await coaching(first, { saved: true });
  await nmiPayment(first, liveMembership);
  await nmiPayment(first, liveMembership, { status: 'failed', transaction: null, date: '2026-11-20T10:00:00Z' });
  const sandboxMembership = await coaching(second, { mode: 'sandbox', saved: true });
  await nmiPayment(second, sandboxMembership, { mode: 'sandbox' });

  const result = await billing(first);
  assert.deepEqual(result.payments, [
    { occurred_at: '2026-12-04T10:00:00+00:00', amount_cents: 8900, currency: 'CAD', status: 'Paid' },
    { occurred_at: '2026-11-20T10:00:00+00:00', amount_cents: 8900, currency: 'CAD', status: 'Failed' },
    { occurred_at: '2026-11-01T10:00:00+00:00', amount_cents: 2300, currency: 'USD', status: 'Recorded' },
  ]);
  assert.deepEqual(Object.keys(result).sort(), ['invoices', 'payment_method_present', 'payments', 'plan']);
  assert.equal(JSON.stringify(result).includes('vault-private-fixture'), false);
  assert.deepEqual(await billing(second), { plan: null, payment_method_present: false, invoices: [], payments: [] });
});

test('Billing history retains legacy own events and keeps one row for a matching provider operation', async () => {
  const subscription = await value(`insert into public.membership_subscriptions(membership_id,contact_id)
    values($1,$2) returning id`, [membership, first.contact]);
  await nmiPayment(first, await coaching(first));
  await query('alter table public.payment_records disable trigger a_production_payment_record_hold');
  await query(`insert into public.payment_records
    (contact_id,amount_cents,currency,payment_method,recorded_by,provider,provider_mode,provider_transaction_id)
    values($1,8900,'CAD','external_card',$2,'NMI','live','10000001')`, [first.contact, first.id]);
  await query('alter table public.payment_records enable trigger a_production_payment_record_hold');
  await query(`insert into public.billing_events
    (membership_id,subscription_id,contact_id,event_type,occurred_at,currency,amount_cents,provider,provider_payment_id)
    values ($1,$2,$3,'payment_succeeded','2026-12-04T10:00:00Z','CAD',8900,'NMI','10000001'),
           ($1,$2,$3,'refund','2026-12-03T10:00:00Z','CAD',500,'NMI','10000001'),
           ($1,$2,$3,'manual_adjustment','2026-11-21T10:00:00Z',null,null,null,null)`, [membership, subscription, first.contact]);

  assert.deepEqual((await billing(first)).payments.map(row => [row.amount_cents, row.currency, row.status]), [
    [8900, 'CAD', 'Paid'], [-500, 'CAD', 'Refunded'], [null, null, 'Adjustment'],
  ]);
  assert.deepEqual((await billing(second)).payments, []);
});

test('Only an assigned approved monthly price is labeled as the current price and CAD display excludes Québec', async () => {
  assert.equal((await billing(first)).plan.price_currency, 'USD');
  await query("update public.client_memberships set currency='CAD' where id=$1", [membership]);
  assert.equal((await billing(first)).plan.price_currency, 'CAD');
  await query("update public.contacts set state='Québec' where id=$1", [first.contact]);
  assert.equal((await billing(first)).plan.price_currency, null);
  assert.equal((await billing(first)).plan.amount_cents, null);
  await query("update public.contacts set state='Ontario' where id=$1", [first.contact]);
  await query("update public.client_memberships set billing_choice='one_time', amount_cents=96000 where id=$1", [membership]);
  assert.deepEqual((await billing(first)).plan, {
    name: 'Holistic Foundations', price_currency: null, amount_cents: 96000, currency: 'CAD',
    billing_interval: 'one_time', interval_count: 1, subscription_status: null,
  });
});

test('Billing uses the recorded membership terms and lists only invoices linked to its exact contact and subscription', async () => {
  const legacyPlan = await value(`insert into public.billing_plans
    (plan_key,program_code,name,billing_interval,amount_cents,currency)
    values('test-legacy-plan','holistic-foundations','Legacy checkout plan','monthly',1299,'USD') returning id`);
  const subscription = await value(`insert into public.membership_subscriptions
    (membership_id,contact_id,billing_plan_id,status) values($1,$2,$3,'active') returning id`, [membership, first.contact, legacyPlan]);
  await query(`insert into public.billing_invoices
    (membership_id,subscription_id,contact_id,invoice_number,amount_due_cents,currency,metadata)
    values($1,$2,$3,'RVA-QA-FRESH',8900,'USD','{"private":"test fixture"}'),
    ($1,$2,$4,'RVA-QA-MISMATCHED',8900,'USD','{}')`, [membership, subscription, first.contact, second.contact]);

  const result = await billing(first);
  assert.equal(result.plan.name, 'Holistic Foundations');
  assert.equal(result.plan.amount_cents, 8900);
  assert.equal(result.plan.subscription_status, 'active');
  assert.deepEqual(result.invoices.map(invoice => [invoice.invoice_number, invoice.amount_due_cents]), [['RVA-QA-FRESH', 8900]]);
  assert.equal(JSON.stringify(result.invoices).includes('test fixture'), false);
  assert.deepEqual((await billing(second)).invoices, []);
});

test('Unclaimed, inactive, admin-suspended, unlinked and anonymous users have no billing access', async () => {
  await recordedPayment(first, 8900, '2026-12-01T10:00:00Z');
  await query("update public.client_access set needs_onboarding_claim=true where user_id=$1", [first.id]);
  assert.equal(await billing(first), null);
  await query("update public.client_access set needs_onboarding_claim=false,status='inactive' where user_id=$1", [first.id]);
  assert.equal(await billing(first), null);
  await query("update public.client_access set status='suspended' where user_id=$1", [first.id]);
  assert.equal(await billing(first), null);
  assert.equal(await billing(await createUser()), null);
  await assert.rejects(actor(null, 'select public.get_my_member_billing()', [], 'anon'), { code: '42501' });
});
