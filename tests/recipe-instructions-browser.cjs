'use strict';
// Offline Chromium proof. Only the allowlisted recipe pages and builder assets
// are intercepted. The database is private to this process and discarded.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, mkdirSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite');
const { chromium } = require(process.env.RVA_PLAYWRIGHT_PATH || 'playwright');
const { installBetaFixture } = require('./helpers/beta-core-fixture.cjs');

const origin = 'https://founder-b5.test';
const receipt = require('../docs/engineering/justyn-basecamp/proof/recipes.json');
const id = '68141214-0000-4000-8000-000000000101';
const title = 'Raw Tomato Soup';
// Transcribed from the existing 02-raw-tomato-soup-page.png receipt.
const method = '1. Combine all ingredients in a blender. Blend very well till soup is slightly warm.\n' +
  '2. Serve with desired protein and added spice. Enjoy!';
const ingredients = [
  'salt', 'coconut milk beverage 2.95 tbsp', 'parsley 1 tbsp', 'coriander 1 tbsp',
  'red pepper 1', 'chili powder', 'lemon juice 2.5', 'garlic 1 clove', 'basil 1 tbsp',
  'tomatoes 2 cup', 'nutritional yeast 0.75 tbsp', 'olive oil 2 tbsp'
].map((ingredient, i) => ({ ingredient, sort_order: i + 1, recipe_id: id }));
const nutrition = { energy_kcal: 244.6, carbohydrate_g: 17.1, fat_g: 14.5 };
const allowed = new Set([
  'member/recipes/index.html', 'member/recipes/detail/index.html', 'member/recipes/shell.css',
  'member/navigation/member-dock.css', 'member/navigation/member-dock.js', 'member/recipe-photography.js',
  'member/member-recipes.js', 'member/member-recipes.css', 'js/environment.js',
  'assets/fonts/noto-sans/noto-sans-latin-wght-normal.woff2',
]);
const types = { css: 'text/css', html: 'text/html', js: 'text/javascript', woff2: 'font/woff2' };

async function memberPreview(page, asset, recipe) {
  await page.route('**/*', route => {
    const { origin: host, pathname } = new URL(route.request().url());
    if (host === 'https://cdn.jsdelivr.net' && pathname.includes('@supabase/supabase-js')) {
      return route.fulfill({ contentType: types.js, body: '/* synthetic session installed locally */' });
    }
    if (host !== origin) return route.abort();
    if (pathname === '/runtime-config.js') {
      const cfg = { environment: 'local', appOrigin: origin, supabaseUrl: origin,
        supabaseKey: 'sb_publishable_fixture_only', paymentMode: 'synthetic' };
      return route.fulfill({ contentType: types.js, body: 'window.RVA_PUBLIC_CONFIG=' + JSON.stringify(cfg) });
    }
    const file = pathname.slice(1).replace(/\/$/, '/index.html');
    if (!allowed.has(file)) return route.abort();
    return route.fulfill({ contentType: types[file.split('.').pop()], body: asset(file) });
  });
  await page.addInitScript(row => {
    window.supabase = { createClient: () => ({
      auth: { getUser: async () => ({ data: { user: { id: 'recipe-test-member' } } }), onAuthStateChange() {} },
      async rpc(name, args) {
        if (name === 'get_my_client_recipes') return { data: [{ id: row.id, title: row.title }] };
        if (name === 'get_my_client_recipe' && args?.p_recipe_id === row.id) return { data: row };
        throw Error('Unexpected recipe request');
      },
    }) };
  }, recipe);
}

async function staffPreview(page, asset, row) {
  await page.route('**/*', route => route.abort());
  await page.setContent('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><body></body></html>');
  for (const css of ['portal', 'portal-programs', 'portal-food-database', 'portal-shell', 'portal-polish']) {
    await page.addStyleTag({ content: asset('portal/' + css + '.css').toString() });
  }
  await page.addScriptTag({ content: 'window.fixture = (' + installBetaFixture + ')(window)' });
  await page.evaluate(recipe => {
    fixture.state.tables.recipes = [recipe];
    fixture.state.tables.recipe_ingredients = recipe.recipe_ingredients;
  }, row);
  await page.addScriptTag({ content: asset('portal/portal-recipe-builder.js').toString() });
  await page.evaluate(id => RA_RECIPE_BUILDER.open({ id }), row.id);
  assert.equal(await page.locator('#recipe-builder-title').innerText(), title);
}

test('Raw Tomato Soup recovery and display at 390 and desktop', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const browser = await chromium.launch({ executablePath: process.env.RVA_CHROMIUM_EXECUTABLE });
  t.after(() => browser.close());
  const expected = receipt.checks.find(item => item.title === title).sha256;
  assert.equal(createHash('sha256').update(method).digest('hex'), expected);
  await db.exec(`
    create schema private;
    create role anon; create role authenticated; create role service_role;
    create table public.recipes(id uuid primary key, title text, status text, instructions text,
      nutrition_calculation_meta jsonb, updated_at timestamptz);
  `);
  const snapshot = { cronometer_import: { source_id: '101',
    previous_record: { instructions: method, ingredients: [{ recipe_id: id }] } } };
  await db.query("insert into recipes values ($1,$2,'published',null,$3,now())",
    [id, title, JSON.stringify(snapshot)]);
  const screenshots = process.env.RVA_RECIPE_SHOTS;
  if (screenshots) mkdirSync(screenshots, { recursive: true });
  for (const phase of ['before', 'after']) {
    const before = phase === 'before';
    const asset = file => before ? execFileSync('git', ['show', '48d0a0d:' + file]) : readFileSync(file);
    if (!before) await db.exec(readFileSync('supabase/migrations/20261214201137_preserve_recipe_instructions.sql', 'utf8'));
    const record = (await db.query("select id,title,instructions from recipes where status='published'")).rows[0];
    assert.equal(record.instructions, before ? null : method);
    const recipe = { ...record, recipe_ingredients: ingredients, servings: 2, nutrition };
    for (const width of [390, 1440]) {
      const viewport = { width, height: width === 390 ? 844 : 1000 };
      const page = await browser.newPage({ viewport });
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      async function capture(surface) {
        await page.evaluate(() => document.fonts.ready);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        if (screenshots) await page.screenshot({ path: screenshots + '/' + surface + '-' + phase + '-' + width + '.png' });
      }
      await memberPreview(page, asset, recipe);
      await page.goto(origin + '/member/recipes/');
      const link = page.getByRole('link', { name: 'View recipe: ' + title });
      const detail = await link.getAttribute('href');
      await link.click();
      for (const view of ['dialog', 'detail']) {
        if (view === 'detail') await page.goto(origin + detail);
        await page.getByRole('heading', { name: 'Nutrition' }).waitFor();
        assert.equal(await page.getByRole('checkbox').count(), ingredients.length);
        const heading = page.getByRole('heading', { name: 'Instructions' });
        const jump = page.getByRole('button', { name: 'Jump to instructions' });
        assert.equal(await heading.count(), before ? 0 : 1);
        assert.equal(await jump.count(), !before && width === 390 ? 1 : 0);
        if (!before) {
          if (width === 390) {
            await capture(view + '-top');
            await jump.press('Enter');
            assert.ok(await heading.evaluate(h => document.activeElement === h));
          }
          const steps = page.locator('#rm-recipe-detail-content ol li');
          const saved = (await steps.allTextContents()).map((line, i) => (i + 1) + '. ' + line).join('\n');
          assert.equal(createHash('sha256').update(saved).digest('hex'), expected);
          assert.ok(await steps.last().evaluate(li => {
            const r = li.getBoundingClientRect();
            return r.top >= 0 && r.bottom < document.querySelector('.rva-client-nav').getBoundingClientRect().top &&
              document.elementFromPoint(r.x + 2, r.y + 2) === li;
          }));
        }
        await capture(view);
      }
      assert.deepEqual(errors, []);
      await page.close();
      // Keep the method present in BOTH builder runs to isolate the display defect.
      const staff = await browser.newPage({ viewport });
      staff.on('pageerror', error => errors.push(error.message));
      await staffPreview(staff, asset, { ...recipe, instructions: method });
      assert.equal((await staff.locator('.recipe-builder-dialog').innerText()).includes(method), !before);
      assert.ok(await staff.locator('.recipe-builder-dialog').evaluate(el => el.scrollWidth <= el.clientWidth));
      if (screenshots) await staff.screenshot({ path: screenshots + '/builder-' + phase + '-' + width + '.png' });
      assert.deepEqual(errors, []);
      await staff.close();
    }
  }
});
