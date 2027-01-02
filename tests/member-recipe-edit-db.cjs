'use strict';
// Exercises the TEST-only private library in the existing in-memory CL-12 fixture.
const { describe, it, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { nutritionDb } = require('./fixtures/nutrition-db.cjs');

const alice = '00000000-0000-4000-8000-000000000001';
const bob = '00000000-0000-4000-8000-000000000002';
const label = require('../data/supplements.json').find(row => row.id === 'dsld-337368');
const powder = {
  name: label.brand + ' · ' + label.name, quantity: 1, grams_per_serving: label.grams_per_serving,
  nutrition: label.nutrition, source: '1 scoop · NIH label #337368',
};
const base = {
  name: 'Test smoothie base', quantity: 1, grams_per_serving: 100,
  nutrition: { energy_kcal: 60, protein_g: 3, carbohydrate_g: 4, fat_g: 2, water_g: 86 },
};
const recipe = { kind: 'recipe', name: 'Protein smoothie', yield: 1, ingredients: [powder, base] };
const edited = { ...recipe, yield: 2, ingredients: [{ ...powder, quantity: 0.5 }, base] };
const expected = row => ({ name: row.name, yield: row.yield, ingredients: row.ingredients });
const migration = name => fs.readFileSync(path.join(__dirname, '..', 'supabase',
  'environment-migrations', 'client-nutrition', name), 'utf8');

let db;
async function value(sql, params = []) {
  return (await db.query('select ' + sql + ' as result', params)).rows[0].result;
}
async function signIn(id) {
  await db.exec('set role authenticated');
  await value("set_config('app.user_id',$1,false)", [id]);
}
const library = () => value('public.get_my_nutrition_library()');
const save = (item, id = randomUUID()) => value('public.save_my_personal_food($1,$2)', [id, item]);
const edit = (id, item, prior = expected(recipe)) =>
  value('public.update_my_personal_recipe($1,$2,$3)', [id, item, prior]);

describe('Editing a member’s own recipe', () => {
  before(async () => {
    db = await nutritionDb({ fullCatalog: true });
    await db.exec(migration('20261216001540_member_personal_foods.sql'));
    await db.exec(migration('20270101011648_member_recipe_edit.sql'));
  });
  after(async () => { await db?.close(); });
  beforeEach(async () => {
    await db.exec(`
      reset role;
      truncate private.member_personal_foods, public.nutrition_diary_items;
      update public.client_access set status='active', contact_id=user_id;
    `);
    await signIn(alice);
  });

  it('keeps the ID, source, note and previous diary snapshot when changing scoops and yield', async () => {
    const id = await save({ ...recipe, note: 'My usual breakfast' });
    const [opened] = (await library()).foods;
    assert.deepEqual(opened.ingredients, recipe.ingredients);
    assert.deepEqual(opened.nutrition,
      { energy_kcal: 220, protein_g: 28, carbohydrate_g: 13, fat_g: 4.5 });
    await value(`public.log_my_client_nutrition_snapshot(
      $1,'2026-12-29','breakfast',$2,1,$3,'serving',null)`, [randomUUID(), opened.name, opened.nutrition]);

    assert.equal(await edit(id, edited, expected(opened)), id);
    assert.equal(await edit(id, edited, expected(opened)), id, 'retry after a lost response');
    const { foods, recent } = await library();
    assert.equal(foods.length, 1);
    const [saved] = foods;
    assert.equal(saved.id, id);
    assert.equal(saved.note, opened.note);
    assert.deepEqual(expected(saved), expected(edited));
    assert.equal(saved.grams_per_serving, 60.3);
    assert.deepEqual(saved.total_nutrition,
      { energy_kcal: 140, protein_g: 15.5, carbohydrate_g: 8.5, fat_g: 3.25 });
    assert.deepEqual(saved.nutrition,
      { energy_kcal: 70, protein_g: 7.75, carbohydrate_g: 4.25, fat_g: 1.625 });
    assert.equal(saved.coverage.water_g, 1);
    assert.deepEqual(recent[0].nutrition, opened.nutrition);

    const replacement = { ...edited, name: 'Afternoon smoothie',
      ingredients: [powder, { ...base, grams_per_serving: null }] };
    await edit(id, replacement, expected(saved));
    const [changed] = (await library()).foods;
    assert.equal(changed.name, replacement.name);
    assert.equal(changed.grams_per_serving, undefined);
    assert.equal(changed.nutrition.energy_kcal, 110);
  });

  it('rejects stale saves, deleted recipes, malformed ingredients and forged totals or ownership', async () => {
    const id = await save(recipe);
    for (const fields of [
      { kind: 'food' }, { name: '  ' }, { ingredients: [] }, { yield: 0 }, { contact_id: bob },
      { nutrition: { protein_g: 999 } }, { grams_per_serving: 7 },
      { ingredients: [{ ...powder, quantity: 0 }] },
      { ingredients: [{ ...powder, nutrition: { protein_g: -1 } }] },
    ]) await assert.rejects(edit(id, { ...edited, ...fields }), { code: '22023' });
    await assert.rejects(edit(id, edited, null), { code: '22023' });
    assert.deepEqual(expected((await library()).foods[0]), expected(recipe));
    await edit(id, edited);
    for (const fields of [{ name: 'Other' }, { yield: 4 }, { ingredients: recipe.ingredients }]) {
      await assert.rejects(edit(id, recipe, { ...expected(edited), ...fields }), { code: '40001' });
    }
    assert.deepEqual(expected((await library()).foods[0]), expected(edited));
    await value('public.delete_my_personal_food($1)', [id]);
    await assert.rejects(edit(id, recipe, expected(edited)), { code: 'P0002' });
    assert.deepEqual((await library()).foods, []);
  });

  it('checks both contact and creator even when users share an ID or contact', async () => {
    const id = await save(recipe);
    await signIn(bob);
    assert.deepEqual((await library()).foods, []);
    await assert.rejects(edit(id, edited), { code: 'P0002' });
    await save(recipe, id);
    await edit(id, edited);
    await signIn(alice);
    assert.deepEqual(expected((await library()).foods[0]), expected(recipe));
    await db.exec('reset role');
    await db.query('update public.client_access set contact_id=$1 where user_id=$2', [alice, bob]);
    await signIn(bob);
    await assert.rejects(edit(id, edited), { code: 'P0002' });
    await db.exec('reset role');
    await db.query('update public.client_access set contact_id=$1 where user_id=$2', [bob, alice]);
    await signIn(alice);
    await assert.rejects(edit(id, edited), { code: 'P0002' });
    assert.deepEqual((await library()).foods, []);
  });

  it('leaves foods, favorites and shared recipes untouched and checks membership and role', async () => {
    for (const kind of ['food', 'favorite']) {
      const id = await save({ kind, name: powder.name, nutrition: powder.nutrition });
      await assert.rejects(edit(id, edited), { code: 'P0002' });
    }
    const id = await save(recipe);
    await assert.rejects(db.query('select * from private.member_personal_foods'), { code: '42501' });
    await db.exec("reset role; update public.client_access set status='inactive'");
    assert.equal(await value('(select count(*)::int from public.food_catalog)'), 0);
    assert.equal(await value('(select count(*)::int from public.recipes)'), 1);
    for (const role of ['authenticated', 'anon', 'service_role']) {
      await db.exec('reset role');
      assert.equal(await value("has_function_privilege($1,$2,'execute')",
        [role, 'public.update_my_personal_recipe(uuid,jsonb,jsonb)']), role === 'authenticated');
      await db.exec('set role ' + role);
      await assert.rejects(edit(id, edited), { code: '42501' });
    }
  });
});
