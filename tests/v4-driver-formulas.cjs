'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {createHash} = require('node:crypto');
const {scoreMember} = require('./fixtures/v4-score-member.cjs');
const {mapMemberInput} = require('../scripts/backend/v4-member-input.cjs');
const {driverValue, createDriverFormulas, screenEvidence, boundaryDiagnostics, factualConcern} =
  require('../scripts/backend/v4-driver-formulas.cjs');
const {fields, symptoms} = require('../config/roadmap-b4/source-map.json');
const review = require('../config/roadmap-v4-review-source.json');
const {drivers} = review.rubrics;
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10);

function assessment(high = true) {
  const {record, binding} = scoreMember(high);
  return mapMemberInput(record, binding).scoringInput.assessment;
}
const high = assessment(), low = assessment(false);
const upper = boundaryDiagnostics(high), lower = boundaryDiagnostics(low);

// Direct derivation from the #392 formula evidence and October 12 handoff.
// All active screens explicitly negative. Symptom freedom contributes 75,
// except D8 has no support term and D10 measures routine friction instead.
// D5 uses the attested maximum on both fixtures. D12 is a separate mean.
const expectedLow = [75, 75, 75, 75, 100, 75, 75, 100, 75, 0, 75, 0];
for (const [i,key] of drivers.entries()) {
  test('D' + (i + 1) + ' ' + key + ' checks questionnaire boundaries ' + expectedLow[i] + ' and 100', () => {
    for (const [result, input, value] of [[lower, low, expectedLow[i]], [upper, high, 100]]) {
      const row = result.drivers[key];
      assert.equal(result.mode, 'endpoint_diagnostic_only');
      assert.equal(result.releaseEligible, false);
      assert.equal(row.value, value);
      assert.deepEqual(row.missingInputs, []);
      assert.deepEqual(row.unsettled, []);
      assert.ok(row.evidenceRefs.length > 0 && row.evidenceRefs.every(id => Object.hasOwn(input, id)));
      assert.ok(row.calibrationRefs.includes(review.policy.sha256));
    }
    if (key === 'wise_budgeting') {
      assert.equal(driverValue(key, {planning:0, preparedness:100}), 50);
      assert.throws(() => driverValue(key, {planning:100}), /EVIDENCE_INVALID/);
    } else if (key === 'hormone_balancing') {
      assert.equal(driverValue(key, {concern:100}), 0);
      assert.throws(() => driverValue(key, {concern:0, support:100}), /EVIDENCE_INVALID/);
    } else {
      // J20-C01/C02. Poor habits reduce the score even absent symptoms.
      // Maximum support cannot erase a maximum concern.
      assert.equal(driverValue(key, {concern:0, support:0}), 75);
      assert.equal(driverValue(key, {concern:100, support:100}), 25);
      assert.equal(driverValue(key, {concern:100, support:0}), 0);
      assert.throws(() => driverValue(key, {concern:null, support:100}), /EVIDENCE_INVALID/);
    }
  });
}

test('D10 and D12 preserve both inputs and withhold unresolved labels', () => {
  const change = patch => boundaryDiagnostics({...high, ...patch}).drivers;
  const left = change({daily_habit_consistency:low.daily_habit_consistency,
    wellness_budget:low.wellness_budget});
  const right = change({routine_friction:low.routine_friction, unexpected_health_expense:low.unexpected_health_expense});
  assert.deepEqual([left.momentum_regimens.value, right.momentum_regimens.value], [75,25]);
  assert.deepEqual([left.wise_budgeting.value, right.wise_budgeting.value], [50,50]);
  for (const id of ['routine_friction','daily_habit_consistency','wellness_budget','unexpected_health_expense']) {
    for (const answer of [[], ['toString'], null, [fields[id].options[1]]]) {
      const d = change({[id]:answer});
      const row = ['routine_friction','daily_habit_consistency'].includes(id) ? d.momentum_regimens : d.wise_budgeting;
      assert.equal(row.value, null);
      assert.ok(row.missingInputs.includes(id));
    }
  }
});

test('all applicable B4 screens match the enrolled catalog and include the Other branch', () => {
  const sql = readFileSync(require.resolve('../supabase/environment-migrations/member-profile/20261214201050_member_health_questions.sql'),'utf8');
  const enrolled = JSON.parse(sql.split('$catalog$')[1]);
  const screens = Object.keys(enrolled).filter(id => enrolled[id].symptom);
  assert.equal(screens.length, 24);
  const observed = [];
  for (const id of screens) {
    assert.deepEqual(enrolled[id].options, fields[id].options);
    const condition = enrolled[id].when;
    assert.deepEqual(fields[id].conditions, condition ? [condition.key + ':' + condition.values.join('|')] : []);
    const active = {...high};
    if (condition) {
      active[condition.key] = [condition.values[0]];
      if (id === 'reproductive_female_symptoms') delete active.reproductive_male_symptoms;
    }
    active[id] = ['None of these'];
    const quiet = screenEvidence(active);
    const key = Object.keys(quiet).find(k => quiet[k].refs.has(id));
    assert.ok(key);
    assert.equal(quiet[key].missing.size, 0);
    for (const label of fields[id].options.filter(s => s !== 'None of these')) {
      const row = screenEvidence({...active, [id]:[label]})[key];
      assert.ok(row.reports.has(label));
      observed.push([id,label]);
    }
  }
  assert.equal(observed.length, symptoms.length + 1);
  assert.deepEqual(observed.filter(([id,label]) => !symptoms.some(s => s.screenId === id && s.label === label)),
    [['hydration_symptoms','Other']]);
});

test('unknowns, stale branches and positive reports never become perfect scores', () => {
  const check = (patch, key) => {
    const d = boundaryDiagnostics({...high, ...patch}).drivers[key];
    assert.equal(d.value, null);
    assert.ok(d.missingInputs.length);
    return d;
  };
  for (const a of [[], Array(1), null, ['None of these','Dry mouth'], ['not an option'], ['Other']]) {
    check({hydration_symptoms:a}, 'cellular_hydration');
  }
  check({hydration_dry_mouth_disruption:['Severe']}, 'cellular_hydration');
  check({water_intake_consistency:["I don't know"]}, 'cellular_hydration');
  check({water_intake_consistency:['Never']}, 'cellular_hydration');
  check({hormone_pathway:['Prefer not to answer']}, 'hormone_balancing');
  check({hormone_pregnancy_symptoms:['None of these']}, 'hormone_balancing');
  check({lungs_symptoms:undefined}, 'systemic_detoxification');
  check({reproductive_screen_path:['Female']}, 'systemic_detoxification');
  for (const [field,key] of [['qol_sleep','holistic_recovery'],['qol_digestion','gastrointestinal_renovation'],
    ['qol_mental_clarity','neural_repatterning'],['qol_emotional_well_being','mentality_realignment']]) {
    check({[field]:['9']}, key);
    check({[field]:null}, key);
  }
  const many = check({gi_symptoms: ['Gas','Reflux']}, 'gastrointestinal_renovation');
  assert.deepEqual(many.unsettled, ['individual-concern','distinct-concern-aggregation','perceived-limitation-combination']);
  assert.throws(() => boundaryDiagnostics({...high, assessment_for:['My child']}), /EVIDENCE_INVALID/);
  assert.throws(() => boundaryDiagnostics(high, {concern:0}), /EVIDENCE_INVALID/);
  assert.throws(() => createDriverFormulas(readFileSync(__filename)), /SOURCE_HASH_MISMATCH/);
});

test('October 12 proposal uses the strongest five distinct findings and independent function', () => {
  const key = 'cellular_hydration';
  const finding = (intensity, i) => ({id:String(i), owner:key, intensity, duration:'years_5_plus',
    days:30, impact:'Severely'});
  const findings = ['Significant','Moderate','Mild','Mild','Mild','Barely noticeable'].map(finding);
  const input = {key, screen:'reported', findings, functionConcern:0};
  const result = factualConcern(input);
  // p4. All modifiers at maximum make the item score equal to intensity.
  // Peak 70 plus .65 × 30 × (1 − .65 × .85³). Item 6 is retained only.
  assert.deepEqual(result.items.map(f => f.value), [70,35,15,15,15,5]);
  close(result.burden, 81.715965625);
  assert.deepEqual(factualConcern({...input, findings:findings.toReversed()}).items.map(i => i.value),
    result.items.map(i => i.value));
  close(factualConcern({...input, findings:findings.slice(0,5)}).concern, result.burden);
  assert.equal(factualConcern({...input, functionConcern:100}).concern, 100);
  const mild = {...findings[2], days:1, duration:'under_2_weeks', impact:'Not at all'};
  close(factualConcern({...input, findings:[mild]}).burden, 10.05);
  assert.equal(factualConcern({...input, findings:[{...mild, days:0}]}).burden, 0);
  for (const patch of [{screen:'none'}, {functionConcern:null}, {findings:[mild,mild]}, {findings:[]},
    ...[{days:null}, {days:31}, {duration:'More than one year'}, {impact:null}, {intensity:'__proto__'},
      {owner:'the_living_diet'}, {intensity:undefined, disruption:'Mild'}].map(change => ({findings:[{...mild,...change}]}))]) {
    assert.throws(() => factualConcern({...input,...patch}), /EVIDENCE_INVALID/);
  }
  if (process.env.RVA_V4_HANDOFF_PDF) {
    assert.equal(createHash('sha256').update(readFileSync(process.env.RVA_V4_HANDOFF_PDF)).digest('hex'), result.source);
  }
});

if (process.env.RVA_FOUNDER_JS) test('private Founder script agrees with both independent endpoint checks', () => {
  const math = createDriverFormulas(readFileSync(process.env.RVA_FOUNDER_JS));
  for (const [a, reference] of [[high,upper],[low,lower]]) {
    const result = math.assess(a);
    for (const key of drivers) close(result.drivers[key].value, reference.drivers[key].value);
    assert.equal(result.globalImpact, reference.globalImpact);
  }
  const held = math.assess({...high, hydration_symptoms:['Dry mouth'], hydration_dry_mouth_duration:['Less than 2 weeks'],
    hydration_dry_mouth_frequency:['Rarely'], hydration_dry_mouth_disruption:['Mild']});
  assert.equal(held.drivers.cellular_hydration.value, null);
  assert.deepEqual(held.drivers.cellular_hydration.unsettled, ['individual-concern']);
  assert.throws(() => math.assess(high, {concern:0}), /EVIDENCE_INVALID/);
});
