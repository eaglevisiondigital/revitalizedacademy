// Exercises the built client route with loopback-only, synthetic Auth, catalog and camera fixtures.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.RVA_PLAYWRIGHT_PATH || 'playwright');

const root = path.resolve(process.env.RVA_NUTRITION_DIST || 'dist');
const appOrigin = process.env.RVA_NUTRITION_ORIGIN || 'http://127.0.0.1:3000';
const code = '0012345678905';
const edge = new URL(process.env.RVA_NUTRITION_EDGE || 'http://127.0.0.1:54321');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQS9EAAAFOAKuxTeReAAAAAElFTkSuQmCC', 'base64');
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
      if (name === 'get_my_client_migration_habits') return { data: [] };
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
      if (name === 'log_my_client_nutrition_item') {
        const id = `fixture-entry-${state.entries.length + 1}`;
        state.entries.push({
          id, label: food.name, meal_slot: args.p_meal_slot, quantity: args.p_quantity,
          serving_quantity: food.serving_size, serving_unit: food.serving_unit, nutrients: food.nutrition,
        });
        return { data: id };
      }
      if (name === 'log_my_client_meal_photo') {
        if (!state.entries.some(entry => entry.id === args.p_request_id)) {
          state.entries.push({ id: args.p_request_id, label: args.p_label, meal_slot: args.p_meal_slot,
            quantity: 1, serving_quantity: 1, serving_unit: 'meal', nutrients: args.p_estimate, source: 'photo' });
        }
        if (state.losePhotoWriteResponse) {
          state.losePhotoWriteResponse = false;
          return { error: { message: 'Socket closed after write' } };
        }
        return { data: args.p_request_id };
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
    let providerConnected = true;
    const uploads = [];
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.endsWith('/supabase.min.js')) {
        return route.fulfill({ status: 200, contentType: 'text/javascript', body: '/* synthetic client supplied by fixture */' });
      }
      if (url.origin === edge.origin && url.pathname === '/functions/v1/meal-photo-analysis') {
        const headers = {
          'Access-Control-Allow-Origin': appOrigin,
          'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-rva-meal-context',
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
        };
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        uploads.push({ body: route.request().postDataBuffer(), headers: route.request().headers() });
        return route.fulfill({ headers, status: providerConnected ? 200 : 503, contentType: 'application/json',
          body: JSON.stringify(providerConnected
            ? { label: 'Synthetic review bowl', nutrients: { energy_kcal: 460, protein_g: 24, fat_g: 0 } }
            : { error: 'provider_not_configured' }),
        });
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
    await page.goto(`${appOrigin}/member/app/`);
    await page.getByRole('navigation', { name: 'Client workspace' }).getByRole('link', { name: 'Nutrition' }).click();
    await el('search').waitFor();
    assert.equal(new URL(page.url()).hash, '#nutrition');
    assert.equal(await page.getByRole('button', { name: 'Take photo' }).isVisible(), true);
    checks += 2;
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

    await page.goto(`${appOrigin}/member/app/#nutrition`);
    await el('voice').click();
    await page.getByText(/Food selected/).waitFor();
    assert.equal(await page.evaluate(() => window.fixture.localSpeech), true);
    assert.equal(await el('source').inputValue(), `food:${food.id}`);
    assert.equal(await page.evaluate(() => window.fixture.entries.length), 0);
    await el('log-form').getByRole('button', { name: 'Add to Diary' }).click();
    await el('summary').getByText('40 kcal', { exact: true }).waitFor();
    checks += 4;

    const photo = id => page.locator(`[data-photo="${id}"]`);
    const chooseImage = async (button = 'choose') => {
      const pendingChooser = page.waitForEvent('filechooser');
      await photo(button).click();
      const chooser = await pendingChooser;
      await chooser.setFiles({ name: 'synthetic-photo.png', mimeType: 'image/png', buffer: png });
    };
    assert.equal(await photo('camera').getAttribute('capture'), 'environment');
    assert.equal(await photo('context').isVisible(), false);
    checks += 2;
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 920 });
      await chooseImage(width === 390 ? 'take' : 'choose');
      await page.waitForFunction(() => document.querySelector('[data-photo="image"]').naturalWidth > 0);
      assert.equal(await photo('context').isVisible(), true);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}px meal details overflow`);
      await photo('analyze').click();
      await photo('review').waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}px photo review overflow`);
      assert.equal(await photo('label').inputValue(), 'Synthetic review bowl');
      assert.match(await photo('nutrients').innerText(), /460 kcal/);
      assert.match(await photo('nutrients').innerText(), /0 g/);
      assert.equal(await page.evaluate(() => window.fixture.entries.length), 1);
      await photo('discard').click();
      assert.equal(await photo('review').isVisible(), false);
      assert.equal(await photo('preview').isVisible(), false);
      checks += 9;
    }
    await chooseImage();
    await photo('description').fill('1 tasse de riz, légumes et poulet');
    await photo('preparation').selectOption('restaurant');
    await photo('cooking-oil').fill('Olive oil');
    await photo('analyze').click();
    await photo('review').waitFor();
    await photo('edit').click();
    assert.equal(await photo('description').inputValue(), '1 tasse de riz, légumes et poulet');
    assert.equal(await photo('preparation').inputValue(), 'restaurant');
    await photo('cooking-oil').fill('Avocado oil');
    await photo('analyze').click();
    await photo('review').waitFor();
    await photo('slot').selectOption('lunch');
    await photo('label').fill('Confirmed synthetic bowl');
    await page.evaluate(() => { window.fixture.losePhotoWriteResponse = true; });
    await photo('save').click();
    await el('retry').waitFor();
    assert.equal(await photo('label').inputValue(), 'Confirmed synthetic bowl');
    assert.equal(await photo('save').isDisabled(), true);
    await el('retry').click();
    await el('summary').getByText('500 kcal', { exact: true }).waitFor();
    await photo('save').click();
    await el('diary-status').getByText('Meal added to your diary.', { exact: true }).waitFor();
    const photoWrites = await page.evaluate(() => window.fixture.calls.filter(call => call.name === 'log_my_client_meal_photo'));
    assert.equal(photoWrites.length, 2);
    assert.equal(photoWrites[0].args.p_request_id, photoWrites[1].args.p_request_id);
    assert.equal(await el('diary-title').evaluate(element => document.activeElement === element), true);
    assert.match(await el('diary-list').innerText(), /Confirmed synthetic bowl[\s\S]*Meal-photo estimate/);
    assert.equal(await page.evaluate(() => window.fixture.entries.length), 2);
    assert.equal(uploads.length, 6);
    assert.equal(uploads.every(({ body, headers }) => body[0] === 255 && body[1] === 216 &&
      headers.authorization === 'Bearer synthetic-token' && headers['content-type'] === 'image/jpeg'), true);
    assert.equal(uploads.slice(0, 4).some(({ headers }) => 'x-rva-meal-context' in headers), false);
    assert.deepEqual(uploads.slice(4).map(({ headers }) => JSON.parse(decodeURIComponent(headers['x-rva-meal-context']))), [
      { description: '1 tasse de riz, légumes et poulet', preparation: 'restaurant', cookingOil: 'Olive oil' },
      { description: '1 tasse de riz, légumes et poulet', preparation: 'restaurant', cookingOil: 'Avocado oil' },
    ]);
    checks += 14;

    providerConnected = false;
    await chooseImage();
    await photo('analyze').click();
    await photo('review').waitFor();
    assert.match(await photo('status').innerText(), /accepted.*unavailable/);
    await photo('label').fill('Named photo without analysis');
    await photo('save').click();
    await el('diary-list').getByText('Named photo without analysis').waitFor();
    assert.equal(await el('summary').getByText('500 kcal', { exact: true }).count(), 1);
    assert.deepEqual(await page.evaluate(() => window.fixture.entries.at(-1).nutrients), {});
    await chooseImage();
    await photo('analyze').click();
    await photo('review').waitFor();
    await el('next').click();
    assert.equal(await photo('review').isVisible(), false);
    assert.equal(await photo('label').inputValue(), '');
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
