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

async function checkout(t, responses, route = token) {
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
  window.eval(fs.readFileSync(path.join(root, 'js/foundations-pricing.js'), 'utf8'));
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
  for (const [amount, months, label] of [
    [9900, 1, '99.00/month · 3-month minimum'],
    [26700, 3, '267.00 for 3 months paid up front'],
    [47400, 6, '474.00 for 6 months'],
    [82800, 12, '828.00 for 12 months'],
  ]) {
    const { element } = await checkout(t, { summary: {
      ...summary, product: 'program_plan', plan: 'monthly', monthly_amount_cents: amount,
      scheduled_cents: amount, contract_total_cents: null, recurring_state: 'not_started',
      schedule: [{ ...summary.schedule[0], amount_cents: amount }],
    } });
    assert.ok(element('payment-totals').textContent.includes('CAD ' + label));
    assert.equal(element('payment-description').textContent, 'Holistic Foundations');
    assert.doesNotMatch(element('payment-details').textContent, /(?:89|267|474|828)\.00\s*\/\s*month/);
    const frequency = months === 1 ? 'each month' : 'every ' + months + ' months';
    assert.ok(element('payment-schedule').textContent.includes('$' + (amount / 100).toFixed(2) + ' CAD'));
    assert.ok(element('payment-recurring-consent-text').textContent.includes(frequency));
    assert.equal(element('payment-enrollment-terms').querySelector('a').getAttribute('href'), '/member/#agreements');
  }
});

test('checkout distinguishes the advertised minimum and refuses a retired offer', async t => {
  for (const amount of [9900, 8900]) {
    const {element,calls} = await checkout(t,{summary:{
      ...summary, product:'program_plan', plan:'monthly', monthly_amount_cents:amount,
      plan_code:amount===9900?'holistic_foundations_monthly_99':'holistic_foundations_3_month',
      minimum_commitment_months:amount===9900?1:3, contract_total_cents:null,
      scheduled_cents:amount, schedule:[{...summary.schedule[0],amount_cents:amount}]
    }});
    const totals = element('payment-totals').textContent;
    if(amount===9900)assert.match(totals,/99\.00\/month · 3-month minimum advertised.*saved minimum is 1 month/);
    else {
      assert.doesNotMatch(element('payment-details').textContent,/89\.00|99\.00/);
      assert.equal(element('payment-begin').hidden,true);
      assert.match(element('payment-recurring').textContent,/offer is retired/);
    }
    assert.deepEqual(calls,['/api/payments/summary']);
  }
});

test('retired enrollment preserves settled transactions and access to cancellation',async t=>{
  const {element}=await checkout(t,{summary:{...summary,product:'program_plan',plan:'monthly',monthly_amount_cents:8900,
    plan_code:'holistic_foundations_3_month',paid_cents:8900,recurring_state:'active',contract_total_cents:null,
    schedule:[{...summary.schedule[0],status:'paid'},{...summary.schedule[0],number:2}]}});
  assert.match(element('payment-totals').textContent,/Paid.*89\.00/);
  assert.equal(element('payment-schedule').children.length,1);
  assert.equal(element('payment-begin').hidden,true);
  assert.equal(element('payment-cancel-recurring').hidden,false);
  assert.equal(element('payment-enrollment-return').hidden,false);
  assert.doesNotMatch(element('payment-details').textContent,/89\.00.*per month/);
});

test('the live Canadian link shows one exact election and suppresses legacy or altered terms', async t => {
  for (const [slug, cents, interval, min, total] of [
    ['monthly_99',9900,1,3,29700], ['3_month',26700,3,3,26700],
    ['6_month',47400,6,6,47400], ['annual',82800,12,12,82800],
  ]) {
    const issued={...summary,product:'program_plan',plan:'monthly',market_code:'CA',
      provider_mode:'live',plan_code:'holistic_foundations_'+slug,
      billing_interval_months:interval,minimum_commitment_months:min,minimum_contract_amount_cents:total,
      scheduled_cents:cents,monthly_amount_cents:cents,contract_total_cents:null,
      recurring_state:'not_started', schedule:[{...summary.schedule[0],amount_cents:cents}]};
    const valid=await checkout(t,{summary:issued});
    assert.equal(valid.element('payment-begin').hidden,false);
    assert.equal(valid.element('payment-enrollment-options').hidden,true);
    assert.equal(valid.element('payment-recurring-consent').hidden,false);
    assert.ok(valid.element('payment-consent-text').textContent.includes((cents/100).toFixed(2)));
    for(const altered of [{monthly_amount_cents:8900},{billing_interval_months:2},
      {minimum_contract_amount_cents:total+1},{minimum_commitment_months:1},
      {schedule:[{...issued.schedule[0],amount_cents:1}]},{plan_code:'unknown'}]){
      const blocked=await checkout(t,{summary:{...issued,...altered}});
      assert.equal(blocked.element('payment-begin').hidden,true);
      assert.equal(blocked.element('payment-consent').hidden,true);
      assert.match(blocked.element('payment-status').textContent,/does not match/);
      blocked.element('payment-begin').click();
      await tick();
      assert.deepEqual(blocked.calls,['/api/payments/summary']);
    }
  }
});

for (const [state, issue, message] of [
  ['failed', 'processing_error', /could not process/i],
  ['failed', undefined, /could not process/i],
  ['failed', 'decline', /card was declined/i],
  ['review', 'decline', /requires review/i],
  ['paid', 'decline', /payment received/i],
]) test('checkout displays ' + state + ' with ' + (issue || 'unknown reason'), async t => {
  const {window, element, calls} = await checkout(t, {
    summary, begin: {gateway: 'nmi'}, complete: {
      ...summary, status: state, payment_outcome: 'failed', payment_issue: issue,
      schedule: [{...summary.schedule[0], status: state}],
    },
  });
  let submit;
  window.RVANmiCard.mount = async (_, config, callbacks) => {submit = callbacks.onToken; return () => {};};
  element('consent').click();
  element('payment-begin').click();
  await tick();
  await submit('single-use-fixture');
  await tick();
  assert.match(element('payment-status').textContent, message);
  assert.equal(element('payment-begin').hidden, !(state === 'failed' && issue === 'decline'));
  assert.equal(element('payment-card-entry').hidden, true);
  assert.equal(calls.filter(path => path.endsWith('/complete')).length, 1);
});
