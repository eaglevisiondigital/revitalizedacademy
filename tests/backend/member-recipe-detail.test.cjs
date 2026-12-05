const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Run npm run test:backend with a disposable loopback database');
}

const db = new Client();
const query = (sql, params = []) => db.query(sql, params);
const scalar = result => Object.values(result.rows[0])[0];
const value = async (sql, params) => scalar(await query(sql, params));

async function act(userId, sql, params = [], role = 'authenticated') {
  await query('SAVEPOINT recipe_actor');
  try {
    await query(`SET LOCAL ROLE ${role}`);
    await query(
      "SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true)",
      [userId || '', role]
    );
    return await query(sql, params);
  } finally {
    await query('ROLLBACK TO SAVEPOINT recipe_actor');
    await query('RELEASE SAVEPOINT recipe_actor');
  }
}

async function createClient() {
  const userId = randomUUID();
  await query('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [
    userId, `recipe-detail-${userId}@example.invalid`,
  ]);
  const contactId = await value('SELECT contact_id FROM public.profiles WHERE user_id = $1', [userId]);
  const membershipId = await value(`
    INSERT INTO public.client_memberships (primary_contact_id, program_code, status)
    VALUES ($1, 'holistic-foundations', 'active') RETURNING id`, [contactId]);
  await query(`
    INSERT INTO public.client_access (contact_id, membership_id, user_id, status, needs_onboarding_claim)
    VALUES ($1, $2, $3, 'active', false) ON CONFLICT (contact_id) DO UPDATE
    SET membership_id = excluded.membership_id, user_id = excluded.user_id,
        status = 'active', needs_onboarding_claim = false`, [contactId, membershipId, userId]);
  await query("INSERT INTO public.contact_tags (contact_id, tag) VALUES ($1, 'client')", [contactId]);
  return { userId, contactId };
}

async function createRecipe(methodologyStatus, recipeStatus, title) {
  const methodologyId = await value(`
    INSERT INTO public.nutrition_methodologies (methodology_key, name, status)
    VALUES ($1, 'Synthetic methodology', $2) RETURNING id`, [randomUUID(), methodologyStatus]);
  return value(`
    INSERT INTO public.recipes
      (methodology_id, status, title, meal_type, servings, prep_minutes, cook_minutes, instructions, nutrition)
    VALUES ($1, $2, $3, 'breakfast', 2, 0, 15, E'Mix.\\nBake.', '{"energy_kcal":80,"protein_g":0}')
    RETURNING id`, [methodologyId, recipeStatus, title]);
}

before(() => db.connect());
after(() => db.end());
beforeEach(() => query('BEGIN'));
afterEach(() => query('ROLLBACK'));

const getRecipes = async userId => scalar(await act(userId, 'SELECT public.get_my_client_recipes()'));
const getRecipe = async (userId, id) => scalar(await act(userId, 'SELECT public.get_my_client_recipe($1)', [id]));
const logRecipe = async (userId, recipeId) => scalar(await act(userId, `
  SELECT public.log_my_client_nutrition_item(current_date, 'breakfast', 'recipe', $1, 1)`, [recipeId]));

test('direct recipe and ingredient reads still require paid access for a migration-only client', async () => {
  const { userId, contactId } = await createClient();
  const published = await createRecipe('published', 'published', 'Published recipe');
  const draft = await createRecipe('published', 'draft', 'Draft recipe');
  const missing = randomUUID();
  await query(`
    INSERT INTO public.recipe_ingredients (recipe_id, ingredient)
    VALUES ($1, 'Published ingredient'), ($2, 'Draft ingredient')`, [published, draft]);

  assert.equal(
    scalar(await act(userId, "SELECT public.get_my_client_migration_access()->>'contact_id'")),
    contactId
  );
  assert.equal(scalar(await act(userId, 'SELECT public.member_paid_access_allowed()')), false);
  const readRecipe = id => act(userId, 'SELECT id FROM public.recipes WHERE id = $1', [id]);
  const readIngredients = id => act(userId, 'SELECT ingredient FROM public.recipe_ingredients WHERE recipe_id = $1', [id]);
  assert.deepEqual((await readRecipe(published)).rows, []);
  assert.deepEqual((await readIngredients(published)).rows, []);
  assert.deepEqual((await readRecipe(draft)).rows, (await readRecipe(missing)).rows);
  assert.deepEqual((await readIngredients(draft)).rows, (await readIngredients(missing)).rows);
});

test('the member library lists published recipes and serves full detail while drafts and missing IDs both return null', async () => {
  const { userId } = await createClient();
  const published = await createRecipe('published', 'published', 'Published recipe');
  const first = await createRecipe('published', 'published', 'A second published recipe');
  const draft = await createRecipe('published', 'draft', 'Draft recipe');
  const archived = await createRecipe('published', 'archived', 'Archived recipe');
  await query(`
    INSERT INTO public.recipe_ingredients (recipe_id, ingredient, quantity, unit, note, sort_order)
    VALUES ($1, 'Ground oats', 0.5, 'cup', 'Sifted', 20),
           ($1, 'Sea salt', NULL, NULL, NULL, 10),
           ($2, 'Draft ingredient', 1, 'cup', NULL, 10)`, [published, draft]);

  const rows = await getRecipes(userId);
  assert.deepEqual(rows.map(row => row.id), [first, published]);
  assert(rows.every(row => row.can_log && !Object.hasOwn(row, 'recipe_ingredients')));

  const detail = await getRecipe(userId, published);
  const { recipe_ingredients: ingredients, nutrient_catalog: nutrients, ...summary } = detail;
  assert.deepEqual(summary, rows[1]);
  assert.deepEqual(
    [detail.title, detail.instructions, detail.servings, detail.prep_minutes, detail.cook_minutes],
    ['Published recipe', 'Mix.\nBake.', 2, 0, 15]
  );
  assert.deepEqual(detail.nutrition, { energy_kcal: 80, protein_g: 0 });
  assert.deepEqual(
    ingredients.map(({ id, ...ingredient }) => ingredient),
    [
      { ingredient: 'Sea salt', quantity: null, unit: null, note: null, sort_order: 10 },
      { ingredient: 'Ground oats', quantity: 0.5, unit: 'cup', note: 'Sifted', sort_order: 20 },
    ]
  );
  assert.deepEqual(nutrients.map(row => [row.nutrient_key, row.unit]), [
    ['energy_kcal', 'kcal'], ['protein_g', 'g'],
  ]);
  assert.deepEqual((await getRecipe(userId, first)).recipe_ingredients, []);
  const missing = await getRecipe(userId, randomUUID());
  assert.equal(missing, null);
  assert.equal(await getRecipe(userId, draft), missing);
  assert.equal(await getRecipe(userId, archived), missing);
});

test('a recipe under a draft methodology can be read but remains unavailable in the existing diary writer', async () => {
  const { userId } = await createClient();
  const eligible = await createRecipe('published', 'published', 'Eligible recipe');
  const draftParent = await createRecipe('draft', 'published', 'Draft methodology recipe');
  const draft = await createRecipe('published', 'draft', 'Draft recipe');

  const rows = await getRecipes(userId);
  assert.deepEqual(rows.map(row => [row.id, row.can_log]), [[draftParent, false], [eligible, true]]);
  assert.equal((await getRecipe(userId, draftParent)).can_log, false);
  assert.equal((await getRecipe(userId, eligible)).can_log, true);
  const diary = scalar(await act(userId, 'SELECT public.get_my_client_nutrition(current_date)'));
  assert.deepEqual(diary.sources.recipes.map(row => row.id), [eligible]);
  assert.match(await logRecipe(userId, eligible), /^[0-9a-f-]{36}$/);
  for (const id of [draftParent, draft, randomUUID()]) {
    await assert.rejects(logRecipe(userId, id), { code: '22023', message: 'Nutrition source is unavailable' });
  }
});

test('the recipe RPCs deny anonymous, untagged, unclaimed and inactive callers', async () => {
  const { userId, contactId } = await createClient();
  const published = await createRecipe('published', 'published', 'Published recipe');
  assert.equal((await getRecipe(userId, published)).id, published);
  await assert.rejects(act(null, 'SELECT public.get_my_client_recipes()', [], 'anon'), { code: '42501' });
  await assert.rejects(act(null, 'SELECT public.get_my_client_recipe($1)', [published], 'anon'), { code: '42501' });

  await query("DELETE FROM public.contact_tags WHERE contact_id = $1 AND tag = 'client'", [contactId]);
  assert.equal(await getRecipes(userId), null);
  assert.equal(await getRecipe(userId, published), null);

  await query("INSERT INTO public.contact_tags (contact_id, tag) VALUES ($1, 'client')", [contactId]);
  await query('UPDATE public.client_access SET needs_onboarding_claim = true WHERE contact_id = $1', [contactId]);
  assert.equal(await getRecipes(userId), null);
  assert.equal(await getRecipe(userId, published), null);

  await query(
    "UPDATE public.client_access SET status = 'inactive', needs_onboarding_claim = false WHERE contact_id = $1", [contactId]
  );
  assert.equal(await getRecipes(userId), null);
  assert.equal(await getRecipe(userId, published), null);
});
