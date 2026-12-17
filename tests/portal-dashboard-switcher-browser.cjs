// Browser regression using the checked-in or built dashboards and a synthetic session.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.RVA_PLAYWRIGHT_PATH || 'playwright');

const builtStaticRoot = process.env.RVA_DASHBOARD_STATIC_ROOT;
const staticRoot = path.resolve(builtStaticRoot || path.join(__dirname, '..'));
const origin = 'https://revitalizedacademy.com';
const sdkOrigin = 'https://cdn.jsdelivr.net';
const fixturePath = '/__dashboard_switcher_fixture';
const tokenPrefix = 'dashboard-switcher-fixture-';
const portalPath = '/portal/';
const officePath = '/portal/?workspace=affiliate';
const hopePath = '/portal/health-hope-live';
const dashboards = { account: 'Owner', 'health-hope-live': 'Health & Hope Live', advocate: 'Advocate Office' };
const destinations = { account: portalPath, 'health-hope-live': hopePath, advocate: officePath };
const allDashboards = Object.keys(dashboards);
const allowedScripts = new Set([
  '/runtime-config.js', '/js/environment.js', '/portal/portal-mfa.js', '/portal/portal.js',
  '/portal/portal-permissions.js', '/portal/portal-shell.js', '/portal/portal-dashboard-switcher.js',
  '/portal/health-hope-live.js',
]);
const contentTypes = {
  '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

function fixtureSdk(prefix) {
  const storage = 'rva-dashboard-switcher-browser-session';
  const user = () => {
    const id = localStorage.getItem(storage);
    return id ? { id, user_metadata: {} } : null;
  };
  const session = () => {
    const current = user();
    return current ? { user: current, access_token: prefix + current.id } : null;
  };
  const result = data => ({ data, error: null });
  const staff = () => {
    const id = user()?.id;
    if (!['owner', 'owner-setup', 'coach'].includes(id)) return null;
    return { user_id: id, role: id === 'coach' ? 'coach' : 'owner', status: 'active', onboarding_status: 'complete', display_name: 'Fixture ' + id };
  };
  const client = {
    rpc() { return Promise.resolve(result(staff() ? [staff()] : [])); },
    from(name) {
      const rows = {
        staff_directory: staff() ? [staff()] : [],
        my_staff_permissions_view: [{ permission_key: 'referrals.manage', allowed: staff()?.role === 'owner' }],
        admin_dashboard_metrics: {},
      };
      const query = {};
      for (const method of ['select', 'eq', 'order', 'limit', 'single', 'maybeSingle']) query[method] = () => query;
      query.then = resolve => Promise.resolve(result(rows[name] ?? [])).then(resolve);
      return query;
    },
  };
  window.supabase = { createClient() {
    let listener;
    return { ...client, auth: {
      getSession: async () => result({ session: session() }),
      getUser: async () => result({ user: user() }),
      onAuthStateChange(callback) {
        listener = callback;
        queueMicrotask(() => listener?.('INITIAL_SESSION', session()));
        return { data: { subscription: { unsubscribe() { listener = null; } } } };
      },
      signInWithPassword() { throw new Error('Dashboard navigation prompted for authentication'); },
      async signOut() {
        localStorage.removeItem(storage);
        localStorage.setItem('rva-dashboard-switcher-signouts', String(Number(localStorage.getItem('rva-dashboard-switcher-signouts')) + 1));
        listener?.('SIGNED_OUT', null);
        return { error: null };
      },
    } };
  } };
}

function dashboardDocument(filename, requestUrl) {
  return fs.readFileSync(path.join(staticRoot, filename), 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, tag => {
    const src = tag.match(/\bsrc=["']([^"']+)/i)?.[1];
    if (!src) return '';
    const url = new URL(src, requestUrl);
    return url.origin === sdkOrigin || allowedScripts.has(url.pathname) ? tag : '';
  });
}

async function serveFixture(context) {
  const config = {
    environment: 'production', appOrigin: origin, paymentMode: 'existing',
    supabaseUrl: 'https://voalfpxiyznnqfcqcymd.supabase.co', supabaseKey: 'sb_publishable_fixture_only',
    affiliateOfficeEnabled: true, affiliateReferralsEnabled: false,
  };
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === sdkOrigin && url.pathname.includes('@supabase/supabase-js')) {
      return route.fulfill({ contentType: 'text/javascript', body: `(${fixtureSdk})(${JSON.stringify(tokenPrefix)});` });
    }
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/runtime-config.js') {
      return route.fulfill({ contentType: 'text/javascript', body: 'window.RVA_PUBLIC_CONFIG=' + JSON.stringify(config) });
    }
    if (url.pathname.startsWith('/api/')) {
      const auth = request.headers().authorization || '';
      const actor = auth.replace('Bearer ' + tokenPrefix, '');
      if (url.pathname === '/api/health-hope-live/staff') {
        assert.equal(request.method(), 'POST');
        assert.equal(request.postDataJSON().action, 'overview');
        if (!['owner', 'owner-setup'].includes(actor)) return route.fulfill({ status: 403, json: { error: 'access_denied' } });
        return route.fulfill({ json: { can_manage: false, settings: {}, sessions: [], people: [] } });
      }
      if (url.pathname.startsWith('/api/affiliate-office/')) {
        assert.equal(request.method(), 'GET');
        if (!['owner', 'owner-setup', 'advocate'].includes(actor)) return route.fulfill({ status: 403, json: { error: 'access_denied' } });
        let data = { items: [], next_cursor: null };
        if (url.pathname.endsWith('/session')) {
          data = actor === 'owner-setup' ? { access: 'setup_required' } : {
            access: 'limited', profile: { referral_code: 'RVA-0123456789' }, capabilities: ['contacts', 'tasks', 'personal_links'],
          };
        }
        return route.fulfill({ json: { schema_version: 1, subject_user_id: actor, request_id: 'dashboard-test', data } });
      }
      return route.fulfill({ status: 404, json: { error: 'unknown_fixture_route' } });
    }
    if (request.resourceType() === 'document') {
      if (url.pathname === fixturePath) return route.fulfill({ contentType: 'text/html', body: '<title>Browser fixture setup</title>' });
      const filename = url.pathname === hopePath ? 'portal/health-hope-live.html' : 'portal/index.html';
      assert.ok(url.pathname === portalPath || url.pathname === hopePath, url.pathname);
      return route.fulfill({ contentType: 'text/html', body: dashboardDocument(filename, url) });
    }
    const file = path.join(staticRoot, url.pathname);
    const contentType = contentTypes[path.extname(file)];
    if (!contentType || !fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ contentType, path: file });
  });
}

function headerControls(page) {
  const header = page.locator('header:visible').filter({ has: page.locator('.dashboard-switcher') });
  const summary = header.locator('.dashboard-switcher > summary');
  const signOut = header.getByRole('button', { name: /^Sign Out$/i });
  return { header, summary, signOut };
}

function buttonPaint(anchor) {
  const { backgroundImage, borderColor, outlineColor, outlineOffset, outlineStyle, outlineWidth } = getComputedStyle(anchor);
  return { backgroundImage, borderColor, outlineColor, outlineOffset, outlineStyle, outlineWidth };
}

async function checkDashboard(page, current, expected, operationsLabel = 'Owner') {
  const labels = { ...dashboards, account: operationsLabel };
  if (current === 'advocate') labels.advocate = 'Advocate';
  const { header, summary, signOut } = headerControls(page);
  await summary.waitFor();
  await signOut.waitFor();
  assert.equal(await summary.innerText(), labels[current]);
  assert.equal(await page.locator('#login-card:visible, #hhl-sign-in:visible').count(), 0);
  const links = header.locator('a[data-dashboard]');
  for (const dashboard of expected) {
    await header.locator(`a[data-dashboard="${dashboard}"]`).waitFor({ state: 'attached' });
  }
  await sessionLayout(page, summary, signOut);
  await summary.click();
  assert.deepEqual(await links.evaluateAll(anchors => anchors.map(anchor => anchor.dataset.dashboard)), expected);
  assert.deepEqual(await links.allTextContents(), expected.map(dashboard => labels[dashboard]));
  assert.deepEqual(await links.evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute('href'))),
    expected.map(dashboard => destinations[dashboard]));
  assert.equal(await header.locator('a[data-dashboard][aria-current="page"]').getAttribute('data-dashboard'), current);
  if (current === 'account') {
    const homeLinks = page.locator('#portal-workspace-entries a');
    assert.deepEqual(await homeLinks.evaluateAll(anchors => anchors.map(anchor => anchor.dataset.dashboard)), expected);
    assert.deepEqual(await homeLinks.allTextContents(), expected.map(dashboard => dashboard === 'advocate' ? 'Advocate' : labels[dashboard]));
    const buttonStyles = await page.locator('.dashboard-switcher nav a:visible, #portal-workspace-entries a:visible')
      .evaluateAll(anchors => anchors.map(anchor => {
        const styles = getComputedStyle(anchor);
        return ['height', 'width', 'fontFamily', 'fontSize', 'fontWeight', 'borderRadius', 'color', 'backgroundImage', 'boxShadow']
          .map(property => styles[property]);
      }));
    assert.equal(buttonStyles.length, 2 * expected.length);
    for (const styles of buttonStyles) assert.deepEqual(styles, buttonStyles[0]);
    if (page.viewportSize().width === 1440 && expected.includes('health-hope-live')) {
      const menuOwner = links.first();
      const homeHealthHope = page.locator('#portal-workspace-entries a[data-dashboard="health-hope-live"]');
      const resting = await menuOwner.evaluate(buttonPaint);
      await menuOwner.hover();
      const hovered = await menuOwner.evaluate(buttonPaint);
      assert.notEqual(hovered.backgroundImage, resting.backgroundImage);
      await homeHealthHope.hover();
      assert.deepEqual(await homeHealthHope.evaluate(buttonPaint), hovered);
      await page.mouse.move(0, 0);
      await summary.press('Tab');
      const focused = await menuOwner.evaluate(buttonPaint);
      assert.equal(focused.outlineStyle, 'solid');
      await homeHealthHope.focus();
      assert.deepEqual(await homeHealthHope.evaluate(buttonPaint), focused);
    }
  }
  const popover = await header.locator('.dashboard-switcher nav').boundingBox();
  const width = page.viewportSize().width;
  assert(popover && popover.x >= 0 && popover.x + popover.width <= width + 1,
    `${current} dropdown at ${width}px: ${JSON.stringify(popover)}`);
  await summary.press('Escape');
  assert.equal(await header.locator('details[open]').count(), 0);
  assert.equal(await summary.evaluate(element => element === document.activeElement), true);
}

async function mobileMenu(page, current) {
  const button = headerControls(page).header.locator('.menu-toggle');
  const width = page.viewportSize().width;
  if (width > 900) {
    assert.equal(await button.isVisible(), false);
    return;
  }
  await button.waitFor();
  const colors = await button.evaluate(el => [
    getComputedStyle(el.closest('.office-topbar')).backgroundColor,
    getComputedStyle(el).backgroundColor,
    getComputedStyle(el.querySelector('svg')).stroke,
  ]);
  assert.deepEqual(colors, ['rgb(247, 243, 233)', 'rgb(7, 61, 39)', 'rgb(247, 243, 233)']);
  const bounds = await button.boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width);
  if (current !== 'account') return;
  await button.click();
  assert.equal(await button.getAttribute('aria-expanded'), 'true');
  await page.keyboard.press('Escape');
  assert.equal(await button.getAttribute('aria-expanded'), 'false');
  assert.ok(await button.evaluate(el => el === document.activeElement));
  if (width === 390 && process.env.RVA_MENU_CAPTURE) {
    await button.blur();
    await headerControls(page).header.screenshot({path: path.join(process.env.RVA_MENU_CAPTURE, 'portal.png')});
  }
}

async function sessionLayout(page, summary, signOut) {
  const [switcher, logout] = await Promise.all([summary.boundingBox(), signOut.boundingBox()]);
  const center = box => box.y + box.height / 2;
  assert(Math.abs(center(switcher) - center(logout)) <= 3, 'header controls use one row');
  assert(switcher.x >= 0 && logout.x + logout.width <= page.viewportSize().width + 1, 'header controls fit the viewport');
}

async function choose(page, dashboard) {
  const { header, summary } = headerControls(page);
  await summary.click();
  await header.locator(`a[data-dashboard="${dashboard}"]`).click();
}

async function setSession(page, role) {
  await page.goto(origin + fixturePath);
  await page.evaluate(role => {
    localStorage.setItem('rva-dashboard-switcher-browser-session', role);
    localStorage.removeItem('rva-dashboard-switcher-signouts');
  }, role);
  await page.goto(origin + portalPath);
}

async function signOut(page) {
  await headerControls(page).signOut.click();
  await page.locator('#login-card').waitFor();
  assert.equal(await page.locator('.dashboard-switcher:visible').count(), 0);
  assert.equal(await page.locator('#portal-workspace-entries a:visible').count(), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem('rva-dashboard-switcher-browser-session')), null);
  assert.equal(await page.evaluate(() => localStorage.getItem('rva-dashboard-switcher-signouts')), '1');
  await page.reload();
  await page.locator('#login-card').waitFor();
  const band = page.locator('#auth-view .auth-header');
  const logo = band.locator('img');
  await logo.waitFor();
  await logo.evaluate(image => image.decode());
  assert.equal(await logo.getAttribute('src'), '../assets/images/revitalized-logo-dark-approved-v69.png');
  assert.equal(await band.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(247, 243, 233)');
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  const header = await band.boundingBox();
  const image = await logo.boundingBox();
  assert.deepEqual([header.x, header.y, header.width], [0, 0, width]);
  assert.equal(image.y, 10);
  assert.equal(header.height, image.height + 21, '10px padding on each side and a 1px bottom rule');
  assert(Math.abs(image.x + image.width / 2 - width / 2) < 1, 'logo is centered');
  assert(Math.abs(image.width - Math.min(172, Math.max(128, width * 0.33))) < 1, 'member logo size');
  const badge = page.locator('#auth-view .auth-brand span');
  assert.equal(await badge.innerText(), 'STAFF PORTAL');
  const pill = await badge.boundingBox();
  const card = await page.locator('#login-card').boundingBox();
  assert(pill.y >= header.height && pill.y + pill.height < card.y, 'badge stays between header and card');
  assert.equal(card.width, Math.min(460, width - 40));
  assert.equal(card.x, (width - card.width) / 2);
  assert.equal(await page.locator('#auth-view .auth-footer').evaluate(el => getComputedStyle(el).color), 'rgb(252, 251, 245)');
  await page.locator('#forgot-password').click();
  await page.locator('#login-status.error').waitFor();
  assert.deepEqual(await band.boundingBox(), header, 'inline recovery keeps the header');
  assert.equal((await page.locator('#login-card').boundingBox()).width, card.width);
}

async function run() {
  const executablePath = process.env.RVA_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const widths = [320, 390, 768, 1440];
  let checkedStates = 0;
  try {
    for (const width of widths) {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      await serveFixture(context);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.setDefaultTimeout(6000);

      await setSession(page, 'owner');
      await checkDashboard(page, 'account', allDashboards); checkedStates++;
      await mobileMenu(page, 'account');
      await choose(page, 'advocate');
      await page.waitForURL(origin + officePath);
      await checkDashboard(page, 'advocate', allDashboards); checkedStates++;
      await mobileMenu(page, 'advocate');
      const officeTitle = headerControls(page).header.locator('.office-heading strong');
      await officeTitle.waitFor();
      assert.equal(await officeTitle.innerText(), 'Advocate Office');
      await page.locator('#advocate-workspace a[data-page="profile-settings"]:visible').first().click();
      await page.waitForURL(origin + officePath + '#profile-settings');
      await checkDashboard(page, 'advocate', allDashboards); checkedStates++;
      await choose(page, 'advocate');
      await page.waitForURL(origin + officePath);
      await checkDashboard(page, 'advocate', allDashboards); checkedStates++;
      await choose(page, 'health-hope-live');
      await page.waitForURL(origin + hopePath);
      await checkDashboard(page, 'health-hope-live', allDashboards); checkedStates++;
      await mobileMenu(page, 'health-hope-live');
      await choose(page, 'advocate');
      await page.waitForURL(origin + officePath);
      await checkDashboard(page, 'advocate', allDashboards); checkedStates++;
      await choose(page, 'account');
      await page.waitForURL(origin + portalPath);
      await checkDashboard(page, 'account', allDashboards); checkedStates++;
      assert.equal(await page.locator('body').getAttribute('data-ra-workspace'), 'dashboard');
      await choose(page, 'health-hope-live');
      await page.waitForURL(origin + hopePath);
      await checkDashboard(page, 'health-hope-live', allDashboards); checkedStates++;
      assert.equal(await page.locator('#hhl-staff-management').isHidden(), true, 'read-only permissions still apply');
      await choose(page, 'account');
      await page.waitForURL(url => url.pathname === portalPath);
      await checkDashboard(page, 'account', allDashboards); checkedStates++;
      assert.equal(await page.locator('body').getAttribute('data-ra-workspace'), 'dashboard');
      await page.locator('#portal-workspace-entries a[data-dashboard="health-hope-live"]').click();
      await page.waitForURL(origin + hopePath);
      await signOut(page); checkedStates++;

      await setSession(page, 'coach');
      await checkDashboard(page, 'account', ['account'], 'Staff'); checkedStates++;
      await signOut(page); checkedStates++;

      await setSession(page, 'advocate');
      await checkDashboard(page, 'advocate', ['advocate']); checkedStates++;
      await signOut(page); checkedStates++;

      // The repository Office also implements the NDA activation flow.
      if (!builtStaticRoot) {
        await setSession(page, 'owner-setup');
        await choose(page, 'advocate');
        await page.waitForURL(origin + officePath);
        await checkDashboard(page, 'advocate', allDashboards); checkedStates++;
        await page.getByRole('button', { name: 'Review Advocate Office NDA' }).waitFor();
        await choose(page, 'account');
        await page.waitForURL(origin + portalPath);
        await checkDashboard(page, 'account', allDashboards); checkedStates++;
      }

      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log(JSON.stringify({ checkedStates, widths, hostedWrites: 0 }));
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
