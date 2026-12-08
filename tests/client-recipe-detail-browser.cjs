// Exercises the allowlisted build with synthetic Auth, content and diary data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.RVA_PLAYWRIGHT_PATH || 'playwright');

const root = path.resolve(process.env.RVA_RECIPE_DIST || 'dist');
const origin = process.env.RVA_RECIPE_ORIGIN || 'http://127.0.0.1:3000';
const libraryPath = '/member/recipes/';
const appPath = '/member/app/';
const published = {
  id: '3f4cf201-1dfa-4c91-a132-525f1bd50501', title: 'Blueberry Oat Bowl',
  meal_type: 'breakfast', status: 'published', servings: 2, prep_minutes: 5, cook_minutes: 0,
  instructions: '1. Stir the oats.\n2. Spoon on the berries.', nutrition: { energy_kcal: 240, fiber_g: 0, vitamin_c_mg: 11 },
  recipe_ingredients: [
    { ingredient: 'Rolled oats', quantity: 1, unit: 'cup', note: null, sort_order: 1 },
    { ingredient: 'Blueberries', quantity: 0.5, unit: 'cup', note: 'Fresh or frozen', sort_order: 2 },
  ],
  can_log: true,
};
const sparse = {
  id: '3f4cf201-1dfa-4c91-a132-525f1bd50502', title: 'Mint Water',
  meal_type: 'beverage', status: 'published', servings: null, prep_minutes: null, cook_minutes: null,
  instructions: null, nutrition: {}, recipe_ingredients: [], can_log: false,
};
const draft = {
  id: '3f4cf201-1dfa-4c91-a132-525f1bd50503', title: 'Private Draft',
  meal_type: 'breakfast', status: 'draft', instructions: 'This must never render.',
};
const missing = '3f4cf201-1dfa-4c91-a132-525f1bd50504';
const catalog = [
  { nutrient_key: 'energy_kcal', name: 'Calories', unit: 'kcal', sort_order: 1, active: true },
  { nutrient_key: 'fiber_g', name: 'Fiber', unit: 'g', sort_order: 6, active: true },
  { nutrient_key: 'vitamin_c_mg', name: 'Vitamin C', unit: 'mg', sort_order: 37, active: true },
  { nutrient_key: 'protein_g', name: 'Protein', unit: 'g', sort_order: 3, active: true },
];
const mime = { '.css': 'text/css', '.js': 'text/javascript', '.html': 'text/html', '.png': 'image/png' };

function mockClient({ published, sparse, draft, catalog }) {
  const mode = new URLSearchParams(location.search).get('fixtureAccess');
  const state = window.recipeFixture = { reads: [], writes: [], entries: [] };
  const user = mode === 'signed-out' ? null : { id: 'fixture-account' };
  const session = user ? { user } : null;
  const recipes = [published, sparse, draft].filter(recipe => recipe.status === 'published');

  window.supabase = { createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user } }),
      getSession: async () => ({ data: { session } }),
      onAuthStateChange(callback) { state.authChanged = callback; return { data: { subscription: { unsubscribe() {} } } }; },
      async signOut() { state.authChanged?.('SIGNED_OUT', null); return { error: null }; },
    },
    async rpc(name, args = {}) {
      if (name === 'my_onboarding_context') return { data: { enrollments: [], agreements: [] } };
      if (name === 'get_my_client_recipes') {
        state.reads.push({ name, args });
        return { data: mode === 'denied' ? null : recipes.map(({ recipe_ingredients, ...recipe }) => recipe) };
      }
      if (name === 'get_my_client_recipe') {
        state.reads.push({ name, args });
        const recipe = mode === 'denied' ? null : recipes.find(row => row.id === args.p_recipe_id);
        return { data: recipe ? { ...recipe, nutrient_catalog: catalog } : null };
      }
      if (name === 'get_my_client_migration_access') return { data: mode === 'denied' ? null : { contact_id: 'fixture-contact' } };
      if (name === 'get_my_client_nutrition') return { data: {
        day: { date: args.p_log_date, items: state.entries, targets: [], totals: state.entries.length ? published.nutrition : {} },
        sources: { foods: [], recipes: [{ id: published.id, title: published.title, nutrition: published.nutrition }] },
        plan: null, trends: [],
      } };
      if (name === 'log_my_client_nutrition_item') {
        state.writes.push(args);
        state.entries.push({ id: 'fixture-entry', label: published.title, meal_slot: args.p_meal_slot,
          quantity: args.p_quantity, serving_quantity: 1, serving_unit: 'serving', nutrients: published.nutrition });
        return { data: 'fixture-entry' };
      }
      throw Error(`Unexpected RPC ${name}`);
    },
  }) };
}

(async () => {
  const fixtureURL = new URL(origin);
  assert.ok(fixtureURL.origin === origin && fixtureURL.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(fixtureURL.hostname),
    'Fixture origin must be loopback HTTP');
  const browser = await chromium.launch({ headless: true, executablePath: process.env.RVA_CHROMIUM_EXECUTABLE });
  let checks = 0;
  const equal = (actual, expected, message) => { assert.equal(actual, expected, message); checks++; };
  const match = (actual, expected, message) => { assert.match(actual, expected, message); checks++; };
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(7000);
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(mockClient, { published, sparse, draft, catalog });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.endsWith('/supabase.min.js')) {
        return route.fulfill({ status: 200, contentType: 'text/javascript', body: '/* client supplied by fixture */' });
      }
      if (url.origin !== origin) return route.abort();
      const file = path.join(root, url.pathname.endsWith('/') ? `${url.pathname}index.html` : url.pathname);
      if (!file.startsWith(`${root}${path.sep}`) || !fs.existsSync(file)) {
        return route.fulfill({ status: 404, body: 'Missing fixture asset' });
      }
      return route.fulfill({ status: 200, contentType: mime[path.extname(file)], path: file });
    });

    const open = (id, mode) => {
      const query = new URLSearchParams();
      if (id) query.set('recipe', id);
      if (mode) query.set('fixtureAccess', mode);
      return page.goto(`${origin}${libraryPath}${query.size ? `?${query}` : ''}`);
    };
    const title = page.locator('#rm-recipe-detail-title');
    const status = page.locator('#rm-recipe-detail-status');
    const detail = page.locator('#rm-recipe-detail-content');
    const dialog = page.getByRole('dialog');
    const list = page.locator('#rm-recipes-list');
    const publishedCard = list.getByText(published.title, { exact: true });
    const sparseCard = list.getByText(sparse.title, { exact: true });
    const waitForTitle = text => page.getByRole('dialog').getByRole('heading', { name: text, exact: true }).waitFor();
    const fixture = () => page.evaluate(() => window.recipeFixture);

    await page.goto(`${origin}${appPath}#more`);
    await page.getByRole('link', { name: 'Recipes', exact: true }).click();
    equal(new URL(page.url()).pathname, libraryPath);
    await publishedCard.waitFor();
    await open();
    await publishedCard.waitFor();
    equal(await sparseCard.isVisible(), true);
    equal(await list.getByText(draft.title, { exact: true }).count(), 0);
    const cardAction = name => list.getByRole('article').filter({ hasText: name })
      .getByRole('link', { name: 'Log to diary' });
    equal(await cardAction(published.title).isVisible(), true);
    equal(await cardAction(sparse.title).count(), 0);
    await page.getByRole('searchbox', { name: 'Search recipes' }).fill('mint');
    equal(await publishedCard.count(), 0);
    equal(await sparseCard.isVisible(), true);
    await page.getByRole('searchbox', { name: 'Search recipes' }).fill('');
    const filters = page.getByRole('group', { name: 'Filter recipes by meal type' });
    const breakfast = filters.getByRole('button', { name: 'Breakfast', exact: true });
    await breakfast.click();
    equal(await breakfast.getAttribute('aria-pressed'), 'true');
    equal(await filters.getByRole('button', { name: 'All', exact: true }).getAttribute('aria-pressed'), 'false');
    equal(await publishedCard.isVisible(), true);
    equal(await sparseCard.count(), 0);
    await list.getByRole('link', { name: `View recipe: ${published.title}` }).click();
    await waitForTitle(published.title);
    equal(new URL(page.url()).searchParams.get('recipe'), published.id);
    const recipe = await detail.innerText();
    match(recipe, /servings?\s*2|2\s*servings?/i);
    match(recipe, /prep(?: time)?\s*5|5\s*min(?:utes)?\s*prep/i);
    match(recipe, /cook(?: time)?\s*0|0\s*min(?:utes)?\s*cook/i);
    match(recipe, /1\s+cup\s+Rolled oats[\s\S]*0\.5\s+cup\s+Blueberries[\s\S]*Fresh or frozen/i);
    match(recipe, /Stir the oats\.[\s\S]*Spoon on the berries\./i);
    match(recipe, /Calories\s*240\s*kcal|240\s*kcal\s*Calories/i);
    match(recipe, /Fiber\s*0\s*g|0\s*g\s*Fiber/i);
    match(recipe, /Vitamin C\s*11\s*mg|11\s*mg\s*Vitamin C/i);
    equal(/Protein/i.test(recipe), false);
    await dialog.getByRole('checkbox', { name: /Rolled oats/ }).check();
    equal(await dialog.getByRole('checkbox', { name: /Rolled oats/ }).isChecked(), true);
    equal((await fixture()).reads.some(read => read.name === 'get_my_client_recipes'), true);
    equal((await fixture()).reads.some(read => read.name === 'get_my_client_recipe' && read.args.p_recipe_id === published.id), true);

    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 920 });
      equal(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1), true, `${width}px recipe layout`);
      equal(await dialog.evaluate(element => {
        const dock = document.querySelector('[data-client-dock]');
        const { x, y, width, height } = dock.querySelector('[data-destination="more"]').getBoundingClientRect();
        return element.getBoundingClientRect().bottom < dock.getBoundingClientRect().top &&
          dock.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      }), true, `${width}px recipe dock clearance and pointer access`);
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForURL(url => !url.searchParams.has('recipe'));
    equal(new URL(page.url()).searchParams.has('recipe'), false);
    equal(await publishedCard.isVisible(), true);
    equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), `View recipe: ${published.title}`);

    await open(published.id);
    await waitForTitle(published.title);
    await page.reload();
    await waitForTitle(published.title);
    equal(await title.textContent(), published.title);
    const diaryLink = dialog.getByRole('link', { name: /log|diary/i });
    await diaryLink.click();
    equal(new URL(page.url()).pathname, appPath);
    equal(new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('recipe'), published.id);
    const source = page.locator('[data-nutrition="source"]');
    await page.waitForFunction(() => document.querySelector('[data-nutrition="source"]')?.value?.startsWith('recipe:'));
    equal(await source.inputValue(), `recipe:${published.id}`);
    equal((await fixture()).writes.length, 0);
    const date = await page.locator('[data-nutrition="date"]').inputValue();
    const slot = await page.locator('[data-nutrition="slot"]').inputValue();
    await page.getByRole('button', { name: 'Add to Diary' }).click();
    await page.locator('[data-nutrition="diary-list"]').getByText(published.title, { exact: true }).waitFor();
    assert.deepEqual((await fixture()).writes, [{
      p_log_date: date, p_meal_slot: slot, p_source_type: 'recipe', p_source_id: published.id,
      p_quantity: 1, p_note: null,
    }]);
    checks++;

    await open(sparse.id);
    await waitForTitle(sparse.title);
    equal(await detail.getByRole('heading', { name: /ingredients|instructions|nutrition/i }).count(), 0);
    equal(/servings?|prep|cook|unavailable/i.test(await detail.innerText()), false);
    equal(await dialog.getByRole('link', { name: /log|diary/i }).count(), 0);

    const results = [];
    for (const id of [draft.id, missing]) {
      await open(id);
      await page.getByText('Recipe not found.', { exact: true }).waitFor();
      results.push([await title.innerText(), await status.innerText(), await detail.innerText()]);
      equal((await fixture()).reads.some(read => read.name === 'get_my_client_recipe' && read.args.p_recipe_id === id), true);
    }
    assert.deepEqual(results[0], results[1]);
    checks++;
    equal(await page.getByText(draft.title, { exact: true }).count(), 0);

    await open(published.id, 'signed-out');
    await page.getByRole('link', { name: 'Go to member sign-in' }).waitFor();
    equal((await fixture()).reads.length, 0);
    await open(published.id, 'denied');
    await page.getByText('The recipe library is unavailable for this account.', { exact: true }).waitFor();
    equal(await dialog.count(), 0);
    equal((await fixture()).reads.some(read => read.name === 'get_my_client_recipe'), false);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ checks: checks + 1, viewports: [320, 390, 768, 1440], hostedWrites: 0 }));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
