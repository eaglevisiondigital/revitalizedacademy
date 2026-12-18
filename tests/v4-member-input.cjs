'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {mapMemberInput} = require('../scripts/backend/v4-member-input.cjs');
const {prepareV4Scoring} = require('../scripts/backend/v4-scoring-preparation.cjs');
const {fictionalMember} = require('./fixtures/v4-member.cjs');

test('combined input pins independent revisions and keeps intake and questionnaire evidence distinct', () => {
  const {record, binding} = fictionalMember();
  record.answers.health3 = 'Separate intake answer';
  record.answers.health4 = '8';
  record.roadmap.hydration_strengths = ['Prefer not to answer'];
  const before = structuredClone(record);
  const {observations, scoringInput: input} = mapMemberInput(record, binding);
  assert.deepEqual(observations, {});
  assert.equal(input.roadmapRevision, 36);
  assert.equal(input.profileRevision, 8);
  assert.deepEqual(input.assessment, record.roadmap);
  assert.deepEqual(input.assessment.hydration_dry_mouth_disruption, ['Mild']);
  assert.equal(input.intake.health4, '8');
  assert.equal(input.intake.health3, record.answers.health3);
  assert.equal(input.intake.age_years, 40);
  assert.equal(input.intake.height, '175 cm');
  assert.equal(input.intake.weight, '70 kg');
  assert.equal(input.intake.rating12, '6');
  assert.equal(input.intake.health133, record.answers.health133);
  assert.equal(input.intake.discovery63, record.answers.discovery63);
  for (const source of ['assessment', 'intake']) {
    assert.deepEqual(Object.keys(input.provenance[source]), Object.keys(input[source]));
    for (const [key, path] of Object.entries(input.provenance[source])) {
      const [from, name] = path.split('.');
      assert.deepEqual(input[source][key], record[from][name]);
    }
  }
  input.assessment.hydration_symptoms.push('Test mutation');
  assert.deepEqual(record, before);
});

test('only the documented MK4 reverse equivalent can fill a gap, without overwriting saved answers', () => {
  const {record, binding} = fictionalMember();
  delete record.roadmap.most_concerning_symptoms;
  delete record.reported_age;
  record.answers.height = '172 cm';
  const {scoringInput: input} = mapMemberInput(record, binding);
  assert.deepEqual(input.assessment.most_concerning_symptoms, [record.answers.health3]);
  assert.equal(input.provenance.assessment.most_concerning_symptoms, 'answers.health3');
  assert.equal(input.intake.height, '172 cm');
  assert.equal(input.intake.age_years, undefined);
  assert.equal(record.roadmap.most_concerning_symptoms, undefined);
  delete record.roadmap.bowel_movement_frequency;
  assert.throws(() => mapMemberInput(record, binding), /V4_ASSESSMENT_INVALID/);
});

test('no Lead, Basic Info, preferred name, identity, checkpoint or preexisting score passes to scoring', () => {
  const {record, binding} = fictionalMember();
  const marker = 'EXCLUDED_TEST_FIELD';
  for (const key of ['lead1', 'basic1', 'basic2', 'basic3', 'basic4', 'discovery1', 'score']) {
    record.answers[key] = marker;
  }
  record.carried.lead2 = marker;
  record.items = {goals: marker};
  record.starting_score = marker;
  const output = JSON.stringify(mapMemberInput(record, binding));
  for (const value of [marker, record.contact_id, record.member_user]) assert.ok(!output.includes(value));
});

test('no inferred stage from self-assessment, checkboxes or supplied observations', async () => {
  const {record, binding} = fictionalMember();
  Object.assign(record.roadmap, {
    self_perceived_spectrum: ['Dysregulated'], living_diet_symptoms: ['Bloating soon after meals'],
    living_diet_bloating_soon_after_meals_frequency: ['Often'],
    living_diet_bloating_soon_after_meals_disruption: ['Moderate'],
    living_diet_bloating_soon_after_meals_duration: ['2–3 months']
  });
  record.observations = {gutInvolvement: true, bloating: true};
  const mapped = mapMemberInput(record, binding);
  assert.deepEqual(mapped.observations, {});
  const result = await prepareV4Scoring(mapped, (input, stage) => {
    assert.equal(input, mapped.scoringInput);
    assert.equal(stage, null);
    return null;
  });
  assert.equal(result.healthStage, null);
});

test('mismatched ownership, stale revisions, incomplete intake and cross-contact age fail closed', () => {
  const {record, binding} = fictionalMember();
  for (const override of [
    {contact_id: binding.member_user}, {member_user: binding.contact_id}, {source: binding.contact_id},
    {revision: 9}, {roadmap_revision: 35}, {roadmap_revision: '36'}, {completed: null},
    {roadmap_missing: true}, {reported_age: {contact_id: binding.member_user, age_years: 40}}
  ]) assert.throws(() => mapMemberInput({...record, ...override}, binding), /V4_(MEMBER|INTAKE)_/);
  assert.throws(() => mapMemberInput(record), /V4_MEMBER_BINDING_MISMATCH/);
  for (const key of ['basic4', 'rating1', 'health133', 'discovery63']) {
    const incomplete = structuredClone(record);
    delete incomplete.answers[key];
    incomplete.carried[key] = '6';
    assert.throws(() => mapMemberInput(incomplete, binding), /V4_INTAKE_INVALID/);
  }
  record.answers.rating4 = '0';
  assert.throws(() => mapMemberInput(record, binding), /V4_INTAKE_INVALID/);
});

test('consent, accuracy, branches, dynamic symptom details and literal options must match the catalog', () => {
  const {record, binding} = fictionalMember();
  for (const invalid of [
    {assessment_for: ['My spouse']}, {assessment_consent: ['No']},
    {disclaimer_acknowledgment: []}, {final_accuracy: null},
    {hydration_symptoms: ['Dry mouth', 'None of these']},
    {hydration_symptoms: ['Dry mouth', 'Dry mouth']},
    {hydration_symptoms: ['None of these']}, {hormone_pregnancy_symptoms: ['Nausea']},
    {hydration_dry_mouth_frequency: ['Daily']}, {overall_quality_of_life: [7]},
    {primary_goals: ['Energy', 'Sleep', 'Mobility', 'Stress']}, {starting_score: ['90']},
    {ninety_day_goal: [' ']}, {ninety_day_goal: ['x'.repeat(3001)]}
  ]) {
    const bad = {...record, roadmap: {...record.roadmap, ...invalid}};
    assert.throws(() => mapMemberInput(bad, binding), /V4_ASSESSMENT_INVALID/);
  }
  delete record.roadmap.hydration_dry_mouth_duration;
  assert.throws(() => mapMemberInput(record, binding), /V4_ASSESSMENT_INVALID/);
});
