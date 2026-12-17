'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../scripts/build-justyn-preview.cjs');

test('plan preview pins the review and TEST project and retains normal member access checks', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-plan-preview-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const out = path.join(dir, 'dist');
  const env = {
    NETLIFY: 'true', CONTEXT: 'deploy-preview', REVIEW_ID: '382',
    HEAD: 'codex/rva-personalized-plans-20261216', COMMIT_REF: 'f'.repeat(40),
    DEPLOY_PRIME_URL: 'https://deploy-preview-382--revitalizedacademy.netlify.app',
    DEPLOY_URL: 'https://' + 'a'.repeat(24) + '--revitalizedacademy.netlify.app',
    SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
    RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'sb_publishable_fixture'
  };
  for (const change of [{ HEAD: 'main' }, { CONTEXT: 'production' }, { REVIEW_ID: '1' },
    { SITE_ID: 'other' }, { DEPLOY_PRIME_URL: 'https://revitalizedacademy.com' }]) {
    assert.throws(() => build({ ...env, ...change }, out));
  }
  assert.equal(build(env, out).project, 'ferlxtisjxdvkjkgkqiy');
  const read = file => fs.readFileSync(path.join(out, file), 'utf8');
  assert.match(read('runtime-config.js'), /"paymentMode":"synthetic"/);
  assert.match(read('portal/index.html'), /portal-client-plans\.js/);
  assert.match(read('member/workouts/route.js'), /member_paid_access_allowed/);
  assert.doesNotMatch(read('member/app/client-shell.js'), /justyn_test_/);
  for (const file of ['member/workouts/client-workouts.js','member/nutrition/diary.js',
    'member/ai-coach/ai-coach.js','portal/portal-client-plans.js','portal/portal-client-plans.css']) {
    assert.equal(read(file), fs.readFileSync(path.join(__dirname, '..', file), 'utf8'));
  }
  for (const file of ['pay','netlify','supabase','scripts','tests']) assert.ok(!fs.existsSync(path.join(out, file)));
});
