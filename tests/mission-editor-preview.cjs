'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { preview } = require('../scripts/staging/mission-editor/build.cjs');
const { build } = require('../scripts/build-site.cjs');

const env = {
  NETLIFY: 'true', CONTEXT: 'deploy-preview', REVIEW_ID: '462',
  HEAD: 'codex/rva-mission-editor-20261227', SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
  COMMIT_REF: 'a'.repeat(40), DEPLOY_ID: 'b'.repeat(24),
  DEPLOY_PRIME_URL: 'https://deploy-preview-462--revitalizedacademy.netlify.app',
  DEPLOY_URL: 'https://' + 'b'.repeat(24) + '--revitalizedacademy.netlify.app',
  RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'sb_publishable_testOnlySyntheticValue'
};

test('RVA preview accepts only the selected project, PR and test settings', () => {
  for (const change of [
    { NETLIFY: 'false' }, { CONTEXT: 'production' }, { REVIEW_ID: '463' }, { HEAD: 'main' },
    { SITE_ID: 'other' }, { DEPLOY_URL: 'https://revitalizedacademy.com' },
    { DEPLOY_PRIME_URL: 'https://revitalizedacademy.netlify.app' },
    { RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'invalid' }, { COMMIT_REF: '' }
  ]) assert.throws(() => preview({ ...env, ...change }, '/unused'), /AssertionError|TEST publishable key/);
});

test('all three PR refs ship identical editor files bound to the deploy commit', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-editor-check-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let expected;
  for (const [index, ref] of [env.HEAD, 'pull/462/head', 'refs/pull/462/head'].entries()) {
    const output = path.join(dir, String(index));
    const result = build({ ...env, HEAD: ref }, output);
    const read = name => fs.readFileSync(path.join(output, name));
    const receipt = JSON.parse(read('mission-editor-build.json'));
    assert.equal(receipt.commit, env.COMMIT_REF);
    assert.equal(receipt.projectRef, 'ferlxtisjxdvkjkgkqiy');
    assert.equal(Object.keys(receipt.sha256).length, result.files - 1);
    if (expected) assert.deepEqual(receipt, expected);
    expected = receipt;
    for (const [file, hash] of Object.entries(receipt.sha256)) {
      assert.equal(createHash('sha256').update(read(file)).digest('hex'), hash);
      assert.doesNotMatch(file, /(^|\/)(functions|supabase|tests)\/|\.sql$/);
    }
    assert.match(String(read('portal/v3-founder-review/founder.js')), /save_section/);
    assert.match(String(read('portal/portal-health-mission.js')), /can_revise/);
    assert.match(String(read('member/app/health-mission.js')), /recommendations/);
    assert.match(String(read('_headers')), /noindex/);
    assert.throws(() => build({ ...env, HEAD: ref }, output), /clean output/);
  }
});
