'use strict';
// Member Home now links to the standalone tracker. member/index.html is the
// enrollment page and no longer contains the old member110 dashboard.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');
const source = file => readFileSync(join(__dirname, '..', 'member', file), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

function fixture(t) {
  const calls = [];
  const habit = { id: 'assigned-habit', name: 'Walk after lunch', target: 2, completed: false };
  let handler;
  function page(route) {
    const dom = new JSDOM(source(route + '/index.html'), {
      url: 'https://example.invalid/member/' + route + '/', runScripts: 'outside-only', pretendToBeVisual: true,
    });
    const w = dom.window;
    t.after(() => w.close());
    let notify;
    const client = {
      auth: {
        getUser: async () => ({ data: { user: { id: 'member-a' } } }),
        onAuthStateChange(fn) { notify = fn; },
      },
      from(table) {
        assert.equal(table, 'my_daily_plan_history_30d');
        return { select() { return this; }, gte() { return this; }, lte() { return { data: [] }; } };
      },
      async rpc(name, args) {
        calls.push({ name, args });
        if (name === 'member_paid_access_allowed') return { data: true };
        if (name === 'get_my_client_dashboard') return { data: { first_name: 'Example' } };
        if (name === 'get_my_habit_progress') {
          const days = Number(habit.completed);
          return { data: { date: args.p_date, streak: days, dashboard_level: String(days), habits: [{ ...habit }] } };
        }
        if (name === 'sync_my_habit_checkin') {
          if (handler) return handler(args);
          habit.completed = true;
          return { data: { status: 'ok', record_id: 'receipt', checkin_date: args.p_checkin_date } };
        }
        return { data: null };
      },
    };
    w.RVA_ENV = {};
    w.supabase = { createClient: () => client };
    if (route === 'app') w.eval(source('app/dashboard-view.js'));
    w.eval(source(route === 'app' ? 'app/client-shell.js' : 'habits/habits.js'));
    return {
      el: id => w.document.getElementById(id),
      button: () => w.document.querySelector('#habit-list button'),
      resume: () => w.document.dispatchEvent(new w.Event('visibilitychange')),
      signOut: () => notify('SIGNED_OUT', null),
    };
  }
  return {
    page, calls,
    writes: () => calls.filter(c => c.name === 'sync_my_habit_checkin').map(c => c.args),
    intercept(fn) { handler = fn; },
  };
}

test('A dated tracker receipt refreshes the tracker, history, and returning Home', async t => {
  const f = fixture(t);
  const home = f.page('app');
  const tracker = f.page('habits');
  await settle();
  assert.equal(home.el('streak-value').textContent, '0');
  assert.equal(home.el('level-value').textContent, '0');
  assert.equal(tracker.el('habit-momentum').textContent, '0-day streak · Level 0');
  assert.match(tracker.button().textContent, /Walk after lunch/);
  tracker.button().click();
  await settle();
  assert.equal(f.writes().length, 1);
  const [write] = f.writes();
  assert.equal(write.p_habit_id, 'assigned-habit');
  assert.equal(write.p_value, 2);
  assert.equal(write.p_note, undefined);
  assert.equal(write.p_checkin_date, tracker.el('habit-date').dateTime);
  assert.match(write.p_idempotency_key, /^[0-9a-f-]{36}$/);
  assert.equal(tracker.button(), null);
  assert.equal(tracker.el('habit-momentum').textContent, '1-day streak · Level 1');
  assert.equal(tracker.el('habit-history').lastElementChild.querySelector('meter').value, 1);
  home.resume();
  const fresh = f.page('habits');
  await settle();
  assert.equal(home.el('streak-value').textContent, '1');
  assert.equal(home.el('level-value').textContent, '1');
  assert.equal(home.el('journey-progress').textContent, '100% Complete');
  assert.equal(fresh.el('habit-momentum').textContent, '1-day streak · Level 1');
  assert.equal(fresh.button(), null);
});

for (const redraw of [false, true]) {
  test('A failed check-in clears saving and retries the original request' + (redraw ? ' after a tab refresh' : ''), async t => {
    const f = fixture(t);
    const tracker = f.page('habits');
    let finish;
    f.intercept(() => new Promise(resolve => { finish = resolve; }));
    await settle();
    const original = tracker.button();
    original.click();
    if (redraw) {
      tracker.resume();
      await settle();
      assert.notEqual(tracker.button(), original);
    }
    tracker.button().click();
    assert.equal(f.writes().length, 1);
    assert.equal(tracker.button().getAttribute('aria-disabled'), 'true');
    finish({ error: { message: 'Synthetic failure' } });
    await settle();
    assert.equal(tracker.button().getAttribute('aria-disabled'), 'false');
    assert.doesNotMatch(tracker.button().textContent, /Saving/);
    assert.match(tracker.el('habit-status').textContent, /Try again/);
    f.intercept(null);
    tracker.button().click();
    await settle();
    assert.equal(f.writes().length, 2);
    assert.deepEqual(f.writes()[1], f.writes()[0]);
    assert.equal(tracker.el('habit-completion-label').textContent, '1 of 1 complete');
  });
}

test('Missing or mismatched receipts cannot confirm completion', async t => {
  const f = fixture(t);
  const tracker = f.page('habits');
  await settle();
  for (const data of [null, {status:'ok',record_id:'stale',checkin_date:'2001-01-01'}]) {
    f.intercept(() => ({ data }));
    tracker.button().click();
    await settle();
    assert.match(tracker.el('habit-status').textContent, /Try again/);
    assert.equal(tracker.el('habit-momentum').textContent, '0-day streak · Level 0');
  }
});

test('A late habit write cannot restore a signed-out member’s data', async t => {
  const f = fixture(t);
  const tracker = f.page('habits');
  let finish;
  f.intercept(() => new Promise(resolve => { finish = resolve; }));
  await settle();
  tracker.button().click();
  tracker.signOut();
  const count = f.calls.length;
  finish({ data: {status:'ok',record_id:'late',checkin_date:f.writes()[0].p_checkin_date} });
  await settle();
  assert.equal(f.calls.length, count);
  for (const id of ['habit-status', 'habit-momentum', 'habit-list', 'habit-history']) assert.equal(tracker.el(id).textContent, '');
  assert.equal(tracker.el('habit-workspace').hidden, true);
});
