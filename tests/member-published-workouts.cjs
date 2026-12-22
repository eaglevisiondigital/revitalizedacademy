'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const { createClient } = require('@supabase/supabase-js');

const read = file => fs.readFileSync('member/workouts/' + file, 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const home = {
  id: 'home', title: '5x15 At Home Bodyweight Workout', duration_minutes: 15,
  category: 'strength', status: 'completed', scheduled_date: '2026-12-20',
};
const core = { ...home, id: 'core', title: 'Core', status: 'assigned' };
const names = ['Bodyweight Squat', 'Pull-Up', 'Hollow Body Hold', 'Push-Up', 'Bodyweight Calf Raise'];
const exercises = names.map(name => ({ name, sets: 1, reps: 'RPE 6-7', rest_seconds: 0 }));

async function openLibrary(t, {
  paid = true, available = true, workouts = [home],
  detail = () => Response.json({ exercises }),
} = {}) {
  const { window } = new JSDOM(read('index.html'), {
    url: 'https://academy.example/member/workouts/', runScripts: 'outside-only',
  });
  t.after(() => window.close());
  const { document } = window;
  const style = document.createElement('style');
  style.textContent = read('client-workouts.css');
  document.head.append(style);
  const requests = [];
  let onChange;
  // Record every PostgREST request. No member view may fall back to fetching
  // all published templates when a plan is missing or a detail read fails.
  const db = createClient('https://db.example', 'fixture', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url, options) => {
      const { pathname } = new URL(url);
      requests.push({ method: options.method, pathname, args: JSON.parse(options.body || '{}') });
      switch (pathname) {
        case '/rest/v1/rpc/member_paid_access_allowed': return Response.json(paid);
        case '/rest/v1/rpc/get_my_client_workouts': return Response.json({ available, workouts });
        case '/rest/v1/rpc/get_my_client_workout_detail': return detail();
        default: return Response.json([core, home]);
      }
    } },
  });
  window.RVA_ENV = {};
  window.supabase = { createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: 'member' } } }),
      onAuthStateChange(callback) { onChange = callback; },
    },
    rpc: db.rpc.bind(db),
    from: db.from.bind(db),
  }) };
  window.eval(read('client-workouts.js'));
  window.eval(read('route.js'));
  await tick();
  const find = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const click = label => all('button').find(button => button.textContent === label).click();
  if (paid) click('Library');
  await tick();
  return { window, requests, find, all, click, signOut: () => onChange('SIGNED_OUT', null) };
}

test('Library, search and categories use only this member’s assignments and never repeat a published template', async t => {
  for (const own of [home, core]) {
    const { window, requests, find, all, click } = await openLibrary(t, {
      workouts: [own, { ...home, id: 'cancelled', title: 'Old workout', status: 'cancelled' }],
    });
    const titles = () => all('[data-workout-id] strong').map(el => el.textContent);
    assert.deepEqual(titles(), [own.title]);
    click('For You');
    click('Strength');
    assert.deepEqual(titles(), [own.title]);
    find('[aria-label="Search workouts"]').click();
    const field = find('input[type="search"]');
    field.value = own === home ? 'Core' : '5X15';
    field.dispatchEvent(new window.Event('input'));
    assert.deepEqual(titles(), []);
    field.value = own.title.toUpperCase();
    field.dispatchEvent(new window.Event('input'));
    assert.deepEqual(titles(), [own.title]);
    find('[data-workout-id]').click();
    await tick();
    assert.deepEqual(requests.map(r => r.pathname), [
      '/rest/v1/rpc/member_paid_access_allowed', '/rest/v1/rpc/get_my_client_workouts',
      '/rest/v1/rpc/get_my_client_workout_detail',
    ]);
    assert.deepEqual(requests[2].args, { p_assignment_id: own.id });
    assert.equal(requests[2].method, 'POST');
    assert.deepEqual(all('.client-workouts-choice strong').map(el => el.textContent), names);
    assert.equal(find('.client-workouts-choice .client-workouts-meta').textContent, '1 set · Reps not specified · RPE 6-7 · 0 sec rest');
    assert.deepEqual(all('.client-workouts-targets span').map(el => el.textContent),
      ['1 set', 'Reps not specified', 'RPE 6-7', '0 sec rest']);
    assert.doesNotMatch(find('.client-workouts-player').textContent, /15 reps|5 sets/);
    all('.client-workouts-choice').at(-1).click();
    assert.equal(find('.client-workouts-exercise-name').textContent, names.at(-1));
    assert.equal(Boolean(find('.client-workouts-complete')), own.status === 'assigned');
    click('Back to workouts');
    assert.equal(find('input[type="search"]').value, field.value);
    assert.equal(window.document.activeElement.dataset.workoutId, own.id);
  }
});

test('each exercise keeps its stored sets, reps and rest before and during playback', async t => {
  const instructions = [
    'Keep your feet planted.\nRepeat for the desired number of reps.',
    'Lower yourself slowly. Repeat.',
    null,
    'Keep a straight line. Do 15 reps per set.',
    '  1) Repeat for the desired number of reps. Lower your heels slowly.',
  ];
  const rows = names.map((name, i) => ({
    sets: 5, reps: '15', rest_seconds: i * 10, name, instructions: instructions[i],
  }));
  const { window, find, all, click } = await openLibrary(t, { detail: () => Response.json({ exercises: rows }) });
  find('[data-workout-id="home"]').click();
  await tick();
  for (const [i, name] of names.entries()) {
    if (i) click('Next exercise');
    assert.equal(find('.client-workouts-exercise-name').textContent, name);
    const targets = ['5 sets of 15 reps', rows[i].rest_seconds + ' sec rest'];
    assert.equal(find('[aria-current="step"] .client-workouts-meta').textContent, targets.join(' · '));
    assert.equal(window.getComputedStyle(find('[aria-current="step"] .client-workouts-meta')).display, 'none');
    const current = () => all('.client-workouts-targets span').map(el => el.textContent);
    assert.deepEqual(current(), targets);
    find('video').dispatchEvent(new window.Event('playing'));
    assert.deepEqual(current(), targets);
    const cue = find('.client-workouts-cue').textContent;
    assert.equal(cue.match(/Do 15 reps per set\./g)?.length, 1);
    assert.doesNotMatch(cue, /desired number of reps|Repeat\./i);
    if (i === 0) assert.match(cue, /Keep your feet planted\./);
    if (i === 4) assert.match(cue, /Lower your heels slowly\./);
  }
});

test('mixed prescriptions keep ranges, effort, holds and coach text distinct from fixed rep counts', async t => {
  const rows = [
    { sets: 1, reps: '1 rep', rest_seconds: 0, name: 'Single', instructions: 'Repeat.' },
    { sets: 3, reps: ' 8-12 ', rest_seconds: 45, name: 'Range', coaching_cues: 'Stand tall.' },
    { sets: 2, reps: null, duration_seconds: 15, name: 'Hold', instructions: 'Hold still.' },
    { sets: 1, reps: 'RPE 6-7', rest_seconds: 0, name: 'Effort', instructions: 'Move slowly.' },
    { sets: 1, reps: ' ', name: 'Open', instructions: 'Stay tall.' },
  ];
  const { find, all, click } = await openLibrary(t, { detail: () => Response.json({ exercises: rows }) });
  find('[data-workout-id="home"]').click();
  await tick();
  const targets = () => all('.client-workouts-targets span').map(el => el.textContent);
  const cues = () => all('.client-workouts-cue').map(el => el.textContent);
  assert.deepEqual(targets(), ['1 set of 1 rep', '0 sec rest']);
  assert.deepEqual(cues(), ['Do 1 rep.']);
  click('Next exercise');
  assert.deepEqual(targets(), ['3 sets of 8-12 reps', '45 sec rest']);
  assert.deepEqual(cues(), ['Do 8-12 reps per set.', 'Stand tall.']);
  click('Next exercise');
  assert.deepEqual(targets(), ['2 sets', '15 sec']);
  assert.deepEqual(cues(), ['Hold still.']);
  click('Next exercise');
  assert.deepEqual(targets(), ['1 set', 'Reps not specified', 'RPE 6-7', '0 sec rest']);
  assert.deepEqual(cues(), ['Move slowly.']);
  click('Next exercise');
  assert.deepEqual(targets(), ['1 set', 'Reps not specified']);
  assert.deepEqual(cues(), ['Stay tall.']);
});

test('a 5x15 prescription appears once for the active exercise, including after switching exercises', async t => {
  const { window, find, all, click } = await openLibrary(t, { detail: () => Response.json({ exercises: [
    { name: 'Bodyweight Squat', sets: 5, reps: '15' }, { name: 'Hold', duration_seconds: 30 },
  ] }) });
  find('[data-workout-id="home"]').click();
  await tick();
  for (const action of [null, 'Next exercise', 'Previous']) {
    if (action) click(action);
    const current = find('[aria-current="step"] .client-workouts-meta');
    assert.equal(window.getComputedStyle(current).display, 'none');
    const visible = all('.client-workouts-targets span, .client-workouts-choice .client-workouts-meta')
      .filter(el => window.getComputedStyle(el).display !== 'none')
      .map(el => el.textContent).join(' ');
    assert.equal(visible.match(/5 sets of 15 reps/g)?.length, 1);
    assert.equal(visible.match(/30 sec/g)?.length, 1);
  }
});

test('no catalog access without paid access, workout entitlement or assignments', async t => {
  const denied = await openLibrary(t, { paid: false });
  assert.equal(denied.find('#client-section-workspace').hidden, true);
  assert.equal(denied.requests.length, 1);
  for (const options of [{ available: false }, { workouts: [] }]) {
    const { requests, find } = await openLibrary(t, options);
    assert.equal(find('[data-workout-id]'), null);
    assert.equal(requests.length, 2);
  }
});

test('failed assignment requests retry only that assignment and sign-out discards delayed exercises', async t => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  let attempts = 0;
  const { find, click, signOut, requests } = await openLibrary(t, { detail: () => ++attempts === 1
    ? Response.json({ message: 'internal detail' }, { status: 403 }) : pending });
  find('[data-workout-id="home"]').click();
  await tick();
  assert.doesNotMatch(find('#client-section-content').textContent, /internal detail/);
  click('Try again');
  await tick();
  assert.deepEqual(requests.slice(2).map(r => r.args.p_assignment_id), ['home', 'home']);
  signOut();
  finish(Response.json({ exercises }));
  await tick();
  assert.equal(find('#client-section-content').childElementCount, 0);
  assert.equal(find('#client-section-workspace').hidden, true);
});
