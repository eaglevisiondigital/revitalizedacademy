const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');
const { build } = require('../scripts/build-scheduling-preview.cjs');

const head = '0123456789abcdef0123456789abcdef01234567';
const projectRef = 'ferlxtisjxdvkjkgkqiy';
const origin = 'https://deploy-preview-160--revitalizedacademy-staging.netlify.app';
const deploy = 'https://0123456789abcdef01234567--revitalizedacademy-staging.netlify.app';
const env = {
  NETLIFY: 'true', CONTEXT: 'deploy-preview', HEAD: 'codex/rva-r12-6', REVIEW_ID: '160',
  SITE_ID: '071b252e-a922-4846-a784-8dca1edad377', DEPLOY_PRIME_URL: origin, DEPLOY_URL: deploy,
  COMMIT_REF: head, RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'sb_publishable_synthetic_fixture',
};
const acceptancePreview = {
  ...env,
  HEAD: 'codex/rva-cl20-scheduling-acceptance-20261205',
  REVIEW_ID: '293',
  SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
  DEPLOY_PRIME_URL: 'https://deploy-preview-293--revitalizedacademy.netlify.app',
  DEPLOY_URL: 'https://0123456789abcdef01234567--revitalizedacademy.netlify.app',
};

test('scheduling preview artifacts use the isolated project and exact candidate build', t => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-preview-build-'));
  t.after(() => fs.rmSync(output, {recursive: true, force: true}));
  const result = build(env, output);
  const read = name => fs.readFileSync(path.join(output, name), 'utf8');
  assert.equal(result.projectRef, projectRef);
  assert.deepEqual(JSON.parse(read('scheduling-build.json')), {head, projectRef});
  const runtime = read('runtime-config.js');
  assert.match(runtime, /"paymentMode":"synthetic"/);
  assert.ok(runtime.includes(deploy));
  assert.doesNotMatch(runtime, /voalfpxiyznnqfcqcymd/);
  for (const page of ['index.html', 'portal/index.html', 'portal/scheduling.html']) {
    const html = read(page);
    assert.match(html, /Content-Security-Policy/);
    assert.equal((html.match(/src="\/runtime-config\.js"/g) || []).length, 1);
    assert.equal((html.match(/src="\/js\/environment\.js"/g) || []).length, 1);
  }
  assert.match(read('index.html'), /<a [^>]*href="\/portal\/scheduling\.html">Scheduling sign in<\/a>/);
  assert.match(read('portal/scheduling.html'), /<form id="scheduling-login"/);
  assert.match(read('portal/client-scheduling.js'), /rva-appointments-heading/);
  assert.match(read('portal/client-scheduling.css'), /\.rva-booking-slots/);
  assert.match(read('_headers'), new RegExp(`connect-src 'self' https://${projectRef}\\.supabase\\.co`));
  assert.match(read('_headers'), /worker-src 'none'/);
  const signInHeading = {};
  runInNewContext(read('portal/portal.js'), {
    window: { location: { origin }, supabase: { createClient: () => assert.fail('Unbound preview began sign-in') } },
    document: { querySelector: () => signInHeading },
  });
  assert.ok(signInHeading.textContent);
  assert.doesNotMatch(read('_headers'), /voalfpxiyznnqfcqcymd/);
  for (const name of ['pay', 'netlify', 'supabase', 'config', 'member']) {
    assert.equal(fs.existsSync(path.join(output, name)), false, name);
  }
});

test('scheduling preview leaves the output alone if context, origin or project key is invalid', t => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-preview-guard-'));
  t.after(() => fs.rmSync(output, {recursive: true, force: true}));
  for (const patch of [
    {CONTEXT: 'production'}, {REVIEW_ID: '92'}, {HEAD: 'main'}, {DEPLOY_URL: ''},
    {DEPLOY_URL: 'https://revitalizedacademy.netlify.app'}, {COMMIT_REF: '01234'},
    {RVA_R12_PREVIEW_PUBLISHABLE_KEY: ''},
  ]) {
    assert.throws(() => build({...env, ...patch}, output));
  }
  assert.deepEqual(fs.readdirSync(output), []);
});

test('CL-20 builds only as its dedicated Deploy Preview against the Round 12 project', t => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-cl20-preview-'));
  t.after(() => fs.rmSync(output, {recursive: true, force: true}));
  for (const patch of [
    {CONTEXT: 'branch-deploy'}, {CONTEXT: 'production'}, {REVIEW_ID: '160'},
    {HEAD: 'codex/another-workstream'}, {SITE_ID: 'unapproved-site'},
    {DEPLOY_PRIME_URL: origin}, {DEPLOY_URL: 'https://revitalizedacademy.netlify.app'},
  ]) {
    assert.throws(() => build({...acceptancePreview, ...patch}, output));
  }
  assert.deepEqual(fs.readdirSync(output), []);
  assert.equal(build(acceptancePreview, output).projectRef, projectRef);
  assert.equal(build({ ...acceptancePreview, HEAD: 'refs/pull/293/head' }, output).projectRef, projectRef);
  const runtime = fs.readFileSync(path.join(output, 'runtime-config.js'), 'utf8');
  assert.ok(runtime.includes(acceptancePreview.DEPLOY_PRIME_URL));
  assert.match(runtime, /"paymentMode":"synthetic"/);
  assert.doesNotMatch(runtime, /voalfpxiyznnqfcqcymd/);
});
