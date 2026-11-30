'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {createV4ReviewProjection} = require('../scripts/backend/v4-review-projection.cjs');

const target = {
  reportId: '11111111-1111-4111-8111-111111111111',
  revision: 4,
  documentHash: 'a'.repeat(64),
};
const subject = '22222222-2222-4222-8222-222222222222';
const hidden = 'FICTIONAL_INTERNAL_PLAN_CANARY';

function fixture(audience = 'lead') {
  const state = {
    proof: {...target, audience, subject, activeClient: true, exactLockedRelease: true},
    document: {
      ...target,
      evidenceIds: ['fictional-item-1', 'fictional-item-2'],
      presentation: {
        strengths: [{text: 'You are already protecting time for a routine you value.', evidenceRefs: ['fictional-item-1']}],
        priorities: ['cellular_hydration', 'holistic_recovery', 'functional_training'].map(driver => ({
          driver, reason: 'Fictional Founder-reviewed rationale.', evidenceRefs: ['fictional-item-2'],
        })),
        opportunities: hidden,
        actions: hidden,
        plan: hidden,
      },
      internalMetadata: hidden,
    },
    plan: {...target, phases: [
      {from: 1, through: 10, title: 'Fictional first phase', guidance: hidden, debug: hidden},
      {from: 11, through: 40, title: 'Fictional second phase', guidance: 'Fictional continuation.'},
    ]},
    calls: [],
  };
  const project = createV4ReviewProjection({
    authorize: async (session, requested) => {
      state.calls.push('authorize');
      assert.deepEqual(requested, target);
      return session === 'fictional-owner-session' ? state.proof : null;
    },
    readPresentation: async (binding, actor) => {
      state.calls.push('presentation');
      assert.deepEqual(binding, target);
      assert.equal(actor, subject);
      return state.document;
    },
    readPlan: async (binding, actor) => {
      state.calls.push('plan');
      assert.deepEqual(binding, target);
      assert.equal(actor, subject);
      const plan = state.plan;
      if (state.revokeOnPlan) state.proof = null;
      return plan;
    },
  });
  return {state, run: overrides => project({session: 'fictional-owner-session', ...target, ...overrides})};
}

test('lead proof controls the exact allowlist and never reads the internal plan', async () => {
  const {run, state} = fixture();
  const projection = await run({audience: 'client', activeClient: true, includePlan: true});
  assert.deepEqual(Object.keys(projection), ['revision', 'documentHash', 'strengths', 'priorities']);
  assert.deepEqual(state.calls, ['authorize', 'presentation', 'authorize']);
  assert.doesNotMatch(JSON.stringify(projection), /CANARY|fictional-item|opportunities|actions/);
});

test('scope and valid session fail before reading any content', async () => {
  const {run, state} = fixture();
  await assert.rejects(run({session: 'wrong-account'}), /V4_DENIED/);
  state.proof = {...state.proof, reportId: '33333333-3333-4333-8333-333333333333'};
  await assert.rejects(run(), /V4_DENIED/);
  assert.deepEqual(state.calls, ['authorize', 'authorize']);
});

test('coercible IDs, hashes and revisions are rejected before calling a port', async () => {
  const {run, state} = fixture();
  await assert.rejects(run({reportId: [target.reportId]}), /V4_DENIED/);
  await assert.rejects(run({documentHash: [target.documentHash]}), /V4_DENIED/);
  await assert.rejects(run({revision: String(target.revision)}), /V4_DENIED/);
  assert.deepEqual(state.calls, []);
});

test('client needs active trusted membership and exact locked release', async () => {
  const {run, state} = fixture('client');
  state.proof.activeClient = false;
  await assert.rejects(run(), /V4_DENIED/);
  state.proof.activeClient = true;
  state.proof.exactLockedRelease = false;
  await assert.rejects(run(), /V4_DENIED/);
  state.proof.exactLockedRelease = true;
  const result = await run();
  assert.deepEqual(result.coachingPlan.map(({from, through}) => [from, through]), [[1, 10], [11, 40]]);
  assert.equal(result.coachingPlan[0].guidance, hidden);
  assert.equal(Object.hasOwn(result.coachingPlan[0], 'debug'), false);
});

test('scoped coach can read a separately bound 40-day plan', async () => {
  const {run, state} = fixture('coach');
  assert.equal((await run()).coachingPlan[1].through, 40);
  assert.deepEqual(state.calls, ['authorize', 'presentation', 'plan', 'authorize']);
});

test('revocation during plan loading prevents a response', async () => {
  const {run, state} = fixture('client');
  state.revokeOnPlan = true;
  await assert.rejects(run(), /V4_DENIED/);
});

test('presentation and plan are each bound to the exact version and hash', async () => {
  const {run, state} = fixture('coach');
  state.document.revision--;
  await assert.rejects(run(), /V4_UNAVAILABLE/);
  state.document.revision++;
  state.plan.documentHash = 'b'.repeat(64);
  await assert.rejects(run(), /V4_PLAN_UNAVAILABLE/);
});

test('a coaching plan with a coverage gap or a missing final day is denied', async () => {
  const {run, state} = fixture('coach');
  state.plan.phases[1].from++;
  await assert.rejects(run(), /V4_PLAN_UNAVAILABLE/);
  state.plan.phases[1].from--;
  state.plan.phases[1].through--;
  await assert.rejects(run(), /V4_PLAN_UNAVAILABLE/);
});

test('strengths and priorities require questionnaire references and bounded formats', async () => {
  const {run, state} = fixture();
  const {strengths, priorities} = state.document.presentation;
  strengths.push({...strengths[0]});
  priorities.push({...priorities[0], driver: 'the_living_diet'});
  const result = await run();
  assert.equal(result.strengths.length, 2);
  assert.equal(result.priorities.length, 4);
  strengths[0].evidenceRefs = ['outside-assessment'];
  await assert.rejects(run(), /V4_INCOMPLETE/);
  strengths[0].evidenceRefs = ['fictional-item-1'];
  strengths.push({...strengths[0]});
  await assert.rejects(run(), /V4_INCOMPLETE/);
});

test('priority Drivers are distinct health Drivers; Wise Budgeting is outside this list', async () => {
  const {run, state} = fixture();
  const {priorities} = state.document.presentation;
  priorities[1].driver = 'wise_budgeting';
  await assert.rejects(run(), /V4_INCOMPLETE/);
  priorities[1].driver = priorities[0].driver;
  await assert.rejects(run(), /V4_INCOMPLETE/);
  priorities.splice(1, 2);
  await assert.rejects(run(), /V4_INCOMPLETE/);
});
