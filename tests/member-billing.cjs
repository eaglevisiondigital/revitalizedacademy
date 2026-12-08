const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const source = readFileSync(resolve(__dirname, '../member/billing.js'), 'utf8');
const empty = { plan: null, payment_method_present: false, invoices: [], payments: [] };

function mount(t, rpc) {
  const dom = new JSDOM('<main id="member-billing"></main>', { runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  dom.window.eval(source);
  const container = dom.window.document.querySelector('main');
  return { container, billing: dom.window.RvaMemberBilling.mount(container, { rpc }) };
}

test('Billing shows the assigned subscription, invoice and recorded payment currencies', async t => {
  const data = {
    plan: { name: 'Monthly Coaching Membership', amount_cents: 8900, currency: 'CAD', billing_interval: 'monthly', interval_count: 1, subscription_status: 'active' },
    payment_method_present: true,
    invoices: [{
      invoice_number: 'RVA-QA-121', status: 'paid', currency: 'CAD', amount_due_cents: 0, amount_paid_cents: 8900,
      paid_at: '2026-12-04T12:00:00Z', hosted_invoice_url: 'https://example.invalid/qa-invoice',
    }],
    payments: [
      { occurred_at: '2026-12-04T12:00:00Z', amount_cents: 8900, currency: 'CAD', status: 'Paid' },
      { occurred_at: '2026-11-04T12:00:00Z', amount_cents: 2300, currency: 'USD', status: 'Recorded' },
    ],
  };
  const { container, billing } = mount(t, async (...args) => {
    assert.deepEqual(args, ['get_my_member_billing']);
    return { data };
  });
  await billing.load();

  assert.match(container.textContent, /Monthly Coaching Membership/);
  assert.match(container.querySelector('.member-billing-plan-price').textContent, /CAD\s+89\.00 per month/);
  assert.equal(container.querySelector('.member-billing-subscription').textContent, 'Active');
  assert.match(container.textContent, /Payment method saved/);
  const invoice = container.querySelector('.member-billing-invoice');
  assert.match(invoice.textContent, /Invoice RVA-QA-121CAD\s+89\.00.*Paid/);
  assert.equal(invoice.querySelector('a').href, 'https://example.invalid/qa-invoice');
  assert.equal(container.querySelector('button, input'), null);
  const payments = [...container.querySelectorAll('.member-billing-payment')];
  assert.deepEqual(payments.map(row => row.querySelector('time').dateTime), data.payments.map(row => row.occurred_at));
  assert.match(payments[0].textContent, /CAD\s+89\.00Paid/);
  assert.match(payments[1].textContent, /USD\s+23\.00Recorded/);
});

test('Billing distinguishes empty records from an account without billing access', async t => {
  let data = empty;
  const { container, billing } = mount(t, async () => ({ data }));
  await billing.load();
  assert.match(container.textContent, /No current plan on file/);
  assert.match(container.textContent, /No payment method on file/);
  assert.match(container.textContent, /No invoices have been recorded/);
  assert.match(container.textContent, /No payments have been recorded/);

  data = null;
  await billing.load();
  assert.equal(container.textContent, 'Billing details are unavailable for this account.');
});

test('Billing displays recorded one-time terms and leaves unsafe invoice links inactive', async t => {
  const data = {
    ...empty,
    plan: { name: 'Pay in Full', amount_cents: 96000, currency: 'CAD', billing_interval: 'one_time' },
    invoices: [{ invoice_number: 'RVA-QA-122', status: 'open', currency: 'CAD', amount_due_cents: 96000, hosted_invoice_url: 'javascript:void(0)' }],
  };
  const { container, billing } = mount(t, async () => ({ data }));
  await billing.load();
  assert.match(container.querySelector('.member-billing-plan-price').textContent, /^CAD\s+960\.00$/);
  assert.equal(container.querySelector('.member-billing-invoice a'), null);
});

test('Billing preserves the date and status when a legacy event has no recorded amount or currency', async t => {
  const data = {
    ...empty,
    plan: { name: 'Existing plan', price_currency: null },
    payments: [{ occurred_at: '2026-12-04T12:00:00Z', amount_cents: null, currency: null, status: 'Adjustment' }],
  };
  const { container, billing } = mount(t, async () => ({ data }));
  await billing.load();
  assert.match(container.textContent, /Existing plan/);
  assert.match(container.textContent, /Your plan price is unavailable here/);
  assert.match(container.textContent, /Amount unavailableAdjustment/);
  assert.equal(container.querySelector('time').dateTime, data.payments[0].occurred_at);
});

test('Billing retries an unavailable request without displaying the raw backend error', async t => {
  let attempts = 0;
  const { container, billing } = mount(t, async () => {
    attempts += 1;
    return attempts === 1 ? { error: new Error('private query details') } : { data: empty };
  });
  await billing.load();
  assert.match(container.textContent, /Billing could not be loaded/);
  assert.doesNotMatch(container.textContent, /private query details/);
  container.querySelector('button').click();
  await new Promise(setImmediate);
  assert.match(container.textContent, /No payments have been recorded/);
  assert.equal(attempts, 2);
});

test('Billing reset discards an in-flight response from a previous session', async t => {
  let resolveResponse;
  const { container, billing } = mount(t, () => new Promise(resolve => { resolveResponse = resolve; }));
  const loading = billing.load();
  billing.reset();
  resolveResponse({ data: { ...empty, plan: { name: 'Prior client plan' } } });
  await loading;
  assert.equal(container.childElementCount, 0);
});
