'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {createHash} = require('node:crypto');
const index = require('../config/roadmap-v4-inventory.json');
const pins = require('../config/roadmap-v4-kb-receipts.json');
const review = require('../config/roadmap-v4-review-source.json');
const recovery = require('../config/roadmap-v4-recovery.json');
const sha = value => createHash('sha256').update(value).digest('hex');
const bind = value => sha(JSON.stringify(value));
const {learningRecord} = require('../scripts/backend/v4-learning-record.cjs');
const {summary} = require('../scripts/backend/v4-kb-receipts.cjs');
const {verifyRecovery} = require('../scripts/backend/v4-verify-recovery.cjs');

test('the pinned snapshot is deterministic, deeply immutable and contains only receipts', () => {
  const record = learningRecord();
  assert.deepEqual(JSON.parse(JSON.stringify(record)), learningRecord());
  assert.equal(bind(record), '36832ba385d344364f2f78114429af04e8dfce1cae9524a2879b4a774ad99028');
  function inspect(value) {
    if (typeof value === 'object') {
      assert.ok(Object.isFrozen(value));
      Object.values(value).forEach(inspect);
    } else if (typeof value === 'string') {
      assert.match(value, /^(?:[a-f0-9]{40}|[a-f0-9]{64}|rva-v4-learning-record-v1)$/);
    } else assert.ok(typeof value === 'boolean' || Number.isSafeInteger(value));
  }
  inspect(record);
  assert.throws(() => { record.archive.v3.policyDigest = null; }, TypeError);
});

test('keep existing receipts, count each source once and retain unresolved history', () => {
  const {knowledge, founder, attachments, comments, gaps, archive} = learningRecord();
  const before = verifyRecovery(), kb = summary();
  assert.equal(knowledge.verified, before.knowledge.contentHashes + kb.recovered);
  assert.equal(knowledge.records, kb.records);
  assert.deepEqual([knowledge.records, knowledge.verified, knowledge.distinctHashes, knowledge.authoredDocuments],
    [167, 131, 125, 6]);
  assert.equal(founder.original, before.feedbackItems);
  assert.equal(founder.reusablePassages, before.loadedDirections);
  assert.deepEqual([founder.original, founder.supplemental, founder.total], [32, 64, 96]);
  assert.deepEqual([attachments.records, attachments.distinctHashes, attachments.originalOverlap,
    attachments.knowledgeOverlap, attachments.additional], [43, 43, 6, 0, 37]);
  assert.deepEqual([comments.original, comments.supplemental, comments.unique], [2, 3, 4]);
  assert.equal(archive.priorReferences, 17);
  assert.equal(archive.foundationMatched, 2);
  assert.equal(archive.foundationReproduced, false);
  assert.deepEqual([archive.v2.checksPassed, archive.v2.syntheticCases], [62, 8]);
  assert.deepEqual([archive.b21.syntheticCases, archive.b21.matched, archive.b21.held], [50, 38, 12]);
  assert.deepEqual(gaps, {knowledge: 36, foundationFiles: 3, reviewPins: 6, authenticatedReviewHistoryVerified: false});
});

test('editing any one of the five inputs invalidates the snapshot before parsing', t => {
  const fs = require('node:fs');
  const modulePath = require.resolve('../scripts/backend/v4-learning-record.cjs');
  const saved = require.cache[modulePath];
  t.after(() => { require.cache[modulePath] = saved; });
  delete require.cache[modulePath];
  let target;
  t.mock.method(fs, 'readFileSync', (path, ...args) => path === target ? Buffer.from('{') : readFileSync(path, ...args));
  const {learningRecord: checked} = require(modulePath);
  for (const name of ['learning-record', 'inventory', 'kb-receipts', 'recovery', 'review-source']) {
    target = join(__dirname, '../config/roadmap-v4-' + name + '.json');
    assert.throws(checked, /V4_LEARNING_SOURCE_MISMATCH/);
  }
});

// Optional replay from a trusted offline export. No source text is returned.
// Check the original receipts before binding the supplemental references.
function replay(root) {
  const bytes = file => readFileSync(join(root, file));
  const json = file => JSON.parse(bytes(file));
  const count = rows => new Set(rows).size;
  const digest = refs => bind([...refs].sort());
  const check = ok => { if (!ok) throw Error('V4_LEARNING_EXPORT_MISMATCH'); };
  const sources = json('round3-extra-directions.json');
  const {extra, earlyDirections, existing, attachments, comments} = sources;
  const {items} = json('round3-kb/ledger.json');
  const {docs} = json('round3-kb/basecamp.json');
  const documentRows = Object.values(sources).filter(Array.isArray).flat()
    .filter(r => r.kind === 'Document' && docs.some(d => d.id === r.id));
  const supplemental = [...extra, ...earlyDirections];
  const all = [...existing, ...supplemental, ...attachments, ...comments, ...documentRows];
  check(all.every(r => Number.isSafeInteger(r.id) && r.id > 0) && count(all.map(r => r.id)) === all.length);
  check(existing.length === index.founder.length && existing.sort((a,b) => a.id - b.id).every((r,i) =>
    r.row === i + 1 && index.founder[i].ref === r.ref && index.founder[i].date === r.at.slice(0, 10)));
  check(count([...existing, ...supplemental].map(r => r.ref)) === existing.length + supplemental.length);
  for (const r of [...supplemental, ...documentRows]) {
    check(r.ref === bind([r.id, r.at, r.kind, r.creator, r.contentSha256]));
  }
  check(items.length === index.knowledge.length && count(items.map(r => r.id)) === items.length);
  const verified = [], missing = [];
  for (const [i, r] of items.entries()) {
    const pin = pins.find(p => p.ref === r.inventoryRef);
    check(r.row === i + 1 && r.inventoryRef === index.knowledge[i].ref);
    if (!r.verified) {
      check(pin?.byteRef === null && r.sha256 === null);
      missing.push(r.inventoryRef);
      continue;
    }
    const raw = r.type === 'Document' ? Buffer.from(docs.find(d => d.id === r.id).content)
      : bytes((pin ? 'kb/' : 'kb/original/') + r.row + '.raw');
    check(raw.length === r.expected_bytes && sha(raw) === r.sha256);
    check(bind([r.id, r.folder, r.type, r.version, r.created, r.updated, r.basis, r.sha256]) ===
      (pin ? pin.byteRef : r.inventoryRef));
    verified.push(r.sha256);
  }
  const crosswalk = documentRows.map(d => {
    const match = items.find(r => r.id === d.id && r.created === d.at && r.sha256 === d.contentSha256);
    check(match?.verified && match.type === 'Document');
    return bind([d.ref, match.inventoryRef]);
  });
  const notes = json('round3-kb/comments.json').sort((a,b) => a.id - b.id);
  check(bind(notes.map(r => bind([r.id, r.parent, r.created, sha(r.content)]))) === bind(index.comments));
  const additional = comments.map(r => bind([r.id, r.parent, r.at, r.contentSha256]));
  const assets = attachments.map(r => {
    const data = bytes('round3-camp/' + r.id);
    check(data.length === r.byte_size && sha(data) === r.sha256);
    return bind([r.id, r.parent, r.owner, r.kind, r.at, r.byte_size, r.sha256]);
  });
  const hashes = new Set(attachments.map(r => r.sha256));
  const {supplement, questionnaire, syntheticV3, processingReview} = recovery.founderEvidence;
  const previous = new Set([processingReview, supplement.sha256, questionnaire.originalSha256,
    questionnaire.reviewedSha256, syntheticV3.guide, syntheticV3.practical, syntheticV3.established]);
  const voice = json('round3-voicecheck.json');
  const tests = ['founder-coaching-voice.cjs', 'founder-direction-dom.cjs', 'founder-direction.cjs',
    'roadmap-narrative-dom.cjs', 'roadmap-narrative.cjs', 'fixtures/founder-voice.cjs',
    'fixtures/founder-voice-default-hashes.json'];
  const suite = tests.map(f => bind([f, sha(bytes('round3-voice-tree/tests/' + f))]));
  const results = bytes('round3-voicetest.log').toString();
  check(/\btests 62\b/.test(results) && /\bpass 62\b/.test(results) && /\bfail 0\b/.test(results));
  for (const [f, value] of Object.entries(voice.hashes)) check(recovery.localSha256[f] === value);
  const history = json('round3-replay.json');
  check(sha(bytes('netlify/founder.js')) === review.founderSha256);
  check(sha(bytes('netlify/portal-roadmap-scoring-lab-reference.js')) === history.staticReference);
  return {
    version: 'rva-v4-learning-record-v1',
    knowledge: {distinctHashes: count(verified), contentDigest: digest(verified), missingDigest: digest(missing),
      authoredDocuments: crosswalk.length, authoredDigest: digest(crosswalk)},
    founder: {supplemental: supplemental.length, supplementalDigest: digest(supplemental.map(r => r.ref))},
    attachments: {records: assets.length, distinctHashes: hashes.size, digest: digest(assets),
      originalOverlap: [...hashes].filter(h => previous.has(h)).length,
      knowledgeOverlap: [...hashes].filter(h => verified.includes(h)).length},
    comments: {supplemental: additional.length, digest: digest(additional),
      unique: count([...additional, ...index.comments])},
    archive: {
      v2: {commit: voice.archive, suiteDigest: digest(suite), checksPassed: 62,
        syntheticCases: voice.records.length, presentationDigest: bind(voice.records)},
      v3: {numericReviewDigest: sha(bytes('netlify/v3-numeric-review.js')),
        reviewDigest: review.founderSha256, policyDigest: review.policy.sha256, rubricsDigest: review.rubrics.sha256},
      b21: {referenceDigest: history.staticReference, replayDigest: bind(history),
        syntheticCases: history.scenarios, matched: history.overallMatched, held: history.held}
    }
  };
}

if (process.env.RVA_V4_LEARNING_ROOT) test('the private offline receipt reproduces every public commitment', () => {
  const rebuilt = replay(process.env.RVA_V4_LEARNING_ROOT);
  assert.equal(bind(rebuilt), bind(require('../config/roadmap-v4-learning-record.json')));
});
