'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {writingRules, writingContext} = require('../scripts/backend/v4-writing-rules.cjs');
const {mapMemberInput} = require('../scripts/backend/v4-member-input.cjs');
const {fictionalMember} = require('./fixtures/v4-member.cjs');
const {manifest} = require('../js/vitality-roadmap-founder-direction.cjs');
const {fields} = require('../config/roadmap-b4/source-map.json');
const {rules} = require('../config/roadmap-narrative/v1.json');
const recovery = require('../config/roadmap-v4-recovery.json');
const inventory = require('../config/roadmap-v4-inventory.json');

const sha = text => createHash('sha256').update(text).digest('hex');
const safe = {urgent_safety_flag: ['No'], self_harm_safety_flag: ['No']};
const context = answers => writingContext({assessment: {...safe, ...answers}});
function fixture() {
  const {record, binding} = fictionalMember();
  return mapMemberInput(record, binding).scoringInput;
}

test('writing instructions are immutable, unique and traceable to recovered material', () => {
  assert.ok(Object.isFrozen(writingRules));
  assert.equal(new Set(writingRules.map(r => r.id)).size, writingRules.length);
  for (const rule of writingRules) {
    assert.deepEqual(Object.keys(rule), ['id', 'instruction', 'refs']);
    assert.ok(Object.isFrozen(rule) && Object.isFrozen(rule.refs));
    assert.ok(rule.instruction.trim() && rule.refs.length);
    assert.ok(rule.refs.every(ref => /^[a-f0-9]{64}$/.test(ref)));
  }
  const refs = new Set(writingRules.flatMap(rule => rule.refs));
  const {guide, practical, established} = recovery.founderEvidence.syntheticV3;
  for (const ref of [guide, practical, established,
    ...[23, 79, 88, 130].map(row => inventory.knowledge[row - 1].ref),
    ...[25, 26, 27, 28, 29, 30, 31, 32].map(row => inventory.founder[row - 1].ref)]) assert.ok(refs.has(ref));
  assert.doesNotMatch(JSON.stringify(writingRules), /https?:\/\/|@/);
});

test('both safety answers must be present and explicitly negative', () => {
  for (const key of Object.keys(safe)) {
    for (const value of [undefined, 'No', [], ['No', 'No'], ['No', 'Yes'], ['Yes'], ['unknown'], [null]]) {
      assert.throws(() => context({[key]: value}), /V4_WRITING_SAFETY_HOLD/);
    }
  }
  assert.throws(() => writingContext({assessment: Object.create(safe)}), /V4_WRITING_SAFETY_HOLD/);
  assert.throws(() => writingContext(null), /V4_WRITING_SAFETY_HOLD/);
});

test('mapped fictional assessment returns twelve traceable Drivers, isolated review topics and private plan limits', () => {
  const input = fixture();
  const original = structuredClone(input);
  const result = writingContext(input, {stage: 'Dysregulated', context: 'not forwarded'});
  assert.deepEqual(input, original);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  assert.equal(result.stage, 'Dysregulated');
  assert.deepEqual(Object.keys(result.drivers), manifest.rules.map(rule => rule.driver));
  assert.equal(Object.keys(result.drivers).length, 12);
  assert.deepEqual(result.limits, {
    strengths: [1, 2], priorities: [3, 4], maxSimultaneousChanges: 3,
    phases: [{from: 1, through: 10, title: 'Practice and adjust'}, {from: 11, through: 40, title: 'Continue and review'}],
    reviewDays: [10, 20, 30, 40]
  });
  for (const {driver, actions} of manifest.rules) {
    const row = result.drivers[driver];
    assert.ok(row.steps.length > 0);
    for (const [key, values] of Object.entries(row.fields)) {
      assert.ok(values.every(value => fields[key].options.includes(value) && input.assessment[key].includes(value)));
    }
    for (const step of row.steps) {
      assert.ok(step.evidenceRefs.length && step.evidenceRefs.every(key => Object.hasOwn(row.fields, key)));
      assert.equal(step.refs[1], sha(step.text));
      if (step.id.startsWith('REVIEW-')) {
        assert.equal(row.steps.length, 1);
        assert.equal(step.text, rules[driver].discussion);
        assert.equal(step.refs[0], recovery.localSha256['config/roadmap-narrative/v1.json']);
      } else {
        const action = actions.find(action => action.id === step.id);
        assert.equal(action.status, 'founder_direction_proposed_for_contextual_review');
        assert.ok(!action.ownerDecision);
        assert.equal(step.text, action.text);
        assert.deepEqual(step.refs, [action.source.sourceDocumentSha256, action.source.textSha256]);
      }
    }
  }
  result.limits.phases[0].title = 'mutated';
  assert.equal(writingContext(input, 'Impaired').limits.phases[0].title, 'Practice and adjust');
});

test('context rejects extraneous identifiers, untrusted free text, unknown answers and self-selected stages', () => {
  const sentinel = 'PRIVATE-DATA-DO-NOT-COPY';
  const input = {
    intake: {notes: sentinel}, provenance: {owner: sentinel}, profileRevision: sentinel,
    assessment: {...safe, primary_goals: ['Mobility', 'Other'], ninety_day_goal: [sentinel],
      [sentinel]: ['No'], self_perceived_spectrum: ['Impaired'], water_intake_consistency: ["I don't know"],
      hydration_symptoms: ['Dry mouth', sentinel], monthly_health_spending: ['$2,500+'],
      health_interference: ['Not at all', sentinel], routine_friction: [sentinel], hormone_pathway: ['Male']}
  };
  const result = writingContext(input, {stage: sentinel});
  assert.ok(!JSON.stringify(result).includes(sentinel));
  assert.equal(result.stage, null);
  assert.deepEqual(result.shared, {primary_goals: ['Mobility']});
  assert.deepEqual(result.drivers.functional_training.goalMatches, ['Mobility']);
  assert.deepEqual(result.drivers.wise_budgeting.goalMatches, []);
  for (const {fields, steps} of Object.values(result.drivers)) {
    assert.deepEqual(fields, {});
    assert.deepEqual(steps, []);
  }
});

test('only the live screen can supply symptom details and a review topic', () => {
  const answers = {hormone_pathway: ['Male'], hormone_pregnancy_symptoms: ['Low energy'],
    hormone_pregnancy_low_energy_disruption: ['Severe'], hydration_dry_mouth_disruption: ['Severe'],
    hydration_symptoms: ['Dry mouth', 'None of these']};
  assert.deepEqual(context(answers).drivers.hormone_balancing.fields, {});
  assert.deepEqual(context(answers).drivers.cellular_hydration.fields, {});
  const current = context({...answers, hormone_pathway: ['Pregnant']}).drivers.hormone_balancing;
  assert.equal(current.steps.length, 1);
  assert.match(current.steps[0].id, /^REVIEW-/);
  assert.deepEqual(current.steps[0].evidenceRefs, ['hormone_pregnancy_symptoms', 'hormone_pregnancy_low_energy_disruption']);
  assert.deepEqual(context({hydration_symptoms: ['Other']}).drivers.cellular_hydration.steps, []);
});

test('a reported gap can enable a relevant step without prescribing work for established or missing routines', () => {
  const answers = {water_intake_consistency: ['Almost always'], electrolyte_consistency: ['Rarely'],
    training_program: ['No program'], lung_exposures: ['None of these'], hormone_pathway: ['Female cycling'],
    challenging_learning: ['Rarely'], self_talk: ['Mostly constructive'], colon_symptoms: ['Straining']};
  const rows = context(answers).drivers;
  assert.deepEqual(rows.cellular_hydration.steps.map(step => step.evidenceRefs), [['electrolyte_consistency']]);
  assert.deepEqual(rows.gastrointestinal_renovation.steps.map(step => step.evidenceRefs), [['colon_symptoms']]);
  assert.deepEqual(rows.hormone_balancing.steps, []);
  for (const driver of ['functional_training', 'systemic_detoxification', 'neural_repatterning', 'mentality_realignment']) {
    assert.match(rows[driver].steps[0].id, /^REVIEW-/);
  }
  const supported = context({...answers, electrolyte_consistency: ['Often']}).drivers;
  assert.match(supported.cellular_hydration.steps[0].id, /^REVIEW-/);
  assert.deepEqual(rows.functional_training, supported.functional_training);
  assert.doesNotMatch(JSON.stringify(rows), /lower dosages|increased sweating|unnecessary alcohol/);
});
