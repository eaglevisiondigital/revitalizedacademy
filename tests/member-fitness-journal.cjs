'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

const read = file => fs.readFileSync('member/workouts/' + file, 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const rows = [
  { id: 'row', name: 'Dumbbell row', category: 'strength', equipment: ['dumbbell'], exercise_provider: 'repdb' },
  { id: 'hold', name: 'Plank', category: 'core' },
  { id: 'press', name: 'Push-up', category: 'strength' },
];

async function open(t, {
  allowed = true, available = true, workouts = [], library, save, history, savedExercises, addExercise,
} = {}) {
  const { window: w } = new JSDOM(read('index.html'), {
    url: 'https://academy.example/member/workouts/', runScripts: 'outside-only',
  });
  t.after(() => w.close());
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new w.Event('close'));
  };
  let changed;
  const client = {
    auth: {
      getUser: async () => ({ data: { user: { id: 'member' } } }),
      onAuthStateChange(callback) { changed = callback; },
    },
    async rpc(name) {
      if (name === 'member_paid_access_allowed') return { data: allowed };
      if (name === 'get_my_client_workouts') return { data: { available, workouts, today: '2026-12-31' } };
      throw new Error('Unhandled RPC ' + name);
    },
  };
  w.RVA_ENV = {};
  w.supabase = { createClient: () => client };
  const calls = { created: 0, save: [], history: [], ranks: 0, exercises: [] };
  const saved = [];
  w.RVAFitness = {
    formatExercise: row => row.name,
    create(db, current) {
      calls.created++;
      assert.equal(db, client);
      assert.ok(current());
      return {
        library: library || (async () => rows),
        savedExercises: savedExercises || (async () => saved),
        async addExercise(entry) {
          calls.exercises.push({ ...entry });
          if (addExercise) return addExercise(entry);
          const row = entry.exercise_id
            ? rows.find(row => row.id === entry.exercise_id)
            : { id: 'manual', name: entry.name, category: entry.category, tags: ['log:' + entry.metric] };
          saved.push(row);
          return row;
        },
        async save(entry) {
          calls.save.push(JSON.parse(JSON.stringify(entry)));
          return save ? save(entry) : entry.id;
        },
        async history(offset) {
          calls.history.push(offset);
          if (history) return history(offset);
          const items = calls.save.map(entry => ({
            ...entry, log_date: '2026-12-31',
            exercises: entry.exercises?.map(row => ({ ...row, name: rows.concat(saved).find(r => r.id === row.exercise_id).name })),
          }));
          return { items, has_more: false };
        },
        mountRanks() { calls.ranks++; },
      };
    },
  };
  for (const file of ['../../js/exercise-picker.js', 'journal.js', 'client-workouts.js', 'route.js']) w.eval(read(file));
  await tick();
  const find = selector => w.document.querySelector(selector);
  function click(label) {
    const button = Array.from(w.document.querySelectorAll('button')).find(el => !el.closest('[hidden]') &&
      (el.getAttribute('aria-label') || el.textContent) === label);
    assert.ok(button, label);
    button.click();
  }
  function set(label, value, parent = w.document) {
    const el = Array.from(parent.querySelectorAll('label')).find(el => el.firstChild.data === label)?.control;
    assert.ok(el && !el.closest('[hidden]'), label);
    el.value = value;
    el.dispatchEvent(new w.Event(el.tagName === 'SELECT' ? 'change' : 'input'));
  }
  return { find, click, set, calls, signOut: () => changed('SIGNED_OUT', null) };
}

test('without a plan, build a workout from the library and see the saved entry and ranks', async t => {
  const { find, click, set, calls } = await open(t);
  assert.equal(find('[aria-selected="true"]').textContent, 'Library');
  click('Build a workout');
  await tick();
  set('Workout name', ' Upper <b>body</b> ');
  set('Category', 'strength');
  assert.equal(find('[aria-label="Add Plank"]'), null);
  assert.equal(find('.journal-credit').hidden, false);
  set('Search exercises', 'row');
  assert.equal(find('[aria-label="Add Push-up"]'), null);
  click('Add Dumbbell row');
  set('Sets', 3);
  set('Reps per set', 8);
  set('Weight (lb)', 22.5);
  click('Add exercise');
  set('Category', 'core');
  click('Add Plank');
  set('Seconds per set', 40);
  click('Add exercise');
  set('Category', '');
  click('Add Push-up');
  set('Reps per set', 15, find('.journal-exercise:last-child'));
  click('Save workout');
  await tick();
  assert.equal(calls.save.length, 1);
  const { id, ...entry } = calls.save[0];
  assert.match(id, /^[\da-f-]{36}$/);
  assert.deepEqual(entry, {
    kind: 'workout', title: 'Upper <b>body</b>', exercises: [
      { exercise_id: 'row', sets: 3, reps: 8, weight_lb: 22.5 },
      { exercise_id: 'hold', sets: 1, duration_seconds: 40 },
      { exercise_id: 'press', sets: 1, reps: 15 },
    ],
  });
  assert.equal(find('[aria-selected="true"]').textContent, 'Completed');
  assert.equal(find('.journal-history b'), null);
  assert.match(find('.journal-history').textContent, /Upper <b>body<\/b>.*Dumbbell row.*Plank.*Push-up/);
  assert.equal(find('.journal-history time').dateTime, '2026-12-31');
  assert.equal(calls.ranks, 1);
  assert.equal(find('.journal-editor'), null);
});

test('record a walk, sport and other activity in minutes. Empty and invalid entries stay open', async t => {
  const { find, click, set, calls } = await open(t);
  click('For You');
  click('Log activity');
  for (const minutes of ['', 0, 0.5, 1441]) {
    set('Minutes', minutes);
    click('Save activity');
  }
  assert.equal(calls.save.length, 0);
  set('Minutes', 24);
  click('Save activity');
  await tick();
  assert.match(find('.journal-history').textContent, /Walking24 min/);
  for (const [key, label, title] of [['sport', 'Sport', 'Basketball'], ['other', 'Activity name', 'Gardening']]) {
    click('Log activity');
    set('Activity', key);
    set('Minutes', 35);
    set(label, '  ');
    click('Save activity');
    assert.ok(find('.journal-editor').open);
    set(label, title);
    click('Save activity');
    await tick();
  }
  assert.deepEqual(calls.save.map(({ id, ...entry }) => entry), [
    { kind: 'activity', title: 'Walking', duration_minutes: 24 },
    { kind: 'activity', title: 'Basketball', duration_minutes: 35 },
    { kind: 'activity', title: 'Gardening', duration_minutes: 35 },
  ]);
  assert.equal(calls.ranks, 3);
});

test('recording a separate activity leaves the assigned workout scheduled', async t => {
  const assignment = { id: 'coach', title: 'Strength basics', scheduled_date: '2026-12-31', status: 'assigned' };
  const { find, click, set, calls } = await open(t, { workouts: [assignment] });
  assert.equal(find('[aria-selected="true"]').textContent, 'For You');
  assert.equal(find('[data-workout-id]').dataset.workoutId, 'coach');
  click('Log activity');
  set('Minutes', 20);
  click('Save activity');
  await tick();
  assert.equal(find('[data-workout-id]'), null);
  assert.equal(calls.save.length, 1);
  click('Library');
  assert.match(find('[data-workout-id]').textContent, /Strength basics.*Scheduled/);
});

test('remove exercises, switch measurement type and enforce numeric limits before saving', async t => {
  const { click, set, calls } = await open(t);
  click('Build a workout');
  await tick();
  set('Workout name', 'Routine');
  click('Add Push-up');
  click('Remove Push-up');
  click('Save workout');
  click('Add Plank');
  set('Seconds per set', 0);
  click('Save workout');
  set('Track by', 'weight');
  set('Reps per set', 12);
  set('Weight (lb)', 2.123);
  click('Save workout');
  set('Track by', 'reps');
  set('Sets', 1.5);
  click('Save workout');
  assert.equal(calls.save.length, 0);
  set('Sets', 2);
  click('Save workout');
  await tick();
  assert.deepEqual(calls.save[0].exercises, [{ exercise_id: 'hold', sets: 2, reps: 12 }]);
});

test('the same retry keeps its ID, changed data gets a fresh ID and a pending request blocks double clicks', async t => {
  let finish;
  const { click, find, set, calls } = await open(t, { save: () => new Promise(resolve => { finish = resolve; }) });
  click('Log activity');
  set('Minutes', 20);
  click('Save activity');
  click('Save activity');
  assert.equal(calls.save.length, 1);
  finish(null);
  await tick();
  assert.match(find('.journal-editor [role=status]').textContent, /try again/);
  click('Save activity');
  finish(null);
  await tick();
  assert.equal(calls.save[0].id, calls.save[1].id);
  set('Minutes', 21);
  click('Save activity');
  assert.notEqual(calls.save[1].id, calls.save[2].id);
  finish(calls.save[2].id);
  await tick();
  assert.equal(calls.ranks, 1);
});

test('retry a failed library load, cancel safely and fetch more history only on request', async t => {
  let attempts = 0;
  const { find, click, calls } = await open(t, {
    library: async () => {
      if (++attempts === 1) throw Error('private details');
      return rows;
    },
    history: async offset => ({
      has_more: offset === 0,
      items: [{ kind: 'activity', title: offset ? 'Tennis' : 'Walking', duration_minutes: 12, log_date: '2026-12-31' }],
    }),
  });
  click('Build a workout');
  await tick();
  assert.doesNotMatch(find('.journal-editor').textContent, /private details/);
  click('Try again');
  await tick();
  click('Add Plank');
  click('Cancel');
  assert.equal(calls.save.length, 0);
  click('Ranks and medals');
  await tick();
  click('Show more entries');
  await tick();
  assert.deepEqual(calls.history, [0, 1]);
  assert.match(find('.journal-history').textContent, /Walking.*Tennis/);
});

test('paid access and fitness entitlement gate the journal, and sign-out drops pending responses', async t => {
  for (const options of [{ allowed: false }, { available: false }]) {
    const { find, calls } = await open(t, options);
    assert.equal(calls.created, 0);
    assert.equal(find('.journal-actions'), null);
  }
  let finish;
  const { find, click, set, signOut, calls } = await open(t, { save: () => new Promise(resolve => { finish = resolve; }) });
  click('Log activity');
  set('Minutes', 20);
  click('Save activity');
  signOut();
  finish(calls.save[0].id);
  await tick();
  assert.equal(find('#client-section-content').childElementCount, 0);
  assert.equal(calls.ranks, 0);
  assert.deepEqual(calls.history, []);
});

test('save a library movement and a manual exercise, then reuse both in a later workout', async t => {
  const { find, click, set, calls } = await open(t);
  click('Build a workout');
  await tick();
  set('Search exercises', 'dumbbell');
  click('Save Dumbbell row to My exercises');
  await tick();
  assert.match(find('.journal-library').textContent, /Dumbbell row saved to My exercises/);
  click('My exercises');
  assert.ok(find('[aria-label="Add Dumbbell row"]'));
  assert.equal(find('[aria-label="Add Push-up"]'), null);
  set('Search exercises', 'Side hold');
  click('Create exercise');
  assert.equal(find('.journal-manual input').value, 'Side hold');
  set('Exercise category', 'mobility');
  set('Default tracking', 'duration');
  click('Save exercise');
  await tick();
  assert.equal(find('.journal-sources [aria-pressed="true"]').textContent, 'My exercises');
  assert.deepEqual(calls.exercises, [
    { exercise_id: 'row' }, { name: 'Side hold', category: 'mobility', metric: 'duration' },
  ]);
  click('Cancel');
  assert.equal(calls.save.length, 0);

  click('Build a workout');
  await tick();
  set('Workout name', 'Repeat');
  click('My exercises');
  click('Add Side hold');
  set('Seconds per set', 45);
  click('Add exercise');
  click('Add Dumbbell row');
  set('Reps per set', 12);
  set('Weight (lb)', 30);
  click('Save workout');
  await tick();
  assert.deepEqual(calls.save[0].exercises, [
    { exercise_id: 'manual', sets: 1, duration_seconds: 45 },
    { exercise_id: 'row', sets: 1, reps: 12, weight_lb: 30 },
  ]);
  assert.match(find('.journal-history').textContent, /Side hold.*Dumbbell row/);
});

test('manual entry works without the catalog, rejects blanks and keeps the form after an unsuccessful save', async t => {
  let reply;
  const { find, click, set, calls } = await open(t, {
    library: async () => { throw Error('private details'); },
    addExercise: () => new Promise((resolve, reject) => { reply = { resolve, reject }; }),
  });
  click('Build a workout');
  await tick();
  click('Create exercise');
  set('Exercise name', '   ');
  click('Save exercise');
  assert.equal(calls.exercises.length, 0);
  set('Exercise name', 'My <i>press</i>');
  click('Save exercise');
  click('Save exercise');
  assert.equal(calls.exercises.length, 1);
  reply.reject(Error('private details'));
  await tick();
  assert.doesNotMatch(find('.journal-library').textContent, /private details/);
  assert.equal(find('.journal-manual input').value, 'My <i>press</i>');
  click('Save exercise');
  reply.resolve({ id: 'manual', name: 'My <i>press</i>', category: 'strength' });
  await tick();
  assert.equal(find('.journal-library i'), null);
  assert.equal(find('.journal-match strong').textContent, 'My <i>press</i>');
});

test('a slow catalog does not replace My exercises, and a saved list failure can be retried', async t => {
  let finish;
  let attempts = 0;
  const { find, click } = await open(t, {
    library: () => new Promise(resolve => { finish = resolve; }),
    savedExercises: async () => {
      if (++attempts === 1) throw Error('private details');
      return [rows[0]];
    },
  });
  click('Build a workout');
  click('My exercises');
  await tick();
  click('Try again');
  await tick();
  finish(rows);
  await tick();
  assert.ok(find('[aria-label="Add Dumbbell row"]'));
  assert.equal(find('[aria-label="Add Plank"]'), null);
  click('All exercises');
  assert.ok(find('[aria-label="Add Plank"]'));
  assert.equal(find('[data-exercise="row"]').disabled, true);
});
