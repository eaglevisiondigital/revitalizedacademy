'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { installBetaFixture } = require('./helpers/beta-core-fixture.cjs');

const read = file => readFileSync(path.join(__dirname, '..', file), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

test('Workout editor creates, reopens, displays and clears joints beside muscle groups', async t => {
  const { window } = new JSDOM(read('portal/index.html'), {
    runScripts: 'outside-only',
    url: 'https://portal.fixture.invalid/portal/'
  });
  t.after(() => window.close());
  const { state } = installBetaFixture(window);
  const { document } = window;
  window.RA_PORTAL.currentStaffRole = () => 'coach';
  window.eval(read('portal/portal-programs.js'));

  const field = id => document.getElementById('content-' + id);
  async function submit() {
    const form = document.getElementById('program-content-form');
    form.dispatchEvent(new window.Event('submit', { cancelable: true }));
    await tick();
    await tick();
  }

  await tick();
  document.querySelector('[data-program-content="workouts"]').click();
  document.getElementById('program-content-new').click();
  const joints = field('joints-used');
  assert.equal(joints.closest('label').textContent, 'Joints used / strengthened');
  assert.equal(joints.closest('label').previousElementSibling.textContent, 'Muscle groups');
  assert.equal(joints.value, '');

  const title = 'Workout metadata fixture';
  document.getElementById('program-content-title-input').value = title;
  field('muscle-groups').value = 'Glutes, Quadriceps';
  joints.value = 'Knees, , Ankles';
  await submit();
  const saved = state.tables.workout_templates.find(row => row.title === title);
  assert.deepEqual(saved.muscle_groups, ['glutes', 'quadriceps']);
  assert.deepEqual(saved.joints_used, ['knees', 'ankles']);

  const list = document.getElementById('program-content-list');
  const card = [...list.querySelectorAll('article')].find(row => row.textContent.includes(title));
  assert.match(card.textContent, /glutes, quadriceps.*Joints used \/ strengthened · knees, ankles/);
  card.querySelector('.program-content-row-actions button').click();
  await tick();
  assert.equal(field('muscle-groups').value, 'glutes, quadriceps');
  assert.equal(field('joints-used').value, 'knees, ankles');

  field('joints-used').value = '';
  await submit();
  const update = state.calls.find(call => call.table === 'workout_templates' && call.op === 'update');
  assert.deepEqual(update.payload.joints_used, []);
  assert.deepEqual(saved.joints_used, []);
  assert.deepEqual(saved.muscle_groups, ['glutes', 'quadriceps']);
  assert.doesNotMatch(list.textContent, /Joints used \/ strengthened/);
});
