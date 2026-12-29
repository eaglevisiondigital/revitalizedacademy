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
// Expected URL after the page has loaded, plus proof from the feature itself.
const sections = {
  Dashboard: [
    ['Today', 'app/', '.greeting p:text-is("Info for Today")'],
    ['Biometrics', 'progress/', '#progress-workspace .rva-progress-weight'],
    ['Coaching', 'coaching/', '#workspace :text-is("Next Appointment")'],
    ['My Files', 'files/', '#rva-files-list-title'],
  ],
  'My Program': [
    ['Progress', 'progress/?section=program', '.rva-program-week .rva-progress-habits'],
    ['Nutrition', 'nutrition/', '.rvan-hydration'],
    ['Detox', 'courses/?view=detox', '#course-workspace h1:text-is("Detox")'],
    ['Workouts', 'workouts/', '.client-workouts-featured button[data-workout-id]'],
    ['Habits', 'habits/', '#habit-list :text("Walk after lunch")'],
  ],
  Community: [
    ['Feed', 'community/', '[data-walk-body] :text("walk together")'],
    ['Family Hub', 'family/', '[data-walk-body] :text-is("Your household")'],
    ['Events', 'events/', '#events :text-is("Morning movement")'],
    ['Challenges', 'community/?tab=challenges', '[data-walk-body] :text("30 Day Energy Challenge")'],
    ['Groups', 'community/?tab=groups', '[data-walk-body] :text-is("Walking group")'],
  ],
  Learn: [
    ['My Courses', 'courses/?view=mine', '.rva-course-row'],
    ['Core Content', 'courses/?view=resources', '#course-catalog :text-is("Your resources")'],
    ['Library', 'courses/?view=library', '.rva-course-featured'],
  ],
  Advisor: [
    ['AI Health Advisor', 'ai-coach/', '#ai-coach-workspace #ai-coach-question:disabled'],
    ['Conversation History', 'ai-coach/?action=history', '#ai-coach-history-panel:focus li'],
  ],
};
const proof = process.env.RVA_NAV_PROOF;
test('only the navigation PR can build the sample app', () => {
  const env = { NETLIFY: 'true', CONTEXT: 'deploy-preview', SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
    REVIEW_ID: receipt.review, HEAD: 'codex/rva-navigation-full-20261221', COMMIT_REF: receipt.commit, DEPLOY_PRIME_URL: origin };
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

async function preview(t, sampleOverride) {
  const browser = await chromium.launch({ executablePath: process.env.RVA_CHROMIUM_EXECUTABLE || '/usr/bin/chromium' });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  page.setDefaultTimeout(15000);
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
    if (sampleOverride && url.pathname === '/sample-member.js') {
      const sample = fs.readFileSync(file, 'utf8');
      return route.fulfill({ contentType: 'application/javascript', body: sample + '\n(' + sampleOverride + ')();' });
    }
    return route.fulfill({ path: file, headers: file.endsWith('.html') ? { 'Content-Security-Policy': policy } : {} });
  });

  return { page, errors };
}

test('member navigation and access boundaries', async t => {
  const { page, errors } = await preview(t);
  const menu = page.locator('.shell-toggle');
  const drawer = page.locator('#shell-menu');
  const more = page.locator('#shell-more');
  const bar = page.locator('nav.shell-dock:visible');
  const capture = async name => {
    if (!proof) return;
    fs.mkdirSync(proof, { recursive: true });
    await page.screenshot({ path: path.join(proof, name + '.png'), animations: 'disabled' });
  };
  const ready = async (name, [label, path, selector]) => {
    await page.locator(selector).first().waitFor();
    assert.equal(page.url(), origin + '/member/' + path);
    await menu.waitFor();
    assert.equal(await bar.getAttribute('aria-label'), name + ' shortcuts');
    assert.equal(await drawer.locator('a[aria-current]').textContent(), name);
    assert.deepEqual(await page.locator('.shell-dock > a[aria-current], #shell-more > a[aria-current]').allTextContents(), [label]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, label);
    assert.deepEqual(errors, []);
  };
  const open = async name => {
    await menu.click();
    await drawer.getByRole('link', { name, exact: true }).click();
    await ready(name, sections[name][0]);
  };
  const links = new Set();
  const collect = async () => {
    for (const href of await page.locator('#shell-menu a, .shell-dock a, #shell-more a, .masthead .messaging, #nutrition-views a')
      .evaluateAll(as => as.map(a => a.getAttribute('href')))) links.add(href);
  };
  const viewport = width => page.setViewportSize({ width, height: width === 320 ? 568 : width === 390 ? 844 : 900 });

  for (const width of [320, 390, 1440]) {
    await viewport(width);
    await page.goto(origin + '/member/app/');
    await menu.waitFor();
    await page.evaluate(() => document.fonts.ready);
    const start = await page.locator('.dashboard').boundingBox();
    await menu.focus();
    await page.keyboard.press('Enter');
    assert.deepEqual(await drawer.locator('nav:first-of-type a').allTextContents(), Object.keys(sections));
    assert.equal((await drawer.boundingBox()).x, 0);
    if (width === 390) await capture('drawer');
    await page.keyboard.press('Escape');
    assert(await menu.evaluate(el => el === document.activeElement));
    assert.deepEqual(await page.locator('.dashboard').boundingBox(), start);
    await menu.click();
    await page.mouse.click(width - 5, 200);
    await drawer.waitFor({ state: 'hidden' });

    const message = page.getByRole('link', { name: 'Messaging', exact: true });
    const box = await message.boundingBox();
    const bell = await page.locator('.masthead .bell').boundingBox();
    const logo = await page.locator('.masthead img').boundingBox();
    assert(box.width >= 44 && box.height >= 44 && logo.x + logo.width <= box.x);
    assert(box.x + box.width <= bell.x && box.y === bell.y && bell.x + bell.width <= width);
    if (width === 390) await capture('dashboard');
    await collect();
    await message.click();
    await page.locator('#messages-inbox-title').waitFor();
    assert.equal(page.url(), origin + '/member/messages/');
    for (const [name, actions] of Object.entries(sections)) {
      await open(name);
      await collect();
      const labels = actions.map(([label]) => label);
      const visible = name === 'Community' ? 4 : labels.length;
      assert.deepEqual(await bar.locator(':scope > a').allTextContents(), labels.slice(0, visible));
      assert.equal(await bar.getByRole('button').count(), Number(labels.length > visible));
      assert.match(await bar.innerText(), /Sample account/);
      await page.evaluate(() => document.fonts.ready);
      assert(await bar.evaluate(nav => [...nav.querySelectorAll(':scope > a, :scope > button')].every(el =>
        el.clientHeight >= 44 && el.clientWidth >= 44 && el.scrollWidth <= el.clientWidth + 1 &&
        el.scrollHeight <= el.clientHeight + 1)), name + ' controls at ' + width);
      if (width === 390 && name === 'My Program') await capture('program');
      if (labels.length > visible) {
        await bar.getByRole('button', { name: 'More' }).click();
        assert.deepEqual(await more.getByRole('link').allTextContents(), labels.slice(4));
        if (width === 390) await capture('overflow');
        await page.keyboard.press('Escape');
        await more.waitFor({ state: 'hidden' });
        assert(await bar.getByRole('button').evaluate(el => el === document.activeElement));
      } else assert.equal(await more.count(), 0);
      t.diagnostic(width + 'px · ' + name + ' → ' + labels.join(', ') + ' · pass');
    }
  }

  // Click the controls themselves, including More. Re-select a section from
  // its last destination and verify that filters, forms and subviews reset.
  await viewport(390);
  for (const [name, actions] of Object.entries(sections)) {
    await open(name);
    for (const [index, action] of actions.entries()) {
      const overflow = name === 'Community' && index >= 4;
      if (overflow) await bar.getByRole('button', { name: 'More' }).click();
      await (overflow ? more : bar).getByRole('link', { name: action[0], exact: true }).click();
      await ready(name, action);
      if (name === 'Dashboard') assert.equal(await page.locator('.rva-quick-track').count(), 0);
      if (action[0] === 'Biometrics') {
        assert.equal(await page.locator('.progress-page-header h1').textContent(), 'Biometrics');
        await page.locator('.rva-progress-weight details').waitFor();
        await page.getByRole('tab', { name: 'Metrics' }).click();
        const heading = page.locator('.rva-progress-health-history .rva-progress-card-heading h2');
        assert.equal(await heading.textContent(), 'How healthy did you feel this week?');
      }
      if (action[0] === 'Progress') {
        assert.equal(await page.locator('.progress-page-header h1').textContent(), 'Progress');
        await page.locator('.rva-quick-track a[href="/member/nutrition/?action=meal"]').waitFor();
        await page.locator('.rva-program-week a[href="/member/habits/"]').waitFor();
      }
      if (action[0] === 'Nutrition') {
        assert.equal(await page.locator('[data-nutrition=bowel], [data-bowel]').count(), 0);
        assert.doesNotMatch(await page.locator('main').innerText(), /bowel movement/i);
        await collect();
        await page.locator('#nutrition-views').getByRole('link', { name: 'Recipes' }).click();
        await ready(name, ['Nutrition', 'nutrition/?view=recipes', '#rm-recipes-list :text("Berry yogurt bowl")']);
        if (proof) await capture('recipes');
        await page.getByRole('link', { name: 'View recipe: Berry yogurt bowl' }).click();
        const dialog = page.locator('#rm-recipe-detail-modal[open]');
        await dialog.waitFor();
        await page.locator('#rm-recipe-detail-content > *').first().waitFor();
        await viewport(320);
        const recipeBox = await dialog.boundingBox();
        assert(recipeBox.y + recipeBox.height <= (await bar.boundingBox()).y, 'recipe above dock');
        await viewport(390);
        await page.getByRole('button', { name: 'Close recipe' }).click();
        await page.waitForURL(origin + '/member/nutrition/?view=recipes');
        await page.locator('#nutrition-views').getByRole('link', { name: 'Meal Plans' }).click();
        await ready(name, action);
      }
      t.diagnostic(name + ' → ' + action[0] + ' · ' + action[1] + ' · pass');
    }
    await open(name);
  }
  assert(await page.locator('#ai-coach-question').isDisabled());
  assert.equal(await page.evaluate(async () => (await window.supabase.createClient().rpc('complete_my_client_workout')).status), 403);
  await page.locator('#ai-coach-sign-out').click();
  await menu.waitFor({ state: 'hidden' });
  await bar.waitFor({ state: 'hidden' });
  await page.goto(origin + '/member/app/');
  for (const [name, selector] of [
    ['Water', '[data-nutrition="water-amount"]:focus'],
    ['Meal', '[data-nutrition="source"]:focus'],
    ['Workout', 'button:text-is("Mark complete")'],
    ['Bowel movement', '[role=tab][aria-selected=true]:focus:text-is("Bowel log")'],
  ]) {
    await open('My Program');
    await page.locator('.rva-quick-track').getByRole('link', { name, exact: true }).click();
    const field = page.locator(selector);
    await field.waitFor();
    if (name === 'Water') assert.equal(await field.inputValue(), '');
    if (name === 'Bowel movement') {
      await page.locator('[data-bowel=now]').waitFor();
      assert.match(await page.locator('[data-bowel=counts]').innerText(), /0 entries · 0 in 7 days · 0 in 30 days/);
    }
    assert.equal(await bar.getAttribute('aria-label'), 'My Program shortcuts');
    t.diagnostic(name + ' · pass');
  }
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await menu.waitFor({ state: 'hidden' });
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await open('Community');
  await page.locator('[data-walk-tabs]').getByRole('button', { name: 'Groups' }).click();
  await ready('Community', sections.Community[4]);
  await open('Learn');
  await page.locator('#course-catalog').getByRole('button', { name: 'Resources' }).click();
  await ready('Learn', sections.Learn[1]);

  // Preserve all original dock destinations, including their hashes/filters.
  for (const route of ['app/', 'community/', 'events/', 'program-library/', 'ai-coach/', 'courses/?view=mine',
    'coaching/', 'refuel/', 'nutrition/', 'nutrition/?view=recipes', 'workouts/', 'courses/', 'progress/', 'habits/', 'challenges/',
    'roadmap/', 'messages/', 'files/', 'ambassador/', 'share-graphics/', 'family/', 'account/#notifications',
    'account/#billing', 'help/', '']) assert(links.has('/member/' + route), route);
  await page.goto(origin + '/member/recipes/');
  await ready('My Program', ['Nutrition', 'recipes/', '#rm-recipes-list :text("Berry yogurt bowl")']);
  assert(links.has('/portal/'));
  for (const href of links) {
    const url = new URL(href, origin);
    assert.equal(url.origin, origin);
    assert(fs.existsSync(path.join(dist, url.pathname, 'index.html')), href);
  }
  await open('Dashboard');
  await menu.click();
  await drawer.locator('#client-sign-out').click();
  await page.waitForURL(origin + '/member/');
  await page.getByText('Sign-in is off', { exact: false }).waitFor();
  assert.deepEqual(errors, []);
});

test('the menu follows Share Graphics access and Community group tabs', async t => {
  const { page, errors } = await preview(t);
  await page.goto(origin + '/member/share-graphics/');
  const menu = page.locator('#share-workspace .shell-toggle');
  await menu.click();
  await page.locator('#shell-menu').getByRole('link', { name: 'Community', exact: true }).click();
  const tabs = page.locator('[data-walk-tabs]');
  await tabs.getByRole('button', { name: 'Groups' }).click();
  await page.locator('[data-walk-body] a[href*="group="]').first().click();
  await page.waitForURL(/tab=groups&group=/);
  const groupUrl = page.url();
  for (const name of ['Challenges', 'Wins', 'Groups']) {
    await tabs.getByRole('button', { name }).click();
    assert.equal(page.url(), groupUrl);
    assert.equal(await page.locator('.shell-overflow').evaluate(el => el.hasAttribute('data-current')), name === 'Groups');
    if (name === 'Challenges') assert.equal(await page.locator('.shell-dock a[aria-current]').textContent(), name);
  }
  assert.deepEqual(errors, []);
});

// Non-default member states use the same scripts as the walk. Intercept
// only the sample SDK so no credentials or live membership are required.
test('restricted views keep their gates, and an empty Advisor history opens without a premium check', async t => {
  const { page, errors } = await preview(t, () => {
    const client = window.supabase.createClient();
    window.supabase.createClient = () => ({
      ...client,
      async rpc(name, args) {
        if (name === 'member_paid_access_allowed') return { data: false };
        if (name === 'member_course_trial_ready') return { data: true };
        if (name === 'get_my_ai_coach_chat') return { data: { available: false, status: 'generation_unavailable', history: [] } };
        return client.rpc(name, args);
      },
    });
  });
  for (const [path, ready] of [
    ['app/', '#client-status:text("remaining steps")'],
    ['share-graphics/', '#share-status:text("active member access")'],
    ['progress/?section=program&action=daily', '#progress-access-status:text("membership is active")'],
    ['courses/?view=mine', '.rva-course-row'],
  ]) {
    await page.goto(origin + '/member/' + path);
    await page.locator(ready).first().waitFor();
    assert.equal(await page.locator('.shell-toggle:visible, .shell-dock:visible, .rva-quick-track:visible').count(), 0);
  }
  await page.goto(origin + '/member/ai-coach/?action=history');
  await page.locator('#ai-coach-history-panel:focus').waitFor();
  assert.equal(await page.locator('#ai-coach-history').innerText(), 'No questions yet.');
  assert(await page.locator('#ai-coach-question').isDisabled());
  assert.deepEqual(errors, []);
});
