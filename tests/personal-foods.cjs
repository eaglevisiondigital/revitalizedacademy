'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const source = fs.readFileSync(path.join(__dirname, '../member/nutrition/personal-foods.js'), 'utf8');
const catalog = fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261006164158_production_durable_content.sql'), 'utf8');
const targets = [...catalog.matchAll(/\('([^']+)','([^']+)','([^']+)','([^']+)',(?:true|false),\d+\)/g)]
  .map(([, nutrient_key, name, category, unit]) => ({ nutrient_key, name, category, unit }));
// Follow the environment migration which extends the 101-key baseline.
targets.push({ nutrient_key: 'taurine_g', name: 'Taurine', category: 'amino_acids', unit: 'g' });
const food = { id: 'food1', kind: 'food', name: 'Label cereal', grams_per_serving: 40,
  barcode: '036000291452', nutrition: { energy_kcal: 120, protein_g: 4, zinc_mg: 0 } };
const tick = () => new Promise(resolve => setImmediate(resolve));

async function fixture(t, { foods = [], recent = [], search = async () => [], rpc } = {}) {
  const dom = new JSDOM('<section></section>', { runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const w = dom.window;
  w.eval(source);
  const root = w.document.querySelector('section');
  const el = name => root.querySelector(`[data-personal="${name}"]`);
  const calls = [], choices = [];
  const ui = w.RVAPersonalFoods.mount({
    root, meals: [['breakfast', 'Breakfast'], ['lunch', 'Lunch']], available: () => true,
    date: () => '2026-01-01', targets: () => targets, search, choose: row => choices.push(row),
    rpc: rpc || (async name => {
      assert.equal(name, 'get_my_nutrition_library');
      return { foods, recent };
    }),
    mutate: (name, params, message) => calls.push({ name, params: structuredClone(params), message }),
  });
  await ui.refresh();
  function change(control, value) {
    control.value = value;
    control.dispatchEvent(new w.Event('input', { bubbles: true }));
  }
  function click(parent, text) {
    [...parent.querySelectorAll('button')].find(button => button.textContent === text).click();
  }
  return { ui, root, el, change, click, calls, choices };
}

test('Label creation accepts all tracked nutrients, validates codes and distinguishes zero from missing', async t => {
  const { ui, el, calls, change } = await fixture(t);
  ui.unknownBarcode('036000291453');
  const form = el('label-form');
  const input = name => form.elements.namedItem(name);
  assert.equal(input('barcode').value, '036000291453');
  assert.equal(el('amounts').querySelectorAll('input').length, 102);
  input('label').value = 'Rice cereal';
  input('grams').value = 40;
  form.requestSubmit();
  assert.match(el('label-status').textContent, /UPC/);
  input('barcode').value = '036000291452';
  form.requestSubmit();
  assert.match(el('label-status').textContent, /at least one nutrient/);
  assert.equal(calls.length, 0);
  input('energy_kcal').value = '120';
  change(input('filter'), 'zinc');
  assert.equal(input('energy_kcal').parentElement.hidden, true);
  assert.equal(input('zinc_mg').parentElement.hidden, false);
  input('zinc_mg').value = '0';
  form.requestSubmit();
  assert.equal(calls[0].name, 'save_my_personal_food');
  assert.deepEqual(calls[0].params.p_food, { kind: 'food', name: 'Rice cereal', barcode: '036000291452',
    grams_per_serving: 40, nutrition: { energy_kcal: 120, zinc_mg: 0 }, note: 'Custom food · Label serving' });
});

test('Personal barcode lookup, selection, quick add and favorites use scoped serving snapshots', async t => {
  const recent = [{ id: 'recent1', name: '<img src=x>Lunch', nutrition: { energy_kcal: 50 }, note: 'Source text' }];
  const { ui, root, el, calls, choices, click } = await fixture(t, { foods: [food], recent });
  assert.equal(ui.byBarcode('00036000291452').id, 'personal:food1');
  assert.equal(ui.byBarcode('036000291453'), undefined);
  assert.equal(ui.find('CEREAL label').length, 1);
  assert.equal(root.querySelector('img'), null);
  const [label, latest] = el('lists').querySelectorAll('article');
  click(label, 'Adjust portion');
  assert.equal(choices[0].personal, true);
  assert.equal(choices[0].grams_per_serving, 40);
  el('slot').value = 'lunch';
  click(label, 'Quick add');
  assert.equal(calls[0].name, 'log_my_client_nutrition_snapshot');
  assert.equal(calls[0].params.p_meal_slot, 'lunch');
  assert.equal(calls[0].params.p_basis, 'serving');
  assert.equal(calls[0].params.p_quantity, 1);
  assert.deepEqual(calls[0].params.p_nutrients, food.nutrition);
  click(latest, 'Favorite');
  assert.equal(calls[1].params.p_food.kind, 'favorite');
  assert.equal(calls[1].params.p_food.note, 'Source text');
  assert.equal(calls[1].params.p_food.name, recent[0].name);
  click(label, 'Quick add');
  assert.equal(calls[2].params.p_request_id, calls[0].params.p_request_id);
  el('slot').value = 'breakfast';
  click(label, 'Quick add');
  assert.notEqual(calls[3].params.p_request_id, calls[0].params.p_request_id);
});

test('Recipe preview scales verified household weights, yields, and complete nutrients only', async t => {
  const banana = { name: 'Banana', fdc_id: 123, grams_per_serving: 100,
    nutrition: { energy_kcal: 80, protein_g: 2, sodium_mg: 4 },
    source_portions: [{ description: 'Cup', gram_weight: 300, amount: 2 }] };
  const { el, change, calls } = await fixture(t, { foods: [food], search: async q => q === 'Banana' ? [banana] : [] });
  el('new-recipe').click();
  const form = el('recipe-form');
  const ingredient = el('ingredient-search');
  async function add(name) {
    change(ingredient.elements.namedItem('query'), name);
    ingredient.requestSubmit();
    await tick();
    el('matches').querySelector('button').click();
  }
  await add('cereal');
  await add('Banana');
  change(form.elements.namedItem('title'), 'Breakfast bowl');
  change(form.elements.namedItem('yield'), '2');
  const [cerealRow, bananaRow] = el('ingredients').children;
  change(cerealRow.querySelector('input'), '2');
  change(bananaRow.querySelector('select'), '1.5');
  assert.match(el('summary').textContent, /Calories 180 kcal/);
  assert.match(el('summary').textContent, /Protein 5.5 g/);
  assert.match(el('panel').textContent, /ZincIncomplete \(1\/2\)/);
  assert.match(el('panel').textContent, /SodiumIncomplete \(1\/2\)/);
  assert.match(el('panel').textContent, /No data/);
  assert.equal(calls.length, 0);
  form.requestSubmit();
  const payload = calls[0].params.p_food;
  assert.equal(payload.kind, 'recipe');
  assert.equal(payload.yield, 2);
  assert.equal(payload.nutrition, undefined); // The server recomputes from the ingredient snapshots.
  assert.deepEqual(payload.ingredients.map(row => row.quantity), [2, 1.5]);
  assert.equal(payload.ingredients[1].source, 'USDA FoodData Central #123');
  assert.equal(payload.ingredients[0].nutrition.zinc_mg, 0);
});

test('Copy uses the selected day, previous local date, and an optional single meal', async t => {
  const { el, calls } = await fixture(t);
  el('copy').click();
  const form = el('copy-form');
  const from = form.elements.namedItem('from');
  assert.equal(from.value, '2025-12-31');
  form.requestSubmit();
  assert.equal(calls[0].name, 'copy_my_nutrition_day');
  assert.equal(calls[0].params.p_meal_slot, null);
  assert.equal(calls[0].params.p_to, '2026-01-01');
  assert.match(calls[0].message(0), /No matching/);
  form.elements.namedItem('slot').value = 'lunch';
  from.value = '2025-12-20';
  form.requestSubmit();
  assert.equal(calls[1].params.p_from, '2025-12-20');
  assert.equal(calls[1].params.p_meal_slot, 'lunch');
});

test('Date change or sign-out clears private data and ignores late library responses', async t => {
  let resolve;
  let count = 0;
  const { ui, root } = await fixture(t, {
    rpc: () => count++ ? new Promise(done => { resolve = done; }) : { foods: [food], recent: [] },
  });
  const pending = ui.refresh();
  ui.clear();
  resolve({ foods: [food], recent: [] });
  await pending;
  assert.doesNotMatch(root.textContent, /Label cereal/);
  assert.equal(ui.find('cereal').length, 0);
  assert.equal(ui.byBarcode(food.barcode), undefined);
});
