'use strict';
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {test} = require('node:test');
const {setImmediate: settle} = require('node:timers/promises');
const {JSDOM} = require('jsdom');
const {hash} = require('../netlify/functions/_shared/payment-domain.mjs');
const {paymentRpc} = require('../netlify/functions/_shared/payment-rpc.mjs');
const {handleBillingSubscriptions} = require('../netlify/functions/_shared/billing-subscriptions.mjs');
const scope = require('../config/nmi-billing-preview.json');

const read = file => readFileSync(file, 'utf8');
const origin = 'https://deploy-preview-' + scope.acceptance.review + '--' + scope.host;
const project = 'https://' + scope.projectRef + '.supabase.co';
const subscription_id = crypto.randomUUID();
const change_id = crypto.randomUUID();
const actor = crypto.randomUUID();
const payerId = crypto.randomUUID();
const payerSession = {user: {id: payerId}, access_token: 'test-payer'};
const effective_at = '2099-04-15T05:30:00.123456+00:00';
const monthly = {id: crypto.randomUUID(), name: 'Monthly', plan_key: 'rva_coaching_monthly',
  currency: 'CAD', amount_cents: 9900, interval_count: 1, billing_interval: 'monthly'};
const quarterly = {id: crypto.randomUUID(), name: 'Three months', plan_key: 'rva_3_month',
  currency: 'CAD', amount_cents: 26700, interval_count: 3, billing_interval: 'custom'};

function fixture(current, target, alias = origin) {
  const env = {CONTEXT: 'deploy-preview', SITE_ID: scope.siteId, DEPLOY_PRIME_URL: alias,
    RVA_PAYMENTS_PREVIEW_ORIGIN: alias, RVA_PAYMENTS_ORIGIN: alias, RVA_BILLING_PREVIEW_REVIEW_ID: scope.review,
    RVA_PAYMENTS_SUPABASE_URL: project, RVA_PAYMENTS_SUPABASE_ANON_KEY: 'public-fixture',
    RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture', RVA_PAYMENTS_MODE: 'sandbox',
    RVA_PAYMENTS_ENABLED: 'true', RVA_PAYMENT_GATEWAY: 'nmi', RVA_PAYMENTS_SANDBOX_RECIPIENTS: 'payer@example.invalid',
    RVA_NMI_SANDBOX_API_KEY: 'fixture', RVA_NMI_SANDBOX_TOKENIZATION_KEY: 'fixture',
    RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: 'fixture', RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: 'fixture'};
  const change = {change_id, effective_at, status: 'proposed', currency: 'CAD', amount_cents: target.amount_cents,
    interval_count: target.interval_count, current_amount_cents: current.amount_cents,
    current_interval_count: current.interval_count};
  const subscription = {managed: true, status: 'active', can_change_plan: true, next_charge_at: effective_at,
    subscription_id, membership_id: 'membership', contact_id: 'contact', billing_plan_id: current.id,
    billing_plan_name: current.name, ...current};
  const commands = [];
  const requests = [];
  const fetcher = async (url, options) => {
    requests.push(url);
    if (url === project + '/auth/v1/user') {
      const auth = new Headers(options.headers).get('authorization');
      assert.equal(new Headers(options.headers).get('apikey'), env.RVA_PAYMENTS_SUPABASE_ANON_KEY);
      const email_confirmed_at = '2026-12-20T00:00:00Z';
      if (auth === 'Bearer test-payer') return Response.json({id: payerId, email: 'Payer@example.invalid', email_confirmed_at});
      if (auth === 'Bearer unverified') return Response.json({id: payerId, email: 'payer@example.invalid'});
      if (auth === 'Bearer missing-email') return Response.json({id: payerId, email_confirmed_at});
      if (auth === 'Bearer test-staff') return Response.json({id: actor, email: 'staff@example.invalid', email_confirmed_at});
      return Response.json({}, {status: 401});
    }
    const {p_action, p_data} = JSON.parse(options.body);
    assert.equal(url, project + '/rest/v1/rpc/' +
      (p_action === 'staff_charge_due' ? 'billing_test_claim_renewal' : 'nmi_billing_subscription_command'));
    commands.push({p_action, p_data});
    if (p_action === 'staff_charge_due') return Response.json({message: 'consent_required'}, {status: 409});
    if (p_action === 'staff_change_plan') subscription.plan_change = change;
    if (p_action === 'staff_cancel_change') {
      subscription.plan_change = null;
      change.status = 'cancelled';
    }
    if (p_action === 'confirm_change') {
      assert.equal(p_data.actor_id, payerId);
      assert.equal(p_data.actor_email, 'payer@example.invalid');
      assert.equal('jwt' in p_data, false);
      if (p_data.effective_at !== effective_at || p_data.change_id !== change_id ||
          p_data.consent_cents !== change.amount_cents) return Response.json({message: 'stale internal quote'}, {status: 409});
      change.status = 'scheduled';
      subscription.can_change_plan = false;
    }
    return Response.json({...change, secret: 'never disclose', payer_email: 'payer@example.invalid'});
  };
  const bindings = {get: key => env[key]};
  // The real preview has no cycle authority. Inject only a rejected
  // synthetic claim here to exercise the staff quote through the new hook.
  const staleQuote = {
    prepareCheckout: async () => assert.fail('No checkout expected'),
    collectRenewal: ({action,input}) => paymentRpc(bindings,fetcher)('billing_test_claim_renewal',
      {p_action:action, p_data:input}),
  };
  const send = (path, options) => handleBillingSubscriptions(new Request(alias + path, {
    ...options, headers: {origin: alias, ...options.headers},
  }), bindings, {fetcher, ...(path.endsWith('/staff-charge-due') && staleQuote)});
  const post = (action, body, staff = false) => send('/api/billing-subscriptions/' + action, {
    method: 'POST', headers: staff ? {Authorization: 'Bearer ' + (staff === true ? 'test-staff' : staff)} : {},
    body: JSON.stringify(body),
  });
  return {change, subscription, commands, send, post, requests};
}

async function openPortal(t, model) {
  const {window} = new JSDOM(read('portal/index.html'), {runScripts: 'outside-only', url: origin + '/portal/'});
  t.after(() => window.close());
  const staff = {userId: actor};
  window.RVA_PUBLIC_CONFIG = {managedBillingOnly: true};
  window.RA_PORTAL = {
    authClient: {
      auth: {getSession: async () => ({data: {session: {user: {id: actor}, access_token: 'test-staff'}}})},
      from(table) {
        return {
          data: table === 'billing_plans' ? [monthly, quarterly] : [{id: 'membership', status: 'active'}],
          select() { return this; }, eq() { return this; }, in() { return this; }, order() { return this; },
        };
      },
      rpc: async () => ({data: [structuredClone(model.subscription)]}),
    },
    hasPermission: () => true, titleCase: value => value, formatDate: value => value,
    captureStaffSession: () => staff, isStaffSessionCurrent: session => session === staff,
    createAuthenticatedTaskGuard: () => ({begin: () => 1, current: () => true, cancel() {}}),
    showStatus: (el, message) => { el.textContent = message; },
  };
  window.confirm = () => true;
  window.fetch = (path, options) => path.endsWith('/staff-checkout-safety')
    ? Response.json({checkout: 'test'}) : model.send(path, options);
  window.eval(read('portal/portal-billing.js'));
  window.eval(read('portal/portal-client-billing.js'));
  const {document} = window;
  document.dispatchEvent(new window.CustomEvent('ra:contact-opened', {detail: {contactId: 'contact'}}));
  await settle();
  document.getElementById('client-billing-manage').click();
  await settle();
  const actions = document.getElementById('client-billing-actions');
  return {actions, button: regex => [...actions.querySelectorAll('button')].find(button => regex.test(button.textContent))};
}

async function openPayer(t, url, send, getSession = () => payerSession) {
  const {window} = new JSDOM(read('pay/subscription/index.html'), {runScripts: 'outside-only', url});
  t.after(() => window.close());
  window.fetch = send;
  window.RVA_PUBLIC_CONFIG = {managedBillingOnly: true, paymentMode: 'synthetic', supabaseUrl: project, supabaseKey: 'public-fixture'};
  window.supabase = {createClient: (db, key, opts) => {
    assert.equal(db, project);
    assert.equal(key, 'public-fixture');
    assert.equal(opts.auth.detectSessionInUrl, false);
    assert.equal(window.location.hash, '');
    return {auth: {getSession: async () => ({data: {session: getSession()}})}};
  }};
  window.eval(read('pay/subscription/checkout.js'));
  await settle();
  assert.equal(window.location.hash, '');
  return id => window.document.getElementById('subscription-payment-' + id);
}

for (const [current, target] of [[monthly, quarterly], [quarterly, monthly]]) {
  test('active ' + current.name + ' to ' + target.name + ' requires separate payer approval at renewal', async t => {
    const model = fixture(current, target);
    const {actions, button} = await openPortal(t, model);
    const propose = button(/Propose/);
    assert.ok(propose);
    propose.click();
    propose.click();
    await settle();
    assert.match(actions.textContent, /Awaiting payer approval/);
    const link = actions.querySelector('.client-billing-setup-link input').value;
    assert.equal(actions.querySelector('.client-billing-setup-link a'), null);
    const token = new URL(link).hash.slice('#change-'.length);
    assert.equal(token.length, 43);
    const payer = await openPayer(t, link, model.send);
    assert.match(payer('terms').textContent, /April 15, 2099.*UTC/);
    assert.ok(payer('consent-text').textContent.includes((target.amount_cents / 100).toFixed(2)));
    assert.equal(payer('start').disabled, true);
    payer('consent').click();
    payer('start').click();
    payer('start').click();
    await settle();
    assert.match(payer('status').textContent, /scheduled/);
    assert.equal(payer('approval').hidden, true);
    assert.equal(payer('start').hidden, true);
    assert.equal(payer('card').childElementCount, 0);
    assert.deepEqual(model.commands.map(r => r.p_action), ['staff_change_plan', 'change_summary', 'confirm_change']);
    const [offer, readback, approval] = model.commands.map(r => r.p_data);
    assert.equal(offer.actor_id, actor);
    assert.equal(offer.billing_plan_id, target.id);
    assert.equal(offer.subscription_id, subscription_id);
    assert.equal(offer.token_hash, hash(token));
    assert.equal(readback.token_hash, hash(token));
    assert.equal(approval.token_hash, hash(token));
    assert.equal(approval.actor_id, payerId);
    assert.equal(approval.actor_email, 'payer@example.invalid');
    assert.equal(JSON.stringify(model.commands).includes('test-payer'), false);
    assert.equal(approval.effective_at, effective_at);
    assert.equal(approval.recurring_consent, true);
    assert.equal(approval.consent_cents, target.amount_cents);
    assert.equal(approval.consent_interval_months, target.interval_count);
    assert.equal(JSON.stringify(model.commands).includes(token), false);
    assert.ok(model.requests.every(url => url.startsWith(project + '/')));
    const refreshed = await openPortal(t, model);
    assert.match(refreshed.actions.textContent, /Scheduled/);
    assert.equal(refreshed.button(/Propose|Withdraw|Replace approval|external payment/), undefined);
  });
}

test('only the dedicated preview, a verified staff member and matching consent can request changes', async () => {
  const offer = {subscription_id, billing_plan_id: quarterly.id};
  const other = fixture(monthly, quarterly, 'https://deploy-preview-' + scope.review + '--' + scope.host);
  assert.equal((await other.post('staff-change-plan', offer, true)).status, 403);
  assert.deepEqual(other.requests, []);
  const model = fixture(monthly, quarterly);
  assert.equal((await model.post('staff-change-plan', offer)).status, 401);
  for (const fields of [{actor_id: actor}, {effective_at}, {amount_cents: 26700}, {payment_token: 'x'}]) {
    assert.equal((await model.post('staff-change-plan', {...offer, ...fields}, true)).status, 400);
  }
  const token = 'p'.repeat(43);
  const consent = {token, change_id, effective_at, recurring_consent: true, consent_cents: 26700, consent_interval_months: 3};
  for (const fields of [{recurring_consent: false}, {consent_cents: 9900}, {consent_interval_months: 1},
    {effective_at: 'tomorrow'}, {change_id: ''}, {provider_mode: 'sandbox'}, {actor_id: payerId},
    {actor_email: 'payer@example.invalid'}, {authorization: 'test-payer'}]) {
    assert.equal((await model.post('confirm-change', {...consent, ...fields})).status, 400);
  }
  for (const [auth, status] of [[false, 401], ['invalid', 401], ['unverified', 403], ['missing-email', 403], [true, 403]]) {
    const denied = await model.post('confirm-change', consent, auth);
    assert.equal(denied.status, status);
    assert.doesNotMatch(await denied.text(), /example.invalid|public-fixture/);
  }
  assert.deepEqual(model.commands, []);
  const summary = await model.post('change-summary', {token});
  assert.deepEqual(await summary.json(), model.change);
  const stale = await model.post('confirm-change', {...consent, effective_at: '2099-04-01T05:30:00Z'}, 'test-payer');
  assert.equal(stale.status, 409);
  assert.doesNotMatch(await stale.text(), /internal quote/);
});

test('a proposal cannot be approved without the same signed-in payer on review and confirmation', async t => {
  const model = fixture(monthly, quarterly);
  let session = null;
  const payer = await openPayer(t, origin + '/pay/subscription/#change-' + 'x'.repeat(43), model.send, () => session);
  assert.equal(payer('start').hidden, true);
  assert.equal(payer('approval').hidden, true);
  assert.equal(payer('sign-in').hidden, false);
  assert.equal(payer('sign-in').querySelector('a').href, origin + '/member/');
  assert.equal(model.requests.length, 1);
  session = payerSession;
  payer('refresh').click();
  await settle();
  assert.equal(payer('sign-in').hidden, true);
  assert.equal(payer('start').hidden, false);
  payer('consent').click();
  session = {user: {id: actor}, access_token: 'test-staff'};
  payer('start').click();
  await settle();
  assert.match(payer('status').textContent, /verified payer/);
  assert.equal(payer('consent').checked, false);
  assert.deepEqual(model.commands.map(c => c.p_action), ['change_summary', 'change_summary']);
});

test('unknown plan states fail closed without displaying internal details', async t => {
  const model = fixture(quarterly, monthly);
  model.change.status = 'never_show_internal_state';
  const payer = await openPayer(t, origin + '/pay/subscription/#change-' + 'y'.repeat(43), model.send);
  assert.equal(payer('start').hidden, true);
  assert.equal(payer('approval').hidden, true);
  assert.match(payer('status').textContent, /could not be verified/);
  assert.doesNotMatch(payer('status').textContent, /internal|never_show/);
});

test('a withdrawn proposal clears the private link', async t => {
  const model = fixture(monthly, quarterly);
  const {button, actions} = await openPortal(t, model);
  button(/Propose/).click();
  await settle();
  button(/Withdraw/).click();
  await settle();
  assert.equal(actions.querySelector('.client-billing-setup-link'), null);
  assert.equal(model.commands.at(-1).p_action, 'staff_cancel_change');
  assert.equal(model.commands.at(-1).p_data.change_id, change_id);
});

test('preview function and checkout send only the verified payer to the isolated change command', async t => {
  const {default: handler} = await import('../netlify/nmi-billing-preview-functions/billing-subscriptions.mts');
  const model = fixture(monthly, quarterly);
  const runtime = {
    RVA_BILLING_PREVIEW_REVIEW_ID: scope.review,
    RVA_BILLING_PREVIEW_RECIPIENTS: 'payer@example.invalid',
    RVA_PAYMENTS_PREVIEW_ORIGINS: origin,
    RVA_BILLING_PREVIEW_SUPABASE_URL: project,
    RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY: 'public-fixture',
    RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture',
    RVA_PAYMENTS_ENABLED: 'true', RVA_PAYMENTS_MODE: 'sandbox', RVA_PAYMENT_GATEWAY: 'nmi',
  };
  const context = {site: {id: scope.siteId}, deploy: {context: 'deploy-preview', published: false, id: 'c'.repeat(24)}};
  const requests = [];
  const prior = globalThis.Netlify;
  t.after(() => { if (prior === undefined) delete globalThis.Netlify; else globalThis.Netlify = prior; });
  globalThis.Netlify = {env: {get: name => runtime[name]}};
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    requests.push(url);
    assert.equal(opts.redirect, 'error');
    if (url === project + '/auth/v1/user') {
      assert.equal(new Headers(opts.headers).get('authorization'), 'Bearer test-payer');
      return Response.json({id: payerId, email: 'payer@example.invalid', email_confirmed_at: '2026-12-20T00:00:00Z'});
    }
    assert.equal(url, project + '/rest/v1/rpc/nmi_billing_subscription_command');
    const {p_action, p_data} = JSON.parse(opts.body);
    if (p_action === 'change_summary') return Response.json(model.change);
    assert.equal(p_action, 'confirm_change');
    assert.equal(p_data.actor_id, payerId);
    assert.equal(p_data.actor_email, 'payer@example.invalid');
    assert.equal(p_data.provider_mode, 'sandbox');
    assert.equal(p_data.consent_cents, 26700);
    return Response.json({...model.change, status: 'scheduled'});
  });
  const send = (path, options) => handler(new Request(origin + path, {
    ...options, headers: {origin, ...options.headers},
  }), context);
  const payer = await openPayer(t, origin + '/pay/subscription/#change-' + 'q'.repeat(43), send);
  payer('consent').click();
  payer('start').click();
  await settle();
  assert.match(payer('status').textContent, /scheduled/);
  assert.equal(requests.length, 3);
});

test('staff see and submit only the consented renewal price and stop on a stale quote', async t => {
  const model = fixture(monthly, quarterly);
  const due = '2020-04-15T05:30:00Z';
  Object.assign(model.subscription, {can_change_plan: false, can_pause: true, can_external: true,
    next_charge_at: due, plan_change: {...model.change, status: 'scheduled', effective_at: due}});
  const {button} = await openPortal(t, model);
  const charge = button(/Charge .*267.*now/);
  assert.ok(charge);
  assert.equal(button(/external payment/), undefined);
  charge.click();
  await settle();
  assert.equal(model.commands.length, 1);
  assert.equal(model.commands[0].p_action, 'staff_charge_due');
  assert.equal(model.commands[0].p_data.expected_amount_cents, 26700);
  assert.equal(model.commands[0].p_data.expected_change_id, change_id);
  assert.ok(model.requests.every(url => url.startsWith(project + '/')));
});

test('checkout and plan review never display internal errors or authorize after an uncertain result', async t => {
  for (const prefix of ['', 'change-']) {
    const model = fixture(monthly, quarterly);
    const payer = await openPayer(t, origin + '/pay/subscription/#' + prefix + 'a'.repeat(43), async path => {
      if (path.endsWith('/change-summary')) return Response.json(model.change);
      throw Error('private exception, request identifier and state');
    });
    if (prefix) {
      payer('consent').click();
      payer('start').click();
      await settle();
    }
    assert.doesNotMatch(payer('status').textContent, /private exception|identifier|state/);
    assert.match(payer('status').textContent, /could not confirm/);
    assert.equal(payer('start').disabled, true);
    assert.equal(payer('consent').checked, false);
  }
});
