'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');
const { installBetaFixture } = require('./helpers/beta-core-fixture.cjs');
const tick = () => new Promise(done => setImmediate(done));
// Fictional product labels keep this test independent of the current seed list.
const powder = {
  id: 'fixture-powder', name: 'Whey, Rich Chocolate', brand: 'Test Nutrition',
  category: 'Protein powder', aliases: ['protein powder'],
  serving_size: 2, serving_unit: 'scoops', grams_per_serving: 31,
  nutrition: { energy_kcal: 120, protein_g: 24, carbohydrate_g: 4, fat_g: 1 },
  source: 'https://example.invalid/powder',
};
const greens = {
  id: 'fixture-greens', name: 'Garden Greens', brand: 'Test Garden',
  category: 'Greens drink', aliases: ['greens powder'],
  serving_size: 1, serving_unit: 'scoop', grams_per_serving: 10,
  nutrition: { energy_kcal: 25, protein_g: 1, fat_g: 0 },
  source: 'https://example.invalid/greens',
};

function setup(t, labels = [powder,greens]) {
  const { window } = new JSDOM('', { url: 'https://test.invalid/portal/', runScripts: 'outside-only' });
  t.after(() => window.close());
  const { state, client } = installBetaFixture(window);
  const recipe = state.tables.recipes[0];
  Object.assign(recipe, { title: 'Protein smoothie', servings: 1, status: 'draft' });
  window.RA_PORTAL.currentStaffRole = () => 'coach';
  client.auth.getSession = async () => ({ data: { session: { access_token: 'fixture' } } });
  window.eval(readFileSync('js/supplements.js', 'utf8'));
  const usda = [];
  window.fetch = async (url, options) => {
    if (url === '/data/supplements.json') return Response.json(labels);
    assert.equal(url, '/.netlify/functions/food-database');
    const query = JSON.parse(options.body);
    usda.push(query);
    if (query.mode === 'branded') {
      return Response.json({ foods: [{ fdcId: 1200, name: 'Chocolate protein bar', type: 'Branded' }] });
    }
    return new Response('', { status: 503 });
  };
  for (const path of ['portal/portal-food-database.js', 'portal/portal-recipe-builder.js']) {
    window.eval(readFileSync(path, 'utf8'));
  }
  const get = selector => window.document.querySelector(selector);
  async function search(term, mode = 'generic') {
    const select = get('.food-database-search select');
    select.value = mode;
    select.dispatchEvent(new window.Event('change'));
    get('.food-database-search input').value = term;
    get('.food-database-search button').click();
    await tick();
  }
  return { window, state, get, recipe, search, usda };
}

test('Coach can select a powder even when USDA is down and add one label serving to a smoothie', async t => {
  const { window, state, get, recipe, search } = setup(t);
  await window.RA_RECIPE_BUILDER.open(recipe);
  get('#recipe-builder-weight').value = '101';
  get('#recipe-builder-search').click();
  await search('Test Nutrition rich');
  const result = get('.food-database-result');
  assert.match(result.textContent, /Test Nutrition.*Whey.*Rich/);
  assert.match(result.textContent, /120 kcal/);
  assert.match(result.textContent, /24 g/);
  assert.match(get('[data-food-status]').textContent, /USDA search is unavailable/);
  assert.ok(state.calls.every(c => c.op === 'select'));
  result.querySelector('button').click();
  await tick();
  const food = state.tables.food_catalog.at(-1);
  assert.equal(food.methodology_id, recipe.methodology_id);
  assert.equal(food.source_record_id, powder.id);
  assert.equal(food.notes, powder.source);
  assert.equal(food.brand, powder.brand);
  assert.equal(food.serving_size, 2);
  assert.deepEqual(food.nutrition, powder.nutrition);
  assert.equal(food.active, false);
  assert.equal(food.source_verified, false);
  for (const key of ['fdc_id', 'provider', 'revitalized_approved']) assert.ok(!(key in food));
  assert.equal(get('#recipe-builder-food').value, food.id);
  assert.match(get('#recipe-builder-food-hint').textContent, /120 kcal/);
  assert.equal(get('#recipe-builder-quantity').value, '1');
  assert.equal(get('#recipe-builder-unit').value, 'servings');
  assert.equal(get('#recipe-builder-weight').value, '');
  get('#recipe-builder-add').click();
  await tick();
  const ingredient = state.tables.recipe_ingredients.at(-1);
  assert.equal(ingredient.recipe_id, recipe.id);
  assert.equal(ingredient.food_id, food.id);
  assert.equal(ingredient.quantity, 1);
  assert.equal(ingredient.unit, 'servings');
  assert.equal(ingredient.weight_grams, null);
  assert.match(ingredient.ingredient, /Test Nutrition.*Whey/);
  assert.ok(state.calls.some(c => c.name === 'recalculate_recipe_nutrition' && c.args.p_recipe_id === recipe.id));
});

test('Branded products include a powder and a USDA bar, and browsing supplements alone skips USDA', async t => {
  const { window, state, get, search, usda } = setup(t);
  await window.RA_FOOD_DATABASE.open();
  await search('Test Nutrition', 'branded');
  assert.match(get('.food-database-results').textContent, /Test Nutrition.*Whey.*Chocolate protein bar/);
  assert.equal(usda[0].mode, 'branded');
  await search('', 'supplements');
  assert.match(get('.food-database-results').textContent, /Greens/);
  assert.equal(usda.length, 1);
  get('.food-database-result button').click();
  await tick();
  assert.match(get('[data-food-status]').textContent, /Choose a nutrition methodology/);
  assert.ok(state.calls.every(c => c.op === 'select'));
});

test('Selecting the same greens twice reuses the draft and never overwrites a staff edit', async t => {
  const { window, state, get, search, recipe } = setup(t);
  const select = async () => {
    await window.RA_FOOD_DATABASE.open({ methodologyId: recipe.methodology_id });
    await search('Test Garden', 'supplements');
    get('.food-database-result button').click();
    await tick();
  };
  await select();
  await select();
  const draft = state.tables.food_catalog.at(-1);
  assert.match(draft.name, /Test Garden.*Greens/);
  draft.nutrition.protein_g = 12;
  await select();
  assert.match(get('[data-food-status]').textContent, /differs from this label/);
  assert.equal(draft.nutrition.protein_g, 12);
  assert.equal(state.calls.filter(c => c.op === 'insert').length, 1);
  assert.ok(!state.calls.some(c => c.op === 'update'));
});

test('Denied staff and stale label requests cannot import a food', async t => {
  const { window, state, get, search, recipe } = setup(t);
  state.rights.clear();
  await window.RA_FOOD_DATABASE.open();
  assert.equal(get('.food-database-modal'), null);
  state.rights.add('learning.manage');
  await window.RA_FOOD_DATABASE.open({ methodologyId: recipe.methodology_id });
  await search('Test Nutrition', 'supplements');
  let resolve;
  state.overrides.food_catalog = () => new Promise(done => { resolve = done; });
  get('.food-database-result button').click();
  await tick();
  window.document.dispatchEvent(new window.Event('ra:staff-access-reset'));
  resolve({ data: null, error: null });
  await tick();
  assert.equal(get('.food-database-modal'), null);
  assert.ok(state.calls.every(c => c.op === 'select'));
});

test('A denied Food Library read never falls back to creating a draft', async t => {
  const { window, state, get, search, recipe } = setup(t);
  await window.RA_FOOD_DATABASE.open({ methodologyId: recipe.methodology_id });
  await search('Test Garden', 'supplements');
  state.overrides.food_catalog = { data: null, error: { code: '42501', message: 'Permission denied' } };
  get('.food-database-result button').click();
  await tick();
  assert.match(get('[data-food-status]').textContent, /Permission denied/);
  assert.ok(state.calls.every(c => c.op === 'select'));
});

test('The coach recipe search lists every catalog label and filters by brand without adding foods',async t=>{
  const labels=require('../data/supplements.json');
  const {window,get,recipe,search,state,usda}=setup(t,labels);
  await window.RA_RECIPE_BUILDER.open(recipe);
  get('#recipe-builder-search').click();
  const titles=()=>[...window.document.querySelectorAll('.food-database-result strong')].map(e=>e.textContent);
  const title=row=>row.brand+' · '+row.name;
  await search('','supplements');
  assert.deepEqual(titles(),labels.map(title));
  for(const brand of new Set(labels.map(row=>row.brand))) {
    await search(brand,'supplements');
    for(const row of labels.filter(row=>row.brand===brand)) assert(titles().includes(title(row)));
  }
  assert.equal(usda.length,0);
  assert.ok(state.calls.every(c=>c.op==='select'));
});
