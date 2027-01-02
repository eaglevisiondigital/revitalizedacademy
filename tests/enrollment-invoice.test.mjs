import assert from 'node:assert/strict';
import {createHash, createHmac, randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {setImmediate as settle} from 'node:timers/promises';
import {test} from 'node:test';
import {JSDOM} from 'jsdom';
import {liveCadInvoiceRoute} from '../netlify/functions/_shared/nmi.mjs';
import {paymentApp} from '../netlify/functions/_shared/payments.mjs';

const prices = [
  ['holistic_foundations_monthly_99', 9900, 1, 'CAD 99.00/month · 3-month minimum'],
  ['holistic_foundations_3_month', 26700, 3, 'CAD 267.00 for 3 months paid up front'],
  ['holistic_foundations_6_month', 47400, 6, 'CAD 474.00 for 6 months'],
  ['holistic_foundations_annual', 82800, 12, 'CAD 828.00 for 12 months'],
];

function paymentFixture() {
  const origin = 'https://revitalizedacademy.com';
  const url = 'https://voalfpxiyznnqfcqcymd.supabase.co';
  const config = {
    RVA_PAYMENT_GATEWAY: 'nmi', RVA_PAYMENTS_ORIGIN: origin, RVA_PAYMENTS_SUPABASE_URL: url,
    RVA_PAYMENTS_MODE: 'live', RVA_PAYMENTS_ENABLED: 'true', RVA_NMI_LIVE_CAD_PROCESSOR_ID: '8520429', RVA_NMI_LIVE_MERCHANT_ID: '1373228',
    RVA_PAYMENTS_SUPABASE_ANON_KEY: 'fixture-anon', RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: 'fixture-service',
    RVA_NMI_LIVE_API_KEY: 'fixture', RVA_NMI_LIVE_TOKENIZATION_KEY: 'fixture', RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY: 'fixture',
  };
  return {origin, url, config};
}

function setup(t, [plan_code, amount_cents, billing_interval_months] = prices[0]) {
  const {origin, url, config} = paymentFixture();
  const contact_id = randomUUID(), activation_id = randomUUID(), actor = randomUUID();
  const state = {
    activation_id, market_code: 'CA', currency: 'CAD', program_code: 'holistic-foundations',
    plan_code, amount_cents, billing_cadence: 'monthly', billing_interval_months,
    commitment_months: Math.max(3, billing_interval_months), agreement_status: 'signed',
    agreement_mapping_ready: true, payment_status: 'pending',
  };
  const calls = [], drafts = [], posts = [], unexpected = [];
  const controls = {allowed: true, verified: true, draft: {}};
  const env = {get: name => config[name]};
  // No network fallback. Even a swallowed exception must fail the test.
  const fetcher = async (target, opts) => {
    const auth = opts.headers.Authorization;
    if (target === url + '/auth/v1/user' && auth === 'Bearer fixture-session') {
      return Response.json({id: actor, email_confirmed_at: controls.verified ? '2026-01-01' : null});
    }
    const input = JSON.parse(opts.body);
    if (target === url + '/rest/v1/rpc/production_client_enrollment_state' &&
        auth === 'Bearer fixture-session' && input.p_contact_id === contact_id) {
      if (!controls.allowed) return Response.json({message: 'denied'}, {status: 403});
      return Response.json(state);
    }
    if (target === url + '/rest/v1/rpc/payment_invoice_command' && auth === 'Bearer fixture-service') {
      if (input.p_action === 'list') return Response.json(drafts);
      if (input.p_action === 'create') {
        calls.push(input);
        return Response.json({status: 'draft'});
      }
    }
    if (target === url + '/rest/v1/rpc/staff_create_cad_enrollment_invoice' && auth === 'Bearer fixture-service') {
      calls.push(input);
      if (controls.denied) return Response.json({message: 'scope denied'}, {status: 403});
      const existing = drafts.find(row => row.id === input.p_nonce);
      if (existing) return Response.json(existing);
      const draft = {id: input.p_nonce, activation_id, status: 'draft', currency: 'CAD', total_cents: amount_cents,
        merchant_route: 'CA_NMI', provider_mode: 'live', description: 'Holistic Foundations', ...controls.draft};
      drafts.push(draft);
      if (controls.drop) throw Error('lost reply');
      return Response.json(draft);
    }
    unexpected.push('forbidden transport');
    throw Error('unexpected destination');
  };
  const app = paymentApp(env, {fetcher});
  const payload = {contact_id, activation_id, plan_code, nonce: randomUUID()};
  const issue = (body, auth = true) => app.handle(new Request(origin + '/api/payments/staff-invoice-create', {
    method: 'POST', headers: {origin, ...(auth ? {Authorization: 'Bearer fixture-session'} : {})},
    body: JSON.stringify(body),
  }));
  const {window} = new JSDOM(`<section id="invoices-section"><div id="invoices-list"></div>
    <button id="invoice-create"></button><button id="invoice-refresh"></button><p id="invoices-status"></p></section>`,
  {runScripts: 'outside-only', url: 'https://portal.invalid/'});
  t.after(() => { window.close(); assert.deepEqual(unexpected, []); });
  const doc = window.document;
  const emit = (name, detail) => doc.dispatchEvent(new window.CustomEvent('ra:' + name, {detail}));
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.RA_PORTAL = {
    hasPermission: () => controls.allowed,
    authClient: {
      auth: {getSession: async () => ({data: {session: {access_token: 'fixture-session'}}})},
      rpc: async (name, args) => {
        assert.equal(name, 'production_client_enrollment_state');
        assert.equal(args.p_contact_id, contact_id);
        return {data: {...state}};
      },
    },
  };
  window.fetch = async (path, opts) => {
    if (path.endsWith('/staff-invoice-create')) posts.push(JSON.parse(opts.body));
    return app.handle(new Request(origin + path, {...opts, headers: {...opts.headers, origin}}));
  };
  for (const file of ['js/foundations-pricing.js', 'portal/portal-invoices.js']) window.eval(readFileSync(file, 'utf8'));
  emit('contact-opened', {contact: {id: contact_id}});
  const open = async () => { doc.getElementById('invoice-enrollment-create').click(); await settle(); };
  const submit = () => doc.querySelector('dialog [type=submit]').click();
  return {doc, emit, open, submit, issue, payload, state, calls, drafts, actor, controls, posts, config};
}

for (const price of prices) {
  test('invoice CAD ' + price[1], async t => {
    const f = setup(t, price);
    await f.open();
    assert.equal(f.doc.querySelector('[data-terms]').textContent, 'Holistic Foundations · ' + price[3]);
    assert.equal(f.doc.querySelector('dialog input'), null);
    f.submit();
    f.submit();
    await settle();
    assert.equal(f.posts.length, 1);
    const {nonce} = f.posts[0];
    assert.match(nonce, /^[a-f0-9-]{36}$/);
    assert.deepEqual(f.posts[0], {...f.payload, nonce});
    const token = createHmac('sha256', 'fixture-service')
      .update('rva-payment-invoice-link-v1\0https://revitalizedacademy.com\0' + nonce).digest('base64url');
    assert.deepEqual(f.calls, [{
      p_contact: f.payload.contact_id, p_activation: f.payload.activation_id, p_actor: f.actor,
      p_nonce: nonce, p_token_hash: createHash('sha256').update(token).digest('hex'), p_mode: 'live',
    }]);
    assert.equal(f.drafts.length, 1);
    assert.equal(f.drafts[0].total_cents, price[1]);
    assert.equal(f.doc.querySelector('dialog'), null);
    assert.match(f.doc.getElementById('invoices-list').textContent, /Draft/);
    assert.equal(f.doc.getElementById('invoices-status').textContent, 'Enrollment invoice draft created.');
  });
}

test('stale terms, legacy price, wrong tier, unsupported market or ineligible enrollment cannot issue', async t => {
  const f = setup(t);
  const original = {...f.state};
  for (const change of [
    {amount_cents: 8900}, {amount_cents: 26700}, {billing_interval_months: 6}, {commitment_months: 6},
    {billing_interval_months: undefined}, {commitment_months: null}, {agreement_status: 'waived'},
    {currency: 'USD'}, {market_code: 'US'}, {billing_cadence: 'one_time'}, {payment_satisfied: true},
    {external_payment: {}}, {agreement_status: 'sent'}, {agreement_mapping_ready: false}, {payment_status: 'waived'},
    {payment_status: 'paid'}, {payment_status: 'partially_paid'}, {member_access: 'suspended'}, {plan_code: 'unknown'}, {activation_id: null},
  ]) {
    Object.assign(f.state, original, {external_payment: null, member_access: null, payment_satisfied: false}, change);
    await f.open();
    assert.equal(f.doc.querySelector('dialog [type=submit]').disabled, true);
    f.doc.querySelector('[data-close]').click();
    assert.equal((await f.issue(f.payload)).status, 409);
  }
  assert.equal(f.calls.length, 0);
});

test('authenticate the staff member, deny overrides and never fall through to generic creation', async t => {
  const f = setup(t);
  assert.equal((await f.issue(f.payload, false)).status, 401);
  f.controls.verified = false;
  assert.equal((await f.issue(f.payload)).status, 403);
  f.controls.verified = true;
  f.controls.allowed = false;
  assert.equal((await f.issue(f.payload)).status, 403);
  f.controls.allowed = true;
  for (const extra of [
    {activation_id: null}, {nonce: 'bad'}, {actor_id: randomUUID()}, {total_cents: 1},
    {total_cents: 9900, description: 'one-time'}, {gateway: 'other'}, {plan_code: undefined},
    {currency: 'CAD'}, {p_mode: 'live'}, {token_hash: 'own'},
  ]) assert.equal((await f.issue({...f.payload, ...extra})).status, 400);
  f.config.RVA_PAYMENTS_ENABLED = 'false';
  assert.equal((await f.issue(f.payload)).status, 503);
  assert.equal(f.calls.length, 0);
});

test('lifecycle event requires matching contact and activation, contact close invalidates pending submission', async t => {
  const f = setup(t);
  const event = {contactId: f.payload.contact_id, activationId: f.payload.activation_id};
  f.emit('lifecycle-invoice-requested', {...event, contactId: randomUUID()});
  assert.equal(f.doc.querySelector('dialog'), null);
  f.emit('lifecycle-invoice-requested', {...event, activationId: randomUUID()});
  await settle();
  assert.equal(f.doc.querySelector('dialog [type=submit]').disabled, true);
  f.doc.querySelector('[data-close]').click();
  f.emit('lifecycle-invoice-requested', event);
  await settle();
  assert.equal(f.doc.querySelector('dialog [type=submit]').disabled, false);
  f.submit();
  f.emit('contact-closed');
  await settle();
  assert.equal(f.posts.length, 0);
});

test('plan or activation changed after review blocks creation at the server', async t => {
  const f = setup(t);
  await f.open();
  f.state.activation_id = randomUUID();
  f.submit();
  await settle();
  assert.match(f.doc.querySelector('[data-status]').textContent, /Review/);
  Object.assign(f.state, {activation_id: f.payload.activation_id, plan_code: prices[1][0], amount_cents: 26700,
    billing_interval_months: 3});
  f.submit();
  await settle();
  assert.equal(f.posts.length, 2);
  assert.equal(f.calls.length, 0);
});

test('an uncertain reply reuses nonce and token hash, mismatched draft requires review', async t => {
  const f = setup(t);
  await f.open();
  f.controls.drop = true;
  f.submit();
  await settle();
  f.controls.drop = false;
  f.submit();
  await settle();
  assert.equal(f.calls.length, 2);
  assert.deepEqual(f.calls[0], f.calls[1]);
  assert.equal(f.drafts.length, 1);
  Object.assign(f.controls.draft, {total_cents: 8900});
  const res = await f.issue(f.payload);
  assert.equal(res.status, 409);
  assert.deepEqual(await res.json(), {error: 'invoice_review_required'});
});

test('a denied dedicated issuer cannot be retried as a one-time draft', async t => {
  const f = setup(t);
  f.controls.denied = true;
  const res = await f.issue(f.payload);
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), {error: 'request_not_available'});
  assert.equal(f.calls.length, 1);
  assert.equal(f.drafts.length, 0);
});

test('generic invoice remains a separate path with description and cents', async t => {
  const f = setup(t);
  f.doc.getElementById('invoice-create').click();
  f.doc.querySelector('[name=description]').value = 'Consultation';
  f.doc.querySelector('[name=total]').value = '12.34';
  f.submit();
  await settle();
  assert.deepEqual(f.calls, [{p_action: 'create', p_data: {actor_id: f.actor, contact_id: f.payload.contact_id,
    description: 'Consultation', total_cents: 1234, nonce: f.posts[0].nonce}}]);
});

function signingFixture(t) {
  // The UTC date has already changed, while the Toronto business day has not.
  t.mock.timers.enable({apis: ['Date'], now: Date.parse('2026-01-02T02:00:00Z')});
  const {origin, url, config} = paymentFixture();
  Object.assign(config, {RESEND_API_KEY: 'fixture', REVITALIZED_EMAIL_FROM: 'billing@example.invalid'});
  const actor = randomUUID(), contact_id = randomUUID(), activation_id = randomUUID(), nonce = randomUUID();
  const payload = {kind: 'intensive_signing', contact_id, activation_id, nonce,
    fx_rate: '1.375000', fx_date: '2026-01-01', fx_source: 'Fixture quote'};
  const state = {activation_id, program_code: 'total-wellness-12', market_code: 'US', currency: 'USD',
    agreement_status: 'signed', agreement_mapping_ready: true, payment_status: 'pending', payment_satisfied: false,
    billing_choice: 'one_time', amount_cents: 3_000_000, enrollment_plan: {catalog_only: true},
    external_payment: null, supersession: null, member_access: 'onboarding'};
  const draft = {id: nonce, activation_id, currency: 'CAD', status: 'draft', total_cents: 1_375_000,
    obligation_currency: 'USD', obligation_cents: 1_000_000, fx_rate: 1.375, fx_source: payload.fx_source,
    fx_date: payload.fx_date, provider_mode: 'live', merchant_route: 'CA_NMI', description: 'Internal fixture'};
  const context = {intensive_signing: true, product: 'custom', plan: 'one_time', country: 'CA', payer_country: 'US',
    obligation_currency: draft.obligation_currency, obligation_cents: draft.obligation_cents,
    fx_rate: draft.fx_rate, fx_date: draft.fx_date,
    currency: 'CAD', amount_cents: draft.total_cents, payer_email: 'payer@example.invalid'};
  const attempt = {reference: randomUUID(), currency: 'CAD', provider_mode: 'live', amount_cents: draft.total_cents};
  const calls = [], emails = [], sales = [], unexpected = [], controls = {};
  t.after(() => assert.deepEqual(unexpected, []));
  const fetcher = async (target, opts) => {
    const auth = opts.headers.Authorization;
    if (target === url + '/auth/v1/user' && auth === 'Bearer fixture-session') {
      return Response.json({id: actor, email_confirmed_at: '2025-12-01'});
    }
    if (target === 'https://secure.nmi.com/api/transact.php') {
      sales.push(Object.fromEntries(opts.body));
      return new Response('response=1&response_code=100&type=sale&transactionid=12345');
    }
    const params = JSON.parse(opts.body);
    if (target === 'https://api.resend.com/emails') {
      emails.push(params);
      return Response.json({id: 'fixture-mail'});
    }
    const name = target.split('/').at(-1);
    const scoped = name === 'production_client_enrollment_state';
    if (target === url + '/rest/v1/rpc/' + name && auth === (scoped ? 'Bearer fixture-session' : 'Bearer fixture-service')) {
      const {p_action: action, p_data: data} = params;
      calls.push({name, action, params});
      if (scoped && params.p_contact_id === contact_id) return Response.json(state);
      if (name === 'staff_create_intensive_invoice') {
        if (controls.denied) return Response.json({message: 'scope denied'}, {status: 403});
        if (controls.drop) throw Error('Lost reply');
        return Response.json(draft);
      }
      if (name === 'payment_invoice_command' && data.invoice_id === nonce && data.actor_id === actor) {
        if (controls.expired) return Response.json({message: 'invoice_fx_expired'}, {status: 400});
        if (action === 'delivery_context') return Response.json({intensive_signing: true, gateway: 'nmi',
          currency: 'CAD', payer_email: context.payer_email});
        if (action === 'claim_send') return Response.json({claim_id: randomUUID(), currency: 'CAD',
          signing_quote: {currency: draft.obligation_currency, day: draft.fx_date, rate: draft.fx_rate},
          total_cents: draft.total_cents, payer_email: context.payer_email});
        if (action === 'sent') return Response.json({status: 'sent'});
      }
      if (name === 'payment_service_command' && action === 'summary') return Response.json({merchant_route: 'CA_NMI'});
      if (name === 'nmi_checkout_command' && action === 'context') return Response.json(context);
      if (name === 'nmi_checkout_command' && action === 'claim') {
        controls.onClaim?.();
        return Response.json({...context, attempt, ...controls.claim});
      }
      if (name === 'nmi_payment_command' && action === 'outcome') return Response.json({status: data.status});
    }
    unexpected.push(name);
    throw Error('Unexpected transport');
  };
  const app = paymentApp({get: key => config[key]}, {fetcher});
  const post = (action, body, staff = false) => app.handle(new Request(origin + '/api/payments/' + action, {
    method: 'POST', headers: {origin, ...(staff ? {Authorization: 'Bearer fixture-session'} : {})},
    body: JSON.stringify(body),
  }));
  const issue = (changes = {}) => post('staff-invoice-create', {...payload, ...changes}, true);
  const send = () => post('staff-invoice-send', {invoice_id: nonce}, true);
  return {actor, payload, state, draft, context, attempt, config, controls, calls, emails, sales, post, issue, send};
}

test('Intensive draft resolves the signing balance on the server and reuses the same private link on send', async t => {
  const f = signingFixture(t);
  const {contact_id, activation_id, nonce, fx_date, fx_source} = f.payload;
  f.controls.drop = true;
  assert.equal((await f.issue()).status, 503);
  f.controls.drop = false;
  assert.deepEqual(await (await f.issue()).json(), {id: nonce, activation_id, status: 'draft', currency: 'CAD',
    total_cents: 1_375_000, obligation_currency: 'USD', obligation_cents: 1_000_000, fx_rate: 1.375, fx_date, fx_source});
  const writes = f.calls.filter(c => c.name === 'staff_create_intensive_invoice');
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[0], writes[1]);
  assert.equal(f.emails.length, 0);
  assert.equal(f.sales.length, 0);
  assert.equal((await f.send()).status, 200);
  assert.equal(f.emails.length, 1);
  assert.match(f.emails[0].html, /USD 10,000\.00/);
  assert.match(f.emails[0].html, /1\.375 CAD per USD/);
  const token = f.emails[0].html.match(/\/pay\/([A-Za-z0-9_-]{43})/)[1];
  const p_token_hash = createHash('sha256').update(token).digest('hex');
  assert.deepEqual(writes[0].params, {p_contact: contact_id, p_activation: activation_id, p_actor: f.actor,
    p_nonce: nonce, p_mode: 'live', p_token_hash, p_fx_rate: 1.375, p_fx_date: fx_date, p_fx_source: fx_source});
  assert.equal(f.calls.find(c => c.action === 'claim_send').params.p_data.token_hash, p_token_hash);
  assert.equal(f.sales.length, 0);
  assert.equal((await f.post('begin', {token, consent: true})).status, 200);
  const res = await f.post('complete', {token, payment_token: 'fixture-card', consent: true});
  assert.equal((await res.json()).payment_outcome, 'paid');
  assert.equal(f.sales.length, 1);
  assert.equal(f.sales[0].amount, '13750.00');
  assert.equal(f.sales[0].country, 'US');
  assert.equal(f.sales[0].currency, 'CAD');
  // Verify use of the reviewed invoice route, distinct from the configured
  // instance. Keep assertion output free of either value.
  const route = liveCadInvoiceRoute({get: key => f.config[key]});
  assert.ok(f.sales[0].processor_id === route && route !== f.config.RVA_NMI_LIVE_CAD_PROCESSOR_ID);
  assert.equal(f.sales[0].customer_vault, undefined);
});

test('Intensive requires a verified session, current quote and matching signed enrollment', async t => {
  const f = signingFixture(t);
  assert.equal((await f.post('staff-invoice-create', f.payload)).status, 401);
  for (const changes of [
    {kind: 'other'}, {kind: undefined}, {nonce: 'invalid'}, {activation_id: null}, {actor_id: randomUUID()},
    {total_cents: 1}, {amount_cents: 1}, {description: 'Other'}, {currency: 'USD'}, {plan_code: 'other'},
    {fx_rate: 1.2}, {fx_rate: '0'}, {fx_rate: '1.2345678'}, {fx_rate: '1e1'}, {fx_rate: '-1'},
    {fx_source: ''}, {fx_source: 'Two\nlines'}, {fx_source: 'X'.repeat(161)}, {fx_date: '01/01/2026'},
    {fx_rate: '2000.000001'},
  ]) assert.equal((await f.issue(changes)).status, 400);
  for (const fx_date of ['2025-12-31', '2026-01-02']) {
    assert.deepEqual(await (await f.issue({fx_date})).json(), {error: 'invoice_fx_expired'});
  }
  for (const changes of [
    {activation_id: randomUUID()}, {program_code: 'total-wellness-6'}, {currency: 'GBP'}, {market_code: 'CA'},
    {agreement_status: 'waived'}, {agreement_status: 'sent'}, {agreement_mapping_ready: false},
    {payment_satisfied: true}, {payment_status: 'paid'}, {member_access: 'suspended'},
    {amount_cents: 1_000_000}, {billing_choice: 'monthly'}, {enrollment_plan: {}},
    {external_payment: {}}, {supersession: {}},
  ]) {
    const before = {...f.state};
    Object.assign(f.state, changes);
    assert.equal((await f.issue()).status, 409);
    Object.assign(f.state, before);
  }
  assert.ok(f.calls.every(c => c.name === 'production_client_enrollment_state'));
  f.controls.denied = true;
  assert.equal((await f.issue()).status, 403);
  assert.equal(f.emails.length + f.sales.length, 0);
});

test('Intensive CAD annual enrollment uses par and rejects changes to the signed obligation or snapshot', async t => {
  const f = signingFixture(t);
  Object.assign(f.state, {currency: 'CAD', market_code: 'CA', enrollment_plan: {},
    plan_code: 'fixture_annual', billing_cadence: 'annual'});
  Object.assign(f.draft, {obligation_currency: 'CAD', total_cents: 1_000_000, fx_rate: 1});
  assert.equal((await f.issue()).status, 400);
  assert.equal((await f.issue({fx_rate: '1'})).status, 200);
  for (const changes of [
    {fx_rate: 1.1}, {total_cents: 100}, {obligation_cents: 3_000_000}, {obligation_currency: 'USD'},
    {currency: 'USD'}, {fx_source: 'Other'}, {activation_id: randomUUID()}, {provider_mode: 'sandbox'},
  ]) {
    const before = {...f.draft};
    Object.assign(f.draft, changes);
    assert.deepEqual(await (await f.issue({fx_rate: '1'})).json(), {error: 'invoice_review_required'});
    Object.assign(f.draft, before);
  }
  f.controls.expired = true;
  assert.deepEqual(await (await f.send()).json(), {error: 'invoice_fx_expired'});
  assert.equal(f.sales.length + f.emails.length, 0);
});

test('Intensive keeps all six USD rate digits and rejects a one-cent difference in the CAD total', async t => {
  const f = signingFixture(t);
  Object.assign(f.draft, {fx_rate: 1.348951, total_cents: 1_348_951});
  const quote = {fx_rate: '1.348951'};
  const draft = await (await f.issue(quote)).json();
  assert.equal(draft.total_cents, 1_348_951);
  assert.equal(draft.fx_rate, 1.348951);
  f.draft.total_cents++;
  assert.deepEqual(await (await f.issue(quote)).json(), {error: 'invoice_review_required'});
});

test('Intensive checkout rechecks the current CAD amount, payer and signing terms before submitting', async t => {
  const f = signingFixture(t);
  const pay = {consent: true, token: 'x'.repeat(43), payment_token: 'fixture-card'};
  for (const claim of [
    {intensive_signing: false}, {obligation_cents: 3_000_000}, {fx_rate: 1.375001},
    {payer_country: 'CA'}, {fx_date: '2025-12-31'}, {amount_cents: 1_375_001, fx_rate: 1.375001},
  ]) {
    f.controls.claim = claim;
    assert.equal((await f.post('complete', pay)).status, 409);
  }
  assert.equal(f.sales.length, 0);
  f.controls.claim = {};
  Object.assign(f.context, {payer_country: 'CA', obligation_currency: 'CAD'});
  assert.equal((await f.post('begin', pay)).status, 409);
  Object.assign(f.context, {fx_rate: 1, amount_cents: 1_000_000});
  f.attempt.amount_cents = f.context.amount_cents;
  assert.equal((await f.post('begin', pay)).status, 200);
  assert.equal((await f.post('complete', pay)).status, 200);
  assert.equal(f.sales.length, 1);
  assert.equal(f.sales[0].country, 'CA');
  assert.equal(f.sales[0].amount, '10000.00');
});

test('Intensive stops at Toronto midnight even if the quote was current when claim began', async t => {
  const f = signingFixture(t);
  const pay = {consent: true, token: 'x'.repeat(43), payment_token: 'fixture-card'};
  assert.equal((await f.post('begin', pay)).status, 200);
  f.controls.onClaim = () => t.mock.timers.setTime(Date.parse('2026-01-02T05:00:00Z'));
  for (const action of ['complete', 'begin']) {
    const result = await f.post(action, pay);
    assert.equal(result.status, 409);
    assert.deepEqual(await result.json(), {error: 'invoice_fx_expired'});
  }
  assert.equal(f.calls.filter(c => c.action === 'claim').length, 1);
  assert.equal(f.sales.length, 0);
});

test('Intensive blocks missing CAD routing at issue, send, begin and complete and rejects a changed claim', async t => {
  const f = signingFixture(t);
  const pay = {consent: true, token: 'x'.repeat(43), payment_token: 'fixture-card'};
  const processor = f.config.RVA_NMI_LIVE_CAD_PROCESSOR_ID;
  f.config.RVA_NMI_LIVE_CAD_PROCESSOR_ID = 'wrong-route';
  assert.equal((await f.issue()).status, 503);
  assert.equal((await f.send()).status, 503);
  for (const action of ['begin', 'complete']) assert.equal((await f.post(action, pay)).status, 503);
  assert.ok(!f.calls.some(c => ['claim', 'claim_send'].includes(c.action)));
  f.config.RVA_NMI_LIVE_CAD_PROCESSOR_ID = processor;
  f.attempt.amount_cents++;
  assert.equal((await f.post('complete', pay)).status, 409);
  assert.equal(f.sales.length + f.emails.length, 0);
});

test('preview controls open the reviewed module and validate each sample request without a network', async t => {
  const read = path => readFileSync(path, 'utf8');
  const demo = 'scripts/staging/invoice-demo/';
  const {window} = new JSDOM(read(demo + 'index.html'), {url: 'https://preview.invalid/', runScripts: 'outside-only'});
  t.after(() => window.close());
  const doc = window.document;
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  for (const script of doc.scripts) {
    const path = script.getAttribute('src').slice(1);
    window.eval(read(path === 'demo.js' ? demo + path : path));
  }
  await settle();
  const options = [...doc.querySelectorAll('#plans button')];
  assert.equal(options.length, 4);
  for (const [index, button] of options.entries()) {
    button.click();
    await new Promise(resolve => window.setTimeout(resolve, 0));
    assert.equal(doc.querySelector('[data-terms]').textContent, 'Holistic Foundations · ' + prices[index][3]);
    doc.querySelector('dialog [type=submit]').click();
    await settle();
    assert.equal(doc.querySelector('dialog'), null);
    assert.equal(doc.getElementById('fields').textContent, 'activation_id · contact_id · nonce · plan_code');
    assert.ok(!doc.getElementById('review').classList.contains('hidden'));
    assert.ok(doc.getElementById('invoices-list').textContent.includes((prices[index][1] / 100).toFixed(2)));
  }
});
