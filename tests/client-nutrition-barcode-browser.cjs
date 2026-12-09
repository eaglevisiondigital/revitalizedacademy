// Exercises the built client route with loopback-only, synthetic Auth, catalog and camera fixtures.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.RVA_PLAYWRIGHT_PATH || 'playwright');

const root = path.resolve(process.env.RVA_NUTRITION_DIST || 'dist');
const appOrigin = process.env.RVA_NUTRITION_ORIGIN || 'http://127.0.0.1:3000';
const screenshotDir = process.env.RVA_NUTRITION_SCREENSHOTS;
const photoReview = process.argv.includes('--meal-plans-review');
const code = '0012345678905';
const food = {
  id: 'fixture-food', name: 'Fixture apple slices', brand: 'Fixture pantry', nutrition: { energy_kcal: 40 },
  serving_size: 2, serving_unit: 'pieces', grams_per_serving: 100,
};
const mime = new Map([
  ['.css', 'text/css'], ['.js', 'text/javascript'], ['.html', 'text/html'], ['.png', 'image/png'],
]);

const plannedMeals = [
  { meal_slot: 'breakfast', title: 'Protein Smoothie', recipe: { nutrition: { energy_kcal: 420 } } },
  { meal_slot: 'lunch', title: 'Grilled Chicken Bowl', recipe: { nutrition: { energy_kcal: 550 } } },
  { meal_slot: 'dinner', title: 'Salmon with Veggies', recipe: { nutrition: { energy_kcal: 620 } } },
  { meal_slot: 'snack', title: 'Greek Yogurt & Berries', recipe: { nutrition: { energy_kcal: 220 } } },
];

function mockClient({ food, code, plannedMeals, photoReview }) {
  const accessMode = new URLSearchParams(location.search).get('fixtureAccess');
  const state = window.fixture = { calls: [], entries: [], tracksStopped: 0, cameraRequests: 0, frameReady: true, planTitle: 'This Week' };
  const account = 'fixture-account';
  const user = () => state.signedOut || accessMode === 'signed-out' ? null : { id: account };
  const session = () => user() ? { user: user() } : null;
  window.supabase = { createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: user() } }),
      getSession: async () => ({ data: { session: session() } }),
      onAuthStateChange(callback) { state.authChanged = callback; return { data: { subscription: { unsubscribe() {} } } }; },
      async signOut() { state.signedOut = true; state.authChanged?.('SIGNED_OUT', null); return { error: null }; },
    },
    async rpc(name, args) {
      state.calls.push({ name, args });
      if (name === 'my_onboarding_context') return { data: { enrollments: [], agreements: [] } };
      if (name === 'get_my_client_migration_access') return { data: accessMode === 'denied' ? null : { contact_id: 'fixture-contact' } };
      if (name === 'get_my_client_nutrition') return { data: {
        day: {
          date: args.p_log_date, items: state.entries, targets: [],
          totals: state.entries.length ? { energy_kcal: state.entries.length * 40 } : {},
        },
        sources: { foods: [], recipes: [] }, plan: { title: state.planTitle, items: plannedMeals }, trends: [],
      } };
      if (name === 'lookup_my_nutrition_barcode') return { data: args.p_barcode === code ? food : null };
      if (name === 'search_my_nutrition_foods') return { data: [food] };
      if (name === 'log_my_client_nutrition_item') {
        const id = `fixture-entry-${state.entries.length + 1}`;
        state.entries.push({
          id, label: food.name, meal_slot: args.p_meal_slot, quantity: args.p_quantity,
          serving_quantity: food.serving_size, serving_unit: food.serving_unit, nutrients: food.nutrition,
        });
        return { data: id };
      }
      throw Error(`Unexpected RPC ${name}`);
    },
  }) };

  if (photoReview) return;

  window.BarcodeDetector = class {
    static async getSupportedFormats() { return ['ean_13']; }
    async detect() { return state.frameReady ? [{ format: 'ean_13', rawValue: code }] : []; }
  };
  const track = new EventTarget();
  track.stop = () => { state.tracksStopped += 1; };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
    async getUserMedia() { state.cameraRequests += 1; return stream; },
  } });
  Object.defineProperties(HTMLVideoElement.prototype, {
    readyState: { configurable: true, get: () => HTMLMediaElement.HAVE_CURRENT_DATA },
    srcObject: { configurable: true, get() { return this.fixtureStream; }, set(value) { this.fixtureStream = value; } },
    play: { configurable: true, value: async () => {} },
    pause: { configurable: true, value: () => {} },
  });
}

(async () => {
  assert.ok(['localhost', '127.0.0.1'].includes(new URL(appOrigin).hostname), 'Fixture host must be loopback');
  const browser = await chromium.launch({ headless: true, executablePath: process.env.RVA_CHROMIUM_EXECUTABLE });
  let checks = 0;
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(mockClient, { food, code, plannedMeals, photoReview });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.endsWith('/supabase.min.js')) {
        return route.fulfill({ status: 200, contentType: 'text/javascript', body: '/* synthetic client supplied by fixture */' });
      }
      if (url.origin !== appOrigin) return route.abort();
      const file = path.join(root, url.pathname.endsWith('/') ? `${url.pathname}index.html` : url.pathname);
      if (!file.startsWith(`${root}${path.sep}`) || !fs.existsSync(file)) {
        return route.fulfill({ status: 404, body: 'Missing fixture asset' });
      }
      return route.fulfill({ status: 200, contentType: mime.get(path.extname(file)), path: file });
    });
    const el = id => page.locator(`[data-nutrition="${id}"]`);
    const newDiary = async () => {
      await page.goto(`${appOrigin}/member/nutrition/`);
      await el('search').waitFor();
    };
    for (const accountPath of ['/member/', '/member/onboarding/']) {
      await page.goto(`${appOrigin}${accountPath}`);
      const link = page.getByRole('link', { name: 'Nutrition diary' });
      await link.click();
      await el('search').waitFor();
      assert.equal(new URL(page.url()).pathname, '/member/nutrition/');
      checks += 2;
    }
    await newDiary();
    assert.equal(await page.evaluate(() => window.fixture.cameraRequests), 0);
    checks++;

    if (photoReview) {
      const dock = page.getByRole('navigation', { name: 'Member navigation' });
      const expectedLabels = ['Home', 'Coaching', 'Community', 'Shop', 'More'];
      assert.deepEqual((await dock.getByRole('link').allTextContents()).map(text => text.trim()), expectedLabels);
      assert.deepEqual(await dock.getByRole('link').evaluateAll(links => links.map(link => new URL(link.href).hash)),
        ['#home', '#messages', '#community', '#shop', '#more']);
      assert.equal(await el('plan').getByRole('heading', { name: 'This Week' }).count(), 0);
      checks += 3;
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 844 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}px page overflow`);
        assert.equal(await el('week-days').getByRole('button').count(), 7);
        assert.equal(await el('plan').locator('.rvan-board-meal-photo').count(), 4);
        assert.ok(await el('summary-link').isEnabled());
        assert.ok(await dock.isVisible());
        if (screenshotDir) await page.screenshot({ path: path.join(screenshotDir, `meal-plans-${width}.png`) });
        checks += 5;
      }
      await page.evaluate(() => { window.fixture.planTitle = 'Performance Plan'; });
      await el('next-week').click();
      assert.equal(await el('next-week').getAttribute('aria-pressed'), 'true');
      assert.equal(await el('week-days').locator('[aria-pressed="true"]').count(), 1);
      await el('plan').getByRole('heading', { name: 'Performance Plan' }).waitFor();
      await el('this-week').click();
      await el('summary-link').click();
      assert.equal(await el('summary-title').evaluate(node => node === document.activeElement), true);
      checks += 4;

      await page.getByRole('button', { name: 'Search foods' }).click();
      assert.equal(await el('search').evaluate(node => node === document.activeElement), true);
      await el('search').fill('fixture apple');
      await el('search-form').getByRole('button', { name: 'Search' }).click();
      await el('results').getByRole('button', { name: /Fixture apple slices/ }).click();
      await el('log-form').getByRole('button', { name: 'Add to Diary' }).click();
      await el('summary').getByText('40 kcal', { exact: true }).waitFor();
      await el('barcode').fill(code);
      await el('barcode-form').getByRole('button', { name: 'Find barcode' }).click();
      await el('log-form').getByRole('button', { name: 'Add to Diary' }).click();
      await el('summary').getByText('80 kcal', { exact: true }).waitFor();
      assert.equal(await el('diary-list').getByText(food.name, { exact: true }).count(), 2);
      assert.equal(await page.evaluate(() => window.fixture.cameraRequests), 0);
      if (screenshotDir) {
        await page.setViewportSize({ width: 390, height: 844 });
        await el('search').scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(screenshotDir, 'nutrition-diary-390.png') });
      }
      checks += 6;

      // Reveal the inert markup with CSS for the visual reference. The camera and detector are not called.
      assert.equal(await el('scanner').isVisible(), false);
      await page.addStyleTag({ content: '.rvan-meal-page #rvan-scanner[hidden] { display: grid; }' });
      const scannerStyle = await el('scanner').evaluate(scanner => ({
        background: getComputedStyle(scanner).backgroundColor,
        header: getComputedStyle(document.querySelector('.rvan-masthead')).backgroundColor,
        action: getComputedStyle(scanner.querySelector('button')).backgroundColor,
        dock: getComputedStyle(document.querySelector('.rvan-member-dock')).backgroundColor,
        frame: getComputedStyle(scanner.querySelector('.rvan-camera-frame'), '::after').borderTopStyle,
        cameraInactive: scanner.querySelector('video').srcObject === null && !scanner.querySelector('video').hasAttribute('src'),
      }));
      assert.equal(scannerStyle.background, scannerStyle.header);
      assert.equal(scannerStyle.action, scannerStyle.dock);
      assert.equal(scannerStyle.frame, 'solid');
      assert.equal(scannerStyle.cameraInactive, true);
      assert.equal(await page.evaluate(() => window.fixture.cameraRequests), 0);
      if (screenshotDir) {
        await el('scanner').evaluate(scanner => scanner.scrollIntoView({ block: 'center' }));
        await el('scanner').screenshot({ path: path.join(screenshotDir, 'scanner-style-reference-390.png') });
      }
      checks += 6;
      assert.deepEqual(errors, []);
      console.log(JSON.stringify({ checks: checks + 1, viewports: [320, 390, 768, 1440], hostedWrites: 0, cameraRequests: 0 }));
      return;
    }

    await el('scan').click();
    await page.waitForFunction(() => window.fixture.calls.some(call => call.name === 'lookup_my_nutrition_barcode'));
    const firstScan = await page.evaluate(() => window.fixture);
    assert.deepEqual(firstScan.calls.find(call => call.name === 'lookup_my_nutrition_barcode').args, { p_barcode: code });
    assert.equal(firstScan.cameraRequests, 1);
    assert.equal(firstScan.tracksStopped, 1);
    assert.equal(firstScan.entries.length, 0);
    checks += 4;

    await el('log-form').getByRole('button', { name: 'Add to Diary' }).click();
    await el('summary').getByText('40 kcal', { exact: true }).waitFor();
    assert.match(await el('diary-list').innerText(), /Fixture apple slices/);
    assert.deepEqual(await page.evaluate(() => window.fixture.calls.find(call => call.name === 'log_my_client_nutrition_item').args), {
      p_log_date: await el('date').inputValue(), p_meal_slot: 'breakfast', p_source_type: 'food',
      p_source_id: food.id, p_quantity: 1, p_note: null,
    });
    checks += 3;

    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 920 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}px page overflow`);
      for (const id of ['search', 'barcode', 'scan', 'manual', 'slot', 'quantity']) {
        assert.equal(await el(id).isVisible(), true, `${id} at ${width}px`);
      }
      checks += 7;
    }

    await newDiary();
    await page.evaluate(() => { window.fixture.frameReady = false; });
    await el('scan').click();
    await page.waitForFunction(() => window.fixture.cameraRequests === 1);
    await el('scan-cancel').click();
    await page.waitForFunction(() => window.fixture.tracksStopped === 1);
    assert.equal(await page.evaluate(() => window.fixture.calls.some(call => call.name === 'lookup_my_nutrition_barcode')), false);
    assert.equal(await el('barcode').isEnabled(), true);
    checks += 2;

    await newDiary();
    await page.evaluate(() => { window.BarcodeDetector = undefined; });
    await el('scan').click();
    await page.getByText(/scanning.*(?:unavailable|not supported)|(?:unavailable|not supported).*scanning/i).waitFor();
    assert.equal(await el('barcode').isEnabled(), true);
    assert.equal(await el('search').isEnabled(), true);
    assert.equal(await el('manual').isEnabled(), true);
    checks += 3;

    await newDiary();
    await page.evaluate(() => { window.fixture.frameReady = false; });
    await el('scan').click();
    await page.waitForFunction(() => window.fixture.cameraRequests === 1);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('link', { name: 'Go to member sign-in' }).waitFor();
    assert.equal(await page.evaluate(() => window.fixture.tracksStopped), 1);
    assert.equal(await el('diary-card').count(), 0);
    checks += 3;

    for (const [access, copiedText] of [['denied', 'Nutrition is unavailable for this account.'], ['signed-out', 'Sign in to open your nutrition diary.']]) {
      await page.goto(`${appOrigin}/member/nutrition/?fixtureAccess=${access}`);
      await page.getByText(copiedText, { exact: true }).waitFor();
      assert.equal(await el('diary-card').count(), 0);
      assert.equal(await page.evaluate(() => window.fixture.calls.some(call => call.name === 'get_my_client_nutrition')), false);
      checks += 3;
    }

    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ checks: checks + 1, viewports: [320, 390, 768, 1440], hostedWrites: 0 }));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
