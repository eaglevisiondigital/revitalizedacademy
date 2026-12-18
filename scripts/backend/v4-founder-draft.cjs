'use strict';

// Private server integration. No HTTP handler, environment credentials,
// publication action or fallback to a legacy calculator. These ports belong
// to the trusted Founder runtime, never to a browser or questionnaire.
const {createHash} = require('node:crypto');
const {createV4DraftGenerator} = require('./v4-draft-generation.cjs');
const {mapMemberInput} = require('./v4-member-input.cjs');
const {approvedPresentation, coachingPlanContent} = require('./v4-review-projection.cjs');
const {rubrics: {drivers}} = require('../../config/roadmap-v4-review-source.json');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const nonblank = v => typeof v === 'string' && v.trim().length > 0;
const exactDrivers = rows => rows && Object.keys(rows).length === drivers.length &&
  drivers.every(key => Object.hasOwn(rows, key));
const held = Object.freeze({state: 'unreviewed', clientVisible: false,
  delivery: 'held', email: 'held', export: 'held'});

// Mirrors the deployed private review contract. Never average, round, replace
// missing values with zero, or use proposals in place of original scores.
function verifyScores(scores) {
  const valid = row => Number.isFinite(row?.value) && row.value >= 0 && row.value <= 100 &&
    Array.isArray(row.missingInputs) && row.missingInputs.length === 0;
  if (scores?.calculatedDriverCount !== drivers.length || scores.overallCalculated !== true ||
      !exactDrivers(scores.drivers) || !drivers.every(key => valid(scores.drivers[key])) ||
      !valid(scores.overall)) throw Error('V4_SCORES_INCOMPLETE');
}

function verifyComposition({roadmap, presentation, plan}, input) {
  if (!nonblank(roadmap?.summary) || !exactDrivers(roadmap.drivers)) throw Error('V4_INCOMPLETE');
  for (const key of drivers) {
    const sections = roadmap.drivers[key]?.sections;
    if (!nonblank(sections?.whatYourAnswersSuggest) || !nonblank(sections.whyThisMatters) ||
        !Array.isArray(sections.recommendedNextSteps) || !sections.recommendedNextSteps.length ||
        !Array.from(sections.recommendedNextSteps).every(nonblank)) throw Error('V4_INCOMPLETE');
  }
  // The V4 presentation cites the bound questionnaire. Use the actual answer
  // keys instead of accepting the composer's own list of valid evidence.
  approvedPresentation(presentation, Object.keys(input.assessment));
  // Validate content before a report ID exists. Storage must bind both snapshots.
  return coachingPlanContent(plan);
}

function createFounderDraftGenerator({readApprovedRuntime, readBoundInput}) {
  // readApprovedRuntime must resolve an independently authorized registry
  // entry with the original bytes and the exact approved implementation.
  // A recovery inventory is never a lock, even if its digest is correct.
  return async function generate({calibrationRef, binding}) {
    const target = Object.freeze(Object.fromEntries(
      ['contact_id','member_user','source','revision','roadmap_revision'].map(k => [k, binding?.[k]])));
    let runtime, input;
    const generateDraft = createV4DraftGenerator({
      async readLockedCalibration(ref) {
        runtime = await readApprovedRuntime(ref);
        if (runtime?.version !== ref.version || runtime.approved !== true ||
            !Buffer.isBuffer(runtime.calibrationBytes) || sha(runtime.calibrationBytes) !== ref.digest ||
            ['deriveStageSignals','score','compose'].some(k => typeof runtime[k] !== 'function')) {
          throw Error('V4_CALIBRATION_UNAVAILABLE');
        }
        let calibration;
        try {
          calibration = JSON.parse(runtime.calibrationBytes.toString('utf8'));
        } catch { throw Error('V4_CALIBRATION_UNAVAILABLE'); }
        if (calibration?.version !== ref.version || calibration.status !== 'approved' ||
            calibration.approved === false || calibration.unresolved?.length) {
          throw Error('V4_CALIBRATION_UNAVAILABLE');
        }
        return Object.freeze({...calibration, digest: ref.digest});
      },
      async deriveScoringInputs() {
        const record = await readBoundInput(target);
        input = mapMemberInput(record, target).scoringInput;
        const observations = await runtime.deriveStageSignals(structuredClone(input));
        return {observations, scoringInput: input};
      },
      async computeTotalHealthScore(mapped, stage) {
        const scores = structuredClone(await runtime.score(structuredClone(mapped), stage));
        verifyScores(scores);
        return scores;
      },
      async composeDraft({calibration, healthStage, totalHealthScore}) {
        const result = structuredClone(await runtime.compose(structuredClone(input), healthStage, structuredClone(totalHealthScore)));
        const plan = verifyComposition(result, input);
        const document = {
          calibrationRef: {version: calibration.version, digest: calibration.digest},
          sourceDigest: sha(JSON.stringify([target, input])),
          sourceRevisions: {assessment: input.roadmapRevision, intake: input.profileRevision},
          roadmap: {summary: result.roadmap.summary, drivers: result.roadmap.drivers},
          presentation: {
            strengths: result.presentation.strengths.map(({text, evidenceRefs}) => ({text, evidenceRefs})),
            priorities: result.presentation.priorities.map(({driver, reason, evidenceRefs}) => ({driver, reason, evidenceRefs}))
          },
          healthStage,
          scores: totalHealthScore, review: held
        };
        // Separate objects for the same private revision. No lead projection
        // or member record is created here. Persist together or neither.
        const planBytes = JSON.stringify(plan);
        document.planDigest = sha(planBytes);
        const documentBytes = JSON.stringify(document);
        return {documentBytes, documentHash: sha(documentBytes), planBytes};
      }
    });
    return generateDraft({calibrationRef: {...calibrationRef}});
  };
}

module.exports = {createFounderDraftGenerator, verifyScores, verifyComposition};
