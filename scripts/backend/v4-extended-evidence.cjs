'use strict';

// This runs on the server after the archive reader authenticates custody,
// scope, authors and event signatures. A digest cannot establish those facts.
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const pinned = 'c22fa9da5147c88963391e37787a58fed39421f40b73d13ac662e285d06c6add';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value));
const valid = ref => typeof ref === 'string' && /^[a-f0-9]{64}$/.test(ref);
const fail = () => { throw Error('V4_EXTENDED_EVIDENCE_UNAVAILABLE'); };
function check(ok) { if (!ok) fail(); }
function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

function extendedEvidence() {
  const bytes = readFileSync(require.resolve('../../config/roadmap-v4-extended-evidence.json'));
  check(sha(bytes) === pinned);
  return freeze({...JSON.parse(bytes),digest:pinned});
}

// Receipt arrays contain only commitments. This replays the private intake
// crosswalk separately from the full, authenticated byte verification.
function verifyExtendedReceipts(exact, gaps) {
  const {exactCount,exactDigest,gapCount,gapDigest} = extendedEvidence().commitments;
  check(Array.isArray(exact) && exact.length === exactCount && digest(exact) === exactDigest);
  check(Array.isArray(gaps) && gaps.length === gapCount && digest(gaps) === gapDigest);
  return Object.freeze({exact:exactCount,gaps:gapCount});
}

// Keep the dated observations immutable. New originals are appended, never
// inserted over a missing position. Even a later exclusion needs its own
// authenticated decision document, retained outside the public repository.
function verifyExtendedEvidence(lock, extended) {
  try {
    const base = extendedEvidence();
    check(lock?.approved === true && valid(lock.extendedDigest) &&
      extended?.from === base.from && extended.through === base.through &&
      extended.complete === true && extended.fullFounderHistory === true &&
      extended.migrationInventoryComplete === true && extended.allCorrectionsCovered === true &&
      Array.isArray(extended.entries) && Array.isArray(extended.resolutions));
    const seen = new Map();
    const entries = Array.from(extended.entries, ({kind,ref,bytes}) => {
      check(['basecamp','drive','event','notice','original','history','decision'].includes(kind) &&
        valid(ref) && !seen.has(ref) && Buffer.isBuffer(bytes) && bytes.length);
      const row = {kind,ref,bytes:bytes.length,sha:sha(bytes)};
      seen.set(ref,row);
      return row;
    });
    const {exactCount} = base.commitments;
    const resolutions = Array.from(extended.resolutions, ({row,ref,status,evidenceRef}) => {
      const evidence = seen.get(evidenceRef);
      check(evidence && evidenceRef !== ref);
      // The case and the coverage attestations cannot be waived. Multiple
      // checks on the same authenticated canonical export may cite one file.
      if (row.startsWith('H')) {
        check(status === 'verified' && evidence.kind === 'history' &&
          evidence.sha === extended.caseHistoryDigest && lock.historyDigests.includes(evidence.sha));
      } else if (row.startsWith('Y')) {
        check(status === 'verified' && evidence.kind === 'history');
      } else {
        check((status === 'verified' && evidence.kind === 'original') ||
          (status === 'excluded' && evidence.kind === 'decision'));
      }
      return {row,ref,status,evidenceRef};
    });
    verifyExtendedReceipts(entries.slice(0,exactCount),resolutions.map(({row,ref}) => ({row,ref})));
    check(Array.isArray(extended.applied) && extended.applied.length === base.precedence.length);
    const applied = Array.from(extended.applied, ({id,winner},i) => {
      const rule = base.precedence[i];
      check(id === rule.id && winner === rule.after && seen.has(rule.before) && seen.has(winner));
      return {id,winner};
    });
    check(digest({baseline:pinned,entries,resolutions,applied,caseHistoryDigest:extended.caseHistoryDigest})
      === lock.extendedDigest);
    return true;
  } catch {
    // Suppress all source reader, parse and validation details.
    fail();
  }
}

module.exports = {extendedEvidence, verifyExtendedReceipts, verifyExtendedEvidence};
