'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {createHash} = require('node:crypto');
const {policyEvidence} = require('../scripts/backend/v4-policy-evidence.cjs');
const source = require('../config/roadmap-v4-review-source.json');
const receipt = require('../config/roadmap-v4-proposal-evidence.json');

test('detached evidence separates V3 proposals and held directions from score authority', () => {
  assert.equal(receipt.founderSha256, source.founderSha256);
  assert.equal(receipt.adoptionVerified, false);
  assert.equal(receipt.rubricStatus, 'PROPOSED_NOT_APPROVED');
  assert.deepEqual(receipt.drivers.map(item => item.key), source.rubrics.drivers);
  assert.equal(receipt.questionnairePolicy.sha256, source.policy.sha256);
  assert.equal(receipt.questionnairePolicy.status, source.policy.status);
  assert.equal(receipt.drivers.reduce((sum,item) => sum + item.supplementRefs,0), 42);
  assert.equal(receipt.drivers.reduce((sum,item) => sum + item.currentHabitFields,0), 32);
  assert.equal(receipt.drivers.flatMap(item => item.outsideCatalog).length, 14);
  assert.equal(receipt.uncited.length, 3);
  assert.ok(receipt.uncited.every(action => action.ownerDecision === 'OD-MED-01'));
  assert.doesNotMatch(JSON.stringify(receipt), /@|gateway\.dev|Bearer |https?:|\/workspace\//i);
  assert.throws(() => policyEvidence(Buffer.from('unverified')), /V4_REVIEW_SOURCE_HASH_MISMATCH/);
});

if (process.env.RVA_FOUNDER_JS) test('the original 12 rubric and policy byte ranges reproduce their hashes', () => {
  const bytes = readFileSync(process.env.RVA_FOUNDER_JS);
  assert.deepEqual(policyEvidence(bytes), receipt);
  for (const {offset,length,sha256} of [...receipt.drivers.map(row=>row.rubric),receipt.questionnairePolicy]) {
    const actual = createHash('sha256').update(bytes.subarray(offset,offset+length)).digest('hex');
    assert.equal(actual, sha256);
  }
});
