'use strict';

// Exercises the shipped invoice and enrollment checkout with isolated, in-memory transport.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');
const { resolve, paymentUrl } = require('../js/environment.js');

const root = path.resolve(process.env.RVA_PAYMENT_BROWSER_ROOT || path.join(__dirname, '..'));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const token = 'q'.repeat(43);
const code = 'RVA-ABCD-EFGH-JKLM-NPQR';
const preview = {
  environment: 'staging', supabaseUrl: 'https://ferlxtisjxdvkjkgkqiy.supabase.co',
  supabaseKey: 'sb_publishable_local_fixture', paymentMode: 'synthetic', giftCheckoutPreview: true,
  appOrigin: 'https://deploy-preview-123--revitalizedacademy.netlify.app',
};
const invoice = {
  product: 'custom', plan: 'one_time', currency: 'USD', merchant_route: 'US_NMI',
  provider_mode: 'sandbox', gift_card_eligible: true, status: 'pending',
  paid_cents: 0, scheduled_cents: 8900, contract_total_cents: 8900,
  schedule: [{ number: 1, due_at: '2025-01-01T00:00:00Z', amount_cents: 8900, status: 'pending' }],
};
const enrollment = {
  ...invoice, product: 'program_plan', plan: 'monthly', currency: 'CAD', merchant_route: 'CA_NMI',
  monthly_amount_cents: 8900, minimum_commitment_months: 3, minimum_contract_amount_cents: 26700,
  contract_total_cents: null, recurring_state: 'not_started',
  enrollment_payment_options: {
    monthly: { initial_amount_cents: 8900, prepaid_months: 1 },
    prepaid: { initial_amount_cents: 26700, prepaid_months: 3 },
  },
};
const full = { applied_cents: 8900, balance_after_cents: 1100, due_cents: 0 };
const split = { applied_cents: 2500, balance_after_cents: 0, due_cents: 6400 };

async function checkout(t, summary, gift, settings = preview, verifiedPayer = false) {
  const { window } = new JSDOM(read('pay/index.html'), {
    url: preview.appOrigin + '/pay/' + token, runScripts: 'outside-only',
  });
  t.after(() => window.close());
  window.RVA_ENV = resolve(settings);
  if (verifiedPayer) {
    window.RVA_PUBLIC_CONFIG = settings;
    window.supabase = { createClient: () => ({
      auth: { getSession: async () => ({ data: { session: { access_token: 'fixture-payer' } } }) },
    }) };
  }
  const calls = [], mounts = [];
  const element = id => window.document.getElementById(id);
  const total = gift.applied_cents + gift.due_cents;
  const replies = {
    summary,
    'gift-quote': { gift_card: gift },
    begin: {
      gift_card: gift,
      ...(gift.due_cents ? { gateway: 'nmi', mode: 'sandbox' } : {}),
      ...(summary.enrollment_payment_options ? {
        enrollment_payment_option: total === 26700 ? 'prepaid' : 'monthly', initial_amount_cents: total,
      } : {}),
    },
    complete: {
      ...summary, status: 'paid', paid_cents: total, scheduled_cents: 0,
      schedule: [{ ...summary.schedule[0], amount_cents: total, status: 'paid' }],
      payment_outcome: 'succeeded', gift_card: gift,
      recurring_state: gift.due_cents ? 'active' : 'payment_method_required',
    },
  };
  window.fetch = async (url, init) => {
    assert.equal(init.method, 'POST');
    assert.equal(init.cache, 'no-store');
    assert.match(url, /^\/api\/payments\/[a-z-]+$/);
    const action = url.split('/').at(-1);
    calls.push({ action, body: JSON.parse(init.body), authorization: init.headers.Authorization });
    if (verifiedPayer && !init.headers.Authorization) return { ok: false, json: async () => ({ error: 'link_unavailable' }) };
    const reply = replies[action];
    return { ok: !reply.error, json: async () => reply };
  };
  window.RVANmiCard = { mount: async (target, form, options) => {
    const mount = { form, options, closed: false };
    mounts.push(mount);
    return () => { mount.closed = true; };
  } };
  window.eval(read('pay/payment.js'));
  await tick();
  async function apply() {
    element('payment-gift-code').value = code;
    element('payment-gift-code').dispatchEvent(new window.Event('input'));
    element('payment-gift-apply').click();
    await tick();
  }
  async function pay() {
    element('consent').click();
    if (summary.plan === 'monthly') element('recurring-consent').click();
    element('payment-begin').click();
    await tick();
  }
  return { element, calls, mounts, replies, window, apply, pay };
}

test('only the opt-in TEST project allows private invoice links in a synthetic preview', async t => {
  const path = '/pay/' + token;
  const settings = resolve(preview);
  const url = preview.appOrigin + path;
  assert.equal(paymentUrl(path, settings), url);
  assert.equal(paymentUrl(url, settings), url);
  for (const value of ['https://revitalizedacademy.com' + path, path + '?next=bad', '/pay/coaching/index.html#' + token]) {
    assert.equal(paymentUrl(value, settings), null);
  }
  for (const patch of [{ giftCheckoutPreview: false }, { supabaseUrl: 'https://abcdefghijklmnopqrst.supabase.co' },
    { appOrigin: 'https://deploy-preview-123--revitalizedacademy.netlify.app.invalid' }]) {
    assert.equal(paymentUrl(path, resolve({ ...preview, ...patch })), null);
  }
  const { window } = await checkout(t, invoice, full);
  window.RVA_PAYMENT_URL = value => paymentUrl(value, settings);
  window.eval(read('member/billing.js'));
  const node = window.document.createElement('div');
  const invoices = [{ amount_due_cents: 8900, currency: 'USD', status: 'open', hosted_invoice_url: path }];
  await window.RvaMemberBilling.mount(node, { rpc: async () => ({ data: { invoices, payments: [] } }) }).load();
  assert.equal(node.querySelector('a').href, url);
  assert.match(node.querySelector('a').textContent, /gift card/);
});

test('redemption requires preview, sandbox, eligibility and a currently due installment', async t => {
  for (const [patch, settings] of [
    [{}, { ...preview, giftCheckoutPreview: false }], [{ provider_mode: 'live' }],
    [{ gift_card_eligible: false }], [{ schedule: [{ ...invoice.schedule[0], due_at: '2999-01-01' }] }],
  ]) {
    const { element, calls } = await checkout(t, { ...invoice, ...patch }, full, settings);
    assert.equal(element('payment-gift').hidden, true);
    element('payment-gift-apply').click();
    await tick();
    assert.deepEqual(calls.map(c => c.action), ['summary']);
  }
});

test('USD invoice covered in full sends no payment token, never opens card entry and displays the balance', async t => {
  const { element, calls, mounts, window, apply, pay } = await checkout(t, invoice, full);
  await apply();
  assert.equal(element('payment-gift-code').value, '');
  assert.equal(element('payment-begin').textContent, 'Pay with Gift Card');
  assert.deepEqual(calls.map(c => c.action), ['summary', 'gift-quote']);
  await pay();
  assert.deepEqual(calls.map(c => c.action), ['summary', 'gift-quote', 'begin', 'complete']);
  assert.ok(calls.slice(1).every(c => c.body.invoice_amount_cents === 8900));
  assert.deepEqual(calls.at(-1).body, {
    token, consent: true, invoice_amount_cents: 8900, gift_card_code: code, gift_card_applied_cents: 8900, gift_card_due_cents: 0,
  });
  assert.equal(mounts.length, 0);
  assert.equal(element('payment-gift').hidden, true);
  assert.match(element('payment-gift-receipt').textContent, /\$89\.00 USD.*\$11\.00 USD/);
  assert.ok(!window.document.documentElement.innerHTML.includes(code));
  assert.ok(!window.location.href.includes(code));
  assert.equal(window.localStorage.length + window.sessionStorage.length, 0);
});

test('CAD split enrollment confirms both amounts, forwards only the NMI token and prevents callback replay', async t => {
  const { element, calls, mounts, apply, pay } = await checkout(t, enrollment, split);
  await apply();
  assert.match(element('payment-consent-text').textContent, /\$25\.00 CAD.*\$64\.00 CAD/);
  assert.match(element('payment-recurring-consent-text').textContent, /\$89\.00 CAD each month/);
  await pay();
  assert.equal(mounts.length, 1);
  const { options, form } = mounts[0];
  assert.equal(form.gateway, 'nmi');
  assert.equal(form.mode, 'sandbox');
  assert.match(options.buttonLabel, /\$64\.00 CAD/);
  await options.onToken('fixture-token');
  await options.onToken('ignored-replay');
  assert.deepEqual(calls.map(c => c.action), ['summary', 'gift-quote', 'begin', 'complete']);
  assert.deepEqual(calls[1].body, { token, gift_card_code: code, enrollment_payment_option: 'monthly' });
  assert.deepEqual(calls.at(-1).body, {
    token, consent: true, recurring_consent: true, enrollment_payment_option: 'monthly',
    gift_card_code: code, gift_card_applied_cents: 2500, gift_card_due_cents: 6400, payment_token: 'fixture-token',
  });
  assert.match(element('payment-gift-receipt').textContent, /\$25\.00 CAD.*\$0\.00 CAD/);
  assert.equal(element('payment-enrollment-return').hidden, false);
});

test('full prepaid enrollment acknowledges future installments without claiming a stored payment method', async t => {
  const { element, calls, mounts, apply, pay } = await checkout(t, enrollment, { ...full, applied_cents: 26700 });
  element('payment-option-prepaid').click();
  await apply();
  assert.match(element('payment-recurring-consent-text').textContent, /after the prepaid term/);
  assert.match(element('payment-recurring').textContent, /No payment card/);
  await pay();
  assert.equal(mounts.length, 0);
  assert.equal(calls.at(-1).body.enrollment_payment_option, 'prepaid');
  assert.equal(calls.at(-1).body.gift_card_applied_cents, 26700);
  assert.ok(!('payment_token' in calls.at(-1).body));
  assert.match(element('payment-recurring').textContent, /next installment/);
  assert.doesNotMatch(element('payment-recurring').textContent, /declined/);
});

test('protected TEST enrollment retries a private link with the verified payer session and retains it through checkout', async t => {
  const { calls, apply, pay } = await checkout(t, enrollment, full, preview, true);
  await apply();
  await pay();
  assert.deepEqual(calls.map(c => c.action), ['summary', 'summary', 'gift-quote', 'begin', 'complete']);
  assert.equal(calls[0].authorization, undefined);
  assert.ok(calls.slice(1).every(c => c.authorization === 'Bearer fixture-payer'));
});

test('TEST invoices preserve the displayed amount even without a gift card', async t => {
  const { calls, mounts, replies, pay } = await checkout(t, invoice, split);
  replies.begin = { gateway: 'nmi', mode: 'sandbox' };
  delete replies.complete.gift_card;
  await pay();
  await mounts[0].options.onToken('fixture-token');
  assert.deepEqual(calls.map(c => c.action), ['summary', 'begin', 'complete']);
  assert.ok(calls.slice(1).every(c => c.body.invoice_amount_cents === 8900 && !('gift_card_code' in c.body)));
});

test('wrong currency and invalid codes cannot fall through to a full charge', async t => {
  for (const [error, pattern] of [['gift_card_currency', /currency/], ['gift_card_invalid', /already used/], ['gift_card_in_use', /in use/]]) {
    const { element, calls, replies, apply, pay } = await checkout(t, invoice, split);
    replies['gift-quote'] = { error };
    await apply();
    assert.match(element('payment-gift-feedback').textContent, pattern);
    await pay();
    assert.deepEqual(calls.map(c => c.action), ['summary', 'gift-quote']);
  }
});

test('removing a gift card or switching the payment option invalidates pending NMI callbacks and consent', async t => {
  for (const id of ['payment-gift-remove', 'payment-option-prepaid']) {
    const { element, calls, mounts, apply, pay } = await checkout(t, enrollment, split);
    await apply();
    await pay();
    element(id).click();
    assert.equal(mounts[0].closed, true);
    assert.equal(element('consent').checked, false);
    assert.equal(element('recurring-consent').checked, false);
    assert.equal(element('payment-gift-entry').hidden, false);
    await mounts[0].options.onToken('stale-token');
    assert.ok(calls.every(c => c.action !== 'complete'));
  }
});

test('missing or changed quotes and live card forms stop before mounting or completing', async t => {
  for (const patch of [{ gift_card: null }, { gift_card: full }, { mode: 'live' }]) {
    const { element, calls, mounts, replies, apply, pay } = await checkout(t, invoice, split);
    Object.assign(replies.begin, patch);
    await apply();
    await pay();
    assert.equal(mounts.length, 0);
    assert.equal(calls.at(-1).action, 'begin');
    assert.match(element('payment-status').textContent, /changed|not available/);
  }
});

test('Member Home opens the invoice dialog only in the gift preview, rejects external links and clears on logout', async t => {
  for (const [enabled, dock] of [[false, true], [true, true], [true, false]]) {
    const { window } = new JSDOM(read('member/app/index.html'), {
      url: preview.appOrigin + '/member/app/', runScripts: 'outside-only',
    });
    t.after(() => window.close());
    const doc = window.document;
    const panel = doc.querySelector('#home-panel');
    panel.showModal = () => { panel.open = true; };
    panel.close = () => { panel.open = false; panel.dispatchEvent(new window.Event('close')); };
    window.RVA_ENV = resolve({ ...preview, giftCheckoutPreview: enabled });
    window.RVA_PAYMENT_URL = value => paymentUrl(value, window.RVA_ENV);
    let authEvent;
    window.supabase = { createClient: () => ({
      auth: {
        getUser: async () => ({ data: { user: { id: 'fixture-member' } } }),
        onAuthStateChange(fn) { authEvent = fn; },
      },
      rpc: async name => ({ data: name === 'member_paid_access_allowed' ? true : null }),
    }) };
    if (dock) window.eval(read('member/navigation/member-dock.js'));
    const account = doc.querySelector('#more-links a[href="/member/account/' + (dock ? '#billing' : '') + '"]');
    const icon = account.querySelector('svg');
    for (const file of ['member/app/dashboard-view.js', 'member/app/client-shell.js']) {
      window.eval(read(file));
    }
    await tick();
    doc.querySelector('[data-panel="more"]').click();
    const billing = doc.querySelector('[data-panel="billing"]');
    assert.equal(Boolean(billing), enabled);
    assert.ok(account.isConnected);
    assert.equal(account.querySelector('svg'), icon);
    if (!enabled) continue;
    assert.equal(account.nextElementSibling, billing);
    if (dock) assert.ok(icon && billing.querySelector('svg')?.isEqualNode(icon));
    billing.click();
    const input = doc.querySelector('#invoice-checkout-link');
    input.value = 'https://outside.invalid/pay/' + token;
    input.form.dispatchEvent(new window.Event('submit', { cancelable: true }));
    assert.match(doc.querySelector('#invoice-checkout-status').textContent, /TEST invoice/);
    assert.equal(window.location.pathname, '/member/app/');
    authEvent('SIGNED_OUT');
    assert.equal(doc.querySelector('#invoice-checkout-link'), null);
    assert.equal(doc.querySelector('#client-workspace').hidden, true);
  }
});

test('leaving checkout clears private codes, prior consent and token callbacks', async t => {
  const { element, calls, mounts, window, apply, pay } = await checkout(t, invoice, split);
  await apply();
  await pay();
  window.dispatchEvent(new window.Event('pagehide'));
  assert.equal(element('consent').checked, false);
  assert.equal(element('payment-gift-entry').hidden, false);
  assert.equal(mounts[0].closed, true);
  await mounts[0].options.onToken('after-page-hide');
  assert.equal(calls.at(-1).action, 'begin');
  element('payment-gift-code').value = code;
  window.dispatchEvent(new window.Event('pagehide'));
  assert.equal(element('payment-gift-code').value, '');
});
