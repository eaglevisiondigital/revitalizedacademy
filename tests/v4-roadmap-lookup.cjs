'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {setImmediate: tick} = require('node:timers/promises');
const {JSDOM} = require('jsdom');
const {createRoadmapLookup} = require('../scripts/backend/v4-roadmap-lookup.cjs');
const {fictionalMember} = require('./fixtures/v4-member.cjs');
const read = file => readFileSync(require.resolve('../member/roadmap/' + file), 'utf8');

const complete = {profile_complete: true, roadmap_missing: false, linked: false, roadmap_state: 'not_started'};
async function page(t, {summary, view = {assessment: null}, environment = 'staging', allowed = true}) {
  const {window} = new JSDOM(read('index.html'), {runScripts: 'outside-only'});
  t.after(() => window.close());
  const calls = [];
  let authEvent;
  window.RVA_ENV = {environment};
  window.supabase = {createClient: () => ({
    auth: {
      onAuthStateChange(cb) { authEvent = cb; },
      getUser: async () => ({data: {user: {id: 'test'}}})
    },
    async rpc(name, args) {
      calls.push([name, args && {...args}]);
      if (name === 'member_paid_access_allowed') return {data: allowed};
      if (name === 'get_my_client_roadmap') return {data: view};
      if (name === 'member_health_questions') return typeof summary === 'function' ? summary() : {data: summary};
      return {error: {code: '42501'}};
    }
  })};
  window.eval(read('client-roadmap.js'));
  window.eval(read('route.js'));
  await tick();
  return {calls, authEvent, panel: window.document.querySelector('#client-section-content'),
    workspace: window.document.querySelector('#client-section-workspace')};
}

test('Preview finds the enrolled assessment without a free workflow, report or score', async t => {
  const summary = {...complete, starting_score: 91, answers: {private: 'DO_NOT_SHOW'}};
  for (const view of [null, {assessment: null}, {
    assessment: {status: 'in_progress', completion_percent: 20},
    report: {status: 'draft', message: 'DO_NOT_SHOW'}, journeys: [{name: 'Original journey'}]
  }]) {
    const {panel, calls} = await page(t, {summary, view});
    assert.match(panel.textContent, /Completed/);
    assert.doesNotMatch(panel.textContent, /No Vitality Assessment|DO_NOT_SHOW|20%|91/);
    if (view?.journeys) assert.match(panel.textContent, /Original journey/);
    assert.deepEqual(calls, [
      ['member_paid_access_allowed', undefined], ['get_my_client_roadmap', undefined],
      ['member_health_questions', {op: 'summary'}]
    ]);
  }
  const {panel} = await page(t, {environment: 'local', summary: {roadmap_state: 'completed', roadmap_missing: true}});
  assert.match(panel.textContent, /Completed/);
});

test('missing answers, incomplete intake, failed reads and production keep the existing overview', async t => {
  for (const summary of [null, {...complete, roadmap_missing: true}, {...complete, profile_complete: false},
    {...complete, roadmap_missing: 0}, {...complete, profile_complete: 'true'}, () => ({error: {code: '42501'}})]) {
    const {panel} = await page(t, {summary});
    assert.match(panel.textContent, /No Vitality Assessment/);
  }
  const production = await page(t, {environment: 'production', summary: complete});
  assert.equal(production.calls.length, 2);
  assert.match(production.panel.textContent, /No Vitality Assessment/);
  const denied = await page(t, {allowed: false, summary: complete});
  assert.equal(denied.calls.length, 1);
  assert.equal(denied.panel.textContent, '');
});

test('a delayed summary cannot reopen the page after sign-out', async t => {
  const pending = Promise.withResolvers();
  const {authEvent, panel, workspace} = await page(t, {summary: () => pending.promise});
  authEvent('SIGNED_OUT');
  pending.resolve({data: complete});
  await tick();
  assert.equal(panel.textContent, '');
  assert.equal(workspace.hidden, true);
});

test('the private generator reader selects one bound enrolled assessment and omits report fields', async () => {
  const {record, binding} = fictionalMember();
  let calls = 0;
  const lookup = createRoadmapLookup({readMemberHealthQuestions: async target => {
    calls++;
    assert.ok(Object.isFrozen(target));
    assert.deepEqual(target, binding);
    return {...record, starting_score: 91, report: 'DO_NOT_SHOW', roadmap_state: 'not_started'};
  }});
  const found = await lookup({...binding, name: 'not a lookup key'});
  assert.deepEqual(found, record);
  assert.notEqual(found.roadmap, record.roadmap);
  assert.equal(found.source, null);
  assert.equal(found.roadmap_revision, 36);
  for (const bad of [{contact_id: null}, {member_user: ''}, {revision: -1}, {roadmap_revision: '36'},
    {source: undefined}]) await assert.rejects(lookup({...binding, ...bad}), /V4_MEMBER_BINDING_MISMATCH/);
  assert.equal(calls, 1);
});

test('the private lookup rejects stale, missing, cross-member or unconfirmed projections', async () => {
  const {record, binding} = fictionalMember();
  for (const override of [{contact_id: binding.member_user}, {member_user: binding.contact_id},
    {source: binding.contact_id}, {revision: 36}, {roadmap_revision: 35}, {completed: null},
    {roadmap_missing: true}, {roadmap: {...record.roadmap, final_accuracy: ['No']}}]) {
    const lookup = createRoadmapLookup({readMemberHealthQuestions: async () => ({...record, ...override})});
    await assert.rejects(lookup(binding), /V4_(MEMBER_BINDING_MISMATCH|MEMBER_INCOMPLETE|ASSESSMENT_INVALID)/);
  }
  const absent = createRoadmapLookup({readMemberHealthQuestions: async () => null});
  await assert.rejects(absent(binding), /V4_MEMBER_UNAVAILABLE/);
});
