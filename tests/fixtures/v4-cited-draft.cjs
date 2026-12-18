'use strict';

// Test only. Never accepts a supplied questionnaire, score, calibration,
// session or member. The arithmetic comes from an existing fictional B2.1
// measurement case. It is independent of the synthetic questionnaire.
// The test lock exercises custody checks and carries no Founder adoption.
const {readFileSync} = require('node:fs');
const {createHash} = require('node:crypto');
const {strictEqual} = require('node:assert/strict');
const {isDeepStrictEqual} = require('node:util');
const {mapMemberInput} = require('../../scripts/backend/v4-member-input.cjs');
const {fictionalMember} = require('./v4-member.cjs');
const {createCitedFounderGenerator} = require('../../scripts/backend/v4-cited-draft.cjs');
const {cases} = require('../../js/vitality-roadmap-b21-scenarios.js');
const {calculate} = require('../../js/vitality-roadmap-b21-engine.js');
const {rules} = require('../../config/roadmap-narrative/v1.json');
const {drivers} = require('../../config/roadmap-v4-review-source.json').rubrics;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const version = 'fictional-b21-cognitive-review-only';
const scenario = cases.find(item => item.id === 'b21_cognitive');
const sources = new Map([
  '../../js/vitality-roadmap-b2-engine.js', '../../js/vitality-roadmap-b21-engine.js',
  '../../js/vitality-roadmap-b2-scenarios.js', '../../js/vitality-roadmap-b21-scenarios.js'
].map(path => {
  const bytes = readFileSync(require.resolve(path));
  return [sha(bytes), bytes];
}));

function fictionalCalibrationBytes() {
  return Buffer.from(JSON.stringify({
    version, status: 'approved', approved: true, synthetic: true,
    scoreSources: Object.fromEntries([...drivers, 'overall'].map(key => [key, [...sources.keys()]]))
  }));
}

function fictionalScores() {
  const result = calculate(scenario.input);
  strictEqual(result.policyApproved, false);
  strictEqual(result.overall.candidateBand, scenario.expected.candidateBand);
  const row = value => ({value, missingInputs: [], calibrationRefs: [...sources.keys()]});
  return {
    drivers: Object.fromEntries(drivers.map(key => [key, row(result.drivers[key].score)])),
    overall: row(result.overall.displayScore), overallCalculated: true, calculatedDriverCount: drivers.length
  };
}

function fictionalComposition() {
  // Reuse the existing review fixture and candidate copy verbatim. The
  // preview is a rendering exercise, not a personalized prescription.
  const priorities = ['cellular_hydration','holistic_recovery','functional_training'];
  const evidenceRefs = ['primary_goals'];
  return {
    roadmap: {
      summary: scenario.questionnaireNotice,
      drivers: Object.fromEntries(drivers.map(key => [key, {sections: {
        whatYourAnswersSuggest: rules[key].interpretation, whyThisMatters: rules[key].discussion,
        recommendedNextSteps: [rules[key].firstStep]
      }}]))
    },
    presentation: {
      strengths: [{text: 'You are already protecting time for a routine you value.', evidenceRefs}],
      priorities: priorities.map(driver => ({driver, reason: rules[driver].interpretation, evidenceRefs}))
    },
    plan: {
      phases: [
        {from: 1, through: 10, title: 'Practice and adjust', guidance: rules.momentum_regimens.firstStep},
        {from: 11, through: 40, title: 'Continue and review', guidance: rules.momentum_regimens.discussion}
      ],
      reviews: [...priorities, 'momentum_regimens'].map((key, index) => ({
        day: [10,20,30,40][index], title: rules[key].topic, guidance: rules[key].discussion
      }))
    }
  };
}

function fictionalRuntime() {
  const {binding, record} = fictionalMember();
  const expected = mapMemberInput(record, binding).scoringInput;
  return {
    version, approved: true, calibrationBytes: fictionalCalibrationBytes(),
    deriveStageSignals(input) {
      if (!isDeepStrictEqual(input, expected)) throw Error('V4_SYNTHETIC_FIXTURE_ONLY');
      return {mostlyBrainSymptoms: true, issuesLimitedToBrain: true};
    },
    score: fictionalScores, compose: fictionalComposition
  };
}

function fictionalSource(ref) {
  return sources.has(ref) ? Buffer.from(sources.get(ref)) : null;
}

async function fictionalDraft() {
  const {binding, record} = fictionalMember();
  const generate = createCitedFounderGenerator({
    syntheticPreview: true,
    readApprovedRuntime: fictionalRuntime, readBoundInput: () => record, readCalibrationSource: fictionalSource
  });
  return generate({binding, calibrationRef: {version, digest: sha(fictionalCalibrationBytes())}});
}

module.exports = {fictionalDraft, fictionalCalibrationBytes, fictionalRuntime, fictionalSource};
