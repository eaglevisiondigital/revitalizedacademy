'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const { JSDOM } = require('jsdom');

const read = file => readFileSync(path.join(__dirname, '..', file), 'utf8');
const empty = { assessment: null, report: null, journeys: [] };
const startedAt = '2026-12-01T12:00:00Z';
const completedAt = '2026-12-02T12:00:00Z';
const sentAt = '2026-12-03T12:00:00Z';
const dueAt = '2026-12-05T12:00:00Z';
const completed = {
  assessment: { status: 'completed', completion_percent: 100, started_at: startedAt, completed_at: completedAt },
  report: { status: 'sent', sent_at: sentAt, message: 'Your assessment review is ready.' },
  journeys: [{
    name: 'Holistic Foundations', status: 'active', progress_percent: 40,
    steps: [
      { name: 'Vitality Assessment', status: 'completed', completed_at: completedAt },
      { name: 'Payment and Agreement', status: 'pending', due_at: dueAt }
    ]
  }]
};

async function until(predicate, description) {
  const deadline = Date.now() + 2500;
  while (!predicate()) {
    assert.ok(Date.now() < deadline, description);
    await delay(5);
  }
}

function member(t, { hash = '#roadmap', user = 'client-a', allowed = true, snapshot = () => ({ data: completed }) } = {}) {
  const origin = 'https://rva-fixture.invalid';
  const dom = new JSDOM(read('member/app/index.html'), {
    url: origin + '/member/app/' + hash, runScripts: 'outside-only'
  });
  t.after(() => dom.window.close());
  const w = dom.window;
  const get = id => w.document.getElementById(id);
  const calls = [];
  let authChange;

  function changeUser(event, nextUser) {
    user = nextUser;
    authChange(event, user ? { user: { id: user } } : null);
  }

  w.RVA_ENV = { supabaseUrl: origin, supabaseKey: 'synthetic' };
  w.supabase = { createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: user ? { id: user } : null } }),
      onAuthStateChange(handler) { authChange = handler; },
      async signOut({ scope }) {
        calls.push(['signOut', scope, user]);
        changeUser('SIGNED_OUT', null);
        return { error: null };
      }
    },
    async rpc(name, args) {
      calls.push([name, args, user]);
      switch (name) {
        case 'member_paid_access_allowed': return { data: allowed };
        case 'get_my_client_dashboard': return { data: { first_name: 'Isa', habits: [], messages: [] } };
        case 'get_my_client_roadmap': return snapshot(user);
        default: throw Error('Unexpected RPC: ' + name);
      }
    }
  }) };

  for (const script of w.document.querySelectorAll('script[src^="/member/client-"]')) {
    w.eval(read(new URL(script.src).pathname.slice(1)));
  }

  const roadmap = get('client-roadmap');
  return { calls, get, document: w.document, roadmap, changeUser };
}

test('the dashboard shortcut opens the Roadmap and renders the saved assessment, report and journey steps', async t => {
  const app = member(t, { hash: '#dashboard' });
  const dashboard = app.get('client-dashboard');
  await until(() => !dashboard.hidden, 'The dashboard should open for an eligible member');
  const shortcut = dashboard.querySelector('a[href="#roadmap"]');
  assert.match(shortcut?.textContent || '', /roadmap/i);
  shortcut.click();
  await until(() => !app.roadmap.hidden, 'The dashboard link should open the Roadmap');

  assert.equal(dashboard.hidden, true);
  assert.equal(app.document.activeElement, app.roadmap);
  assert.equal(app.get('client-nav').querySelector('[aria-current="page"]').hash, '#roadmap');
  assert.equal(app.roadmap.querySelector('h1').textContent, 'Vitality Roadmap');
  assert.equal(app.roadmap.getAttribute('aria-labelledby'), app.roadmap.querySelector('h1').id);
  assert.deepEqual(app.calls.map(([name]) => name), [
    'member_paid_access_allowed', 'get_my_client_dashboard', 'member_paid_access_allowed', 'get_my_client_roadmap'
  ]);
  assert.equal(Object.keys(app.calls.at(-1)[1] || {}).length, 0);

  for (const text of ['Vitality Assessment', 'Vitality Report', 'Your assessment review is ready.', 'Holistic Foundations', 'Payment and Agreement']) {
    assert.ok(app.roadmap.textContent.includes(text), `Roadmap should show ${text}`);
  }
  assert.match(app.roadmap.textContent, /Completed/i);
  assert.match(app.roadmap.textContent, /Pending/i);
  assert.deepEqual([...app.roadmap.querySelectorAll('progress')].map(progress => progress.value), [100, 40]);
  const dates = [...app.roadmap.querySelectorAll('time')].map(time => Date.parse(time.dateTime));
  for (const date of [startedAt, completedAt, sentAt, dueAt]) assert.ok(dates.includes(Date.parse(date)));
});

test('the sent report shows issued score, chart and recommendations', async t => {
  const text = '<img src=x onerror=alert(1)>';
  const app = member(t, { snapshot: () => ({ data: {
    ...completed,
    report: {
      ...completed.report,
      score: 78,
      chart: [{ label: 'Nutrition', score: 81 }, { label: 'Sleep', score: 0 },
        { label: 'Invalid', score: 120 }],
      recommendations: [{ title: 'Keep a routine', description: text }]
    }
  } }) });
  await until(() => !app.roadmap.hidden, 'The issued Roadmap should open');

  assert.match(app.roadmap.querySelector('.roadmap-report-score').textContent, /78 \/ 100/);
  assert.deepEqual([...app.roadmap.querySelectorAll('meter')].map(meter => [
    meter.getAttribute('aria-label'), meter.value
  ]), [['Nutrition', 81], ['Sleep', 0]]);
  assert.match(app.roadmap.textContent, /Recommendations.*Keep a routine/);
  assert.ok(app.roadmap.textContent.includes(text));
  assert.equal(app.roadmap.querySelector('img, [onerror]'), null);
});

test('empty records display the absence of assessment, report and journey steps', async t => {
  const app = member(t, { snapshot: () => ({ data: empty }) });
  await until(() => !app.roadmap.hidden, 'The Roadmap should still open with empty records');

  assert.match(app.roadmap.textContent, /No Vitality Assessment is available for your account/);
  assert.match(app.roadmap.textContent, /No Vitality report is available for your account/);
  assert.match(app.roadmap.textContent, /No Roadmap journey is recorded for your account/);
  assert.equal(app.roadmap.querySelector('progress, time'), null);
});

test('saved roadmap names and messages render as text and provide no edit controls', async t => {
  const hostile = '<img src=x onerror="alert(1)">';
  const app = member(t, { snapshot: () => ({ data: {
    ...completed,
    report: { ...completed.report, message: hostile },
    journeys: [{
      ...completed.journeys[0], name: hostile,
      steps: [{ name: hostile, status: 'completed' }]
    }]
  } }) });
  await until(() => !app.roadmap.hidden, 'The Roadmap should render the saved content');

  assert.equal(app.roadmap.textContent.split(hostile).length - 1, 3);
  assert.equal(app.roadmap.querySelector('img, [onerror]'), null);
  assert.equal(app.roadmap.querySelector('form, button, input, select, textarea, [contenteditable]'), null);
  assert.deepEqual(app.calls.map(([name]) => name), ['member_paid_access_allowed', 'get_my_client_roadmap']);
});

test('deep-linked Roadmap never reads records for signed-out or restricted users', async t => {
  const signedOut = member(t, { user: null });
  const restricted = member(t, { allowed: false });
  await until(() => !signedOut.get('client-sign-in').hidden && !restricted.get('client-enrollment').hidden,
    'Signed-out and restricted members should receive their respective account actions');

  assert.deepEqual(signedOut.calls, []);
  assert.deepEqual(restricted.calls.map(([name]) => name), ['member_paid_access_allowed']);
  for (const app of [signedOut, restricted]) {
    assert.equal(app.roadmap.hidden, true);
    assert.equal(app.roadmap.childElementCount, 0);
  }
});

test('a failed Roadmap read hides provider detail and retries the same member-scoped request', async t => {
  let available = false;
  const app = member(t, { snapshot: () => available
    ? { data: completed }
    : { error: new Error('PRIVATE-PROVIDER-DETAIL') } });
  const retry = app.get('client-retry');
  await until(() => !retry.hidden, 'A failed Roadmap read should offer a retry');

  assert.equal(app.roadmap.hidden, true);
  assert.equal(app.roadmap.childElementCount, 0);
  assert.doesNotMatch(app.document.body.textContent, /PRIVATE-PROVIDER-DETAIL/);
  available = true;
  retry.click();
  await until(() => !app.roadmap.hidden, 'A retry should open the Roadmap after the read succeeds');
  assert.equal(app.calls.filter(([name]) => name === 'get_my_client_roadmap').length, 2);
});

test('identity switches and sign-out clear the Roadmap and discard stale responses', async t => {
  const result = message => ({ data: { ...empty, report: { ...completed.report, message } } });
  let resolveOldAccount;
  const oldAccount = new Promise(resolve => { resolveOldAccount = resolve; });
  const app = member(t, { snapshot: user => user === 'client-b' ? oldAccount : result(`Private record for ${user}`) });
  await until(() => !app.roadmap.hidden, 'The first member should see their saved record');
  assert.match(app.roadmap.textContent, /Private record for client-a/);

  app.changeUser('SIGNED_IN', 'client-b');
  assert.equal(app.roadmap.hidden, true);
  assert.equal(app.roadmap.childElementCount, 0);
  await until(() => app.calls.some(([name, , user]) => name === 'get_my_client_roadmap' && user === 'client-b'),
    'The second member should have a separate request in flight');

  app.changeUser('SIGNED_IN', 'client-c');
  await until(() => !app.roadmap.hidden, 'The current member should see their own record');
  resolveOldAccount(result('PRIVATE-STALE-CLIENT-B'));
  await delay(0);
  assert.match(app.roadmap.textContent, /Private record for client-c/);
  assert.doesNotMatch(app.roadmap.textContent, /PRIVATE-STALE-CLIENT-B|client-a/);

  app.get('client-sign-out').click();
  assert.equal(app.roadmap.hidden, true);
  assert.equal(app.roadmap.childElementCount, 0);
  await until(() => !app.get('client-sign-in').hidden, 'Sign-out should return to the sign-in prompt');
  assert.deepEqual(app.calls.at(-1), ['signOut', 'local', 'client-c']);
});
