'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const zones = readFileSync('member/workout-zones.js', 'utf8');
const progress = readFileSync('member/client-progress.js', 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

test('Progress Metrics captures a timed entered reading before any cutoff and reports both sources', async t => {
  const { window } = new JSDOM('<main></main>', { runScripts: 'outside-only' });
  t.after(() => window.close());
  window.eval(zones);
  window.eval(progress);
  const root = window.document.querySelector('main');
  const requestLog = [];
  let cutoffs = null;
  const readings = [{ bpm: 120, recorded_at: new Date().toISOString(), source: 'device' }];
  const client = { async rpc(name, args) {
    requestLog.push([name, args]);
    if (name === 'set_my_wave2_workout_zones') cutoffs = args.p_cutoffs;
    if (name === 'save_my_wave2_workout_pulse') readings.push({ bpm: args.p_bpm, recorded_at: args.p_recorded_at, source: 'entered' });
    return { data: { cutoffs, counts: cutoffs ? [{ zone: 3, entered: 1, device: 1 }] : [],
      readings: readings.map(row => ({ ...row, zone: cutoffs ? 3 : null })) } };
  } };

  window.RVAClientProgress.render(root, {}, {
    loadWorkoutZones: (card, headingTag) => window.RVAWorkoutZones.mount(card, { client, headingTag, isCurrent: () => true }),
  });
  root.querySelectorAll('[role="tab"]')[1].click();
  await settle();
  assert.match(root.textContent, /Set your personal cutoffs to see zones/);
  assert.match(root.textContent, /Recorded workout readings from the past 30 days/);
  assert.match(root.textContent, /Device/);
  assert.doesNotMatch(root.textContent, /Zone totals/);

  const [pulseForm, cutoffForm] = root.querySelectorAll('.rva-progress-workout-zones form');
  pulseForm.querySelector('input[type="number"]').value = '120';
  pulseForm.requestSubmit();
  await settle();
  assert.equal(requestLog[1][1].p_bpm, 120);
  assert.match(requestLog[1][1].p_recorded_at, /T.*Z$/);
  assert.match(root.textContent, /Workout pulse saved/);
  assert.match(root.textContent, /Entered/);

  [...cutoffForm.querySelectorAll('input')].forEach((input, index) => { input.value = [100, 120, 140, 160][index]; });
  cutoffForm.requestSubmit();
  await settle();
  const row = [...root.querySelectorAll('.rva-progress-workout-zones tr')].find(tr => tr.cells[0].textContent === 'Zone 3');
  assert.deepEqual([...row.cells].map(cell => cell.textContent), ['Zone 3', '120 to <140', '1', '1']);
  assert.match(root.textContent, /Personal cutoffs saved/);

  cutoffForm.querySelector('button[type="button"]').click();
  await settle();
  assert.match(root.textContent, /Personal cutoffs cleared/);
  assert.doesNotMatch(root.textContent, /Zone totals/);
  assert.equal(root.querySelectorAll('.rva-progress-workout-zones tbody tr').length, 2);
});

test('a read in flight cannot repaint an inactive Progress session', async t => {
  const { window } = new JSDOM('<section></section>', { runScripts: 'outside-only' });
  t.after(() => window.close());
  window.eval(zones);
  let resolve;
  let active = true;
  const root = window.document.querySelector('section');
  window.RVAWorkoutZones.mount(root, { isCurrent: () => active,
    client: { rpc: () => new Promise(settlement => { resolve = settlement; }) } });
  active = false;
  root.replaceChildren();
  resolve({ data: { cutoffs: null, counts: [], readings: [{ bpm: 120, source: 'device', recorded_at: new Date().toISOString() }] } });
  await settle();
  assert.equal(root.textContent, '');
});
