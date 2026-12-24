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
const sandbox = {
  RVA_NMI_SANDBOX_MERCHANT_ID: '1376550',
  RVA_NMI_SANDBOX_API_KEY: 'fixture-api-key',
  RVA_NMI_SANDBOX_TOKENIZATION_KEY: 'fixture-tokenization-key',
  RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: 'fixture-webhook-key',
  RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: 'fixture-processor',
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

test('acceptance preview binds the exact review, branch, database and sandbox-only functions', async () => {
  const {review, branch} = scope.acceptance;
  const origin = `https://deploy-preview-${review}--${scope.host}`;
  const base = {...buildEnvironment, REVIEW_ID:review, DEPLOY_PRIME_URL:origin};
  const toml = fs.readFileSync('netlify.toml', 'utf8');
  for (const ref of [branch, `pull/${review}/head`, `refs/pull/${review}/head`]) {
    const env = {...base, HEAD:ref};
    const settings = config(env);
    assert.equal(settings.supabaseUrl, supabaseUrl);
    assert.deepEqual(settings.allowedOrigins, [origin, immutable]);
    deploymentGuard(settings,env);
    const section = toml.split(`[context."${ref}"]`)[1].split('\n\n[context.')[0];
    assert.match(section, /build-nmi-billing-preview/);
    assert.ok(toml.includes(`[context."${ref}".functions]\n  directory = "netlify/nmi-billing-preview-functions"`));
  }
  assert.throws(() => config({...base,HEAD:scope.branch}));
  assert.throws(() => config({...base,HEAD:branch,RVA_BILLING_PREVIEW_SUPABASE_URL:previousSupabaseUrl}));
  const {config:routes} = await import('../netlify/nmi-billing-preview-functions/payments.mts');
  assert.ok(routes.path.includes('/api/payments/staff-checkout-safety'));
});

test('NMI billing preview publishes both checkout entry points with no private runtime values', () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'nmi-billing-preview-'));
  const output = path.join(parent, 'dist');
  const secret = 'service-key-must-stay-out-of-static-preview';
  try {
    build({...buildEnvironment, RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: secret}, output);
    for (const asset of ['portal/portal-test-hold.js', 'pay/index.html', 'pay/nmi-card.js', 'pay/subscription/index.html', 'pay/subscription/checkout.js']) {
      assert.ok(fs.existsSync(path.join(output, asset)), asset);
    }
    assert.equal(fs.existsSync(path.join(output, 'portal/portal-test-financial.js')), false);
    assert.equal(fs.existsSync(path.join(output, 'netlify')), false);
    assert.equal(fs.existsSync(path.join(output, 'supabase')), false);
    const portal = fs.readFileSync(path.join(output, 'portal/index.html'), 'utf8');
    const version = buildEnvironment.COMMIT_REF.slice(0, 12);
    for (const name of [
      'portal-test-hold.js', '/pay/nmi-card.js', 'portal-client-foundation.js', 'portal-client-billing.js',
      'portal-invoices.js', 'portal-overrides.js', 'portal-payment-requests.css', 'portal-payment-requests.js',
      'portal-billing.js', 'portal-billing.css', 'portal-coaching-membership.js', 'portal-client-lifecycle.js',
      'portal-staff-access.js', 'portal-coaching.js', 'portal-coaching.css', 'portal-contact-details.js',
      'portal-work-desk.js', 'portal-wellness.js', 'portal-agreements.js', 'portal-starting-score.js',
    ]) {
      const prefix = name.endsWith('.js') ? 'src="' : 'href="';
      assert.equal(portal.split(prefix + name).length, 2, name);
      assert.ok(portal.includes(prefix + name + '?v=' + version + '"'), name);
      const asset = name.startsWith('/') ? name.slice(1) : 'portal/' + name;
      assert.deepEqual(fs.readFileSync(path.join(output, asset)), fs.readFileSync(asset), name);
    }
    for (const [file, scripts] of [
      ['pay/index.html', ['pay/payment', 'pay/nmi-card']],
      ['pay/subscription/index.html', ['pay/subscription/checkout', 'pay/nmi-card']],
      ['member/onboarding/index.html', ['member/onboarding/onboarding']],
      ['member/index.html', ['member/onboarding/onboarding']],
    ]) {
      const html = fs.readFileSync(path.join(output, file), 'utf8');
      for (const script of scripts) {
        assert.ok(html.includes('src="/' + script + '.js?v=' + version + '"'), file);
        assert.deepEqual(fs.readFileSync(path.join(output, script + '.js')), fs.readFileSync(script + '.js'), script);
      }
    }
    const runtime = fs.readFileSync(path.join(output, 'runtime-config.js'), 'utf8');
    assert.ok(runtime.includes(supabaseUrl));
    assert.match(runtime, /"managedBillingOnly":true/);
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
    ...sandbox,
    RVA_BILLING_NMI_SANDBOX_API_KEY: 'obsolete-credential',
    RVA_BILLING_NMI_SANDBOX_MERCHANT_ID: 'obsolete-account',
    RVA_NMI_SANDBOX_USD_PROCESSOR_ID: 'older-preview-processor',
    RVA_NMI_LIVE_API_KEY: 'not-a-real-secret',
    RESEND_API_KEY: 'other-context-key',
    REVITALIZED_EMAIL_FROM: 'other-context@example.invalid',
    RVA_BILLING_NMI_SANDBOX_APPROVED: 'true',
  };
  const bindings = settings => ({get: name => settings[name]});

  const acceptance = `https://deploy-preview-${scope.acceptance.review}--${scope.host}`;
  assert.throws(() => billingPreviewEnvironment(new Request(acceptance), context, bindings(values)));
  const acceptanceEnv = billingPreviewEnvironment(new Request(acceptance), context,
    bindings({...values, RVA_PAYMENTS_PREVIEW_ORIGINS:acceptance}));
  assert.deepEqual(paymentEnvironment(acceptanceEnv), {origin:acceptance,url:supabaseUrl});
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
    assert.equal(env.get('RVA_BILLING_NMI_SANDBOX_API_KEY'), undefined);
    assert.equal(env.get('RVA_BILLING_NMI_SANDBOX_MERCHANT_ID'), undefined);
    assert.equal(env.get('RESEND_API_KEY'), undefined);
    assert.equal(env.get('REVITALIZED_EMAIL_FROM'), undefined);
    assert.equal(env.get('RVA_NMI_SANDBOX_USD_PROCESSOR_ID'), undefined);
    for (const [name, value] of Object.entries(sandbox)) assert.equal(env.get(name), value, name);
  }

  for (const mismatch of [
    {RVA_BILLING_PREVIEW_REVIEW_ID: otherReview}, {RVA_BILLING_PREVIEW_RECIPIENTS: ''},
    {RVA_BILLING_PREVIEW_RECIPIENTS: '*@example.invalid'}, {RVA_PAYMENTS_MODE: 'live'},
    {RVA_PAYMENT_GATEWAY: 'authorize_net'}, {RVA_PAYMENTS_PREVIEW_ORIGINS: immutable},
    {RVA_BILLING_PREVIEW_SUPABASE_URL: previousSupabaseUrl}, {RVA_BILLING_PREVIEW_SUPABASE_URL: ''},
    {RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY: ''}, {RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY: ''},
    {RVA_BILLING_NMI_SANDBOX_APPROVED: ''}, {RVA_BILLING_NMI_SANDBOX_APPROVED: 'false'},
    {RVA_NMI_SANDBOX_MERCHANT_ID: 'different'},
  ]) assert.throws(() => billingPreviewEnvironment(new Request(alias), context, bindings({...values, ...mismatch})));

  const published = {...context, deploy: {...context.deploy, published: true}};
  assert.throws(() => billingPreviewEnvironment(new Request(alias), published, bindings(values)));
  assert.throws(() => billingPreviewEnvironment(new Request('https://revitalizedacademy.com'), context, bindings(values)));

  const disabled = bindings({...values, RVA_PAYMENTS_ENABLED: 'false'});
  assert.throws(() => billingPreviewEnvironment(new Request(alias), context, disabled));
  assert.throws(() => billingPreviewEnvironment(new Request(alias), context, disabled, {allowUnboundSandbox: true}));
  for (const mismatch of [{RVA_BILLING_NMI_SANDBOX_APPROVED: ''}, {RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: ' '}]) {
    const unbound = bindings({...values, ...mismatch});
    const unboundEnv = billingPreviewEnvironment(new Request(alias), context, unbound, {allowUnboundSandbox: true});
    for (const name of Object.keys(sandbox)) assert.equal(unboundEnv.get(name), undefined, name);
  }
  const email = billingPreviewEnvironment(new Request(alias), context, bindings({
    ...values,
    RVA_BILLING_PREVIEW_RESEND_API_KEY: 'preview-only-key',
    RVA_BILLING_PREVIEW_RESEND_FROM: 'preview@example.invalid',
  }));
  assert.equal(email.get('RESEND_API_KEY'), 'preview-only-key');
  assert.equal(email.get('REVITALIZED_EMAIL_FROM'), 'preview@example.invalid');
});

test('only the #350 alias pins CAD after complete merchant validation, independently of USD approval', async () => {
  const {billingPreviewEnvironment} = await import('../netlify/nmi-billing-preview-functions/_shared/environment.mts');
  const context = {site: {id: scope.siteId}, deploy: {context: 'deploy-preview', id: deployId, published: false}};
  const acceptance = `https://deploy-preview-${scope.acceptance.review}--${scope.host}`;
  const cad = 'RVA_NMI_SANDBOX_CAD_PROCESSOR_ID';
  const usd = 'RVA_NMI_SANDBOX_USD_PROCESSOR_ID';
  function runtime(origin, overrides = {}, offline = false) {
    const values = {
      ...dedicatedDatabase, ...sandbox,
      RVA_BILLING_PREVIEW_REVIEW_ID: review, RVA_BILLING_PREVIEW_RECIPIENTS: recipient,
      RVA_PAYMENTS_PREVIEW_ORIGINS: [alias, acceptance].join(','),
      RVA_PAYMENTS_MODE: 'sandbox', RVA_PAYMENTS_ENABLED: 'true', RVA_PAYMENT_GATEWAY: 'nmi',
      RVA_BILLING_NMI_SANDBOX_APPROVED: 'true', ...overrides,
    };
    return billingPreviewEnvironment(new Request(origin), context, {get: key => values[key]},
      {allowUnboundSandbox: offline});
  }
  assert.equal(scope.acceptance.cadProcessor, 'ccprocessora');
  for (const approval of [undefined, 'false', 'true']) {
    const values = {RVA_BILLING_NMI_SANDBOX_USD_APPROVED: approval, [cad]: 'other-review'};
    const env = runtime(acceptance, values);
    assert.equal(env.get(cad), 'ccprocessora');
    assert.equal(env.get(usd), approval === 'true' ? 'ccprocessora' : undefined);
    assert.equal(runtime(alias, values).get(cad), 'other-review');
    assert.equal(runtime(immutable, {...values, DEPLOY_PRIME_URL: acceptance}).get(cad), 'other-review');
  }
  for (const missing of [...Object.keys(sandbox), 'RVA_BILLING_NMI_SANDBOX_APPROVED']) {
    const values = {RVA_BILLING_NMI_SANDBOX_USD_APPROVED: 'true', [missing]: undefined};
    assert.throws(() => runtime(acceptance, values), /sandbox is unavailable/);
    const unbound = runtime(acceptance, values, true);
    assert.equal(unbound.get(cad), undefined);
    assert.equal(unbound.get(usd), undefined);
  }
  assert.throws(() => runtime(acceptance, {[cad]: '   '}), /sandbox is unavailable/);
  assert.throws(() => runtime(acceptance, {RVA_NMI_SANDBOX_MERCHANT_ID: 'other'}), /sandbox is unavailable/);
});

test('acceptance checkout and webhook use one complete sandbox binding and fail closed before any network call', async t => {
  const {default: payments} = await import('../netlify/nmi-billing-preview-functions/payments.mts');
  const {default: webhook} = await import('../netlify/nmi-billing-preview-functions/nmi-payment-webhook.mts');
  const context = {site: {id: scope.siteId}, deploy: {context: 'deploy-preview', id: deployId, published: false}};
  const origin = `https://deploy-preview-${scope.acceptance.review}--${scope.host}`;
  const runtime = {
    ...dedicatedDatabase, ...sandbox,
    RVA_BILLING_PREVIEW_REVIEW_ID: review,
    RVA_BILLING_PREVIEW_RECIPIENTS: recipient,
    RVA_PAYMENTS_PREVIEW_ORIGINS: origin,
    RVA_PAYMENTS_MODE: 'sandbox', RVA_PAYMENTS_ENABLED: 'true', RVA_PAYMENT_GATEWAY: 'nmi',
    RVA_BILLING_NMI_SANDBOX_APPROVED: 'true',
  };
  const prior = globalThis.Netlify;
  t.after(() => { globalThis.Netlify = prior; });
  const transport = t.mock.method(globalThis, 'fetch', async () => { throw Error('Unexpected network request'); });
  async function check(overrides, expected) {
    const values = {...runtime, ...overrides};
    globalThis.Netlify = {env: {get: name => values[name]}};
    const get = action => new Request(origin + '/api/payments/' + action);
    assert.deepEqual([
      (await payments(get('summary'), context)).status,
      (await payments(get('staff-invoice-list'), context)).status,
      (await webhook(get('nmi-webhook'), context)).status,
    ], expected, Object.keys(overrides).join(', '));
  }
  // These GETs reach only method checks. Invoice bookkeeping can run without NMI.
  await check({}, [403, 403, 405]);
  await check({RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY: undefined,
    RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: 'unrelated-preview'}, [503, 503, 503]);
  const legacy = Object.fromEntries(Object.entries(sandbox).map(([name, value]) =>
    [name.replace('RVA_NMI_', 'RVA_BILLING_NMI_'), value]));
  const missing = Object.fromEntries(Object.keys(sandbox).map(name => [name, undefined]));
  await check({...legacy, ...missing}, [503, 403, 503]);
  for (const name of Object.keys(sandbox)) {
    await check({...legacy, [name]: '  '}, [503, 403, 503]);
  }
  await check({...legacy, RVA_NMI_SANDBOX_MERCHANT_ID: 'different'}, [503, 403, 503]);
  await check({RVA_BILLING_NMI_SANDBOX_APPROVED: undefined, RVA_NMI_SANDBOX_APPROVED: 'true'}, [503, 403, 503]);
  assert.equal(transport.mock.callCount(), 0);
});

test('acceptance webhook forwards only a signed CAD 1.00 TEST authorization to the hold RPC', async t => {
  const {createHmac, randomUUID} = require('node:crypto');
  const {default: webhook, config} = await import('../netlify/nmi-billing-preview-functions/nmi-payment-webhook.mts');
  const origin = `https://deploy-preview-${scope.acceptance.review}--${scope.host}`;
  const context = {site: {id: scope.siteId}, deploy: {context: 'deploy-preview', id: deployId, published: false}};
  const values = {
    ...dedicatedDatabase, ...sandbox, RVA_BILLING_PREVIEW_REVIEW_ID: review,
    RVA_BILLING_PREVIEW_RECIPIENTS: recipient, RVA_PAYMENTS_PREVIEW_ORIGINS: origin,
    RVA_PAYMENTS_MODE: 'sandbox', RVA_PAYMENTS_ENABLED: 'true', RVA_PAYMENT_GATEWAY: 'nmi',
    RVA_BILLING_NMI_SANDBOX_APPROVED: 'true',
  };
  const prior = globalThis.Netlify;
  t.after(() => { globalThis.Netlify = prior; });
  globalThis.Netlify = {env: {get: name => values[name]}};
  const transport = t.mock.method(globalThis, 'fetch', async () => Response.json({matched: true}));
  const check = await webhook(new Request(origin + config.path), context);
  assert.equal(check.status, 405);
  assert.equal(check.headers.get('x-rva-preview-deploy'), deployId);
  assert.equal(check.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await check.json(), {});
  assert.equal(transport.mock.callCount(), 0);
  const hold = randomUUID();
  const action = {action_type: 'auth', amount: '1.00', response_code: '100'};
  const event = {event_id: randomUUID(), event_type: 'transaction.auth.success', event_body: {
    order_id: 'rva_hold_' + hold, transaction_type: 'cc', transaction_id: '456789', currency: 'CAD',
    features: {is_test_mode: true}, action,
  }};
  function post(changes, tamper = false) {
    const body = JSON.stringify({...event, event_body: {...event.event_body, ...changes}});
    const signature = createHmac('sha256', sandbox.RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY)
      .update('nonce.' + body).digest('hex');
    return webhook(new Request(origin + config.path, {
      method: 'POST', body: tamper ? body + ' ' : body, headers: {'webhook-signature': 't=nonce,s=' + signature},
    }), context);
  }
  const invalid = await post({}, true);
  assert.equal(invalid.status, 401);
  assert.equal(invalid.headers.has('x-rva-preview-deploy'), false);
  // Even a correctly signed payload can be acknowledged without matching a hold.
  for (const changes of [{action: {...action, amount: '1.01'}}, {currency: 'USD'}, {features: {is_test_mode: false}}]) {
    assert.equal((await post(changes)).status, 200);
  }
  assert.equal(transport.mock.callCount(), 0);
  assert.equal((await post({})).status, 200);
  assert.equal(transport.mock.callCount(), 1);
  const [url, options] = transport.mock.calls[0].arguments;
  assert.equal(url, supabaseUrl + '/rest/v1/rpc/billing_test_hold_command');
  assert.deepEqual(JSON.parse(options.body), {p_action: 'event', p_data: {
    hold_id: hold, event_id: event.event_id, transaction_id: event.event_body.transaction_id,
    operation: 'auth', status: 'success', currency: 'CAD', amount_cents: 100, provider_mode: 'sandbox',
  }});
});

test('unbound preview accepts authorized invoice bookkeeping and plan assignment without contacting the gateway', async t => {
  const {default: payments} = await import('../netlify/nmi-billing-preview-functions/payments.mts');
  const {default: subscriptions} = await import('../netlify/nmi-billing-preview-functions/billing-subscriptions.mts');
  const {default: webhook} = await import('../netlify/nmi-billing-preview-functions/nmi-payment-webhook.mts');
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
      const authorization = new Headers(options.headers).get('authorization');
      return Response.json({id: authorization === 'Bearer david' ? david : coach, email_confirmed_at: '2026-12-14'});
    }
    assert.equal(options.headers.apikey, dedicatedDatabase.RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY);
    assert.equal(options.headers.Authorization, undefined);
    const body = JSON.parse(options.body);
    if (url.endsWith('/nmi_billing_subscription_command')) {
      assert.equal(body.p_action, 'staff_assign');
      assert.equal(body.p_data.provider_mode, 'sandbox');
      assert.deepEqual(body.p_data.sandbox_recipients, [recipient]);
      assert.match(body.p_data.token_hash, /^[0-9a-f]{64}$/);
      if (body.p_data.actor_id !== david) return Response.json({message: 'permission_denied'}, {status: 403});
      return Response.json({status: 'pending_setup'});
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

  const assign = '/api/billing-subscriptions/staff-assign';
  const plan = {membership_id: '33333333-3333-4333-8333-333333333333', billing_plan_id: '44444444-4444-4444-8444-444444444444'};
  const assigned = await subscriptions(request(assign, plan), context);
  assert.equal(assigned.status, 200);
  const link = await assigned.json();
  assert.equal(link.subscription.status, 'pending_setup');
  assert.match(link.url, /^https:\/\/deploy-preview-336--revitalizedacademy\.netlify\.app\/pay\/subscription\/#[-\w]{43}$/);
  assert.equal((await subscriptions(request(assign, plan, 'coach'), context)).status, 403);

  const priorCalls = calls.length;
  for (const [handler, path] of [
    [payments, '/api/payments/staff-invoice-send'], [payments, '/api/payments/complete'],
    [payments, '/api/payments/staff-nmi-reverse'], [subscriptions, '/api/billing-subscriptions/staff-charge-due'],
    [subscriptions, '/api/billing-subscriptions/staff-refund'],
    [webhook, '/api/payments/nmi-webhook'],
  ]) assert.equal((await handler(request(path), context)).status, 503);
  assert.equal(calls.length, priorCalls);
});

test('acceptance preview stops at a denied reversal context before claim, gateway or outcome', async t => {
  const {default: subscriptions} = await import('../netlify/nmi-billing-preview-functions/billing-subscriptions.mts');
  const {default: payments} = await import('../netlify/nmi-billing-preview-functions/payments.mts');
  const origin = `https://deploy-preview-${scope.acceptance.review}--${scope.host}`;
  const context = {site: {id: scope.siteId}, deploy: {context: 'deploy-preview', id: deployId, published: false}};
  const runtime = {
    ...dedicatedDatabase, ...sandbox,
    RVA_BILLING_PREVIEW_REVIEW_ID: review,
    RVA_BILLING_PREVIEW_RECIPIENTS: recipient,
    RVA_PAYMENTS_PREVIEW_ORIGINS: origin,
    RVA_PAYMENTS_MODE: 'sandbox', RVA_PAYMENTS_ENABLED: 'true', RVA_PAYMENT_GATEWAY: 'nmi',
    RVA_BILLING_NMI_SANDBOX_APPROVED: 'true',
  };
  const prior = globalThis.Netlify;
  globalThis.Netlify = {env: {get: name => runtime[name]}};
  t.after(() => { globalThis.Netlify = prior; });

  const actor = '11111111-1111-4111-8111-111111111111';
  const original = {attempt_id: '44444444-4444-4444-8444-444444444444', reason: 'Synthetic original'};
  for (const [handler, route, rpc, action, input] of [
    [subscriptions, 'billing-subscriptions/staff-refund', 'nmi_billing_subscription_command', 'staff_refund_context', {
      contact_id: '22222222-2222-4222-8222-222222222222', subscription_id: '33333333-3333-4333-8333-333333333333',
    }],
    [payments, 'payments/staff-nmi-reverse', 'nmi_payment_command', 'reversal_context', {purpose: 'refund'}],
    [payments, 'payments/staff-nmi-reverse', 'nmi_payment_command', 'reversal_context', {purpose: 'void'}],
  ]) {
    await t.test(input.purpose || 'managed refund', async subtest => {
      const authUrl = supabaseUrl + '/auth/v1/user';
      const rpcUrl = supabaseUrl + '/rest/v1/rpc/' + rpc;
      const transport = subtest.mock.method(globalThis, 'fetch', async url => {
        if (url === authUrl) return Response.json({id: actor, email_confirmed_at: '2026-12-14'});
        if (url === rpcUrl) return Response.json({message: 'reversal_not_available'}, {status: 403});
        throw Error('Unexpected network request');
      });
      const body = {...original, ...input};
      const response = await handler(new Request(origin + '/api/' + route, {
        method: 'POST', headers: {origin, authorization: 'Bearer fixture'}, body: JSON.stringify(body),
      }), context);
      assert.equal(response.status, 403);
      assert.deepEqual(await response.json(), {error: 'reversal_not_available'});
      const calls = transport.mock.calls.map(call => call.arguments);
      assert.deepEqual(calls.map(([url]) => url), [authUrl, rpcUrl]);
      const {p_action, p_data} = JSON.parse(calls[1][1].body);
      assert.equal(p_action, action);
      assert.deepEqual(p_data, {...body, actor_id: actor, provider_mode: 'sandbox',
        ...(handler === subscriptions && {sandbox_recipients: [recipient]})});
    });
  }
});

test('subscription checkout and staff refund route the original full charge through sandbox NMI and record both outcomes', async t => {
  const {default: subscriptions} = await import('../netlify/nmi-billing-preview-functions/billing-subscriptions.mts');
  const context = {site: {id: scope.siteId}, deploy: {context: 'deploy-preview', id: deployId, published: false}};
  const actor = '11111111-1111-4111-8111-111111111111';
  const contact = '22222222-2222-4222-8222-222222222222';
  const subscription = '33333333-3333-4333-8333-333333333333';
  const attemptId = '44444444-4444-4444-8444-444444444444';
  const amount = 9900;
  const runtime = {
    ...dedicatedDatabase,
    RVA_BILLING_PREVIEW_REVIEW_ID: review,
    RVA_BILLING_PREVIEW_RECIPIENTS: recipient,
    RVA_PAYMENTS_PREVIEW_ORIGINS: alias,
    RVA_PAYMENTS_MODE: 'sandbox',
    RVA_PAYMENTS_ENABLED: 'true',
    RVA_PAYMENT_GATEWAY: 'nmi',
    ...sandbox,
    RVA_BILLING_NMI_SANDBOX_APPROVED: 'true',
  };
  const prior = globalThis.Netlify;
  globalThis.Netlify = {env: {get: name => runtime[name]}};
  t.after(() => { globalThis.Netlify = prior; });
  t.mock.method(console, 'info', () => {});

  const recorded = [];
  const transactions = [];
  const claim = {amount_cents: amount, currency: 'CAD', provider_mode: 'sandbox'};
  let refundClaims = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === supabaseUrl + '/auth/v1/user') {
      return Response.json({id: actor, email_confirmed_at: '2026-12-14'});
    }
    if (url === supabaseUrl + '/rest/v1/rpc/nmi_billing_subscription_command') {
      const {p_action: action, p_data: data} = JSON.parse(options.body);
      assert.equal(data.provider_mode, 'sandbox');
      if (action === 'token_claim') {
        assert.equal(data.recurring_consent, true);
        assert.equal(data.consent_cents, amount);
        return Response.json({attempt: {...claim, reference: 'subscription-sale'}, payer_email: recipient, region: 'ON'});
      }
      if (action === 'summary') return Response.json({status: 'active'});
      assert.ok(['staff_refund_context', 'staff_refund_claim'].includes(action));
      assert.equal(data.actor_id, actor);
      assert.equal(data.subscription_id, subscription);
      assert.equal(data.attempt_id, attemptId);
      assert.equal(data.reason, 'Requested refund');
      if (data.contact_id !== contact) return Response.json({message: 'permission_denied'}, {status: 403});
      if (action === 'staff_refund_context') return Response.json({payer_email: recipient});
      refundClaims++;
      return Response.json({...claim, reference: 'subscription-refund', original_transaction_id: '12345'});
    }
    if (url === supabaseUrl + '/rest/v1/rpc/nmi_payment_command') {
      const body = JSON.parse(options.body);
      assert.equal(body.p_action, 'outcome');
      recorded.push(body.p_data);
      return Response.json({status: 'succeeded'});
    }
    if (url === 'https://sandbox.nmi.com/api/query.php') {
      const id = options.body.get('transaction_id');
      const sale = id === '12345';
      return new Response(queryXml({id, operation: sale ? 'sale' : 'refund', order: 'subscription-sale', amount: '99.00'}));
    }
    assert.equal(url, 'https://sandbox.nmi.com/api/transact.php');
    const type = options.body.get('type');
    assert.ok(['sale', 'refund'].includes(type));
    assert.equal(options.body.get('amount'), '99.00');
    if (type === 'refund') assert.equal(options.body.get('transactionid'), '12345');
    transactions.push(type);
    const id = type === 'sale' ? '12345' : '67890';
    return new Response(`response=1&response_code=100&type=${type}&transactionid=${id}`);
  });

  const request = (action, body, authorization) => new Request(alias + '/api/billing-subscriptions/' + action, {
    method: 'POST', headers: {origin: alias, ...(authorization && {authorization})}, body: JSON.stringify(body),
  });
  const sale = await subscriptions(request('complete', {
    token: 't'.repeat(43), payment_token: 'fixture-payment-token', recurring_consent: true,
    consent_cents: amount, consent_interval_months: 1,
  }), context);
  assert.equal(sale.status, 200);
  assert.equal((await sale.json()).payment_outcome, 'succeeded');

  const input = {contact_id: contact, subscription_id: subscription, attempt_id: attemptId, reason: 'Requested refund', amount_cents: 1};
  assert.equal((await subscriptions(request('staff-refund', input), context)).status, 401);
  const wrongContact = {...input, contact_id: '55555555-5555-4555-8555-555555555555'};
  assert.equal((await subscriptions(request('staff-refund', wrongContact, 'Bearer fixture'), context)).status, 403);
  assert.equal(refundClaims, 0);
  const refund = await subscriptions(request('staff-refund', input, 'Bearer fixture'), context);
  assert.equal(refund.status, 200);
  assert.deepEqual(await refund.json(), {status: 'succeeded', reason_category: null});
  assert.equal(refundClaims, 1);
  assert.deepEqual(transactions, ['sale', 'refund']);
  assert.deepEqual(recorded.map(({status, amount_cents, provider_transaction_id}) => [status, amount_cents, provider_transaction_id]), [
    ['paid', amount, '12345'], ['refunded', amount, '67890'],
  ]);
});

function queryXml({operation = 'refund', id = '1234', currency = 'CAD', order = 'local-order', success = '1',
  amount = '89.00', condition = 'complete', extra = '', code = '100', linked = operation === 'refund'} = {}) {
  return `<nm_response><transaction><transaction_id>${id}</transaction_id><currency>${currency}</currency>
    <order_id>${order}</order_id><condition>${condition}</condition><action><action_type>${operation}</action_type>
    <amount>${amount}</amount><success>${success}</success><response_code>${code}</response_code></action>
    ${linked ? '<original_transaction_id>9876</original_transaction_id>' : ''}${extra}</transaction></nm_response>`;
}

test('CAD hold evidence matches the selected alias or numeric ID without changing unpinned #336 checks', async () => {
  const {queryCondition} = await import('../netlify/nmi-billing-preview-functions/_shared/sandbox-transport.mts');
  const base = {operation:'auth', transactionId:'1234', order:'local-order', amount:'1.00', original:null};
  const xml = extra => queryXml({operation:'auth', condition:'pendingcapture', amount:'1.00', extra});
  assert.equal(queryCondition(xml(''), base), 'pendingcapture');
  const tag = value => `<processor_id>${value}</processor_id>`;
  for (const [processorId, id, mismatch] of [['ccprocessora', '8548094', '8548095'], ['ccprocessorb', '8548095', '8548094']]) {
    const expected = {...base, processorId};
    assert.equal(queryCondition(xml(tag(id)), expected), 'pendingcapture');
    assert.equal(queryCondition(xml(tag(processorId)), expected), 'pendingcapture');
    assert.equal(queryCondition(xml(tag(mismatch)), expected), null);
    assert.equal(queryCondition(xml(''), expected), null);
    assert.throws(() => queryCondition(xml(tag(id) + tag(processorId)), expected), /Ambiguous/);
    assert.throws(() => queryCondition(xml(tag(id)).replace('<transaction>', `<transaction processor_id="${mismatch}">`), expected), /Ambiguous/);
  }
  assert.equal(queryCondition(xml(tag('other')), {...base, processorId:'other'}), null);
});

test('preview transport denies destinations outside the sandbox and verifies NMI outcomes on the sandbox query endpoint', async t => {
  const {billingSandboxFetch, sandboxNmiEvidence} = await import('../netlify/nmi-billing-preview-functions/_shared/sandbox-transport.mts');
  const calls = [];
  const fakeTransport = async (url, options) => {
    calls.push({url, redirect: options.redirect});
    if (url.endsWith('/transact.php')) return new Response('response=1&response_code=100&type=refund&transactionid=1234');
    assert.equal(options.body.get('transaction_id'), '1234');
    return new Response(queryXml({amount: '-89.00'}));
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
    body: new URLSearchParams({type: 'refund', amount: '89.00', transactionid: '9876', security_key: 'sensitive-fixture'}),
  });
  await proof.verify();
  assert.deepEqual(calls, [
    {url: 'https://sandbox.nmi.com/api/transact.php', redirect: 'error'},
    {url: 'https://sandbox.nmi.com/api/query.php', redirect: 'error'},
  ]);
  const evidence = info.mock.calls.map(({arguments: [label, record]}) => [label, JSON.parse(record)]);
  assert.deepEqual(evidence, [
    ['NMI sandbox outcome', {operation: 'refund', approved: true}],
    ['NMI sandbox query', {operation: 'refund', confirmed: true, condition: 'complete'}],
  ]);
});

test('only a single matching successful query action can confirm the sandbox state without disclosing references', async t => {
  const {sandboxNmiEvidence} = await import('../netlify/nmi-billing-preview-functions/_shared/sandbox-transport.mts');
  const info = t.mock.method(console, 'info', () => {});
  for (const [operation, xml, expected] of [
    ['sale', queryXml({operation: 'sale', condition: 'pendingsettlement'}), 'pendingsettlement'],
    ['sale', queryXml({operation: 'sale', order: 'unrelated'}), null],
    ['sale', queryXml({operation: 'sale', extra: '<action><action_type>refund</action_type><success>1</success></action>'}), null],
    ['refund', queryXml({id: '4567'}), null],
    ['refund', queryXml({currency: 'USD'}), null],
    ['refund', queryXml({operation: 'sale'}), null],
    ['refund', queryXml({success: '0'}), null],
    ['refund', queryXml({code: '300'}), null],
    ['refund', queryXml({condition: 'failed'}), null],
    ['refund', queryXml({amount: '88.99'}), null],
    ['refund', queryXml({linked: false, extra: '<original_transaction_id>654321</original_transaction_id>'}), null],
    ['refund', queryXml({extra: '<transaction_id>1234</transaction_id>'}), null],
    ['refund', queryXml({extra: '<action><action_type>refund</action_type><success>1</success></action>'}), null],
    ['refund', queryXml({extra: '<error_response>sensitive-fixture</error_response>'}), null],
    ['refund', queryXml({extra: '</transaction><transaction><transaction_id>1234</transaction_id>'}), null],
    ['refund', '<nm_response><transaction_id>1234</transaction_id><currency>CAD</currency></nm_response>', null],
    ['refund', '<not-xml', null],
    ['refund', null, null],
    ['void', queryXml({operation: 'void', condition: 'complete'}), null],
    ['refund', queryXml({linked: false}), null],
    ['refund', queryXml(), 'complete'],
    ['void', queryXml({operation: 'void', condition: 'canceled'}), null],
    ['void', queryXml({operation: 'void', condition: 'canceled', extra: '<original_transaction_id>9876</original_transaction_id>'}), 'canceled'],
    ['void', queryXml({operation: 'void', condition: 'canceled', extra: '<original_transaction_id>1111</original_transaction_id>'}), null],
  ]) {
    const proof = sandboxNmiEvidence(async url => {
      if (url.endsWith('/transact.php')) {
        return new Response(`response=1&response_code=100&type=${operation}&transactionid=1234&responsetext=private-message`);
      }
      if (!xml) throw Error('sensitive-fixture');
      return new Response(xml);
    });
    await proof.fetcher('https://sandbox.nmi.com/api/transact.php', {
      method: 'POST',
      body: new URLSearchParams({type: operation, security_key: 'sensitive-fixture',
        ...(operation === 'sale' ? {orderid: 'local-order', currency: 'CAD'} : {transactionid: '9876'}),
        ...(operation === 'void' ? {} : {amount: '89.00'})}),
    });
    await proof.verify();
    await proof.verify();
    const evidence = info.mock.calls.map(({arguments: [label, record]}) => [label, JSON.parse(record)]);
    assert.deepEqual(evidence, [
      ['NMI sandbox outcome', {operation, approved: true}],
      ['NMI sandbox query', {operation, confirmed: expected !== null, condition: expected}],
    ]);
    info.mock.resetCalls();
  }
});

test('failed or ambiguous sandbox responses are never queried or logged verbatim', async t => {
  const {sandboxNmiEvidence} = await import('../netlify/nmi-billing-preview-functions/_shared/sandbox-transport.mts');
  const info = t.mock.method(console, 'info', () => {});
  for (const reply of ['response=2&response_code=200', 'response=1&response_code=100&transactionid=9876']) {
    const calls = [];
    const proof = sandboxNmiEvidence(async url => {
      calls.push(url);
      return new Response(reply + '&type=void&transactionid=1234&responsetext=private-message');
    });
    await proof.fetcher('https://sandbox.nmi.com/api/transact.php', {
      method: 'POST', body: new URLSearchParams({type: 'void', security_key: 'sensitive-fixture', transactionid: '1234'}),
    });
    await proof.verify();
    assert.equal(calls.length, 1);
    assert.deepEqual(info.mock.calls.map(call => call.arguments), [
      ['NMI sandbox outcome', JSON.stringify({operation: 'void', approved: false})],
    ]);
    info.mock.resetCalls();
  }
});

test('only #350 can issue the scoped Ontario TEST USD link, using the verified actor and server price', async t => {
  const {default: handler, config} = await import('../netlify/nmi-billing-preview-functions/staff-test-usd.mts');
  const {default: payments} = await import('../netlify/nmi-billing-preview-functions/payments.mts');
  const context = {site: {id: scope.siteId}, deploy: {context: 'deploy-preview', id: deployId, published: false}};
  const origin = `https://deploy-preview-${scope.acceptance.review}--${scope.host}`;
  const values = {
    ...dedicatedDatabase, ...sandbox,
    RVA_BILLING_PREVIEW_REVIEW_ID: review, RVA_BILLING_PREVIEW_RECIPIENTS: recipient,
    RVA_PAYMENTS_PREVIEW_ORIGINS: origin + ',' + alias,
    RVA_PAYMENTS_MODE: 'sandbox', RVA_PAYMENTS_ENABLED: 'true', RVA_PAYMENT_GATEWAY: 'nmi',
    RVA_BILLING_NMI_SANDBOX_APPROVED: 'true', RVA_NMI_SANDBOX_USD_PROCESSOR_ID: 'usd-test-processor',
  };
  const prior = globalThis.Netlify;
  t.after(() => { globalThis.Netlify = prior; });
  globalThis.Netlify = {env: {get: name => values[name]}};
  const actor = '11111111-1111-4111-8111-111111111111';
  const contact_id = '22222222-2222-4222-8222-222222222222';
  const nonce = '33333333-3333-4333-8333-333333333333';
  const data = {mode: 'sandbox', contact_id, nonce, test_case: 'refund'};
  const post = (host, body, auth = true, path = config.path) => new Request(host + path, {
    method: 'POST', headers: {origin: host, ...(auth ? {authorization: 'Bearer fixture'} : {})},
    body: JSON.stringify(body),
  });
  const calls = [];
  let tokenHash;
  const info = t.mock.method(console, 'info', () => {});
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(url);
    if (url === supabaseUrl + '/auth/v1/user') return Response.json({id: actor, email_confirmed_at: '2026-12-18'});
    if (url === 'https://sandbox.nmi.com/api/transact.php') {
      assert.equal(options.body.get('currency'), 'USD');
      assert.equal(options.body.get('amount'), '89.00');
      assert.equal(options.body.get('processor_id'), 'ccprocessora');
      assert.equal(options.body.get('country'), 'CA');
      assert.equal(options.body.get('type'), 'sale');
      assert.equal(options.body.get('customer_vault'), null);
      return new Response('response=1&response_code=100&type=sale&transactionid=1234');
    }
    if (url === 'https://sandbox.nmi.com/api/query.php') {
      return new Response(queryXml({operation: 'sale', currency: 'USD', amount: '89.00', extra: '<processor_id>8548094</processor_id>'}));
    }
    assert.ok(url.startsWith(supabaseUrl + '/rest/v1/rpc/'));
    const {p_data, p_action} = JSON.parse(options.body);
    if (url.endsWith('/billing_test_usd_link')) {
      assert.deepEqual(p_data, {
        actor_id: actor, contact_id, nonce, test_case: 'refund', token_hash: p_data.token_hash, provider_mode: 'sandbox', sandbox_recipients: [recipient],
      });
      assert.match(p_data.token_hash, /^[0-9a-f]{64}$/);
      tokenHash = p_data.token_hash;
      return Response.json({provider_mode: 'sandbox', currency: 'USD', amount_cents: 8900, test_case: 'refund'});
    }
    if (p_action === 'outcome') {
      assert.equal(p_data.currency, 'USD');
      assert.equal(p_data.provider_transaction_id, '1234');
      return Response.json({status: 'succeeded'});
    }
    assert.equal(p_data.token_hash, tokenHash);
    if (p_action === 'summary') return Response.json({product: 'custom', currency: 'USD', merchant_route: 'US_NMI'});
    assert.ok(['claim', 'context'].includes(p_action));
    const terms = {currency: 'USD', amount_cents: 8900, provider_mode: 'sandbox'};
    return Response.json({...terms, product: 'custom', plan: 'one_time', country: 'CA', payer_email: recipient,
      attempt: {...terms, reference: 'local-order'}});
  });
  assert.equal((await handler(post(origin, data), context)).status, 503);
  values.RVA_BILLING_NMI_SANDBOX_USD_APPROVED = 'true';
  const {billingPreviewEnvironment, testUsdProcessorAlias} = await import('../netlify/nmi-billing-preview-functions/_shared/environment.mts');
  assert.equal(scope.acceptance.usdProcessor, 'ccprocessora');
  for (const [mapping, expected] of [['ccprocessora','ccprocessora'], ['8548094','ccprocessora'], ['ccprocessorb','ccprocessorb'],
    ['8548095','ccprocessorb'], ['unexpected',undefined], ['',undefined], [undefined,undefined]]) {
    assert.equal(testUsdProcessorAlias(mapping), expected);
    values.RVA_NMI_SANDBOX_USD_PROCESSOR_ID = mapping;
    const binding = billingPreviewEnvironment(post(origin, data), context, globalThis.Netlify.env);
    assert.equal(binding.get('RVA_NMI_SANDBOX_USD_PROCESSOR_ID'), 'ccprocessora');
    assert.equal((await handler(post(origin, data, false), context)).status, 401);
  }
  values.RVA_BILLING_NMI_SANDBOX_USD_APPROVED = 'false';
  assert.equal((await handler(post(origin, data), context)).status, 503);
  delete values.RVA_BILLING_NMI_SANDBOX_USD_APPROVED;
  assert.equal((await handler(post(origin, data), context)).status, 503);
  values.RVA_BILLING_NMI_SANDBOX_USD_APPROVED = 'true';
  for (const host of [alias, immutable]) assert.equal((await handler(post(host, data), context)).status, 503);
  for (const key of ['RVA_NMI_SANDBOX_CAD_PROCESSOR_ID',
    'RVA_NMI_SANDBOX_MERCHANT_ID', 'RVA_BILLING_NMI_SANDBOX_APPROVED']) {
    const previous = values[key];
    delete values[key];
    assert.equal((await handler(post(origin, data), context)).status, 503, key);
    values[key] = previous;
  }
  const crossOrigin = post(origin, data);
  crossOrigin.headers.set('origin', alias);
  assert.equal((await handler(crossOrigin, context)).status, 403);
  assert.equal((await handler(post(origin, data), {...context, deploy: {...context.deploy, published:true}})).status, 503);
  assert.equal((await handler(post(origin, data, false), context)).status, 401);
  for (const override of [{test_case: 'retry'}, {test_case: undefined}, {mode: 'live'}, {processor_id: 'override'}, {amount_cents: 1}, {actor_id: actor}]) {
    assert.equal((await handler(post(origin, {...data, ...override}), context)).status, 400);
  }
  assert.deepEqual(calls, []);
  const issued = await handler(post(origin, data), context);
  assert.equal(issued.status, 200);
  assert.equal(issued.headers.get('cache-control'), 'no-store');
  const link = await issued.json();
  assert.equal(link.amount_cents, 8900);
  assert.equal(link.checkout, 'test');
  assert.equal(new URL(link.url).origin, origin);
  const token = link.url.split('/').at(-1);
  const complete = body => payments(post(origin, {token, ...body}, false, '/api/payments/complete'), context);
  assert.equal((await complete({payment_token: 'offline-token'})).status, 400);
  const sale = await complete({consent: true, payment_token: 'offline-token'});
  assert.equal((await sale.json()).payment_outcome, 'succeeded');
  assert.equal(calls.filter(url => url.endsWith('transact.php')).length, 1);
  assert.deepEqual(JSON.parse(info.mock.calls.at(-1).arguments[1]), {operation:'sale', confirmed:true, condition:'complete'});
  const {queryCondition} = await import('../netlify/nmi-billing-preview-functions/_shared/sandbox-transport.mts');
  assert.equal(queryCondition(queryXml({operation:'sale'}), {
    operation:'sale', transactionId:'1234', currency:'USD', order:'local-order', amount:'89.00', original:null,
  }), null);
});

test('acceptance checkout isolates TEST card fields from the sandbox transaction host', t => {
  const {review, branch, testFieldsKeySha256} = scope.acceptance;
  const origin = 'https://deploy-preview-' + review + '--' + scope.host;
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-test-fields-'));
  t.after(() => fs.rmSync(output, {recursive: true, force: true}));
  build({...buildEnvironment, REVIEW_ID:review, HEAD:branch, DEPLOY_PRIME_URL:origin}, output);
  const read = name => fs.readFileSync(path.join(output, name), 'utf8');
  const [global, payment] = read('_headers').split('/pay/*');
  assert.ok(global.includes('https://sandbox.nmi.com') && !global.includes('secure.nmi.com'));
  assert.ok(!payment.includes('sandbox.nmi.com'));
  for (const key of ['script-src', 'frame-src', 'connect-src']) {
    assert.match(payment, new RegExp(key + '[^;\\n]*https://secure\\.nmi\\.com(?:[;\\s]|$)'));
  }
  const cfg = JSON.parse(read('runtime-config.js').split(' = ')[1].trim().slice(0, -1));
  assert.equal(cfg.appOrigin, origin);
  assert.equal(cfg.testFieldsKeySha256, testFieldsKeySha256);
  assert.match(cfg.testFieldsKeySha256, /^[a-f0-9]{64}$/);
  assert.equal(cfg.paymentMode, 'synthetic');
  const receipt = JSON.parse(read('nmi-billing-preview-build.json'));
  assert.equal(receipt.collectHost, 'secure.nmi.com');
  assert.equal(receipt.paymentHost, 'sandbox.nmi.com');
});

test('acceptance fields require the pinned TEST key, exact checkout origin and synthetic mode', async t => {
  const {createHash, webcrypto} = require('node:crypto');
  const origin = 'https://deploy-preview-' + scope.acceptance.review + '--' + scope.host;
  const form = {gateway:'nmi', mode:'sandbox', tokenizationKey:'fixture-key'};
  const digest = createHash('sha256').update(form.tokenizationKey).digest('hex');
  let forwarded = 0;
  function fixture(url, extra={}) {
    const {window:w} = new JSDOM('<div id="card"></div>', {runScripts:'outside-only', url});
    t.after(() => w.close());
    w.TextEncoder = TextEncoder;
    Object.defineProperty(w, 'crypto', {value:webcrypto});
    w.RVA_PUBLIC_CONFIG = {environment:'staging', paymentMode:'synthetic', managedBillingOnly:true,
      appOrigin:origin, testFieldsKeySha256:digest, ...extra};
    w.eval(fs.readFileSync(path.join(__dirname, '../pay/nmi-card.js'), 'utf8'));
    const mount = (overrides={}) => w.RVANmiCard.mount(w.document.querySelector('#card'),
      {...form, ...overrides}, {onToken(){forwarded++;}});
    return {w, mount};
  }
  for (const [url, env, input] of [
    [origin+'/pay/', {}, {mode:'live'}],
    [origin+'/pay/', {}, {tokenizationKey:'fixture-Key'}],
    [origin+'/pay/', {paymentMode:'live'}, {}],
    [origin+'/pay/', {managedBillingOnly:false}, {}],
    [origin+'/pay/', {environment:'production'}, {}],
    [immutable+'/pay/', {}, {}],
    [alias+'/pay/', {}, {}],
  ]) {
    const {w,mount} = fixture(url,env);
    await assert.rejects(mount(input));
    assert.equal(w.document.querySelector('script'), null);
  }
  for (const path of ['/pay/fixture','/pay/subscription/fixture','/portal/']) {
    const {w,mount} = fixture(origin+path);
    const cardOnly = path.startsWith('/pay/');
    let cfg;
    w.CollectJS = {configure(opts){cfg=opts; opts.fieldsAvailableCallback();},
      startPaymentRequest(){cfg.callback({token:'disposable-fixture'});},clearInputs(){}};
    const loaded = new Promise(resolve => {
      const watcher = new w.MutationObserver(() => {
        const s = w.document.querySelector('script');
        if (!s) return;
        watcher.disconnect();
        s.dispatchEvent(new w.Event('load'));
        resolve(s);
      });
      watcher.observe(w.document.head,{childList:true});
    });
    const [dispose,script] = await Promise.all([mount(), loaded]);
    assert.equal(script.src, 'https://' + (cardOnly ? 'secure' : 'sandbox') + '.nmi.com/token/Collect.js');
    const button = w.document.querySelector('button');
    assert.equal(button.disabled,false);
    if (cardOnly) {
      button.click();
      assert.equal(button.disabled,true);
      assert.match(w.document.body.textContent,/No payment was submitted/);
      assert.ok(!w.document.body.textContent.includes('disposable-fixture'));
    }
    assert.equal(forwarded,0);
    dispose();
  }
});

test('the assigned Financial reader is packaged only for the approved TEST review', t => {
  const output=fs.mkdtempSync(path.join(os.tmpdir(),'assigned-billing-preview-'));
  t.after(()=>fs.rmSync(output,{recursive:true,force:true}));
  const {review,branch}=scope.acceptance;
  const origin='https://deploy-preview-'+review+'--'+scope.host;
  build({...buildEnvironment,REVIEW_ID:review,HEAD:branch,DEPLOY_PRIME_URL:origin},output);
  const portal=fs.readFileSync(path.join(output,'portal/index.html'),'utf8');
  const entry='portal-test-financial.js?v='+buildEnvironment.COMMIT_REF.slice(0,12);
  assert.equal(portal.split(entry).length,2);
  assert.ok(portal.indexOf(entry)<portal.indexOf('portal-payment-requests.js'));
  assert.deepEqual(fs.readFileSync(path.join(output,'portal/portal-test-financial.js')),
   fs.readFileSync('portal/portal-test-financial.js'));
  assert.equal(require('../config/public-files.json').includes('portal/portal-test-financial.js'),false);
});
