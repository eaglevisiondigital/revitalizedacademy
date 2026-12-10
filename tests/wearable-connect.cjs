'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const read = file => readFileSync(resolve(__dirname, '..', file), 'utf8');
const receipt = { imported: 1, duplicates: 0, received: 1 };
const wait = () => new Promise(resolve => setTimeout(resolve, 10));
const buttons = root => [...root.querySelectorAll('button')];
const byText = (root, text) => buttons(root).find(node => node.textContent === text);

function fixture(t, {
  environment = 'staging',
  activeMember = true,
  bridge,
  permissions = [],
  history = [],
  page = '<main></main>',
  url = 'https://stage.example.invalid/wearables/',
} = {}) {
  const { window } = new JSDOM(page, { url, runScripts: 'outside-only' });
  t.after(() => window.close());
  const calls = [];
  let uid = 'member-a';
  window.RVA_ENV = { appOrigin: window.location.origin, environment };
  window.RVAWearableBridge = bridge;
  window.eval(read('member/wearable-connect.js'));
  const client = {
    auth: { getUser: async () => ({ data: { user: uid ? { id: uid, email_confirmed_at: '2026-12-10' } : null } }) },
    rpc: async (name, args) => {
      if (name === 'get_my_wave2_device_profile') {
        const consents = {};
        for (const row of permissions.filter(row => row.allowed)) {
          (consents[row.provider_key] ||= []).push(row.metric_key);
        }
        return { data: { consents, connections: history } };
      }
      calls.push({ name, args: args === undefined ? undefined : JSON.parse(JSON.stringify(args)) });
      if (name === 'set_my_wave2_wearable_consents') {
        permissions = [
          ...permissions.filter(row => row.provider_key !== args.p_provider_key),
          ...args.p_metric_keys.map(metric_key => ({ provider_key: args.p_provider_key, metric_key, allowed: true })),
        ];
        return { data: args.p_metric_keys };
      }
      if (name === 'sync_my_wave2_wearable_readings') return { data: receipt };
      throw new Error('Unexpected RPC ' + name);
    },
  };
  const root = window.document.querySelector('main');
  const mount = options => window.RVAWearableConnect.mount({ root, client, userId: uid, activeMember, ...options });
  return { window, calls, mount, root, client, setUser(id) { uid = id; } };
}

function healthConnect({
  supported = ['steps', 'oxygen_saturation', 'blood_pressure_systolic'],
  onPermissions = () => {},
  onSamples = () => {},
} = {}) {
  return {
    getStatus: async () => ({ provider: 'health_connect', available: true, supported }),
    requestPermissions: async ({ signals }) => {
      onPermissions([...signals]);
      return { provider: 'health_connect', permissionStatus: 'granted', granted: ['steps'] };
    },
    readSamples: async ({ signals, since }) => {
      onSamples([...signals], since);
      return { provider: 'health_connect', records: [{ metric_key: 'steps', value_numeric: 300 }, { metric_key: 'oxygen_saturation', value_numeric: 98 }] };
    },
  };
}

test('web preview is honest about permission limits and always offers manual entry', async t => {
  const { calls, mount, root } = fixture(t);
  mount();
  await wait();
  assert.match(root.textContent, /Connect your wearable/);
  assert.match(root.textContent, /This browser cannot ask for health-store permissions/);
  assert.match(root.textContent, /Blood pressure sync requires a compatible connected cuff/);
  assert.match(root.textContent, /Watch-based blood pressure is excluded/);
  assert.match(root.textContent, /SDNN/);
  assert.match(root.textContent, /RMSSD/);
  assert.equal(root.querySelector('a').getAttribute('href'), '/member/app/#devices');
  assert.equal(buttons(root).length, 0);
  assert.deepEqual(calls, []);
});

test('Android permission choices write only the selected grants, and sync checks identity and scope', async t => {
  const phone = [];
  const { calls, mount, root } = fixture(t, {
    bridge: healthConnect({
      onPermissions: signals => phone.push(['request', signals]),
      onSamples: (signals, since) => phone.push(['sample', signals, since]),
    }),
  });
  mount();
  await wait();
  assert.match(root.textContent, /Unavailable through this app and health store on this device/);
  assert.match(root.textContent, /Blood pressure from a compatible cuff/);
  assert.deepEqual([...root.querySelectorAll('label')].map(node => node.textContent), ['Steps', 'Blood oxygen (SpO₂)']);
  assert.deepEqual(phone, []);
  assert.equal(byText(root, 'Sync recent readings').disabled, true);
  for (const input of root.querySelectorAll('input')) input.click();
  byText(root, 'Allow selected readings').click();
  await wait();
  assert.deepEqual(phone, [['request', ['steps', 'oxygen_saturation']]]);
  assert.deepEqual(calls, [{
    name: 'set_my_wave2_wearable_consents', args: { p_provider_key: 'health_connect', p_metric_keys: ['steps'] },
  }]);
  byText(root, 'Sync recent readings').click();
  await wait();
  assert.deepEqual(phone[1].slice(0, 2), ['sample', ['steps']]);
  assert.match(phone[1][2], /T.*Z$/);
  assert.deepEqual(calls[1], {
    name: 'sync_my_wave2_wearable_readings',
    args: { p_provider_key: 'health_connect', p_records: [{ metric_key: 'steps', value_numeric: 300 }] },
  });
  assert.match(root.textContent, /1 reading added to Progress/);
  [...root.querySelectorAll('label')].find(label => label.textContent === 'Steps').querySelector('input').click();
  assert.equal(byText(root, 'Sync recent readings').disabled, true);
});

test('browser settings can revoke host-side consent and show an actual prior import', async t => {
  const { calls, mount, root } = fixture(t, {
    permissions: [{ provider_key: 'apple_health', metric_key: 'steps', allowed: true }],
    history: [{ provider_key: 'apple_health', last_successful_sync_at: '2026-12-10T10:00:00Z' }],
  });
  mount();
  await wait();
  assert.match(root.textContent, /Apple Health last imported/);
  byText(root, 'Turn off Apple Health sharing').click();
  await wait();
  assert.deepEqual(calls, [{
    name: 'set_my_wave2_wearable_consents', args: { p_provider_key: 'apple_health', p_metric_keys: [] },
  }]);
  assert.match(root.textContent, /Sharing is off/);
  assert.equal(byText(root, 'Turn off Apple Health sharing'), undefined);
});

test('limited onboarding may ask the phone after opt-in without uploading or saving app consent', async t => {
  const requests = [];
  const { calls, mount, root } = fixture(t, {
    activeMember: false,
    bridge: {
      getStatus: async () => ({ provider: 'apple_health', available: true, supported: ['sleep_duration'] }),
      requestPermissions: async ({ signals }) => {
        requests.push([...signals]);
        return { provider: 'apple_health', permissionStatus: 'requested' };
      },
      readSamples: async () => assert.fail('Read during restricted onboarding'),
    },
  });
  let skipped = false;
  mount({ onSkip: () => { skipped = true; } });
  await wait();
  assert.match(root.textContent, /readings stay on your device until your membership is active/);
  root.querySelector('input').click();
  byText(root, 'Allow selected readings').click();
  await wait();
  assert.match(root.textContent, /Device permission review finished/);
  assert.equal(byText(root, 'Sync recent readings'), undefined);
  byText(root, 'Skip for now').click();
  assert.equal(skipped, true);
  assert.deepEqual(requests, [['sleep_duration']]);
  assert.deepEqual(calls, []);
});

test('a changed Auth account cannot receive a previously requested native batch', async t => {
  let finishReading;
  const { calls, mount, root, setUser } = fixture(t, {
    bridge: {
      ...healthConnect(),
      readSamples: () => new Promise(resolve => { finishReading = resolve; }),
    },
    permissions: [{ provider_key: 'health_connect', metric_key: 'steps', allowed: true }],
  });
  mount();
  await wait();
  byText(root, 'Sync recent readings').click();
  await wait();
  setUser('member-b');
  finishReading({ provider: 'health_connect', records: [{ metric_key: 'steps', value_numeric: 350 }] });
  await wait();
  assert.deepEqual(calls, []);
});

test('oversized batches are rejected before upload and retain manual access', async t => {
  const { calls, mount, root } = fixture(t, {
    bridge: {
      ...healthConnect(),
      readSamples: async () => ({ provider: 'health_connect', records: Array.from({ length: 1001 }, () => ({ metric_key: 'steps' })) }),
    },
    permissions: [{ provider_key: 'health_connect', metric_key: 'steps', allowed: true }],
  });
  mount();
  await wait();
  byText(root, 'Sync recent readings').click();
  await wait();
  assert.match(root.textContent, /returned too many readings/);
  assert.deepEqual(calls, []);
  assert.equal(root.querySelector('a').getAttribute('href'), '/member/app/#devices');
});

test('production and missing runtime never mount the new panel or call the bridge', async t => {
  for (const environment of ['production', '']) {
    const { mount, root, calls } = fixture(t, {
      environment,
      bridge: { ...healthConnect(), getStatus: async () => assert.fail('Unexpected native bridge call') },
    });
    mount();
    await wait();
    assert.equal(root.children.length, 0);
    assert.deepEqual(calls, []);
  }
});

test('verified enrollment can skip the step, and sign-out clears its private surface', async t => {
  const { window, calls, client, setUser } = fixture(t, { page: read('member/onboarding/index.html') });
  let authChanged;
  const context = { access_state: 'onboarding', full_access: false, enrollments: [], agreements: [] };
  client.auth.onAuthStateChange = callback => { authChanged = callback; };
  const baseRpc = client.rpc;
  client.rpc = async (name, args) => name === 'my_onboarding_context' ? { data: context } : baseRpc(name, args);
  window.supabase = { createClient: () => client };
  window.eval(read('member/onboarding/onboarding.js'));
  const root = window.document.getElementById('onboarding-wearable');
  await wait();
  assert.equal(root.hidden, false);
  byText(root, 'Skip for now').click();
  assert.equal(root.hidden, true);
  window.document.getElementById('refresh').click();
  await wait();
  assert.equal(root.hidden, true);
  setUser(null);
  authChanged('SIGNED_OUT', null);
  assert.equal(root.textContent, '');
  assert.deepEqual(calls, []);
});

test('account #wearables waits for verified access and unmounts when the route changes', async t => {
  const { window, client } = fixture(t, {
    page: read('member/account/index.html'), url: 'https://stage.example.invalid/member/account/#wearables',
  });
  let authChanged;
  client.auth.onAuthStateChange = callback => { authChanged = callback; };
  client.from = table => ({ select: () => ({ eq: () => ({ maybeSingle: async () => {
    assert.equal(table, 'client_access');
    return { data: { status: 'active', needs_onboarding_claim: false } };
  } }) }) });
  window.supabase = { createClient: () => client };
  window.RvaMemberBilling = { mount: () => ({ load() {}, reset() {} }) };
  window.RVAMemberNotifications = { mount: () => ({ load() {}, clear() {} }) };
  window.eval(read('member/account/account.js'));
  const root = window.document.getElementById('member-wearables');
  assert.equal(root.hidden, true);
  authChanged('INITIAL_SESSION', { user: { id: 'member-a' } });
  await wait();
  assert.equal(root.hidden, false);
  assert.match(root.textContent, /Connect your wearable/);
  window.location.hash = '#billing';
  await wait();
  assert.equal(root.hidden, true);
  assert.equal(root.textContent, '');
});
