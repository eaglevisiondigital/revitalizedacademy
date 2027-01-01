const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');
const { installBetaFixture } = require('./helpers/beta-core-fixture.cjs');

const published = { methodology_id: 'synthetic-method', status: 'published', category: 'strength' };
const exercises = [
  { ...published, name: 'Dumbbell Press', id: 'press', primary_muscle_group: 'chest', equipment: ['dumbbells'], exercise_provider: 'repdb' },
  { ...published, name: 'Push-Up', id: 'push' },
  { ...published, name: 'Rowing Machine', id: 'rowing', category: 'cardio' },
  { ...published, name: 'Plank', id: 'hold' },
  { ...published, name: 'Jumping Jacks', id: 'jump', tags: ['log:reps'], category: 'cardio' },
  { ...published, name: 'Hidden', id: 'draft', status: 'draft' },
  { ...published, name: 'Retired', id: 'archived', status: 'archived' },
  { ...published, name: 'Step-Up', id: 'step', methodology_id: 'other' },
];

function setup(t) {
  const { window } = new JSDOM('', { runScripts: 'outside-only' });
  t.after(() => window.close());
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const { state, client } = installBetaFixture(window);
  state.tables.exercise_catalog = exercises;
  const from = client.from;
  client.from = table => {
    const query = from(table);
    query.range = async (start, end) => {
      const response = await query;
      return response.error ? response : { data: response.data.slice(start, end + 1) };
    };
    return query;
  };
  window.eval(readFileSync('js/exercise-picker.js', 'utf8'));
  window.eval(readFileSync('portal/portal-content-composition.js', 'utf8'));
  return { window, state, client, picker: window.RVAExercisePicker };
}

test('member search combines words and category and uses tracking tags before defaults', async t => {
  const { client, picker } = setup(t);
  const rows = await picker.load(client);
  assert.deepEqual(Array.from(rows, row => row.id), ['press', 'push', 'rowing', 'hold', 'jump', 'step']);
  assert.deepEqual(Array.from(picker.categories(rows)), ['cardio', 'strength']);
  assert.equal(picker.filter(rows, 'CHEST dumbbells', 'strength')[0].name, 'Dumbbell Press');
  assert.equal(picker.filter(rows, 'pushup')[0].id, 'push');
  const variants = ['High Plank', 'Plank Walk', 'Plank'].map(name => ({ name }));
  assert.deepEqual(Array.from(picker.filter(variants, 'plank'), row => row.name), ['Plank', 'Plank Walk', 'High Plank']);
  assert.equal(picker.filter(rows, 'push up', 'cardio').length, 0);
  assert.equal(picker.filter(rows, '', 'cardio').length, 2);
  assert.deepEqual(Array.from(rows, picker.metric), ['weight', 'reps', 'duration', 'duration', 'reps', 'reps']);
});

test('later pages remain searchable and a failed read does not look like an empty library', async t => {
  const { client, picker, state } = setup(t);
  state.tables.exercise_catalog = Array.from({ length: 1003 }, (_, id) => ({ ...published, id, name: 'Lift ' + id }));
  assert.equal(picker.filter(await picker.load(client), 'Lift 1002')[0].id, 1002);
  assert.equal(state.calls.length, 3);
  state.overrides.exercise_catalog = { error: new Error('Library unavailable') };
  await assert.rejects(picker.load(client), /Library unavailable/);
});

test('identical standard movements appear once for members and retain the right staff ID', async t => {
  const { client, picker, state } = setup(t);
  const movement = { ...published, name: 'Bench Press', equipment: ['dumbbells'], tags: ['log:weight'] };
  state.tables.exercise_catalog = [
    { ...movement, id: 'a' },
    { ...movement, id: 'b', methodology_id: 'second' },
    { ...movement, id: 'c', methodology_id: 'third', equipment: ['barbell'] },
  ];
  assert.deepEqual(Array.from(await picker.load(client), row => row.id), ['a', 'c']);
  assert.deepEqual(Array.from(await picker.load(client, 'second'), row => row.id), ['b']);
});

test('staff search respects the workout methodology, saves a catalog ID and restores the selection on edit', async t => {
  const { state, window } = setup(t);
  await window.RA_CONTENT_COMPOSITION.open('workouts', { id: 'workout-a' });
  const doc = window.document;
  const form = doc.querySelector('.beta-composition form');
  const { exercise_search: search, exercise_category: category, exercise_id: select } = form.elements;
  assert.equal(form.querySelector('a').href, 'https://repdb.co/');
  assert.deepEqual(Array.from(select.options, option => option.value), ['', 'press', 'push', 'rowing', 'hold', 'jump']);
  search.value = 'press';
  search.dispatchEvent(new window.Event('input'));
  assert.equal(select.options.length, 2);
  select.value = 'press';
  category.value = 'cardio';
  category.dispatchEvent(new window.Event('change'));
  assert.equal(select.value, '');
  assert.match(form.textContent, /No matches/);
  assert.equal(form.checkValidity(), false);
  search.value = 'rowing';
  search.dispatchEvent(new window.Event('input'));
  select.value = 'rowing';
  form.elements.duration_seconds.value = '60';
  form.requestSubmit();
  await new Promise(resolve => setImmediate(resolve));
  const [saved] = state.tables.workout_template_exercises;
  assert.equal(saved.exercise_id, 'rowing');
  assert.equal(saved.duration_seconds, 60);
  assert.equal('exercise_search' in saved, false);
  form.elements.exercise_search.value = 'press';
  form.elements.exercise_search.dispatchEvent(new window.Event('input'));
  doc.querySelector('.beta-composition-list button').click();
  assert.equal(form.elements.exercise_id.value, 'rowing');
  assert.equal(form.elements.duration_seconds.value, '60');
  doc.dispatchEvent(new window.Event('ra:staff-access-reset'));
  assert.equal(doc.querySelector('dialog'), null);
});

const tick = () => new Promise(resolve => setImmediate(resolve));
function choose(window, input, value) {
  input.value = value;
  input.dispatchEvent(new window.Event(input.type === 'search' ? 'input' : 'change'));
}

test('staff can save a shared exercise, use it from My exercises and find it on the next workout', async t => {
  const { window, state, client } = setup(t);
  const shared = { ...published, id: 'shared', methodology_id: 'other', tags: ['rva:library', 'log:weight'], name: 'Front squat' };
  state.tables.exercise_catalog = [...exercises, shared, { ...shared, id: 'hidden-shared', status: 'draft' }];
  const saved = [], added = [];
  window.RVAFitness = { create(db, current) {
    assert.equal(db, client);
    assert.ok(current());
    return {
      async savedExercises() { return saved; },
      async addExercise(body) {
        added.push({ ...body });
        saved.push(shared);
        return shared;
      }
    };
  } };
  await window.RA_CONTENT_COMPOSITION.open('workouts', { id: 'workout-a' });
  const form = window.document.querySelector('.beta-composition form');
  const { exercise_source: source, exercise_id: exercise } = form.elements;
  assert.deepEqual(Array.from(exercise.options, option => option.value), ['', 'press', 'push', 'rowing', 'hold', 'jump', 'shared']);
  choose(window, source, 'saved');
  assert.match(form.textContent, /Choose an exercise from All exercises/);
  choose(window, source, 'all');
  choose(window, exercise, 'shared');
  const save = form.querySelector('[data-save-exercise]');
  save.click();
  save.click();
  await tick();
  assert.ok(save.disabled);
  assert.deepEqual(added, [{ exercise_id: shared.id }]);
  assert.equal(state.tables.workout_template_exercises.length, 0);
  choose(window, source, 'saved');
  assert.deepEqual(Array.from(exercise.options, option => option.value), ['', 'shared']);
  assert.equal(exercise.value, 'shared');
  form.requestSubmit();
  await tick();
  assert.equal(state.tables.workout_template_exercises[0].exercise_id, shared.id);
  assert.equal(form.elements.exercise_source.value, 'saved');
  assert.equal(state.calls.filter(call => call.table === 'exercise_catalog').length, 1);

  await window.RA_CONTENT_COMPOSITION.open('workouts', { id: 'workout-a' });
  const fields = window.document.querySelector('.beta-composition form').elements;
  choose(window, fields.exercise_source, 'saved');
  choose(window, fields.exercise_search, 'front');
  assert.equal(fields.exercise_id.options[1].value, shared.id);
  choose(window, fields.exercise_category, 'cardio');
  assert.equal(fields.exercise_id.options.length, 1);
  assert.equal(added.length, 1);
});

test('the staff list stays small and editing restores a movement on the final page', async t => {
  const { window, state } = setup(t);
  state.tables.exercise_catalog = Array.from({ length: 2503 }, (_, index) => ({
    ...published, id: 'id-' + index, name: 'Movement ' + index
  }));
  await window.RA_CONTENT_COMPOSITION.open('workouts', { id: 'workout-a' });
  const form = window.document.querySelector('.beta-composition form');
  assert.equal(form.elements.exercise_id.options.length, 51);
  assert.match(form.textContent, /1 to 50 of 2503/);
  const page = label => Array.from(form.querySelectorAll('button')).find(button => button.textContent === label).click();
  page('Next');
  assert.equal(form.elements.exercise_id.options[1].value, 'id-50');
  page('Previous');
  assert.equal(form.elements.exercise_id.options[1].value, 'id-0');
  choose(window, form.elements.exercise_search, 'Movement 2502');
  choose(window, form.elements.exercise_id, 'id-2502');
  form.requestSubmit();
  await tick();
  assert.equal(state.tables.workout_template_exercises[0].exercise_id, 'id-2502');
  window.document.querySelector('.beta-composition-list button').click();
  assert.equal(form.elements.exercise_id.value, 'id-2502');
  assert.equal(form.elements.exercise_id.options.length, 4);
  assert.ok(!form.elements.cancel_edit.hidden);
  assert.equal(state.calls.filter(call => call.table === 'exercise_catalog').length, 6);
});

test('staff can retry saved exercise reads and writes without losing the workout or showing stale data', async t => {
  const { window } = setup(t);
  let reads = 0, writes = 0, release;
  window.RVAFitness = { create: () => ({
    async savedExercises() {
      if (++reads === 1) throw Error('private error');
      return [];
    },
    async addExercise() {
      if (++writes === 1) throw Error('private error');
      return new Promise(resolve => { release = resolve; });
    }
  }) };
  await window.RA_CONTENT_COMPOSITION.open('workouts', { id: 'workout-a' });
  const form = window.document.querySelector('.beta-composition form');
  const save = form.querySelector('[data-save-exercise]');
  choose(window, form.elements.exercise_id, 'hold');
  form.elements.duration_seconds.value = '45';
  assert.match(save.textContent, /Reload/);
  assert.ok(form.checkValidity());
  save.click();
  await tick();
  assert.match(save.textContent, /Save to My exercises/);
  save.click();
  await tick();
  assert.match(window.document.body.textContent, /Could not save/);
  assert.doesNotMatch(window.document.body.textContent, /private error/);
  assert.equal(form.elements.duration_seconds.value, '45');
  save.click();
  window.document.dispatchEvent(new window.Event('ra:staff-access-unavailable'));
  release({ id: 'hold', name: 'Stale exercise' });
  await tick();
  assert.equal(window.document.querySelector('dialog'), null);
  assert.doesNotMatch(window.document.body.textContent, /Stale exercise/);
});

async function openEditor(t, pageResponse) {
  const { window, client, state } = setup(t);
  const doc = window.document;
  doc.body.innerHTML = readFileSync('portal/index.html', 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');
  const catalog = Array.from({ length: 1000 }, (_, i) => ({ ...published, id: 'id-' + i, name: 'Exercise ' + i }));
  const draft = { ...published, id: 'late', name: 'Wall raise', status: 'draft' };
  catalog.push(draft);
  state.tables.exercise_catalog = catalog;
  const from = client.from;
  const pages = [];
  client.from = table => {
    const q = from(table);
    if (table === 'exercise_catalog') {
      const read = q.then;
      q.then = (ok, fail) => read(result => ok(Array.isArray(result.data)
        ? { data: result.data.slice(0, 1000) } : result), fail);
      q.range = async (start, end) => {
        pages.push(start);
        return pageResponse?.(start) ?? { data: catalog.slice(start, end + 1) };
      };
    }
    return q;
  };
  window.eval(readFileSync('portal/portal-exercise-library.js', 'utf8'));
  window.eval(readFileSync('portal/portal-programs.js', 'utf8'));
  await tick();
  assert.equal(pages.length, 0);
  doc.querySelector('[data-program-content="exercises"]').click();
  await tick();
  return { window, doc, pages, draft };
}

test('Content Library keeps custom drafts past the first thousand accessible for editing and publication', async t => {
  const { window, doc, pages, draft } = await openEditor(t);
  assert.deepEqual(pages, [0, 500, 1000]);
  assert.match(doc.getElementById('program-content-summary').textContent, /Exercises1001/);
  const list = doc.getElementById('program-content-list');
  assert.equal(list.querySelectorAll('article').length, 50);
  const search = doc.querySelector('[aria-label="Find a catalog exercise"]');
  choose(window, search, 'Wall raise');
  assert.equal(list.querySelectorAll('article').length, 1);
  assert.match(list.textContent, /Wall raise/);
  assert.match(list.textContent, /Edit/);
  list.querySelector('.publish').click();
  await tick();
  assert.equal(draft.status, 'published');
  assert.equal(search.value, 'Wall raise');
  doc.querySelector('[data-program-content="workouts"]').click();
  assert.ok(!search.isConnected);
});

test('A failed authoring page can be retried and a late response cannot repopulate a closed staff session', async t => {
  let fail = true, release;
  const { window, doc } = await openEditor(t, start => {
    if (start !== 1000) return;
    if (fail) return { error: new Error('private error') };
    return new Promise(resolve => { release = resolve; });
  });
  const retry = Array.from(doc.querySelectorAll('.exercise-library-tools button')).find(node => node.textContent === 'Try again');
  assert.ok(retry);
  assert.doesNotMatch(doc.body.textContent, /private error/);
  fail = false;
  retry.click();
  await tick();
  doc.dispatchEvent(new window.Event('ra:staff-access-reset'));
  release({ data: [{ ...published, id: 'late', name: 'Stale movement' }] });
  await tick();
  assert.equal(doc.getElementById('program-content-list').childElementCount, 0);
  assert.equal(doc.querySelector('[aria-label="Find a catalog exercise"]'), null);
});
