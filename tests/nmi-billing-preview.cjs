const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {test} = require('node:test');
const {JSDOM} = require('jsdom');
const {build} = require('../scripts/build-site.cjs');
const {config, deploymentGuard, portalPreview} = require('../scripts/staging/config.cjs');
const scope = require('../config/nmi-billing-preview.json');

const review = scope.review;
const otherReview = '999998';
const deployId = 'f'.repeat(24);
const alias = `https://deploy-preview-${review}--${scope.host}`;
const immutable = `https://${deployId}--${scope.host}`;
const supabaseUrl = `https://${scope.projectRef}.supabase.co`;
const previousSupabaseUrl = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const recipient = 'rva-billing-preview-proof@example.invalid';
const dedicatedDatabase = {
  RVA_BILLING_PREVIEW_SUPABASE_URL: supabaseUrl,
  RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY: 'sb_publishable_dedicated_fixture',
  RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_dedicated_fixture',
};

const buildEnvironment = {
  NETLIFY: 'true',
  CONTEXT: 'deploy-preview',
  SITE_ID: scope.siteId,
  REVIEW_ID: review,
  HEAD: scope.branch,
  COMMIT_REF: 'b'.repeat(40),
  DEPLOY_PRIME_URL: alias,
  DEPLOY_URL: immutable,
  RVA_BILLING_PREVIEW_REVIEW_ID: review,
  ...dedicatedDatabase,
  RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'sb_publishable_previous_preview',
};

test('NMI billing builds use an explicit review, approved refs and an isolated public binding', () => {
  for (const ref of [scope.branch, `pull/${review}/head`, `refs/pull/${review}/head`]) {
    const env = {...buildEnvironment, HEAD: ref};
    const settings = config(env);
    assert.equal(portalPreview(env).name, 'nmi-billing');
    assert.equal(settings.supabaseUrl, supabaseUrl);
    assert.equal(settings.supabaseKey, dedicatedDatabase.RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY);
    assert.equal(settings.paymentMode, 'synthetic');
    assert.deepEqual(settings.allowedOrigins, [alias, immutable]);
    assert.doesNotThrow(() => deploymentGuard(settings, env));
  }

  for (const mismatch of [
    {CONTEXT: 'production'}, {SITE_ID: 'other-site'}, {REVIEW_ID: otherReview},
    {RVA_BILLING_PREVIEW_REVIEW_ID: ''}, {RVA_BILLING_PREVIEW_REVIEW_ID: '*'},
    {DEPLOY_PRIME_URL: 'https://revitalizedacademy.com'}, {DEPLOY_URL: alias},
    {RVA_BILLING_PREVIEW_SUPABASE_URL: previousSupabaseUrl},
    {RVA_BILLING_PREVIEW_SUPABASE_URL: ''}, {RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY: ''},
    {RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY: dedicatedDatabase.RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY},
  ]) assert.throws(() => config({...buildEnvironment, ...mismatch}));
});

test('NMI billing preview publishes both checkout entry points with no private runtime values', () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'nmi-billing-preview-'));
  const output = path.join(parent, 'dist');
  const secret = 'service-key-must-stay-out-of-static-preview';
  try {
    build({...buildEnvironment, RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: secret}, output);
    for (const asset of ['pay/index.html', 'pay/nmi-card.js', 'pay/subscription/index.html', 'pay/subscription/checkout.js']) {
      assert.ok(fs.existsSync(path.join(output, asset)), asset);
    }
    assert.equal(fs.existsSync(path.join(output, 'netlify')), false);
    assert.equal(fs.existsSync(path.join(output, 'supabase')), false);
    const runtime = fs.readFileSync(path.join(output, 'runtime-config.js'), 'utf8');
    assert.ok(runtime.includes(supabaseUrl));
    assert.ok(runtime.includes(dedicatedDatabase.RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY));
    for (const excluded of [secret, previousSupabaseUrl, dedicatedDatabase.RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY]) {
      assert.equal(runtime.includes(excluded), false);
    }
    const headers = fs.readFileSync(path.join(output, '_headers'), 'utf8');
    assert.match(headers, /connect-src[^;]+https:\/\/sandbox\.nmi\.com/);
    assert.match(headers, /script-src[^;]+https:\/\/sandbox\.nmi\.com/);
    assert.match(headers, /frame-src https:\/\/sandbox\.nmi\.com/);
    assert.equal(headers.includes('https://secure.nmi.com'), false);
    const receipt = JSON.parse(fs.readFileSync(path.join(output, 'nmi-billing-preview-build.json'), 'utf8'));
    assert.deepEqual(receipt, {commit: buildEnvironment.COMMIT_REF, projectRef: scope.projectRef, paymentHost: 'sandbox.nmi.com'});
  } finally {
    fs.rmSync(parent, {recursive: true, force: true});
  }
});

test('test checkout loads the sandbox hosted fields and refuses a live form', async t => {
  const {window} = new JSDOM('<div id="card"></div>', {runScripts: 'outside-only', url: alias});
  t.after(() => window.close());
  window.RVA_ENV = {paymentMode: 'synthetic'};
  window.eval(fs.readFileSync(path.join(__dirname, '../pay/nmi-card.js'), 'utf8'));
  const card = window.document.getElementById('card');
  const effect = {onToken() {}};
  const form = {gateway: 'nmi', tokenizationKey: 'sandbox-tokenization-fixture'};

  await assert.rejects(window.RVANmiCard.mount(card, {...form, mode: 'live'}, effect));
  assert.equal(window.document.querySelector('script'), null);
  const ready = window.RVANmiCard.mount(card, {...form, mode: 'sandbox'}, effect);
  const script = window.document.querySelector('script');
  assert.equal(script.src, 'https://sandbox.nmi.com/token/Collect.js');
  window.CollectJS = {configure: options => options.fieldsAvailableCallback(), startPaymentRequest() {}};
  script.dispatchEvent(new window.Event('load'));
  const cleanup = await ready;
  assert.equal(card.querySelector('button').disabled, false);
  cleanup();
});

test('NMI billing runtime exposes only dedicated test recipients and accepts the exact unpublished preview', async () => {
  const {billingPreviewEnvironment} = await import('../netlify/nmi-billing-preview-functions/_shared/environment.mts');
  const {paymentEnvironment} = await import('../netlify/functions/_shared/payment-rpc.mjs');
  const context = {site: {id: scope.siteId}, deploy: {context: 'deploy-preview', id: deployId, published: false}};
  const values = {
    RVA_BILLING_PREVIEW_REVIEW_ID: review,
    RVA_BILLING_PREVIEW_RECIPIENTS: recipient,
    RVA_PAYMENTS_PREVIEW_ORIGINS: alias,
    ...dedicatedDatabase,
    RVA_PAYMENTS_SUPABASE_URL: previousSupabaseUrl,
    RVA_PAYMENTS_SUPABASE_ANON_KEY: 'sb_publishable_previous_preview',
    RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_previous_preview',
    RVA_PAYMENTS_MODE: 'sandbox',
    RVA_PAYMENTS_ENABLED: 'true',
    RVA_PAYMENT_GATEWAY: 'nmi',
    RVA_PAYMENTS_SANDBOX_RECIPIENTS: 'another-preview@example.invalid',
    RVA_PAYMENTS_PROOF_RECIPIENTS: 'another-preview@example.invalid',
    RVA_NMI_SANDBOX_API_KEY: 'older-preview-fixture',
    RVA_NMI_SANDBOX_USD_PROCESSOR_ID: 'older-preview-processor',
    RVA_NMI_LIVE_API_KEY: 'not-a-real-secret',
    RVA_BILLING_NMI_SANDBOX_APPROVED: 'true',
    RVA_BILLING_NMI_SANDBOX_API_KEY: 'dedicated-api-fixture',
    RVA_BILLING_NMI_SANDBOX_TOKENIZATION_KEY: 'dedicated-tokenization-fixture',
    RVA_BILLING_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: 'dedicated-webhook-fixture',
    RVA_BILLING_NMI_SANDBOX_CAD_PROCESSOR_ID: 'dedicated-processor-fixture',
  };
  const bindings = settings => ({get: name => settings[name]});

  for (const origin of [alias, immutable]) {
    const env = billingPreviewEnvironment(new Request(origin), context, bindings(values));
    assert.equal(env.get('RVA_PAYMENTS_SANDBOX_RECIPIENTS'), recipient);
    assert.equal(env.get('RVA_PAYMENTS_PROOF_RECIPIENTS'), recipient);
    assert.equal(env.get('RVA_PAYMENTS_MODE'), 'sandbox');
    assert.equal(env.get('RVA_PAYMENTS_ORIGIN'), origin);
    assert.deepEqual(paymentEnvironment(env), {origin, url: supabaseUrl});
    assert.equal(env.get('RVA_PAYMENTS_SUPABASE_ANON_KEY'), dedicatedDatabase.RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY);
    assert.equal(env.get('RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY'), dedicatedDatabase.RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY);
    assert.equal(env.get('RVA_NMI_LIVE_API_KEY'), undefined);
    assert.equal(env.get('RVA_NMI_SANDBOX_USD_PROCESSOR_ID'), undefined);
    assert.equal(env.get('RVA_NMI_SANDBOX_API_KEY'), values.RVA_BILLING_NMI_SANDBOX_API_KEY);
    assert.equal(env.get('RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY'), values.RVA_BILLING_NMI_SANDBOX_WEBHOOK_SIGNING_KEY);
  }

  for (const mismatch of [
    {RVA_BILLING_PREVIEW_REVIEW_ID: otherReview}, {RVA_BILLING_PREVIEW_RECIPIENTS: ''},
    {RVA_BILLING_PREVIEW_RECIPIENTS: '*@example.invalid'}, {RVA_PAYMENTS_MODE: 'live'},
    {RVA_PAYMENT_GATEWAY: 'authorize_net'}, {RVA_PAYMENTS_PREVIEW_ORIGINS: immutable},
    {RVA_BILLING_PREVIEW_SUPABASE_URL: previousSupabaseUrl}, {RVA_BILLING_PREVIEW_SUPABASE_URL: ''},
    {RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY: ''}, {RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY: ''},
    {RVA_BILLING_NMI_SANDBOX_APPROVED: ''}, {RVA_BILLING_NMI_SANDBOX_API_KEY: ''},
    {RVA_BILLING_NMI_SANDBOX_TOKENIZATION_KEY: ''}, {RVA_BILLING_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: ''},
    {RVA_BILLING_NMI_SANDBOX_CAD_PROCESSOR_ID: ''},
  ]) assert.throws(() => billingPreviewEnvironment(new Request(alias), context, bindings({...values, ...mismatch})));

  const published = {...context, deploy: {...context.deploy, published: true}};
  assert.throws(() => billingPreviewEnvironment(new Request(alias), published, bindings(values)));
  assert.throws(() => billingPreviewEnvironment(new Request('https://revitalizedacademy.com'), context, bindings(values)));

  const disabled = bindings({...values, RVA_PAYMENTS_ENABLED: 'false'});
  assert.throws(() => billingPreviewEnvironment(new Request(alias), context, disabled));
  const statusEnv = billingPreviewEnvironment(new Request(alias), context, disabled, {statusOnly: true});
  assert.equal(statusEnv.get('RVA_PAYMENTS_ENABLED'), 'false');
  assert.throws(() => billingPreviewEnvironment(new Request(alias), published, disabled, {statusOnly: true}));
  const unbound = bindings({...values, RVA_BILLING_NMI_SANDBOX_APPROVED: ''});
  const unboundStatus = billingPreviewEnvironment(new Request(alias), context, unbound, {statusOnly: true});
  assert.equal(unboundStatus.get('RVA_NMI_SANDBOX_API_KEY'), undefined);
});

test('unbound preview accepts authorized invoice bookkeeping and David status without claiming payments or email', async t => {
  const {default: payments} = await import('../netlify/nmi-billing-preview-functions/payments.mts');
  const {default: subscriptions} = await import('../netlify/nmi-billing-preview-functions/billing-subscriptions.mts');
  const {default: webhook} = await import('../netlify/nmi-billing-preview-functions/nmi-payment-webhook.mts');
  const {default: providerStatus} = await import('../netlify/nmi-billing-preview-functions/portal-billing-provider-status.mts');
  const context = {site: {id: scope.siteId}, deploy: {context: 'deploy-preview', id: deployId, published: false}};
  const david = '11111111-1111-4111-8111-111111111111';
  const coach = '22222222-2222-4222-8222-222222222222';
  const runtime = {
    RVA_BILLING_PREVIEW_REVIEW_ID: review,
    RVA_BILLING_PREVIEW_RECIPIENTS: recipient,
    RVA_PAYMENTS_PREVIEW_ORIGINS: alias,
    ...dedicatedDatabase,
    RVA_PAYMENTS_MODE: 'sandbox',
    RVA_PAYMENTS_ENABLED: 'true',
    RVA_PAYMENT_GATEWAY: 'nmi',
    RVA_NMI_PROVIDER_OWNER_USER_ID: david,
    RVA_NMI_SANDBOX_API_KEY: 'older-preview-fixture',
  };
  const prior = globalThis.Netlify;
  globalThis.Netlify = {env: {get: name => runtime[name]}};
  t.after(() => { globalThis.Netlify = prior; });

  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(url);
    assert.ok(url.startsWith(supabaseUrl + '/'));
    if (url.endsWith('/auth/v1/user')) {
      assert.equal(options.headers.apikey, dedicatedDatabase.RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY);
      return Response.json({id: options.headers.Authorization === 'Bearer david' ? david : coach, email_confirmed_at: '2026-12-14'});
    }
    assert.equal(options.headers.apikey, dedicatedDatabase.RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY);
    assert.equal(options.headers.Authorization, undefined);
    const body = JSON.parse(options.body);
    if (url.endsWith('/billing_provider_owner_is_active')) {
      assert.deepEqual(body, {p_actor: david});
      return Response.json(true);
    }
    assert.ok(url.endsWith('/payment_invoice_command'));
    assert.ok(['global_list', 'external'].includes(body.p_action));
    if (body.p_data.actor_id !== david) return Response.json({message: 'permission_denied'}, {status: 403});
    return Response.json(body.p_action === 'global_list' ? [] : {status: 'partially_paid'});
  });
  const request = (path, body = {}, actor = 'david') => new Request(alias + path, {
    method: 'POST',
    headers: {origin: alias, authorization: 'Bearer ' + actor},
    body: JSON.stringify(body),
  });
  const list = '/api/payments/staff-invoice-global-list';
  assert.equal((await payments(request(list), context)).status, 200);
  assert.equal((await payments(request(list, {}, 'coach'), context)).status, 403);
  const external = await payments(request('/api/payments/staff-invoice-external', {
    invoice_id: '33333333-3333-4333-8333-333333333333', nonce: '44444444-4444-4444-8444-444444444444',
    amount_cents: 100, received_date: '2026-12-14', method_note: 'Test external payment',
  }), context);
  assert.equal(external.status, 200);
  assert.deepEqual(await external.json(), {status: 'partially_paid'});

  const statusPath = '/.netlify/functions/portal-billing-provider-status';
  const status = await providerStatus(request(statusPath), context);
  assert.equal(status.status, 200);
  assert.deepEqual(await status.json(), {status: 'not_connected'});
  assert.equal((await providerStatus(request(statusPath, {}, 'coach'), context)).status, 404);

  const priorCalls = calls.length;
  for (const [handler, path] of [
    [payments, '/api/payments/staff-invoice-send'], [payments, '/api/payments/complete'],
    [payments, '/api/payments/staff-nmi-reverse'], [subscriptions, '/api/billing-subscriptions/staff-charge-due'],
    [webhook, '/api/payments/nmi-webhook'],
  ]) assert.equal((await handler(request(path), context)).status, 503);
  assert.equal(calls.length, priorCalls);
});

test('preview transport denies destinations outside the sandbox and verifies NMI outcomes on the sandbox query endpoint', async t => {
  const {billingSandboxFetch, sandboxNmiEvidence} = await import('../netlify/nmi-billing-preview-functions/_shared/sandbox-transport.mts');
  const calls = [];
  const fakeTransport = async (url, options) => {
    calls.push({url, redirect: options.redirect});
    if (url.endsWith('/transact.php')) return new Response('response=1&response_code=100&type=refund&transactionid=1234');
    return new Response('<nm_response><transaction_id>1234</transaction_id><currency>CAD</currency></nm_response>');
  };
  const guarded = billingSandboxFetch(fakeTransport);
  for (const blocked of [
    'https://secure.nmi.com/api/transact.php', 'https://revitalizedacademy.com',
    'https://voalfpxiyznnqfcqcymd.supabase.co/rest/v1', 'https://sandbox.nmi.com.example.invalid',
    previousSupabaseUrl + '/rest/v1',
  ]) await assert.rejects(guarded(blocked));
  assert.deepEqual(calls, []);

  const info = t.mock.method(console, 'info', () => {});
  const proof = sandboxNmiEvidence(fakeTransport);
  await proof.fetcher('https://sandbox.nmi.com/api/transact.php', {
    method: 'POST',
    body: new URLSearchParams({type: 'refund', security_key: 'sensitive-fixture'}),
  });
  await proof.verify();
  assert.deepEqual(calls, [
    {url: 'https://sandbox.nmi.com/api/transact.php', redirect: 'error'},
    {url: 'https://sandbox.nmi.com/api/query.php', redirect: 'error'},
  ]);
  const evidence = info.mock.calls.map(({arguments: [label, record]}) => [label, JSON.parse(record)]);
  assert.deepEqual(evidence, [
    ['NMI sandbox outcome', {operation: 'refund', approved: true, status: 200, responseCode: '100', transactionId: '1234'}],
    ['NMI sandbox query', {operation: 'refund', transactionId: '1234', status: 200, confirmed: true}],
  ]);
});
