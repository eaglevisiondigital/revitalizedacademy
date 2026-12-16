'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { context, build, origin, project } = require('../scripts/staging/library-preview/build.cjs');
const env = {
  NETLIFY: 'true', CONTEXT: 'deploy-preview', REVIEW_ID: '344',
  SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', HEAD: 'codex/rva-release-remediation-20261214',
  DEPLOY_URL: 'https://' + 'a'.repeat(24) + '--revitalizedacademy.netlify.app',
  DEPLOY_PRIME_URL: origin, COMMIT_REF: 'b'.repeat(40), RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'sb_publishable_fixture',
};

test('only the pinned TEST review can build the member library preview', () => {
  for (const [key, value] of Object.entries({
    CONTEXT: 'production', REVIEW_ID: '338', NETLIFY: 'false', SITE_ID: 'other', HEAD: 'main',
    DEPLOY_PRIME_URL: 'https://revitalizedacademy.com', DEPLOY_URL: origin, COMMIT_REF: 'bad',
    RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'sb_secret_fixture',
  })) assert.throws(() => context({ ...env, [key]: value }));
});

test('TEST preserves library source except for the scoped migrated-member gate', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'library-preview-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'dist');
  build({ ...env, RVA_LIBRARY_PROOF: 'fixture-private' }, dir);
  const read = file => fs.readFileSync(path.join(dir, file), 'utf8');
  const route = 'member/program-library/route.js';
  assert.equal(read(route), fs.readFileSync(route, 'utf8').replace("'member_paid_access_allowed'", "'justyn_test_member_access'"));
  const sdk = require('../scripts/member-browser-sdk.cjs');
  assert.ok(read('member/program-library/index.html').includes(sdk.tag));
  assert.ok(read(sdk.asset).includes('2.120.1'));
  assert.match(read(sdk.license), /Copyright .* Supabase/);
  assert.match(read('runtime-config.js'), new RegExp(project));
  assert.doesNotMatch(read('runtime-config.js'), /fixture-private|voalfpxiyznnqfcqcymd/);
  assert.equal(JSON.parse(read('library-build.json')).commit, env.COMMIT_REF);
  assert(!fs.existsSync(path.join(dir, 'pay')));
  assert(!fs.existsSync(path.join(dir, 'netlify')));
  fs.writeFileSync(path.join(dir, 'stale.js'), 'old');
  build({ ...env, COMMIT_REF: 'c'.repeat(40) }, dir);
  assert.equal(JSON.parse(read('library-build.json')).commit, 'c'.repeat(40));
  assert(!fs.existsSync(path.join(dir, 'stale.js')));
  fs.writeFileSync(path.join(dir, 'library-build.json'), JSON.stringify({ project: 'other', commit: env.COMMIT_REF }));
  assert.throws(() => build(env, dir));
  assert.equal(JSON.parse(read('library-build.json')).project, 'other');
});
