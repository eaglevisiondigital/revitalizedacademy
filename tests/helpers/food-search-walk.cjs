'use strict';

// Invoke only from the synthetic member fixture. The caller owns cleanup of
// the three returned diary rows and the template after the isolation checks.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const project = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const id = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

module.exports = async function nutrition(page, evidenceDir, date) {
  const { origin } = new URL(page.url());
  const local = origin === 'http://127.0.0.1:4197';
  if (!local) assert.match(origin, /^https:\/\/(?:deploy-preview-[1-9]\d*|[a-f0-9]{24})--revitalizedacademy\.netlify\.app$/);
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  const request = await page.goto(origin + '/member/nutrition/?date=' + date);
  assert.equal(request.status(), 200);
  assert.equal(new URL(page.url()).origin, origin);
  assert.equal(await page.evaluate(() => window.RVA_ENV?.supabaseUrl), project);
  assert.equal(await page.evaluate(() => window.RVA_ENV?.environment), local ? 'local' : 'staging');
  fs.mkdirSync(evidenceDir, { recursive:true });
  const field = key => page.locator('[data-nutrition="' + key + '"]');
  const food = key => page.locator('[data-food="' + key + '"]');
  const dialog = page.locator('.rvan-food-browser');
  const term = dialog.locator('[type=search]');
  const lunch = field('quick-slots').locator('button[value=lunch]');
  const button = name => food('categories').getByRole('button', { name, exact:true });
  const item = key => field('diary-list').locator('[data-entry-id="' + key + '"]');
  const fuji = food('results').locator('[data-fdc-id="1750340"]');
  const brand = food('results').locator('[data-fdc-id="454004"]');
  const reply = {
    preview:request.url(), request:request.headers()['x-nf-request-id'] || null, date,
    templateId:null, entryIds:[], labels:[], totals:{}, evidence:[],
  };
  async function capture(locator, key, observation) {
    const file = 'nutrition-' + key + '.png';
    await locator.screenshot({ path:path.join(evidenceDir, file), style:'.rvan-masthead, #nutrition-dock { visibility:hidden !important }' });
    reply.evidence.push({ step:key, file, observation });
  }
  const rpc = name => page.waitForResponse(r => r.url().split('?')[0] === project + '/rest/v1/rpc/' + name &&
    r.request().method() === 'POST');
  async function post(name, action) {
    const [result] = await Promise.all([rpc(name), action()]);
    assert.ok(result.ok(), name + ' HTTP ' + result.status());
    return { data:await result.json(), args:result.request().postDataJSON() };
  }
  async function reload() {
    const [diary, templates] = await Promise.all([rpc('get_my_client_nutrition'), rpc('get_my_meal_templates'), page.reload()]);
    assert.ok(diary.ok() && templates.ok());
    const { day } = await diary.json();
    assert.equal(day.date, date);
    const saved = await templates.json();
    assert.equal(saved.length, 1);
    assert.equal(saved[0].id, reply.templateId);
    assert.equal(saved[0].meal_slot, 'lunch');
    assert.match(saved[0].label, /Apples, fuji/i);
    assert.deepEqual(day.items.map(row => row.id).sort(), [...reply.entryIds].sort());
    await lunch.click();
    return day;
  }
  async function search(query, hit, key) {
    await term.fill(query);
    const { data, args } = await post('browse_my_usda_foods', () => term.press('Enter'));
    assert.equal(args.p_query, query);
    await hit.waitFor();
    const fdc = Number(await hit.getAttribute('data-fdc-id'));
    const row = data.find(r => r.fdc_id === fdc);
    assert.ok(row);
    if (key === 'brand') {
      assert.match(row.brand, /TREECRISP/i);
      assert.doesNotMatch(row.name, /TREECRISP/i);
    } else assert.match(row.name, /Fuji/i);
    await capture(dialog, key, { query, result:await hit.innerText() });
  }
  async function filter(name, key, keyword, expected) {
    await term.clear();
    const category = button(name);
    const { data, args } = await post('browse_my_usda_foods', () => category.click());
    assert.equal(await category.getAttribute('aria-pressed'), 'true');
    assert.ok(args.p_terms.includes(keyword));
    assert.equal(args.p_query, '');
    const match = data.find(row => expected.test(row.name));
    assert.ok(match, 'Expected a matching ' + name + ' food');
    const row = food('results').locator('[data-fdc-id="' + match.fdc_id + '"]');
    await row.waitFor();
    await capture(dialog, key, { filter:name, result:await row.innerText() });
  }

  await lunch.click();
  assert.equal(await field('date').inputValue(), date);
  assert.equal(await field('saved-list').locator('article').count(), 0);
  assert.equal(await field('diary-list').locator('article').count(), 0);
  await field('save-slot').click();
  assert.equal(await food('slot').inputValue(), 'lunch');
  reply.categories = await food('categories').locator('button').allTextContents();
  assert.deepEqual(reply.categories, ['All','Favorites','Vegetables & Fruits','Meat & Animal Products',
    'Fish & Seafood','Grains & Legumes','Nuts & Seeds','Fats & Oils','Herbs & Spices',
    'Natural Sweeteners','Supplements','Processed','Ultra-Processed']);
  await search('Fuji', fuji, 'save-lunch');
  const template = await post('save_my_meal_template', () => fuji.locator('button:last-child').click());
  assert.equal(template.args.p_meal_slot, 'lunch');
  assert.equal(template.args.p_quantity, 1);
  assert.match(template.data, id);
  reply.templateId = template.data;
  const saved = field('saved-list').locator('[data-template-id="' + template.data + '"]');
  await saved.waitFor();
  await reload();
  await capture(field('quick'), 'saved', { saved:await saved.innerText(), entries:0 });
  for (let i = 1; i <= 2; i++) {
    const log = await post('log_my_meal_template', () => field('quick-items').getByText(/Apples, fuji/i).click());
    assert.equal(log.args.p_template_id, template.data);
    assert.equal(log.args.p_log_date, date);
    assert.match(log.data, id);
    assert.ok(!reply.entryIds.includes(log.data));
    reply.entryIds.push(log.data);
    await item(log.data).waitFor();
    assert.equal(await field('diary-list').locator('article').count(), i);
    await capture(field('diary-list'), 'quick-add-' + i, { entries:i, added:await item(log.data).innerText() });
  }
  await reload();
  await field('browse').click();
  assert.equal(new URL(page.url()).hash, '#food-search');
  assert.ok(await dialog.evaluate(n => n.clientWidth >= innerWidth - 20 && n.scrollWidth === n.clientWidth &&
    n.clientHeight === innerHeight));
  await search('Fuji', fuji, 'name');
  await term.clear();
  await button('Favorites').click();
  const favorite = food('results').locator('article').filter({ hasText:/Apples, fuji/i });
  await favorite.waitFor();
  await capture(dialog, 'favorites', { savedMeal:await favorite.innerText() });
  await filter('Fish & Seafood', 'fish', 'salmon', /fish|haddock|halibut|crab/i);
  await filter('Vegetables & Fruits', 'produce', 'apple', /kale|beets|celery|turnips/i);
  await search('Treecrisp', brand, 'brand');
  const direct = await post('log_my_client_nutrition_snapshot', () => brand.locator('button:last-child').click());
  assert.equal(direct.args.p_meal_slot, 'lunch');
  assert.equal(direct.args.p_log_date, date);
  assert.equal(direct.args.p_note, 'USDA FDC #454004');
  assert.match(direct.data, id);
  assert.ok(!reply.entryIds.includes(direct.data));
  reply.entryIds.push(direct.data);
  await item(direct.data).waitFor();
  const day = await reload();
  for (const key of reply.entryIds) {
    await item(key).waitFor();
    const row = day.items.find(entry => entry.id === key);
    assert.equal(row.meal_slot, 'lunch');
    assert.equal(Number(row.quantity), 1);
    assert.match(row.label, key === direct.data ? /TREECRISP/i : /Apples, fuji/i);
    reply.labels.push(row.label);
  }
  for (const key of ['energy_kcal','water_g','fiber_g','protein_g','fat_g','carbohydrate_g']) {
    if (Number.isFinite(day.totals[key])) reply.totals[key] = day.totals[key];
  }
  for (const key of ['energy_kcal', 'water_g', 'fiber_g', 'protein_g']) {
    const sum = day.items.reduce((n,row) => n + (row.nutrients?.[key] ?? 0), 0);
    assert.ok(sum > 0 && Math.abs(reply.totals[key] - sum) < 0.00001, 'Check diary total for ' + key);
  }
  await capture(field('diary-list'), 'reloaded', { labels:reply.labels });
  await capture(field('summary'), 'totals', reply.totals);
  return reply;
};
