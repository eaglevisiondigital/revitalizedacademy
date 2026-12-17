'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {createWorkingMath} = require('../scripts/backend/v4-working-math.cjs');
const {mapMemberInput} = require('../scripts/backend/v4-member-input.cjs');
const {fictionalMember} = require('./fixtures/v4-member.cjs');
const {fields} = require('../config/roadmap-b4/source-map.json');
const receipt = require('../config/roadmap-v4-review-source.json');

test('working arithmetic cannot run from an inventory, path, or substitute script', () => {
  assert.throws(() => createWorkingMath(__filename), /V4_WORKING_MATH_INVALID/);
  for (const path of [__filename, require.resolve('../config/roadmap-v4-recovery.json')]) {
    assert.throws(() => createWorkingMath(readFileSync(path)), /V4_REVIEW_SOURCE_HASH_MISMATCH/);
  }
});

// Only load the archived bytes in private verification. Test inputs are
// fictional. No questionnaire, clinical coefficients or source text in Git.
if (process.env.RVA_FOUNDER_JS) {
  const bytes = readFileSync(process.env.RVA_FOUNDER_JS);
  const math = createWorkingMath(bytes);
  const option = (key,index) => [fields[key].options.at(index)];
  function assessment() {
    const {record, binding} = fictionalMember();
    return mapMemberInput(record,binding).scoringInput.assessment;
  }

  test('pinned private arithmetic maps the questionnaire without asserting adoption or a completed draft', () => {
    const changed = Buffer.from(bytes);
    changed[0] ^= 1;
    assert.throws(() => createWorkingMath(changed), /V4_REVIEW_SOURCE_HASH_MISMATCH/);
    const a = assessment();
    const result = math.assess(a);
    assert.equal(result.methodId, receipt.policy.methodId);
    assert.equal(result.sourceSha256, receipt.founderSha256);
    assert.equal(result.policySha256, receipt.policy.sha256);
    assert.deepEqual(Object.keys(result.drivers), receipt.rubrics.drivers);
    for (const [key,d] of Object.entries(result.drivers)) {
      assert.ok(d.calibrationRefs.includes(receipt.policy.sha256));
      assert.ok(d.evidenceRefs.every(ref => Object.hasOwn(a,ref)));
      if (key === 'momentum_regimens' || key === 'wise_budgeting') {
        assert.equal(d.value, 0);
        assert.deepEqual(d.missingInputs, []);
      } else {
        assert.equal(d.value, null);
        assert.ok(d.missingInputs.includes('reportedConcern'));
      }
    }
    assert.equal(result.overall.value, null);
    assert.ok(result.overall.missingInputs.includes('weightedMaximumSupportGap'));
    assert.equal(result.findings.length, 1);
    assert.deepEqual(result.findings[0].missingInputs, []);
    assert.equal(result.findings[0].severeFlag, false);
    assert.doesNotMatch(JSON.stringify(result), /Test response|approved|documentBytes/);
    assert.throws(() => math.assess(a, {concern:{}}), /V4_WORKING_MATH_INVALID/);
    assert.throws(() => math.assess({...a, assessment_for:[]}), /V4_WORKING_MATH_INVALID/);
  });

  test('support, routine, budget, impact, rating and symptom components honor exact labels and unknowns', () => {
    const a = assessment();
    for (const key of ['routine_friction','daily_habit_consistency','wellness_budget','unexpected_health_expense',
      'training_program','whole_body_movement','health_interference','hydration_dry_mouth_disruption']) {
      a[key] = option(key,-1);
    }
    a.qol_sleep = ['10'];
    const {drivers, globalImpact, findings} = math.assess(a);
    assert.equal(drivers.momentum_regimens.value, 100);
    assert.equal(drivers.wise_budgeting.value, 100);
    assert.equal(drivers.functional_training.support, 100);
    assert.ok(drivers.systemic_detoxification.support > 50 && drivers.systemic_detoxification.support < 100);
    assert.equal(drivers.holistic_recovery.domainLimitation, 0);
    assert.equal(globalImpact, 100);
    assert.equal(findings[0].severeFlag, true);
    a.water_intake_consistency = option('water_intake_consistency',-1);
    delete a.unexpected_health_expense;
    a.daily_habit_consistency = ['toString'];
    a.hydration_dry_mouth_frequency = [''];
    const held = math.assess(a);
    assert.equal(held.drivers.cellular_hydration.support, null);
    assert.equal(held.drivers.momentum_regimens.value, null);
    assert.equal(held.drivers.wise_budgeting.value, null);
    assert.equal(held.findings[0].frequency, null);
    assert.deepEqual(held.findings[0].missingInputs, ['hydration_dry_mouth_frequency']);
  });

  test('overlap preserves both reports, flags missing details and never rewards a linked-only Driver', () => {
    const a = assessment();
    for (const prefix of ['living_diet', 'gi']) {
      a[prefix + '_symptoms'] = ['Reflux'];
      for (const part of ['frequency', 'disruption', 'duration']) {
        const key = prefix + '_reflux_' + part;
        a[key] = option(key, prefix === 'gi' ? -1 : 0);
      }
    }
    const original = math.assess(a);
    const group = original.findingGroups.find(g => g.indexes.length === 2);
    assert.equal(group.operationalOwner, 'the_living_diet');
    assert.ok(group.detailsComplete);
    assert.deepEqual(group.indexes.map(i => original.findings[i].severeFlag), [false, true]);
    assert.ok(original.drivers.gastrointestinal_renovation.missingInputs.includes('attributionReview'));
    assert.equal(original.drivers.gastrointestinal_renovation.value, null);
    delete a.gi_reflux_duration;
    assert.equal(math.assess(a).findingGroups.find(g => g.indexes.length === 2).detailsComplete, false);
    a.living_diet_symptoms = ['None of these'];
    const single = math.assess(a);
    assert.ok(single.findingGroups.some(g => g.operationalOwner === 'gastrointestinal_renovation'));
    assert.ok(!single.drivers.gastrointestinal_renovation.missingInputs.includes('attributionReview'));
  });

  test('formula-only calculations keep budget out, avoid imputed hormone support and exclude routine concern', () => {
    const health = receipt.rubrics.drivers.filter(k => k !== 'wise_budgeting');
    const concern = Object.fromEntries(health.map(k => [k,0]));
    const support = Object.fromEntries(health.filter(k => k !== 'hormone_balancing').map(k => [k,100]));
    const inputs = {concern, support, globalImpact:0, weightedMaximumSupportGap:0};
    const first = math.arithmetic(inputs);
    assert.equal(first.overall, 100);
    concern.momentum_regimens = 100;
    const next = math.arithmetic(inputs);
    assert.equal(next.H, first.H);
    assert.equal(next.overall, first.overall);
    assert.ok(next.health.momentum_regimens < first.health.momentum_regimens);
    concern.hormone_balancing = 100;
    const last = math.arithmetic(inputs);
    assert.equal(last.health.hormone_balancing, 0);
    assert.ok(last.overall < next.overall);
    assert.equal(math.arithmetic({...inputs,globalImpact:100}).H, 0);
    for (const patch of [{weightedMaximumSupportGap:null}, {concern:{...concern,wise_budgeting:0}},
      {support:{...support,hormone_balancing:0}}, {concern:{...concern,momentum_regimens:'0'}},
      {support:{}}, {globalImpact:NaN}]) {
      assert.throws(() => math.arithmetic({...inputs,...patch}), /V4_WORKING_MATH_INVALID/);
    }
  });
}
