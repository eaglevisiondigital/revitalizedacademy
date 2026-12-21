'use strict';

// Exercise the generated preview, including the original member page scripts.
// The browser may only read files from this build. No external services.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { guard } = require('../scripts/staging/navigation-shell/build.cjs');
const dist = path.resolve(__dirname, '../dist');
const receipt = require('../dist/preview.json');
const origin = 'https://deploy-preview-' + receipt.review + '--revitalizedacademy.netlify.app';
const headers = fs.readFileSync(path.join(dist, '_headers'), 'utf8');
const policy = headers.match(/Content-Security-Policy: (.*)/)[1];
const homes = {
  Dashboard: 'app', Community: 'community', 'My Program': 'program-library', Education: 'courses', Advisor: 'ai-coach',
};

test('only the navigation PR can build the sample app', () => {
  const env = { NETLIFY: 'true', CONTEXT: 'deploy-preview', SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
    REVIEW_ID: receipt.review, HEAD: 'codex/rva-navigation-shell-20261221', COMMIT_REF: receipt.commit, DEPLOY_PRIME_URL: origin };
  guard(env);
  for (const change of [{ HEAD: 'main' }, { CONTEXT: 'production' }, { CONTEXT: 'branch-deploy' },
    { SITE_ID: '' }, { REVIEW_ID: '0' }, { COMMIT_REF: 'unknown' }, { DEPLOY_PRIME_URL: 'https://revitalizedacademy.com' }]) {
    assert.throws(() => guard({ ...env, ...change }));
  }
  assert.equal(receipt.mode, 'navigation-sample');
  assert.match(policy, /connect-src 'none'/);
  assert.match(policy, /form-action 'none'/);
  assert(!fs.existsSync(path.join(dist, 'runtime-config.js')));
  for (const file of fs.readdirSync(dist, { recursive: true }).filter(file => file.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(dist, file), 'utf8');
    assert.doesNotMatch(html, /<script [^>]*src="https?:|type="password"|runtime-config|supabase\.min\.js/, file);
  }
});

test('member navigation and access boundaries', async t => {
  const browser = await chromium.launch({ executablePath: process.env.RVA_CHROMIUM_EXECUTABLE || '/usr/bin/chromium' });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    const file = path.join(dist, url.pathname.replace(/\/$/, '/index.html'));
    if (url.origin !== origin || !file.startsWith(dist + path.sep) || !fs.existsSync(file) || route.request().method() !== 'GET') {
      errors.push(route.request().method() + ' ' + url.href);
      return route.abort();
    }
    return route.fulfill({ path: file, headers: file.endsWith('.html') ? { 'Content-Security-Policy': policy } : {} });
  });

  const menu = page.locator('.shell-toggle');
  const drawer = page.locator('#shell-menu');
  const more = page.locator('#shell-more');
  const bar = page.locator('nav.shell-dock:visible');
  const open = async name => {
    await menu.click();
    await drawer.getByRole('link', { name, exact: true }).click();
    await page.locator('nav.shell-dock[aria-label="' + name + ' sample shortcuts"]:visible').waitFor();
    assert.equal(new URL(page.url()).pathname, '/member/' + homes[name] + '/');
  };
  const hot = async name => bar.getByRole('link', { name, exact: true }).click();
  const urls = new Map();
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
    await page.goto(origin + '/member/app/');
    await menu.waitFor();
    assert.equal(await drawer.isVisible(), false);
    const start = await page.locator('.dashboard').boundingBox();
    await menu.focus();
    await page.keyboard.press('Enter');
    assert.deepEqual(await drawer.locator('nav:first-of-type a').allTextContents(), Object.keys(homes));
    assert.equal((await drawer.boundingBox()).x, 0);
    await page.keyboard.press('Escape');
    assert(await menu.evaluate(el => el === document.activeElement));
    assert.deepEqual(await page.locator('.dashboard').boundingBox(), start);
    await menu.click();
    await page.mouse.click(width - 5, 200);
    await drawer.waitFor({ state: 'hidden' });

    for (const name of ['My Program', 'Community', 'Education', 'Advisor', 'Dashboard']) {
      await open(name);
      assert.equal(await bar.locator(':scope > a').count(), 4);
      assert.equal(await bar.getByRole('button').count(), 1);
      assert.match(await bar.innerText(), /Sample shortcuts/);
      assert(await bar.evaluate(nav => [...nav.querySelectorAll(':scope > a, :scope > button')].every(el =>
        el.clientHeight >= 44 && el.clientWidth >= 44 && el.scrollWidth <= el.clientWidth + 1)));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await bar.getByRole('button', { name: 'More' }).click();
      assert.equal(await more.locator('a').count(), 6);
      const all = await page.locator('.shell-dock > a, #shell-more > a').evaluateAll(as => as.map(a => a.href));
      assert.equal(new Set(all).size, 10);
      for (const url of all) urls.set(url, name);
      await page.keyboard.press('Escape');
      await more.waitFor({ state: 'hidden' });
    }
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await open('My Program');
  await hot('Add meal');
  await page.locator('[data-nutrition="source"]:focus').waitFor();
  assert.match(await page.locator('[data-nutrition="source"]').textContent(), /Berry yogurt bowl/);
  await hot('Start workout');
  await page.getByRole('button', { name: 'Mark complete' }).waitFor();
  await hot('Record habit');
  await page.getByRole('button', { name: 'Check in for Walk after lunch' }).waitFor();
  await hot('Progress');
  await page.locator('#progress-workspace').waitFor();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await menu.waitFor({ state: 'hidden' });
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await open('My Program');
  await bar.getByRole('button').click();
  await more.getByRole('link', { name: 'Recipes' }).click();
  await page.locator('#rm-recipes-card').waitFor();
  await open('Community');
  await hot('New post');
  await page.locator('.community-composer textarea:focus').waitFor();
  await open('Community');
  assert.equal(await page.locator('.community-composer details').getAttribute('open'), null);
  await open('Education');
  await hot('Articles');
  await page.getByText('Latest articles').waitFor();
  await open('Education');
  assert.equal(new URL(page.url()).searchParams.get('view'), 'library');
  await open('Advisor');
  await hot('Nutrition');
  await page.locator('#ai-coach-workspace details[open]').waitFor();
  assert(await page.locator('#ai-coach-question').isDisabled());
  await hot('Questions');
  await page.locator('#ai-coach-history-panel:focus').waitFor();
  assert.equal(await page.evaluate(async () => (await window.supabase.createClient().rpc('complete_my_client_workout')).status), 403);
  await page.locator('#ai-coach-sign-out').click();
  await menu.waitFor({ state: 'hidden' });

  // Cover all 50 shortcut URLs, including shared destinations that should
  // keep the originating bar, plus every original secondary link.
  const legacy = new Set();
  for (const [url, name] of urls) {
    await page.goto(url);
    await menu.waitFor();
    assert.equal(await bar.getAttribute('aria-label'), name + ' sample shortcuts', url);
    for (const href of await drawer.locator('a').evaluateAll(as => as.map(a => a.pathname))) legacy.add(href);
  }
  const oldDock = fs.readFileSync(path.join(dist, 'member/navigation/member-dock.js'), 'utf8');
  for (const [, route] of oldDock.matchAll(/\['(\/(?:member|portal)\/[^']*)',/g)) {
    const pathname = new URL(route, origin).pathname;
    assert(legacy.has(pathname), route);
    assert(fs.existsSync(path.join(dist, pathname, 'index.html')), route);
  }
  assert.deepEqual(errors, []);
});
