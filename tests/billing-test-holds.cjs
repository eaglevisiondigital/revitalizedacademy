'use strict';
const {test} = require('node:test');
const {createHmac, randomUUID} = require('node:crypto');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');
const scope = require('../config/nmi-billing-preview.json');
const origin = 'https://deploy-preview-' + scope.acceptance.review + '--' + scope.host;
const db = 'https://' + scope.projectRef + '.supabase.co';
const context = {site: {id: scope.siteId}, deploy: {context: 'deploy-preview', published: false, id: 'a'.repeat(24)}};
const contact_id = randomUUID();
const hold_id = randomUUID();
const actor_id = randomUUID();
const nonce = randomUUID();
const order = 'rva_hold_' + hold_id;
const mode = 'sandbox';
const place = {action: 'place', contact_id, nonce, mode, payment_token: 'tok_test_only'};
const release = {action: 'release', contact_id, mode, hold_id};
const status = {action: 'status', contact_id, mode};
const tx = '12345678';
const card = {mode, gateway: 'nmi', tokenizationKey: 'test-fields'};
const bindings = {
  RVA_BILLING_PREVIEW_REVIEW_ID: scope.review,
  RVA_BILLING_PREVIEW_SUPABASE_URL: db,
  RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY: 'sb_publishable_fixture',
  RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture',
  RVA_BILLING_PREVIEW_RECIPIENTS: 'synthetic@example.invalid',
  RVA_NMI_SANDBOX_MERCHANT_ID: '1376550',
  RVA_BILLING_NMI_SANDBOX_APPROVED: 'true',
  RVA_NMI_SANDBOX_API_KEY: 'test-key',
  RVA_NMI_SANDBOX_TOKENIZATION_KEY: card.tokenizationKey,
  RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: 'test-processor',
  RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: 'test-webhook',
  RVA_PAYMENTS_PREVIEW_ORIGINS: origin,
  RVA_PAYMENTS_ENABLED: 'true',
  RVA_PAYMENTS_MODE: mode,
  RVA_PAYMENT_GATEWAY: 'nmi',
};

function xml(released = false) {
  const action = operation => '<action><action_type>' + operation +
    '</action_type><amount>1.00</amount><success>1</success><response_code>100</response_code></action>';
  return '<nm_response><transaction><transaction_id>' + tx + '</transaction_id><currency>CAD</currency><order_id>' +
    order + '</order_id><processor_id>ccprocessora</processor_id><condition>' + (released ? 'canceled' : 'pending') + '</condition>' +
    action('auth') + (released ? action('void') : '') + '</transaction></nm_response>';
}

async function fixture(t) {
  const {default: handler, config} = await import('../netlify/nmi-billing-preview-functions/test-hold.mts');
  const previous = global.Netlify;
  const values = {...bindings};
  global.Netlify = {env: {get: key => values[key]}};
  t.after(() => { global.Netlify = previous; });
  const calls = [];
  const commands = [];
  const settings = {xml, denied: false};
  t.mock.method(global, 'fetch', async (url, options) => {
    assert.equal(options.redirect, 'error');
    if (url === db + '/auth/v1/user') {
      return Response.json({id: actor_id, email_confirmed_at: new Date().toISOString()});
    }
    if (url === db + '/rest/v1/rpc/billing_test_hold_command') {
      assert.equal(options.headers.apikey, 'sb_secret_fixture');
      assert.doesNotMatch(options.body, /tok_test_only|test-key/);
      const {p_action, p_data} = JSON.parse(options.body);
      commands.push({p_action, p_data});
      if (p_action === 'event') return Response.json({matched: true});
      assert.equal(p_data.actor_id, actor_id);
      assert.deepEqual(p_data.sandbox_recipients, ['synthetic@example.invalid']);
      if (settings.denied) return Response.json({}, {status: 403});
      const record = {amount_cents: 100, currency: 'CAD', provider_mode: mode, hold_id};
      if (p_action === 'status') return Response.json({...record, status: 'none'});
      if (p_action === 'place') return Response.json({...record, status: 'placing'});
      if (p_action === 'release') return Response.json({...record, status: 'releasing', transaction_id: tx});
      assert.equal(p_action, 'record');
      return Response.json({...record, status: p_data.status, can_release: p_data.status === 'held'});
    }
    const body = Object.fromEntries(options.body);
    assert.equal(body.security_key, 'test-key');
    if (url === 'https://sandbox.nmi.com/api/query.php') {
      assert.equal(body.transaction_id, tx);
      const releasing = calls.at(-1)?.type === 'void';
      calls.push({type: 'query'});
      return new Response(settings.xml(releasing));
    }
    assert.equal(url, 'https://sandbox.nmi.com/api/transact.php');
    calls.push(body);
    return new Response(settings.reply ?? 'response=1&response_code=100&transactionid=' + tx + '&type=' + body.type);
  });
  const request = (data, headers = {}, ctx = context) => handler(new Request(origin + config.path, {
    method: 'POST', headers: {origin, authorization: 'Bearer fixture', ...headers}, body: JSON.stringify(data),
  }), ctx);
  return {request, calls, commands, settings, values};
}

test('TEST hold issues one authorization, checks pending capture and only voids the claimed original hold', async t => {
  const {request, calls, commands} = await fixture(t);
  assert.deepEqual((await (await request(status)).json()).form, card);
  const held = await (await request(place)).json();
  assert.equal(held.status, 'held');
  assert.equal(held.can_release, true);
  assert.deepEqual(calls[0], {security_key: 'test-key', type: 'auth', amount: '1.00', currency: 'CAD',
    processor_id: 'ccprocessora', payment: 'creditcard', orderid: order, payment_token: place.payment_token});
  const released = await (await request(release)).json();
  assert.equal(released.status, 'released');
  assert.deepEqual(calls.map(call => call.type), ['auth', 'query', 'query', 'void', 'query']);
  assert.deepEqual(calls[3], {security_key: 'test-key', type: 'void', transactionid: tx});
  assert.deepEqual(commands.map(item => item.p_action), ['status', 'place', 'record', 'release', 'record']);
  assert.doesNotMatch(JSON.stringify([held, released]), /12345678|transaction_id|test-key|tok_test|actor_id/);
});

test('acceptance holds require one matching CAD processor before and after releasing an authorization', async t => {
  const {request, calls, settings} = await fixture(t);
  const processor = '<processor_id>ccprocessora</processor_id>';
  const other = '<processor_id>8548095</processor_id>';
  const numeric = '<processor_id>8548094</processor_id>';
  const run = async (command, want, types) => {
    calls.length = 0;
    assert.equal((await (await request(command)).json()).status, want);
    assert.deepEqual(calls.map(call => call.type), types);
  };
  settings.xml = released => xml(released).replace(processor, numeric);
  await run(place, 'held', ['auth', 'query']);
  await run(release, 'released', ['query', 'void', 'query']);
  for (const bad of ['', '<processor_id/>', other, '<processor_id>ccprocessorb</processor_id>',
    '<processor_id>unknown</processor_id>', processor + processor, processor + numeric, processor + other,
    processor + '<extra>' + other + '</extra>']) {
    settings.xml = released => xml(released).replace(processor, bad);
    await run(place, 'hold_review', ['auth', 'query']);
    await run(release, 'release_review', ['query']);
    settings.xml = released => released ? xml(true).replace(processor, bad) : xml();
    await run(release, 'release_review', ['query', 'void', 'query']);
  }
});

test('an immutable acceptance build cannot borrow the shared CAD selector, and #336 keeps its own scope', async t => {
  const {default: handler, config} = await import('../netlify/nmi-billing-preview-functions/test-hold.mts');
  const {calls, commands, settings, values} = await fixture(t);
  const immutable = `https://${context.deploy.id}--${scope.host}`;
  const invoke = site => handler(new Request(site + config.path, {
    method: 'POST', headers: {origin: site, authorization: 'Bearer fixture'}, body: JSON.stringify(place),
  }), context);
  values.DEPLOY_PRIME_URL = origin;
  assert.equal((await invoke(immutable)).status, 503);
  assert.deepEqual([commands, calls], [[], []]);
  const standard = `https://deploy-preview-${scope.review}--${scope.host}`;
  values.DEPLOY_PRIME_URL = values.RVA_PAYMENTS_PREVIEW_ORIGINS = standard;
  settings.xml = () => xml().replace('<processor_id>ccprocessora</processor_id>', '');
  assert.equal((await (await invoke(standard)).json()).status, 'held');
  assert.equal(calls[0].processor_id, bindings.RVA_NMI_SANDBOX_CAD_PROCESSOR_ID);
});

test('sandbox hold rejects live mode, merchant or route overrides, unscoped callers and arbitrary reversal targets', async t => {
  const {request, calls, commands, settings, values} = await fixture(t);
  for (const body of [{...place, mode: 'live'}, {...place, amount_cents: 1}, {...place, payment_token: '4111111111111111'},
    {...release, transaction_id: tx}, {...release, action: 'void'}, {...release, actor_id}, {...place, merchant_id: 'other'}]) {
    assert.equal((await request(body)).status, 400);
  }
  assert.equal((await request(place, {authorization: ''})).status, 401);
  assert.equal((await request(place, {origin: 'https://example.invalid'})).status, 403);
  assert.equal((await request(place, {}, {...context, deploy: {...context.deploy, published: true}})).status, 503);
  for (const change of [{RVA_PAYMENTS_MODE: 'live'}, {RVA_NMI_SANDBOX_MERCHANT_ID: 'other'},
    {RVA_NMI_SANDBOX_MERCHANT_ID: undefined, RVA_BILLING_NMI_SANDBOX_MERCHANT_ID: '1376550'},
    {RVA_BILLING_NMI_SANDBOX_APPROVED: 'false'}, {RVA_NMI_SANDBOX_API_KEY: ''}]) {
    Object.assign(values, bindings, change);
    assert.equal((await request(place)).status, 503);
  }
  assert.equal(commands.length, 0);
  Object.assign(values, bindings);
  settings.denied = true;
  assert.equal((await request(place)).status, 403);
  assert.equal((await request(release)).status, 403);
  assert.deepEqual(calls, []);
});

test('ambiguous responses never authorize a retry, a payment or a void on a sale', async t => {
  const {request, calls, settings} = await fixture(t);
  settings.reply = 'response=1&response=2&type=auth&response_code=100&transactionid=' + tx;
  assert.equal((await (await request(place)).json()).status, 'hold_review');
  settings.reply = 'response=2&type=auth&response_code=200';
  assert.equal((await (await request(place)).json()).status, 'declined');
  settings.reply = undefined;
  settings.xml = () => xml().replace('pending', 'complete');
  assert.equal((await (await request(place)).json()).status, 'hold_review');
  for (const mismatch of [xml().replace('auth', 'sale'), xml().replace(order, 'other'), xml().replace('1.00', '2.00'),
    xml().replace('</transaction>', '<action><action_type>void</action_type><success>0</success></action></transaction>'),
    xml().replace('</transaction>', '<action><action_type>capture</action_type></action></transaction>'),
    xml().replace('</transaction>', '<original_transaction_id>99887</original_transaction_id></transaction>'),
    xml().replace(tx, '54321'), xml().replace('CAD', 'USD'), xml().replace('pending', 'pendingsettlement'), xml(true)]) {
    settings.xml = () => mismatch;
    assert.equal((await (await request(release)).json()).status, 'release_review');
  }
  assert.deepEqual(calls.filter(call => call.type !== 'query').map(call => call.type), ['auth', 'auth', 'auth']);
  settings.xml = () => xml();
  assert.equal((await (await request(release)).json()).status, 'release_review');
  assert.equal(calls.filter(call => call.type === 'void').length, 1);
});

test('hold and signed webhook share the canonical TEST credentials and never fall back to legacy bindings', async t => {
  const {default: webhook, config} = await import('../netlify/nmi-billing-preview-functions/nmi-payment-webhook.mts');
  const {calls, commands, request, values} = await fixture(t);
  const event = {event_id: randomUUID(), event_type: 'transaction.auth.success', event_body: {
    order_id: order, transaction_type: 'cc', transaction_id: tx, currency: 'CAD', features: {is_test_mode: true},
    action: {action_type: 'auth', amount: '1.00', response_code: '100'},
  }};
  const post = (value, key = bindings.RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY) => {
    const body = JSON.stringify(value);
    const signature = createHmac('sha256', key).update('nonce.' + body).digest('hex');
    return webhook(new Request(origin + config.path, {
      method: 'POST', body, headers: {'webhook-signature': 't=nonce,s=' + signature},
    }), context);
  };
  values.RVA_BILLING_NMI_SANDBOX_WEBHOOK_SIGNING_KEY = 'obsolete-signature';
  delete values.RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY;
  assert.equal((await request(status)).status, 503);
  assert.equal((await post(event, values.RVA_BILLING_NMI_SANDBOX_WEBHOOK_SIGNING_KEY)).status, 503);
  values.RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY = bindings.RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY;
  assert.equal((await post(event, values.RVA_BILLING_NMI_SANDBOX_WEBHOOK_SIGNING_KEY)).status, 401);
  await post({...event, event_body: {...event.event_body, features: {is_test_mode: false}}});
  assert.deepEqual(commands, []);
  assert.equal((await post(event)).status, 200);
  assert.equal(commands[0].p_action, 'event');
  assert.equal(commands[0].p_data.hold_id, hold_id);
  assert.equal(commands[0].p_data.operation, 'auth');
  event.event_type = 'transaction.void.success';
  event.event_body.action.action_type = 'void';
  assert.equal((await post(event)).status, 200);
  assert.equal(commands[1].p_data.operation, 'void');
  assert.deepEqual(calls, []);
});

test('staff hold panel checks TEST mode, labels each action and removes stale contact controls', async t => {
  const {window} = new JSDOM('<section id="client-billing-section"></section>', {runScripts:'outside-only', url:origin});
  t.after(() => window.close());
  const document = window.document;
  const session = {userId: actor_id};
  window.RVA_PUBLIC_CONFIG = {managedBillingOnly: true, paymentMode: 'synthetic'};
  let permissionReady = false;
  window.RA_PORTAL = {
    hasPermission: () => permissionReady, captureStaffSession: () => session, isStaffSessionCurrent: value => value === session,
    authClient: {auth: {getSession: async () => ({data: {session: {user: {id: actor_id}, access_token: 'fixture'}}})}},
  };
  const calls = [];
  let reportedMode = 'live', submit;
  window.fetch = async (path, options) => {
    assert.equal(path, '/api/payments/test-hold');
    const body = JSON.parse(options.body);
    calls.push(body);
    assert.equal(body.mode, 'sandbox');
    assert.equal(body.contact_id, contact_id);
    if (body.action === 'status') return Response.json({mode: reportedMode, form: card, status: 'none'});
    if (body.action === 'place') return Response.json({mode, status: 'held', hold_id, can_release: true});
    assert.equal(body.hold_id, hold_id);
    return Response.json({mode, status: 'released', auth_event: true, void_event: true});
  };
  window.confirm = label => label.startsWith('TEST');
  window.RVANmiCard = {mount: async (container, form, handlers) => {
    assert.equal(form.mode, mode);
    assert.match(handlers.buttonLabel, /Place CAD 1.00 hold/);
    submit = handlers.onToken;
    return () => { container.replaceChildren(); };
  }};
  window.eval(readFileSync('portal/portal-test-hold.js', 'utf8'));
  const click = async label => {
    [...document.querySelectorAll('button')].find(button => button.textContent.includes(label)).click();
    await new Promise(resolve => setImmediate(resolve));
  };
  window.document.dispatchEvent(new window.CustomEvent('ra:contact-opened', {detail:{contactId: contact_id}}));
  assert.equal(document.querySelectorAll('button').length, 0);
  permissionReady = true;
  document.dispatchEvent(new window.CustomEvent('ra:permissions-loaded'));
  document.dispatchEvent(new window.CustomEvent('ra:permissions-loaded'));
  assert.equal(document.querySelectorAll('button').length, 1);
  await click('Check TEST hold');
  assert.match(document.body.textContent, /could not be verified/);
  assert.doesNotMatch(document.body.textContent, /Open authorization/);
  reportedMode = mode;
  await click('Check TEST hold');
  await click('TEST · Open authorization form');
  assert.match(document.body.textContent, /TEST · Use a test card/);
  await submit(place.payment_token);
  assert.match(document.body.textContent, /TEST · CAD 1.00 held/);
  await click('TEST · Release CAD 1.00 hold');
  assert.match(document.body.textContent, /hold released.*Release webhook matched/);
  assert.deepEqual(calls.map(item => item.action), ['status', 'status', 'place', 'release']);
  document.dispatchEvent(new window.CustomEvent('ra:contact-closed'));
  await submit(place.payment_token);
  assert.equal(calls.length, 4);
  assert.equal(document.querySelectorAll('button').length, 0);
});
