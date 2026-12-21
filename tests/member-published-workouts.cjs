'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const { createClient } = require('@supabase/supabase-js');

const read = file => fs.readFileSync('member/workouts/' + file, 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const catalog = [
  { id: 'home', title: '5x15 At Home Bodyweight Workout', duration_minutes: 15, workout_type: 'strength' },
  { id: 'walk', title: 'Evening walk' },
];
const names = ['Bodyweight Squat', 'Pull-Up', 'Hollow Body Hold', 'Push-Up', 'Bodyweight Calf Raise'];
const items = names.map(name => ({ sets: 1, reps: 'RPE 6-7', rest_seconds: 0, exercise: { name } }));

async function openLibrary(t, {
  paid = true,
  list = () => Response.json(catalog),
  detail = () => Response.json({ items: [items[0], { exercise: null }, ...items.slice(1)] }),
} = {}) {
  const { window } = new JSDOM(read('index.html'), {
    url: 'https://academy.example/member/workouts/', runScripts: 'outside-only',
  });
  t.after(() => window.close());
  const requests = [], calls = [];
  let onChange;
  // Exercise the installed SDK's actual nested filters and ordering without contacting a database.
  const db = createClient('https://db.example', 'fixture', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url, options) => {
      const { pathname, searchParams } = new URL(url);
      requests.push({ method: options.method, pathname, query: Object.fromEntries(searchParams) });
      return searchParams.has('id') ? detail() : list();
    } },
  });
  window.RVA_ENV = {};
  window.supabase = { createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: 'member' } } }),
      onAuthStateChange(callback) { onChange = callback; },
    },
    async rpc(name) {
      calls.push(name);
      if (name === 'member_paid_access_allowed') return { data: paid };
      if (name === 'get_my_client_workouts') return { data: { available: false, workouts: [] } };
      throw Error('Unexpected RPC ' + name);
    },
    from: table => db.from(table),
  }) };
  window.eval(read('client-workouts.js'));
  window.eval(read('route.js'));
  await tick();
  const { document } = window;
  const find = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const click = label => all('button').find(button => button.textContent === label).click();
  return { window, requests, calls, find, all, click, signOut: () => onChange('SIGNED_OUT', null) };
}

test('paid members without assigned workout access can search and play published templates read-only', async t => {
  const { window, requests, calls, find, all, click } = await openLibrary(t);
  assert.equal(find('[aria-selected="true"]').textContent, 'Library');
  assert.deepEqual(all('[data-published] strong').map(el => el.textContent), catalog.map(row => row.title));
  assert.equal(requests[0].query.order, 'title.asc');
  find('[aria-label="Search workouts"]').click();
  const field = find('input[type="search"]');
  field.value = '5X15';
  field.dispatchEvent(new window.Event('input'));
  assert.equal(all('[data-published]').length, 1);
  assert.match(find('[data-published]').textContent, /15 min · Strength.*Start Workout/);
  find('[data-published]').click();
  await tick();
  assert.equal(requests.length, 2);
  for (const { method, pathname, query } of requests) {
    assert.equal(method, 'GET');
    assert.equal(pathname, '/rest/v1/workout_templates');
    assert.equal(query.status, 'eq.published');
  }
  const { query } = requests[1];
  assert.equal(query.id, 'eq.home');
  assert.equal(query['items.exercise.status'], 'eq.published');
  assert.equal(query['items.order'], 'sort_order.asc,id.asc');
  assert.match(query.select, /items:workout_template_exercises\(.*exercise:exercise_catalog\(.*video_url/);
  assert.deepEqual(all('.client-workouts-choice strong').map(el => el.textContent), names);
  assert.match(find('.client-workouts-choice').textContent, /1 set · RPE 6-7 · 0 sec rest/);
  all('.client-workouts-choice').at(-1).click();
  assert.equal(find('.client-workouts-exercise-name').textContent, names.at(-1));
  assert.doesNotMatch(find('#client-section-content').textContent, /Mark complete/);
  click('Back to workouts');
  assert.equal(find('input[type="search"]').value, '5X15');
  assert.equal(window.document.activeElement, find('[data-workout-id="home"]'));
  assert.deepEqual(calls, ['member_paid_access_allowed', 'get_my_client_workouts']);
});

test('the paid gate blocks catalog reads and failed catalog requests can be retried', async t => {
  const denied = await openLibrary(t, { paid: false });
  assert.equal(denied.find('#client-section-workspace').hidden, true);
  assert.deepEqual(denied.calls, ['member_paid_access_allowed']);
  assert.equal(denied.requests.length, 0);
  let attempts = 0;
  const { find, click } = await openLibrary(t, { list: () => ++attempts === 1
    ? Response.json({ message: 'internal detail' }, { status: 403 }) : Response.json(catalog) });
  assert.match(find('.client-workouts-empty').textContent, /could not be loaded/);
  assert.doesNotMatch(find('#client-section-content').textContent, /internal detail/);
  click('Try again');
  await tick();
  assert.ok(find('[data-workout-id="home"]'));
});

test('signing out while a published workout loads discards its exercises', async t => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const { find, signOut, requests } = await openLibrary(t, { detail: () => pending });
  find('[data-workout-id="home"]').click();
  await tick();
  assert.equal(requests.length, 2);
  signOut();
  finish(Response.json({ items }));
  await tick();
  assert.equal(find('#client-section-content').childElementCount, 0);
  assert.equal(find('#client-section-workspace').hidden, true);
});
