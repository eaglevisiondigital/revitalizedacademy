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
    for (const page of ['portal/index.html', 'member/app/index.html']) {
      assert.match(String(read(page)), /\/js\/personal-wins\.js\?/);
      assert.match(String(read(page)), /\/css\/personal-wins\.css\?/);
    }
    assert.match(String(read('member/app/health-mission.js')), /recommendations/);
    assert.match(String(read('_headers')), /noindex/);
    assert.throws(() => build({ ...env, HEAD: ref }, output), /clean output/);
  }
});

test('the Netlify check compares the eight preview responses and fails on drift', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-editor-deploy-'));
  const cwd = process.cwd();
  const onSuccess = require('../scripts/staging/mission-editor').onSuccess;
  const original = process.env;
  const get = global.fetch;
  t.after(() => {
    global.fetch = get;
    process.env = original;
    process.chdir(cwd);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const output = path.join(dir, 'dist', 'mission-editor');
  preview(env, output);
  process.chdir(dir);
  process.env = { ...env };
  const messages = [];
  const plugin = {
    constants: { PUBLISH_DIR: output },
    utils: { status: { show: status => messages.push(status.title) },
      build: { failPlugin: reason => { throw Error(reason); } } }
  };
  const requests = [];
  global.fetch = async (url, options) => {
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    assert.equal(new URL(url).origin, env.DEPLOY_URL);
    const name = new URL(url).pathname.slice(1).replace(/\/$/, '/index.html');
    requests.push(name);
    return new Response(fs.readFileSync(path.join(output, name)));
  };
  await onSuccess(plugin);
  assert.equal(requests.length, 8);
  assert.equal(messages.length, 1);
  global.fetch = async () => new Response('different content');
  await assert.rejects(onSuccess(plugin), /differs from the build/);
  assert.equal(messages.length, 1);
});
