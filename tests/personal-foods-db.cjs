'use strict';
// Local PGlite only. Use the same synthetic CL-12 baseline as nutrition-review-db.
const { describe, it, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { nutritionDb } = require('./fixtures/nutrition-db.cjs');

const migration = path.join(__dirname,
  '../supabase/environment-migrations/client-nutrition/20261216001540_member_personal_foods.sql');
const taurine = path.join(path.dirname(migration), '20261216002220_member_nutrition_taurine.sql');
const alice = '00000000-0000-4000-8000-000000000001';
const bob = '00000000-0000-4000-8000-000000000002';
const today = '2026-12-15';
const tomorrow = '2026-12-16';
const label = {
  kind: 'food', name: 'Yogurt', barcode: '036000291452', note: 'Custom food · 1 pot',
  grams_per_serving: 125, nutrition: { energy_kcal: 120, protein_g: 9, zinc_mg: 0, water_g: 96 }
};
const ingredients = [
  { name: 'Yogurt', quantity: 2, grams_per_serving: 125, nutrition: label.nutrition, source: 'Label' },
  { name: 'Pear', quantity: 0.5, grams_per_serving: 100,
    nutrition: { energy_kcal: 60, protein_g: 0.25, zinc_mg: 0 }, source: 'Test catalog' }
];
const recipe = { kind: 'recipe', name: 'Pear yogurt', yield: 4, ingredients };
const empty = { foods: [], recent: [] };
let db;

async function value(sql, params = []) {
  return (await db.query('select ' + sql + ' as result', params)).rows[0].result;
}
async function asMember(actor = alice) {
  await db.exec('set role authenticated');
  await value("set_config('app.user_id',$1,false)", [actor]);
}
const library = () => value('public.get_my_nutrition_library()');
const save = (food, id = randomUUID()) => value('public.save_my_personal_food($1,$2)', [id, food]);
const remove = id => value('public.delete_my_personal_food($1)', [id]);
const copy = (id, slot = null, from = today, to = tomorrow) =>
  value('public.copy_my_nutrition_day($1,$2,$3,$4)', [id, from, to, slot]);
const log = (food, quantity = 1, slot = 'lunch', date = today, basis = 'serving') =>
  value('public.log_my_client_nutrition_snapshot($1,$2,$3,$4,$5,$6,$7,$8)',
    [randomUUID(), date, slot, food.name, quantity, food.nutrition, basis, food.note ?? null]);

describe('Personal nutrition library and diary copies', () => {
  before(async () => {
    db = await nutritionDb({ fullCatalog: true });
    await db.exec(fs.readFileSync(migration, 'utf8'));
    await db.exec(fs.readFileSync(taurine, 'utf8'));
    await db.exec(`insert into public.nutrition_nutrient_catalog(nutrient_key,name,category,unit,active)
      values ('retired','Retired','other_compounds','mg',false)`);
  });
  after(async () => { await db?.close(); });
  beforeEach(async () => {
    await db.exec(`
      reset role;
      truncate private.member_personal_foods, private.member_nutrition_copies, public.nutrition_diary_items;
      update public.client_access set status='active', contact_id=user_id;
    `);
    await asMember();
  });

  it('carries all 102 catalog keys, including USDA 1234 taurine in grams, through saving and logging', async () => {
    await db.exec('reset role');
    const rows = (await db.query(`select nutrient_key,unit,metadata from public.nutrition_nutrient_catalog
      where active`)).rows;
    assert.equal(rows.length, 102);
    assert.deepEqual(rows.find(row => row.nutrient_key === 'taurine_g'),
      { nutrient_key: 'taurine_g', unit: 'g', metadata: { usda_nutrient_id: 1234 } });
    const nutrition = Object.fromEntries(rows.map(row => [row.nutrient_key, 0]));
    nutrition.taurine_g = 0.051;
    await asMember();
    await save({ ...label, nutrition });
    const [food] = (await library()).foods;
    assert.deepEqual(food.nutrition, nutrition);
    await log(food, 2);
    assert.deepEqual((await library()).recent[0].nutrition, nutrition);
    await db.exec('reset role');
    assert.deepEqual(await value('(select nutrient_snapshot from public.nutrition_diary_items)'),
      { ...nutrition, taurine_g: 0.102 });
  });

  it('keeps repeatable personal servings and USDA 100 g servings distinct without rescaling twice', async () => {
    await save(label);
    const personal = (await library()).foods[0];
    for (const [source, name] of [['manual',personal.name],['lookup','USDA serving']]) {
      const id = await value(`public.save_my_meal_template(
        'lunch',$1,null,1.5,'Serving test',array[]::integer[],$2,$3)`, [source,name,personal.nutrition]);
      await value('public.log_my_meal_template($1,$2,$3)', [id,today,randomUUID()]);
    }
    await db.exec('reset role');
    const rows = (await db.query(`select custom_label,serving_quantity::float,serving_unit,nutrient_snapshot
      from public.nutrition_diary_items order by custom_label`)).rows;
    const nutrient_snapshot = { energy_kcal: 180, protein_g: 13.5, water_g: 144, zinc_mg: 0 };
    assert.deepEqual(rows, [
      { custom_label: 'USDA serving', serving_quantity: 100, serving_unit: 'g', nutrient_snapshot },
      { custom_label: personal.name, serving_quantity: 1, serving_unit: 'serving', nutrient_snapshot },
    ]);
  });

  it('keeps rows private, checks membership on every RPC and denies other roles', async () => {
    await assert.rejects(db.query('select * from private.member_personal_foods'), { code: '42501' });
    await db.exec("reset role; update public.client_access set status='inactive'");
    for (const table of ['member_personal_foods', 'member_nutrition_copies']) {
      assert.equal(await value('(select relrowsecurity from pg_class where oid=$1::regclass)', ['private.' + table]), true);
      for (const role of ['anon', 'authenticated', 'service_role']) {
        assert.equal(await value("has_table_privilege($1,$2,'select,insert,update,delete')",
          [role, 'private.' + table]), false);
      }
    }
    for (const role of ['anon', 'service_role', 'authenticated']) {
      await db.exec('set role ' + role);
      for (const rpc of [library, () => save(label), () => remove(randomUUID()), () => copy(randomUUID())]) {
        await assert.rejects(rpc(), { code: '42501' });
      }
    }
    await db.exec('reset role');
    for (const name of ['get_my_nutrition_library()', 'save_my_personal_food(uuid,jsonb)',
      'delete_my_personal_food(uuid)', 'copy_my_nutrition_day(uuid,date,date,text)']) {
      for (const actor of ['authenticated', 'anon', 'service_role']) {
        assert.equal(await value("has_function_privilege($1,$2,'execute')", [actor,'public.' + name]),
          actor === 'authenticated');
      }
    }
  });

  it('scopes request IDs and GTIN uniqueness to the member and keeps saved values out of shared tables', async () => {
    assert.deepEqual(await library(), empty);
    const id = await save({ ...label, barcode: '036000-291452' });
    assert.equal(await save(label, id), id);
    await assert.rejects(save({ ...label, name: 'Change' }, id), { code: '22023' });
    await assert.rejects(save({ ...label, barcode: '00036000291452' }), { code: '23505' });
    assert.deepEqual(await library(), { foods: [{ ...label, id }], recent: [] });
    await asMember(bob);
    assert.deepEqual(await library(), empty);
    assert.equal(await remove(id), false);
    assert.equal(await save({ ...label, name: 'My yogurt' }, id), id);
    await asMember();
    assert.equal((await library()).foods[0].name, label.name);
    await db.exec('reset role');
    assert.equal(await value('(select count(*)::int from public.food_catalog)'), 0);
    assert.equal(await value('(select count(*)::int from public.recipes)'), 1);
    assert.equal(await value('(select count(*)::int from public.nutrition_diary_items)'), 0);
  });

  it('computes recipe servings and batch totals from ingredients, preserving missing and measured zeros', async () => {
    const id = await save({ ...recipe, grams_per_serving: 800, nutrition: { energy_kcal: 777 } });
    const food = (await library()).foods[0];
    assert.deepEqual(food, {
      ...recipe, id, grams_per_serving: 75,
      nutrition: { energy_kcal: 67.5, protein_g: 4.53125, zinc_mg: 0 },
      total_nutrition: { energy_kcal: 270, protein_g: 18.125, zinc_mg: 0 },
      coverage: { energy_kcal: 2, protein_g: 2, zinc_mg: 2, water_g: 1 }
    });
    const unweighed = await save({ ...recipe, ingredients: [ingredients[0], { ...ingredients[1], grams_per_serving: null }] });
    assert.equal((await library()).foods.find(f => f.id === unweighed).grams_per_serving, undefined);
    await log(food, 1.5);
    assert.equal(await remove(id), true);
    assert.equal(await remove(id), false);
    await db.exec('reset role');
    assert.deepEqual(await value('(select nutrient_snapshot from public.nutrition_diary_items)'),
      { energy_kcal: 101.25, protein_g: 6.796875, zinc_mg: 0 });
  });

  it('rejects malformed labels, unmapped nutrients, invalid barcodes and incomplete recipes', async () => {
    const invalid = [
      null, { ...label, kind: 'verified' }, { ...label, name: ' \t' }, { ...label, name: 'a'.repeat(121) },
      { ...label, contact_id: bob }, { ...label, note: 'a'.repeat(241) }, { ...label, grams_per_serving: -1 },
      { ...label, grams_per_serving: '100' }, { ...label, barcode: '00000000' },
      { ...label, barcode: '036000291451' }, { ...label, barcode: 36000291452 },
      ...[{}, { retired: 12 }, { unknown: 0 }, { protein_g: -1 }, { energy_kcal: 10001 },
        { zinc_mg: null }, { zinc_mg: '0' }].map(nutrition => ({ ...label, nutrition })),
      ...[0, 1001, '1', null].map(yieldValue => ({ ...recipe, yield: yieldValue })),
      { ...recipe, ingredients: [] }, { ...recipe, ingredients: Array(101).fill(ingredients[0]) },
      { ...recipe, ingredients: [ingredients[0], { name: 'Salt', nutrition: { retired: 1 }, quantity: 1 }] },
      { ...recipe, ingredients: [{ ...ingredients[0], nutrition: { water_g: 1 } }, ingredients[1]] },
      ...[{ quantity: 0 }, { quantity: '1' }, { quantity: 101 }, { source: {} }, { id: bob },
        { grams_per_serving: 0 }].map(change => ({ ...recipe, ingredients: [{ ...ingredients[0], ...change }] }))
    ];
    for (const food of invalid) await assert.rejects(save(food), { code: '22023' }, JSON.stringify(food));
    await assert.rejects(save(label, null), { code: '22023' });
    assert.deepEqual(await library(), empty);
  });

  it('deduplicates recent labels and normalizes the latest profile to one serving for reuse', async () => {
    await log({ ...label, name: 'YOGURT', nutrition: { energy_kcal: 1 } }, 1, 'lunch', '2026-12-14');
    const id = await log(label, 2.5, 'snack', today, '100g');
    const recent = (await library()).recent;
    assert.deepEqual(recent, [{ id, name: label.name, meal_slot: 'snack', quantity: 2.5,
      nutrition: label.nutrition, grams_per_serving: 100, note: label.note }]);
    const favorite = { kind: 'favorite', name: label.name, nutrition: recent[0].nutrition, note: recent[0].note };
    const favoriteId = await save(favorite);
    assert.deepEqual((await library()).foods, [{ ...favorite, id: favoriteId }]);
    await log(favorite);
    await db.exec('reset role');
    assert.deepEqual(await value('(select nutrient_snapshot from public.nutrition_diary_items where id<>$1 and log_date=$2)',
      [id,today]), label.nutrition);
    await asMember();
    for (let i = 0; i < 21; i++) await log({ ...label, name: 'Other ' + i });
    assert.equal((await library()).recent.length, 20);
  });

  it('requires both actor and contact for reads, deletes and copies', async () => {
    const id = await save(label);
    await log(label);
    await db.exec('reset role');
    await db.query('update public.client_access set contact_id=$1 where user_id=$2', [alice,bob]);
    await asMember(bob);
    assert.deepEqual(await library(), empty);
    assert.equal(await remove(id), false);
    assert.equal(await copy(randomUUID()), 0);
    await db.exec('reset role');
    await db.query('update public.client_access set contact_id=$1 where user_id=$2', [bob,alice]);
    await asMember(alice);
    assert.deepEqual(await library(), empty);
    assert.equal(await remove(id), false);
    assert.equal(await copy(randomUUID()), 0);
  });

  it('appends a slot or day once and preserves snapshots, amounts and notes even after a retry', async () => {
    const lunch = await log(label, 2);
    await log({ name: 'Water', nutrition: { water_g: 250 } }, 1, 'water', today, 'water');
    await log({ name: 'Keep me', nutrition: { energy_kcal: 1 } }, 1, 'snack', tomorrow);
    await db.exec('reset role');
    await db.query(`insert into public.nutrition_diary_items
      (contact_id,created_by,log_date,source,meal_slot,custom_label,quantity,nutrient_snapshot)
      select $1,$1,$2,type,'lunch','Other entry',1,'{"protein_g":10}'::jsonb
      from unnest(array['coach','import','system']) as source(type)`, [alice,today]);
    await asMember();
    const slotId = randomUUID(), dayId = randomUUID();
    assert.equal(await copy(slotId, 'lunch'), 1);
    assert.equal(await copy(dayId), 2);
    await log(label);
    assert.equal(await copy(dayId), 2);
    assert.equal(await copy(slotId, 'lunch'), 1);
    await assert.rejects(copy(slotId), { code: '22023' });
    await assert.rejects(copy(dayId, null, today, '2026-12-17'), { code: '22023' });
    await db.exec('reset role');
    const rows = (await db.query(`select contact_id, created_by, membership_id, source, meal_slot, note,
      quantity::float, serving_quantity::float, serving_unit, nutrient_snapshot, id
      from public.nutrition_diary_items where log_date=$1`, [tomorrow])).rows;
    assert.equal(rows.length, 4);
    for (const row of rows) {
      assert.equal(row.contact_id, alice);
      assert.equal(row.created_by, alice);
      assert.equal(row.membership_id, alice);
      assert.equal(row.source, 'member');
      assert.notEqual(row.id, lunch);
    }
    assert.equal(rows.filter(row => row.meal_slot === 'lunch').length, 2);
    const serving = rows.find(row => row.meal_slot === 'lunch');
    assert.equal(serving.quantity, 2);
    assert.equal(serving.note, label.note);
    assert.deepEqual(serving.nutrient_snapshot, { energy_kcal: 240, protein_g: 18, zinc_mg: 0, water_g: 192 });
    const water = rows.find(row => row.meal_slot === 'water');
    assert.equal(water.serving_quantity, 250);
    assert.equal(water.serving_unit, 'mL');
    assert.deepEqual(water.nutrient_snapshot, { water_g: 250 });
  });

  it('keeps empty retries stable, validates dates and rolls back a failed copy with its receipt', async () => {
    for (const params of [[null], [randomUUID(), 'unknown'], [randomUUID(), null, today, today],
      [randomUUID(), null, null], [randomUUID(), null, today, 'infinity']]) {
      await assert.rejects(copy(...params), { code: '22023' });
    }
    const emptyId = randomUUID(), retry = randomUUID();
    assert.equal(await copy(emptyId), 0);
    await log(label);
    await log(label, 1, 'dinner');
    assert.equal(await copy(emptyId), 0);
    await db.exec(`reset role; alter table public.nutrition_diary_items add constraint test_fault
      check (log_date <> date '2026-12-16' or meal_slot <> 'dinner')`);
    await asMember();
    await assert.rejects(copy(retry), { code: '23514' });
    await db.exec('reset role');
    assert.equal(await value('(select count(*)::int from public.nutrition_diary_items where log_date=$1)', [tomorrow]), 0);
    assert.equal(await value('(select count(*)::int from private.member_nutrition_copies where request_id=$1)', [retry]), 0);
    await db.exec('alter table public.nutrition_diary_items drop constraint test_fault');
    await asMember();
    assert.equal(await copy(retry), 2);
  });
});
