'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const script = fs.readFileSync(path.join(__dirname, '../member/client-progress.js'), 'utf8');
const date = (day) => `2026-11-${String(day).padStart(2, '0')}`;
const weight = (day, value, unit = 'lb') => ({ date: date(day), value, unit });
const habit = (day, completed, total) => ({ date: date(day), completed, total });
const meals = (planned, completed, daysWithPlan, daysWithCompletion) => ({
  planned, completed, days_with_plan: daysWithPlan, days_with_completion: daysWithCompletion
});

function fixture(t, data, options) {
  const { window } = new JSDOM('<main></main>', { runScripts: 'outside-only' });
  t.after(() => window.close());
  window.eval(script);
  const document = window.document;
  const target = document.querySelector('main');
  const render = window.RVAClientProgress.render;
  render(target, data, options);
  return { window, document, target, render, tabs: [...target.querySelectorAll('[role="tab"]')] };
}

test('Progress overview and Metrics present recorded values', (t) => {
  const { target, tabs } = fixture(t, {
    start_date: date(1), end_date: date(30),
    weight: [weight(1, 184.4), weight(30, 181.2)],
    habits: [habit(1, 1, 3), habit(7, 3, 3)],
    nutrition: meals(12, 9, 4, 3),
    metrics: [
      { metric_key: 'energy', value_numeric: 8, unit: '1-10', timestamp: Date.parse(date(30)) },
      { metric_key: 'sleep_hours', value_numeric: 7.25, unit: 'hours', timestamp: Date.parse(date(30)) },
      { metric_key: 'mood', value_numeric: 6, unit: '1-10', timestamp: Date.parse(date(29)) },
      { metric_key: 'body_fat', value_numeric: 24.5, unit: '%', timestamp: Date.parse(date(28)) }
    ]
  });

  assert.deepEqual(tabs.map(tab => tab.textContent), ['Overview', 'Metrics', 'Photos']);
  assert.equal(target.querySelector('h2').textContent, 'Progress');
  assert.match(target.querySelector('header').textContent, /Nov 1.*Nov 30, 2026/);
  assert.match(target.querySelector('.rva-progress-weight').textContent, /Down 3\.2 lb.*181\.2 lb/);
  assert.deepEqual([...target.querySelectorAll('.rva-progress-metric-value')].map(value => value.textContent), ['8/10', '7.25 hours', '6/10', '24.5%']);
  tabs[1].click();
  assert.match(target.querySelector('.rva-progress-habits').textContent, /67%.*4 of 6/);
  assert.match(target.querySelector('.rva-progress-nutrition').textContent, /75%.*9 of 12/);
  tabs[2].click();
  assert.match(target.querySelector('[role="tabpanel"]').textContent, /Your progress photos will appear here/);
});

test('Weight line sorts and spaces actual records proportionally by date', (t) => {
  const { target } = fixture(t, { weight: [weight(21, 180), weight(1, 185), weight(3, 184)] });
  const plot = target.querySelector('.rva-progress-weight .rva-progress-plot');
  assert.deepEqual([...plot.querySelectorAll('.rva-progress-point')].map((point) => point.style.left), ['0%', '10%', '100%']);
  assert.equal(plot.querySelector('polyline').getAttribute('points').split(' ').length, 3);
  assert.equal(plot.closest('.rva-progress-chart').getAttribute('aria-hidden'), 'true');
  assert.match(target.querySelector('details summary').textContent, /Recorded weights/);
  assert.deepEqual([...target.querySelectorAll('tbody tr')].map((row) => row.lastChild.textContent), ['180 lb', '184 lb', '185 lb']);
});

test('skin temperature and temperature change use separate daily series with negative changes visible', (t) => {
  const reading = (metric_key, value, day, hour = '12', source = 'sync') => ({
    metric_key, label: metric_key, value, unit: '°C', recorded_at: `${date(day)}T${hour}:00:00Z`, source
  });
  const { target, tabs } = fixture(t, { showHealthReadings: true, healthReadings: [
    reading('skin_temperature_c', 34.2, 10), reading('skin_temperature_c', 33.3, 9),
    reading('skin_temperature_delta_c', -0.3, 10), reading('skin_temperature_delta_c', -0.7, 9, '20', 'manual'),
    reading('skin_temperature_delta_c', -0.9, 9, '08')
  ] });
  tabs[1].click();
  const absolute = [...target.querySelectorAll('details')].find(card => card.textContent.startsWith('Skin temperature trend readings'));
  const delta = [...target.querySelectorAll('details')].find(card => card.textContent.startsWith('Skin temperature change trend readings'));
  assert.deepEqual([...absolute.querySelectorAll('tbody td:last-child')].map(cell => cell.textContent), ['34.2 °C', '33.3 °C']);
  assert.deepEqual([...delta.querySelectorAll('tbody td:last-child')].map(cell => cell.textContent), ['-0.3 °C', '-0.7 °C']);
  assert.equal(delta.parentElement.querySelectorAll('.rva-progress-point').length, 2);
});

test('One recorded weight stays visible with a sparse-data explanation', (t) => {
  const { target } = fixture(t, { weight: [weight(1, 80, 'kg')] });
  assert.match(target.textContent, /80 kg.*after two readings/);
  assert.equal(target.querySelector('.rva-progress-weight svg'), null);
  assert.equal(target.querySelector('.rva-progress-weight .rva-progress-badge'), null);
});

test('Weights recorded in different units are never connected or subtracted', (t) => {
  const { target } = fixture(t, { weight: [weight(1, 183), weight(7, 82, 'kg'), weight(19, 181)] });
  assert.equal(target.querySelectorAll('.rva-progress-point').length, 2);
  assert.match(target.textContent, /Down 2 lb/);
  assert.match(target.textContent, /All recorded units are listed below/);
  assert.deepEqual([...target.querySelectorAll('tbody tr')].map((row) => row.lastChild.textContent), ['181 lb', '82 kg', '183 lb']);
});

test('Weight zero is preserved and invalid data produce no points', (t) => {
  const { target } = fixture(t, { weight: [weight(1, 0), weight(2, null), weight(3, true), weight(4, '190'), { date: '2026-02-30', value: 200, unit: 'lb' }, weight(5, NaN)] });
  assert.equal(target.querySelector('.rva-progress-current strong').textContent, '0 lb');
  assert.equal(target.querySelectorAll('.rva-progress-point').length, 0);
  assert.equal(target.querySelectorAll('tbody tr').length, 1);
});

test('Weight units are rendered as text', (t) => {
  const { target } = fixture(t, { weight: [weight(1, 180, '<img src=x>')] });
  assert.match(target.textContent, /180 <img src=x>/);
  assert.equal(target.querySelector('img'), null);
});

test('Empty results do not display a fabricated score, chart or percentage', (t) => {
  const { target, tabs } = fixture(t, { weight: [], habits: [], nutrition: meals(0, 0, 0, 0), metrics: [] });
  tabs[1].click();
  assert.match(target.textContent, /Recorded weights will appear here/);
  assert.match(target.textContent, /Habit history will appear when habits are scheduled/);
  assert.match(target.textContent, /when a meal plan is assigned/);
  assert.doesNotMatch(target.textContent, /0%|NaN|Infinity|Health Score/);
  assert.equal(target.querySelector('.rva-progress-chart'), null);
});

test('Unavailable sections degrade independently', (t) => {
  const { target, tabs } = fixture(t, { weight: null, habits: [habit(1, 0, 2)], nutrition: null });
  tabs[1].click();
  assert.match(target.textContent, /Weight history is unavailable/);
  assert.match(target.textContent, /0%.*0 of 2/);
  assert.match(target.textContent, /Nutrition adherence is unavailable/);
});

test('Habit trend uses only scheduled days and preserves actual zero completion', (t) => {
  const { target, tabs } = fixture(t, {
    habits: [habit(7, 4, 4), habit(1, 0, 2), habit(3, 0, 0), habit(4, 5, 1), habit(5, null, 3)]
  });
  tabs[1].click();
  assert.match(target.textContent, /67%.*4 of 6 scheduled habit check-ins/);
  assert.equal(target.querySelectorAll('.rva-progress-plot rect').length, 2);
  assert.deepEqual([...target.querySelectorAll('.rva-progress-habits tbody tr')].map((row) => [...row.cells].slice(1).map((cell) => cell.textContent)), [['4', '4'], ['0', '2']]);
});

test('Nutrition detail reports plan and completion days separately', (t) => {
  const { target, tabs } = fixture(t, { nutrition: meals(8, 5, 4, 3) });
  tabs[1].click();
  assert.match(target.textContent, /63%.*5 of 8 scheduled meals complete/);
  const meter = target.querySelector('meter');
  assert.equal(meter.value, 5);
  assert.equal(meter.max, 8);
  assert.match(target.textContent, /Days with planned meals4/);
  assert.match(target.textContent, /Days with a completed meal3/);
});

test('Zero completed meals is a measured result when meals were planned', (t) => {
  const { target, tabs } = fixture(t, { nutrition: meals(3, 0, 1, 0) });
  tabs[1].click();
  assert.match(target.querySelector('.rva-progress-nutrition').textContent, /0%.*0 of 3/);
  assert.equal(target.querySelector('meter').value, 0);
});

test('Nutrition separates self-reported adherence from scheduled meal completion', (t) => {
  const { target, tabs } = fixture(t, { nutrition: { ...meals(8, 5, 4, 3), logged_entries: 6, average_logged_adherence: 72.5 } });
  tabs[1].click();
  assert.match(target.textContent, /63%.*5 of 8 scheduled meals complete/);
  assert.match(target.textContent, /Nutrition log entries6/);
  assert.match(target.textContent, /Average self-reported adherence72\.5%/);
});

test('Recorded adherence can be zero when there is no assigned meal plan', (t) => {
  const { target, tabs } = fixture(t, { nutrition: { ...meals(0, 0, 0, 0), logged_entries: 2, average_logged_adherence: 0 } });
  tabs[1].click();
  assert.match(target.textContent, /when a meal plan is assigned.*Average self-reported adherence0%/);
  assert.equal(target.querySelector('meter'), null);
});

test('Tabs support selection and arrow, Home and End keyboard navigation', (t) => {
  const { window, document, target, tabs } = fixture(t, { weight: [] });
  const panel = target.querySelector('[role="tabpanel"]');
  const key = (button, value) => button.dispatchEvent(new window.KeyboardEvent('keydown', { key: value }));
  assert.equal(tabs[0].getAttribute('aria-selected'), 'true');
  assert.equal(tabs[2].tabIndex, -1);
  key(tabs[0], 'ArrowLeft');
  assert.equal(document.activeElement, tabs[2]);
  assert.equal(panel.getAttribute('aria-labelledby'), tabs[2].id);
  key(tabs[2], 'Home');
  assert.equal(document.activeElement, tabs[0]);
  key(tabs[0], 'End');
  assert.equal(document.activeElement, tabs[2]);
  key(tabs[2], 'ArrowRight');
  assert.equal(document.activeElement, tabs[0]);
  assert.equal(tabs[0].getAttribute('aria-controls'), panel.id);
});

test('A second render replaces the prior private view and supports embedded headings', (t) => {
  const { target, render, document } = fixture(t, { weight: [weight(1, 190)] });
  const previous = target.querySelector('[role="tabpanel"]');
  const drawer = document.createElement('div');
  document.body.append(drawer);
  render(drawer, {}, { headingLevel: 3 });
  render(target, { weight: [weight(2, 160)] });
  assert.equal(previous.isConnected, false);
  assert.doesNotMatch(target.textContent, /190 lb/);
  assert.match(target.textContent, /160 lb/);
  assert.equal(drawer.querySelector('h3').textContent, 'Progress');
  assert.equal(drawer.querySelector('h4').textContent, 'Weight trend');
  assert.notEqual(drawer.querySelector('[role="tabpanel"]').id, target.querySelector('[role="tabpanel"]').id);
});
