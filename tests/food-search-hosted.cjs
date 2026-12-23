'use strict';

// Run against this PR's deployed sample only. No request or DOM substitutions.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { setTimeout: pause } = require('node:timers/promises');
const { chromium } = require('playwright-core');
const origin = 'https://deploy-preview-430--revitalizedacademy.netlify.app';
const out = process.env.FOOD_PROOF_DIR;
const sha = data => createHash('sha256').update(data).digest('hex');
const queries = [
  ['banana', /^Bananas, raw$/i],
  ['eggs', /^Egg, whole, raw, fresh/i],
  ['brown rice', /^Rice, brown/i],
  ['chicken bre', /^Chicken, breast/i],
  ['greek yog', /^Yogurt, Greek, plain/i],
  ['oatmeal', /^Oats,/i],
  ['pb', /^Peanut butter,/i],
  ['jif peanut butter', /^JIF · .*peanut butter/i],
  ['chobani greek yogurt', /^Chobani · .*Greek yogurt/i],
  ['mountain high yoghurt', /^Mountain High · .*Yoghurt/i],
  ['turkey', /^Turkey, whole, meat/i],
  ['steak', /^Beef,.*steak/i],
  ['apple', /^Apples, raw, with skin/i],
  ['zznomatch123', null],
];

async function ready() {
  assert.match(process.env.EXPECTED_COMMIT, /^[0-9a-f]{40}$/);
  for (let i = 0; i < 42; ++i) {
    const response = await fetch(origin + '/preview.json', { redirect: 'error', cache: 'no-store',
      signal: AbortSignal.timeout(15000) }).catch(() => null);
    const manifest = response?.ok && await response.json().catch(() => null);
    if (manifest?.commit === process.env.EXPECTED_COMMIT) {
      assert.equal(manifest.mode, 'food-search-sample');
      assert.equal(manifest.environment, 'staging');
      assert.equal(manifest.readOnly, true);
      assert.equal(manifest.review, '430');
      assert.equal(manifest.rows, 11373);
      assert.equal(manifest.afterSQL, sha(fs.readFileSync('supabase/migrations/20261223105545_member_food_search.sql')));
      assert.equal(manifest.beforeSQL, sha(fs.readFileSync('supabase/migrations/20261216001235_usda_reference_foods.sql')));
      assert.equal(manifest.files['member/nutrition/diary.js'].sha256, sha(fs.readFileSync('member/nutrition/diary.js')));
      return manifest;
    }
    await pause(5000);
  }
  throw Error('Netlify did not serve the reviewed commit');
}

async function walk(browser, manifest, version) {
  const route = version === 'before' ? '/before/' : '/member/nutrition/';
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce',
    serviceWorkers: 'block', timezoneId: 'America/Chicago', locale: 'en-US' });
  page.setDefaultTimeout(45000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', req => { if (new URL(req.url()).origin !== origin) errors.push('unexpected origin'); });
  page.on('response', r => { if (r.status() >= 400) errors.push([r.status(), r.url()]); });
  const script = page.waitForResponse(r => new URL(r.url()).pathname === route + 'diary.js');
  const landing = await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
  assert.equal(landing.status(), 200);
  assert.equal(page.url(), origin + route);
  const requestId = landing.headers()['x-nf-request-id'];
  assert(requestId);
  const digest = sha(await (await script).body());
  assert.equal(digest, manifest.files[route.slice(1) + 'diary.js'].sha256);
  await page.locator('#sample-state[data-ready="true"]').waitFor();
  await page.locator('#nutrition-open-search').click();
  const field = name => page.locator('[data-nutrition="' + name + '"]');
  const searches = [];
  for (const [query, expected] of queries) {
    await field('search').fill(query);
    await field('search-form').getByRole('button').click();
    await field('find-status').filter({ hasText: /Choose a result|No foods match/ }).waitFor();
    const titles = await field('results').locator('strong').allTextContents();
    const status = await field('find-status').innerText();
    assert.doesNotMatch(status, /unavailable/i);
    assert(titles.length <= 15);
    await field('search-form').evaluate(el => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 130));
    await page.evaluate(() => document.fonts.ready);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const file = version + '-' + query.replaceAll(' ', '-') + '.png';
    await page.screenshot({ path: path.join(out, file), animations: 'disabled' });
    searches.push({ query, status, titles, file });
    console.log(version, query, titles.length, titles[0] || 'No matches');
    if (!expected) assert.equal(titles.length, 0);
    else if (version === 'after') {
      assert.match(titles[0] || '', expected);
      // Same-name packages can have different FDC IDs and nutrition.
      const choices = await field('results').getByRole('button').allTextContents();
      assert.doesNotMatch(choices[0], /Nutrient values unavailable/i);
      assert.equal(new Set(choices).size, titles.length);
      if (query === 'jif peanut butter') assert.equal(new Set(titles.slice(0, 5)).size, 5);
      if (query === 'mountain high yoghurt') assert.equal(titles.length, 2);
    } else if (query === 'chicken bre' || query === 'greek yog') assert.equal(titles.length, 0);
    if (query === 'apple') {
      await field('results').getByRole('button').first().click();
      assert.match(await field('find-status').innerText(), /USDA FoodData Central #\d+/);
      assert.equal(await field('quantity').inputValue(), '1');
    }
  }
  assert.deepEqual(errors, []);
  await page.close();
  return { route, requestId, digest, searches };
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const manifest = await ready();
  const browser = await chromium.launch({ executablePath: process.env.RVA_CHROMIUM_EXECUTABLE });
  try {
    const report = { origin, commit: manifest.commit, base: manifest.base, browser: browser.version(),
      catalog: manifest.counts, subset: manifest.subsetSha256, captured: new Date().toISOString() };
    for (const key of ['before', 'after']) report[key] = await walk(browser, manifest, key);
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(report, null, 2) + '\n');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
