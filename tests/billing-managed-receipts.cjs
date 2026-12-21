'use strict';
// Also run at build time on #350. No site credentials, HTTP calls, test
// cards, active accounts or real mailboxes are needed for these tests.
const assert = require('node:assert/strict');
const {test} = require('node:test');
const scope = require('../config/nmi-billing-preview.json');
const {captureAfterPayment, captureManagedReceipt, receiptWorker} =
  require('../netlify/nmi-billing-preview-functions/_shared/managed-receipts.mts');
const alias = 'https://deploy-preview-' + scope.acceptance.review + '--' + scope.host;
const url = 'https://' + scope.projectRef + '.supabase.co';
const payer = 'managed@example.invalid';
const worker = 'synthetic-worker-authorization-only';
function setup(overrides = {}, reply = {}) {
  const values = {CONTEXT: 'deploy-preview', SITE_ID: scope.siteId, DEPLOY_PRIME_URL: alias,
    RVA_PAYMENTS_PREVIEW_ORIGIN: alias, RVA_PAYMENTS_ORIGIN: alias,
    RVA_BILLING_PREVIEW_REVIEW_ID: scope.review, RVA_PAYMENTS_SUPABASE_URL: url,
    RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture', RVA_PAYMENTS_MODE: 'sandbox',
    RVA_PAYMENTS_ENABLED: 'true', RVA_PAYMENT_GATEWAY: 'nmi', RVA_PAYMENTS_SANDBOX_RECIPIENTS: payer,
    RVA_BILLING_PREVIEW_WORKER_TOKEN: worker, ...overrides};
  const env = {get: name => values[name]};
  const job = {id: crypto.randomUUID(), claim: crypto.randomUUID(), cycle: 2, amount_cents: 9900,
    payer_email: payer, currency: 'CAD', description: 'Do not copy database or payer details', ...reply};
  const calls = [];
  let taken = false;
  const db = async (endpoint, init) => {
    assert.equal(endpoint, url + '/rest/v1/rpc/billing_test_subscription_receipt');
    assert.equal(init.method, 'POST');
    const {p_action, p_data} = JSON.parse(init.body);
    assert.equal(p_data.provider_mode, 'sandbox');
    calls.push({p_action, p_data});
    if (p_action === 'claim') {
      assert.deepEqual(p_data.recipients, [payer]);
      if (taken) return Response.json(null);
      taken = true;
      return Response.json(job);
    }
    assert.equal(p_action, 'done');
    assert.equal(p_data.id, job.id);
    assert.equal(p_data.claim, job.claim);
    return Response.json({accepted: true});
  };
  return {env, db, job, calls};
}

function noNetwork(t) {
  const mock = t.mock.method(globalThis, 'fetch', async () => { throw Error('Unexpected external request'); });
  t.after(() => assert.equal(mock.mock.callCount(), 0));
}

for (const amount of [9900, 26700, 10000, 47400, 82800, 94800]) {
  test('capture only the two expected managed receipt envelopes for ' + amount + ' CAD cents', async t => {
    noNetwork(t);
    for (const cycle of [1, 2]) {
      const {env, db, calls, job} = setup({}, {cycle, amount_cents: amount});
      assert.deepEqual(await captureManagedReceipt(env, db), {captured: 1});
      assert.deepEqual(await captureManagedReceipt(env, db), {captured: 0});
      assert.deepEqual(calls.map(x => x.p_action), ['claim', 'done', 'claim']);
      assert.deepEqual(calls[1].p_data, {
        id: job.id, claim: job.claim, captured: true, provider_mode: 'sandbox',
        subject: cycle === 1 ? 'TEST · Membership payment receipt' : 'TEST · Membership renewal receipt',
        text: ['ReVitalized Academy', 'TEST receipt · No live funds were collected.', '',
          'Membership payment · Cycle ' + cycle, 'Payment received: ' + (amount / 100).toFixed(2) + ' CAD'].join('\n'),
      });
    }
  });
}

test('only the exact preview and its sandbox project can claim a receipt', async t => {
  noNetwork(t);
  for (const override of [{CONTEXT: 'production'}, {RVA_PAYMENT_GATEWAY: 'other'},
    {RVA_PAYMENTS_MODE: 'live'}, {RVA_PAYMENTS_SANDBOX_RECIPIENTS: '*'},
    {RVA_PAYMENTS_ORIGIN: alias.replace('-350', '-336')}, {DEPLOY_PRIME_URL: 'https://unapproved.invalid'}]) {
    const {env, db, calls} = setup(override);
    assert.deepEqual(await captureManagedReceipt(env, db), {captured: 0});
    assert.equal(calls.length, 0);
  }
  const {env, db, calls} = setup({RVA_PAYMENTS_SUPABASE_URL: 'https://unapproved.invalid'});
  await assert.rejects(captureManagedReceipt(env, db));
  assert.equal(calls.length, 0);
});

test('invalid recipient, currency, cycle or amount cannot be recorded as captured', async t => {
  noNetwork(t);
  for (const overrides of [{payer_email: 'unapproved@example.invalid'}, {currency: 'USD'},
    {amount_cents: 0}, {amount_cents: 99.7}, {cycle: null}, {cycle: '1'}]) {
    const {env, db, calls, job} = setup({}, overrides);
    await assert.rejects(captureManagedReceipt(env, db));
    assert.deepEqual(calls[1].p_data, {id: job.id, claim: job.claim, captured: false, provider_mode: 'sandbox'});
  }
  const {env, db, calls} = setup({}, {claim: 'invalid'});
  await assert.rejects(captureManagedReceipt(env, db));
  assert.equal(calls.length, 1);
});

test('trigger only after successful billing outcomes and preserve the response body', async t => {
  noNetwork(t);
  for (const [action, data, ok] of [
    ['complete', {payment_outcome: 'succeeded'}, true], ['run-due', {status: 'succeeded'}, true],
    ['staff-charge-due', {status: 'succeeded'}, true], ['staff-retry', {status: 'succeeded'}, true],
    ['staff_retry', {status: 'succeeded'}, true], ['staff-refund', {status: 'succeeded'}, false],
    ['staff-external', {status: 'succeeded'}, false], ['run-due', {processed: 0}, false],
    ['complete', {payment_outcome: 'review'}, false], ['staff-charge-due', {status: 'failed'}, false],
    ['summary', {status: 'active'}, false],
  ]) {
    const {env, db, calls} = setup();
    const response = Response.json(data);
    await captureAfterPayment(action, response, env, db);
    assert.deepEqual(await response.json(), data);
    assert.equal(calls.length, ok ? 2 : 0);
  }
});

test('the isolated receipt worker checks authorization, ignores supplied identities and never runs due', async t => {
  noNetwork(t);
  const {env, db, calls} = setup();
  const endpoint = alias + '/api/billing-subscriptions/capture-receipt';
  for (const req of [new Request(endpoint),
    new Request(endpoint, {method: 'POST', headers: {authorization: 'Bearer wrong'}}),
    new Request(endpoint + '?payer=bad', {method: 'POST', headers: {authorization: 'Bearer ' + worker}})]) {
    assert.equal((await receiptWorker(req, env, db)).status, 403);
  }
  assert.equal(calls.length, 0);
  const req = new Request(endpoint, {method: 'POST', headers: {authorization: 'Bearer ' + worker},
    body: '{"recipients":["other@example.invalid"]}'});
  const result = await receiptWorker(req, env, db);
  assert.deepEqual(await result.json(), {captured: 1});
  assert.deepEqual(calls.map(c => c.p_action), ['claim', 'done']);
});

test('a stale or uncertain acknowledgement cannot report success, repeat the claim or trigger a payment', async t => {
  noNetwork(t);
  for (const status of [200, 503]) {
    const {env, db, calls} = setup();
    const dropped = async (...args) => {
      const reply = await db(...args);
      return calls.length === 1 ? reply : Response.json({accepted: false}, {status});
    };
    await assert.rejects(captureManagedReceipt(env, dropped));
    assert.deepEqual(calls.map(x => x.p_action), ['claim', 'done']);
  }
});
