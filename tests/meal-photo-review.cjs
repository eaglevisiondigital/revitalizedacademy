'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { createHandler } = require('../netlify/lib/member-food-lookup.cjs');
const apple = require('./fixtures/usda-foods.json').foods.find(row => row.fdcId === 1750340);
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const date = '2026-12-15';

// Mount the real member page and Function. Only the browser image decoder,
// external providers, auth and persistence are fixtures. No network or real keys.
async function fixture(t, { configured = true, rows = [], proposals, loseReply } = {}) {
  const dom = new JSDOM(read('member/nutrition/index.html'), {
    url: 'https://example.invalid/member/nutrition/?date=' + date, runScripts: 'outside-only',
  });
  t.after(() => dom.window.close());
  const w = dom.window;
  w.HTMLElement.prototype.scrollIntoView = () => {};
  const contact = '00000000-0000-4000-8000-000000000001';
  const calls = [], writes = [];
  let onAuth;
  const auth = {
    getUser: async () => ({ data: { user: { id: contact } } }),
    getSession: async () => ({ data: { session: { user: { id: contact }, access_token: 'fixture-member' } } }),
    onAuthStateChange(callback) { onAuth = callback; },
  };
  const client = { auth, async rpc(name, params) {
    if (name === 'get_my_client_nutrition_contact') return { data: contact };
    if (name === 'get_my_meal_templates') return { data: [] };
    if (name === 'get_my_client_nutrition') {
      const items = rows.filter(r => r.date === params.p_log_date);
      return { data: { day: { date: params.p_log_date, items, targets: ['energy_kcal','protein_g','carbohydrate_g','fat_g','fiber_g','water_g'].map(
          nutrient_key => ({ nutrient_key, name: nutrient_key })), totals: items[0]?.nutrients || {} },
        sources: { foods: [], recipes: [] }, trends: [] } };
    }
    assert.equal(name, 'log_my_client_nutrition_snapshot');
    writes.push(params);
    if (!rows.some(row => row.id === params.p_request_id)) {
      rows.push({ id: params.p_request_id, date: params.p_log_date, label: params.p_label,
        quantity: params.p_quantity, serving_quantity: 100, serving_unit: 'g', meal_slot: params.p_meal_slot,
        nutrients: Object.fromEntries(Object.entries(params.p_nutrients).map(([key, n]) =>
          [key, n * params.p_quantity])), note: params.p_note });
      if (rows.length === loseReply) throw new Error('Synthetic loss after save');
    }
    return { data: params.p_request_id };
  } };
  const handler = createHandler({
    mealPhoto: true,
    env: key => ({ OPENAI_API_KEY: configured ? 'fixture-ai' : undefined, USDA_FDC_API_KEY: 'fixture-usda' })[key],
    project: () => ({ supabaseUrl: 'https://fixture.supabase.co', supabaseKey: 'fixture-anon' }),
    async request(url, init) {
      const { hostname, pathname } = new URL(url);
      if (hostname === 'fixture.supabase.co') {
        assert.equal(init.headers.Authorization, 'Bearer fixture-member');
        if (pathname.endsWith('/search_my_nutrition_foods')) return Response.json([]);
        return Response.json(contact);
      }
      if (hostname === 'api.openai.com') {
        const text = JSON.stringify({ label: 'Apple', foods: [{ query: 'apple', grams: 150 }] });
        return Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }] });
      }
      assert.equal(hostname, 'api.nal.usda.gov');
      return Response.json(pathname.endsWith('/search') ? { foods: [apple] } : [apple]);
    },
  });
  w.fetch = async (url, init) => {
    assert.equal(url, '/.netlify/functions/meal-photo-analysis');
    const payload = JSON.parse(init.body);
    calls.push(payload);
    if (payload.image && proposals) return Response.json(proposals);
    return handler(new Request(new URL(url, w.location.href), { ...init, signal: undefined }));
  };
  w.createImageBitmap = async file => {
    if (file.name === 'broken.jpg') throw new Error('Decoding failed');
    return { width: 2400, height: 1200, close() {} };
  };
  w.HTMLCanvasElement.prototype.getContext = () => ({ fillRect() {}, drawImage() {} });
  w.HTMLCanvasElement.prototype.toDataURL = function () {
    assert.equal(this.width, 1200);
    return 'data:image/jpeg;base64,/9j/AAAA';
  };
  w.RVA_ENV = { supabaseUrl: 'https://fixture.supabase.co', supabaseKey: 'fixture-anon' };
  w.supabase = { createClient: () => client };
  for (const script of w.document.scripts) {
    const src = new URL(script.src).pathname;
    if (['/member/client-meal-photo.js', '/member/nutrition/diary.js', '/member/nutrition/nutrition.js'].includes(src)) {
      w.eval(read(src));
    }
  }
  await tick();
  const photo = name => w.document.querySelector('[data-photo="' + name + '"]');
  const diary = name => w.document.querySelector('[data-nutrition="' + name + '"]');
  const open = async (kind = 'photo') => {
    diary(kind).click();
    await tick();
  };
  const submit = async (name = 'meal.jpg') => {
    const files = name ? [new w.File(['fixture'], name, { type: 'image/jpeg' })] : [];
    Object.defineProperty(diary('photo-file'), 'files', { configurable: true, value: files });
    diary('photo-file').dispatchEvent(new w.Event('change'));
    photo('origin').value = 'home';
    photo('preparation').value = 'Baked, no oil';
    photo('note').value = 'Cinnamon';
    await tick();
    diary('analyze').click();
    await tick();
  };
  const change = (input, value) => {
    input.value = value;
    input.dispatchEvent(new w.Event('input', { bubbles: true }));
  };
  return { w, auth, calls, change, diary, open, photo, rows, submit, writes, signOut: () => onAuth('SIGNED_OUT', null) };
}

test('missing OpenAI configuration leaves search and manual logging usable without uploading', async t => {
  const { open, diary, calls } = await fixture(t, { configured: false });
  assert.equal(calls.length, 0);
  for (const method of ['photo', 'record-meal']) {
    await open(method);
    assert.match(diary('capture-status').textContent, /not configured yet/i);
    assert.equal(diary('media').hidden, true);
  }
  assert.equal(diary('search').disabled, false);
  diary('manual').click();
  assert.equal(diary('manual-label').disabled, false);
  assert.deepEqual(calls, [{ action: 'availability' }, { action: 'availability' }]);
});

test('absent and unreadable photos are rejected before uploading', async t => {
  const { open, submit, calls, diary, rows } = await fixture(t);
  await open();
  for (const name of [null, 'broken.jpg']) {
    await submit(name);
    assert.match(diary('capture-status').textContent, /JPEG, PNG or WebP/);
    assert.equal(diary('meal-review').hidden, true);
    assert.equal(diary('analyze').disabled, true);
  }
  assert.equal(calls.length, 1);
  assert.equal(rows.length, 0);
});

test('review and edits precede explicit diary confirmation and survive reload', async t => {
  const { open, submit, change, diary, photo, calls, writes, rows } = await fixture(t);
  await open();
  assert.equal(photo('origin').value, 'unknown');
  await submit();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], { image: '/9j/AAAA', origin: 'home', preparation: 'Baked, no oil', note: 'Cinnamon' });
  const review = diary('meal-review');
  assert.equal(review.hidden, false, diary('capture-status').textContent);
  assert.match(diary('proposals').textContent, /USDA FoodData Central #1750340/);
  assert.match(photo('totals').textContent, /87\.3 kcal/);
  assert.equal(writes.length, 0);
  const grams = review.querySelector('[name=grams]');
  assert.equal(grams.value, '150');
  change(grams, '100');
  assert.match(photo('totals').textContent, /58\.2 kcal/);
  change(grams, '150');
  change(photo('label'), 'Apple dessert');
  change(review.querySelector('[name=name]'), 'Baked apple');
  photo('slot').value = 'snack';
  const save = review.querySelector('[type=submit]');
  save.click();
  save.click();
  await tick();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].p_log_date, date);
  assert.equal(writes[0].p_basis, '100g');
  assert.equal(writes[0].p_quantity, 1.5);
  assert.equal(writes[0].p_nutrients.energy_kcal, 58.20306);
  assert.doesNotMatch(JSON.stringify(writes[0]), /\/9j\/|fixture-member/);
  const reloaded = await fixture(t, { rows });
  const listing = reloaded.diary('diary-list').textContent;
  assert.match(listing, /Snack.*Baked apple.*87\.3 kcal.*Photo · USDA.*edited.*Apple dessert.*Home-prepped.*Baked, no oil.*Cinnamon/);
  assert.match(reloaded.diary('summary').textContent, /87\.3 kcal/);
});

test('sign-out or a day change while session lookup is pending cancels photo submission', async t => {
  for (const action of ['signOut', 'next']) {
    const { auth, signOut, open, submit, diary, calls, writes } = await fixture(t);
    await open();
    let resolve;
    auth.getSession = () => new Promise(done => { resolve = done; });
    await submit();
    if (action === 'signOut') signOut();
    else diary('next').click();
    resolve({ data: { session: { user: { id: '00000000-0000-4000-8000-000000000001' }, access_token: 'fixture-member' } } });
    await tick();
    assert.equal(calls.length, 1);
    assert.equal(writes.length, 0);
    if (action === 'signOut') assert.equal(diary('photo'), null);
  }
});

test('review flags lookup outages, removes proposals, and retries only unconfirmed snapshots', async t => {
  const nutrition = require('../netlify/lib/fooddata.cjs').normalize(apple).nutrition;
  const proposals = { label: 'Fruit', foods: [
    { source: 'rva', name: 'Apple', grams: 100, nutrition },
    { source: 'estimate', name: 'More apple', grams: 50, nutrition: { energy_kcal: nutrition.energy_kcal }, incomplete: true },
    { source: 'estimate', name: 'Remove me', grams: 100, nutrition },
  ] };
  const { open, submit, diary, photo, change, writes, rows } = await fixture(t, { proposals, loseReply: 2 });
  await open();
  await submit();
  assert.match(diary('capture-status').textContent, /lookup unavailable/);
  const review = diary('meal-review');
  const [first, second, third] = diary('proposals').children;
  assert.match(first.textContent, /RVA food catalog/);
  assert.match(second.textContent, /Photo estimate/);
  third.querySelector('button').click();
  assert.match(photo('totals').textContent, /87\.3 kcal/);
  assert.match(photo('totals').textContent, /ProteinIncomplete/);
  change(second.querySelector('[name=energy_kcal]'), '');
  review.requestSubmit();
  assert.equal(writes.length, 0);
  change(second.querySelector('[name=energy_kcal]'), '0');
  review.requestSubmit();
  await tick();
  assert.equal(writes.length, 2);
  assert.match(writes[0].p_note, /^Photo · RVA food catalog/);
  assert.match(writes[1].p_note, /^Photo · Photo estimate.*edited/);
  assert.equal(writes[1].p_nutrients.energy_kcal, 0);
  assert.equal(first.disabled, true);
  assert.equal(review.querySelector('[type=submit]').textContent, 'Retry save');
  review.requestSubmit();
  await tick();
  assert.equal(writes.length, 3);
  assert.deepEqual(writes[1], writes[2]);
  assert.equal(rows.length, 2);
});

test('voice cancellation releases late microphone access and stops an active recording without uploading', async t => {
  const { w, open, diary, calls, rows, signOut } = await fixture(t);
  let stopped = 0, resolve;
  const stream = { getTracks: () => [{ stop() { stopped++; } }] };
  w.navigator.mediaDevices = { getUserMedia: () => new Promise(done => { resolve = done; }) };
  w.MediaRecorder = class {
    static isTypeSupported() { return true; }
    constructor(input) { this.stream = input; }
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; setImmediate(() => this.onstop()); }
  };
  await open('record-meal');
  diary('mic').click();
  diary('cancel-capture').click();
  resolve(stream);
  await tick();
  assert.equal(stopped, 1);
  await open('record-meal');
  diary('mic').click();
  resolve(stream);
  await tick();
  assert.equal(diary('mic').textContent, 'Stop recording');
  signOut();
  await tick();
  assert.equal(stopped, 2);
  assert.deepEqual(calls, [{ action: 'availability' }, { action: 'availability' }]);
  assert.equal(rows.length, 0);
});
