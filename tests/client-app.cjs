'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const read = file => readFileSync(path.join(__dirname, '..', file), 'utf8');
const wait = () => new Promise(resolve => setTimeout(resolve, 15));

function member(t, options = {}) {
  const origin = 'https://rva-fixture.invalid';
  const dom = new JSDOM(read('member/app/index.html'), {
    url: origin + '/member/app/' + (options.hash || ''), runScripts: 'outside-only'
  });
  t.after(() => dom.window.close());
  const w = dom.window;
  const get = id => w.document.getElementById(id);
  const calls = [];
  let user = options.anonymous ? null : 'client-a';
  let callback;

  w.RVA_ENV = { supabaseUrl: origin, supabaseKey: 'synthetic' };
  w.supabase = { createClient(url, key, config) {
    assert.equal(url, origin);
    assert.equal(key, 'synthetic');
    assert.equal(config.auth.persistSession, true);
    assert.equal(config.auth.detectSessionInUrl, false);
    return {
      auth: {
        getUser: async () => ({ data: { user: user && { id: user } } }),
        onAuthStateChange(handler) { callback = handler; },
        signOut: async ({ scope }) => {
          calls.push(['signOut', scope]);
          if (options.logoutError) return { error: Error('private provider message') };
          user = null;
          callback('SIGNED_OUT', null);
          return { error: null };
        }
      },
      rpc: async (name, args) => {
        calls.push([name, args, user]);
        return options.rpc ? options.rpc(name, args, user) : {
          data: name === 'member_paid_access_allowed' ? true : { name: user }
        };
      }
    };
  } };
  w.RVAClientDashboard = { render(target, data) {
    target.textContent = data.name;
    const messages = w.document.createElement('details');
    messages.id = 'client-messages';
    const summary = w.document.createElement('summary');
    summary.textContent = 'Coaching messages';
    messages.append(summary);
    target.append(messages);
  } };
  w.RVAClientProgress = { render(target, data) { target.textContent = `Progress for ${data.name}`; } };
  w.eval(read('member/client-workouts.js'));
  w.eval(read('member/client-app.js'));
  return {
    get, calls, w,
    route(hash) {
      w.history.replaceState(null, '', hash);
      w.dispatchEvent(new w.HashChangeEvent('hashchange'));
    },
    auth(event, nextUser) {
      user = nextUser;
      callback(event, user && { user: { id: user } });
    }
  };
}

test('signed-in home gates read access with the existing paid member contract', async t => {
  const app = member(t);
  await wait();
  assert.deepEqual(app.calls.map(([name]) => name), ['member_paid_access_allowed', 'get_my_client_dashboard']);
  assert.match(app.calls[1][1].p_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(Object.keys(app.calls[1][1]), ['p_date']);
  assert.equal(app.get('client-dashboard').hidden, false);
  assert.match(app.get('client-dashboard').textContent, /client-a/);
  assert.equal(app.get('client-nav').querySelector('[aria-current]').hash, '#dashboard');
});

test('signed-out and restricted users make zero private reads', async t => {
  const anonymous = member(t, { anonymous: true, hash: '#progress' });
  const denied = member(t, { hash: '#progress', rpc: () => ({ data: false }) });
  await wait();
  assert.deepEqual(anonymous.calls, []);
  assert.equal(anonymous.get('client-sign-in').hidden, false);
  assert.deepEqual(denied.calls.map(([name]) => name), ['member_paid_access_allowed']);
  assert.equal(denied.get('client-enrollment').hidden, false);
  assert.equal(denied.get('client-progress').childElementCount, 0);
  assert.equal(denied.get('client-nav').hidden, true);
});

test('progress uses a bounded date range and messages opens the existing home entry', async t => {
  const app = member(t, { hash: '#progress' });
  await wait();
  assert.equal(app.calls[1][0], 'get_my_client_progress');
  assert.equal(app.calls[1][1].p_days, 30);
  assert.deepEqual(Object.keys(app.calls[1][1]), ['p_days', 'p_end_date', 'p_time_zone']);
  assert.match(app.calls[1][1].p_end_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(app.calls[1][1].p_time_zone, Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  assert.match(app.get('client-progress').textContent, /client-a/);
  app.route('#messages');
  assert.equal(app.get('client-progress').textContent, '');
  await wait();
  assert.equal(app.get('client-messages').open, true);
  assert.equal(app.get('client-nav').querySelector('[aria-current]').hash, '#messages');
});

test('account changes and sign-out remove private DOM and invalidate delayed reads', async t => {
  let resolveFirst;
  const app = member(t, { rpc(name, args, user) {
    if (name === 'member_paid_access_allowed') return { data: true };
    if (user === 'client-a') return new Promise(resolve => { resolveFirst = resolve; });
    return { data: { name: user } };
  } });
  await wait();
  app.auth('SIGNED_IN', 'client-b');
  await wait();
  assert.match(app.get('client-dashboard').textContent, /client-b/);
  resolveFirst({ data: { name: 'stale client-a' } });
  await wait();
  assert.doesNotMatch(app.get('client-dashboard').textContent, /stale client-a/);
  app.get('client-sign-out').click();
  assert.equal(app.get('client-dashboard').textContent, '');
  assert.equal(app.get('client-nav').hidden, true);
  await wait();
  assert.deepEqual(app.calls.at(-1), ['signOut', 'local']);
  assert.equal(app.get('client-sign-in').hidden, false);
});

test('failed access is retryable without exposing provider errors or private content', async t => {
  let allowed = false;
  const app = member(t, { rpc(name) {
    if (name === 'member_paid_access_allowed') return allowed ? { data: true } : { error: Error('PRIVATE-ERROR') };
    return { data: { name: 'client-a' } };
  } });
  await wait();
  assert.equal(app.calls.length, 1);
  assert.doesNotMatch(app.w.document.body.textContent, /PRIVATE-ERROR/);
  assert.equal(app.get('client-retry').hidden, false);
  allowed = true;
  app.get('client-retry').click();
  await wait();
  assert.equal(app.get('client-dashboard').hidden, false);
});

test('failed sign-out clears private views until the action is retried', async t => {
  const app = member(t, { logoutError: true });
  await wait();
  app.get('client-sign-out').click();
  await wait();
  assert.equal(app.get('client-state-title').textContent, 'Sign-out incomplete');
  assert.doesNotMatch(app.w.document.body.textContent, /private provider message|client-a/);
  app.route('#progress');
  await wait();
  assert.deepEqual(app.calls.map(([name]) => name), ['member_paid_access_allowed', 'get_my_client_dashboard', 'signOut']);
  assert.equal(app.get('client-progress').hidden, true);
});

test('signed-in Enrollment Center links to the dashboard only for full access', async t => {
  const runEnrollment = fullAccess => {
    const dom = new JSDOM(read('member/onboarding/index.html'), {
      url: 'https://rva-fixture.invalid/member/onboarding/', runScripts: 'outside-only'
    });
    t.after(() => dom.window.close());
    const w = dom.window;
    w.RVA_ENV = { supabaseUrl: 'https://rva-fixture.invalid', supabaseKey: 'synthetic' };
    w.supabase = { createClient: () => ({
      auth: {
        getUser: async () => ({ data: { user: { id: 'client-a', email: 'client@example.invalid' } } }),
        onAuthStateChange() {}
      },
      rpc: async () => ({ data: { full_access: fullAccess, enrollments: [], agreements: [] } })
    }) };
    w.eval(read('member/onboarding/onboarding.js'));
    return w.document;
  };
  const active = runEnrollment(true);
  const pending = runEnrollment(false);
  await wait();
  assert.equal(active.querySelector('a[href="/member/app/"]').textContent, 'Open my dashboard');
  assert.equal(pending.querySelector('a[href="/member/app/"]'), null);
});


test('Workouts opens its guarded route, saves completion, and clears when the session ends', async t => {
  let saved = false;
  const app = member(t, {
    hash: '#workouts',
    rpc(name, args) {
      if (name === 'member_paid_access_allowed') return { data: true };
      if (name === 'get_my_client_workouts') return { data: {
        available: true, today: '2026-12-05', week_start: '2026-11-30', week_end: '2026-12-06',
        plans: [{ id: 'plan-1', title: 'Strength program', weeks: 2 }],
        workouts: [{ id: 'assignment-1', title: 'Strength training', plan_id: 'plan-1',
          scheduled_date: '2026-12-05', status: 'assigned', duration_minutes: 20, category: 'full_body',
          muscle_groups: ['quadriceps', 'glutes'], joints_used: ['hips', 'knees'] },
        { id: 'legacy-1', title: 'Older workout', plan_id: 'plan-1', scheduled_date: '2026-12-20', status: 'assigned' }]
      } };
      assert.deepEqual(Object.entries(args), [['p_assignment_id', 'assignment-1']]);
      if (name === 'get_my_client_workout_detail') return { data: { exercises: [
        { name: 'Fixture curl', sets: 3, reps: '8', video_url: 'https://youtu.be/abcdefghijk' },
        { name: 'Fixture stretch', video_url: 'https://unrelated.example/abcdefghijk' }
      ] } };
      if (name === 'complete_my_client_workout') {
        saved = true;
        return { data: true };
      }
      throw Error('Unexpected fixture RPC');
    }
  });
  await wait();
  const workouts = app.get('client-workouts');
  assert.equal(workouts.hidden, false);
  assert.equal(app.get('client-nav').querySelector('[aria-current]').hash, '#workouts');
  assert.match(workouts.textContent, /Strength program/);
  assert.match(workouts.textContent, /0 of 1 completed/);
  const programs = workouts.querySelector('[role="tab"]');
  programs.dispatchEvent(new app.w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  assert.equal(workouts.querySelector('[aria-selected=true]').textContent, 'Workouts');
  const focusLabels = ['Muscle groups · Quadriceps, Glutes', 'Joints used / strengthened · Hips, Knees'];
  const focusIn = node => [...node.querySelectorAll('.client-workouts-focus > span')].map(label => label.textContent);
  assert.deepEqual(focusIn(workouts.querySelector('[data-workout-id="assignment-1"]')), focusLabels);
  assert.deepEqual(focusIn(workouts.querySelector('[data-workout-id="legacy-1"]')), []);
  workouts.querySelector('[data-workout-id="assignment-1"]').click();
  await wait();
  assert.match(workouts.textContent, /Fixture curl/);
  assert.deepEqual(focusIn(workouts.querySelector('.client-workouts-detail-body')), focusLabels);
  assert.equal(workouts.querySelector('iframe').src, 'https://www.youtube-nocookie.com/embed/abcdefghijk');
  assert.equal(workouts.querySelectorAll('.client-workouts-exercises button').length, 1);

  workouts.querySelector('.client-workouts-complete').click();
  await wait();
  assert.equal(saved, true);
  assert.match(workouts.querySelector('[role="status"]').textContent, /saved to Progress/);
  programs.click();
  assert.match(workouts.textContent, /1 of 1 completed/);
  workouts.querySelector('[aria-label="Open workout calendar"]').click();
  assert.equal(workouts.querySelector('[aria-selected=true]').textContent, 'My Plan');
  assert.match(workouts.textContent, /Strength training/);
  assert.deepEqual(focusIn(workouts.querySelector('[data-workout-id="assignment-1"]')), focusLabels);
  assert.match(workouts.textContent, /Completed/);
  app.auth('SIGNED_OUT', null);
  assert.equal(workouts.textContent, '');
  assert.equal(workouts.hidden, true);
});
