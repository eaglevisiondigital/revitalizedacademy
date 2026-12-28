'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { nutritionDb } = require('./fixtures/nutrition-db.cjs');
const { normalize } = require('../netlify/lib/fooddata.cjs');
const { foods } = require('./fixtures/usda-foods.json');

test('food categories apply before pagination and never match a brand alone', async t => {
  const db = await nutritionDb();
  t.after(() => db.close());
  for (const file of ['20261216001235_usda_reference_foods.sql','20261228004839_member_food_browse.sql',
    '20261228203403_usda_category_page_order.sql']) {
    await db.exec(readFileSync(join(__dirname, '../supabase/migrations', file), 'utf8'));
  }
  const branded = foods.find(item => item.dataType === 'Branded');
  const rows = Array.from({ length: 31 }, (_, i) => normalize({
    ...branded, fdcId: 50001 + i, brandName: 'Apple Farm',
    description: i === 30 ? 'Apple slices' : 'Salmon ' + i,
  }));
  await db.query('select public.import_usda_foods($1::jsonb)', [JSON.stringify(rows)]);
  const browse = async (query, terms = [], offset = 0) => (await db.query(
    'select public.browse_my_usda_foods($1,$2,$3) as foods', [query,terms,offset])).rows[0].foods;
  for (const role of ['anon','service_role']) {
    await db.exec('set role ' + role);
    await assert.rejects(browse('apple'), { code: '42501' });
    await db.exec('reset role');
  }
  await db.exec('set role authenticated');
  const first = await browse('Apple Farm');
  assert.equal(first.length, 25);
  assert.ok(first.every(row => row.brand === 'Apple Farm' && row.name.startsWith('Salmon ')));
  const second = await browse('Apple Farm', [], 24);
  assert.equal(second.length, 7);
  assert.equal(first[24].id, second[0].id);
  const onlyFruit = await browse('Farm', ['apples','pineapple','fig','maple syrup']);
  assert.deepEqual(onlyFruit.map(row => row.name), ['Apple slices']);
  assert.deepEqual(onlyFruit[0].nutrition, rows[30].nutrition);
  assert.equal(onlyFruit[0].serving_size,100);
  assert.equal(onlyFruit[0].source_metadata, undefined);
  // Browse without a search term. Verify the order used by the category
  // index, including the page boundary and the descending tie breaker.
  const salmon = rows.slice(0,30).sort((a,b)=>a.name.length-b.name.length || b.fdc_id-a.fdc_id);
  const page = await browse('', ['salmon']);
  const more = await browse('', ['salmon'], 24);
  assert.deepEqual(page.map(x=>x.fdc_id),salmon.slice(0,25).map(x=>x.fdc_id));
  assert.deepEqual(more.map(x=>x.fdc_id),salmon.slice(24).map(x=>x.fdc_id));
  assert.deepEqual(await browse('Salmon', ['apple']), []);
  for (const args of [[''],['a'],['x'.repeat(101)],['apple',['!term']],['apple',[null]],['apple',[], -1]]) {
    await assert.rejects(browse(...args), {code:'22023'});
  }
  await db.exec("reset role; update public.client_access set status='inactive'; set role authenticated");
  await assert.rejects(browse('apple'), {code:'42501'});
});

test('saved meal is private and can be added again to its category without rebuilding', async t => {
  const db = await nutritionDb();
  t.after(() => db.close());
  await db.exec('set role authenticated');
  const one = async (sql, params) => (await db.query('select public.'+sql+' as result', params)).rows[0].result;
  const id = await one("save_my_meal_template('lunch','lookup',null,1.5,null,'{}','Apple slices','{\"energy_kcal\":52}')");
  const log = () => one("log_my_meal_template($1,'2026-12-27',gen_random_uuid())", [id]);
  assert.equal((await one('get_my_meal_templates()'))[0].meal_slot, 'lunch');
  await db.exec("set app.user_id='00000000-0000-4000-8000-000000000002'");
  assert.deepEqual(await one('get_my_meal_templates()'), []);
  await assert.rejects(log(), {code:'22023'});
  assert.equal(await one('delete_my_meal_template($1)', [id]), false);
  await db.exec("set app.user_id='00000000-0000-4000-8000-000000000001'");
  await log();
  await log();
  await db.exec('reset role');
  const entries = await db.query('select meal_slot, nutrient_snapshot from nutrition_diary_items');
  assert.deepEqual(entries.rows.map(row => [row.meal_slot, row.nutrient_snapshot.energy_kcal]), [['lunch',78],['lunch',78]]);
});
