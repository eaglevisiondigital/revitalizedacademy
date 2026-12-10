const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const assets = path.join(__dirname, '../member/workouts');
const read = name => fs.readFileSync(path.join(assets, name), 'utf8');
const workoutTitle = '5x15 At Home Bodyweight Workout';
const exerciseNames = ['Bodyweight Squat', 'Pull-Up', 'Hollow Body Hold', 'Push-Up', 'Bodyweight Calf Raise'];

test('a paid member with no assignments can open a published workout and read its exercise structure', async () => {
  const dom = new JSDOM(read('index.html'), {
    runScripts: 'outside-only', url: 'https://revitalizedacademy.com/member/workouts/',
  });
  const { window } = dom;
  const calls = [];
  const flush = () => new Promise(resolve => setImmediate(resolve));
  window.RVA_ENV = {};
  window.supabase = { createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: 'member-fixture' } } }),
      onAuthStateChange() {},
    },
    async rpc(name, args) {
      calls.push([name, args]);
      const result = {
        member_paid_access_allowed: true,
        get_my_client_workouts: { available: false, workouts: [] },
        get_my_published_workout_library: args?.p_workout_id
          ? { equipment: ['pull-up_bar'], exercises: exerciseNames.map(name => ({ name, sets: 1, reps: 'RPE 6-7', rest_seconds: 0 })) }
          : [{ id: 'published-template', title: workoutTitle, duration_minutes: 15, category: 'bodyweight' }],
      };
      return { data: result[name] };
    },
  }) };
  window.eval(read('client-workouts.js'));
  window.eval(read('route.js'));
  await flush();
  const { document } = window;
  assert.equal(document.getElementById('client-section-workspace').hidden, false);
  assert.equal(document.querySelector('[aria-selected="true"]').textContent, 'Library');
  const workout = Array.from(document.querySelectorAll('button')).find(button => button.textContent.includes(workoutTitle));
  assert(workout);
  workout.click();
  await flush();
  assert.deepEqual(Array.from(document.querySelectorAll('.client-workouts-exercises h4'), el => el.textContent), exerciseNames);
  assert.match(document.querySelector('.client-workouts-exercises').textContent, /1 sets · RPE 6-7 · 0 sec rest/);
  assert.doesNotMatch(document.getElementById('client-section-content').textContent, /Mark complete/);
  assert.equal(calls.at(-1)[0], 'get_my_published_workout_library');
  assert.equal(calls.at(-1)[1].p_workout_id, 'published-template');
  dom.window.close();
});
