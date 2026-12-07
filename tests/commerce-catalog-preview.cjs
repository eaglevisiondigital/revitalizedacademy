const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {test} = require('node:test');
const {JSDOM} = require('jsdom');
const scope = require('../config/commerce-catalog-preview.json');
const {build} = require('../scripts/build-site.cjs');
const {config} = require('../scripts/staging/config.cjs');

const alias = `https://deploy-preview-${scope.review}--${scope.host}`;
const immutable = `https://${'a'.repeat(24)}--${scope.host}`;
const preview = {
  NETLIFY: 'true',
  CONTEXT: 'deploy-preview',
  SITE_ID: scope.siteId,
  REVIEW_ID: scope.review,
  HEAD: scope.branch,
  DEPLOY_PRIME_URL: alias,
  DEPLOY_URL: immutable,
  COMMIT_REF: 'b'.repeat(40),
  RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'sb_publishable_catalog_fixture',
  RVA_PR277_PREVIEW_SERVICE_ROLE_KEY: 'private-preview-service-role-fixture',
};

test('the approved catalog preview serves the admin and public assets with isolated runtime settings', t => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'commerce-preview-'));
  t.after(() => fs.rmSync(temporary, {recursive: true, force: true}));
  const dist = path.join(temporary, 'preview');
  build(preview, dist);

  const read = file => fs.readFileSync(path.join(dist, file), 'utf8');
  const html = read('portal/index.html');
  assert.match(html, /href="\/portal\/portal-commerce-catalog\.css\?v=1"/);
  assert.match(html, /src="\/portal\/portal-commerce-catalog\.js\?v=1"/);
  for (const asset of ['portal/portal-commerce-catalog.css', 'portal/portal-commerce-catalog.js',
    'css/commerce-catalog.css', 'js/commerce-catalog.js', 'enroll.html', 'pay/index.html', 'plans.html']) {
    assert.equal(fs.existsSync(path.join(dist, asset)), true, asset);
  }
  const runtime = read('runtime-config.js');
  assert.doesNotMatch(runtime, /private-preview-service-role-fixture/);
  const {window} = new JSDOM('', {url: alias, runScripts: 'outside-only'});
  t.after(() => window.close());
  window.eval(runtime);
  window.eval(read('js/environment.js'));
  assert.equal(window.RVA_ENV.commerceCatalogEnabled, true);
  assert.equal(window.RVA_ENV.supabaseUrl, `https://${scope.projectRef}.supabase.co`);
  assert.equal(window.RVA_ENV.paymentMode, 'synthetic');
  assert.deepEqual(Array.from(window.RVA_ENV.allowedOrigins), [alias, immutable]);

  const ordinary = path.join(temporary, 'ordinary');
  build({
    RVA_ENVIRONMENT: 'staging',
    RVA_APP_ORIGIN: 'https://ordinary.example.invalid',
    RVA_SUPABASE_URL: `https://${scope.projectRef}.supabase.co`,
    RVA_SUPABASE_PUBLISHABLE_KEY: preview.RVA_R12_PREVIEW_PUBLISHABLE_KEY,
    RVA_PAYMENT_MODE: 'synthetic',
  }, ordinary);
  assert.doesNotMatch(fs.readFileSync(path.join(ordinary, 'runtime-config.js'), 'utf8'), /commerceCatalogEnabled/);
  assert.doesNotMatch(fs.readFileSync(path.join(ordinary, 'portal/index.html'), 'utf8'), /portal-commerce-catalog\.js/);
  assert.equal(fs.existsSync(path.join(ordinary, 'portal/portal-commerce-catalog.js')), false);
});

test('the catalog preview refuses another branch, review, site or publish context', () => {
  for (const values of [
    {HEAD: 'main'},
    {REVIEW_ID: '1'},
    {SITE_ID: 'unapproved-site'},
    {CONTEXT: 'production'},
    {DEPLOY_PRIME_URL: 'https://revitalizedacademy.com'},
    {RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'private-server-key'},
  ]) {
    assert.throws(() => config({...preview, ...values}));
  }
});

test('checkout in the catalog preview refuses existing production and #295 payment bindings', async () => {
  const {default: paymentHandler, config: routes} = await import('../netlify/commerce-catalog-preview-functions/payments.mts');
  assert.ok(routes.path.includes('/api/payments/item-start'));
  const context = {site: {id: scope.siteId}, deploy: {context: 'deploy-preview', id: 'a'.repeat(24), published: false}};
  const before = globalThis.Netlify;
  try {
    for (const [origins, project, mode] of [
      ['https://revitalizedacademy.com', 'voalfpxiyznnqfcqcymd', 'live'],
      [`https://deploy-preview-295--${scope.host}`, scope.projectRef, 'sandbox'],
    ]) {
      const values = {
        RVA_PAYMENTS_PREVIEW_ORIGINS: origins,
        RVA_PAYMENTS_SUPABASE_URL: `https://${project}.supabase.co`,
        RVA_PAYMENTS_MODE: mode,
        RVA_PAYMENTS_ENABLED: 'true',
        RVA_PAYMENT_GATEWAY: 'nmi',
      };
      globalThis.Netlify = {env: {get: name => values[name]}};
      const result = await paymentHandler(new Request(`${alias}/api/payments/item-start`, {method: 'POST'}), context);
      assert.equal(result.status, 503);
      assert.deepEqual(await result.json(), {error: 'payments_unavailable'});
    }
  } finally {
    globalThis.Netlify = before;
  }
});
