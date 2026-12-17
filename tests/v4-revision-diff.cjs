'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {diffV3Revisions} = require('../scripts/backend/v4-revision-diff.cjs');
const {drivers} = require('../config/roadmap-v4-review-source.json').rubrics;
const version = 'rva-v3-stage2-canonical-20261106-v1';
const at = (chain, i) => chain.revisions[i].saved.document.assessment_founder_candidate;
const marker = 'FICTIONAL-PRIVATE';
const rows = n => Array.from({length: n}, () => ({summary: marker, reason: marker}));

function fixture() {
  // 1 + 12*5 + 3*3 + 2*2 + 7*3 = 95 editable strings.
  const roadmap = {
    summary: marker,
    drivers: Object.fromEntries(drivers.map(k => [k, {sections: {
      whatYourAnswersSuggest: marker, whyThisMatters: marker,
      recommendedNextSteps: [marker, marker, marker]
    }}])),
    strengths: rows(3), priorities: rows(3), opportunities: rows(3), actions: rows(2),
    phases: Array.from({length: 7}, () => ({instruction: marker, focus: [{action: marker}, {action: marker}]}))
  };
  const original = {scoreModel: {assessmentCandidate: {drivers: Object.fromEntries(drivers.map(k => [k, {}]))}}};
  const sourceBinding = {reportId: marker, retainedFingerprint: 'a'.repeat(64)};
  const candidate = {
    version: 'rva-b4-assessment-attachment-20261117-v1', sourceBinding, original,
    working: {document: {version, roadmap}, scoreProposals: []}
  };
  const hashes = ['1', '2', '3'].map(c => c.repeat(64));
  return {
    original: {version: 1, documentHash: hashes[0]},
    latest: {version: 3, documentHash: hashes[2]},
    revisions: hashes.map((hash, i) => ({
      parentDocumentHash: hashes[i - 1] ?? null,
      saved: {
        version: i + 1, report_id: marker, source_fingerprint: sourceBinding.retainedFingerprint,
        canonical_binding: {base_version_id: marker, base_document_hash: 'b'.repeat(64), document_hash: hash},
        document: {version, assessment_founder_candidate: structuredClone(candidate)}
      }
    }))
  };
}

const proposal = key => ({key, value: 0, reason: marker, citations: [marker]});
test('all 95 editable fields and 13 proposals survive an edit and restoration without leaking content', () => {
  const chain = fixture();
  const working = at(chain, 1).working;
  working.document.roadmap = JSON.parse(JSON.stringify(working.document.roadmap).replaceAll(marker, 'CHANGED'));
  working.scoreProposals = ['overall', ...drivers].map(proposal);
  const before = structuredClone(chain);
  const [edited, restored] = diffV3Revisions(chain);
  assert.deepEqual(chain, before);
  assert.equal(new Set(edited.map(c => JSON.stringify(c.path))).size, 108);
  assert.equal(edited.filter(c => c.beforeSha256 === null).length, 13);
  assert.ok(edited.every(c => /^[0-9a-f]{64}$/.test(c.afterSha256)));
  assert.deepEqual(restored, edited.map(({path, beforeSha256, afterSha256}) =>
    ({path, beforeSha256: afterSha256, afterSha256: beforeSha256})));
  assert.doesNotMatch(JSON.stringify([edited, restored]), /FICTIONAL-PRIVATE|CHANGED/);
});

test('proposal order is immaterial and a reason-only change is retained', () => {
  const chain = fixture();
  for (const i of [0, 1, 2]) at(chain, i).working.scoreProposals = [proposal('overall'), proposal(drivers[0])];
  at(chain, 1).working.scoreProposals.reverse();
  at(chain, 2).working.scoreProposals[0].reason = 'CHANGED';
  const [first, second] = diffV3Revisions(chain);
  assert.deepEqual(first, []);
  assert.deepEqual(second.map(c => c.path), [['scoreProposals', 'overall']]);
});

test('rejects missing endpoints, broken parent links, cross-report data or immutable calculation drift', () => {
  for (const corrupt of [
    x => x.revisions.pop(), x => x.revisions.shift(), x => x.revisions.splice(1, 1),
    x => x.original.documentHash = 'f'.repeat(64), x => x.latest.version++,
    x => x.revisions[1].parentDocumentHash = 'c'.repeat(64),
    x => x.revisions[1].saved.canonical_binding.base_version_id = 'other',
    x => x.revisions[1].saved.report_id = 'other',
    x => at(x, 1).sourceBinding.retainedFingerprint = 'd'.repeat(64),
    x => at(x, 1).original.scoreModel.assessmentCandidate.modified = true
  ]) {
    const chain = fixture();
    corrupt(chain);
    assert.throws(() => diffV3Revisions(chain), /^Error: V4_REVISION_INTEGRITY$/);
  }
});

test('rejects missing, shifted or malformed fields and unknown or duplicate score keys', () => {
  for (const corrupt of [
    x => x.document.roadmap.phases.pop(),
    x => x.document.roadmap.summary = null,
    x => x.document.roadmap.priorities.push(x.document.roadmap.strengths.pop()),
    x => x.scoreProposals.push(proposal(marker)),
    x => x.scoreProposals.push(proposal('overall'), proposal('overall')),
    x => x.scoreProposals.push({...proposal('overall'), value: NaN})
  ]) {
    const chain = fixture();
    corrupt(at(chain, 1).working);
    assert.throws(() => diffV3Revisions(chain), /^Error: V4_REVISION_INTEGRITY$/);
  }
});

test('the authenticated input must cover three distinct V3 reports and match all exported bytes', () => {
  const {verifyHistories} = require('../scripts/backend/v4-calibration-evidence.cjs');
  const sha = bytes => require('node:crypto').createHash('sha256').update(bytes).digest('hex');
  function history(id, mutate = () => {}) {
    const chain = fixture();
    for (const {saved} of chain.revisions) {
      saved.report_id = id;
      saved.document.assessment_founder_candidate.sourceBinding.reportId = id;
    }
    mutate(chain);
    return Buffer.from(JSON.stringify(chain));
  }
  const exports = ['a','b','c'].map(id => history(id));
  const refs = exports.map(sha);
  verifyHistories(refs, exports.slice().reverse());
  assert.throws(() => verifyHistories(refs, exports.slice(0,2)));
  assert.throws(() => verifyHistories(refs, [exports[0], exports[1], history('d')]));
  for (const replacement of [
    history('c', chain => chain.revisions.splice(1,1)),
    history('b', chain => at(chain,1).working.document.roadmap.summary = 'Changed'),
    history('c', chain => chain.latest.version++)
  ]) {
    const altered = [...exports.slice(0,2),replacement];
    assert.throws(() => verifyHistories(altered.map(sha), altered));
  }
});
