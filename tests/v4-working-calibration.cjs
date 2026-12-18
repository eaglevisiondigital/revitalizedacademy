'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {createHash} = require('node:crypto');
const {workingRules, loadWorkingCalibration} = require('../scripts/backend/v4-working-calibration.cjs');
const {createCitedFounderGenerator} = require('../scripts/backend/v4-cited-draft.cjs');
const {mapMemberInput} = require('../scripts/backend/v4-member-input.cjs');
const {fictionalMember} = require('./fixtures/v4-member.cjs');
const withOriginals = process.env.RVA_FOUNDER_JS && process.env.RVA_V4_KB_ORIGINALS ? test : test.skip;

function sources() {
  const readOriginal = row => readFileSync(join(process.env.RVA_V4_KB_ORIGINALS, row + '.raw'));
  const records = JSON.parse(readFileSync(join(process.env.RVA_V4_KB_ORIGINALS, '..', 'rechecked.json')));
  return {founder: readFileSync(process.env.RVA_FOUNDER_JS), records, readOriginal};
}

test('the working edition distinguishes located material, verified content, and absent case history', () => {
  const rules = workingRules();
  assert.equal(rules.status, 'working_partial');
  assert.equal(rules.approved, false);
  assert.deepEqual(rules.histories, {required: 3, verified: 0});
  assert.equal(rules.sources.feedback.length, 32);
  assert.equal(rules.qualitativeDecisions.length, 7);
  assert.equal(rules.knowledge.contentHashes, 131);
  assert.equal(rules.knowledge.missingRows.length, 36);
  assert.ok(!rules.knowledge.missingRows.includes(131));
  assert.equal(rules.drivers.length, 12);
  assert.equal(new Set(rules.drivers.map(d => d.rubric)).size, 12);
  assert.equal(rules.drivers.flatMap(d => d.directionIds).length, 45);
  assert.equal(rules.drivers.flatMap(d => d.heldForDecision).length, 3);
  assert.equal(rules.drivers.flatMap(d => d.uncollectedContext).length, 2);
  assert.deepEqual(rules.drivers.filter(d => !d.contributesToHealth).map(d => d.key), ['wise_budgeting']);
  assert.deepEqual(rules.presentation.reviews, [10,20,30,40]);
  assert.deepEqual(rules.stages.map(s => s.stage), ['Impaired','Dysregulated']);
});

test('the working edition cannot substitute for a member generation lock', async () => {
  const rules = workingRules();
  const calibrationBytes = Buffer.from(JSON.stringify(rules));
  const calibrationRef = {version: rules.version, digest: createHash('sha256').update(calibrationBytes).digest('hex')};
  const adoption = require('../config/roadmap-v4-working.json');
  assert.equal(adoption.version, calibrationRef.version);
  assert.equal(adoption.workingRulesSha256, calibrationRef.digest);
  assert.equal(adoption.method, rules.overall.policy);
  assert.equal(adoption.complete, false);
  assert.equal(adoption.approvedForMemberGeneration, false);
  const events = [];
  const generate = createCitedFounderGenerator({
    readApprovedRuntime(ref) {
      assert.deepEqual(ref, calibrationRef);
      events.push('registry');
      return {...rules, calibrationBytes};
    },
    readBoundInput() { events.push('member'); }
  });
  await assert.rejects(generate({calibrationRef}), /V4_CALIBRATION_UNAVAILABLE/);
  assert.deepEqual(events, ['registry']);
});

withOriginals('offline analysis binds the original KB teaching sources and the portal, rejecting substitutions', () => {
  const originals = sources();
  const {founder, records, readOriginal} = originals;
  const cited = workingRules().knowledge.citedRows;
  assert.equal(cited.length, 35);
  assert.ok(!cited.includes(159) && cited.includes(160));
  assert.throws(() => loadWorkingCalibration({...originals, founder: founder.subarray(1)}), /V4_WORKING_SOURCE_MISMATCH/);
  assert.throws(() => loadWorkingCalibration({...originals, records: records.filter(x => x.n !== 130)}),
    /V4_WORKING_SOURCE_MISMATCH/);
  for (const target of [22, 25, 61, 63, 130, 160]) {
    assert.throws(() => loadWorkingCalibration({...originals,
      readOriginal: n => n === target ? readOriginal(n).subarray(1) : readOriginal(n)}),
      /V4_WORKING_SOURCE_MISMATCH/);
  }
});

withOriginals('apply only grounded components, keep uncertain stages and restricted directions out', async () => {
  const working = loadWorkingCalibration(sources());
  const rules = JSON.parse(working.calibrationBytes);
  const {record, binding} = fictionalMember();
  const {scoringInput} = mapMemberInput(record, binding);
  const result = await working.analyze(scoringInput);
  assert.equal(result.priorityPattern, null);
  assert.equal(result.components.overall.value, null);
  assert.deepEqual(Object.keys(result.components.drivers)
    .filter(k => Number.isFinite(result.components.drivers[k].value)), ['momentum_regimens','wise_budgeting']);
  assert.equal(Object.keys(result.discussion).length, 12);
  const held = new Set(rules.drivers.flatMap(d => d.heldForDecision));
  for (const [key, {directions: refs, teaching}] of Object.entries(result.discussion)) {
    assert.ok(refs.length);
    const rule = rules.drivers.find(x => x.key === key);
    assert.deepEqual(teaching.map(t => t.row), rule.teachingRows);
    for (const ref of refs) {
      assert.ok(rule.directionIds.includes(ref.id) && !held.has(ref.id));
      assert.equal(ref.source, rules.sources.supplement);
      assert.ok(ref.evidence.length && ref.evidence.every(field => Object.hasOwn(scoringInput.assessment, field)));
    }
  }
  const signals = {gutInvolvement: true, bloating: true};
  assert.equal((await working.analyze(scoringInput, signals)).priorityPattern.stage, 'Dysregulated');
  assert.equal((await working.analyze(scoringInput, {...signals, mostlyBrainSymptoms: true,
    issuesLimitedToBrain: true})).priorityPattern, null);
  const unknown = structuredClone(scoringInput);
  unknown.assessment.water_intake_consistency = ["I don't know"];
  unknown.assessment.electrolyte_consistency = ["I don't know"];
  assert.deepEqual((await working.analyze(unknown)).discussion.cellular_hydration.directions, []);
});
