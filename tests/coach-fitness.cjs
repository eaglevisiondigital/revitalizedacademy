'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');

const root = process.env.RVA_REVIEW_ASSET_ROOT || path.join(__dirname, '..');
const read = file => readFileSync(path.join(root, 'portal', file), 'utf8');
const markup = new JSDOM(read('index.html')).window.document;
const html = markup.getElementById('client-fitness-log').outerHTML;
const tick = () => new Promise(resolve => setImmediate(resolve));
const workout = {
  id: '1', kind: 'workout', title: 'Legs <img src=x>', log_date: '2026-12-31',
  exercises: [
    { name: 'Goblet squat', sets: 3, reps: 8, weight_lb: 22.5 },
    { name: 'Push-up', sets: 1, reps: 1 },
    { name: 'Plank', sets: 2, duration_seconds: 30 }
  ]
};
const walk = { id: '2', kind: 'activity', title: 'Walking', duration_minutes: 25, log_date: '2026-12-30' };
const page = (items = [workout, walk], has_more = false) => ({ data: { items, has_more } });

function fixture(t) {
  const w = new JSDOM(html, { runScripts: 'outside-only' }).window;
  t.after(() => w.close());
  const section = w.document.querySelector('#client-fitness-log');
  const toggle = section.querySelector('#client-fitness-toggle');
  const permissions = new Set(['crm.view', 'coaching.view', 'health.private.view']);
  const calls = [];
  const formatted = [];
  let request = 0;
  w.RA_PORTAL = {
    hasPermission: key => permissions.has(key),
    createAuthenticatedTaskGuard: () => ({
      begin: () => ++request,
      current: token => token === request,
      cancel: () => ++request
    }),
    authClient: {
      rpc: (name, args) => new Promise(resolve => calls.push({ name, args: { ...args }, resolve }))
    }
  };
  w.RVAFitness = {
    formatExercise(exercise) {
      formatted.push(exercise);
      return exercise.name + ' · ' + exercise.sets;
    }
  };
  w.eval(read('portal-coach-fitness.js'));
  const send = (name, detail) => w.document.dispatchEvent(new w.CustomEvent('ra:' + name, { detail }));
  const open = (contactId = 'member') => send('contact-opened', { contactId });
  const show = () => toggle.click();
  const reply = async result => { calls.at(-1).resolve(result); await tick(); };
  return { section, toggle, permissions, calls, formatted, send, open, show, reply };
}

test('Fitness log loads on demand, shows the recorded day and measurements and treats member text as text', async t => {
  const h = fixture(t);
  assert.ok(h.section.hidden);
  h.open();
  assert.ok(!h.section.hidden);
  assert.equal(h.calls.length, 0);
  h.show();
  assert.equal(h.calls[0].name, 'coach_get_fitness_log');
  assert.deepEqual(h.calls[0].args, { p_contact_id: 'member', p_offset: 0 });
  await h.reply(page());
  assert.equal(h.toggle.getAttribute('aria-expanded'), 'true');
  const rows = h.section.querySelectorAll('ol > li');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].querySelector('time').textContent, 'Dec 31, 2026');
  assert.equal(rows[0].querySelector('h4').textContent, workout.title);
  assert.deepEqual(h.formatted, workout.exercises);
  assert.deepEqual(Array.from(rows[0].querySelectorAll('ul li'), row => row.textContent),
    ['Goblet squat · 3', 'Push-up · 1', 'Plank · 2']);
  assert.equal(rows[1].querySelector('h4').textContent, 'Walking');
  assert.equal(rows[1].querySelector('strong').textContent, '25 min');
  assert.equal(h.section.querySelector('img,form,input,textarea,select,li button'), null);
  h.show();
  assert.equal(h.toggle.getAttribute('aria-expanded'), 'false');
  assert.doesNotMatch(h.section.textContent, /Goblet|Walking/);
});

test('Navigating history repeats the contact check and replaces the current page', async t => {
  const h = fixture(t);
  h.open('member-b');
  h.show();
  await h.reply(page(Array(20).fill(walk), true));
  const newer = h.section.querySelector('[data-newer]');
  const older = h.section.querySelector('[data-older]');
  assert.ok(newer.hidden && !older.hidden);
  older.click();
  assert.deepEqual(h.calls[1].args, { p_contact_id: 'member-b', p_offset: 20 });
  assert.doesNotMatch(h.section.textContent, /Walking/);
  await h.reply(page([{ ...walk, title: 'Tennis' }]));
  assert.match(h.section.textContent, /Tennis/);
  assert.ok(older.hidden && !newer.hidden);
  newer.click();
  assert.equal(h.calls[2].args.p_offset, 0);
  await h.reply({ error: { code: '42501' }, ...page() });
  assert.ok(h.section.hidden);
  assert.doesNotMatch(h.section.textContent, /Tennis|Walking|Goblet/);
});

test('Each private permission is required before requesting data', t => {
  const h = fixture(t);
  for (const key of [...h.permissions]) {
    h.permissions.delete(key);
    h.open();
    assert.ok(h.section.hidden);
    h.show();
    assert.equal(h.calls.length, 0);
    h.permissions.add(key);
  }
});

test('Contact, access and session changes discard late replies and clear private entries', async t => {
  const h = fixture(t);
  for (const event of ['contact-closed', 'staff-access-reset', 'permissions-refresh',
    'staff-access-refreshing', 'staff-access-unavailable']) {
    h.open();
    h.show();
    h.send(event);
    await h.reply(page());
    assert.ok(h.section.hidden);
    assert.doesNotMatch(h.section.textContent, /Goblet|Walking/);
    h.send('permissions-loaded');
    h.open();
    h.show();
    await h.reply(page());
    assert.match(h.section.textContent, /Walking/);
    h.send(event);
    assert.doesNotMatch(h.section.textContent, /Walking/);
    h.send('permissions-loaded');
  }
});

test('A late read cannot overwrite the next client or restore a closed log', async t => {
  const h = fixture(t);
  h.open('first');
  h.show();
  h.open('second');
  h.show();
  await h.reply(page([]));
  h.calls[0].resolve(page());
  await tick();
  assert.match(h.section.textContent, /No workouts or activities logged yet/);
  assert.doesNotMatch(h.section.textContent, /Walking/);
  h.show();
  h.show();
  h.show();
  await h.reply(page());
  assert.doesNotMatch(h.section.textContent, /Walking/);
});

test('Failed and incomplete reads offer a retry and never display raw errors or partial data', async t => {
  const h = fixture(t);
  h.open();
  h.show();
  for (const result of [{ error: { message: 'private error' } }, page([walk, { ...workout, exercises: [] }])]) {
    await h.reply(result);
    assert.match(h.section.textContent, /Could not load/);
    assert.doesNotMatch(h.section.textContent, /private error|Walking|No workouts/);
    const retry = h.section.querySelector('[data-retry]');
    assert.ok(!retry.hidden);
    retry.click();
  }
  await h.reply(page());
  assert.match(h.section.textContent, /Walking/);
});

function coachLibrary(t) {
  const w = new JSDOM(markup.querySelector('.work-desk-panel').outerHTML, { runScripts: 'outside-only' }).window;
  t.after(() => w.close());
  const d = w.document;
  const toggle = d.getElementById('coach-exercises-toggle');
  const panel = d.getElementById('coach-exercise-library');
  const permissions = new Set(['coaching.view']);
  const catalog = Array.from({ length: 35 }, (_, i) =>
    ({ id: 'strength-' + i, name: 'Lift ' + i, category: 'strength', equipment: ['barbell'] }));
  catalog.push({ id: 'steps', name: 'Step-Up', category: 'cardio', tags: ['log:reps'] });
  const calls = [], saved = [];
  const api = {
    from(table) {
      assert.equal(table, 'exercise_catalog');
      return {
        select() { return this; },
        eq(key, value) { assert.deepEqual([key, value], ['status', 'published']); return this; },
        order() { return this; },
        async range(start, end) { return { data: catalog.slice(start, end + 1) }; }
      };
    },
    async rpc(name, args) {
      calls.push(name);
      if (name === 'get_my_saved_exercises') return { data: saved.slice() };
      assert.equal(name, 'save_my_exercise');
      const { p_item } = args;
      const data = p_item.exercise_id ? catalog.find(row => row.id === p_item.exercise_id) :
        { id: 'manual', ...p_item, tags: ['log:' + p_item.metric] };
      saved.push(data);
      return { data };
    }
  };
  let revision = 0;
  w.RA_PORTAL = {
    authClient: api,
    hasPermission: key => permissions.has(key),
    createAuthenticatedTaskGuard: () => ({
      begin: () => ++revision, current: id => revision === id, cancel: () => ++revision
    })
  };
  for (const file of ['js/exercise-picker.js', 'member/workouts/fitness.js', 'portal/portal-coach-fitness.js']) {
    w.eval(readFileSync(path.join(root, file), 'utf8'));
  }
  const send = name => d.dispatchEvent(new w.Event('ra:' + name));
  const show = source => panel.querySelector('[data-source="' + source + '"]').click();
  const change = (input, value) => {
    input.value = value;
    input.dispatchEvent(new w.Event(input.type === 'search' ? 'input' : 'change'));
  };
  const list = panel.querySelector('ul');
  return { w, toggle, panel, list, api, calls, saved, permissions, send, show, change };
}

test('Coaching view alone can filter, save and reopen an exercise without a client or publishing access', async t => {
  const { panel, toggle, send, change, saved, show, calls, list } = coachLibrary(t);
  assert.ok(toggle.hidden);
  send('permissions-loaded');
  assert.ok(!toggle.hidden && panel.hidden);
  assert.equal(calls.length, 0);
  toggle.click();
  await tick();
  assert.equal(list.children.length, 12);
  panel.querySelector('[data-more]').click();
  assert.equal(list.children.length, 24);
  change(panel.querySelector('[data-filters] select'), 'cardio');
  change(panel.querySelector('input[type=search]'), 'stepup');
  assert.equal(list.children.length, 1);
  assert.match(list.textContent, /Step-Up.*Reps only/);
  list.querySelector('button').click();
  await tick();
  assert.equal(saved[0].id, 'steps');
  assert.ok(list.querySelector('button').disabled);
  show('mine');
  assert.equal(list.children.length, 1);
  assert.match(list.textContent, /Step-Up/);
  toggle.click();
  assert.equal(list.children.length, 0);
  toggle.click();
  await tick();
  show('mine');
  assert.match(list.textContent, /Step-Up/);
  assert.deepEqual(calls, ['get_my_saved_exercises', 'save_my_exercise', 'get_my_saved_exercises']);
});

test('A private manual exercise uses only save_my_exercise and displays as text in My exercises', async t => {
  const { panel, toggle, send, show, saved, list, calls } = coachLibrary(t);
  send('permissions-loaded');
  toggle.click();
  await tick();
  show('create');
  const form = panel.querySelector('form');
  form.elements.name.value = '   ';
  assert.ok(!form.checkValidity());
  form.elements.name.value = ' Side plank <img> ';
  form.elements.category.value = 'mobility';
  form.elements.metric.value = 'duration';
  form.requestSubmit();
  form.requestSubmit();
  await tick();
  assert.deepEqual(calls, ['get_my_saved_exercises', 'save_my_exercise']);
  assert.deepEqual(saved[0], { id: 'manual', name: 'Side plank <img>', category: 'mobility', metric: 'duration', tags: ['log:duration'] });
  assert.match(list.textContent, /Side plank <img>.*Time/);
  assert.equal(list.querySelector('img'), null);
  assert.equal(panel.querySelector('[data-source=mine]').getAttribute('aria-pressed'), 'true');
  send('staff-access-reset');
  assert.equal(form.elements.name.value, '');
  assert.doesNotMatch(panel.textContent, /Side plank/);
});

test('Coach library stays closed without coaching.view and rejects late private reads after access changes', async t => {
  const { toggle, panel, api, calls, send, permissions } = coachLibrary(t);
  permissions.clear();
  permissions.add('learning.manage');
  send('permissions-loaded');
  toggle.click();
  assert.ok(toggle.hidden && panel.hidden);
  assert.equal(calls.length, 0);
  permissions.add('coaching.view');
  send('permissions-loaded');
  let respond;
  api.rpc = () => new Promise(resolve => { respond = resolve; });
  toggle.click();
  send('staff-access-refreshing');
  respond({ data: [{ id: 'late', name: 'Old private exercise' }] });
  await tick();
  assert.ok(panel.hidden && toggle.hidden);
  assert.doesNotMatch(panel.textContent, /Old private exercise/);
  send('permissions-loaded');
  assert.ok(panel.hidden && !toggle.hidden);
});

test('A failed catalog read leaves saved exercises available. A rejected save keeps the manual form', async t => {
  const { panel, list, toggle, send, show, api, saved } = coachLibrary(t);
  const from = api.from;
  api.from = () => { throw Error('offline'); };
  saved.push({ id: 'private', name: 'Favourite stretch' });
  send('permissions-loaded');
  toggle.click();
  await tick();
  assert.ok(!panel.querySelector('[data-retry]').hidden);
  show('mine');
  assert.match(list.textContent, /Favourite stretch/);
  show('all');
  api.from = from;
  panel.querySelector('[data-retry]').click();
  await tick();
  assert.equal(list.children.length, 12);
  show('create');
  const form = panel.querySelector('form');
  api.rpc = async () => ({ error: { message: 'private error' } });
  form.elements.name.value = 'Wall press';
  form.requestSubmit();
  await tick();
  assert.equal(form.elements.name.value, 'Wall press');
  assert.match(panel.textContent, /Could not save/);
  assert.doesNotMatch(panel.textContent, /private error/);
  send('workspace-changed');
  assert.ok(panel.hidden);
  assert.equal(form.elements.name.value, '');
});
