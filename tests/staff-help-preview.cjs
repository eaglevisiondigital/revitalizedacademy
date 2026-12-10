'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { build } = require('../scripts/build-site.cjs');
const { config, deploymentGuard, portalPreview } = require('../scripts/staging/config.cjs');

const env = {
  NETLIFY: 'true',
  CONTEXT: 'deploy-preview',
  SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
  HEAD: 'codex/rva-staff-help-center',
  REVIEW_ID: '303',
  DEPLOY_PRIME_URL: 'https://deploy-preview-303--revitalizedacademy.netlify.app',
  DEPLOY_URL: 'https://6b0000000000000000000000--revitalizedacademy.netlify.app',
  COMMIT_REF: 'a'.repeat(40),
  RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'sb_publishable_fixture',
};

test('Staff Help preview uses only its verified branch, preview hosts and isolated project', () => {
  const settings = config(env);
  assert.equal(portalPreview(env).name, 'staff-help');
  assert.deepEqual(config({ ...env, HEAD: 'pull/303/head' }), settings);
  assert.deepEqual(config({ ...env, HEAD: 'refs/pull/303/head' }), settings);
  assert.equal(settings.projectRef, 'ferlxtisjxdvkjkgkqiy');
  assert.equal(settings.paymentMode, 'synthetic');
  assert.deepEqual(settings.allowedOrigins, [env.DEPLOY_PRIME_URL, env.DEPLOY_URL]);

  for (const patch of [
    { CONTEXT: 'production' }, { CONTEXT: 'branch-deploy' }, { SITE_ID: 'wrong-site' },
    { HEAD: 'codex/unrelated' }, { REVIEW_ID: '304' }, { DEPLOY_PRIME_URL: 'https://revitalizedacademy.com' },
    { DEPLOY_URL: env.DEPLOY_PRIME_URL }, { COMMIT_REF: 'missing' },
    { RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'sb_secret_fixture' },
  ]) assert.throws(() => config({ ...env, ...patch }));
  assert.throws(() => deploymentGuard({ ...settings, projectRef: 'voalfpxiyznnqfcqcymd' }, env));
});

test('Staff Help preview packages the existing staff portal without client and public forms', () => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-staff-help-preview-'));
  const read = file => fs.readFileSync(path.join(output, file), 'utf8');
  try {
    build(env, output);
    assert.deepEqual(fs.readdirSync(output, { recursive: true }).filter(file => file.endsWith('.html')), [
      'portal/index.html',
    ]);
    const portal = read('portal/index.html');
    for (const file of ['portal-staff-help.js', 'portal-staff-help.css']) {
      assert.ok(portal.includes(file));
      assert.ok(read(`portal/${file}`).trim());
    }
    assert.match(read('_headers'), /connect-src 'self' https:\/\/ferlxtisjxdvkjkgkqiy\.supabase\.co/);
    assert.deepEqual(read('_redirects').trimEnd().split('\n'), [
      '/ /portal/ 302',
      '/index.html /portal/ 302',
      '/login /portal/ 302',
      '/help-center /portal/#help 302',
    ]);
    assert.doesNotMatch(read('runtime-config.js'), /voalfpxiyznnqfcqcymd|sb_secret_/);
    assert.deepEqual(JSON.parse(read('staff-help-preview-build.json')), {
      commit: env.COMMIT_REF, projectRef: 'ferlxtisjxdvkjkgkqiy',
    });
    assert.equal(fs.existsSync(path.join(output, 'netlify')), false);
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
  }
});
