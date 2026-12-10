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
  assert.match(root.textContent, /Resting pulse62 bpmDevice · Apple Health/);
  root.querySelector('[name="steps"]').value = '6700';
  root.querySelector('form').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
  await flush();
  assert.equal(saved.length, 1);
  assert.match(root.textContent, /Reading saved/);
  assert.match(root.querySelector('tbody').textContent, /6[,.]?700Entered/);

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

function chooseReading(dom, root, key) {
  const select = root.querySelector('[name="reading-type"]');
  select.value = key;
  select.dispatchEvent(new dom.window.Event('change'));
  const fieldset = root.querySelector('fieldset:not([hidden])');
  assert.ok(fieldset);
  assert.equal(fieldset.disabled, false);
  return fieldset;
}

function setReadings(root, values) {
  for (const [key, value] of Object.entries(values)) root.querySelector(`[name="${key}"]`).value = value;
}

function submitReading(dom, root) {
  root.querySelector('form').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
  return flush();
}

test('every new signal has an optional manual path with its canonical metric and unit', async t => {
  const { dom, root, devices } = browser(t);
  const batches = [];
  devices.mount({ root, client: { async rpc(name, input) {
    if (name === 'get_my_wave2_device_profile') return { data: { readings: [], connections: [] } };
    assert.equal(name, 'save_my_wave2_device_readings');
    assert.equal(input.p_source, 'manual');
    batches.push(plain(input.p_readings));
    return { data: input.p_readings.length };
  } } });
  await flush();

  const cases = [
    ['activity', { steps: '500', active_minutes: '0', workouts: '2' }],
    ['activity', { active_minutes: '22.5' }],
    ['sleep', { sleep_hours: '7' }],
    ['sleep', { sleep_hours: '7.25', sleep_light_minutes: '100.5', sleep_deep_minutes: '75', sleep_rem_minutes: '95', sleep_awake_minutes: '25', sleep_unclassified_minutes: '10' }],
    ['heart', { resting_heart_rate: '57.2', heart_rate: '65', heart_rate_variability_sdnn: '48.2', heart_rate_variability_rmssd: '63.7' }],
    ['workout', { workout_heart_rate: '122.8' }],
    ['breathing', { oxygen_saturation: '96.2', respiratory_rate: '14.4' }],
    ['temperature', { skin_temperature_c: '35.4', skin_temperature_delta_c: '-0.3' }],
    ['weight', { bmi: '24.5' }],
  ];
  for (const [key, values] of cases) {
    const fieldset = chooseReading(dom, root, key);
    setReadings(fieldset, values);
    await submitReading(dom, root);
    assert.ok([...fieldset.querySelectorAll('input')].every(input => input.value === ''));
    assert.deepEqual(Object.fromEntries(batches.at(-1).map(reading => [reading.metric_key, reading.value])),
      Object.fromEntries(Object.entries(values).map(([metric, value]) => [metric === 'sleep_hours' ? 'sleep_duration' : metric, Number(value)])));
  }

  setReadings(chooseReading(dom, root, 'weight'), { weight: '165' });
  await submitReading(dom, root);
  assert.equal(batches.at(-1)[0].value, 165);

  const fieldset = chooseReading(dom, root, 'weight');
  const units = fieldset.querySelector('[name="weight-unit"]');
  units.value = 'kg';
  units.dispatchEvent(new dom.window.Event('change'));
  setReadings(fieldset, { weight: '70', bmi: '25' });
  await submitReading(dom, root);
  assert.deepEqual(batches.at(-1).map(row => [row.metric_key, row.value]), [['weight', 154.32], ['bmi', 25]]);
  assert.equal(batches.length, cases.length + 2);
});

test('blood pressure is paired, retry-safe and presented as cuff readings only', async t => {
  const { dom, root, devices } = browser(t);
  const batches = [];
  const staged = [
    { metric_key: 'blood_pressure_systolic', recorded_at: '2026-12-08T12:00:00Z', value: 120, unit: 'mmHg', source: 'sync', source_kind: 'cuff', provider_key: 'health_connect' },
    { metric_key: 'blood_pressure_systolic', recorded_at: '2026-12-09T12:00:00Z', value: 99, unit: 'mmHg', source: 'sync', source_kind: 'device', provider: 'Watch source' },
  ];
  devices.mount({ root, client: { async rpc(name, input) {
    if (name === 'get_my_wave2_device_profile') return { data: { readings: staged, connections: [] } };
    batches.push(plain(input.p_readings));
    if (batches.length === 1) return { error: true };
    staged.push(...input.p_readings.map(row => ({ ...row, recorded_at: row.day + 'T12:00:00Z', unit: 'mmHg', source: input.p_source })));
    return { data: input.p_readings.length };
  } } });
  await flush();
  assert.match(root.querySelector('tbody').textContent, /120 mmHgConnected cuff · Android Health Connect/);
  assert.doesNotMatch(root.querySelector('tbody').textContent, /Watch source|99 mmHg/);

  const bp = chooseReading(dom, root, 'bp');
  assert.match(bp.textContent, /Use a blood pressure cuff/);
  assert.equal(bp.querySelector('a').getAttribute('href'), '/member/account/#wearables');
  setReadings(bp, { blood_pressure_systolic: '117' });
  await submitReading(dom, root);
  assert.match(root.textContent, /Enter both blood pressure numbers/);
  setReadings(bp, { blood_pressure_diastolic: '125' });
  await submitReading(dom, root);
  assert.match(root.textContent, /top number must be greater/);
  assert.equal(batches.length, 0);

  setReadings(bp, { blood_pressure_diastolic: '76' });
  await submitReading(dom, root);
  assert.match(root.textContent, /could not be saved/);
  assert.equal(bp.querySelector('[name="blood_pressure_diastolic"]').value, '76');
  await submitReading(dom, root);
  assert.deepEqual(batches[0], batches[1]);
  assert.deepEqual(batches[1].map(row => [row.metric_key, row.value]), [['blood_pressure_systolic', 117], ['blood_pressure_diastolic', 76]]);
  assert.equal(batches[1][0].day, batches[1][1].day);
  assert.match(root.querySelector('tbody').textContent, /117 mmHgEntered from cuff/);
  assert.match(root.querySelector('tbody').textContent, /76 mmHgEntered from cuff/);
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
