'use strict';

// Private TEST composition root. No client payload can supply a score, stage,
// source, writer, other member's identity, calibration or storage connection.
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {verifyTestSession} = require('./v4-test-session.cjs');
const {createFounderStore} = require('./v4-founder-store.cjs');
const {createRoadmapLookup,createSnapshotReader} = require('./v4-roadmap-lookup.cjs');
const {mapMemberInput} = require('./v4-member-input.cjs');
const {createCitedFounderGenerator} = require('./v4-cited-draft.cjs');
const {founderSha256} = require('../../config/roadmap-v4-review-source.json');
const {knowledge} = require('../../config/roadmap-v4-inventory.json');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const check = ok => { if (!ok) throw Error('V4_CALIBRATION_UNAVAILABLE'); };

// Additional to the existing OpenAI architecture lock. Pin the precise
// scoring implementation, B4 adapter and expanded evidence rules together.
function runtimeDigest() {
  const files = [
    './v4-test-session.cjs', './v4-founder-runtime.cjs', './v4-founder-store.cjs', './v4-founder-store.sql',
    './v4-roadmap-lookup.cjs', './v4-roadmap-snapshot.sql', './v4-working-math.cjs',
    '../../js/vitality-roadmap-b21-engine.js', '../../VITALITY-ROADMAP-FOUNDER-SCORING-WORKBOOK.md',
    '../../member/intake/questions.js', './v4-assessment-scoring.cjs', './v4-driver-formulas.cjs',
    './v4-verify-recovery.cjs', './v4-policy-evidence.cjs', './v4-review-source.cjs',
    './v4-migration-inventory.cjs', '../../config/roadmap-v4-migration-inventory.json',
    './v4-extended-evidence.cjs', '../../config/roadmap-v4-extended-evidence.json', '../../js/vitality-roadmap-b4-coverage.js',
    '../../config/roadmap-b4/source-map.json'
  ];
  return sha(JSON.stringify(files.map(file => [file,sha(readFileSync(require.resolve(file)))])));
}

function adopted(request) {
  let lock;
  try { lock = JSON.parse(request.calibrationBytes); } catch { check(false); }
  check(sha(request.calibrationBytes) === request.digest && lock?.approved === true &&
    lock.status === 'approved' && lock.complete === true && lock.scope === 'private_founder_review' &&
    lock.synthetic !== true && typeof lock.runtimeDigest === 'string' && lock.runtimeDigest === runtimeDigest());
  return lock;
}

// The existing evidence verifier authenticates the 37 original metadata gaps.
// Rehash the other 130 bodies here, including HTML in its exact UTF-8 bytes.
// Never ask a generative model to reconstruct a missing source.
async function verifyOriginalBodies({kb,readUpload,readDocument}) {
  const rows = [...kb.records].sort((a,b) => a.id - b.id);
  check(rows.length === knowledge.length);
  for (const [i,source] of knowledge.entries()) {
    if (source.basis === 'metadata') continue;
    const row = rows[i];
    const bytes = source.basis === 'html-utf8' ? await readDocument(row.id) :
      await readUpload(row.id,row.version);
    check(Buffer.isBuffer(bytes) && bytes.length && sha(bytes) === row.sha256);
  }
}

function verifyReplayBinding(lock, {replayCases:entries,extended}) {
  try {
    check(Array.isArray(entries) && entries.length === 3);
    const october = entries.filter(entry => entry.octoberReview);
    check(october.length === 1 && october[0].historyDigest === extended.caseHistoryDigest);
    const tuples = entries.map(({reportId,sourceFingerprint,historyDigest,justynVersions,inputDigest,octoberReview}) =>
      [reportId,sourceFingerprint,historyDigest,justynVersions,inputDigest,!!octoberReview]);
    check(lock.replayCasesDigest === sha(JSON.stringify(tuples)));
  } catch { throw Error('V4_CORRECTIONS_UNRESOLVED'); }
}

function createFounderRuntime(options) {
  const store = createFounderStore({verifySession:verifyTestSession, ...options});
  async function readCalibrationSource(ref) {
    try { return await options.readCalibrationSource(ref); }
    catch { throw Error('V4_CALIBRATION_SOURCE_UNAVAILABLE'); }
  }
  const readSnapshot = createSnapshotReader(options);
  async function generate({session,reportId}) {
    const target = Object.freeze({session,reportId});
    const request = await store.request(target);
    const lock = adopted(request);
    const {binding,digest} = request;
    const calibrationRef = {version:lock.version,digest};
    let scoring, authenticated;
    const lookup = createRoadmapLookup({
      async readMemberHealthQuestions(bound) {
        await store.recheck(target,request);
        return readSnapshot(bound, {actor:request.actor,grantId:request.grantId,reportId,
          revision:request.revision,projectionDigest:request.projectionDigest});
      }
    });
    const generateDraft = createCitedFounderGenerator({
      readCalibrationSource,
      async readBoundInput(bound) {
        // This callback runs only after the entire archived cohort and
        // implementation are verified. No member read if even one applicable
        // score correction fails to reproduce or a reviewed case is missing.
        verifyReplayBinding(lock,authenticated);
        const replay = await scoring.checkCorrections(authenticated.histories,authenticated.replayCases);
        if (replay?.complete !== true) throw Error('V4_CORRECTIONS_UNRESOLVED');
        return lookup(bound);
      },
      async readApprovedRuntime() {
        const founder = await readCalibrationSource(founderSha256);
        check(Buffer.isBuffer(founder) && sha(founder) === founderSha256);
        const {createAssessmentScoring} = require('./v4-assessment-scoring.cjs');
        scoring = createAssessmentScoring(founder);
        const {deriveStageSignals,score} = scoring;
        return {approved:true, version:lock.version, calibrationBytes:Buffer.from(request.calibrationBytes),
          deriveStageSignals, score};
      },
      async readAuthenticatedEvidence(ref) {
        const evidence = await options.readAuthenticatedEvidence(ref);
        const {verifyExtendedEvidence} = require('./v4-extended-evidence.cjs');
        await verifyExtendedEvidence(lock,evidence.extended);
        const refs = new Set(evidence.extended.entries.map(row => row.ref));
        check(lock.editorialDirections.every(row => row.sourceRefs.every(ref => refs.has(ref))));
        await verifyOriginalBodies(evidence);
        await require('./v4-migration-inventory.cjs').verifyMigration(evidence.extended);
        authenticated = evidence;
        return evidence;
      }
    });
    const generated = await generateDraft({binding,calibrationRef});
    // The TEST snapshot can change or expire during generation. Recheck its
    // two revisions and content. No live member lookup is implied here.
    const current = await lookup(binding);
    const {scoringInput} = mapMemberInput(current,binding);
    const doc = JSON.parse(generated.documentBytes);
    if (sha(JSON.stringify([binding,scoringInput])) !== doc.sourceDigest) throw Error('V4_MEMBER_BINDING_MISMATCH');
    return store.save(target,request,generated);
  }
  return Object.freeze({generate,read:store.read,inbox:store.inbox});
}
module.exports = {createFounderRuntime,runtimeDigest,verifyOriginalBodies,verifyReplayBinding};
