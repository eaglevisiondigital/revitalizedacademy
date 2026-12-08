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
      INSERT INTO public.food_catalog (methodology_id, name, active, serving_size, serving_unit, nutrition)
      VALUES ($1, 'Synthetic oats', true, 1, 'cup', '{"energy_kcal":150,"protein_g":5,"fat_g":0,"water_g":"unknown"}')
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
      INSERT INTO public.client_meal_plan_items (meal_plan_id, contact_id, scheduled_date, meal_slot, recipe_id)
      VALUES ($1, $2, $3::date + 1, 'breakfast', $4)`, [plan, member.contact, date, draft]);
    await query(`
      INSERT INTO public.nutrition_methodology_targets (methodology_id, nutrient_id, target_value)
      SELECT $1, id, 70 FROM public.nutrition_nutrient_catalog WHERE nutrient_key = 'protein_g'`, [method]);

    const initial = await getDiary(member, date);
    assert.deepEqual(initial.day.items, []);
    assert.deepEqual(initial.sources.foods.map(row => row.id), [food]);
    assert.deepEqual(initial.sources.recipes.map(row => row.id), [recipe]);
    assert.deepEqual(initial.plan, {
      title: 'Own plan', notes: 'Member instructions',
      items: [{ title: 'Synthetic recipe', meal_slot: 'breakfast', notes: null,
        recipe: { image_url: null, image_alt: null, nutrition: { energy_kcal: 80, protein_g: 4 } } }],
    });
    const nextDate = await scalar('SELECT (current_date + 1)::text');
    assert.deepEqual((await getDiary(member, nextDate)).plan.items,
      [{ title: null, meal_slot: 'breakfast', notes: null, recipe: null }]);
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
