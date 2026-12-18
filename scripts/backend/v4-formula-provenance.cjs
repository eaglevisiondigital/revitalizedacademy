'use strict';

// Historical evidence only. This module generates no Roadmaps, reads no
// assessment and runs no scorer. The V4 generation runtime is OpenAI only.
const review = require('../../config/roadmap-v4-review-source.json');
const evidence = require('../../config/roadmap-v4-proposal-evidence.json');

// D numbers are one-based positions in the pinned review, never questionnaire
// item numbers. The keys are authoritative across differently ordered forms.
const blend = '0.75 * (100 - P) + 0.25 * S';
const definitions = {
  cellular_hydration: ['water_intake_consistency', 'electrolyte_consistency'],
  systemic_detoxification: ['whole_body_movement', 'walking_regularity'],
  electrobiology_rhythms: ['sleep_wake_consistency'],
  the_living_diet: ['eating_eat_slowly_enough_to_chew_thoroughly', 'eating_eat_while_relatively_relaxed',
    'eating_eat_without_significant_distraction', 'eating_stop_eating_when_comfortably_satisfied',
    'eating_consume_mostly_whole_minimally_processed_foods', 'eating_include_fermented_foods_if_tolerated',
    'eating_avoid_habitual_overeating', 'eating_maintain_an_eating_rhythm_that_works_well_for_you'],
  functional_training: ['training_program'],
  holistic_recovery: ['recovery_behavior_regular_sleep_schedule', 'recovery_behavior_relaxation_decompression',
    'recovery_behavior_rest_days', 'recovery_behavior_walking_light_movement', 'recovery_behavior_mobility',
    'recovery_behavior_breathwork', 'recovery_behavior_appropriate_recovery_after_training', 'qol_sleep'],
  gastrointestinal_renovation: ['fermented_foods', 'fiber_whole_foods', 'qol_digestion'],
  hormone_balancing: [],
  neural_repatterning: ['challenging_learning', 'memory_skill_activities', 'qol_mental_clarity'],
  momentum_regimens: ['routine_friction', 'daily_habit_consistency'],
  mentality_realignment: ['gratitude', 'self_education', 'qol_emotional_well_being'],
  wise_budgeting: ['wellness_budget', 'unexpected_health_expense']
};

function formulaEvidence() {
  const policySha256 = review.policy.sha256;
  if (evidence.founderSha256 !== review.founderSha256 ||
      evidence.questionnairePolicy.sha256 !== policySha256 || evidence.drivers.length !== 12) {
    throw Error('V4_FORMULA_SOURCE_MISMATCH');
  }
  const slots = {};
  for (const [i, {key, rubric}] of evidence.drivers.entries()) {
    if (review.rubrics.drivers[i] !== key || !Object.hasOwn(definitions, key)) {
      throw Error('V4_FORMULA_ORDER_MISMATCH');
    }
    const direct = key === 'momentum_regimens' || key === 'wise_budgeting';
    let formula = blend;
    if (key === 'hormone_balancing') formula = '100 - P';
    if (key === 'momentum_regimens') formula = '0.75 * (100 - routineLimitation) + 0.25 * dailyHabitConsistency';
    if (key === 'wise_budgeting') formula = '(planning + preparedness) / 2';
    slots['D' + (i + 1)] = {
      key, formula, fields: [...definitions[key]], gaps: direct ? [] : ['reportedConcern'],
      source: {policySha256, rubricSha256: rubric.sha256}
    };
  }
  slots.overall = {
    key: 'overall', formula: '0.75 * H + 0.25 * J', fields: ['health_interference'],
    H: '100 - max(globalImpact, 0.75 * max(P) + 0.25 * weightedMean(P))',
    J: '0.80 * weightedMean(S) + 0.20 * (100 - weightedMaximumSupportGap)',
    concernExcludes: ['momentum_regimens', 'wise_budgeting'],
    supportExcludes: ['hormone_balancing', 'wise_budgeting'],
    gaps: [...Object.values(slots).filter(row => row.gaps.length).map(row => row.key + '.reportedConcern'),
      'weightedMaximumSupportGap'],
    source: {policySha256}
  };
  return {
    schema: 'rva-v4-formula-provenance-v1',
    scope: 'Historical verification only. No Roadmaps generated. V4 runtime is OpenAI only.',
    sources: {
      founderSha256: review.founderSha256,
      questionnaire: {...review.policy, adoptionVerified: evidence.adoptionVerified},
      mappedFields: {path: 'scripts/backend/v4-working-math.cjs', lines: [79,140],
        sha256: 'c47cb1f90ca8ad6d77e390c10884e6912cad7391217cb7c748d705111642a82d'},
      factual: {line: review.rubrics.line, sha256: review.rubrics.sha256, status: review.rubrics.status,
        health: 'sqrt((100 - max(burden, functionConcern)) * weightedLifestyle)',
        budgeting: '(planning + preparedness) / 2'},
      historical: {overall: 'H^0.55 * J^0.45', population: '11 fictional B2.1 health Drivers',
        files: review.sourcePins.filter(pin => /\/vitality-roadmap-b21?-engine\.js$/.test(pin.path))
          .map(({path, expectedSha256}) => ({path, sha256: expectedSha256}))}
    },
    // Fields list mapped support and rating inputs. Symptom follow-ups are
    // distinct observations. No invented reduction of them to P is supplied.
    components: {
      P: 'Reported concern. Missing disruption/frequency/persistence composition, aggregation of distinct findings and linkage to the four domain ratings.',
      S: 'Mapped self-reported support from the policy weights or training program scale.',
      weightedMaximumSupportGap: 'Normalization for the ten support constructs is unverified. B2.1 used eleven.'
    },
    slots,
    overallClaim: {formula: '0.5 * D1 + 0.5 * D2', verified: false,
      verdict: 'Unsupported by both cited models. B2.1 counterexamples have equal D1 and D2 but different overall scores.'}
  };
}

module.exports = {formulaEvidence};
if (require.main === module) console.log(JSON.stringify(formulaEvidence(), null, 2));
