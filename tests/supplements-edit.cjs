'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const labels = require('../data/supplements.json');
const read = file => fs.readFileSync(file, 'utf8');
const targets = [
  ['energy_kcal', 'Calories', 'kcal'], ['protein_g', 'Protein', 'g'],
  ['carbohydrate_g', 'Carbohydrates', 'g'], ['fat_g', 'Fat', 'g'], ['fiber_g', 'Fiber', 'g'],
  ['sodium_mg', 'Sodium', 'mg'], ['potassium_mg', 'Potassium', 'mg'], ['iron_mg', 'Iron', 'mg'],
].map(([nutrient_key, name, unit]) => ({ nutrient_key, name, unit }));

async function fixture(t) {
  const { window: w } = new JSDOM('<main></main>', { runScripts: 'outside-only' });
  t.after(() => w.close());
  const root = w.document.querySelector('main');
  const field = key => root.querySelector('[data-personal="' + key + '"]');
  const click = (host, text) => [...host.querySelectorAll('button')].find(btn => btn.textContent === text).click();
  const edit = (input, value) => {
    input.value = value;
    input.dispatchEvent(new w.Event('input', { bubbles: true }));
  };
  const foods = [], writes = [];
  let error, searches = 0;
  w.fetch = async () => Response.json(labels);
  w.eval(read('js/supplements.js'));
  w.eval(read('member/nutrition/personal-foods.js'));
  const ui = w.RVAPersonalFoods.mount({
    root, meals: [['breakfast', 'Breakfast']], targets: () => targets,
    available: () => true, search: query => { searches++; return w.RVASupplements.search(query); },
    rpc: async name => {
      assert.equal(name, 'get_my_nutrition_library');
      if (error) throw { code: error };
      return { foods, recent: [] };
    },
    mutate: (name, params) => writes.push({ name, params: structuredClone(params) }),
  });
  const add = async query => {
    const form = field('ingredient-search');
    edit(form.querySelector('input'), query);
    form.requestSubmit();
    await new Promise(resolve => setImmediate(resolve));
    field('matches').querySelector('button').click();
  };
  await ui.refresh();
  return { ui, root, field, click, edit, foods, writes, add, searchCount: () => searches,
    loadWith: code => { error = code; return ui.refresh(); } };
}

test('Editing a private recipe keeps the original label snapshots, checks for conflicting edits and changes the same recipe', async t => {
  const { ui, field, click, edit, writes, foods, add, searchCount, root } = await fixture(t);
  field('new-recipe').click();
  const title = 'Chocolate <smoothie>';
  edit(field('recipe-form').elements.namedItem('title'), title);
  await add('Pure Protein whey');
  await add('Vital Proteins Chocolate');
  assert.match(field('summary').textContent, /250 kcal.*43 g.*13 g.*3.5 g/);
  field('recipe-form').requestSubmit();
  const { p_food, p_request_id } = writes[0].params;
  assert.equal(writes[0].name, 'save_my_personal_food');
  const saved = { ...p_food, id: p_request_id, grams_per_serving: 68.2,
    nutrition: { energy_kcal: 250, protein_g: 43, carbohydrate_g: 13, fat_g: 3.5 } };
  foods.push(saved);
  ui.clear();
  await ui.refresh();
  assert.match(field('lists').textContent, /250 kcal.*43 g protein.*13 g carbs.*3.5 g fat/);
  click(field('lists'), 'Edit recipe');
  assert.equal(searchCount(), 2, 'reopening must not fetch current labels');
  assert.equal(root.querySelector('smoothie'), null);
  const form = field('recipe-form');
  assert.equal(form.elements.namedItem('title').value, title);
  assert.equal(form.elements.namedItem('yield').value, '1');
  const [whey, collagen] = field('ingredients').children;
  assert.equal(whey.querySelector('select').selectedOptions[0].textContent, '1 scoop');
  assert.equal(collagen.querySelector('select').selectedOptions[0].textContent, '4 tbsp');
  assert.match(whey.textContent, /NIH label #337368 · 41.2 g/);
  edit(whey.querySelector('input'), 0);
  assert.equal(form.querySelector('button[type=submit]').disabled, true);
  edit(whey.querySelector('input'), 0.5);
  assert.match(field('summary').textContent, /170 kcal.*30.5 g.*8.5 g.*2.25 g/);
  assert.match(field('panel').textContent, /FiberIncomplete \(1\/2\)/);
  form.requestSubmit();
  assert.equal(writes.length, 2);
  assert.equal(writes[1].name, 'update_my_personal_recipe');
  const expected = { name: title, ingredients: p_food.ingredients, yield: 1 };
  const changed = structuredClone(p_food);
  changed.ingredients[0].quantity = 0.5;
  assert.deepEqual(writes[1].params, { p_id: saved.id, p_expected: expected, p_food: changed });
  assert.equal(saved.ingredients[0].quantity, 1);
  assert.equal(searchCount(), 2);
});

test('Reopening preserves serving weights, zeros and source text. Cancel or sign-out discards edits.', async t => {
  const { ui, root, field, click, edit, writes, foods } = await fixture(t);
  const ingredient = { name: 'Original', quantity: 2, nutrition: { energy_kcal: 100, fat_g: 0 },
    grams_per_serving: 100, source: 'USDA FoodData Central #123 <img src=x>' };
  foods.push({ id: 'saved', name: 'Existing recipe', kind: 'recipe', ingredients: [ingredient], yield: 2,
    nutrition: ingredient.nutrition });
  await ui.refresh();
  click(field('lists'), 'Edit recipe');
  assert.equal(root.querySelector('img'), null);
  assert.equal(field('recipe-form').elements.namedItem('yield').value, '2');
  edit(field('ingredients').querySelector('input'), 3);
  click(field('editor'), 'Cancel');
  assert.equal(field('editor').hidden, true);
  click(field('lists'), 'Edit recipe');
  assert.equal(field('ingredients').querySelector('input').value, '2');
  edit(field('ingredients').querySelector('select'), '0.01');
  edit(field('ingredients').querySelector('input'), 50);
  edit(field('recipe-form').elements.namedItem('yield'), 1);
  assert.match(field('summary').textContent, /50 kcal.*Fat 0 g/);
  field('recipe-form').requestSubmit();
  assert.deepEqual(writes[0].params.p_food.ingredients[0], { ...ingredient, quantity: 0.5 });
  ui.clear();
  assert.equal(ui.loaded(), false);
  assert.equal(ui.missing(), false);
  assert.doesNotMatch(root.textContent, /Existing recipe|Original/);
  assert.equal(writes.length, 1);
});

test('Food search can distinguish a missing RPC from a denied library and recovers after refresh', async t => {
  const { ui, field, loadWith } = await fixture(t);
  assert(ui.loaded());
  await loadWith('PGRST202');
  assert(!ui.loaded() && ui.missing());
  assert(!field('actions').hidden && field('new-food').hidden);
  await loadWith('42501');
  assert(!ui.loaded() && !ui.missing() && field('actions').hidden);
  await loadWith();
  assert(ui.loaded() && !ui.missing() && !field('new-food').hidden);
});
