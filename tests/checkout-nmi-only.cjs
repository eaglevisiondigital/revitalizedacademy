'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const root = path.resolve(process.env.RVA_PAYMENT_BROWSER_ROOT || path.join(__dirname, '..'));
const read = name => fs.readFileSync(path.join(root, 'pay', name), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const token = 'x'.repeat(43);
const summary = {
  product: 'custom', plan: 'one_time', currency: 'CAD', merchant_route: 'CA_NMI',
  status: 'pending', paid_cents: 0, scheduled_cents: 8900, contract_total_cents: 8900,
  schedule: [{ number: 1, due_at: '2025-01-01T00:00:00Z', amount_cents: 8900, status: 'pending' }],
};

async function checkout(t, responses, route = token, sandbox = false) {
  const { window } = new JSDOM(read('index.html'), {
    url: 'https://fixture.invalid/pay/' + route, runScripts: 'outside-only',
  });
  t.after(() => window.close());
  const calls = [];
  const element = id => window.document.getElementById(id);
  window.fetch = async url => {
    calls.push(url);
    const reply = responses[url.split('/').at(-1)];
    return { ok: !reply.error, json: async () => reply };
  };
  window.HTMLFormElement.prototype.submit = () => calls.push('posted form');
  window.RVANmiCard = { mount: async () => {
    calls.push('mounted card');
    return () => calls.push('closed card');
  } };
  if (sandbox) window.RVA_PUBLIC_CONFIG = {paymentMode:'synthetic'};
  window.eval(read('payment.js'));
  await tick();
  return { window, calls, element };
}

test('checkout refuses missing, unknown, and cross-currency routes before showing payment details', async t => {
  for (const merchant_route of [undefined, 'other', 'US_NMI']) {
    const { calls, element } = await checkout(t, { summary: { ...summary, merchant_route } });
    assert.deepEqual(calls, ['/api/payments/summary']);
    assert.match(element('payment-status').textContent, /unavailable/);
    assert.equal(element('payment-details').hidden, true);
  }
});

test('checkout never posts a hosted form or mounts a card without an NMI response', async t => {
  for (const gateway of [undefined, 'other']) {
    const begin = { gateway, url: 'https://external.invalid/pay', token: 'untrusted' };
    const { calls, element, window } = await checkout(t, { summary, begin });
    element('consent').click();
    element('payment-begin').click();
    await tick();
    assert.deepEqual(calls, ['/api/payments/summary', '/api/payments/begin']);
    assert.equal(element('payment-card-entry').hidden, true);
    assert.match(element('payment-status').textContent, /not available/);
    assert.equal(window.document.querySelector('form'), null);
    assert.equal(element('payment-update-card'), null);
  }
});

for (const [label, reply] of [
  ['a route change', { ...summary, merchant_route: 'other' }],
  ['an unavailable route', { error: 'payments_unavailable' }],
]) test(label + ' on refresh closes the NMI card and invalidates checkout', async t => {
  const responses = { summary, begin: { gateway: 'nmi' } };
  const { calls, element } = await checkout(t, responses);
  element('consent').click();
  element('payment-begin').click();
  await tick();
  assert.equal(element('payment-card-entry').hidden, false);
  responses.summary = reply;
  element('payment-refresh').click();
  await tick();
  assert.equal(element('payment-details').hidden, true);
  assert.equal(element('payment-card-entry').hidden, true);
  assert.deepEqual(calls, [
    '/api/payments/summary', '/api/payments/begin', 'mounted card', 'closed card', '/api/payments/summary',
  ]);
});

test('the discontinued webinar checkout collects no information and makes no requests', async t => {
  const { calls, element } = await checkout(t, {}, 'webinar');
  assert.deepEqual(calls, []);
  assert.match(element('payment-status').textContent, /unavailable/);
  assert.equal(element('webinar-form'), null);
});

test('NMI enrollment preserves the deployed billing period labels, consent, and agreement link', async t => {
  for (const [amount, months] of [[8900, 1], [26700, 3], [47400, 6], [82800, 12]]) {
    const { element } = await checkout(t, { summary: {
      ...summary, product: 'program_plan', plan: 'monthly', monthly_amount_cents: amount,
      scheduled_cents: amount, contract_total_cents: null, recurring_state: 'not_started',
      schedule: [{ ...summary.schedule[0], amount_cents: amount }],
    } });
    const period = months === 1 ? '/month' : ' per ' + months + ' months';
    const frequency = months === 1 ? 'each month' : 'every ' + months + ' months';
    assert.ok(element('payment-totals').textContent.includes('CAD ' + (amount / 100).toFixed(2) + period));
    assert.ok(element('payment-recurring-consent-text').textContent.includes(frequency));
    assert.equal(element('payment-enrollment-terms').querySelector('a').getAttribute('href'), '/member/#agreements');
  }
});

test('preview requires a verified TEST summary and matching card mode before entry', async t => {
  for (const provider_mode of ['live', undefined]) {
    const { calls, element } = await checkout(t, {summary:{...summary,provider_mode}}, token, true);
    assert.equal(element('payment-details').hidden, true);
    assert.deepEqual(calls, ['/api/payments/summary']);
  }
  for (const mode of ['live', undefined, 'sandbox']) {
    const { calls, element } = await checkout(t, {
      summary:{...summary,description:'Membership payment',provider_mode:'sandbox'}, begin:{gateway:'nmi',mode},
    }, token, true);
    assert.equal(element('payment-details').hidden, false);
    assert.match(element('payment-description').textContent, /TEST checkout.*test card only.*Membership payment/);
    element('consent').click();
    element('payment-begin').click();
    await tick();
    assert.equal(calls.includes('mounted card'), mode === 'sandbox');
    assert.equal(element('payment-card-entry').hidden, mode !== 'sandbox');
  }
});
