'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {prepareV4Scoring} = require('../scripts/backend/v4-scoring-preparation.cjs');
const {createV4DraftGenerator} = require('../scripts/backend/v4-draft-generation.cjs');

test('fictional brain observations send Impaired priorities to the scorer before it computes a total', async () => {
  const scoringInput = {fixture: 'brain'};
  const observations = {mostlyBrainSymptoms: true, issuesLimitedToBrain: true};
  const result = await prepareV4Scoring({observations, scoringInput}, async (input, healthStage) => {
    assert.equal(input, scoringInput);
    assert.equal(healthStage.stage, 'Impaired');
    assert.deepEqual(healthStage.priorities, ['Brain health', 'Cognitive function', 'Hydration', 'Minerals']);
    return 42;
  });
  assert.equal(result.healthStage.stage, 'Impaired');
  assert.equal(result.totalHealthScore, 42);
});

test('fictional gut observations send Dysregulated priorities to the scorer before it computes a total', async () => {
  for (const symptom of ['bloating', 'digestiveIssues', 'gutInflammation']) {
    const observations = {gutInvolvement: true, [symptom]: true};
    const result = await prepareV4Scoring({observations}, (_, healthStage) => {
      assert.equal(healthStage.stage, 'Dysregulated');
      assert.deepEqual(healthStage.priorities, ['Toxic exposure review', 'Overall diet review']);
      return 42;
    });
    assert.equal(result.healthStage.stage, 'Dysregulated');
    assert.equal(result.totalHealthScore, 42);
  }
});

test('observations matching neither documented pattern fall through with no stage label', async () => {
  const observations = {mostlyBrainSymptoms: true, bloating: true, gutInvolvement: false};
  const result = await prepareV4Scoring({observations}, (_, healthStage) => {
    assert.equal(healthStage, null);
    return 42;
  });
  assert.deepEqual(result, {healthStage: null, totalHealthScore: 42});
});

test('conflicting pattern signals never choose a stage by configuration order', async () => {
  const observations = {mostlyBrainSymptoms: true, issuesLimitedToBrain: true, gutInvolvement: true, bloating: true};
  const result = await prepareV4Scoring({observations}, (_, healthStage) => {
    assert.equal(healthStage, null);
    return 42;
  });
  assert.deepEqual(result, {healthStage: null, totalHealthScore: 42});
});

test('the V4 draft entry resolves the lock, maps the questionnaire, scores with the selected stage and composes', async () => {
  const calibrationRef = {version: 'fictional-calibration', digest: 'a'.repeat(64)};
  const questionnaire = {type: 'fictional'};
  const scoringInput = {type: 'fictional scoring input'};
  const cases = [
    [{mostlyBrainSymptoms: true, issuesLimitedToBrain: true}, 'Impaired',
      ['Brain health', 'Cognitive function', 'Hydration', 'Minerals']],
    [{gutInvolvement: true, bloating: true}, 'Dysregulated', ['Toxic exposure review', 'Overall diet review']],
    [{bloating: true}, null, null],
  ];
  for (const [observations, stage, priorities] of cases) {
    const calls = [];
    const generate = createV4DraftGenerator({
      readLockedCalibration: async ref => {
        calls.push('lock');
        assert.deepEqual(ref, calibrationRef);
        return calibrationRef;
      },
      deriveScoringInputs: async (source, calibration) => {
        calls.push('map');
        assert.equal(source, questionnaire);
        assert.equal(calibration, calibrationRef);
        return {observations, scoringInput};
      },
      computeTotalHealthScore: async (input, healthStage, calibration) => {
        calls.push('score');
        assert.equal(input, scoringInput);
        assert.equal(calibration, calibrationRef);
        assert.equal(healthStage?.stage ?? null, stage);
        assert.deepEqual(healthStage?.priorities ?? null, priorities);
        return 42;
      },
      composeDraft: async input => {
        calls.push('compose');
        assert.equal(input.calibration, calibrationRef);
        assert.equal(input.questionnaire, questionnaire);
        return {stage: input.healthStage?.stage ?? null, total: input.totalHealthScore};
      },
    });
    assert.deepEqual(await generate({calibrationRef, questionnaire}), {stage, total: 42});
    assert.deepEqual(calls, ['lock', 'map', 'score', 'compose']);
  }
});

test('the V4 draft entry stops before processing a questionnaire if its lock is missing or differs', async () => {
  const calibrationRef = {version: 'fictional-calibration', digest: 'a'.repeat(64)};
  const mustNotRun = () => assert.fail('Draft work ran without an exact calibration lock');
  for (const available of [null, {...calibrationRef, digest: 'b'.repeat(64)}]) {
    const generate = createV4DraftGenerator({
      readLockedCalibration: async () => available,
      deriveScoringInputs: mustNotRun,
      computeTotalHealthScore: mustNotRun,
      composeDraft: mustNotRun,
    });
    await assert.rejects(generate({calibrationRef}), /V4_CALIBRATION_UNAVAILABLE/);
  }
});
