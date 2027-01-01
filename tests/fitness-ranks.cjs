'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');
const read = file => readFileSync(file, 'utf8');

function setup(t) {
  const { window } = new JSDOM('<main></main>', { runScripts: 'outside-only' });
  t.after(() => window.close());
  window.eval(read('member/workouts/fitness.js'));
  return { window, api: window.RVAFitness, root: window.document.querySelector('main') };
}

test('a shared receipt renders in the member log and alongside other Progress badges', async t => {
  const { window, api, root } = setup(t);
  let data = { ranks: [], achievements: [] };
  const fitness = api.create({ rpc: async name => {
    assert.equal(name, 'get_my_fitness_ranks');
    return { data };
  } });
  await fitness.mountRanks(root);
  assert.match(root.textContent, /first medal/);
  assert.equal(root.querySelectorAll('.fitness-tier').length, 0);
  data = {
    achievements: [{ title: 'First workout', description: 'You logged your first personal workout.' },
      { title: 'Habit streak', description: 'Seven days' }],
    ranks: [
      { kind: 'workout', name: 'Leg day', sessions: 1, tier: 'Bronze' },
      { kind: 'exercise', name: 'Plank', sessions: 5, tier: 'Silver' },
      { kind: 'exercise', name: 'Squat <img>', sessions: 10, tier: 'Gold' },
    ],
  };
  function check() {
    assert.deepEqual([...root.querySelectorAll('.fitness-tier')].map(el => el.textContent), ['Bronze','Silver','Gold']);
    assert.match(root.textContent, /Provisional ranks for testing only/);
    assert.match(root.textContent, /First workout/);
    assert.match(root.textContent, /Habit streak/);
    assert.match(root.textContent, /Leg day1 session/);
    assert.match(root.textContent, /Squat <img>10 sessions/);
    assert.equal(root.querySelector('img'), null);
  }
  await fitness.mountRanks(root);
  check();
  window.eval(read('member/progress/progress.js'));
  for (const program of [false, true]) {
    window.RVAClientProgress.render(root, {}, { fitness, program });
    await new Promise(resolve => setImmediate(resolve));
    check();
    assert.equal(root.querySelectorAll('[role=tabpanel] .fitness-awards').length, 1);
  }
});

test('denied and stale reads cannot display badges, and stale accounts cannot save', async t => {
  const { api, root } = setup(t);
  let current = true;
  const gate = Promise.withResolvers();
  const fitness = api.create({ rpc: () => gate.promise }, () => current);
  const read = fitness.mountRanks(root);
  current = false;
  root.replaceChildren();
  gate.resolve({ data: { ranks: [], achievements: [{ title: 'Private' }] } });
  await read;
  assert.equal(root.textContent, '');
  await assert.rejects(fitness.save({}), /view changed/);
  await api.create({ rpc: async () => ({ error: { code: '42501' } }) }).mountRanks(root);
  assert.equal(root.textContent, '');
});

test('the browser sends the diary zone and never supplies a member, date, award or rank', async t => {
  const { api } = setup(t);
  const calls = [];
  const client = { async rpc(name, args) { calls.push([name,args]); return { data: 'ok' }; } };
  const fitness = api.create(client);
  const workout = { id: 'entry', title: 'Home', kind: 'workout', exercises: [{ exercise_id: 'abc', sets: 1, reps: 10 }] };
  await fitness.save(workout);
  await fitness.history(20);
  await fitness.addExercise({ exercise_id: 'abc' });
  await fitness.savedExercises();
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ['record_my_fitness', { p_entry: workout, p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' }],
    ['get_my_fitness_log', { p_offset: 20 }], ['save_my_exercise', { p_item: { exercise_id: 'abc' } }],
    ['get_my_saved_exercises', null],
  ]);
  assert.equal(api.formatExercise({ name:'Plank', sets:1, duration_seconds:30 }), 'Plank · 1 set of 30 sec');
  assert.equal(api.formatExercise({ name:'Press', sets:3, reps:8, weight_lb:12.5 }), 'Press · 3 sets of 8 reps at 12.5 lb');
});
