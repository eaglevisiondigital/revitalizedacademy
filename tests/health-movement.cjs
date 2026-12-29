'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const script = fs.readFileSync(path.join(__dirname, '../member/health-score/movement.js'), 'utf8');

function fixture(t) {
  const {window} = new JSDOM('<section></section>', {runScripts:'outside-only'});
  t.after(() => window.close());
  window.eval(script);
  const root = window.document.querySelector('section');
  function render(input) { window.RVAHealthMovement.render(root, input); }
  const get = selector => root.querySelector(selector);
  return {root, render, get};
}

function ready() {
  return {
    status:'ready', placeholder:true, as_of:'2026-12-29', baseline_date:'2026-12-11', baseline_score:75,
    previous_score:75.2, score:75.3, moved:0.1, adjustment:0, configuration_changed:false, recalibrated:false,
    factors:[
      {key:'nutrition_logging', label:'Nutrition logging', unit:'%', status:'included', baseline:10, current:40, points:0.5, change_points:0.3},
      {key:'habit_completion', label:'Habit completion', unit:'%', status:'included', baseline:80, current:60, points:-0.2, change_points:-0.2},
      {key:'roadmap_steps', label:'Roadmap steps completed', unit:'steps', status:'included', baseline:0, current:0, points:0, change_points:0},
      {key:'classes_attended', label:'Group class attendance', status:'disabled', points:0, change_points:0},
      {key:'weight', label:'Weight', status:'missing', points:0, change_points:0}
    ]
  };
}

test('uses the signed contributions and changes from the estimate, excluding unscored and missing factors', t => {
  const {root, render, get} = fixture(t);
  render(ready());
  assert.equal(root.dataset.movement, 'ready');
  assert.match(root.textContent, /temporary weights.*recorded Health Score stays the same/);
  assert.match(get('[data-baseline]').textContent, /Vitality Roadmap75Starting score · Dec 11, 2026/);
  assert.equal(get('[data-estimate]').textContent, '75.3');
  assert.equal(get('[data-moved]').textContent, '+0.1 pts');
  assert.equal(root.querySelectorAll('[data-factor]').length, 3);
  assert.equal(get('[data-factor="nutrition_logging"] [data-points]').textContent, '+0.5 pts');
  assert.equal(get('[data-factor="nutrition_logging"] [data-change]').textContent, '+0.3 pts');
  assert.match(get('[data-factor="nutrition_logging"]').textContent, /10% at the start · 40% now/);
  assert.equal(get('[data-factor="habit_completion"] [data-points]').textContent, '-0.2 pts');
  assert.equal(get('[data-factor="habit_completion"] [data-change]').dataset.direction, 'down');
  assert.equal(get('[data-factor="roadmap_steps"] [data-points]').textContent, '0 pts');
  assert.doesNotMatch(root.textContent, /Group class attendance|Weight|Detox|\u2014|;/);
});

test('reports score limits and expired contributions separately without inventing new influences', t => {
  const {render, get} = fixture(t);
  const limited = ready();
  Object.assign(limited, {score:75.22, moved:0.02, adjustment:-0.08});
  render(limited);
  assert.equal(get('[data-moved]').textContent, '+0.02 pts');
  assert.equal(get('[data-adjustment]').textContent, '-0.08 pts');
  assert.equal(get('[data-factor="nutrition_logging"] [data-change]').textContent, '+0.3 pts');
  const expired = ready();
  expired.factors[4].change_points = -0.3;
  Object.assign(expired, {score:75, moved:-0.2});
  render(expired);
  assert.equal(get('[data-moved]').textContent, '-0.2 pts');
  assert.equal(get('[data-omitted]').textContent, '-0.3 pts');
  assert.equal(get('[data-factor="weight"]'), null);
  assert.equal(get('[data-adjustment]'), null);
});

test('a reassessment or changed scoring rules reset the comparison independently of each factor', t => {
  const {root, render, get} = fixture(t);
  for (const [flag, copy] of [['recalibrated', /new starting score/], ['configuration_changed', /scoring rules changed/]]) {
    const update = ready();
    Object.assign(update, {[flag]:true, placeholder:false, score:75, moved:-0.2, adjustment:-0.2});
    for (const row of update.factors) Object.assign(row, {change_points:0, points:0});
    render(update);
    assert.match(root.textContent, copy);
    assert.doesNotMatch(root.textContent, /temporary weights/);
    assert.equal(get('[data-adjustment]').textContent, '-0.2 pts');
    assert.equal(get('[data-change]'), null);
  }
});

test('awaiting, unavailable, invalid or unreconciled data clears prior scores', t => {
  const {root, render, get} = fixture(t);
  const valid = ready();
  for (const invalid of [null, {status:'unavailable'}, {...valid, score:null}, {...valid, moved:0.2},
    {...valid, baseline_date:'2026-02-31'}, {...valid, factors:[null]},
    {...valid, factors:[...valid.factors, valid.factors[2]]},
    {...valid, factors:[{...valid.factors[0], current:null}, ...valid.factors.slice(1)]}]) {
    render(valid);
    assert.ok(get('[data-factor]'));
    render(invalid);
    assert.equal(root.dataset.movement, 'unavailable');
    assert.equal(root.children.length, 1);
    assert.doesNotMatch(root.textContent, /75|Nutrition/);
  }
  render(valid);
  render({status:'awaiting_assessment', placeholder:true});
  assert.equal(root.dataset.movement, 'awaiting_assessment');
  assert.equal(get('[data-factor]'), null);
  assert.match(root.textContent, /shares your Vitality Roadmap/);
});

test('a new included factor can appear safely while a score of zero stays visible', t => {
  const {root, render, get} = fixture(t);
  const first = {...ready(), score:0, moved:0, baseline_score:0, previous_score:0, factors:[]};
  render(first);
  assert.equal(get('[data-estimate]').textContent, '0');
  assert.match(root.textContent, /enough comparable entries/);
  first.factors.push({key:'new_signal', label:'<img src=x>', status:'included', current:2, baseline:2, unit:'hours', points:0, change_points:0});
  render(first);
  assert.equal(get('[data-factor="new_signal"] h3').textContent, '<img src=x>');
  assert.equal(get('img'), null);
});
