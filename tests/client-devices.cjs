const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { setImmediate: flush } = require('node:timers/promises');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const page = readFileSync('member/client-devices.js', 'utf8');
const html = readFileSync('member/app/index.html', 'utf8');
const shell = readFileSync('member/app/client-shell.js', 'utf8');
const home = readFileSync('member/app/client-home.js', 'utf8');
const header = 'date,steps,sleep_hours,active_minutes';
const fixedDay = '2026-12-08';
const limits = { start: '2026-09-11', end: fixedDay };

function browser(t) {
  const dom = new JSDOM('<main></main>', { runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  dom.window.eval(page);
  return { dom, root: dom.window.document.querySelector('main'), devices: dom.window.RVAClientDevices };
}

const plain = value => JSON.parse(JSON.stringify(value));

function waitForClick(root, label) {
  return [...root.querySelectorAll('button')].find(button => button.textContent === label);
}

test('the existing client shell loads and links Devices only in staging and local contexts', () => {
  assert.match(html, /\/member\/client-devices\.css/);
  assert.match(html, /\/member\/client-devices\.js/);
  assert.match(home, /devices: \['staging', 'local'\]\.includes\(window\.RVA_ENV\?\.environment\)/);
  assert.match(shell, /Device readings.*#devices/);
  const manifest = JSON.parse(readFileSync('config/public-files.json', 'utf8'));
  assert.ok(manifest.includes('member/client-devices.js') && manifest.includes('member/client-devices.css'));
});

test('the daily CSV accepts explicit zero and omits absent values', t => {
  const { devices } = browser(t);
  const rows = devices.parseDailyCSV(`\ufeff${header}\r\n${fixedDay},0,7.5,\r\n2026-12-07,,,24`, limits);
  assert.deepEqual(plain(rows), [
    { metric_key: 'steps', day: fixedDay, value: 0 },
    { metric_key: 'sleep_duration', day: fixedDay, value: 7.5 },
    { metric_key: 'active_minutes', day: '2026-12-07', value: 24 },
  ]);
});

test('the daily CSV rejects duplicate dates, malformed rows, unsupported values and impossible dates', t => {
  const { devices } = browser(t);
  for (const [input, expected] of [
    [`invalid\n${fixedDay},1,2,3`, /headers/],
    [`${header}\n${fixedDay},1,2`, /four columns/],
    [`${header}\n${fixedDay},1,,\n${fixedDay},,2,`, /repeats/],
    [`${header}\n${fixedDay},2.3,,`, /whole number/],
    [`${header}\n${fixedDay},,25,`, /Sleep duration/],
    [`${header}\n${fixedDay},,,`, /Add at least one/],
    [`${header}\n2026-11-31,1,,`, /past 90 days/],
    [`${header}\n2026-12-09,1,,`, /past 90 days/],
    [`${header}\n${fixedDay},=2,,`, /Steps/],
  ]) assert.throws(() => devices.parseDailyCSV(input, limits), expected);
});

test('manual and confirmed CSV readings persist through the RPC and show their distinct source with device history', async t => {
  const { dom, root, devices } = browser(t);
  const saved = [];
  const observed = { metric_key: 'resting_heart_rate', recorded_at: '2026-12-08T12:00:00Z', unit: 'bpm', value: 62, source: 'sync', provider: 'Apple Health' };
  const client = { rpc(name, input) {
    if (name === 'get_my_wave2_device_profile') {
      return Promise.resolve({ data: { readings: [...saved, observed], connections: [
        { provider_key: 'apple_health', status: 'pending', last_successful_sync_at: null },
        { provider_key: 'health_connect', status: 'connected', last_successful_sync_at: observed.recorded_at },
      ] } });
    }
    assert.equal(name, 'save_my_wave2_device_readings');
    saved.push(...input.p_readings.map(row => ({ ...row, recorded_at: row.day + 'T12:00:00Z', source: input.p_source })));
    return Promise.resolve({ data: input.p_readings.length });
  } };
  devices.mount({ root, client });
  await flush();
  assert.match(root.textContent, /Apple HealthRequires an iPhone app/);
  assert.match(root.textContent, /Android Health ConnectLast sync/);
  assert.match(root.textContent, /Resting heart rate62 bpmApple Health/);
  root.querySelector('[name="steps"]').value = '6700';
  root.querySelector('form').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
  await flush();
  assert.equal(saved.length, 1);
  assert.match(root.textContent, /Reading saved/);
  assert.match(root.querySelector('tbody').textContent, /6[,.]?700Manual entry/);

  const date = root.querySelector('[name="reading-date"]').value;
  const csv = root.querySelector('input[type="file"]');
  Object.defineProperty(csv, 'files', { value: [{ size: 65, text: async () => `${header}\n${date},,7.25,30` }] });
  csv.dispatchEvent(new dom.window.Event('change'));
  await flush();
  assert.equal(saved.length, 1);
  assert.match(root.textContent, /2 readings ready to save/);
  waitForClick(root, 'Save imported readings').click();
  await flush();
  assert.equal(saved.length, 3);
  assert.match(root.querySelector('tbody').textContent, /Sleep duration7.25CSV import/);
  assert.match(root.querySelector('tbody').textContent, /Active minutes30CSV import/);
});

test('a failed history request can be retried and an old view cannot receive a new response', async t => {
  const { root, devices } = browser(t);
  let next;
  const dispose = devices.mount({ root, client: { rpc() {
    return new Promise(resolve => { next = resolve; });
  } } });
  next({ error: true });
  await flush();
  assert.match(root.textContent, /Reading history could not be loaded/);
  waitForClick(root, 'Retry').click();
  dispose();
  next({ data: { readings: [], connections: [] } });
  await flush();
  assert.match(root.textContent, /Reading history could not be loaded/);
});
