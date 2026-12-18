'use strict';

// Server-only adapter for this recovery round. The trusted source reader
// authenticates the *complete* exports (including event MACs, membership of
// the three-report cohort, authorship and adoption). These checks bind them
// to the approved calculation. A client cannot supply this source reader.
const {createHash} = require('node:crypto');
const {isDeepStrictEqual} = require('node:util');
const {diffV3Revisions} = require('./v4-revision-diff.cjs');
const {inventory} = require('./v4-source-inventory.cjs');
const {verifyUpload} = require('./v4-kb-receipts.cjs');
const index = require('../../config/roadmap-v4-inventory.json');
const pins = require('../../config/roadmap-v4-kb-receipts.json');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const requireEvidence = ok => { if (!ok) throw Error('V4_CALIBRATION_EVIDENCE_UNAVAILABLE'); };

// These are normalized private exports for diffV3Revisions, never raw SQL
// results. Hash the entire authenticated envelope, including feedback and any
// non-text events. Equal end states can conceal intervening edits.
function verifyHistories(expected, histories) {
  requireEvidence(Array.isArray(expected) && expected.length === 3 &&
    new Set(expected).size === 3 && Array.isArray(histories) && histories.length === 3);
  const reports = new Set(), remaining = new Set(expected);
  for (const bytes of histories) {
    requireEvidence(Buffer.isBuffer(bytes) && remaining.delete(sha(bytes)));
    const chain = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes));
    diffV3Revisions(chain);
    reports.add(chain.revisions[0].saved.report_id);
  }
  requireEvidence(reports.size === 3);
}

// Source archive provides the same private tuples used to build the index.
// Its existing content digests are independently recomputed at intake.
// Recheck each of the 37 initially metadata-only items against the original
// version and actual bytes. Never pass a report, KB entry or feedback text
// to the member mapper. Only the adopted implementation scores the member.
async function completeInventoryDigest({kb, feedback, readUpload}, index, pins) {
  const rows = [...kb.records].sort((a,b) => a.id - b.id);
  requireEvidence(rows.length === index.knowledge.length);
  const baseline = rows.map((row, i) => index.knowledge[i].basis === 'metadata'
    ? {...row, sha256:null} : row);
  requireEvidence(isDeepStrictEqual(inventory({...kb, records:baseline}, feedback), index));
  const knowledge = [];
  const byRef = new Map(pins.map(pin => [pin.ref,pin]));
  for (const [i, source] of index.knowledge.entries()) {
    if (source.basis !== 'metadata') {
      knowledge.push(source.ref);
      continue;
    }
    const row = rows[i];
    const bytes = await readUpload(row.id, row.version);
    knowledge.push(verifyUpload(row, byRef.get(source.ref), () => bytes).byteRef);
  }
  // Bind all 167 content commitments, both workshop comments and the 32
  // indexed Founder records. The separate exports bind the in-editor events.
  return sha(JSON.stringify([knowledge, index.comments, index.founder.map(x => x.ref)]));
}

// The authenticated archive extends the three integrated chains to earlier
// V2, additional V3 runs, and both Founders' review and correction records.
// Registry and source reader must agree. Never treat an empty set of events
// as evidence of zero edits without the custodian's completeness attestation.
function verifyLearningArchive(lock, archive) {
  requireEvidence(archive?.complete === true && archive.bothFoundersCovered === true &&
    archive.allReviewedReportsCovered === true && archive.currentKnowledgeVerified === true &&
    Array.isArray(archive.entries) && archive.entries.length > 0);
  const refs = archive.entries.map(({kind,bytes}) => {
    requireEvidence(['v2','v3','review','correction','knowledge'].includes(kind) &&
      Buffer.isBuffer(bytes) && bytes.length > 0);
    return [kind,sha(bytes)];
  });
  for (const kind of ['v2','v3','review','correction']) requireEvidence(refs.some(r => r[0] === kind));
  // The historical cohort stays pinned. Additional current records are
  // supplied separately, without replacing or renumbering the original rows.
  const current = archive.currentKnowledge;
  const additions = refs.filter(r => r[0] === 'knowledge').map(r => r[1]);
  requireEvidence(/^[a-f0-9]{64}$/.test(lock.inventoryDigest) && current?.baselineDigest === lock.inventoryDigest &&
    current.count === index.knowledge.length + additions.length &&
    Array.isArray(current.additions) && isDeepStrictEqual(current.additions, additions));
  const coverage = {baselineDigest: current.baselineDigest, count: current.count, additions};
  requireEvidence(lock.learningArchiveDigest === sha(JSON.stringify({coverage,refs})));
}

async function verifyCalibrationEvidence(lock, ref, readAuthenticatedEvidence) {
  try {
    requireEvidence(typeof readAuthenticatedEvidence === 'function');
    const {histories, kb, feedback, readUpload, archive} = await readAuthenticatedEvidence(Object.freeze({...ref}));
    verifyHistories(lock.historyDigests, histories);
    verifyLearningArchive(lock, archive);
    const digest = await completeInventoryDigest({kb, feedback, readUpload}, index, pins);
    requireEvidence(lock.inventoryDigest === digest);
  } catch {
    // Private export parse errors and storage exceptions may contain case data.
    throw Error('V4_CALIBRATION_EVIDENCE_UNAVAILABLE');
  }
}

module.exports = {verifyLearningArchive, verifyCalibrationEvidence, verifyHistories, completeInventoryDigest};
