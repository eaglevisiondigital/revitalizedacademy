'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');

const source = readFileSync(join(__dirname, '..', 'member', 'client-workouts.js'), 'utf8');
const day = '2026-12-08';
const assignment = {
  id: 'assignment-1', title: 'Full Body Strength', status: 'assigned', scheduled_date: day,
  duration_minutes: 30, difficulty: 'moderate', category: 'strength', equipment: ['none'],
  muscle_groups: ['chest', 'core'], joints_used: ['shoulders', 'elbows']
};
const snapshot = {
  available: true, today: day, week_start: '2026-12-07', week_end: '2026-12-13', plans: [],
  workouts: [assignment, { ...assignment, id: 'assignment-2', title: 'Hip Mobility', category: 'mobility' }]
};
const next = () => new Promise(resolve => setImmediate(resolve));

function mount(t, rpc) {
  const dom = new JSDOM('<main></main>', { url: 'https://rva-preview.invalid/member/app/#workouts', runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  dom.window.eval(source);
  const root = dom.window.document.querySelector('main');
  const calls = [];
  const dispose = dom.window.RVAClientWorkouts.mount({ root, isCurrent: () => true, client: {
    async rpc(name, params) {
      calls.push([name, JSON.parse(JSON.stringify(params))]);
      return rpc(name, params);
    }
  } });
  const click = (selector, label) => [...root.querySelectorAll(selector)].find(node => node.textContent === label).click();
  return { root, calls, click, dispose, window: dom.window };
}

test('board tabs, featured action and categories open the assigned workout and save it once', async t => {
  let attempts = 0;
  const app = mount(t, name => {
    if (name === 'get_my_client_workouts') return { data: snapshot };
    if (name === 'get_my_client_workout_detail') return { data: {
      description: 'Controlled repetitions.', exercises: [{ name: 'Push-up', sets: 3, reps: '8' }]
    } };
    if (name === 'complete_my_client_workout') {
      attempts += 1;
      return attempts === 1 ? { error: new Error('UNAVAILABLE') } : { data: true };
    }
    assert.fail(`Unexpected call ${name}`);
  });
  await next();
  assert.deepEqual([...app.root.querySelectorAll('[role="tab"]')].map(tab => tab.textContent), ['For You', 'Library', 'Completed']);
  assert.match(app.root.querySelector('.client-workouts-hero').textContent, /Full Body Strength.*30 min.*Moderate.*No Equipment.*Start Workout/);
  assert.deepEqual([...app.root.querySelectorAll('.client-workouts-tile')].map(tile => tile.textContent), ['Strength', 'HIIT', 'Mobility', 'Stretching']);

  app.click('button', 'Mobility');
  assert.equal(app.root.querySelector('[aria-selected="true"]').textContent, 'Library');
  assert.equal(app.root.querySelector('[data-workout-id="assignment-1"]'), null);
  assert.ok(app.root.querySelector('[data-workout-id="assignment-2"]'));
  app.click('[role="tab"]', 'For You');
  app.click('button', 'Start Workout');
  await next();
  assert.deepEqual(app.calls.at(-1), ['get_my_client_workout_detail', { p_assignment_id: 'assignment-1' }]);
  assert.deepEqual([...app.root.querySelectorAll('.client-workouts-focus strong')].map(label => label.textContent),
    ['Muscle groups', 'Joints used / strengthened']);
  assert.match(app.root.querySelector('.client-workouts-focus').textContent, /Chest, Core.*Shoulders, Elbows/);
  assert.match(app.root.querySelector('.client-workouts-detail').textContent, /Push-up.*3 sets · 8 reps/);

  app.click('button', 'Mark complete');
  await next();
  assert.match(app.root.querySelector('[role="status"]').textContent, /could not be saved/);
  app.click('button', 'Mark complete');
  await next();
  assert.deepEqual(app.calls.at(-1), ['complete_my_client_workout', { p_assignment_id: 'assignment-1' }]);
  assert.match(app.root.querySelector('[role="status"]').textContent, /Workout completion saved/);
  assert.equal(app.root.querySelector('.client-workouts-complete'), null);
  app.click('button', 'View Completed');
  assert.equal(app.root.querySelector('[aria-selected="true"]').textContent, 'Completed');
  assert.ok(app.root.querySelector('[data-workout-id="assignment-1"]'));
  assert.equal(app.root.querySelector('[data-workout-id="assignment-2"]'), null);
});

test('Library opens an authorized program and its scheduled workout read-only', async t => {
  const program = {
    id: 'program-1', title: 'Synthetic program', weeks: 2,
    workouts: [{ id: 'session-1', title: 'Synthetic scheduled workout', week_number: 2, day_number: 3, category: 'strength' }]
  };
  const app = mount(t, name => {
    if (name === 'get_my_client_workouts') return { data: { ...snapshot, workouts: [], programs: [program] } };
    if (name === 'get_my_client_program_workout_detail') return { data: { exercises: [{ name: 'Synthetic exercise' }] } };
    assert.fail(`Unexpected call ${name}`);
  });
  await next();
  app.root.querySelector('[aria-label="Search workouts"]').click();
  const search = app.root.querySelector('[type="search"]');
  assert.equal(app.window.document.activeElement, search);
  search.value = 'scheduled';
  search.dispatchEvent(new app.window.Event('input'));
  app.root.querySelector('.client-workouts-card').click();
  assert.equal(app.root.querySelector('.client-workouts-panel h2').textContent, program.title);
  assert.match(app.root.querySelector('[data-workout-id]').textContent, /Week 2 · Day 3/);
  app.root.querySelector('[data-workout-id]').click();
  await next();
  assert.deepEqual(app.calls.at(-1), ['get_my_client_program_workout_detail', { p_program_id: 'program-1', p_session_id: 'session-1' }]);
  assert.match(app.root.querySelector('.client-workouts-detail').textContent, /Synthetic exercise/);
  assert.equal(app.root.querySelector('.client-workouts-complete'), null);
});

test('restricted access hides controls and account changes discard delayed workout reads', async t => {
  const denied = mount(t, () => ({ data: { available: false } }));
  await next();
  assert.match(denied.root.textContent, /current access does not include Workouts/);
  assert.equal(denied.root.querySelector('[role="tablist"]').hidden, true);
  assert.equal(denied.root.querySelector('[aria-label="Search workouts"]').hidden, true);

  let finish;
  const pending = mount(t, () => new Promise(resolve => { finish = resolve; }));
  pending.dispose();
  pending.root.replaceChildren();
  finish({ data: snapshot });
  await next();
  assert.equal(pending.root.textContent, '');
});
