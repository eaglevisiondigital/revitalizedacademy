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

async function openWorkouts(t, { quickStart = false, user = 'a', allowed = true, view = workouts, detail = session, complete = () => true } = {}) {
  const { window } = new JSDOM(read('index.html'), {
    url: 'https://academy.example/member/workouts/' + (quickStart ? '?action=start' : ''), runScripts: 'outside-only',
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
  if (quickStart) window.eval(read('../navigation/member-dock.js'));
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
  assert.equal(find('.client-workouts-stage img, .client-workouts-stage iframe, .client-workouts-stage video'), null);
  assert.equal(find('.client-workouts-exercise-name').textContent, 'Chair squat');
  assert.deepEqual(all('.client-workouts-targets span').map(el => el.textContent), ['2 sets of 10 reps']);
  assert.equal(find('.client-workouts-cue').textContent, 'Reach back.\nDo 10 reps per set.');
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
  disabled.click('For You');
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

test('the player follows the selected exercise, keeps prescriptions intact and completes only on request', async t => {
  const detail = { exercises: [
    { name: 'Bodyweight Squat', video_url: 'https://youtu.be/AbCdEfGh_12', sets: 1, reps: 'RPE 6-7', rest_seconds: 0 },
    { name: 'Hold', video_url: 'https://media.example/hold.mp4?key=sample', duration_seconds: 15, notes: '<b>Keep still</b>' },
    { name: 'Chair squat', reps: '8–10', instructions: 'Move slowly.' },
  ] };
  const { find, all, click, calls } = await openWorkouts(t, { detail });
  click('Start Workout');
  await tick();
  const targets = () => all('.client-workouts-targets span').map(el => el.textContent);
  assert.equal(find('iframe').src, 'https://www.youtube-nocookie.com/embed/AbCdEfGh_12');
  assert.match(find('iframe').title, /Bodyweight Squat/);
  assert.equal(find('.client-workouts-previous').disabled, true);
  assert.deepEqual(targets(), ['1 set', 'Reps not specified', 'RPE 6-7', '0 sec rest']);
  click('Next exercise');
  assert.equal(find('iframe'), null);
  const video = find('video');
  assert.equal(video.src, detail.exercises[1].video_url);
  assert.ok(video.controls && video.playsInline && !video.autoplay);
  assert.deepEqual(targets(), ['15 sec']);
  assert.equal(find('.client-workouts-position').textContent, 'Exercise 2 of 3');
  assert.equal(find('.client-workouts-cue').textContent, detail.exercises[1].notes);
  assert.equal(find('.client-workouts-cue b'), null);
  click('Next exercise');
  assert.equal(video.isConnected, false);
  assert.equal(find('iframe,video'), null);
  assert.ok(find('.client-workouts-no-video'));
  assert.deepEqual(targets(), ['8–10 reps']);
  assert.equal(find('.client-workouts-cue').textContent, 'Move slowly.\nDo 8–10 reps.');
  assert.equal(find('.client-workouts-next-exercise').disabled, true);
  click('Previous');
  assert.equal(find('[aria-current="step"] strong').textContent, 'Hold');
  const current = find('video');
  current.dispatchEvent(new current.ownerDocument.defaultView.Event('error'));
  assert.match(find('.client-workouts-no-video').textContent, /could not load/);
  all('.client-workouts-choice')[0].click();
  assert.equal(all('iframe,video').length, 1);
  assert.equal(calls.length, 3);
  click('Mark complete');
  await tick();
  assert.equal(calls.at(-1)[0], 'complete_my_client_workout');
  assert.equal(find('a.client-workouts-link').textContent, 'View Progress');
  assert.equal(find('a.client-workouts-link').getAttribute('href'), '/member/progress/?section=program');
});

test('exact fallback names, rejected URLs, and account changes never display a different exercise’s media', async t => {
  const names = ['Bodyweight Squat', 'Pull-Up', 'Hollow Body Hold', 'Push-Up', 'Bodyweight Calf Raise'];
  const clips = ['squat', 'pull-up', 'hollow-hold', 'push-up', 'calf-raise'];
  const rejected = ['http://host.example/demo.mp4', '//host.example/demo.webm', 'https://user@media.example/a.mp4',
    'https://youtube.com.example/embed/AbCdEfGh_12', 'javascript:bad()', 'https://evil.example/demo.html'];
  const detail = { exercises: [...names.map(name => ({ name })), { name: 'Incline Push-Up' },
    ...rejected.map(video_url => ({ name: 'Push-Up', video_url }))] };
  const { find, all, click, change } = await openWorkouts(t, { detail });
  click('Start Workout');
  await tick();
  const choices = all('.client-workouts-choice');
  for (const [i, choice] of choices.entries()) {
    choice.click();
    if (i < clips.length) assert.equal(find('video').src, 'https://academy.example/member/workouts/demos/' + clips[i] + '.mp4');
    else assert.equal(find('video,iframe'), null);
  }
  choices[1].click();
  change(null);
  assert.equal(find('video,iframe'), null);
  assert.equal(find('#client-section-content').childElementCount, 0);
});

test('a missing or empty assignment does not leave an earlier demo in the player', async t => {
  const failed = await openWorkouts(t, { detail: null });
  failed.click('Start Workout');
  await tick();
  assert.match(failed.find('.client-workouts-status').textContent, /unavailable/);
  assert.equal(failed.find('.client-workouts-complete'), null);
  const empty = await openWorkouts(t, { detail: { exercises: [] } });
  empty.click('Start Workout');
  await tick();
  assert.match(empty.find('.client-workouts-empty').textContent, /no exercises/);
  assert.equal(empty.find('video,iframe'), null);
});

test('Progress quick start opens the personalized next session once and never records it', async t => {
  const { find, calls, click } = await openWorkouts(t, { quickStart: true });
  assert.equal(find('.shell-dock [aria-current="page"]').textContent, 'Workouts');
  assert.equal(find('.client-workouts-exercise-name').textContent, 'Chair squat');
  assert.equal(calls.at(-1)[1].p_assignment_id, 'one');
  click('Back to workouts');
  await tick();
  assert.equal(find('progress').value, 0);
  assert.deepEqual(calls.map(([name]) => name), [
    'member_paid_access_allowed', 'get_my_client_workouts', 'get_my_client_workout_detail',
  ]);
});
