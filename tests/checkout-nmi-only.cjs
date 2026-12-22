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

test('checkout keeps unknown request, installment and recurring states private', async t => {
  for (const internal of ['private_route_unknown', 'constructor', '__proto__']) {
    const { element, window } = await checkout(t, {summary:{
      ...summary, plan:'monthly', monthly_amount_cents:9900, status:internal, recurring_state:internal,
      schedule:[{...summary.schedule[0], status:internal}],
    }});
    assert.doesNotMatch(window.document.body.textContent, /private.route.unknown|constructor|__proto__|native code|object Object/);
    assert.match(element('payment-status').textContent, /Check Payment Status/);
    assert.equal(element('payment-begin').hidden, true);
  }
});

test('checkout only displays approved error messages, including for malformed or failed requests', async t => {
  const {window, element} = await checkout(t, {summary});
  for (const reply of [
    () => Promise.reject(new Error('internal transport diagnostics')),
    () => Response.json({error:'constructor'}, {status:400}),
    () => Response.json({error:'private_route_unknown'}, {status:400}),
    () => new Response('internal transport diagnostics', {status:503}),
  ]) {
    window.fetch=reply;
    element('payment-refresh').click();
    await tick();
    assert.match(element('payment-status').textContent, /ReVitalized Academy/);
    assert.doesNotMatch(window.document.body.textContent, /private.route.unknown|constructor|native code|transport diagnostics|SyntaxError/);
    assert.equal(element('payment-details').hidden,true);
  }
});

test('an uncertain completion closes entry and requires a status check before another attempt', async t => {
  const {window, element} = await checkout(t, {summary, begin:{gateway:'nmi'}});
  let complete;
  window.RVANmiCard.mount = async (_entry, _form, handlers) => {
    complete=handlers.onToken;
    return () => {};
  };
  element('consent').click();
  element('payment-begin').click();
  await tick();
  const fetch=window.fetch;
  window.fetch=async()=>{throw new Error('internal transport diagnostics');};
  await complete('synthetic-token');
  assert.equal(element('payment-card-entry').hidden,true);
  assert.equal(element('payment-begin').hidden,true);
  assert.doesNotMatch(element('payment-status').textContent,/transport diagnostics/);
  assert.match(element('payment-status').textContent,/Check Payment Status/);
  window.fetch=fetch;
  element('payment-refresh').click();
  await tick();
  assert.equal(element('payment-begin').hidden,false);
  assert.equal(element('consent').checked,false);
});

test('the hosted field adapter does not display a thrown submission error', async t => {
  const {window,element}=await checkout(t,{summary});
  let fields,warning;
  window.CollectJS={configure(value){fields=value;fields.fieldsAvailableCallback();},startPaymentRequest(){}};
  window.eval(read('nmi-card.js'));
  const entry=element('payment-card-entry');
  const mount=window.RVANmiCard.mount(entry,{gateway:'nmi',tokenizationKey:'fixture',mode:'sandbox'},{
    onToken:async()=>{throw new window.Error('internal transport diagnostics');},
    onError:message=>{warning=message;},
  });
  window.document.querySelector('script[data-tokenization-key]').dispatchEvent(new window.Event('load'));
  const dispose=await mount;
  entry.querySelector('button').click();
  await fields.callback({token:'synthetic-token'});
  assert.match(warning,/check your payment status/i);
  assert.doesNotMatch(entry.textContent,/transport diagnostics/);
  dispose();
});

test('NMI enrollment preserves the deployed billing period labels, consent, and agreement link', async t => {
  for (const [amount, months] of [[9900, 1], [26700, 3], [47400, 6], [82800, 12]]) {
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

test('a past-due member gets a card retry only when checkout permits payment', async t => {
  const {window} = new JSDOM(read('subscription/index.html'), {
    url: 'https://fixture.invalid/pay/subscription/#' + token, runScripts: 'outside-only',
  });
  t.after(() => window.close());
  const el = suffix => window.document.getElementById('subscription-payment-' + suffix);
  const account = {billing_plan_name:'Monthly Coaching Membership', amount_cents:9900, interval_count:1,
    status:'past_due', can_pay:false, failure_category:'payment_declined'};
  window.fetch = async path => {
    assert.equal(path, '/api/billing-subscriptions/summary');
    return Response.json(account);
  };
  window.eval(read('subscription/checkout.js'));
  await tick();
  assert.equal(el('start').hidden, true);
  assert.match(el('status').textContent, /Contact ReVitalized Academy/);
  assert.doesNotMatch(el('status').textContent, /another card/);
  account.payment_in_progress = true;
  el('refresh').click();
  await tick();
  assert.match(el('status').textContent, /being checked/);
  account.payment_in_progress = false;
  account.can_pay = true;
  el('refresh').click();
  await tick();
  assert.equal(el('start').hidden, false);
  assert.match(el('status').textContent, /another card/);
});

test('monthly setup requires consent, displays TEST at payment and consumes one token even on duplicate callbacks', async t => {
  const {window} = new JSDOM(read('subscription/index.html'), {
    url: 'https://fixture.invalid/pay/subscription/#' + token, runScripts: 'outside-only',
  });
  t.after(() => window.close());
  const el = suffix => window.document.getElementById('subscription-payment-' + suffix);
  const summary = {billing_plan_name:'Monthly Coaching Membership', amount_cents:9900, currency:'CAD',
    interval_count:1, status:'pending', can_pay:true};
  let fields, tokenizations=0, rejectRefresh=false;
  const completions=[];
  window.RVA_PUBLIC_CONFIG = {managedBillingOnly:true};
  window.fetch = async (path, init) => {
    const body = JSON.parse(init.body);
    assert.equal(body.token, token);
    assert.equal(init.cache, 'no-store');
    if (path.endsWith('/summary')) return rejectRefresh ?
      Response.json({error:'link_unavailable'}, {status:404}) : Response.json(summary);
    if (path.endsWith('/checkout')) return Response.json({
      mode:'sandbox', gateway:'nmi', tokenizationKey:'fixture',
    });
    assert.equal(path, '/api/billing-subscriptions/complete');
    completions.push(body);
    return Response.json({...summary, failure_category:'payment_declined'});
  };
  window.CollectJS = {
    configure(options) { fields=options; fields.fieldsAvailableCallback(); },
    startPaymentRequest() { tokenizations++; },
  };
  window.eval(read('nmi-card.js'));
  window.eval(read('subscription/checkout.js'));
  await tick();
  assert.equal(window.location.hash, '');
  assert.equal(el('start').disabled, true);
  assert.match(el('start').textContent, /TEST/);
  el('consent').click();
  el('start').click();
  await tick();
  const script=window.document.querySelector('script[data-tokenization-key]');
  assert.equal(script.src,'https://sandbox.nmi.com/token/Collect.js');
  script.dispatchEvent(new window.Event('load'));
  await tick();
  const pay=el('card').querySelector('button');
  assert.match(pay.textContent,/^TEST .*Pay .*99\.00 CAD/);
  pay.click();
  pay.click();
  assert.equal(tokenizations,1);
  const result=fields.callback({token:'tokenized-once'});
  await fields.callback({token:'duplicate-callback'});
  await result;
  assert.deepEqual(completions,[{token,payment_token:'tokenized-once',recurring_consent:true,
    consent_cents:9900,consent_interval_months:1}]);
  assert.match(el('status').textContent,/payment was declined/);
  assert.equal(el('card').children.length,0);
  assert.equal(el('start').disabled,true);
  assert.equal(el('consent').checked,false);
  rejectRefresh=true;
  el('refresh').click();
  await tick();
  assert.match(el('status').textContent,/link is unavailable/);
  el('consent').click();
  assert.equal(el('start').disabled,true);
  assert.equal(completions.length,1);
});
