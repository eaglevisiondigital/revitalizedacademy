const assert = require('node:assert/strict');
const {createHash, randomUUID} = require('node:crypto');
const {after, afterEach, before, beforeEach, test} = require('node:test');
const {Client} = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE) {
  throw new Error('Isolated local database required');
}

const db = new Client();
const email = 'billing-member@example.invalid';
const planKey = 'billing-subscription-test';
const fixture = {provider_mode: 'sandbox', sandbox_recipients: [email]};
let owner, coach, contact, membership, plan;

async function value(sql, values) {
  return Object.values((await db.query(sql, values)).rows[0])[0];
}
async function scoped(role, actor, sql, args) {
  await db.query('savepoint billing_rpc');
  try {
    await db.query('set local role ' + role);
    await db.query("select set_config('request.jwt.claim.sub',$1,true)", [actor || '']);
    const result = await value(sql, args);
    await db.query('reset role');
    await db.query('release savepoint billing_rpc');
    return result;
  } catch (error) {
    await db.query('rollback to savepoint billing_rpc');
    await db.query('release savepoint billing_rpc');
    throw error;
  }
}
function command(action, data = {}) {
  return scoped('service_role', null, 'select public.nmi_billing_subscription_command($1,$2)', [
    action, {...fixture, ...data},
  ]);
}
function staff(action, subscription_id, data = {}) {
  return command('staff_' + action, {actor_id: owner, subscription_id, ...data});
}
function list(actor = owner) {
  return scoped('authenticated', actor, 'select public.staff_billing_subscription_list($1)', [contact]);
}
function invoice(action = 'list', data = {}) {
  return scoped('service_role', null, 'select public.payment_invoice_command($1,$2)', [
    action, {actor_id: owner, contact_id: contact, ...data},
  ]);
}
function apply(attempt, status, fields) {
  return scoped('service_role', null, 'select public.nmi_payment_command($1,$2)', ['outcome', {
    reference: attempt.reference, provider_mode: attempt.provider_mode,
    currency: attempt.currency, amount_cents: attempt.amount_cents, status, ...fields,
  }]);
}
async function assign() {
  const token_hash = createHash('sha256').update(randomUUID()).digest('hex');
  const result = await staff('assign', undefined, {membership_id: membership, billing_plan_id: plan, token_hash});
  return {...result, token_hash};
}
async function initialClaim(subscription, options = {}) {
  return command('token_claim', {
    token_hash: subscription.token_hash, recurring_consent: true,
    consent_cents: 4900, consent_interval_months: 2, ...options,
  });
}
async function advanceFixture(subscriptionId) {
  await db.query("update private.nmi_billing_schedules set period_due_at=now()-interval '1 minute' where subscription_id=$1",
    [subscriptionId]);
  await db.query("update public.membership_subscriptions set next_charge_at=now()-interval '1 minute' where id=$1",
    [subscriptionId]);
}
async function start() {
  const subscription = await assign();
  const {attempt} = await initialClaim(subscription);
  await apply(attempt, 'paid', {provider_transaction_id: '501', vault_id: 'billing-test-vault'});
  await apply(attempt, 'paid', {provider_transaction_id: '501', vault_id: 'billing-test-vault'});
  const receipts = await invoice();
  assert.equal(receipts.length, 1);
  const [receipt] = receipts;
  assert.equal(receipt.kind, 'subscription');
  assert.equal(receipt.contact_id, contact);
  assert.equal(receipt.status, 'paid');
  assert.equal(receipt.ledger_paid_cents, 4900);
  assert.ok(receipt.paid_at);
  assert.deepEqual(receipt.line_items, [{description: 'Test months', amount_cents: 4900}]);
  assert.equal(receipt.payments[0].method, 'card');
  assert.deepEqual((await invoice('global_list', {status: 'paid'})).invoices, receipts);
  assert.equal((await invoice('global_list', {status: 'refunded'})).invoices.length, 0);
  await assert.rejects(invoice('list', {actor_id: coach}), /invoice_not_available/);
  assert.doesNotMatch(JSON.stringify(receipts), /provider|vault|token_hash|transaction_id/);
  for (const flag of ['can_edit','can_external','can_send','can_checkout','can_void']) assert.equal(receipt[flag], false);
  const invoice_id = receipt.id;
  await assert.rejects(invoice('delivery_context', {invoice_id}), /invoice_locked/);
  await assert.rejects(invoice('edit', {invoice_id, line_items: receipt.line_items, due_date: receipt.due_date}), /invoice_locked/);
  await assert.rejects(invoice('external', {invoice_id, amount_cents: 4900, nonce: randomUUID(),
    received_date: receipt.due_date, method_note: 'Test'}), /invoice_locked/);
  await assert.rejects(invoice('void', {invoice_id, reason: 'Test'}), /invoice_locked/);
  return subscription;
}

before(() => db.connect());
after(() => db.end());
beforeEach(async () => {
  await db.query('begin');
  owner = randomUUID();
  coach = randomUUID();
  await db.query('insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now()),($3,$4,now())',
    [owner, 'billing-owner@example.invalid', coach, 'billing-coach@example.invalid']);
  await db.query(`insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope)
    values ($1,'owner','active','complete','all'),($2,'coach','active','complete','all')`, [owner, coach]);
  await db.query("update public.staff_access set onboarding_status='complete' where user_id in ($1,$2)", [owner, coach]);
  for (const permission of ['finance.view', 'finance.manage', 'crm.view']) {
    await db.query("insert into public.staff_permission_catalog(permission_key,label,category) values($1,$1,'Finance') on conflict do nothing",
      [permission]);
    await db.query(`insert into public.staff_role_permission_defaults(role,permission_key,allowed)
      values ('owner',$1,true),('coach',$1,false) on conflict(role,permission_key) do update set allowed=excluded.allowed`, [permission]);
  }
  await db.query("update private.payment_configuration set enabled=true,provider_mode='sandbox'");
  contact = await value("insert into public.contacts(first_name,email,country,state) values ('Test Billing',$1,'Canada','Ontario') returning id",
    [email]);
  membership = await value(`insert into public.client_memberships(primary_contact_id,program_code,currency)
    values ($1,'holistic-foundations','CAD') returning id`, [contact]);
  plan = await value(`insert into public.billing_plans(plan_key,name,program_code,amount_cents,billing_interval,interval_count)
    values($1,'Test months','holistic-foundations',4900,'custom',2) returning id`, [planKey]);
});
afterEach(() => db.query('rollback'));

test('assignment freezes visible plan terms and validates exact recurring consent', async () => {
  const subscription = await assign();
  assert.equal(subscription.currency, 'CAD');
  assert.equal(subscription.status, 'pending');
  await db.query("update public.billing_plans set amount_cents=9900,interval_count=4,active=false where id=$1", [plan]);
  const [frozen] = await list();
  assert.equal(frozen.amount_cents, 4900);
  assert.equal(frozen.interval_count, 2);
  assert.equal(frozen.billing_plan_id, plan);
  assert.equal(frozen.can_link, true);
  assert.equal(frozen.next_charge_at, null);
  for (const forbidden of ['provider', 'provider_customer_id', 'provider_subscription_id', 'vault_id', 'initial_transaction_id']) {
    assert.equal(Object.hasOwn(frozen, forbidden), false, forbidden + ' is private');
  }
  await assert.rejects(initialClaim(subscription, {consent_interval_months: 4}), /consent_required/);
  const {attempt} = await initialClaim(subscription);
  assert.equal(attempt.amount_cents, 4900);
  await assert.rejects(initialClaim(subscription), /payment_processing/);
  await apply(attempt, 'paid', {provider_transaction_id: '501', vault_id: 'billing-test-vault'});
  const [active] = await list();
  assert.equal(active.status, 'active');
  assert.equal(active.can_link, false);
  assert.equal(active.can_assign, false);
  assert.equal(await value(`select next_charge_at=started_at+interval '2 months'
    from public.membership_subscriptions where id=$1`, [subscription.subscription_id]), true);
});

test('staff can refund the full sandbox charge once and read the audit trail for that subscription', async () => {
  const subscription = await assign();
  const {attempt} = await initialClaim(subscription);
  const details = {contact_id: contact, attempt_id: attempt.id, reason: 'Test charge refund'};
  const refund = (action, options = {}) => staff('refund_' + action, subscription.subscription_id, {...details, ...options});
  await assert.rejects(refund('claim'), /reversal_not_available/);
  await apply(attempt, 'paid', {provider_transaction_id: '501', vault_id: 'billing-test-vault'});
  await db.query("update public.staff_access set display_name='Test Finance Owner' where user_id=$1", [owner]);

  assert.deepEqual(await refund('context'), {payer_email: email, currency: 'CAD'});
  await assert.rejects(refund('claim', {actor_id: coach}), /Financial management permission required/);
  await assert.rejects(refund('claim', {contact_id: randomUUID()}), /reversal_not_available/);
  await assert.rejects(refund('claim', {subscription_id: randomUUID()}), /reversal_not_available/);
  await assert.rejects(refund('claim', {provider_mode: 'live'}), /payments_unavailable/);
  await assert.rejects(refund('claim', {reason: '  '}), /invalid_reversal_reason/);
  assert.equal((await list())[0].payments[0].can_refund, true);

  const attemptToRefund = await refund('claim', {amount_cents: 1});
  assert.equal(attemptToRefund.purpose, 'refund');
  assert.equal(attemptToRefund.amount_cents, 4900);
  assert.equal(attemptToRefund.original_transaction_id, '501');
  assert.equal(attemptToRefund.billing_subscription_id, subscription.subscription_id);
  assert.equal(attemptToRefund.provider_mode, 'sandbox');
  await assert.rejects(refund('claim'), /payment_processing/);
  assert.equal((await list())[0].payments[0].can_refund, false);
  const [pending] = await invoice();
  assert.equal(pending.status, 'paid');
  assert.equal(pending.reversals[0].status, 'processing');
  await apply(attemptToRefund, 'refunded', {provider_transaction_id: '502'});
  await apply(attemptToRefund, 'refunded', {provider_transaction_id: '502'});
  await assert.rejects(refund('claim'), /payment_processing/);

  const [active] = await list();
  const [charge] = active.payments;
  assert.equal(active.status, 'active');
  assert.equal(charge.attempt_id, attempt.id);
  assert.equal(charge.amount_cents, 4900);
  assert.equal(charge.can_refund, false);
  assert.ok(charge.occurred_at);
  assert.equal(charge.refunds.length, 1);
  assert.deepEqual(charge.refunds[0], {
    status: 'succeeded', amount_cents: 4900, issued_by_name: 'Test Finance Owner',
    issued_at: charge.refunds[0].issued_at, reason: details.reason, reason_category: null,
  });
  assert.ok(charge.refunds[0].issued_at);
  assert.equal(Object.hasOwn(charge, 'provider_transaction_id'), false);
  assert.equal(Object.hasOwn(charge.refunds[0], 'provider_transaction_id'), false);
  assert.equal(await value('select sum(signed_amount_cents) from private.nmi_payment_ledger where attempt_id in ($1,$2)',
    [attempt.id, attemptToRefund.id]), '0');
  assert.deepEqual(await value(`select jsonb_object_agg(action,amount_cents) from private.nmi_billing_history
    where subscription_id=$1 and action in ('payment_succeeded','refund')`, [subscription.subscription_id]),
    {payment_succeeded: 4900, refund: 4900});
  assert.equal(await value("select count(*) from private.nmi_billing_history where subscription_id=$1 and action='refund'",
    [subscription.subscription_id]), '1');
  const [refunded] = await invoice();
  assert.equal(refunded.id, pending.id);
  assert.equal(refunded.status, 'refunded');
  assert.equal(refunded.ledger_paid_cents, 0);
  assert.equal(refunded.payments.length, 1);
  assert.equal(refunded.reversals.length, 1);
  assert.equal(refunded.reversals[0].status, 'succeeded');
  assert.equal(refunded.reversals[0].reason, details.reason);
  assert.equal(refunded.reversals[0].issued_by, owner);
  assert.deepEqual((await invoice('global_list', {status: 'refunded'})).invoices, [refunded]);
  assert.equal((await invoice('global_list', {status: 'paid'})).invoices.length, 0);
});

test('a delayed webhook creates one paid invoice, never one for a pending or uncertain sale', async () => {
  const subscription = await assign();
  const {attempt} = await initialClaim(subscription);
  assert.deepEqual(await invoice(), []);
  await apply(attempt, 'review');
  assert.deepEqual(await invoice(), []);
  const webhook = () => scoped('service_role', null, 'select public.nmi_payment_command($1,$2)', ['webhook', {
    reference: attempt.reference, provider_mode: 'sandbox', operation: 'sale', status: 'paid',
    amount_cents: 4900, currency: 'CAD', provider_transaction_id: '503', event_id: 'test-sale',
  }]);
  assert.equal((await webhook()).matched, true);
  assert.equal((await webhook()).matched, true);
  assert.equal((await invoice())[0].status, 'paid');
  assert.equal((await list())[0].failure_category, 'payment_method_pending_verification');
  await apply(attempt, 'paid', {provider_transaction_id: '503', vault_id: 'billing-test-vault'});
  assert.equal((await invoice()).length, 1);
  assert.equal((await list())[0].status, 'active');
});

test('a rejected refund keeps the invoice paid, and preserves the reason when retried', async () => {
  const {subscription_id} = await start();
  const {attempt_id} = (await list())[0].payments[0];
  const claim = reason => staff('refund_claim', subscription_id, {contact_id: contact, attempt_id, reason});
  await apply(await claim('Before settlement'), 'failed', {failure_code: 'nmi_300', reason_category: 'not_settled'});
  const [paid] = await invoice();
  assert.equal(paid.status, 'paid');
  assert.equal(paid.ledger_paid_cents, 4900);
  assert.equal(paid.reversals[0].reason_category, 'not_settled');
  assert.equal((await list())[0].payments[0].can_refund, true);
  await apply(await claim('After settlement'), 'refunded', {provider_transaction_id: '509'});
  const [reversed] = await invoice();
  assert.equal(reversed.status, 'refunded');
  assert.deepEqual(reversed.reversals.map(entry => entry.reason).sort(), ['After settlement', 'Before settlement']);
});

test('an initial external receipt stays distinct in private, client and member history without an online charge', async () => {
  const {subscription_id} = await assign();
  const member = randomUUID();
  await db.query("insert into auth.users(id,email,email_confirmed_at) values ($1,'member-self@example.invalid',now())", [member]);
  await db.query("insert into public.client_access(contact_id,membership_id,user_id,status) values ($1,$2,$3,'active')",
    [contact, membership, member]);
  await staff('external', subscription_id, {amount_cents: 4900, received_at: await value('select now()'), method_note: 'Cash receipt'});
  assert.equal(await value("select count(*) from private.nmi_payment_attempts where contact_id=$1", [contact]), '0');
  assert.equal((await list())[0].payments[0].method, 'external');
  const [paid] = await invoice();
  assert.equal(paid.status, 'paid');
  assert.equal(paid.payments[0].method, 'external');
  const events = actor => scoped('authenticated', actor, 'select array_agg(event_type) from public.my_payment_history');
  assert.deepEqual(await events(member), ['external_payment']);
  assert.equal(await events(coach), null);
});

test('scheduled billing submits once and exposes failed, retried, external and cancelled states', async () => {
  const {subscription_id} = await start();
  assert.equal(await command('due_claim'), null);
  await advanceFixture(subscription_id);
  const {attempt, vault_id, initial_transaction_id} = await command('due_claim');
  assert.equal(vault_id, 'billing-test-vault');
  assert.equal(initial_transaction_id, '501');
  assert.equal(attempt.amount_cents, 4900);
  assert.equal(await command('due_claim'), null);
  await apply(attempt, 'failed', {failure_code: 'nmi_202'});
  assert.equal((await invoice()).length, 1);
  const [failed] = await list();
  assert.equal(failed.status, 'past_due');
  assert.equal(failed.failure_category, 'insufficient_funds');
  assert.equal(failed.can_retry, true);
  assert.ok(failed.last_failure_at);
  const retry = await staff('retry', subscription_id);
  assert.equal(retry.attempt.membership_cycle, attempt.membership_cycle);
  await apply(retry.attempt, 'paid', {provider_transaction_id: '502'});
  await staff('pause', subscription_id);
  assert.equal((await list())[0].status, 'paused');
  await staff('resume', subscription_id);
  await advanceFixture(subscription_id);
  const receipt = await value("select to_char(now(), 'YYYY-MM-DD HH24:MI:SS') || 'Z'");
  await assert.rejects(staff('external', subscription_id, {amount_cents: 4899, received_at: receipt, method_note: 'Square'}),
    /billing_external_amount_invalid/);
  const external = await staff('external', subscription_id, {amount_cents: 4900, received_at: receipt, method_note: 'Square'});
  assert.ok(external.next_charge_at);
  await assert.rejects(staff('external', subscription_id, {amount_cents: 4900, received_at: receipt, method_note: 'Square'}),
    /billing_subscription_not_due/);
  await staff('cancel', subscription_id);
  assert.equal((await list())[0].status, 'cancelled');
  assert.equal((await list())[0].next_charge_at, null);
  assert.equal(await value("select count(*) from private.nmi_billing_history where action='external_payment'"), '1');
  const receipts = await invoice();
  assert.equal(receipts.length, 3);
  const manual = receipts.find(row => row.payments[0].method === 'external');
  assert.equal(manual.status, 'paid');
  assert.equal(manual.payments[0].method_note, 'Square');
  assert.equal(manual.attempt_id, null);
  const entry = (await list())[0].payments.find(row => row.method === 'external');
  assert.equal(entry.can_refund, false);
  assert.equal(entry.amount_cents, 4900);
  assert.equal(entry.method_note, 'Square');
  assert.equal(await value(`select count(*) from private.nmi_payment_ledger l
    join private.nmi_payment_attempts a on a.id=l.attempt_id where a.billing_subscription_id=$1`, [subscription_id]), '3');
});

test('only finance managers can use staff billing APIs and no path claims a live transaction', async () => {
  await assert.rejects(list(coach), /Financial management permission required/);
  await assert.rejects(command('staff_assign', {actor_id: coach, membership_id: membership, billing_plan_id: plan}),
    /Financial management permission required/);
  await assert.rejects(scoped('authenticated', owner, 'select public.nmi_billing_subscription_command($1,$2)',
    ['staff_assign', fixture]), /permission denied/);
  await assert.rejects(command('due_claim', {provider_mode: 'live'}), /payments_unavailable/);
  await assert.rejects(staff('assign', undefined, {
    sandbox_recipients: [], membership_id: membership, billing_plan_id: plan, token_hash: 'a'.repeat(64),
  }), /billing_subscription_unavailable/);
});

async function preview() {
  const {handleBillingSubscriptions} = await import('../../netlify/functions/_shared/billing-subscriptions.mjs');
  const origin = 'https://deploy-preview-336--revitalizedacademy.netlify.app';
  const {projectRef, review} = require('../../config/nmi-billing-preview.json');
  const project = 'https://' + projectRef + '.supabase.co';
  const workerToken = 'worker-credential-for-isolated-fixture';
  const bindings = new Map(Object.entries({
    CONTEXT: 'deploy-preview',
    SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
    DEPLOY_PRIME_URL: origin,
    RVA_PAYMENTS_SUPABASE_URL: project,
    RVA_PAYMENTS_ORIGIN: origin,
    RVA_PAYMENTS_PREVIEW_ORIGIN: origin,
    RVA_BILLING_PREVIEW_REVIEW_ID: review,
    RVA_PAYMENTS_MODE: 'sandbox',
    RVA_PAYMENTS_ENABLED: 'true',
    RVA_PAYMENTS_SUPABASE_ANON_KEY: 'anon-fixture',
    RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: 'service-fixture',
    RVA_PAYMENTS_SANDBOX_RECIPIENTS: email,
    RVA_PAYMENT_GATEWAY: 'nmi',
    RVA_NMI_SANDBOX_API_KEY: 'transaction-fixture',
    RVA_NMI_SANDBOX_TOKENIZATION_KEY: 'tokenize-fixture',
    RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: 'webhook-fixture',
    RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: 'elavonemv',
    RVA_BILLING_PREVIEW_WORKER_TOKEN: workerToken,
  }));
  const nmiCalls = [];
  const fetcher = async (url, options) => {
    if (url === project + '/auth/v1/user') {
      assert.equal(options.headers.authorization, 'Bearer test-staff');
      return Response.json({id: owner, email_confirmed_at: '2026-01-01'});
    }
    if (url.startsWith(project + '/rest/v1/rpc/')) {
      const name = url.split('/').at(-1);
      assert.ok(['nmi_payment_command','nmi_billing_subscription_command'].includes(name));
      const {p_action,p_data} = JSON.parse(options.body);
      try {
        return Response.json(await scoped('service_role', null, 'select public.' + name + '($1,$2)', [p_action,p_data]));
      } catch (error) {
        return Response.json({message: error.message}, {status: error.code === '42501' ? 403 : 409});
      }
    }
    assert.equal(url, 'https://sandbox.nmi.com/api/transact.php');
    const form = options.body;
    nmiCalls.push(form);
    return new Response(new URLSearchParams({
      response: '1', response_code: '100', type: form.get('type'), transactionid: String(503 + nmiCalls.length),
      ...(form.get('customer_vault') === 'add_customer' && {customer_vault_id: 'test-vault'}),
      orderid: form.get('orderid'), amount: form.get('amount'), currency: 'CAD',
    }).toString());
  };
  const run = (action, body, token = action.startsWith('staff-') ? 'test-staff' : null) =>
    handleBillingSubscriptions(new Request(origin+'/api/billing-subscriptions/' + action, {
      method:'POST', headers:{origin, ...(token && {Authorization:'Bearer ' + token})}, body:JSON.stringify(body),
    }), bindings, {fetcher});
  return {run, workerToken, nmiCalls};
}

test('the preview handler assigns, charges and refunds with the real invoice and audit RPCs', async () => {
  const {run, nmiCalls} = await preview();
  const assignment = await run('staff-assign', {membership_id: membership, billing_plan_id: plan});
  assert.equal(assignment.status, 200);
  const {subscription, url} = await assignment.json();
  const token = new URL(url).hash.slice(1);
  assert.equal((await (await run('summary', {token})).json()).can_pay, true);
  assert.equal((await (await run('checkout', {token})).json()).mode, 'sandbox');
  const input = {token, payment_token: 'test-card-token', consent_cents: 4900, consent_interval_months: 2};
  assert.equal((await run('complete', input)).status, 400);
  assert.equal(nmiCalls.length, 0);
  input.recurring_consent = true;
  const paid = await (await run('complete', input)).json();
  assert.equal(paid.status, 'active');
  assert.equal(paid.payment_outcome, 'succeeded');
  assert.equal(paid.can_pay, false);
  assert.equal((await run('complete', input)).status, 409);
  assert.equal(nmiCalls.length, 1);
  assert.equal(nmiCalls[0].get('payment_token'), input.payment_token);
  assert.equal(nmiCalls[0].get('amount'), '49.00');
  assert.equal(nmiCalls[0].get('currency'), 'CAD');
  const [issued] = await invoice();
  assert.equal(issued.status, 'paid');
  const [record] = await list();
  assert.equal(record.subscription_id, subscription.subscription_id);
  const refund = {subscription_id: record.subscription_id, contact_id: contact,
    attempt_id: record.payments[0].attempt_id, reason: 'Synthetic payment test'};
  assert.equal((await (await run('staff-refund', refund)).json()).status, 'succeeded');
  assert.equal((await run('staff-refund', refund)).status, 409);
  assert.equal(nmiCalls.length, 2);
  assert.equal(nmiCalls[1].get('type'), 'refund');
  assert.equal(nmiCalls[1].get('transactionid'), '504');
  assert.equal(nmiCalls[1].get('amount'), '49.00');
  const [reversed] = await invoice();
  assert.equal(reversed.id, issued.id);
  assert.equal(reversed.status, 'refunded');
  assert.equal((await list())[0].payments[0].refunds[0].status, 'succeeded');
  assert.deepEqual(await value(`select array_agg(action order by action) from private.nmi_billing_history
    where subscription_id=$1`, [record.subscription_id]), ['payment_succeeded','plan_assigned','recurring_consent','refund']);
});

test('preview worker accepts only its own credential and sends CAD stored-card payments to the NMI sandbox host', async () => {
  const {subscription_id} = await start();
  await advanceFixture(subscription_id);
  const {run: request, nmiCalls, workerToken} = await preview();
  const run = token => request('run-due', {}, token);
  assert.equal((await run('wrong-credential')).status, 403);
  assert.equal(nmiCalls.length, 0);
  assert.deepEqual(await (await run(workerToken)).json(), {processed:1,status:'succeeded'});
  assert.deepEqual(await (await run(workerToken)).json(), {processed:0});
  assert.equal(nmiCalls.length, 1);
  const form = nmiCalls[0];
  assert.equal(form.get('currency'), 'CAD');
  assert.equal(form.get('processor_id'), 'elavonemv');
  assert.equal(form.get('customer_vault_id'), 'billing-test-vault');
  assert.equal(form.get('initial_transaction_id'), '501');
  assert.equal(form.get('payment_token'), null);
  assert.equal(form.get('ccnumber'), null);
  assert.equal((await list())[0].status, 'active');
});

test('managed save cannot bypass contact scope, either finance permission, or the private command boundary', async () => {
  const request = {actor_id: coach, membership_id: membership, billing_plan_id: plan, token_hash: 'a'.repeat(64)};
  await db.query(`insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
    values ($1,'finance.manage',true,$2),($1,'crm.view',true,$2)`, [coach, owner]);
  await assert.rejects(command('staff_assign', request), {code: '42501'});
  await db.query(`insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
    values ($1,'finance.view',true,$2)`, [coach, owner]);
  await db.query("update public.staff_access set contact_scope='assigned' where user_id=$1", [coach]);
  await assert.rejects(command('staff_assign', request), {code: '42501'});
  await db.query('update public.contacts set assigned_to=$1 where id=$2', [coach, contact]);
  await assert.rejects(command('staff_assign', {...request, amount_cents: 1}), /invalid_request/);
  await assert.rejects(command('staff_assign', {...request, provider: 'override'}), /invalid_request/);
  for (const role of ['anon', 'authenticated', 'service_role']) {
    assert.equal(await value(`select has_function_privilege($1,
      'public.create_membership_subscription(uuid,uuid,text,text,text,text,timestamptz,timestamptz)','execute')`, [role]), false);
    assert.equal(await value(`select has_function_privilege($1,
      'private.nmi_billing_subscription_command(text,jsonb)','execute')`, [role]), false);
  }
  assert.deepEqual(await list(), []);
  assert.equal((await command('staff_assign', request)).status, 'pending');
});

test('Established Member Annual honors existing eligibility and the audited override', async () => {
  await db.query(`update public.billing_plans set plan_key='rva_established_annual',amount_cents=94800,
    interval_count=12,commitment_months=12 where id=$1`, [plan]);
  await assert.rejects(assign(), /billing_plan_unavailable/);
  await scoped('authenticated', owner, `select public.set_program_plan_eligibility_override(
    $1,'holistic_foundations_annual_established',true,'Authorized synthetic test eligibility',null)`, [contact]);
  assert.equal((await assign()).status, 'pending');
});

test('an open standalone coaching membership and managed coaching cannot collect twice in either order', async () => {
  await db.query(`update public.billing_plans set plan_key='rva_coaching_monthly',amount_cents=9900,
    billing_interval='monthly',interval_count=1,commitment_months=1 where id=$1`, [plan]);
  // Exercise the overlap guard even for a privileged historical import.
  const legacyFixture = () => scoped('postgres', owner, "select private.staff_coaching_membership('create',$1,$2)",
    [contact, {...fixture, token_hash: 'b'.repeat(64)}]);
  await db.query('savepoint standalone_first');
  await legacyFixture();
  await assert.rejects(assign(), /billing_enrollment_autopay_exists/);
  await db.query('rollback to savepoint standalone_first');
  await assign();
  await assert.rejects(legacyFixture(), /billing_enrollment_autopay_exists/);
  const other = await value(`insert into public.client_memberships(primary_contact_id,program_code,currency)
    values ($1,'holistic-foundations','CAD') returning id`, [contact]);
  await assert.rejects(staff('assign', undefined, {membership_id: other, billing_plan_id: plan, token_hash: 'c'.repeat(64)}),
    /billing_enrollment_autopay_exists/);
});
