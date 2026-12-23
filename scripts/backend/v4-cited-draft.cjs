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
const {bindOpenAI} = require('./v4-openai.cjs');
const {verifyDailyPlan} = require('./v4-daily-plan.cjs');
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
  // Per-call custody. Bind the provider receipt to this exact held revision.
  return async request => {
    let receipt, daily;
    const generate = createFounderDraftGenerator({
      readBoundInput,
      async readApprovedRuntime(ref) {
        requireLock(typeof readApprovedRuntime === 'function');
        const runtime = await readApprovedRuntime(Object.freeze({...ref}));
        requireLock(runtime?.approved === true && runtime.version === ref.version &&
          ['deriveStageSignals','score'].every(name => typeof runtime[name] === 'function'));
        const lock = approvedLock(runtime.calibrationBytes, ref);
        const map = lock.scoreSources;
        // The server wires the isolated fixture explicitly. Never allow a
        // synthetic lock to select that path, even with a matching digest.
        let writer;
        if (syntheticPreview === true) {
          requireLock(lock.synthetic === true && typeof runtime.compose === 'function');
        } else {
          requireLock(lock.synthetic === undefined || lock.synthetic === false);
          await verifyCalibrationEvidence(lock, ref, readAuthenticatedEvidence);
          // All real Roadmaps go through OpenAI. No runtime-supplied writer,
          // no browser override and no alternate service on timeout or refusal.
          writer = bindOpenAI(lock);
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
            let result;
            if (syntheticPreview === true) {
              result = structuredClone(await runtime.compose(input, stage, scores));
            } else {
              ({result, receipt} = await writer(input, stage, scores));
              daily = result.plan.daily;
            }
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
    const output = await generate(request);
    if (syntheticPreview === true) return output;
    requireLock(receipt?.provider === 'openai');
    // The original projection keeps just the two phases and four reviews.
    // Bind the schedule to those same private bytes before hashing the draft.
    const planBytes = JSON.stringify({...JSON.parse(output.planBytes),
      daily:verifyDailyPlan(daily,receipt.citations)});
    const documentBytes = JSON.stringify({...JSON.parse(output.documentBytes),
      planDigest:sha(planBytes), generation:receipt});
    return {...output,planBytes,documentBytes,documentHash:sha(documentBytes)};
  };
}

function createCitedFounderRead({authorizeFounder, readPrivateV4, readCalibrationBytes}) {
  return async request => {
    let lock, planBytes;
    const read = createFounderRead({
      authorizeFounder,
      async readPrivateV4(target, grant) {
        // Resolve from the authorized grant, never a body-supplied version.
        // Keep this asynchronous work inside the two grant checks.
        requireLock(typeof readCalibrationBytes === 'function');
        lock = await readCalibrationBytes(grant.calibrationDigest);
        const saved = await readPrivateV4(target, grant);
        planBytes = saved?.planBytes;
        return saved && {...saved,planBytes};
      }
    });
    const result = await read(request);
    const {document, coachingPlan} = result;
    validateStage(document.healthStage);
    const adopted = approvedLock(lock, document.calibrationRef);
    if (adopted.synthetic !== true) {
      const proof = document.generation;
      requireLock(adopted.architecture?.provider === 'openai' && proof?.provider === 'openai' &&
        nonblank(adopted.openaiModel) && proof.model === adopted.openaiModel &&
        proof.architectureDigest === sha(JSON.stringify(adopted.architecture)) &&
        [proof.requestDigest,proof.responseDigest,proof.responseIdDigest].every(digest) &&
        drivers.every(key => {
          const row = proof.citations?.[key];
          return Array.isArray(row?.fields) && row.fields.length && Array.isArray(row.directions) &&
            row.directions.length === document.roadmap?.drivers?.[key]?.sections?.recommendedNextSteps?.length &&
            row.directions.every(x => nonblank(x?.id) && validRefs(x.refs) && Array.isArray(x.fields) &&
              x.fields.length && x.fields.every(k => row.fields.includes(k)));
        }));
      const changes = proof.initialChanges;
      const eligible = new Set(drivers.flatMap(key => proof.citations[key].directions
        .filter(x => x.id.startsWith('FD27-')).map(x => x.id)));
      requireLock(Array.isArray(changes) && changes.length <= 3 && new Set(changes).size === changes.length &&
        changes.every(id => eligible.has(id)));
      // Only the newer writer requires the schedule. Never synthesize daily
      // guidance for a historical two-phase plan or an unbound extension.
      const plan = JSON.parse(planBytes);
      if (Object.hasOwn(adopted.architecture,'dailyPlan')) {
        requireLock(digest(adopted.architecture.dailyPlan));
        coachingPlan.daily = verifyDailyPlan(plan.daily,proof.citations);
      } else requireLock(!Object.hasOwn(plan,'daily'));
    }
    const map = adopted.scoreSources;
    if (!isDeepStrictEqual(citedScores(document.scores, map), document.scores)) throw Error('V4_SCORE_SOURCE_UNBOUND');
    // Generation checks actual answer membership. The exact document hash
    // binds that result. Recheck completeness against the question catalog
    // here without reading any member answers.
    verifyComposition({...document, plan: coachingPlan}, {assessment: fields});
    return result;
  };
}

module.exports = {createCitedFounderGenerator, createCitedFounderRead};
