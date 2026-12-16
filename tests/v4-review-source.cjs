'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync, spawnSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {
  FOUNDER_SHA256, inspectSourcePins, verifyReviewSource
} = require('../scripts/backend/v4-review-source.cjs');
const receipt = require('../config/roadmap-v4-review-source.json');
const manifest = require('../config/locked-deploy-6b08f18e7db6bef5873e5d1e.json');
const cli = require.resolve('../scripts/backend/v4-review-source.cjs');
const pins = Object.fromEntries(receipt.sourcePins.map(row => [row.path, row.expectedSha256]));

test('detached receipt identifies the locked asset and records proposals without granting approval', () => {
  const original = manifest.files.find(row => row.path === 'portal/v3-founder-review/founder.js');
  assert.equal(original.sha256, FOUNDER_SHA256);
  assert.equal(receipt.founderSha256, original.sha256);
  assert.equal(receipt.policy.status, 'PROPOSED_PRIVATE_FOUNDER_REVIEW_NOT_B21_OR_VALIDATED_HEALTH');
  assert.equal(receipt.rubrics.status, 'PROPOSED_NOT_APPROVED');
  assert.equal(new Set(receipt.rubrics.drivers).size, 12);
  assert.deepEqual(receipt.integratedList, {family: 'integrated-review-v1', maxRows: 3, guardLines: [27, 41]});
  assert.deepEqual(receipt.approval, {
    driversRequired: 12, overallRequired: true, methodAdoptionsRequired: 2, verified: false
  });
  assert.doesNotMatch(JSON.stringify(receipt), /@|gateway\.dev|Bearer |https?:|\/workspace\//i);
});

test('the checkout independently reproduces all 15 pin outcomes', () => {
  const actual = inspectSourcePins(pins);
  assert.deepEqual(actual, receipt.sourcePins);
  assert.equal(actual.length, 15);
  assert.equal(actual.filter(row => row.status === 'matched').length, 9);
  assert.equal(actual.filter(row => row.status === 'missing').length, 6);
  const absent = inspectSourcePins(pins, {repoRoot: resolve(__dirname, 'fixtures')});
  assert.ok(absent.every(row => row.status === 'missing'));
});

test('refuses altered pins and extra paths before accessing the checkout', () => {
  const absent = {repoRoot: resolve(__dirname, 'missing-checkout')};
  assert.throws(() => inspectSourcePins({...pins, '../unexpected': 'x'}, absent), /PIN_SET_MISMATCH/);
  assert.throws(() => inspectSourcePins({...pins, [Object.keys(pins)[0]]: '0'.repeat(64)}, absent),
    /PIN_SET_MISMATCH/);
  assert.throws(() => inspectSourcePins(pins, absent), /ROOT_UNREADABLE/);
});

test('requires exact asset bytes and never evaluates or echoes an unverified script', () => {
  const injected = Buffer.from('throw Error("untrusted marker");');
  assert.throws(() => verifyReviewSource(injected), /^Error: V4_REVIEW_SOURCE_HASH_MISMATCH$/);
  assert.throws(() => verifyReviewSource(__filename), /HASH_MISMATCH/);
  const failed = spawnSync(process.execPath, [cli, resolve(__dirname, 'sensitive-example.js')], {encoding: 'utf8'});
  assert.equal(failed.status, 1);
  assert.equal(failed.stdout, '');
  assert.equal(failed.stderr.trim(), 'V4_REVIEW_SOURCE_UNREADABLE');
});

// The retained deploy is kept outside Git. Run this acceptance check with a
// local copy, e.g. RVA_FOUNDER_JS=/path/to/founder.js node --test tests/v4-review-source.cjs
if (process.env.RVA_FOUNDER_JS) {
  test('original bytes, local path and CLI reproduce the sanitized receipt', () => {
    const file = process.env.RVA_FOUNDER_JS;
    const bytes = readFileSync(file);
    assert.deepEqual(verifyReviewSource(bytes), receipt);
    assert.deepEqual(verifyReviewSource(file), receipt);
    assert.equal(execFileSync(process.execPath, [cli, file], {encoding: 'utf8'}),
      JSON.stringify(receipt, null, 2) + '\n');
    bytes[0] ^= 1;
    assert.throws(() => verifyReviewSource(bytes), /HASH_MISMATCH/);
  });
}
