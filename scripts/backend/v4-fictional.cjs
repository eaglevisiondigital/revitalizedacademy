'use strict';

// Fixed, network-free diagnostic. A held V4 calibration must never be used
// on a real questionnaire. Exercise the recovered legacy engine separately
// using only the checked-in synthetic fixture, with no caller-supplied input.
const {createHash} = require('node:crypto');
const {deepStrictEqual, strictEqual} = require('node:assert/strict');
const {fictionalMember} = require('../../tests/fixtures/v4-member.cjs');
const {mapMemberInput} = require('./v4-member-input.cjs');
const {prepareV4Scoring} = require('./v4-scoring-preparation.cjs');
const {buildDraft} = require('../../js/vitality-roadmap-processing.cjs');
const {verifyDocument} = require('../../js/vitality-roadmap-v2-gate.cjs');
const voice = require('../../js/vitality-roadmap-founder-voice.cjs');
const coverage = require('../../js/vitality-roadmap-b4-coverage.js');
const registry = require('../../config/roadmap-b4/source-map.json');
const {pins} = require('../../js/vitality-roadmap-b6-adapter.cjs');
const sha = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

async function rehearse() {
  const {record, binding} = fictionalMember();
  const mapped = mapMemberInput(record, binding);
  const {assessment, intake} = mapped.scoringInput;
  const submitted = Object.entries(assessment).map(([key, values]) => {
    const type = registry.fields[key].kind;
    const checkable = type === 'radio' || type === 'checkbox';
    return [key, values.map(value => checkable ? {type, value, checked: true} : {type, value})];
  });
  // A synthetic secure-snapshot fixture, never a conversion of member data.
  // The intake is bound but V2 has no approved conversion of MK4 fields.
  const context = {
    source: {
      status: 'completed', pathway: 'Adult', assessment_for: assessment.assessment_for[0],
      questionnaire_version: registry.questionnaireVersion,
      answers: Object.fromEntries(submitted), completed_at: record.completed
    },
    source_fingerprint: sha(mapped.scoringInput),
    registry_fingerprint: pins.registry, adapter_version: coverage.version, pins
  };
  let draft;
  const result = await prepareV4Scoring(mapped, (input, stage) => {
    strictEqual(sha(input), context.source_fingerprint);
    strictEqual(stage, null);
    draft = buildDraft(context, {founderDirection: true, founderVoice: voice.VERSION});
    return draft.calculation.overall;
  });
  // Verify the serialized review copy independently of the mutable object.
  const saved = JSON.parse(JSON.stringify(draft));
  verifyDocument(saved, context);
  voice.verifyDocument(saved);
  deepStrictEqual(saved.review, {state: 'unreviewed', feedback: [], clientVisible: false,
    export: 'held', delivery: 'held', email: 'held'});
  const rows = saved.roadmap.founderComparison.rows;
  strictEqual(saved.roadmap.founderComparison.founderOnly, true);
  return {
    runtime: saved.narrative.generationGate.engine,
    assessmentKeys: Object.keys(assessment).length, intakeKeys: Object.keys(intake).length,
    stage: result.healthStage, overall: result.totalHealthScore,
    driversReviewed: rows.length,
    driversScored: Object.values(saved.drivers).filter(row => Number.isFinite(row.score)).length,
    directions: rows.flatMap(row => row.rules).length,
    applicableDirections: rows.flatMap(row => row.rules).filter(r => r.status === 'applied_to_cited_context').length,
    review: saved.review, draftSha256: sha(saved), hosted: false
  };
}

module.exports = {rehearse};
if (require.main === module) rehearse().then(receipt => console.log(JSON.stringify(receipt, null, 2)));
