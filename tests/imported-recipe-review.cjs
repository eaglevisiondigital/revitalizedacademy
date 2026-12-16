const { test } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const fs = require('node:fs');
const path = require('node:path');
const { installBetaFixture } = require('./helpers/beta-core-fixture.cjs');
const read = file => fs.readFileSync(path.resolve(__dirname, '../portal', file), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function fixture(t) {
  const dom = new JSDOM(read('index.html'), {runScripts:'outside-only', url:'https://example.invalid/portal/'});
  const win = dom.window;
  t.after(() => win.close());
  const {state} = installBetaFixture(win);
  const recipe = state.tables.recipes[0];
  recipe.nutrition_calculation_meta = {cronometer_import:{previous_record:{ingredients:[]}}};
  recipe.instructions = '';
  win.eval(read('portal-programs.js'));
  win.eval(read('portal-recipe-builder.js'));
  const doc = win.document;
  const el = id => doc.getElementById(id);
  const calculations = () => state.calls.filter(call => call.name === 'recalculate_recipe_nutrition');
  return { win, doc, el, recipe, calculations, state };
}

test('an imported recipe has no manual or automatic calculation while editing ingredients and servings', async t => {
  const {win, doc, el, recipe, calculations, state} = fixture(t);
  await win.RA_RECIPE_BUILDER.open(recipe);
  const review = el('recipe-builder-calculation-state');
  assert.match(review.textContent, /Method missing/);
  assert.match(review.textContent, /Count changed from 0 to 1/);
  assert.match(el('recipe-builder-subtitle').textContent, /paused/);
  assert.equal(el('recipe-builder-recalculate').disabled, true);
  el('recipe-builder-recalculate').dispatchEvent(new win.Event('click'));
  el('recipe-builder-servings').value='4';
  el('recipe-builder-save-servings').click();
  await tick();
  assert.equal(recipe.servings,4);
  doc.querySelector('.recipe-builder-ingredient-actions input').value = '75';
  doc.querySelector('.recipe-builder-ingredient-actions button').click();
  await tick();
  assert.equal(state.tables.recipe_ingredients[0].weight_grams,75);
  assert.equal(calculations().length,0);
  assert.equal(recipe.instructions,'');
  assert.deepEqual(recipe.nutrition,{energy_kcal:0,protein_g:12});
});

test('review distinguishes absent, amount-only and saved methods without exposing old snapshot details', async t => {
  const {win, el, recipe} = fixture(t);
  const previous = recipe.nutrition_calculation_meta.cronometer_import.previous_record;
  previous.ingredients = [{recipe_id:recipe.id, ingredient:'DO_NOT_SHOW'}];
  recipe.instructions = 'Amount: 1 cup';
  await win.RA_RECIPE_BUILDER.open(recipe);
  const review = el('recipe-builder-calculation-state');
  assert.match(review.textContent, /Method missing/);
  assert.match(review.textContent, /Count unchanged/);
  assert.doesNotMatch(review.textContent, /DO_NOT_SHOW/);
  recipe.instructions = 'Fixture method';
  previous.ingredients = [{recipe_id:'another-recipe'}];
  await win.RA_RECIPE_BUILDER.refresh();
  assert.match(review.textContent, /Method present/);
  assert.equal(el('recipe-builder-instructions').textContent, 'Fixture method');
  assert.match(review.textContent, /No comparable earlier count/);
  delete previous.ingredients;
  await win.RA_RECIPE_BUILDER.refresh();
  assert.match(review.textContent, /No comparable earlier count/);
});

test('the program editor preserves the imported nutrition payload and skips recalc on changed yield', async t => {
  const {win, doc, el, recipe, calculations, state} = fixture(t);
  recipe.nutrition_calculated_at = '2026-10-15';
  await tick();
  doc.querySelector('[data-program-content="recipes"]').click();
  assert.match(el('program-content-list').textContent,/file import is unavailable/);
  assert.match(el('program-content-list').textContent,/paused for review/);
  doc.querySelector('.program-content-row-actions button').click();
  await tick();
  assert.equal(doc.querySelector('[data-nutrient-key="energy_kcal"]').disabled,true);
  el('content-servings').value='5';
  el('program-content-form').dispatchEvent(new win.Event('submit',{cancelable:true}));
  await tick();
  const update = state.calls.find(c => c.table==='recipes' && c.op==='update');
  assert.equal(update.payload.servings,5);
  assert.equal(Object.hasOwn(update.payload,'nutrition'),false);
  assert.equal(calculations().length,0);
});

test('recipes outside the import retain the existing calculator', async t => {
  const {win, el, recipe, calculations} = fixture(t);
  delete recipe.nutrition_calculation_meta;
  await win.RA_RECIPE_BUILDER.open(recipe);
  assert.equal(el('recipe-builder-recalculate').disabled,false);
  el('recipe-builder-recalculate').click();
  await tick();
  assert.equal(calculations().length,1);
});
