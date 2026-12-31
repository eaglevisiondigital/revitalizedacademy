import assert from 'node:assert/strict';
import {createHash, createHmac, randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {setImmediate as settle} from 'node:timers/promises';
import {test} from 'node:test';
import {JSDOM} from 'jsdom';
import {paymentApp} from '../netlify/functions/_shared/payments.mjs';

const prices = [
  ['holistic_foundations_monthly_99', 9900, 1, 'CAD 99.00/month · 3-month minimum'],
  ['holistic_foundations_3_month', 26700, 3, 'CAD 267.00 for 3 months paid up front'],
  ['holistic_foundations_6_month', 47400, 6, 'CAD 474.00 for 6 months'],
  ['holistic_foundations_annual', 82800, 12, 'CAD 828.00 for 12 months'],
];

function setup(t, [plan_code, amount_cents, billing_interval_months] = prices[0]) {
  const origin = 'https://revitalizedacademy.com';
  const url = 'https://voalfpxiyznnqfcqcymd.supabase.co';
  const config = {
    RVA_PAYMENT_GATEWAY: 'nmi', RVA_PAYMENTS_ORIGIN: origin, RVA_PAYMENTS_SUPABASE_URL: url,
    RVA_PAYMENTS_MODE: 'live', RVA_PAYMENTS_ENABLED: 'true', RVA_NMI_LIVE_CAD_PROCESSOR_ID: '8520429', RVA_NMI_LIVE_MERCHANT_ID: '1373228',
    RVA_PAYMENTS_SUPABASE_ANON_KEY: 'fixture-anon', RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: 'fixture-service',
    RVA_NMI_LIVE_API_KEY: 'fixture', RVA_NMI_LIVE_TOKENIZATION_KEY: 'fixture', RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY: 'fixture',
  };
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
