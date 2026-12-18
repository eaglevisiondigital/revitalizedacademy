'use strict';

// Run against a synthetic Netlify deploy preview only. AFTER=0 verifies the baseline,
// AFTER=1 verifies the removal and gold borders. No credentials are required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { PREVIEW_ORIGIN: origin, EXPECTED_COMMIT: commit, AFTER, OUT_DIR, RVA_CHROMIUM_EXECUTABLE } = process.env;
assert.match(origin || '', /^https:\/\/deploy-preview-[1-9]\d*--revitalizedacademy\.netlify\.app$/);
assert.match(commit || '', /^[0-9a-f]{40}$/);
assert.match(AFTER || '', /^[01]$/);
const after = AFTER === '1';
const out = path.resolve(OUT_DIR || (after ? 'after' : 'before'));
const routes = { account: '/portal/', 'health-hope-live': '/portal/health-hope-live', advocate: '/portal/?workspace=affiliate' };
const gold = 'rgb(178, 147, 73)'; // #b29349 from the shared active sidebar rule
const report = { origin, commit, after, checks: [], screenshots: [], controls: [], dashboard: {}, errors: [] };

async function verifyDeploy() {
  const response = await fetch(origin + '/preview.json', { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, 200, 'Missing preview build marker');
  assert.equal((await response.json()).commit, commit, 'Wrong deploy preview revision');
}

async function capture(page, name) {
  const file = name + '-' + page.viewportSize().width + '.png';
  await page.mouse.move(1, 1);
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.affiliate-live :is(.mobile-brand, .office-brand) img:visible')
    .evaluateAll(images => Promise.all(images.map(image => image.decode())));
  await page.locator('iframe[title="Netlify Drawer"]').evaluateAll(frames => {
    for (const frame of frames) frame.style.setProperty('display', 'none', 'important');
  });
  await page.screenshot({ path: path.join(out, file), animations: 'disabled' });
  report.screenshots.push(file);
}

async function checkBorder(page, locator, name, sidebar = false) {
  await locator.waitFor({ state: 'attached' });
  if (!sidebar) assert(await locator.isVisible(), name);
  const paint = await locator.evaluate(el => {
    const css = getComputedStyle(el);
    return { label: el.innerText, border: css.border, radius: css.borderRadius, shadow: css.boxShadow };
  });
  report.controls.push({ width: page.viewportSize().width, name, ...paint });
  if (sidebar) {
    assert.equal(paint.border, '1px solid ' + gold, name);
    assert.equal(paint.shadow, 'rgb(215, 174, 74) 3px 0px 0px 0px inset', name);
  } else if (name === 'Advocate NDA setup / Sign Out' && page.viewportSize().width > 900) {
    assert.equal(paint.border, '1px solid rgb(21, 71, 52)');
  } else if (after) {
    assert.equal(paint.border, '2px solid ' + gold, name);
    assert(parseFloat(paint.radius) > 0, name + ' has rounded corners');
  }
}

async function operations(page) {
  const width = page.viewportSize().width;
  const row = page.locator('#portal-workspace-entries');
  assert.equal(await row.count(), after ? 0 : 1);
  assert.deepEqual(await row.locator('a:visible').allTextContents(), after ? [] : ['Owner', 'Health & Hope Live', 'Advocate']);
  assert.equal(await page.locator('.portal-intro h1').innerText(), 'Operations Dashboard');
  assert.equal(await page.locator('.portal-intro p:last-child').innerText(), 'Your most important activity, priorities and client movement in one place.');
  assert.equal(await page.locator('#metrics-title').innerText(), 'Today’s Operating Picture');
  const intro = await page.locator('.portal-intro').boundingBox();
  const metrics = await page.locator('[aria-labelledby="metrics-title"]').boundingBox();
  const gap = metrics.y - intro.y - intro.height;
  if (after) {
    assert.equal(await page.locator('.portal-intro + [aria-labelledby="metrics-title"]').count(), 1);
    assert(gap >= 0 && gap <= 30, 'No gap band after the subtitle');
  }
  report.dashboard[width] = { intro, metrics, gap, header: await page.locator('#portal-view .office-topbar').boundingBox(),
    text: await page.locator('#portal-view').innerText() };
  report.stylesheets = await page.evaluate(() => {
    function declarations(file, predicate) {
      const sheet = Array.from(document.styleSheets).find(s => s.href && new URL(s.href).pathname === file);
      return Array.from(sheet.cssRules).find(predicate)?.cssText;
    }
    return {
      sidebar: declarations('/portal/affiliate-office/shell.css', rule =>
        rule.selectorText?.includes('.office-nav') && rule.style.borderColor === 'rgb(178, 147, 73)'),
      control: declarations('/css/review-standard.css', rule => rule.style?.getPropertyValue('--office-control-border')),
    };
  });
  assert.match(report.stylesheets.sidebar, /rgb\(178, 147, 73\)/);
  if (after) assert.match(report.stylesheets.control, /2px solid #b29349/i);
  await checkBorder(page, page.locator('#staff-office-navigation [data-workspace="dashboard"].active'), 'Sidebar Dashboard', true);
}

// Advocate renders its markup before the dynamically added stylesheet has loaded.
async function waitForOfficeStyles(page) {
  await page.waitForFunction(() => Array.from(document.styleSheets).some(sheet =>
    sheet.href?.includes('/portal/affiliate-office/office.css') && sheet.cssRules.length));
}

async function inspectHeader(page, current, firstVisit) {
  const width = page.viewportSize().width;
  const header = page.locator('header:visible .dashboard-switcher');
  const summary = header.locator('summary');
  const links = header.locator('a[data-dashboard]');
  const labels = { account: 'Owner', 'health-hope-live': 'Health & Hope Live', advocate: current === 'advocate' ? 'Advocate' : 'Advocate Office' };
  await summary.waitFor();
  if (current === 'advocate') await waitForOfficeStyles(page);
  await header.locator('a[data-dashboard="account"]').waitFor({ state: 'attached' });
  await header.locator('a[data-dashboard="health-hope-live"]').waitFor({ state: 'attached' });
  await header.locator('a[data-dashboard="advocate"]').waitFor({ state: 'attached' });
  assert.equal(await summary.innerText(), labels[current]);
  assert.equal(await summary.getAttribute('aria-label'), 'Switch dashboard, current dashboard: ' + labels[current]);
  assert.equal(await page.locator('#login-card:visible, #hhl-sign-in:visible').count(), 0);
  assert.equal(await header.locator('[aria-current="page"]').getAttribute('data-dashboard'), current);
  if (current === 'advocate') assert.equal(await page.locator('.affiliate-live .office-heading strong').textContent(), 'Advocate Office');
  if (firstVisit) {
    await capture(page, current);
    if (current === 'account') await operations(page);
    if (current === 'health-hope-live') {
      await checkBorder(page, page.locator('.hhl-workspace-actions [data-hhl-page="scheduling"]'), 'Schedule events & group classes');
    }
  }
  await summary.click();
  assert.deepEqual(await links.allTextContents(), Object.values(labels));
  assert.deepEqual(await links.evaluateAll(nodes => nodes.map(node => node.getAttribute('href'))), Object.values(routes));
  const box = await header.locator('nav').boundingBox();
  assert(box && box.x >= 0 && box.x + box.width <= width + 1, 'Dropdown fits viewport');
  if (firstVisit) await capture(page, current + '-menu');
  await summary.press('Escape');
  assert.equal(await header.getAttribute('open'), null);
  assert(await summary.evaluate(el => el === document.activeElement));
  report.checks.push({ width, current, label: labels[current], url: page.url(), options: Object.values(labels) });
}

async function checkBottomLinks(page, current) {
  const advocate = current === 'advocate';
  const attr = advocate ? 'data-page' : 'data-hhl-page';
  const nav = page.locator('.mobile-bottom-nav:visible');
  // Advocate substitutes the current page in the fourth slot, including pages opened from the menu.
  const pages = advocate
    ? ['dashboard', 'share-center', 'referrals', 'health-hope-live', 'profile-settings', 'campaigns', 'qr-link-tools', 'payouts-credits', 'content-library', 'reports']
    : ['event-operations', 'registered-guests', 'verified-attendance', 'review-queue'];
  for (const id of pages) {
    const selector = 'a[' + attr + '="' + id + '"]';
    const link = nav.locator(selector);
    if (await link.count()) await link.click();
    else {
      await page.locator('.menu-toggle:visible').click();
      await page.locator('.affiliate-live .office-sidebar ' + selector).click();
    }
    await page.mouse.move(1, 1);
    assert.equal(await nav.locator('[aria-current="page"]').getAttribute(attr), id);
    await checkBorder(page, link, current + ' / ' + id);
    await capture(page, current + '-mobile-' + id);
  }
}

// Change only the in-browser sample session response on this additional visit.
// No agreement is signed and the ordinary Advocate route remains unmodified.
async function checkSetup(page) {
  await page.route(origin + '/workspace-preview-fixture.js', async route => {
    const response = await route.fetch({ maxRedirects: 0 });
    const source = await response.text();
    const sample = "access: 'limited', profile: { referral_code: 'RVA-0123456789' }, capabilities: ['contacts', 'tasks', 'personal_links']";
    assert.equal(source.split(sample).length, 2, 'Expected one synthetic Advocate session');
    await route.fulfill({ response, body: source.replace(sample, "access: 'setup_required'") });
  });
  await page.goto(origin + routes.advocate);
  await page.getByRole('button', { name: 'Review Advocate Office NDA' }).waitFor();
  await waitForOfficeStyles(page);
  await checkBorder(page, page.locator('.office-setup-header .dashboard-sign-out'), 'Advocate NDA setup / Sign Out');
  await capture(page, 'advocate-setup-synthetic');
}

// Use denied responses and limited staff rows in the sample data only.
async function restrictedSessions(page) {
  report.restricted = {};
  for (const [current, label] of Object.entries({ account: 'Staff', advocate: 'Advocate', 'health-hope-live': 'Health & Hope Live' })) {
    const fixture = origin + '/workspace-preview-fixture.js';
    await page.unroute(fixture);
    await page.route(fixture, async route => {
      const response = await route.fetch({ maxRedirects: 0 });
      let source = (await response.text()).replace('allowed: true', 'allowed: false').replace('can_manage: true', 'can_manage: false');
      if (current === 'account') source = source.replace("role: 'owner'", "role: 'coach'");
      else source = source.replaceAll('[staff]', '[]');
      if (current !== 'advocate') source = source.replace("request.method === 'GET'", 'false');
      if (current !== 'health-hope-live') source = source.replace("request.method === 'POST'", 'false');
      await route.fulfill({ response, body: source });
    });
    await page.goto(origin + routes[current]);
    if (current === 'advocate') await waitForOfficeStyles(page);
    const header = page.locator('header:visible .dashboard-switcher');
    await header.locator('summary').click();
    const items = header.locator('a[data-dashboard]');
    await items.first().waitFor();
    assert.deepEqual(await items.allTextContents(), [label]);
    assert.equal(await items.getAttribute('data-dashboard'), current);
    assert.equal(await items.getAttribute('aria-current'), 'page');
    assert.equal(await page.locator('[data-hhl-manage]:visible').count(), 0);
    report.restricted[current] = label;
    await capture(page, 'only-' + current);
  }
}

async function runWidth(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 940 }, serviceWorkers: 'block' });
  await context.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === 'https://app.netlify.com' && url.pathname === '/cdp/') return route.abort();
    if (url.origin !== origin || req.method() !== 'GET' || url.pathname.startsWith('/api/') || req.headers().authorization) {
      report.errors.push('Unexpected request to ' + url.origin + url.pathname);
      return route.abort();
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.on('pageerror', error => report.errors.push(error.message));
  page.setDefaultTimeout(15000);
  try {
    await page.goto(origin + '/portal/?shell-preview=1');
    await page.getByText('Preview · Sample data · Read only', { exact: true }).waitFor();
    const visited = new Set();
    let previous;
    // This cycle exercises all six directed transitions via header links.
    for (const current of ['account', 'advocate', 'health-hope-live', 'advocate', 'account', 'health-hope-live', 'account']) {
      if (previous) {
        const header = page.locator('header:visible .dashboard-switcher');
        await header.locator('summary').click();
        await header.locator('a[data-dashboard="' + current + '"]').click();
        await page.waitForURL(url => url.origin === origin && url.pathname + url.search === routes[current]);
      }
      await inspectHeader(page, current, !visited.has(current));
      if (width === 390 && current !== 'account' && !visited.has(current)) await checkBottomLinks(page, current);
      visited.add(current);
      previous = current;
    }
    await checkSetup(page);
    if (width === 1440) await restrictedSessions(page);
  } finally {
    await context.close();
  }
}

async function main() {
  // The deploy and the browser job start in parallel.
  for (let retry = 0; ; retry++) {
    try { await verifyDeploy(); break; }
    catch (error) {
      if (retry === 36) throw error;
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: RVA_CHROMIUM_EXECUTABLE });
  try {
    for (const width of [1440, 390]) await runWidth(browser, width);
    assert.deepEqual(report.errors, []);
    if (after) {
      const controls = report.controls.filter(row => row.name !== 'Sidebar Dashboard');
      const outlined = controls.filter(row => row.border === '2px solid ' + gold);
      report.inventory = {
        checks: controls.length, outlined: outlined.length,
        labels: [...new Set(outlined.map(row => row.label))].sort(),
      };
      assert.equal(report.inventory.labels.length, 16, 'Count each outlined label once across viewports');
    }
    await verifyDeploy();
    fs.writeFileSync(path.join(out, 'proof.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ origin, commit, after, widths: [1440, 390], transitions: 12,
      controls: report.controls.length, screenshots: report.screenshots.length, output: out }));
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
