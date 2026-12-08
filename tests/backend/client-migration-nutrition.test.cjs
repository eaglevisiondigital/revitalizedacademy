const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Run npm run test:backend with a disposable loopback database');
}

const db = new Client();
const query = (sql, params = []) => db.query(sql, params);
const first = result => Object.values(result.rows[0])[0];
const scalar = async (sql, params) => first(await query(sql, params));

async function act(uid, sql, params = [], role = 'authenticated') {
  await query('SAVEPOINT nutrition_actor');
  try {
    await query(`SET LOCAL ROLE ${role}`);
    await query("SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true)", [uid || '', role]);
    const result = await query(sql, params);
    await query('RESET ROLE');
    await query("SELECT set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', '', true)");
    await query('RELEASE SAVEPOINT nutrition_actor');
    return first(result);
  } catch (error) {
    await query('ROLLBACK TO SAVEPOINT nutrition_actor');
    await query('RELEASE SAVEPOINT nutrition_actor');
    throw error;
  }
}

async function createUser(label) {
  const id = randomUUID();
  await query('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [id, `${label}-${id}@example.invalid`]);
  return { id, contact: await scalar('SELECT contact_id FROM public.profiles WHERE user_id = $1', [id]) };
}

async function createClient(label, staff) {
  const client = await createUser(label);
  const membership = await scalar(`
    INSERT INTO public.client_memberships (primary_contact_id, program_code, status)
    VALUES ($1, 'holistic-foundations', 'active') RETURNING id`, [client.contact]);
  await query(`
    INSERT INTO public.client_access (contact_id, membership_id, user_id, status, needs_onboarding_claim)
    VALUES ($1, $2, $3, 'active', false) ON CONFLICT (contact_id) DO UPDATE
    SET membership_id = excluded.membership_id, user_id = excluded.user_id, status = 'active', needs_onboarding_claim = false`,
  [client.contact, membership, client.id]);
  await query("INSERT INTO public.contact_tags (contact_id, tag) VALUES ($1, 'client')", [client.contact]);
  await query('UPDATE public.contacts SET assigned_to = $1 WHERE id = $2', [staff, client.contact]);
  return { ...client, membership };
}

async function createStaff() {
  const staff = (await createUser('reviewer')).id;
  await query("INSERT INTO public.staff_access (user_id, role, contact_scope) VALUES ($1, 'admin', 'assigned')", [staff]);
  for (const permission of ['crm.view', 'health.private.view', 'plan.override']) {
    await query(`
      INSERT INTO public.staff_permission_catalog (permission_key, label, category)
      VALUES ($1, $1, 'Health') ON CONFLICT DO NOTHING`, [permission]);
    await query(`
      INSERT INTO public.staff_permission_overrides (user_id, permission_key, allowed, updated_by)
      VALUES ($1, $2, true, $1)`, [staff, permission]);
  }
  return staff;
}

const getDiary = (client, date) => act(client.id, 'SELECT public.get_my_client_nutrition($1)', [date]);
const log = (client, date, type, source, quantity) => act(client.id, `
  SELECT public.log_my_client_nutrition_item($1, 'breakfast', $2, $3, $4, 'Synthetic diary')`, [date, type, source, quantity]);
const search = (client, value) => act(client.id, 'SELECT public.search_my_nutrition_foods($1)', [value]);
const lookup = (client, value) => act(client.id, 'SELECT public.lookup_my_nutrition_barcode($1)', [value]);
const logManual = (client, date, description) => act(client.id, `
  SELECT public.log_my_client_nutrition_item($1, 'snack', 'manual', null, 1, null, $2)`, [date, description]);

before(() => db.connect());
after(() => db.end());

test('tagged clients write a private diary that their scoped care team reviews with the same totals and targets', async () => {
  await query('BEGIN');
  try {
    const reviewer = await createStaff();
    const member = await createClient('nutrition', reviewer);
    const other = await createClient('other-nutrition', null);
    const date = await scalar('SELECT current_date::text');
    const method = await scalar(`
      INSERT INTO public.nutrition_methodologies (methodology_key, name, status)
      VALUES ($1, 'Synthetic nutrition', 'published') RETURNING id`, [randomUUID()]);
    const food = await scalar(`
      INSERT INTO public.food_catalog (methodology_id, name, active, serving_size, serving_unit, nutrition, source_verified)
      VALUES ($1, 'Synthetic oats', true, 1, 'cup', '{"energy_kcal":150,"protein_g":5,"fat_g":0,"water_g":"unknown"}', true)
      RETURNING id`, [method]);
    const recipe = await scalar(`
      INSERT INTO public.recipes (methodology_id, title, servings, status, nutrition)
      VALUES ($1, 'Synthetic recipe', 3, 'published', '{"energy_kcal":80,"protein_g":4}') RETURNING id`, [method]);
    const draft = await scalar(`
      INSERT INTO public.recipes (methodology_id, title, status) VALUES ($1, 'Draft recipe', 'draft') RETURNING id`, [method]);
    const template = await scalar(`
      INSERT INTO public.meal_plan_templates (methodology_id, title, status)
      VALUES ($1, 'Synthetic template', 'published') RETURNING id`, [method]);

    const plan = await scalar(`
      INSERT INTO public.client_meal_plans (contact_id, membership_id, assigned_by, template_id, title, notes)
      VALUES ($1, $2, $3, $4, 'Own plan', 'Member instructions') RETURNING id`, [member.contact, member.membership, reviewer, template]);
    await query(`
      INSERT INTO public.client_meal_plan_items (meal_plan_id, contact_id, scheduled_date, meal_slot, recipe_id)
      VALUES ($1, $2, $3, 'breakfast', $4)`, [plan, member.contact, date, recipe]);
    await query(`
      INSERT INTO public.client_meal_plan_items (meal_plan_id, contact_id, scheduled_date, meal_slot, custom_title)
      VALUES ($1, $2, $3, 'dinner', 'Another client’s meal')`, [plan, other.contact, date]);
    await query(`
      INSERT INTO public.nutrition_methodology_targets (methodology_id, nutrient_id, target_value)
      SELECT $1, id, 70 FROM public.nutrition_nutrient_catalog WHERE nutrient_key = 'protein_g'`, [method]);

    const initial = await getDiary(member, date);
    assert.deepEqual(initial.day.items, []);
    assert.deepEqual(initial.sources.foods.map(row => row.id), [food]);
    assert.deepEqual(initial.sources.recipes.map(row => row.id), [recipe]);
    assert.deepEqual(initial.plan, {
      title: 'Own plan', notes: 'Member instructions',
      items: [{ title: 'Synthetic recipe', meal_slot: 'breakfast', notes: null }],
    });
    assert.equal(initial.day.targets.find(target => target.nutrient_key === 'protein_g').target, 70);
    assert.equal((await getDiary(other, date)).plan, null);

    await assert.rejects(log(member, date, 'recipe', draft, 1), { code: '22023' });
    await assert.rejects(log(member, date, 'food', food, 'NaN'), { code: '22023' });
    const ownedId = await log(member, date, 'food', food, 2);
    await log(member, date, 'recipe', recipe, 1);
    await log(other, date, 'food', food, 3);

    await act(reviewer, "SELECT public.admin_set_client_nutrient_target($1, 'protein_g', null, 95, null)", [member.contact]);
    const client = await getDiary(member, date);
    const staffDay = await act(reviewer, 'SELECT public.admin_get_client_nutrition_day($1, $2)', [member.contact, date]);
    const staffTargets = await act(reviewer, 'SELECT public.admin_get_client_nutrition_targets($1)', [member.contact]);
    const staffTrends = await act(reviewer, 'SELECT public.admin_get_client_nutrition_trends($1, 7, $2)', [member.contact, date]);
    const totals = { energy_kcal: 380, protein_g: 14, fat_g: 0 };
    assert.deepEqual(client.day.totals, totals);
    assert.deepEqual(staffDay.totals, totals);
    assert.deepEqual(client.day.targets, staffTargets);
    assert.deepEqual(client.trends, staffTrends.series);
    assert.equal(client.day.targets.find(target => target.nutrient_key === 'protein_g').target, 95);
    assert.equal(client.day.items.find(item => item.id === ownedId).can_remove, true);

    // Another member cannot read, forge or delete this member's entry.
    assert.deepEqual((await getDiary(other, date)).day.totals, { energy_kcal: 450, protein_g: 15, fat_g: 0 });
    assert.equal(await act(other.id, 'SELECT public.delete_my_client_nutrition_item($1)', [ownedId]), false);
    await assert.rejects(act(other.id, 'SELECT count(*) FROM public.nutrition_diary_items'), { code: '42501' });
    await assert.rejects(act(reviewer, 'SELECT public.admin_get_client_nutrition_day($1, $2)', [other.contact, date]), { code: '42501' });

    const staffEntry = await scalar(`
      INSERT INTO public.nutrition_diary_items (contact_id, log_date, custom_label, source, created_by)
      VALUES ($1, $2, 'Staff item', 'coach', $3) RETURNING id`, [member.contact, date, reviewer]);
    assert.equal((await getDiary(member, date)).day.items.find(item => item.id === staffEntry).can_remove, false);
    assert.equal(await act(member.id, 'SELECT public.delete_my_client_nutrition_item($1)', [staffEntry]), false);
    assert.equal(await act(member.id, 'SELECT public.delete_my_client_nutrition_item($1)', [ownedId]), true);

    await query("DELETE FROM public.contact_tags WHERE contact_id = $1 AND tag = 'client'", [member.contact]);
    await assert.rejects(getDiary(member, date), { code: '42501' });
    await assert.rejects(log(member, date, 'food', food, 1), { code: '42501' });
    await assert.rejects(act(null, 'SELECT public.get_my_client_nutrition($1)', [date], 'anon'), { code: '42501' });
  } finally {
    await query('ROLLBACK');
  }
});

test('client search matches catalog name, brand and category using existing linked foods and serving metadata', async () => {
  await query('BEGIN');
  try {
    const member = await createClient('search', null);
    const method = await scalar(`INSERT INTO public.nutrition_methodologies (methodology_key, name, status)
      VALUES ($1, 'Synthetic catalog', 'published') RETURNING id`, [randomUUID()]);
    const draft = await scalar(`INSERT INTO public.nutrition_methodologies (methodology_key, name, status)
      VALUES ($1, 'Synthetic internal catalog', 'draft') RETURNING id`, [randomUUID()]);
    const oats = await scalar(`INSERT INTO public.food_catalog
      (methodology_id, name, brand, category, active, serving_size, serving_unit, grams_per_serving, nutrition, source_verified)
      VALUES ($1, 'Quick-cut oats', 'Fixture Farms', 'Grains', true, 2, 'tbsp', 18,
        '{"calories":50,"energy_kcal":25,"carbs_g":11,"fat_g":0,"water_g":"unknown"}', true)
      RETURNING id`, [method]);
    await query(`INSERT INTO public.food_catalog (methodology_id, name, brand, category, active)
      VALUES ($1, 'Quick cut oats (inactive)', 'Fixture Farms', 'Grains', false),
             ($2, 'Quick cut oats (draft)', 'Fixture Farms', 'Grains', true),
             ($1, 'Overnight oats', 'Fixture Farms', 'Grains', true)`, [method, draft]);
    const recipe = await scalar(`INSERT INTO public.recipes (methodology_id, title, status)
      VALUES ($1, 'Fixture recipe', 'published') RETURNING id`, [method]);
    await query(`INSERT INTO public.recipe_ingredients (recipe_id, ingredient, food_id)
      VALUES ($1, 'Rolled porridge base', $2)`, [recipe, oats]);

    const rows = await search(member, '  FARMS grains quick–cut  ');
    assert.deepEqual(rows, [{
      id: oats, name: 'Quick-cut oats', brand: 'Fixture Farms', category: 'Grains',
      serving_size: 2, serving_unit: 'tbsp', grams_per_serving: 18,
      nutrition: { energy_kcal: 25, carbohydrate_g: 11, fat_g: 0 }, nutrition_available: true,
    }]);
    assert.equal((await search(member, 'quick cut'))[0].id, oats);
    assert.equal((await search(member, 'porridge grains'))[0].id, oats);
    await query("UPDATE public.recipes SET status = 'draft' WHERE id = $1", [recipe]);
    assert.deepEqual(await search(member, 'porridge grains'), []);
    assert.deepEqual(await search(member, '%_'), []);
    assert.deepEqual(await search(member, 'no catalog match'), []);
    await assert.rejects(search(member, 'a'.repeat(101)), { code: '22023' });
  } finally {
    await query('ROLLBACK');
  }
});

test('local barcode lookup preserves the recorded GTIN, ignores ineligible rows and refuses ambiguous matches', async () => {
  await query('BEGIN');
  try {
    const member = await createClient('barcode', null);
    const method = await scalar(`INSERT INTO public.nutrition_methodologies (methodology_key, name, status)
      VALUES ($1, 'Synthetic barcodes', 'published') RETURNING id`, [randomUUID()]);
    const food = await scalar(`INSERT INTO public.food_catalog (methodology_id, name, active, barcode)
      VALUES ($1, 'Fixture barcode product', true, '036000291452') RETURNING id`, [method]);
    const second = await scalar(`INSERT INTO public.food_catalog (methodology_id, name, active, barcode)
      VALUES ($1, 'Fixture duplicate barcode', false, '0036000291452') RETURNING id`, [method]);
    const shortCode = await scalar(`INSERT INTO public.food_catalog (methodology_id, name, active, barcode)
      VALUES ($1, 'Fixture short barcode', true, '96385074') RETURNING id`, [method]);

    for (const barcode of ['036000291452', '0036000291452', '00036000291452', '03600-029 1452']) {
      assert.equal((await lookup(member, barcode)).id, food);
    }
    assert.equal((await lookup(member, '96385074')).id, shortCode);
    assert.equal(await lookup(member, '867824000001'), null);
    for (const invalid of ['036000291451', '03600U291452', '00000000', '036000', null]) {
      await assert.rejects(lookup(member, invalid), { code: '22023' });
    }
    await query('UPDATE public.food_catalog SET active = true WHERE id = $1', [second]);
    assert.equal(await lookup(member, '036000291452'), null);
  } finally {
    await query('ROLLBACK');
  }
});

test('staff catalog authoring can continue inserting and updating foods with barcodes', async () => {
  await query('BEGIN');
  try {
    const member = await createClient('staff-barcode', null);
    const staff = await createStaff();
    const method = await scalar(`INSERT INTO public.nutrition_methodologies (methodology_key, name, status)
      VALUES ($1, 'Synthetic authoring', 'published') RETURNING id`, [randomUUID()]);
    await query(`INSERT INTO public.staff_permission_catalog (permission_key, label, category)
      VALUES ('learning.manage', 'Learning manage', 'Content') ON CONFLICT DO NOTHING`);
    await query(`INSERT INTO public.staff_permission_overrides (user_id, permission_key, allowed, updated_by)
      VALUES ($1, 'learning.manage', true, $1)`, [staff]);

    const inserted = await act(staff, `INSERT INTO public.food_catalog (methodology_id, name, active, barcode)
      VALUES ($1, 'Fixture authored product', true, '036000291452') RETURNING id`, [method]);
    assert.equal((await lookup(member, '036000291452')).id, inserted);
    assert.equal(await act(staff, "UPDATE public.food_catalog SET barcode = '96385074' WHERE id = $1 RETURNING id", [inserted]), inserted);
    assert.equal(await lookup(member, '036000291452'), null);
    assert.equal((await lookup(member, '96385074')).id, inserted);
  } finally {
    await query('ROLLBACK');
  }
});

test('search and barcode writes share the client diary and cannot address another client', async () => {
  await query('BEGIN');
  try {
    const firstClient = await createClient('search-owner', null);
    const secondClient = await createClient('scan-owner', null);
    const date = await scalar('SELECT current_date::text');
    const method = await scalar(`INSERT INTO public.nutrition_methodologies (methodology_key, name, status)
      VALUES ($1, 'Synthetic ownership', 'published') RETURNING id`, [randomUUID()]);
    const food = await scalar(`INSERT INTO public.food_catalog
      (methodology_id, name, active, barcode, serving_size, serving_unit, nutrition, source_verified)
      VALUES ($1, 'Fixture protein', true, '036000291452', 100, 'g', '{"energy_kcal":140,"protein_g":10}', true)
      RETURNING id`, [method]);
    const [searched] = await search(firstClient, 'protein');
    const scanned = await lookup(secondClient, '0036000291452');
    assert.equal(searched.id, food);
    assert.deepEqual(scanned, searched);

    const paths = [
      { owner: firstClient, other: secondClient, food: searched, quantity: 0.5 },
      { owner: secondClient, other: firstClient, food: scanned, quantity: 2 },
    ];
    for (const path of paths) {
      const ownItem = await log(path.owner, date, 'food', path.food.id, path.quantity);
      const diary = await getDiary(path.owner, date);
      assert.deepEqual(diary.day.items.map(item => item.id), [ownItem]);
      assert.deepEqual(diary.day.totals, { energy_kcal: 140 * path.quantity, protein_g: 10 * path.quantity });
      assert.deepEqual(diary.trends[0].totals, diary.day.totals);
      assert.equal(diary.day.items[0].serving_quantity, 100);
      assert.equal(diary.day.items[0].serving_unit, 'g');
      assert.equal(diary.day.items[0].source, 'member');
      assert.equal((await getDiary(path.other, date)).day.items.some(item => item.id === ownItem), false);
      assert.equal(await act(path.other.id, 'SELECT public.delete_my_client_nutrition_item($1)', [ownItem]), false);
      await assert.rejects(act(path.other.id, 'SELECT id FROM public.nutrition_diary_items WHERE id = $1', [ownItem]), { code: '42501' });
      await assert.rejects(act(path.other.id, `INSERT INTO public.nutrition_diary_items
        (contact_id, log_date, food_id, created_by) VALUES ($1, $2, $3, $4)`,
      [path.owner.contact, date, path.food.id, path.other.id]), { code: '42501' });
      await assert.rejects(act(path.other.id, `SELECT public.log_my_client_nutrition_item(
        p_log_date => $1::date, p_meal_slot => 'breakfast', p_source_type => 'food',
        p_source_id => $2::uuid, p_quantity => 1, p_contact_id => $3::uuid)`,
      [date, path.food.id, path.owner.contact]), { code: '42883' });
    }
    assert.equal((await getDiary(firstClient, date)).day.items.length, 1);
    assert.equal((await getDiary(secondClient, date)).day.items.length, 1);

    await query("DELETE FROM public.contact_tags WHERE contact_id = $1 AND tag = 'client'", [firstClient.contact]);
    await assert.rejects(search(firstClient, 'protein'), { code: '42501' });
    await assert.rejects(lookup(firstClient, '036000291452'), { code: '42501' });
    await assert.rejects(logManual(firstClient, date, 'Fixture entry'), { code: '42501' });
    await assert.rejects(act(null, 'SELECT public.search_my_nutrition_foods($1)', ['protein'], 'anon'), { code: '42501' });
    await assert.rejects(act(null, 'SELECT public.lookup_my_nutrition_barcode($1)', ['036000291452'], 'anon'), { code: '42501' });
  } finally {
    await query('ROLLBACK');
  }
});

test('unverified and manually entered foods have no invented nutrient values', async () => {
  await query('BEGIN');
  try {
    const member = await createClient('unknown-nutrients', null);
    const date = await scalar('SELECT current_date::text');
    const method = await scalar(`INSERT INTO public.nutrition_methodologies (methodology_key, name, status)
      VALUES ($1, 'Synthetic unverified profile', 'published') RETURNING id`, [randomUUID()]);
    const food = await scalar(`INSERT INTO public.food_catalog (methodology_id, name, active, barcode, nutrition, source_verified)
      VALUES ($1, 'Fixture unknown profile', true, '036000291452', '{"energy_kcal":200}', false) RETURNING id`, [method]);

    assert.deepEqual((await search(member, 'unknown profile'))[0].nutrition, {});
    assert.equal((await lookup(member, '036000291452')).nutrition_available, false);
    assert.equal((await getDiary(member, date)).sources.foods.find(row => row.id === food).nutrition_available, false);
    await log(member, date, 'food', food, 2);
    const custom = await logManual(member, date, '  Unlisted dish  ');
    const diary = await getDiary(member, date);
    assert.deepEqual(diary.day.totals, {});
    assert.deepEqual(diary.day.items.map(item => item.nutrients), [{}, {}]);
    assert.equal(diary.day.items.find(item => item.id === custom).label, 'Unlisted dish');
    assert.equal(diary.day.items.find(item => item.id === custom).can_remove, true);
    await assert.rejects(logManual(member, date, '\t\n  '), { code: '22023' });
    await assert.rejects(logManual(member, date, 'a'.repeat(121)), { code: '22023' });
  } finally {
    await query('ROLLBACK');
  }
});

test('confirmed meal photo estimates are private, bounded, retry-safe and included in the same diary', async () => {
  await query('BEGIN');
  try {
    const member = await createClient('meal-photo', null);
    const other = await createClient('meal-photo-other', null);
    const date = await scalar('SELECT current_date::text');
    const id = randomUUID();
    const entry = (client, label, estimate, requestId = id) => act(client.id,
      "SELECT public.log_my_client_meal_photo($1, $2, 'lunch', $3, $4)", [requestId, date, label, estimate]);
    const estimate = { energy_kcal: 413.129, protein_g: 21, fat_g: 0 };
    assert.equal(await entry(member, 'Synthetic lunch', estimate), id);
    assert.equal(await entry(member, 'Synthetic lunch', estimate), id);
    await assert.rejects(entry(member, 'Changed label', estimate), { code: '22023' });
    await assert.rejects(entry(other, 'Synthetic lunch', estimate), { code: '22023' });
    await assert.rejects(entry(member, 'Invalid estimate', { water_g: 100 }, randomUUID()), { code: '22023' });
    await assert.rejects(entry(member, 'Invalid estimate', { energy_kcal: '413.13' }, randomUUID()), { code: '22023' });
    await assert.rejects(entry(member, 'Invalid estimate', { fat_g: -1 }, randomUUID()), { code: '22023' });
    await assert.rejects(act(null, "SELECT public.log_my_client_meal_photo($1, $2, 'lunch', 'Unauthorized', '{}')",
      [randomUUID(), date], 'anon'), { code: '42501' });
    const noEstimateId = randomUUID();
    assert.equal(await entry(member, 'Named photo without estimate', {}, noEstimateId), noEstimateId);
    const day = (await getDiary(member, date)).day;
    assert.equal(day.items.length, 2);
    assert.deepEqual(day.totals, { energy_kcal: 413.13, protein_g: 21, fat_g: 0 });
    assert.deepEqual(day.items.find(item => item.id === noEstimateId).nutrients, {});
    assert.equal(day.items.find(item => item.id === id).source, 'photo');
    assert.equal(day.items.find(item => item.id === id).can_remove, true);
    assert.deepEqual((await getDiary(other, date)).day.items, []);
    assert.equal(await act(other.id, 'SELECT public.delete_my_client_nutrition_item($1)', [id]), false);
    assert.equal(await act(member.id, 'SELECT public.delete_my_client_nutrition_item($1)', [id]), true);
    assert.deepEqual((await getDiary(member, date)).day.totals, {});
  } finally {
    await query('ROLLBACK');
  }
});
