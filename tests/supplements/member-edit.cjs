'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const library = 'get_my_nutrition_library';
const save = 'save_my_personal_food';
const update = 'update_my_personal_recipe';
const remove = 'delete_my_personal_food';
const now = () => new Date().toISOString();

// The runner owns sign-in and sign-out. Only this run's recipe can be removed.
module.exports = async function memberEdit(page, report, dir) {
  const { origin, commit } = report;
  const local = origin === 'https://nutrition.local.invalid';
  assert(local || origin === 'https://deploy-preview-472--revitalizedacademy.netlify.app');
  assert.equal(new URL(page.url()).origin, origin);
  assert.equal(new URL(page.url()).pathname, '/member/nutrition/');
  const test = local ? origin : 'https://bbpcaewczdovasqofhpo.supabase.co';
  const member = local ? '00000000-0000-4000-8000-000000000001' : 'd58fdba5-0a06-4aa8-b18d-c5e217f3942c';
  const rpc = test + '/rest/v1/rpc/';
  const scope = local ? 'LOCAL · Chromium, PGlite and simulated member sign-in' : 'Hosted TEST';
  const name = 'Chocolate protein smoothie · ' + randomUUID().slice(0, 8);
  const result = { scope, origin, commit, name, steps: [], requests: [], verified: false, cleaned: false };
  report.memberEdit = result;
  const record = (step, data = {}) => {
    result.steps.push({ step, at: now(), ...data });
    fs.writeFileSync(dir + (local ? '/LOCAL-member-edit.json' : '/member-edit.json'), JSON.stringify(result, null, 2));
    console.log(local ? 'LOCAL · ' + step : step);
  };
  const capture = async (step, target) => {
    const marker = local ? `[data-local-capture]::before {
      content:"LOCAL · PGlite · Simulated sign-in"; grid-column:1 / -1; display:block;
      font: bold 14px/1.5 sans-serif; padding:6px; background:#472e18; color:white;
    }` : '';
    if (local) await target.evaluate(el => el.setAttribute('data-local-capture', ''));
    const file = (local ? 'LOCAL-' : '') + step + '.png';
    await target.screenshot({ path: dir + '/' + file, animations: 'disabled',
      style: '.rvan-masthead, #nutrition-dock { visibility:hidden !important }' + marker });
    if (local) await target.evaluate(el => el.removeAttribute('data-local-capture'));
    record(step, { file, text: await target.innerText() });
  };
  const p = key => page.locator('[data-personal="' + key + '"]');
  const form = p('recipe-form');
  async function openRecipeTools() {
    const more = page.locator('[data-nutrition="more-tools"]');
    await more.waitFor();
    if (await more.getAttribute('open') === null) await more.locator(':scope > summary').click();
    await p('new-recipe').waitFor();
  }
  const waitFor = method => page.waitForResponse(r => r.url() === rpc + method && r.request().method() === 'POST');
  const onResponse = response => {
    const u = new URL(response.url());
    if (response.request().method() !== 'POST' ||
        ![library, save, update, remove].some(method => u.origin + u.pathname === rpc + method)) return;
    result.requests.push({ path: u.pathname, status: response.status(), at: now(), request: response.headers()['sb-request-id'] });
  };
  page.on('response', onResponse);
  const reload = async action => {
    const [response] = await Promise.all([waitFor(library), action()]);
    assert.equal(response.status(), 200);
    const { foods } = await response.json();
    assert(Array.isArray(foods));
    await openRecipeTools();
    await p('library').waitFor();
    return foods;
  };
  const show = async () => {
    await p('library').locator(':scope > summary').click();
    await p('lists').locator('summary').filter({ hasText: /^My foods and recipes/ }).click();
    const card = p('lists').locator('article').filter({ has: page.getByText(name, { exact: true }) });
    await card.locator('summary').click();
    return card;
  };
  const add = async (term, product) => {
    const query = p('ingredient-search').locator('input');
    await query.fill(term);
    await query.press('Enter');
    await p('matches').getByRole('button', { name: product }).click();
  };
  const amount = p('ingredients').locator('fieldset').first().locator('input');
  let id, before;
  const onRequest = req => {
    if (req.method() !== 'POST' || req.url() !== rpc + save) return;
    const body = req.postDataJSON();
    if (body.p_food?.name === name && body.p_food.kind === 'recipe' &&
        !before.includes(body.p_request_id)) id = body.p_request_id;
  };
  const verify = (foods, edited) => {
    const rows = foods.filter(food => food.id === id || food.name === name);
    assert.equal(rows.length, 1);
    const row = rows[0];
    assert.equal(row.id, id);
    assert.equal(row.kind, 'recipe');
    assert.equal(row.name, name);
    assert.equal(row.yield, 1);
    assert.equal(row.ingredients.length, 2);
    const [whey, collagen] = row.ingredients;
    assert.equal(whey.name, 'Pure Protein · 100% Whey, Rich Chocolate');
    assert.equal(whey.source, '1 scoop · NIH label #337368');
    assert.equal(whey.grams_per_serving, 41.2);
    assert.equal(whey.quantity, edited ? 0.5 : 1);
    assert.equal(collagen.name, 'Vital Proteins · Collagen Peptides, Chocolate');
    assert.equal(collagen.source, '4 tbsp · NIH label #323185');
    assert.equal(collagen.quantity, 1);
    assert.equal(collagen.grams_per_serving, 27);
    assert.equal(row.grams_per_serving, edited ? 47.6 : 68.2);
    const values = ['energy_kcal','protein_g','carbohydrate_g','fat_g','sodium_mg'].map(key => row.nutrition[key]);
    assert.deepEqual(values, edited ? [170,30.5,8.5,2.25,210] : [250,43,13,3.5,310]);
    assert(!('fiber_g' in row.nutrition), 'Only one label reports fiber');
    return row;
  };
  const submit = async method => {
    const [response, foods] = await Promise.all([waitFor(method),
      reload(() => form.locator('button[type=submit]').click())]);
    assert.equal(response.status(), 200);
    assert(id && await response.json() === id);
    const row = verify(foods, method === update);
    record(method === save ? 'Saved to my recipes' : 'Saved the edit to the same recipe', { row });
  };
  try {
    await openRecipeTools();
    const signed = await page.evaluate(async ({ test, member, origin, local }) => {
      const c = window.RVA_ENV;
      if (location.origin !== origin || c.appOrigin !== origin || c.supabaseUrl !== test ||
          c.environment !== (local ? 'local' : 'staging') || c.paymentMode !== 'synthetic' || !window.RVASupplements) return false;
      const sdk = window.supabase.createClient(test, c.supabaseKey, { auth: { autoRefreshToken: false, detectSessionInUrl: false } });
      const { data, error } = await sdk.auth.getUser();
      return !error && data.user.id === member && data.user.email.endsWith('@example.invalid');
    }, { test, member, origin, local });
    assert(signed, 'Expected the designated synthetic diary member');
    const initial = await reload(() => page.reload());
    assert(!initial.some(row => row.name === name));
    before = initial.map(row => row.id);
    record(local ? 'Opened the private library with the simulated member session' :
      'Verified the signed-in TEST member and private recipe library');
    page.on('request', onRequest);
    await p('new-recipe').click();
    await form.locator('[name=title]').fill(name);
    await add('Pure Protein whey', /Pure Protein · 100% Whey, Rich Chocolate/);
    await add('Vital Proteins Chocolate', /Vital Proteins · Collagen Peptides, Chocolate/);
    assert.match(await p('summary').innerText(), /250 kcal.*43 g.*13 g.*3\.5 g/);
    await capture('member-01-ingredients', form);
    await submit(save);
    const card = await show();
    await capture('member-02-saved', card);
    await card.getByRole('button', { name: 'Edit recipe' }).click();
    assert.equal(await amount.inputValue(), '1');
    assert.match(await p('ingredients').innerText(), /NIH label #337368/);
    await capture('member-03-reopened', form);
    await amount.fill('0.5');
    assert.match(await p('summary').innerText(), /170 kcal.*30\.5 g.*8\.5 g.*2\.25 g/);
    await capture('member-04-half-scoop', form);
    await submit(update);
    const final = verify(await reload(() => page.reload()), true);
    const persisted = await show();
    assert.match(await persisted.innerText(), /170 kcal[\s\S]*30\.5 g protein.*8\.5 g carbs.*2\.25 g fat/);
    await capture('member-05-after-reload', persisted);
    await persisted.getByRole('button', { name: 'Edit recipe' }).click();
    assert.equal(await amount.inputValue(), '0.5');
    assert.match(await p('summary').innerText(), /170 kcal.*30\.5 g.*8\.5 g.*2\.25 g/);
    await capture('member-06-reopened-after-reload', form);
    result.verified = true;
    record('Reopened the edited recipe after a full reload', { row: final });
  } finally {
    page.off('request', onRequest);
    if (id) {
      const removed = await page.evaluate(async ({ id, test, origin }) => {
        if (location.origin !== origin || window.RVA_ENV.supabaseUrl !== test) return false;
        const sdk = window.supabase.createClient(test, window.RVA_ENV.supabaseKey, { auth: { autoRefreshToken: false } });
        const { data, error } = await sdk.rpc('delete_my_personal_food', { p_id: id });
        return !error && data === true;
      }, { id, test, origin }).catch(() => false);
      const remaining = await reload(() => page.reload()).catch(() => null);
      result.cleaned = removed && !!remaining && !remaining.some(row => row.id === id) &&
        before.every(key => remaining.some(row => row.id === key));
      record('Checked removal of the new private recipe', { id, removed, cleaned: result.cleaned });
    }
    page.off('response', onResponse);
  }
  assert(result.verified && result.cleaned);
  return result;
};
