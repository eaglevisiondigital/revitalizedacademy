'use strict';
// Run with Playwright, @electric-sql/pglite and a local Chromium executable.
// No upstream services. Only the SDK session, diary shell and unrelated searches
// are fixtures. All four private library operations run the repository SQL.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { chromium } = require(process.env.RVA_PLAYWRIGHT_PATH || 'playwright');
const { nutritionDb } = require('../fixtures/nutrition-db.cjs');
const memberEdit = require('./member-edit.cjs');

const root = path.resolve(__dirname, '../..');
const origin = 'https://nutrition.local.invalid';
const member = '00000000-0000-4000-8000-000000000001';
const rpcPath = '/rest/v1/rpc/';
const sql = {
  get_my_nutrition_library: [],
  save_my_personal_food: ['p_request_id', 'p_food'],
  update_my_personal_recipe: ['p_id', 'p_food', 'p_expected'],
  delete_my_personal_food: ['p_id'],
  get_my_meal_templates: [],
};

async function call(db, name, args, targets) {
  switch (name) {
    case 'get_my_client_nutrition_contact': return member;
    case 'get_my_client_nutrition':
      return { day: { date: args.p_log_date, items: [], totals: {}, targets },
        sources: { foods: [], recipes: [] }, trends: [] };
    case 'get_my_diary_highlights':
    case 'search_my_nutrition_foods': return [];
  }
  assert(Object.hasOwn(sql, name), 'Unexpected local RPC ' + name);
  assert.deepEqual(Object.keys(args).sort(), [...sql[name]].sort());
  const values = sql[name].map(key => args[key]);
  const params = values.map((_, i) => '$' + (i + 1)).join(',');
  return db.transaction(async tx => {
    await tx.exec('set local role authenticated');
    await tx.query("select set_config('app.user_id', $1, true)", [member]);
    const { rows } = await tx.query(`select public.${name}(${params}) as result`, values);
    return rows[0].result;
  });
}

test('LOCAL member can reopen, edit and reload one private supplement recipe in Chromium and PGlite', async t => {
  const dir = process.env.RVA_LOCAL_RECIPE_EVIDENCE || fs.mkdtempSync(path.join(os.tmpdir(), 'rva-local-recipe-'));
  fs.mkdirSync(dir, { recursive: true });
  const db = await nutritionDb({ fullCatalog: true });
  t.after(() => db.close());
  for (const file of ['20261216001540_member_personal_foods.sql', '20270101011648_member_recipe_edit.sql']) {
    await db.exec(fs.readFileSync(path.join(root, 'supabase/environment-migrations/client-nutrition', file), 'utf8'));
  }
  const { rows: targets } = await db.query(
    'select nutrient_key, name, category, unit from public.nutrition_nutrient_catalog where active order by sort_order');
  assert.equal(targets.length, 101);
  const browser = await chromium.launch({
    executablePath: process.env.RVA_CHROMIUM_PATH || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', locale: 'en-US' });
  const errors = [];
  page.setDefaultTimeout(12000);
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(({ member, rpcPath }) => {
    const user = { id: member, email: 'fixture@example.invalid' };
    window.RVA_ENV = { environment: 'local', appOrigin: location.origin, supabaseUrl: location.origin,
      paymentMode: 'synthetic', supabaseKey: 'fixture' };
    window.supabase = { createClient: () => ({
      auth: {
        getUser: async () => ({ data: { user } }),
        getSession: async () => ({ data: { session: { user, access_token: 'fixture' } } }),
        onAuthStateChange() {},
      },
      rpc: async (name, args = {}) => {
        const response = await fetch(rpcPath + name, { method: 'POST', body: JSON.stringify(args) });
        return response.ok ? { data: await response.json() } : { error: await response.json() };
      },
    }) };
  }, { member, rpcPath });

  // Every request is fulfilled in memory or aborted. No target uses a hosted project.
  await page.context().route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname === 'cdn.jsdelivr.net' || ['/runtime-config.js', '/js/environment.js'].includes(url.pathname)) {
      return route.fulfill({ contentType: 'application/javascript', body: '' });
    }
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith(rpcPath)) {
      try {
        assert.equal(request.method(), 'POST');
        const args = JSON.parse(request.postData());
        const json = await call(db, url.pathname.slice(rpcPath.length), args, targets);
        return route.fulfill({ json });
      } catch (error) {
        errors.push(error.message);
        console.error('Local SQL failed', url.pathname, error.message);
        return route.fulfill({ status: 400, json: { code: error.code, message: error.message } });
      }
    }
    if (url.pathname === '/.netlify/functions/member-food-lookup') return route.fulfill({ json: { foods: [] } });
    if (url.pathname === '/.netlify/functions/meal-photo-analysis') return route.fulfill({ json: { available: false } });
    const asset = url.pathname.replace(/\/$/, '/index.html');
    if (!/^\/(member|assets|css|js)\/[\w/-]+\.(html|js|css|woff2|png|svg)$/.test(asset) &&
        asset !== '/data/supplements.json') return route.abort();
    const file = path.join(root, asset);
    return fs.existsSync(file) ? route.fulfill({ path: file }) : route.abort();
  });
  await page.goto(origin + '/member/nutrition/?date=2026-12-29');
  const result = await memberEdit(page, { origin }, dir);
  assert(result.verified && result.cleaned);
  assert.deepEqual(errors, []);
  const counts = await db.query(`select
    (select count(*)::int from private.member_personal_foods) as foods,
    (select count(*)::int from public.nutrition_diary_items) as diary`);
  assert.deepEqual(counts.rows[0], { foods: 0, diary: 0 });
  console.log('LOCAL evidence written to ' + dir);
});
