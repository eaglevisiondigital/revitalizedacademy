// Exercises the built client route with loopback-only, synthetic Auth, catalog and camera fixtures.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.RVA_PLAYWRIGHT_PATH || 'playwright');

const root = path.resolve(process.env.RVA_NUTRITION_DIST || 'dist');
const appOrigin = process.env.RVA_NUTRITION_ORIGIN || 'http://127.0.0.1:3000';
const code = '0012345678905';
const food = {
  id: 'fixture-food', name: 'Fixture apple slices', brand: 'Fixture pantry', nutrition: { energy_kcal: 40 },
  serving_size: 2, serving_unit: 'pieces', grams_per_serving: 100,
};
const mime = new Map([
  ['.css', 'text/css'], ['.js', 'text/javascript'], ['.html', 'text/html'], ['.png', 'image/png'],
]);

function mockClient({ food, code }) {
  const accessMode = new URLSearchParams(location.search).get('fixtureAccess');
  const state = window.fixture = { calls: [], entries: [], tracksStopped: 0, cameraRequests: 0, frameReady: true };
  const account = 'fixture-account';
  const user = () => state.signedOut || accessMode === 'signed-out' ? null : { id: account };
  const session = () => user() ? { user: user(), access_token: 'synthetic-token' } : null;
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
          totals: state.entries.reduce((totals, item) => {
            for (const [key, value] of Object.entries(item.nutrients)) totals[key] = (totals[key] || 0) + value;
            return totals;
          }, {}),
        },
        sources: { foods: [food], recipes: [] }, plan: null, trends: [],
      } };
      if (name === 'lookup_my_nutrition_barcode') return { data: args.p_barcode === code ? food : null };
      if (name === 'search_my_nutrition_foods') return { data: [food] };
      if (name === 'log_my_client_manual_nutrition') {
        state.entries.push({ id: args.p_request_id, label: args.p_label, meal_slot: args.p_meal_slot,
          quantity: args.p_quantity, serving_quantity: 1, serving_unit: 'serving', nutrients: args.p_nutrients });
        return { data: args.p_request_id };
      }
      if (name === 'log_my_client_nutrition_item') {
        const id = `fixture-entry-${state.entries.length + 1}`;
        const logged = args.p_source_type === 'manual'
          ? { name: args.p_custom_label, serving_size: 1, serving_unit: 'serving', nutrition: {} }
          : food;
        state.entries.push({
          id, label: logged.name, meal_slot: args.p_meal_slot, quantity: args.p_quantity,
          serving_quantity: logged.serving_size, serving_unit: logged.serving_unit, nutrients: logged.nutrition,
        });
        return { data: id };
      }
      throw Error(`Unexpected RPC ${name}`);
    },
  }) };

  window.SpeechRecognition = class {
    processLocally = false;
    static async available() { return 'available'; }
    start() {
      state.localSpeech = this.processLocally;
      this.onstart?.();
      const result = [{ transcript: food.name }];
      result.isFinal = true;
      this.onresult?.({ results: [result] });
    }
    abort() {}
  };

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
    await page.addInitScript(mockClient, { food, code });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === appOrigin && url.pathname === '/.netlify/functions/meal-photo-analysis') {
        const value = route.request().postDataJSON();
        if (value.action === 'availability') return route.fulfill({ json: { available: true } });
        assert.equal(value.origin, 'home');
        assert.equal(value.preparation, 'Grilled with olive oil');
        assert.equal(value.note, 'Lunch');
        assert.match(value.image, /^\/9j\//);
        return route.fulfill({ json: {
          label: 'Estimated lunch', foods: [{ name: 'Fixture apple', grams: 180, fdcId: 1750340 }],
          nutrients: { energy_kcal: 95, protein_g: 1, carbohydrate_g: 25, fat_g: 0 },
          note: 'Photo estimate · Home-prepped · Grilled with olive oil · Lunch',
        } });
      }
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

    await newDiary();
    await el('voice').click();
    await page.getByText(/Food selected/).waitFor();
    assert.equal(await page.evaluate(() => window.fixture.localSpeech), true);
    assert.equal(await el('source').inputValue(), `food:${food.id}`);
    assert.equal(await page.evaluate(() => window.fixture.entries.length), 0);
    await el('log-form').getByRole('button', { name: 'Add to Diary' }).click();
    await el('summary').getByText('40 kcal', { exact: true }).waitFor();
    checks += 4;

    const photo = id => page.locator(`[data-photo="${id}"]`);
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 920 });
      await page.getByRole("heading", { name: "Log a meal from a photo" }).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}px photo review overflow`);
      checks += 2;
    }
    await photo('file').setInputFiles({
      name: 'fixture.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAGElEQVR4nGNkaGAgCTCRpnxUw6iGoaQBALsfAKDg6Y6zAAAAAElFTkSuQmCC', 'base64'),
    });
    await photo('origin').selectOption('home');
    await photo('preparation').fill('Grilled with olive oil');
    await photo('note').fill('Lunch');
    await page.getByRole('button', { name: 'Estimate nutrition' }).click();
    await photo('foods').getByText('Fixture apple · 180 g · USDA #1750340').waitFor();
    assert.equal(await page.evaluate(() => window.fixture.entries.length), 1);
    await photo('slot').selectOption('lunch');
    await page.getByRole('button', { name: 'Save estimated meal' }).click();
    await el('diary-list').getByText('Estimated lunch').waitFor();
    await el('summary').getByText('135 kcal', { exact: true }).waitFor();
    const photoSave = await page.evaluate(() => window.fixture.calls.find(call => call.name === 'log_my_client_manual_nutrition').args);
    assert.equal(photoSave.p_meal_slot, 'lunch');
    assert.match(photoSave.p_note, /Home-prepped.*olive oil.*Lunch/);
    assert.equal(photoSave.p_nutrients.energy_kcal, 95);
    checks += 6;

    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ checks: checks + 1, viewports: [320, 390, 768, 1440], hostedWrites: 0 }));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
