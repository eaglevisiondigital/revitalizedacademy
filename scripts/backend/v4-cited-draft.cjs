'use strict';

// Server only. Keep the recovery snapshot unchanged. A registered runtime,
// its adoption and the source inventory must be authenticated independently.
// Neither a source hash nor a complete set of numbers confers approval.
const {createHash} = require('node:crypto');
const {isDeepStrictEqual} = require('node:util');
const {createFounderDraftGenerator, verifyComposition, verifyScores} = require('./v4-founder-draft.cjs');
const {createFounderRead} = require('./v4-founder-read.cjs');
const {rubrics: {drivers}} = require('../../config/roadmap-v4-review-source.json');
const {source, patterns} = require('../../config/roadmap-v4-health-stages.json');
const {verifyCalibrationEvidence} = require('./v4-calibration-evidence.cjs');
const {fields} = require('../../config/roadmap-b4/source-map.json');
const slots = [...drivers, 'overall'];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const nonblank = value => typeof value === 'string' && value.trim().length > 0;
const digest = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const validRefs = refs => Array.isArray(refs) && refs.length > 0 &&
  Array.from(refs).every(digest) && new Set(refs).size === refs.length;
function requireLock(condition) {
  if (!condition) throw Error('V4_CALIBRATION_UNAVAILABLE');
}

// scoreSources is the per-slot source list inside the adopted bytes. These
// hashes refer to actual bytes, not paths, metadata receipts or a list
// supplied by a scoring callback. One source can support multiple slots.
function approvedLock(bytes, ref) {
  requireLock(nonblank(ref?.version) && Buffer.isBuffer(bytes) && sha(bytes) === ref.digest);
  let lock;
  try { lock = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes)); }
  catch { throw Error('V4_CALIBRATION_UNAVAILABLE'); }
  requireLock(lock?.version === ref.version && lock.status === 'approved' && lock.approved === true &&
    (lock.unresolved === undefined || (Array.isArray(lock.unresolved) && lock.unresolved.length === 0)));
  const map = lock.scoreSources;
  requireLock(map && Object.keys(map).length === slots.length && slots.every(key =>
    Object.hasOwn(map, key) && validRefs(map[key])));
  return lock;
}

function validateStage(stage) {
  if (!patterns.some(({stage: label, priorities, context}) =>
    isDeepStrictEqual(stage, {stage: label, priorities, context, source}))) throw Error('V4_STAGE_UNRESOLVED');
}

function citedScores(scores, map) {
  verifyScores(scores);
  function row(key) {
    const {value, calibrationRefs} = key === 'overall' ? scores.overall : scores.drivers[key];
    if (!validRefs(calibrationRefs) || calibrationRefs.some(ref => !map[key].includes(ref))) {
      throw Error('V4_SCORE_SOURCE_UNBOUND');
    }
    return {value, missingInputs: [], calibrationRefs: [...calibrationRefs]};
  }
  return {drivers: Object.fromEntries(drivers.map(key => [key, row(key)])),
    overall: row('overall'), calculatedDriverCount: drivers.length, overallCalculated: true};
}

function createCitedFounderGenerator({readApprovedRuntime, readBoundInput, readCalibrationSource,
  readAuthenticatedEvidence, syntheticPreview = false}) {
  return createFounderDraftGenerator({
    readBoundInput,
    async readApprovedRuntime(ref) {
      requireLock(typeof readApprovedRuntime === 'function');
      const runtime = await readApprovedRuntime(Object.freeze({...ref}));
      requireLock(runtime?.approved === true && runtime.version === ref.version &&
        ['deriveStageSignals','score','compose'].every(name => typeof runtime[name] === 'function'));
      const lock = approvedLock(runtime.calibrationBytes, ref);
      const map = lock.scoreSources;
      // The server wires the isolated fixture explicitly. Never allow a
      // synthetic lock to select that path, even with a matching digest.
      if (syntheticPreview === true) {
        requireLock(lock.synthetic === true);
      } else {
        requireLock(lock.synthetic === undefined || lock.synthetic === false);
        await verifyCalibrationEvidence(lock, ref, readAuthenticatedEvidence);
      }
      // Resolve every approved reference before accessing the bound input.
      // No user-selected path, module loading, legacy calculator or network fallback.
      requireLock(typeof readCalibrationSource === 'function');
      for (const hash of new Set(Object.values(map).flat())) {
        const bytes = await readCalibrationSource(hash);
        if (!Buffer.isBuffer(bytes) || !bytes.length || sha(bytes) !== hash) {
          throw Error('V4_CALIBRATION_SOURCE_UNAVAILABLE');
        }
      }
      return {
        version: runtime.version, approved: runtime.approved, calibrationBytes: runtime.calibrationBytes,
        deriveStageSignals: input => runtime.deriveStageSignals(input),
        async score(input, stage) {
          validateStage(stage);
          return citedScores(structuredClone(await runtime.score(input, stage)), map);
        },
        async compose(input, stage, scores) {
          const result = structuredClone(await runtime.compose(input, stage, scores));
          verifyComposition(result, input);
          // Do not store raw answers, debug data or plan fields beside the
          // public-facing sections, even inside a held Founder document.
          result.roadmap.drivers = Object.fromEntries(drivers.map(key => {
            const {whatYourAnswersSuggest, whyThisMatters, recommendedNextSteps} = result.roadmap.drivers[key].sections;
            return [key, {sections: {whatYourAnswersSuggest, whyThisMatters, recommendedNextSteps}}];
          }));
          return result;
        }
      };
    }
  });
}

function createCitedFounderRead({authorizeFounder, readPrivateV4, readCalibrationBytes}) {
  return async request => {
    let lock;
    const read = createFounderRead({
      authorizeFounder,
      async readPrivateV4(target, grant) {
        // Resolve from the authorized grant, never a body-supplied version.
        // Keep this asynchronous work inside the two grant checks.
        requireLock(typeof readCalibrationBytes === 'function');
        lock = await readCalibrationBytes(grant.calibrationDigest);
        return readPrivateV4(target, grant);
      }
    });
    const result = await read(request);
    const {document, coachingPlan} = result;
    validateStage(document.healthStage);
    const map = approvedLock(lock, document.calibrationRef).scoreSources;
    if (!isDeepStrictEqual(citedScores(document.scores, map), document.scores)) throw Error('V4_SCORE_SOURCE_UNBOUND');
    // Generation checks actual answer membership. The exact document hash
    // binds that result. Recheck completeness against the question catalog
    // here without reading any member answers.
    verifyComposition({...document, plan: coachingPlan}, {assessment: fields});
    return result;
  };
}

module.exports = {createCitedFounderGenerator, createCitedFounderRead};
