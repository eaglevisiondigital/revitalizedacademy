'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

const read = file => fs.readFileSync('member/workouts/' + file, 'utf8');
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const plan = {
  id: 'personal', personalized: true, title: 'Strength <b>1</b>', starts_on: '2026-12-16', notes: 'Two weeks',
};
const first = {
  id: 'one', plan_id: plan.id, day_number: 1, position: 1, scheduled_date: plan.starts_on,
  title: '5x15', status: 'assigned', notes: '<img src=x>\nSlow and steady', duration_minutes: 15,
};
const second = { ...first, id: 'two', position: 2, title: 'Cool down' };
const third = { ...first, id: 'three', scheduled_date: '2026-12-23', day_number: 8 };
const other = { ...first, id: 'other', plan_id: 'other-plan', title: 'Regular assignment', status: 'completed' };
const workouts = {
  today: plan.starts_on, week_start: '2026-12-14', available: true,
  plans: [plan, { id: 'other-plan', title: 'Other plan' }], workouts: [third, second, other, first],
};
const session = {
  plan_note: first.notes, description: 'Session A',
  exercises: [{ name: 'Chair squat', sets: 2, reps: 10, instructions: 'Reach back.', video_url: 'javascript:alert(1)' }],
};

async function openWorkouts(t, { user = 'a', allowed = true, view = workouts, detail = session, complete = () => true } = {}) {
  const { window } = new JSDOM(read('index.html'), {
    url: 'https://academy.example/member/workouts/', runScripts: 'outside-only',
  });
  t.after(() => window.close());
  const calls = [];
  let onChange;
  const client = {
    auth: {
      getUser: async () => ({ data: { user: user && { id: user } } }),
      onAuthStateChange(callback) { onChange = callback; },
    },
    async rpc(name, args) {
      calls.push([name, args]);
      switch (name) {
        case 'member_paid_access_allowed': return { data: allowed };
        case 'get_my_client_workouts': return { data: user === 'a' ? await view : { ...workouts, plans: [], workouts: [] } };
        case 'get_my_client_workout_detail': return { data: await detail };
        case 'complete_my_client_workout': return { data: await complete() };
        default: throw Error('Unexpected RPC ' + name);
      }
    },
  };
  window.RVA_ENV = {};
  window.supabase = { createClient: () => client };
  window.eval(read('client-workouts.js'));
  window.eval(read('route.js'));
  await tick();
  const find = selector => window.document.querySelector(selector);
  const all = selector => Array.from(window.document.querySelectorAll(selector));
  const click = label => all('button').find(button => button.textContent === label).click();
  function change(next) {
    user = next;
    onChange(next ? 'SIGNED_IN' : 'SIGNED_OUT', next && { user: { id: next } });
  }
  return { find, all, click, calls, change };
}

test('For You orders weeks and same-day items within my plan and opens the assigned session', async t => {
  const { find, all, click, calls } = await openWorkouts(t);
  assert.deepEqual(calls.map(([name]) => name), ['member_paid_access_allowed', 'get_my_client_workouts']);
  assert.match(calls[1][1].p_date, /^\d{4}-\d\d-\d\d$/);
  assert.equal(find('.client-workouts-plan h2').textContent, plan.title);
  assert.equal(find('.client-workouts-plan time').dateTime, plan.starts_on);
  assert.match(find('.client-workouts-plan').textContent, /Two weeks/);
  assert.equal(find('.client-workouts-plan b, .client-workouts-plan img'), null);
  assert.equal(find('progress').max, 3);
  assert.equal(find('progress').value, 0);
  assert.deepEqual(all('.client-workouts-plan-week summary').map(el => el.firstChild.data), ['Week 1', 'Week 2']);
  assert.deepEqual(all('.client-workouts-plan-week button').map(el => el.dataset.workoutId), ['one', 'two', 'three']);
  assert.match(find('.client-workouts-next').textContent, /Week 1 · Day 1/);
  click('Start Workout');
  await tick();
  assert.equal(calls.at(-1)[0], 'get_my_client_workout_detail');
  assert.deepEqual({ ...calls.at(-1)[1] }, { p_assignment_id: 'one' });
  assert.equal(find('.client-workouts-instructions').textContent, first.notes);
  assert.equal(find('.client-workouts-detail img, .client-workouts-detail iframe'), null);
  assert.match(find('.client-workouts-exercises').textContent, /Chair squat2 sets · 10 repsReach back/);
  click('Mark complete');
  await tick();
  assert.equal(calls.at(-1)[0], 'complete_my_client_workout');
  assert.deepEqual({ ...calls.at(-1)[1] }, { p_assignment_id: 'one' });
  assert.match(find('.client-workouts-status').textContent, /1 of 3 complete in your plan/);
  click('View my plan');
  assert.equal(find('progress').value, 1);
  assert.equal(find('.client-workouts-next button').dataset.workoutId, 'two');
  assert.match(find('.client-workouts-plan-week button').textContent, /Completed/);
  click('Completed');
  assert.deepEqual(all('.client-workouts-list button').map(el => el.dataset.workoutId), ['other', 'one']);
  assert.match(find('.client-workouts-list [data-workout-id="one"]').textContent, /Strength <b>1<\/b> · Week 1 · Day 1/);
});

test('a persisted completion advances the plan across weeks and stays reviewable', async t => {
  const view = { ...workouts, workouts: [{ ...first, status: 'completed' }, third] };
  const { find, click, calls } = await openWorkouts(t, { view });
  assert.equal(find('progress').value, 1);
  assert.match(find('.client-workouts-next').textContent, /Week 2 · Day 1/);
  find('.client-workouts-plan-week summary').click();
  find('.client-workouts-plan-week button').click();
  await tick();
  assert.equal(calls.at(-1)[1].p_assignment_id, 'one');
  assert.equal(find('.client-workouts-complete'), null);
  click('Back to workouts');
  assert.equal(find('.client-workouts-plan-week').open, true);
  click('Start Workout');
  await tick();
  click('Mark complete');
  await tick();
  click('View my plan');
  assert.equal(find('progress').value, 2);
  assert.equal(find('.client-workouts-next'), null);
  assert.match(find('.client-workouts-plan-progress').textContent, /2 of 2 complete/);
});

test('a failed save is retryable, double clicks are blocked and returning early refreshes the count', async t => {
  let resolve;
  const pending = new Promise(done => { resolve = done; });
  let attempts = 0;
  const { find, click } = await openWorkouts(t, { complete: () => ++attempts === 1 ? false : pending });
  click('Start Workout');
  await tick();
  click('Mark complete');
  await tick();
  assert.match(find('.client-workouts-status').textContent, /could not be saved/);
  click('Mark complete');
  click('Mark complete');
  assert.equal(attempts, 2);
  click('Back to workouts');
  assert.equal(find('progress').value, 0);
  resolve(true);
  await tick();
  assert.equal(find('progress').value, 1);
});

test('the existing assignment, calendar and completed flows still work without a personal plan', async t => {
  const { click, find } = await openWorkouts(t, {
    view: { ...workouts, plans: [workouts.plans[1]], workouts: [{ ...other, status: 'assigned' }] },
  });
  assert.equal(find('.client-workouts-plan'), null);
  assert.equal(find('.client-workouts-featured h2').textContent, other.title);
  click('Library');
  click('My Plan');
  assert.match(find('.client-workouts-week').textContent, /16/);
  click('Completed');
  assert.match(find('.client-workouts-empty').textContent, /No workouts have been completed/);
});

test('the paid gate and workout entitlement hide plans, even if a denied response includes rows', async t => {
  const anonymous = await openWorkouts(t, { user: null });
  assert.equal(anonymous.calls.length, 0);
  const denied = await openWorkouts(t, { allowed: false });
  assert.deepEqual(denied.calls.map(([name]) => name), ['member_paid_access_allowed']);
  assert.equal(denied.find('#client-section-workspace').hidden, true);
  const disabled = await openWorkouts(t, { view: { ...workouts, available: false } });
  assert.equal(disabled.find('.client-workouts-plan'), null);
  assert.match(disabled.find('.client-workouts-empty').textContent, /does not include Workouts/);
});

test('account change clears private details immediately and ignores delayed workouts after logout', async t => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const { click, change, find } = await openWorkouts(t, { detail: pending });
  click('Start Workout');
  change('b');
  assert.equal(find('#client-section-content').childElementCount, 0);
  finish(session);
  await tick();
  assert.doesNotMatch(find('#client-section-content').textContent, /Two weeks|5x15|Slow and steady|Chair squat/);
  let resolve;
  const waiting = await openWorkouts(t, { view: new Promise(done => { resolve = done; }) });
  waiting.change(null);
  resolve(workouts);
  await tick();
  assert.equal(waiting.find('#client-section-content').childElementCount, 0);
});
