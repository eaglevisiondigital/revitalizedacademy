'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');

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
  return {from: 'billing@example.invalid', to, subject: 'TEST invoice', text: 'Fixture receipt', ...extra};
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
