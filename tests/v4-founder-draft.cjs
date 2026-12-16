'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {createFounderDraftGenerator, verifyScores} = require('../scripts/backend/v4-founder-draft.cjs');
const {createFounderRead} = require('../scripts/backend/v4-founder-read.cjs');
const {fictionalMember} = require('./fixtures/v4-member.cjs');
const {rehearse} = require('../scripts/backend/v4-fictional.cjs');
const {drivers} = require('../config/roadmap-v4-review-source.json').rubrics;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const marker = 'FICTIONAL-PRIVATE';
const planMarker = 'FICTIONAL_INTERNAL_PLAN_CANARY';

// Structural doubles only. Use the existing synthetic budget-zero case to
// exercise all 13 slots. This is NOT a conversion of the member questionnaire.
function sampleScores() {
  const scenario = require('../js/vitality-roadmap-b21-scenarios.js').cases.find(c => c.id === 'b21_budget_hardship');
  const legacy = require('../js/vitality-roadmap-b21-engine.js').calculate(scenario.input);
  assert.equal(legacy.policyApproved, false);
  const row = value => ({value, missingInputs: []});
  return {drivers: Object.fromEntries(drivers.map(k => [k, row(legacy.drivers[k].score)])),
    overall: row(legacy.overall.displayScore), overallCalculated: true, calculatedDriverCount: 12};
}

function sampleComposition() {
  const sections = {whatYourAnswersSuggest: marker, whyThisMatters: marker, recommendedNextSteps: [marker]};
  const evidenceRefs = ['primary_goals'];
  return {
    roadmap: {summary: marker, drivers: Object.fromEntries(drivers.map(k => [k, {sections}]))},
    presentation: {plan: planMarker, strengths: [{text: marker, evidenceRefs, debug: planMarker}],
      priorities: drivers.slice(0,3).map(driver => ({driver, reason: marker, evidenceRefs}))},
    plan: {phases: [
      {from: 1, through: 10, title: 'Practice and adjust', guidance: planMarker},
      {from: 11, through: 40, title: 'Continue and review', guidance: planMarker}
    ], reviews: [10,20,30,40].map(day => ({day, title: marker, guidance: planMarker}))}
  };
}

function fixture() {
  const {record, binding} = fictionalMember();
  const calls = [];
  const version = 'fictional-calibration';
  const calibrationBytes = Buffer.from(JSON.stringify({version, status: 'approved'}));
  const request = {binding, calibrationRef: {version, digest: hash(calibrationBytes)}};
  const runtime = {
    version, calibrationBytes, approved: true,
    deriveStageSignals(input) {
      calls.push('stage');
      assert.equal(input.assessment.primary_goals[0], record.roadmap.primary_goals[0]);
      assert.equal(input.intake.health4, record.answers.health4);
      return {mostlyBrainSymptoms: true, issuesLimitedToBrain: true};
    },
    score(input, stage) {
      calls.push('score');
      assert.equal(input.profileRevision, binding.revision);
      assert.equal(stage.stage, 'Impaired');
      return sampleScores();
    },
    compose(input, stage, scores) {
      calls.push('compose');
      assert.equal(input.roadmapRevision, binding.roadmap_revision);
      assert.equal(stage.stage, 'Impaired');
      assert.equal(scores.drivers.wise_budgeting.value, 0);
      return sampleComposition();
    }
  };
  const generate = createFounderDraftGenerator({
    readApprovedRuntime: () => { calls.push('lock'); return runtime; },
    readBoundInput: target => { calls.push('read'); assert.deepEqual(target, binding); return record; }
  });
  return {calls, request, runtime, generate};
}

test('digest, adoption, missing implementation and incomplete package stop before reading input', async () => {
  for (const patch of [
    {approved: false}, {calibrationBytes: Buffer.from('{}')}, {compose: null}, {score: null},
    {deriveStageSignals: null}, {version: 'different'}
  ]) {
    const {calls, request, runtime, generate} = fixture();
    Object.assign(runtime, patch);
    await assert.rejects(generate(request), /V4_CALIBRATION_UNAVAILABLE/);
    assert.deepEqual(calls, ['lock']);
  }
  const {calls, request, runtime, generate} = fixture();
  const bytes = require('node:fs').readFileSync(require.resolve('../config/roadmap-v4-recovery.json'));
  runtime.version = JSON.parse(bytes).version;
  runtime.calibrationBytes = bytes;
  request.calibrationRef = {version: runtime.version, digest: hash(bytes)};
  await assert.rejects(generate(request), /V4_CALIBRATION_UNAVAILABLE/);
  assert.deepEqual(calls, ['lock']);
});

test('zero survives but every driver, overall and evidence gap is checked', async () => {
  const valid = sampleScores();
  verifyScores(valid);
  for (const k of [...drivers, 'overall']) {
    for (const invalid of [{value: null}, {value: NaN}, {value: '0'}, {value: 101}, {missingInputs: ['gap']}]) {
      const scores = structuredClone(valid);
      Object.assign(k === 'overall' ? scores.overall : scores.drivers[k], invalid);
      assert.throws(() => verifyScores(scores), /V4_SCORES_INCOMPLETE/);
    }
  }
  const {calls, request, runtime, generate} = fixture();
  delete valid.drivers.wise_budgeting;
  runtime.score = () => valid;
  await assert.rejects(generate(request), /V4_SCORES_INCOMPLETE/);
  assert.equal(calls.includes('compose'), false);
});

test('an uncited priority, empty step, missing milestone or broken phase stops the draft', async () => {
  for (const breakIt of [
    x => { x.presentation.priorities[0].evidenceRefs = ['unbound']; },
    x => { delete x.presentation.strengths[0]; },
    x => { x.roadmap.drivers[drivers[0]].sections.recommendedNextSteps = [' ']; },
    x => { x.plan.reviews.pop(); },
    x => { x.plan.phases[1].from++; }
  ]) {
    const {request, runtime, generate} = fixture();
    runtime.compose = () => { const doc = sampleComposition(); breakIt(doc); return doc; };
    await assert.rejects(generate(request), /V4_INCOMPLETE|V4_PLAN_UNAVAILABLE/);
  }
});

async function readFixture() {
  const {request, generate, calls} = fixture();
  const draft = await generate(request);
  assert.deepEqual(calls, ['lock','read','stage','score','compose']);
  assert.equal(draft.documentBytes.includes(planMarker), false);
  assert.equal(draft.documentBytes.includes(request.binding.contact_id), false);
  const {sourceDigest, review} = JSON.parse(draft.documentBytes);
  assert.equal(review.clientVisible, false);
  const target = {reportId: '00000000-0000-4000-8000-000000000004', revision: 1, documentHash: draft.documentHash};
  const proof = {...target, audience: 'founder', scope: 'v4-draft', sourceDigest,
    calibrationDigest: request.calibrationRef.digest, actor: '00000000-0000-4000-8000-000000000011',
    grantId: '00000000-0000-4000-8000-000000000012'};
  const row = {...target, ...draft};
  const state = {proof, row, reads: 0, auth: 0};
  state.read = createFounderRead({
    authorizeFounder: () => (++state.auth === 1 ? proof : state.next ?? proof),
    readPrivateV4: key => { state.reads++; assert.deepEqual(key, target); return row; }
  });
  state.request = {...target, session: marker};
  return state;
}

test('contract doubles verify one private V4 read with no V3 list or publication port', async () => {
  const state = await readFixture();
  const copy = await state.read(state.request);
  assert.equal(copy.coachingPlan.phases[1].through, 40);
  assert.equal(copy.coachingPlan.reviews.length, 4);
  assert.equal(copy.document.review.export, 'held');
  assert.equal(state.auth, 2);
  assert.equal(state.reads, 1);
});

test('foreign audience, head, grant, source, substituted plan or revocation cannot read a draft', async () => {
  for (const audience of ['owner','lead','coach','client']) {
    const s = await readFixture();
    s.proof.audience = audience;
    await assert.rejects(s.read(s.request), /V4_FOUNDER_DENIED/);
    assert.equal(s.reads, 0);
  }
  for (const mutate of [
    s => { s.proof.sourceDigest = '0'.repeat(64); }, s => { s.request.revision++; },
    s => { s.row.planBytes += ' '; }, s => { s.row.documentBytes += ' '; },
    s => { s.next = {...s.proof, grantId: s.proof.actor}; }, s => { s.next = false; }
  ]) {
    const s = await readFixture();
    mutate(s);
    await assert.rejects(s.read(s.request), /V4_FOUNDER_DENIED/);
  }
});

test('real recovered V2 composer and engine remain unscored on a fresh synthetic member', async () => {
  const receipt = await rehearse();
  assert.deepEqual(receipt, await rehearse());
  assert.equal(receipt.driversReviewed, 12);
  assert.equal(receipt.directions, 45);
  assert.equal(receipt.driversScored, 0);
  assert.equal(receipt.overall, null);
  assert.equal(receipt.hosted, false);
});
