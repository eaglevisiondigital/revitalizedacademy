'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {billingMail, isTestBillingMail, sendTestReversalEmail} = require('../netlify/functions/_shared/billing-mail.mjs');
const {billingDelivery} = require('../netlify/nmi-billing-preview-functions/_shared/delivery.mts');
const {deliverReversalReceipt, sendMatchedReversalReceipt} =
  require('../netlify/nmi-billing-preview-functions/_shared/reversal-receipt.mts');

const payer = 'payer@example.invalid', inbox = 'proof@example.invalid', other = 'other@example.invalid';
const bindings = {key: 'fixture', from: 'academy@example.invalid'};
const row = {job: randomUUID(), operation: 'refund', cents: 1, original_cents: 300, currency: 'CAD'};
test.beforeEach(t => t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected network call')));

for (const operation of ['refund', 'void']) {
  test('TEST ' + operation + ' receipt uses the authorized amount, a single mailbox and a stable key', async () => {
    const ids = new Map();
    const transport = billingDelivery(payer, inbox, [inbox, other], async (url, init) => {
      assert.equal(url, 'https://api.resend.com/emails');
      assert.equal(init.redirect, 'error');
      const id = new Headers(init.headers).get('idempotency-key');
      assert.equal(id, 'rva-test-reversal-' + operation + '-' + row.job);
      const mail = JSON.parse(init.body);
      assert.equal(isTestBillingMail(mail), true);
      assert.deepEqual(mail.to, [inbox]);
      assert.equal(mail.subject, operation === 'refund' ? 'TEST · Refund receipt' : 'TEST · Void confirmation');
      assert.match(mail.html, operation === 'refund' ? /Amount refunded/ : /Amount voided/);
      assert.match(mail.html, /CA\$3\.00/);
      assert.match(mail.html, /revitalized-logo-dark-approved-v69\.png/);
      assert.match(mail.html, /No live funds moved/);
      assert.doesNotMatch(mail.html, /<a |Payment received|payment receipt|vault|gateway|nmi|processor|transaction/i);
      for (const color of ['#154734', '#B18845', '#FCF5EE']) assert.ok(mail.html.includes(color));
      for (const value of [row.job, payer, other, 'PRIVATE']) assert.ok(!init.body.includes(value));
      if (ids.has(id)) assert.equal(ids.get(id), init.body);
      ids.set(id, init.body);
      return Response.json({id: 'accepted'});
    });
    for (const job of [row.job, row.job.toUpperCase()]) {
      const receipt = {...row, operation, cents:operation==='refund'?1:300, job, transaction_id: 'PRIVATE', event_id: randomUUID(), to: other};
      assert.equal(await sendMatchedReversalReceipt(receipt, transport, bindings, payer), true);
    }
    assert.equal(ids.size, 1);
  });
}

test('holds, failed events, full refunds or mismatched amounts and invalid jobs cannot dispatch', async () => {
  const never = () => assert.fail('Unexpected send');
  for (const change of [{operation: 'auth'}, {operation: 'release'}, {operation: 'sale'}, {operation: 'failed'},
    {job: null}, {job: 'attempt'}, {currency: 'USD'}, {cents: '300'}, {cents: 299}, {cents: 300}, {cents:1,original_cents:1}, {original_cents: undefined},
    ...[0, -300, 1.25, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1].map(cents => ({cents, original_cents: cents}))]) {
    assert.equal(await sendMatchedReversalReceipt({...row, ...change}, never, bindings, payer), false);
  }
  assert.equal(await deliverReversalReceipt(row, {transport: never, get: () => ''}, {get: () => other}), false);
  assert.throws(() => billingMail({...row, mode: 'sandbox', kind: 'refund'}));
  await assert.rejects(sendTestReversalEmail(never, bindings, 'id', payer, {...row, mode: 'live'}));
});

test('unconfirmed email transport never retries the reversal or sends a second message', async () => {
  for (const reply of [() => Response.json({}, {status: 429}), () => Response.json({}), () => {throw Error('timeout');}]) {
    let count = 0;
    const transport = billingDelivery(payer, inbox, [inbox], async () => { count++; return reply(); });
    await assert.rejects(sendMatchedReversalReceipt(row, transport, bindings, payer));
    assert.equal(count, 1);
  }
});
