const test = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, mkdtempSync, readFileSync, rmSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { JSDOM } = require('jsdom');

test('the nutrition preview binds its commit to the isolated project without checkout assets', t => {
  const { build } = require('../scripts/build-site.cjs');
  const { config } = require('../scripts/staging/config.cjs');
  const dir = mkdtempSync(path.join(os.tmpdir(), 'rva-nutrition-preview-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const output = path.join(dir, 'dist');
  const alias = 'https://deploy-preview-287--revitalizedacademy.netlify.app';
  const immutable = `https://${'a'.repeat(24)}--revitalizedacademy.netlify.app`;
  const projectRef = 'ferlxtisjxdvkjkgkqiy';
  const env = {
    NETLIFY: 'true', CONTEXT: 'deploy-preview', SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
    REVIEW_ID: '287', HEAD: 'codex/rva-client-build-round-9-food-barcode', COMMIT_REF: 'b'.repeat(40),
    DEPLOY_PRIME_URL: alias, DEPLOY_URL: immutable, RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'sb_publishable_fixture',
  };
  assert.equal(build(env, output).environment, 'staging');
  assert.deepEqual(config(env).allowedOrigins, [alias, immutable]);
  assert.equal(config(env).paymentMode, 'synthetic');
  assert.deepEqual(JSON.parse(readFileSync(path.join(output, 'nutrition-preview-build.json'), 'utf8')),
    { commit: env.COMMIT_REF, projectRef });
  assert.match(readFileSync(path.join(output, '_headers'), 'utf8'),
    /connect-src 'self' https:\/\/ferlxtisjxdvkjkgkqiy\.supabase\.co wss:\/\/ferlxtisjxdvkjkgkqiy\.supabase\.co;/);
  assert.equal(existsSync(path.join(output, 'member/nutrition/index.html')), true);
  for (const unsafePath of ['pay/index.html', 'netlify', 'supabase']) {
    assert.equal(existsSync(path.join(output, unsafePath)), false);
  }
  for (const unsafe of [
    { CONTEXT: 'production' }, { SITE_ID: 'different-site' }, { HEAD: 'main' },
    { REVIEW_ID: '286' }, { DEPLOY_PRIME_URL: 'https://revitalizedacademy.com' }, { DEPLOY_URL: alias },
  ]) {
    assert.throws(() => config({ ...env, ...unsafe }));
  }
});

const source = readFileSync(path.join(__dirname, '../member/client-nutrition.js'), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));

const apple = {
  id: 'apple-record', name: 'Apple slices', brand: 'Test pantry', serving_size: 2,
  serving_unit: 'pieces', grams_per_serving: 100, nutrition: { energy_kcal: 50, fat_g: 0 },
};
const unverified = {
  id: 'unknown-record', name: '<img src=x> Unverified food', serving_size: 1,
  serving_unit: 'serving', nutrition: {},
};
const barcode = '0012345678905';
const names = {
  read: 'get_my_client_nutrition', search: 'search_my_nutrition_foods',
  lookup: 'lookup_my_nutrition_barcode', write: 'log_my_client_nutrition_item',
};

function fixture(t, { foods = [], recipes = [], handlers = {}, ...mountOptions } = {}) {
  const dom = new JSDOM('<main></main>', { runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const { window } = dom;
  const root = window.document.querySelector('main');
  const calls = [];
  const items = [];
  const client = {
    async rpc(name, args) {
      calls.push({ name, args: JSON.parse(JSON.stringify(args)) });
      if (Object.hasOwn(handlers, name)) return handlers[name](args);
      if (name === names.read) {
        const ownItems = items.filter(item => item.date === args.p_log_date);
        const totals = {};
        for (const item of ownItems) {
          for (const [key, value] of Object.entries(item.nutrients)) totals[key] = (totals[key] ?? 0) + value;
        }
        return { data: {
          day: { date: args.p_log_date, items: ownItems, totals, targets: [] },
          sources: { foods, recipes }, trends: [], plan: null,
        } };
      }
      if (name === names.search) return { data: [apple] };
      if (name === names.lookup) return { data: apple };
      if (name === names.write) {
        const food = [apple, unverified].find(row => row.id === args.p_source_id);
        const nutrients = Object.fromEntries(Object.entries(food?.nutrition ?? {})
          .map(([key, value]) => [key, value * args.p_quantity]));
        const id = `entry-${items.length + 1}`;
        items.push({
          id, date: args.p_log_date, meal_slot: args.p_meal_slot, label: food?.name ?? args.p_custom_label,
          quantity: args.p_quantity, serving_quantity: food?.serving_size ?? 1,
          serving_unit: food?.serving_unit ?? 'serving', note: args.p_note, nutrients, can_remove: true,
        });
        return { data: id };
      }
      throw new Error(`Unexpected RPC ${name}`);
    },
  };
  window.eval(source);
  const dispose = window.RVAClientNutrition.mount({ root, client, ...mountOptions });
  const el = id => root.querySelector(`[data-nutrition="${id}"]`);
  const submit = id => el(id).dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  function set(id, value) {
    el(id).value = value;
    el(id).dispatchEvent(new window.Event('input', { bubbles: true }));
    el(id).dispatchEvent(new window.Event('change', { bubbles: true }));
  }
  function find(query) {
    set('search', query);
    submit('search-form');
  }
  function lookup(code) {
    set('barcode', code);
    submit('barcode-form');
  }
  return { root, calls, el, set, find, lookup, submit, dispose };
}

function selectSearchResult(f, label) {
  const button = [...f.el('results').querySelectorAll('button')].find(node => node.textContent.includes(label));
  assert.ok(button, `Expected a result button containing ${label}`);
  button.click();
}

function writeArgs(f) {
  return f.calls.filter(call => call.name === names.write).map(call => call.args);
}

test('catalog search and typed barcode log the same food through the existing diary write and summary', async t => {
  const f = fixture(t);
  await flush();
  f.find('Apple slices');
  await flush();
  assert.deepEqual(f.calls.find(call => call.name === names.search).args, { p_query: 'Apple slices' });
  assert.equal(writeArgs(f).length, 0);
  selectSearchResult(f, apple.name);
  assert.match(f.el('source-state').textContent, /2 pieces.*100 g/);
  f.set('slot', 'lunch');
  f.set('quantity', '1.5');
  f.set('note', '  Packed lunch  ');
  f.submit('log-form');
  await flush();
  assert.match(f.el('summary').textContent, /75 kcal/);
  assert.match(f.el('diary-list').textContent, /Apple slices/);

  f.lookup(barcode);
  await flush();
  assert.deepEqual(f.calls.find(call => call.name === names.lookup).args, { p_barcode: barcode });
  assert.equal(writeArgs(f).length, 1);
  assert.match(f.el('source-state').textContent, /2 pieces.*100 g/);
  f.set('slot', 'lunch');
  f.set('quantity', '1.5');
  f.set('note', 'Packed lunch');
  f.submit('log-form');
  await flush();

  const expected = {
    p_log_date: f.el('date').value, p_meal_slot: 'lunch', p_source_type: 'food',
    p_source_id: apple.id, p_quantity: 1.5, p_note: 'Packed lunch',
  };
  assert.deepEqual(writeArgs(f), [expected, expected]);
  assert.equal(f.calls.filter(call => call.name === names.read).length, 3);
  assert.match(f.el('summary').textContent, /150 kcal/);
  assert.match(f.el('summary').textContent, /0 g/);
});

test('search never renders source names as markup or missing nutrients as measured values', async t => {
  const f = fixture(t, { handlers: { [names.search]: () => ({ data: [unverified] }) } });
  await flush();
  f.find('Unverified food');
  await flush();
  assert.match(f.el('results').textContent, /<img src=x> Unverified food/);
  assert.equal(f.el('results').querySelector('img'), null);
  selectSearchResult(f, 'Unverified food');
  assert.match(f.el('source-state').textContent, /nutri(?:ent|tion).*unavailable|no verified/i);
  f.submit('log-form');
  await flush();
  assert.match(f.el('diary-list').textContent, /Nutrient values unavailable/);
  assert.match(f.el('summary').textContent, /Not logged/);
  assert.doesNotMatch(f.el('summary').textContent, /0 kcal/);
});

test('empty catalog search keeps barcode entry and manual food logging available', async t => {
  const f = fixture(t, { handlers: { [names.search]: () => ({ data: [] }) } });
  await flush();
  f.find('Unlisted meal');
  await flush();
  assert.match(f.el('find-status').textContent, /no .*?(?:foods|results|matches|found)|no match/i);
  assert.equal(f.el('barcode').disabled, false);
  assert.equal(f.el('manual').disabled, false);

  f.el('manual').click();
  f.set('manual-label', '  Unlisted meal  ');
  f.set('quantity', '0.5');
  f.set('slot', 'dinner');
  f.submit('log-form');
  await flush();
  assert.deepEqual(writeArgs(f), [{
    p_log_date: f.el('date').value, p_meal_slot: 'dinner', p_source_type: 'manual',
    p_source_id: null, p_custom_label: 'Unlisted meal', p_quantity: 0.5, p_note: null,
  }]);
  assert.match(f.el('diary-list').textContent, /Unlisted meal/);
  assert.match(f.el('diary-list').textContent, /Nutrient values unavailable/);
  assert.match(f.el('summary').textContent, /Not logged/);
});

for (const [state, handler, message] of [
  ['unmatched', () => ({ data: null }), /no .*?(?:found|match)|could not .*?find/i],
  ['invalid checksum', () => ({ error: { code: '22023', message: 'internal transport details' } }), /barcode not recognized/i],
  ['unavailable', () => ({ error: { message: 'internal transport details' } }), /lookup .*?unavailable|lookup .*?failed|could not .*?look/i],
]) {
  test(`${state} barcode lookup prevents an accidental write and still offers search and manual entry`, async t => {
    const f = fixture(t, { handlers: { [names.lookup]: handler } });
    await flush();
    f.find('Apple slices');
    await flush();
    selectSearchResult(f, apple.name);
    f.lookup(barcode);
    await flush();
    assert.match(f.root.textContent, message);
    assert.doesNotMatch(f.root.textContent, /internal transport details/);
    assert.equal(f.el('search').disabled, false);
    assert.equal(f.el('manual').disabled, false);
    f.submit('log-form');
    assert.equal(writeArgs(f).length, 0);
  });
}

test('malformed barcode cannot dispatch a lookup or diary write', async t => {
  const f = fixture(t);
  await flush();
  f.lookup('not-a-code');
  await flush();
  assert.equal(f.calls.filter(call => call.name === names.lookup).length, 0);
  assert.equal(writeArgs(f).length, 0);
  assert.equal(f.el('manual').disabled, false);
});

test('pending catalog result cannot overwrite a new diary day or populate a disposed client surface', async t => {
  let finishSearch;
  let finishLookup;
  const f = fixture(t, { handlers: {
    [names.search]: () => new Promise(resolve => { finishSearch = resolve; }),
    [names.lookup]: () => new Promise(resolve => { finishLookup = resolve; }),
  } });
  await flush();
  f.find('Apple');
  f.el('prev').click();
  await flush();
  finishSearch({ data: [apple] });
  await flush();
  assert.doesNotMatch(f.el('results').textContent, /Apple slices/);
  f.lookup(barcode);
  f.dispose();
  finishLookup({ data: apple });
  await flush();
  assert.equal(f.root.childElementCount, 0);
  assert.equal(writeArgs(f).length, 0);
});

test('write in flight blocks a repeated submission and only refreshes after confirmation', async t => {
  let finishWrite;
  const f = fixture(t, { handlers: {
    [names.write]: () => new Promise(resolve => { finishWrite = resolve; }),
  } });
  await flush();
  f.lookup(barcode);
  await flush();
  f.submit('log-form');
  f.submit('log-form');
  assert.equal(writeArgs(f).length, 1);
  assert.equal(f.calls.filter(call => call.name === names.read).length, 1);
  assert.equal(f.el('prev').disabled, true);
  finishWrite({ data: 'confirmed-id' });
  await flush();
  assert.equal(f.calls.filter(call => call.name === names.read).length, 2);
  assert.match(f.el('diary-status').textContent, /Entry added to your diary/);
});

const scannerSource = readFileSync(path.join(__dirname, '../member/member-barcode-scanner.js'));
const scannerModule = import(`data:text/javascript;base64,${scannerSource.toString('base64')}`);

async function cameraFixture(t) {
  const { scanBarcode } = await scannerModule;
  const dom = new JSDOM('<video></video>', { pretendToBeVisual: true });
  t.after(() => dom.window.close());
  const { window } = dom;
  const video = window.document.querySelector('video');
  const track = new window.EventTarget();
  const stats = { requested: 0, stopped: 0 };
  track.stop = () => { stats.stopped++; };
  const stream = { getTracks: () => [track] };
  video.play = async () => {};
  video.pause = () => {};
  Object.defineProperty(video, 'readyState', { value: video.HAVE_CURRENT_DATA });
  window.BarcodeDetector = class {
    static async getSupportedFormats() { return ['ean_13']; }
    async detect() { return []; }
  };
  const camera = {
    async getUserMedia() {
      stats.requested++;
      return stream;
    },
  };
  Object.defineProperty(window.navigator, 'mediaDevices', { value: camera });
  return { window, video, stream, stats, camera, scan: options => scanBarcode(video, options) };
}

test('a detector without supported food symbologies falls back without requesting its camera', async t => {
  const f = await cameraFixture(t);
  f.window.BarcodeDetector.getSupportedFormats = async () => ['qr_code'];
  await assert.rejects(f.scan(), /scanning is unavailable.*Enter the barcode/);
  assert.equal(f.stats.requested, 0);
});

test('camera permission denial gives an actionable fallback without leaking the browser error', async t => {
  const f = await cameraFixture(t);
  f.camera.getUserMedia = async () => { throw new DOMException('Browser permission details', 'NotAllowedError'); };
  await assert.rejects(f.scan(), { message: 'Camera access was blocked. Enter the barcode instead.' });
});

test('closing the scanner while permission is pending stops a late camera stream', async t => {
  const f = await cameraFixture(t);
  const controller = new AbortController();
  const permission = Promise.withResolvers();
  f.camera.getUserMedia = () => {
    f.stats.requested++;
    return permission.promise;
  };
  const result = f.scan({ signal: controller.signal });
  await flush();
  assert.equal(f.stats.requested, 1);
  controller.abort();
  await assert.rejects(result, { name: 'AbortError' });
  permission.resolve(f.stream);
  await flush();
  assert.equal(f.stats.stopped, 1);
  assert.equal(f.video.srcObject, undefined);
});

test('detaching the active preview aborts a pending detection and releases the camera', async t => {
  const f = await cameraFixture(t);
  const detection = Promise.withResolvers();
  f.window.BarcodeDetector.prototype.detect = () => detection.promise;
  const result = f.scan();
  await flush();
  assert.equal(f.video.srcObject, f.stream);
  f.video.remove();
  await assert.rejects(result, { name: 'AbortError' });
  assert.equal(f.stats.stopped, 1);
  detection.resolve([{ rawValue: barcode }]);
});

test('multiple visible barcodes do not choose a food code and the scan times out', async t => {
  const f = await cameraFixture(t);
  const schedule = f.window.setTimeout.bind(f.window);
  f.window.setTimeout = (callback, delay) => schedule(callback, delay === 30_000 ? 5 : delay);
  f.window.BarcodeDetector.prototype.detect = async () => [{ rawValue: barcode }, { rawValue: '4006381333931' }];
  await assert.rejects(f.scan(), /No barcode was detected.*Enter the barcode/);
  assert.equal(f.stats.stopped, 1);
});
