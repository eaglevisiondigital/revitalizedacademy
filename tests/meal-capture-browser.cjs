'use strict';
// Local-only integration: install Playwright and @electric-sql/pglite@0.6.3
// on NODE_PATH. Set MEAL_EVIDENCE_DIR for optional synthetic screenshots.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { nutritionDb } = require('./fixtures/nutrition-db.cjs');
const { createHandler } = require('../netlify/lib/member-food-lookup.cjs');
const apple = require('./fixtures/usda-foods.json').foods.find(f => f.fdcId === 1750340);
const root = process.env.RVA_MEAL_ASSET_ROOT || path.resolve(__dirname, '..');
const origin = 'https://member.example.invalid';
const contact = '00000000-0000-4000-8000-000000000001';
const supabaseUrl = 'https://fixture.supabase.co';
const date = '2026-12-15';
const out = process.env.MEAL_EVIDENCE_DIR;

// The hosted diary read RPC isn't in this fixture. Use its response shape over
// the rows written by the unmodified, authenticated SQL snapshot function.
async function readDay(db, day) {
  const { rows: items } = await db.query(`
    select custom_label as label, meal_slot, quantity::float, serving_quantity::float,
           serving_unit, nutrient_snapshot as nutrients, note
    from public.nutrition_diary_items where contact_id = auth.uid() and log_date = $1
    order by custom_label`, [day]);
  const { rows: targets } = await db.query('select nutrient_key, nutrient_key as name from nutrition_nutrient_catalog where active');
  const totals = {};
  for (const item of items) {
    for (const [key, amount] of Object.entries(item.nutrients)) totals[key] = (totals[key] || 0) + amount;
  }
  return { day: { date: day, items, targets, totals }, sources: { foods: [], recipes: [] }, trends: [] };
}

async function rpc(db, name, args) {
  if (name === 'get_my_nutrition_library') return {foods:[],recent:[]};
  if (name === 'get_my_client_nutrition_contact') return contact;
  if (name === 'get_my_client_nutrition') return readDay(db, args.p_log_date);
  if (name === 'get_my_meal_templates' || name === 'search_my_nutrition_foods') return [];
  assert.equal(name, 'log_my_client_nutrition_snapshot');
  return db.transaction(async tx => {
    await tx.exec('set local role authenticated');
    const result = await tx.query('select public.log_my_client_nutrition_snapshot($1,$2,$3,$4,$5,$6,$7,$8) as id',
      [args.p_request_id, args.p_log_date, args.p_meal_slot, args.p_label, args.p_quantity,
        JSON.stringify(args.p_nutrients), args.p_basis, args.p_note]);
    return result.rows[0].id;
  });
}

function providers(state) {
  return async (url, init) => {
    const { origin: host, pathname } = new URL(url);
    if (host === supabaseUrl) {
      assert.equal(init.headers.Authorization, 'Bearer synthetic-member');
      if (pathname.endsWith('/get_my_client_nutrition_contact')) return Response.json(contact);
      assert.ok(pathname.endsWith('/search_my_nutrition_foods'));
      return Response.json([]);
    }
    if (host === 'https://api.nal.usda.gov') {
      if (pathname.endsWith('/foods/search')) {
        return Response.json({ foods: /apple/i.test(JSON.parse(init.body).query) ? [apple] : [] });
      }
      assert.ok(pathname.endsWith('/foods'));
      return Response.json([apple]);
    }
    assert.equal(host, 'https://api.openai.com');
    state.calls.push(pathname);
    const transcript = 'Two hundred grams of lentil stew';
    if (pathname === '/v1/audio/transcriptions') {
      assert.ok(init.body.get('file').size > 0);
      return Response.json({ text: transcript });
    }
    assert.equal(pathname, '/v1/responses');
    const payload = JSON.parse(init.body);
    assert.equal(payload.store, false);
    const photo = init.body.includes('data:image/jpeg;base64,');
    const estimate = payload.text.format.name === 'unmatched_foods';
    if (!photo && !estimate) assert.ok(init.body.includes(transcript));
    if (estimate) assert.deepEqual(JSON.parse(payload.input[0].content[0].text), [{ index: 0, name: 'Lentil stew' }]);
    const result = estimate
      ? { estimates: [{ index: 0, energy_kcal: 95, protein_g: 6, carbohydrate_g: 14, fat_g: 2, fiber_g: 4 }] }
      : photo
        ? { label: 'Fresh apple', foods: [{ query: apple.description, grams: 120 }] }
        : { label: 'Lentil lunch', foods: [{ query: 'Lentil stew', grams: 200 }] };
    return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(result)}]}]});
  };
}

async function prepare(page, db, state) {
  const options = {
    env: key => ({ OPENAI_API_KEY: state.key, USDA_FDC_API_KEY: 'synthetic-fdc' })[key],
    project: () => ({ supabaseUrl, supabaseKey: 'synthetic-anon' }), request: providers(state),
  };
  const analyze = createHandler({ ...options, mealPhoto: true });
  const search = createHandler(options);
  await page.exposeFunction('fixtureRpc', async (name, args) => {
    const result = await rpc(db, name, args);
    if (state.loseReply && name === 'log_my_client_nutrition_snapshot') {
      state.loseReply = false;
      throw new Error('Synthetic connection loss after commit');
    }
    return result;
  });
  await page.addInitScript(id => {
    const user = { id };
    window.RVA_ENV = { supabaseUrl: location.origin, supabaseKey: 'synthetic-anon' };
    window.supabase = { createClient: () => ({
      auth: {
        getSession: async () => ({ data: { session: { user, access_token: 'synthetic-member' } } }),
        getUser: async () => ({ data: { user } }), onAuthStateChange() {},
      },
      rpc: async (name, args) => ({ data: await window.fixtureRpc(name, args) }),
    }) };
    const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.audioTracks = [];
    navigator.mediaDevices.getUserMedia = async constraints => {
      const stream = await capture(constraints);
      window.audioTracks.push(...stream.getAudioTracks());
      return stream;
    };
  }, contact);
  await page.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.hostname === 'cdn.jsdelivr.net' || ['/runtime-config.js', '/js/environment.js'].includes(url.pathname)) {
      return route.fulfill({ contentType: 'application/javascript', body: '' });
    }
    if (url.origin !== origin) return route.abort();
    const endpoint = url.pathname === '/.netlify/functions/meal-photo-analysis' ? analyze
      : url.pathname === '/.netlify/functions/member-food-lookup' ? search : null;
    if (endpoint) {
      const response = await endpoint(new Request(req.url(), {
        method: req.method(), headers: req.headers(), body: req.postDataBuffer(),
      }));
      const body = await response.text();
      assert.doesNotMatch(body, /synthetic-openai|synthetic-fdc/);
      return route.fulfill({ status: response.status, body, contentType: 'application/json' });
    }
    const asset = url.pathname.replace(/\/$/, '/index.html');
    if (!/^\/(member|assets|css)\/[\w/-]+\.(html|js|css|woff2|png)$/.test(asset)) return route.abort();
    const file = path.join(root, asset);
    return fs.existsSync(file) ? route.fulfill({ path: file }) : route.abort();
  });
  await page.goto(origin + '/member/nutrition/?date=' + date);
}

async function walkthrough(browser, db, width) {
  const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 1000 },
    permissions: ['microphone'], serviceWorkers: 'block' });
  page.setDefaultTimeout(15000);
  const state = { calls: [] };
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  await prepare(page, db, state);
  const el = name => page.locator(`[data-nutrition="${name}"]`);
  const review = el('meal-review');
  const diary = el('diary-list');
  const checkWidth = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  async function capture(locator, name) {
    await checkWidth();
    if (out) {
      await locator.evaluate(node => node.scrollIntoView({ block: 'start', behavior: 'instant' }));
      await locator.screenshot({ path: path.join(out, name + '-' + width + '.png') });
    }
  }

  // Both entry points must work without prompting for media when no key exists.
  for (const action of ['photo', 'record-meal']) {
    await el(action).click();
    await page.getByText(/not configured yet/i).first().waitFor();
  }
  assert.deepEqual(state.calls, []);
  assert.equal(await page.evaluate(() => audioTracks.length), 0);
  // Verify manual logging on the preceding day while analysis is disabled.
  await el('prev').click();
  await el('search').fill('apple');
  await el('search').press('Enter');
  await el('results').getByText(apple.description).click();
  assert.equal(await el('manual-label').inputValue(), apple.description);
  await el('log-form').locator('[type=submit]').click();
  await diary.getByText(apple.description).waitFor();
  assert.equal((await readDay(db, '2026-12-14')).day.items[0].nutrients.energy_kcal, 58.20306);
  assert.deepEqual(state.calls, []);

  state.key = 'synthetic-openai';
  await page.reload();
  await el('photo').click();
  await el('choose').waitFor();
  const jpeg = await page.evaluate(() => document.createElement('canvas').toDataURL('image/jpeg').split(',')[1]);
  await page.locator('[data-photo="origin"]').selectOption('home');
  await page.locator('[data-photo="preparation"]').fill('Raw');
  await el('photo-file').setInputFiles({ name: 'test.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') });
  await el('analyze').click();
  await review.waitFor();
  assert.match(await review.innerText(), /USDA/);
  assert.equal(await review.locator('[name=grams]').inputValue(), '120');
  await review.locator('[name=grams]').fill('150');
  await review.locator('[name=slot]').selectOption('breakfast');
  await capture(review, 'photo-review');
  assert.equal((await readDay(db, date)).day.items.length, 0);
  await review.locator('button[type=submit]').click();
  await diary.getByText(apple.description).waitFor();

  await el('record-meal').click();
  await el('mic').click();
  await page.waitForFunction(() => audioTracks.some(track => track.readyState === 'live'));
  await page.waitForTimeout(500); // collect actual Opus frames from Chromium's fake microphone
  await el('mic').click();
  await page.waitForFunction(() => audioTracks.every(track => track.readyState === 'ended'));
  await el('analyze').click();
  await review.waitFor();
  assert.match(await review.innerText(), /estimate/i);
  await review.locator('[name=name]').fill('Lentil stew with herbs');
  await review.locator('[name=slot]').selectOption('lunch');
  await capture(review, 'voice-review');
  assert.equal((await readDay(db, date)).day.items.length, 1);
  state.loseReply = width === 390;
  await review.locator('button[type=submit]').click();
  if (width === 390) {
    await review.getByRole('button', { name: 'Retry save' }).waitFor();
    assert.equal((await readDay(db, date)).day.items.length, 2);
    await review.getByRole('button', { name: 'Retry save' }).click();
  }
  await diary.getByText('Lentil stew with herbs').waitFor();

  await page.reload();
  await diary.getByText('Lentil stew with herbs').waitFor();
  assert.match(await diary.innerText(), /Photo/);
  assert.match(await diary.innerText(), /Voice/);
  await capture(diary, 'diary');
  const { items } = (await readDay(db, date)).day;
  assert.deepEqual(items.map(row => [row.label, row.meal_slot, row.quantity, row.nutrients.energy_kcal]), [
    [apple.description, 'breakfast', 1.5, 87.30459], // USDA 58.20306 kcal/100 g, from the matched record
    ['Lentil stew with herbs', 'lunch', 2, 190],
  ]);
  assert.match(items[0].note, /^Photo.*1750340.*Raw/);
  assert.match(items[1].note, /^Voice/);
  assert.deepEqual(state.calls, ['/v1/responses', '/v1/audio/transcriptions', '/v1/responses', '/v1/responses']);
  assert.deepEqual(errors, []);
  console.log(width, 'px diary after reload\n' + await diary.innerText());
  await page.close();
}

test('member photo and recorded voice proposals save to the SQL diary only after review', async t => {
  const db = await nutritionDb();
  t.after(() => db.close());
  await db.exec("insert into nutrition_nutrient_catalog(nutrient_key) values ('carbohydrate_g'),('fat_g'),('fiber_g')");
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  t.after(() => browser.close());
  for (const width of [390, 1440]) {
    await db.exec('truncate nutrition_diary_items');
    await walkthrough(browser, db, width);
  }
});
