'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {prepareV4Scoring} = require('../scripts/backend/v4-scoring-preparation.cjs');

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
