'use strict';

// Offline evidence inventory only. No member inputs, report generation or
// approvals. Private exports are used only by the optional regression test.
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const bind = value => sha(JSON.stringify(value));
const expected = '8292e2a0f02785068f0c386c58802736d25373e4c64ea59af309b5329f12c656';
function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

function learningRecord() {
  // Pin the exact bytes of the additive receipt together with the complete
  // prior inventory, including historical gaps and the one recovered upload.
  const raw = ['learning-record', 'inventory', 'kb-receipts', 'recovery', 'review-source']
    .map(name => readFileSync(join(__dirname, '../../config/roadmap-v4-' + name + '.json')));
  const sourceDigest = bind(raw.map(sha));
  if (sourceDigest !== expected) throw Error('V4_LEARNING_SOURCE_MISMATCH');
  const [record, index, pins, original, review] = raw.map(bytes => JSON.parse(bytes));
  const missing = pins.filter(row => row.byteRef === null).map(row => row.ref).sort();
  const {v3Foundation, founderEvidence, localSha256} = original;
  const foundation = Object.entries(v3Foundation.recordedSha256);
  const matched = foundation.filter(([path, digest]) => localSha256[path] === digest).length;
  const {knowledge, founder, attachments, comments, archive} = record;
  if (bind(missing) !== knowledge.missingDigest || archive.v3.reviewDigest !== review.founderSha256 ||
      archive.v3.policyDigest !== review.policy.sha256 || archive.v3.rubricsDigest !== review.rubrics.sha256)
    throw Error('V4_LEARNING_SOURCE_MISMATCH');

  // Authored documents are a subset of the KB. A source record is distinct
  // from a reusable direction, a unique content hash or an authenticated edit.
  return freeze({
    version: record.version,
    knowledge: {records: index.knowledge.length, verified: index.knowledge.length - missing.length, ...knowledge},
    founder: {original: index.founder.length, ...founder, total: index.founder.length + founder.supplemental,
      reusablePassages: founderEvidence.supplement.verifiedPassages},
    attachments: {...attachments, additional: attachments.distinctHashes - attachments.originalOverlap},
    comments: {original: index.comments.length, ...comments},
    archive: {...archive, priorReferences: original.archive.length, priorDigest: bind(original.archive),
      foundationDigest: bind(v3Foundation), foundationMatched: matched,
      foundationChecksRecorded: v3Foundation.checksRecorded, foundationReproduced: v3Foundation.checksReproduced},
    gaps: {knowledge: missing.length, foundationFiles: foundation.length - matched,
      reviewPins: review.sourcePins.filter(row => row.status === 'missing').length,
      authenticatedReviewHistoryVerified: false},
    sourceDigest
  });
}

module.exports = {learningRecord};
