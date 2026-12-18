'use strict';

// Offline, read-only receipt. A successful result attests to the inventory,
// never to adoption of a calibration or permission to read a member.
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {readFileSync, realpathSync} = require('node:fs');
const {resolve, sep} = require('node:path');
const {isDeepStrictEqual} = require('node:util');
const {inspectSourcePins} = require('./v4-review-source.cjs');
const {inventory} = require('./v4-source-inventory.cjs');
const root = resolve(__dirname, '../..');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const filename = 'config/roadmap-v4-recovery.json';
const expected = '4c79600c0a523054691e0ae771159dca7b1933f3f9b1c6bd8625d026c0355396';
const check = ok => { if (!ok) throw Error('V4_RECOVERY_MISMATCH'); };

// The intake wording and skip control changed on main after the recovery.
// Pin both current assets and PR 392's exact Git blobs independently.
const latest = {
  "member/intake/questions.js": "ed3fa430bc902e1a224d6016f6fb7b4ef0166b6e78348336fcdc80c586be73c5",
  "member/intake/health-guide.js": "ab027713d30797820ef7fb3b5b2a356cc777aea75865fcb0d129fbab70626937"
};

function verifyRecovery({archive = false, privateSources} = {}) {
  const raw = readFileSync(resolve(root, filename));
  check(sha(raw) === expected);
  const source = JSON.parse(raw);
  check(source.status === 'incomplete' && source.approved === false);
  for (const [path, digest] of Object.entries(source.localSha256)) {
    const file = resolve(root, path);
    check(file.startsWith(root + sep) && realpathSync(file) === file);
    if (Object.hasOwn(latest, path)) {
      check(sha(readFileSync(file)) === latest[path]);
      const archived = resolve(root,'config/roadmap-v4-pr392',path.split('/').at(-1) + '.source');
      check(realpathSync(archived) === archived && sha(readFileSync(archived)) === digest);
    } else check(sha(readFileSync(file)) === digest);
  }
  if (archive) {
    for (const row of source.archive) {
      const bytes = execFileSync('git', ['show', row.commit + ':' + row.path], {cwd: root});
      check(sha(bytes) === row.sha256);
    }
  }
  const index = JSON.parse(readFileSync(resolve(root, source.knowledge.index)));
  if (privateSources) {
    check(isDeepStrictEqual(inventory(privateSources.kb, privateSources.feedback), index));
  }
  const original = require('../../config/roadmap-v4-review-source.json');
  const pins = inspectSourcePins(Object.fromEntries(original.sourcePins.map(row => [row.path, row.expectedSha256])));
  check(isDeepStrictEqual(pins, original.sourcePins));
  const founder = require('../../config/roadmap-narrative/founder-direction-v2.json');
  check(founder.founderSource.documentSha256 === source.founderEvidence.supplement.sha256);
  const {loadedDirections} = require('../../js/vitality-roadmap-v2-gate.cjs').verifyRuleset();
  check(loadedDirections === source.founderEvidence.supplement.verifiedPassages);
  const later = index.knowledge.filter(row => row.later);
  const complete = rows => rows.filter(row => row.basis !== 'metadata').length;
  return {
    version: source.version, digest: expected, status: source.status, approved: false,
    localVerified: Object.keys(source.localSha256).length,
    archiveVerified: archive ? source.archive.length : 0, privateIndexRecomputed: !!privateSources,
    sourcePinsMatched: pins.filter(p => p.status === 'matched').length,
    sourcePinsMissing: pins.filter(p => p.status === 'missing').map(p => p.path),
    loadedDirections, feedbackItems: index.founder.length, questionDecisions: source.founderEvidence.questionnaire.decisions.length,
    knowledge: {records: index.knowledge.length, contentHashes: complete(index.knowledge),
      later: later.length, laterContentHashes: complete(later)},
    unresolved: source.unresolved
  };
}
module.exports = {verifyRecovery};
if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    check(args.length === 0 || (args.length === 1 && args[0] === '--archive'));
    console.log(JSON.stringify(verifyRecovery({archive: !!args.length}), null, 2));
  } catch {
    console.error('V4 recovery evidence failed verification.');
    process.exitCode = 1;
  }
}
