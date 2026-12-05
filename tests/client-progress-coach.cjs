const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const read = (file) => readFileSync(join(__dirname, '..', file), 'utf8');
const html = read('portal/index.html');
const renderer = read('member/client-progress.js');
const script = read('portal/portal-health-integrations.js');
const settle = () => new Promise((resolve) => setImmediate(resolve));
const overviewRpc = 'get_coaching_client_progress';
const configuredMetricsRpc = 'admin_get_client_health_progress_review';
const metricTrendRpc = 'admin_get_client_health_metric_trend';

function progress(weight) {
  return {
    start_date: '2026-11-05',
    end_date: '2026-12-04',
    weight: [{ date: '2026-12-04', value: weight, unit: 'lb' }],
    habits: [{ date: '2026-12-04', completed: 1, total: 2 }],
    nutrition: { planned: 4, completed: 3, days_with_plan: 2, days_with_completion: 2 }
  };
}

function fixture(t, { preloaded = true } = {}) {
  const { window } = new JSDOM(html, { runScripts: 'outside-only', url: 'http://fixture.invalid/portal/' });
  t.after(() => window.close());
  const { document } = window;
  const el = (id) => document.getElementById(id);
  const calls = [];
  const permissions = new Set(['coaching.view', 'health.private.view']);
  let session = { userId: 'fixture-coach', epoch: 1 };
  const authClient = {
    from(table) {
      assert.equal(table, 'admin_client_health_integration_summary');
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: null, error: null })
      };
      return query;
    },
    rpc(name, args) {
      return new Promise((resolve, reject) => calls.push({ name, args, resolve, reject }));
    }
  };
  window.RA_PORTAL = {
    authClient,
    captureStaffSession: () => session,
    isStaffSessionCurrent: (candidate) => Boolean(candidate && candidate === session),
    hasPermission: (key) => permissions.has(key),
    showStatus: (target, value) => { target.textContent = value; },
    formatDate: (value) => value.slice(0, 10)
  };
  if (preloaded) window.eval(renderer);
  window.eval(script);
  const dispatch = (name, detail) => document.dispatchEvent(new window.CustomEvent(name, { detail }));
  const toggle = el('client-health-review-toggle');
  return {
    calls, el, permissions, toggle, dispatch, window,
    overview: el('client-health-review-overview'),
    panel: el('client-health-review-panel'),
    status: el('client-health-review-status'),
    metrics: el('client-health-review-metrics'),
    async select(contactId) {
      dispatch('ra:contact-opening');
      dispatch('ra:contact-opened', { contactId });
      await settle();
    },
    signOut() {
      session = null;
      dispatch('ra:staff-access-reset');
      dispatch('ra:contact-closed');
    }
  };
}

test('Coach Progress extends the drawer independently of wearable setup', async (t) => {
  const f = fixture(t);
  await f.select('client-a');
  assert.equal(f.calls.length, 0);
  assert.equal(f.el('client-health-integrations-section').classList.contains('hidden'), true);
  assert.equal(f.el('client-health-review-section').classList.contains('hidden'), false);
  f.toggle.click();
  assert.equal(f.toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(f.panel.getAttribute('aria-busy'), 'true');
  const [call] = f.calls;
  assert.equal(call.name, overviewRpc);
  assert.equal(call.args.p_contact_id, 'client-a');
  assert.equal(call.args.p_days, 30);
  assert.match(call.args.p_end_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(call.args.p_time_zone, Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');

  call.resolve({ data: progress(189), error: null });
  await settle();
  assert.match(f.overview.textContent, /189 lb/);
  assert.match(f.overview.textContent, /1 of 2 check-ins complete/);
  assert.match(f.overview.textContent, /3 of 4 scheduled meals complete/);
  assert.equal(f.panel.hasAttribute('aria-busy'), false);
  assert.equal(f.metrics.hidden, false);
  assert.equal(f.calls[1].name, configuredMetricsRpc);
  assert.equal(f.calls[1].args.p_contact_id, 'client-a');

  f.calls[1].resolve({ data: [{ label: 'Fixture metric', metric_key: 'resting_hr', reading_count: 1 }], error: null });
  await settle();
  assert.match(f.metrics.textContent, /Fixture metric/);
  f.el('client-health-review-list').querySelector('button').click();
  assert.equal(f.calls[2].name, metricTrendRpc);
  assert.equal(f.calls[2].args.p_contact_id, 'client-a');
  assert.equal(f.calls[2].args.p_metric_key, 'resting_hr');
  f.calls[2].resolve({ data: [{ measured_at: '2026-12-02T12:00:00Z', value_numeric: 60, unit: 'bpm' }], error: null });
  await settle();
  assert.match(f.metrics.textContent, /60 bpm/);
});

test('Coach Progress cannot open without a current staff session and both view permissions', async (t) => {
  const f = fixture(t);
  for (const permission of [...f.permissions]) {
    f.permissions.delete(permission);
    await f.select('client-a');
    f.toggle.click();
    assert.equal(f.toggle.disabled, true);
    f.permissions.add(permission);
  }
  f.signOut();
  await f.select('client-a');
  f.toggle.click();
  assert.equal(f.toggle.disabled, true);
  assert.equal(f.calls.length, 0);
});

test('Coach Progress closes before a new contact resolves and discards stale overview data', async (t) => {
  const f = fixture(t);
  await f.select('client-a');
  f.toggle.click();
  f.dispatch('ra:contact-opening');
  assert.equal(f.toggle.disabled, true);
  assert.equal(f.toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(f.status.textContent, '');

  await f.select('client-b');
  f.toggle.click();
  f.calls[1].resolve({ data: null, error: { code: '42501', message: 'Private server error' } });
  f.calls[0].resolve({ data: progress(189), error: null });
  await settle();
  assert.equal(f.overview.children.length, 0);
  assert.match(f.status.textContent, /access to this client’s progress/);
  assert.equal(f.metrics.hidden, true);
  assert.equal(f.calls.length, 2);
});

test('permission refresh clears rendered progress and cancels pending configured history', async (t) => {
  const f = fixture(t);
  await f.select('client-a');
  f.toggle.click();
  f.calls[0].resolve({ data: progress(189), error: null });
  await settle();
  assert.match(f.overview.textContent, /189 lb/);
  f.dispatch('ra:staff-access-refreshing');
  assert.equal(f.overview.children.length, 0);
  assert.equal(f.metrics.hidden, true);
  assert.equal(f.toggle.disabled, true);

  f.permissions.delete('health.private.view');
  f.dispatch('ra:permissions-loaded');
  f.calls[1].resolve({ data: [{ label: 'Late private metric' }], error: null });
  await settle();
  assert.doesNotMatch(f.metrics.textContent, /Late private metric/);
  assert.equal(f.toggle.disabled, true);
});

test('close, reopen and sign-out discard pending progress successes and errors', async (t) => {
  const f = fixture(t);
  await f.select('client-a');
  f.toggle.click();
  f.toggle.click();
  f.toggle.click();
  f.calls[0].reject(new Error('Late transport error'));
  await settle();
  assert.match(f.status.textContent, /Loading client progress/);
  f.signOut();
  f.calls[1].resolve({ data: progress(189), error: null });
  await settle();
  assert.equal(f.overview.children.length, 0);
  assert.equal(f.metrics.hidden, true);
  assert.equal(f.status.textContent, '');
  assert.equal(f.calls.length, 2);
});

test('locked static HTML retains the existing review while source assets load on an authorized request', async (t) => {
  const { window: locked } = new JSDOM(html);
  t.after(() => locked.close());
  assert.ok(locked.document.querySelector('#client-health-integrations-section #client-health-review-toggle'));
  assert.equal(locked.document.getElementById('client-health-review-section'), null);

  const f = fixture(t, { preloaded: false });
  const { window } = f;
  const assets = () => [...window.document.querySelectorAll('link[href*="client-progress"],script[src*="client-progress"]')];
  await f.select('client-a');
  f.toggle.click();
  assert.equal(assets().length, 0);
  f.calls[0].resolve({ data: null, error: { code: '42501' } });
  await settle();
  assert.equal(assets().length, 0);

  f.toggle.click();
  f.toggle.click();
  f.calls[1].resolve({ data: progress(189), error: null });
  await settle();
  assert.deepEqual(assets().map((asset) => asset.href || asset.src), [
    'http://fixture.invalid/member/client-progress.css?v=1',
    'http://fixture.invalid/member/client-progress.js?v=1'
  ]);
  assets()[1].dispatchEvent(new window.Event('error'));
  await settle();
  assert.equal(assets().length, 0);
  assert.equal(f.overview.children.length, 0);
  assert.match(f.status.textContent, /could not be loaded/);

  f.toggle.click();
  f.toggle.click();
  f.calls[2].resolve({ data: progress(190), error: null });
  await settle();
  window.eval(renderer);
  for (const asset of assets()) asset.dispatchEvent(new window.Event('load'));
  await settle();
  assert.match(f.overview.textContent, /190 lb/);

  f.toggle.click();
  f.toggle.click();
  f.calls[4].resolve({ data: progress(191), error: null });
  await settle();
  assert.equal(assets().length, 2);
  assert.match(f.overview.textContent, /191 lb/);
});
