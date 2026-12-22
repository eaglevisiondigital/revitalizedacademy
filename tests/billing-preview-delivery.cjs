'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');

const {billingMail} = require('../netlify/functions/_shared/billing-mail.mjs');
const payer = 'payer@example.invalid';
const destination = 'proof+inbox@example.invalid';
const other = 'other@example.invalid';
const unknown = 'unapproved@example.invalid';
const resend = 'https://api.resend.com/emails';
const transact = 'https://sandbox.nmi.com/api/transact.php';

async function fixture(t) {
  const {billingDelivery} = await import('../netlify/nmi-billing-preview-functions/_shared/delivery.mts');
  const calls = [];
  const transport = t.mock.fn(async (input, options) => {
    const request = new Request(input, options);
    calls.push({url: request.url, method: request.method, headers: request.headers, body: await request.text()});
    return new Response('fixture result', {status: 202});
  });
  return {calls, deliver: billingDelivery(payer, destination, [destination, other], transport)};
}

test.beforeEach(t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected network call'));
});

function message(to, extra = {}) {
  return {from: 'billing@example.invalid', to, text: '',
    ...billingMail({mode: 'sandbox', kind: 'check', reference: 'test1234'}), ...extra};
}

function postJson(payload) {
  return {method: 'POST', headers: {'Content-Type': 'application/json', 'Idempotency-Key': 'fixture-id'},
    body: JSON.stringify(payload)};
}

function postForm(params) {
  return {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams(params)};
}

test('Resend changes only the original payer destination and preserves the invoice and delivery key', async t => {
  const {deliver, calls} = await fixture(t);
  for (const [recipient, expected] of [[payer, destination], [other, other], [destination, destination]]) {
    const request = postJson(message([recipient]));
    const response = await deliver(resend, request);
    assert.equal(response.status, 202);
    assert.equal(await response.text(), 'fixture result');
    const sent = calls.at(-1);
    assert.equal(sent.url, resend);
    assert.equal(sent.method, 'POST');
    assert.equal(sent.headers.get('Idempotency-Key'), 'fixture-id');
    assert.deepEqual(JSON.parse(sent.body), message([expected]));
    assert.deepEqual(JSON.parse(request.body), message([recipient]));
  }
  assert.equal(calls.length, 3);
});

test('Resend rejects unknown, empty, multiple or copied recipients before delivery', async t => {
  const {deliver, calls} = await fixture(t);
  for (const body of [
    message([payer], {html: undefined}), message([payer], {html: '<p>TEST</p>'}),
    message([payer], {subject: 'Invoice'}), message([payer], {text: 'plain fallback'}),
    message([unknown]), message([]), message(undefined), message(payer), message([payer, other]), message([payer, payer]),
    message([payer], {cc: [other]}), message([payer], {bcc: [unknown]}),
  ]) {
    await assert.rejects(() => deliver(resend, postJson(body)));
  }
  assert.equal(calls.length, 0);
});

test('NMI changes only the payer email and leaves email-free authorizations intact', async t => {
  const {deliver, calls} = await fixture(t);
  for (const [recipient, expected] of [[payer, destination], [other, other], [undefined, undefined]]) {
    const fields = {type: recipient ? 'sale' : 'auth', currency: 'CAD', amount: recipient ? '89.00' : '1.00',
      orderid: 'fixture-order', processor_id: 'ccprocessora'};
    const params = recipient ? {...fields, email: recipient} : fields;
    const response = await deliver(transact, postForm(params));
    assert.equal(response.status, 202);
    const sent = calls.at(-1);
    assert.equal(sent.url, transact);
    assert.equal(sent.method, 'POST');
    const actual = new URLSearchParams(sent.body);
    assert.deepEqual(actual.getAll('email'), expected ? [expected] : []);
    actual.delete('email');
    assert.deepEqual(Object.fromEntries(actual), fields);
  }
  assert.equal(calls.length, 3);
});

test('NMI rejects unknown and duplicate email parameters before sending any transaction', async t => {
  const {deliver, calls} = await fixture(t);
  for (const emails of [[unknown], [payer, other], [payer, payer], [other, unknown]]) {
    const request = postForm({type: 'sale', currency: 'CAD', amount: '1.00'});
    for (const email of emails) request.body.append('email', email);
    await assert.rejects(() => deliver(transact, request));
  }
  assert.equal(calls.length, 0);
});

test('delivery requires the approved destination and excludes the original payer from the outbound list', async t => {
  const {billingDelivery} = await import('../netlify/nmi-billing-preview-functions/_shared/delivery.mts');
  const transport = t.mock.fn(async () => new Response('unexpected delivery'));
  for (const recipients of [[other], [payer, destination], [destination, '*@example.invalid']]) {
    assert.throws(() => billingDelivery(payer, destination, recipients, transport));
  }
  assert.equal(transport.mock.callCount(), 0);
});

test('nonstandard encodings and alternate delivery fields cannot bypass the recipient checks', async t => {
  const {deliver, calls} = await fixture(t);
  for (const [url, options] of [
    [resend, postJson(message([payer], {reply_to: unknown}))],
    [resend, {...postJson(message([payer])), method: 'PUT'}],
    [transact, postForm({email: payer, Email: unknown})],
    [transact, postJson({type: 'sale', email: unknown})],
    [transact + '?email=unapproved', postForm({type: 'sale', email: payer})],
  ]) await assert.rejects(() => deliver(url, options));
  assert.equal(calls.length, 0);
});

test('protected Supabase RPC data and other routes pass unchanged to the existing transport guards', async t => {
  const {deliver, calls} = await fixture(t);
  const rpc = postJson({p_action: 'claim_send', p_data: {payer_email: payer, email: payer, actor_email: other}});
  const requests = [
    ['https://fixture.supabase.invalid/rest/v1/rpc/payment_invoice_command', rpc],
    ['https://sandbox.nmi.com/api/query.php', postForm({transaction_id: '111', email: payer})],
    ['https://other.example.invalid/emails', postJson(message([payer]))],
  ];
  for (const [url, request] of requests) {
    const original = String(request.body);
    await deliver(url, request);
    assert.equal(calls.at(-1).url, url);
    assert.equal(calls.at(-1).body, original);
  }
  assert.equal(calls.length, requests.length);
});

async function receiptWebhook(t) {
  const {createHmac} = require('node:crypto');
  const scope = require('../config/nmi-billing-preview.json');
  const {default: webhook, config} = await import('../netlify/nmi-billing-preview-functions/nmi-payment-webhook.mts');
  const origin = `https://deploy-preview-${scope.acceptance.review}--${scope.host}`;
  const database = `https://${scope.projectRef}.supabase.co`;
  const context = {site: {id: scope.siteId}, deploy: {context: 'deploy-preview', id: 'f'.repeat(24), published: false}};
  const runtime = {
    RVA_BILLING_PREVIEW_REVIEW_ID: scope.review,
    RVA_BILLING_PREVIEW_RECIPIENTS: payer,
    RVA_PAYMENTS_PREVIEW_ORIGINS: origin,
    RVA_BILLING_PREVIEW_SUPABASE_URL: database,
    RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY: 'sb_publishable_fixture',
    RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture',
    RVA_PAYMENTS_MODE: 'sandbox', RVA_PAYMENTS_ENABLED: 'true', RVA_PAYMENT_GATEWAY: 'nmi',
    RVA_BILLING_NMI_SANDBOX_APPROVED: 'true', RVA_NMI_SANDBOX_MERCHANT_ID: '1376550',
    RVA_NMI_SANDBOX_API_KEY: 'fixture-api', RVA_NMI_SANDBOX_TOKENIZATION_KEY: 'fixture-public',
    RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: 'fixture-signature', RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: 'fixture-cad',
    // Keep an ordinary invoice ready to send so any unintended fallback is visible.
    RVA_BILLING_PREVIEW_RESEND_API_KEY: 'fixture-email', RVA_BILLING_PREVIEW_RESEND_FROM: 'billing@example.invalid',
  };
  const previous = globalThis.Netlify;
  globalThis.Netlify = {env: {get: key => runtime[key]}};
  t.after(() => { globalThis.Netlify = previous; });
  const managed = {id: '11111111-1111-4111-8111-111111111111', claim: '22222222-2222-4222-8222-222222222222',
    amount_cents: 9900, currency: 'CAD', cycle: 2, payer_email: payer, description: 'Monthly'};
  const invoice = {id: '33333333-3333-4333-8333-333333333333', claim: '2026-12-20T00:00:00Z',
    amount_cents: 9900, payer_email: payer, description: 'Ordinary invoice'};
  const calls = [];
  let captured = false;
  // The handler catches delivery errors, so assert every attempted request outside the mock.
  const transport = globalThis.fetch.mock;
  t.after(() => assert.equal(transport.callCount(), calls.length));
  transport.mockImplementation(async (url, init) => {
    const {p_action, p_data} = JSON.parse(init.body);
    const rpc = String(url).replace(database + '/rest/v1/rpc/', '');
    calls.push({rpc, action: p_action, data: p_data});
    if (url === resend) {
      calls.at(-1).data = JSON.parse(init.body);
      calls.at(-1).key = new Headers(init.headers).get('idempotency-key');
      return new Response(null, {status: 202});
    }
    if (rpc === 'nmi_payment_command' && p_action === 'webhook') {
      return Response.json({matched: p_data.event_id !== 'unmatched'});
    }
    if (rpc === 'billing_test_subscription_receipt') {
      if (p_action === 'webhook_kind') {
        if (p_data.event_id === 'unavailable') return Response.json({}, {status: 503});
        return Response.json({kind: p_data.event_id});
      }
      if (p_action === 'claim') return Response.json(captured ? null : managed);
      if (p_action === 'done') {
        captured = p_data.captured;
        return Response.json({accepted: true});
      }
    }
    if (rpc === 'payment_invoice_command' && p_action === 'receipt_claim') return Response.json(invoice);
    if (rpc === 'payment_invoice_command' && p_action === 'receipt_done') return Response.json({});
    return Response.json({}, {status: 403});
  });
  async function notify(eventId, key = runtime.RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY) {
    const body = JSON.stringify({event_id: eventId, event_type: 'transaction.sale.success', event_body: {
      transaction_id: '1234', transaction_type: 'cc', order_id: 'synthetic-order', currency: 'CAD',
      features: {is_test_mode: true}, action: {action_type: 'sale', amount: '99.00', response_code: '100'},
    }});
    const signature = createHmac('sha256', key).update('fixture.' + body).digest('hex');
    return webhook(new Request(origin + config.path, {
      method: 'POST', body, headers: {'webhook-signature': 't=fixture,s=' + signature},
    }), context);
  }
  return {calls, notify, managed, invoice};
}

test('#350 signed managed webhook captures a renewal once without draining ordinary mail', async t => {
  const {notify, calls, managed} = await receiptWebhook(t);
  assert.equal((await notify('managed', 'wrong-key')).status, 401);
  assert.equal(calls.length, 0);
  for (let i = 0; i < 2; i++) {
    const response = await notify('managed');
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {received: true});
  }
  const expected = [['nmi_payment_command', 'webhook'], ['billing_test_subscription_receipt', 'webhook_kind'],
    ['billing_test_subscription_receipt', 'claim']];
  assert.deepEqual(calls.map(c => [c.rpc, c.action]), [...expected, ['billing_test_subscription_receipt', 'done'], ...expected]);
  assert.deepEqual(calls[1].data, {event_id: 'managed', provider_mode: 'sandbox'});
  assert.deepEqual(calls[2].data, {recipients: [payer], provider_mode: 'sandbox'});
  assert.deepEqual(calls[3].data, {id: managed.id, claim: managed.claim, captured: true, provider_mode: 'sandbox',
    subject: 'TEST · Membership renewal receipt',
    text: 'ReVitalized Academy\nTEST receipt · No live funds were collected.\n\nMembership payment · Cycle 2\nPayment received: 99.00 CAD'});
});

test('#350 unmatched or unclassified sales cannot drain either receipt queue', async t => {
  const {notify, calls} = await receiptWebhook(t);
  for (const id of ['unmatched', 'none', 'unavailable']) assert.equal((await notify(id)).status, 200);
  assert.deepEqual(calls.map(c => [c.action, c.data.event_id]), [
    ['webhook', 'unmatched'], ['webhook', 'none'], ['webhook_kind', 'none'],
    ['webhook', 'unavailable'], ['webhook_kind', 'unavailable'],
  ]);
});

test('#350 signed ordinary invoice webhook retains its isolated sender and acknowledgement', async t => {
  const {notify, calls, invoice} = await receiptWebhook(t);
  assert.equal((await notify('invoice')).status, 200);
  assert.deepEqual(calls.map(c => [c.rpc, c.action]), [
    ['nmi_payment_command', 'webhook'], ['billing_test_subscription_receipt', 'webhook_kind'],
    ['payment_invoice_command', 'receipt_claim'], [resend, undefined], ['payment_invoice_command', 'receipt_done'],
  ]);
  assert.deepEqual(calls[3].data.to, [payer]);
  assert.equal(calls[3].key, 'rva-billing-receipt-' + invoice.id);
  assert.equal(calls[3].data.subject, 'TEST · Your ReVitalized Academy payment receipt');
  assert.equal(calls[3].data.text, '');
  assert.match(calls[3].data.html, /Payment received.*CA\$99\.00.*Ordinary invoice/s);
  assert.deepEqual(calls[4].data, {id: invoice.id, claim: invoice.claim, delivered: true});
});
