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
async function fixture(t, { configured = true, rows = [] } = {}) {
  const dom = new JSDOM(read('member/nutrition/index.html'), {
    url: 'https://example.invalid/member/nutrition/?date=' + date, runScripts: 'outside-only',
  });
  t.after(() => dom.window.close());
  const w = dom.window;
  const contact = '00000000-0000-4000-8000-000000000001';
  const calls = [], writes = [];
  let onAuth;
  const auth = {
    getUser: async () => ({ data: { user: { id: contact } } }),
    getSession: async () => ({ data: { session: { access_token: 'fixture-member' } } }),
    onAuthStateChange(callback) { onAuth = callback; },
  };
  const client = { auth, async rpc(name, params) {
    if (name === 'get_my_client_nutrition_contact') return { data: contact };
    if (name === 'get_my_meal_templates') return { data: [] };
    if (name === 'get_my_client_nutrition') {
      const items = rows.filter(r => r.date === params.p_log_date);
      return { data: { day: { date: params.p_log_date, items, targets: [], totals: items[0]?.nutrients || {} },
        sources: { foods: [], recipes: [] }, trends: [] } };
    }
    assert.equal(name, 'log_my_client_manual_nutrition');
    writes.push(params);
    if (!rows.some(row => row.id === params.p_request_id)) {
      rows.push({ id: params.p_request_id, date: params.p_log_date, label: params.p_label,
        quantity: params.p_quantity, serving_quantity: 1, meal_slot: params.p_meal_slot,
        nutrients: params.p_nutrients, note: params.p_note });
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
    calls.push(JSON.parse(init.body));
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
  const submit = async (name = 'meal.jpg') => {
    const files = name ? [new w.File(['fixture'], name, { type: 'image/jpeg' })] : [];
    Object.defineProperty(photo('file'), 'files', { configurable: true, value: files });
    photo('origin').value = 'home';
    photo('preparation').value = 'Baked';
    photo('estimate').dispatchEvent(new w.Event('submit', { cancelable: true }));
    await tick();
  };
  return { auth, calls, diary, photo, rows, submit, writes, signOut: () => onAuth('SIGNED_OUT', null) };
}

test('missing OpenAI configuration leaves search and manual logging usable without uploading', async t => {
  const { photo, diary, calls } = await fixture(t, { configured: false });
  assert.match(photo('status').textContent, /not configured yet/i);
  assert.equal(photo('estimate').hidden, true);
  assert.equal(diary('search').disabled, false);
  diary('manual').click();
  assert.equal(diary('manual-label').disabled, false);
  assert.deepEqual(calls, [{ action: 'availability' }]);
});

test('absent and unreadable photos are rejected before uploading', async t => {
  const { submit, calls, photo, rows } = await fixture(t);
  for (const name of [null, 'broken.jpg']) {
    await submit(name);
    assert.match(photo('status').textContent, /JPEG, PNG or WebP/);
    assert.equal(photo('review').hidden, true);
  }
  assert.equal(calls.length, 1);
  assert.equal(rows.length, 0);
});

test('review precedes an explicit manual diary write, with the saved estimate visible after reload', async t => {
  const { submit, photo, calls, writes, rows } = await fixture(t);
  await submit();
  assert.equal(calls.length, 2);
  assert.equal(photo('review').hidden, false);
  assert.match(photo('foods').textContent, /150 g · USDA #1750340/);
  assert.match(photo('totals').textContent, /87\.3 kcal/);
  assert.equal(writes.length, 0);
  photo('label').value = 'Baked apple';
  photo('slot').value = 'snack';
  const save = photo('review').querySelector('button');
  save.click();
  save.click();
  await tick();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].p_log_date, date);
  assert.equal(writes[0].p_quantity, 1);
  assert.equal(writes[0].p_nutrients.energy_kcal, 87.3);
  assert.doesNotMatch(JSON.stringify(writes[0]), /\/9j\/|fixture-member/);
  const { diary } = await fixture(t, { rows });
  const listing = diary('diary-list').textContent;
  assert.match(listing, /Snack.*Baked apple.*87\.3 kcal.*Photo estimate.*Home-prepped.*Baked/);
  assert.match(diary('summary').textContent, /87\.3 kcal/);
});

test('sign-out or a day change while session lookup is pending cancels photo submission', async t => {
  for (const action of ['signOut', 'next']) {
    const { auth, signOut, submit, diary, calls, writes } = await fixture(t);
    let resolve;
    auth.getSession = () => new Promise(done => { resolve = done; });
    await submit();
    if (action === 'signOut') signOut();
    else diary('next').click();
    resolve({ data: { session: { access_token: 'fixture-member' } } });
    await tick();
    assert.equal(calls.length, 1);
    assert.equal(writes.length, 0);
    if (action === 'signOut') assert.equal(diary('photo'), null);
  }
});
