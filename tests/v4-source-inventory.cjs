'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {inventory} = require('../scripts/backend/v4-source-inventory.cjs');
const {verifyRecovery} = require('../scripts/backend/v4-verify-recovery.cjs');
const day = '2026-01-01T00:00:00Z';
const sha256 = 'a'.repeat(64);
function inputs() {
  const record = {id: 1, folder: 99, type: 'Upload', title: 'PRIVATE_EXAMPLE', version: 1,
    created: day, updated: day, basis: 'upload-bytes', sha256};
  return {
    kb: {records: [record, {...record, id: 2, version: 2, created: '2026-02-02T00:00:00Z'}],
      baseline: {reported: day, record: 4}, comments: [{id: 5, upload: 1, created: day, htmlSha256: sha256}]},
    feedback: [{id: 3, at: day, kind: 'Document', creator: 'Justyn Oliver', content: 'PRIVATE_EXAMPLE'}]
  };
}

test('private source order is immaterial, distinct versions survive and private text stays out', () => {
  const {kb, feedback} = inputs();
  const original = inventory(kb, feedback);
  assert.equal(original.knowledge.length, 2);
  assert.equal(original.knowledge[0].later, false);
  assert.equal(original.knowledge[1].later, true);
  assert.doesNotMatch(JSON.stringify(original), /PRIVATE_EXAMPLE|Justyn/);
  kb.records.reverse();
  assert.deepEqual(inventory(kb, feedback), original);
  kb.records[0].version++;
  assert.notDeepEqual(inventory(kb, feedback).knowledge, original.knowledge);
  feedback[0].content += '!';
  assert.notDeepEqual(inventory(kb, feedback).founder, original.founder);
});

test('partial text has no content hash, duplicates and dangling references fail closed', () => {
  const {kb, feedback} = inputs();
  kb.records[0].basis = 'text-truncated';
  assert.throws(() => inventory(kb, feedback), /INVALID_SOURCE/);
  delete kb.records[0].sha256;
  assert.equal(inventory(kb, feedback).knowledge[0].basis, 'metadata');
  kb.comments[0].upload = 6;
  assert.throws(() => inventory(kb, feedback), /INVALID_SOURCE/);
  kb.comments[0].upload = 1;
  kb.records.push(kb.records[1]);
  assert.throws(() => inventory(kb, feedback), /INVALID_SOURCE/);
});

test('the checked-in recovery digest covers local inputs but cannot authorize scoring', () => {
  const receipt = verifyRecovery();
  assert.equal(receipt.approved, false);
  assert.equal(receipt.status, 'incomplete');
  assert.equal(receipt.sourcePinsMatched, 9);
  assert.equal(receipt.sourcePinsMissing.length, 6);
  assert.equal(receipt.loadedDirections, 45);
  assert.deepEqual(receipt.knowledge, {records: 167, contentHashes: 130, later: 21, laterContentHashes: 19});
  assert.throws(() => verifyRecovery({privateSources: inputs()}), /RECOVERY_MISMATCH/);
});
