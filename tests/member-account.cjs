'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const read = file => readFileSync(path.join(__dirname, '..', file), 'utf8');
const tick = () => new Promise(resolve => setTimeout(resolve, 10));

function account(t, { hash = '', signOut, access = () => ({ status: 'active' }) } = {}) {
  const { window } = new JSDOM(read('member/account/index.html'), {
    url: `http://localhost/member/account/${hash}`, runScripts: 'outside-only',
  });
  t.after(() => window.close());
  const calls = [];
  let session;
  let authChanged;
  let reportUnread;
  const client = {
    auth: {
      onAuthStateChange(fn) { authChanged = fn; },
      getUser: async () => ({ data: { user: session?.user } }),
      signOut: signOut || (async () => ({ error: null })),
    },
    from(table) {
      assert.equal(table, 'client_access');
      return {
        select: () => ({
          eq: (column, id) => {
            assert.equal(column, 'user_id');
            calls.push(['access', id]);
            return { maybeSingle: async () => ({ data: await access(id) }) };
          },
        }),
      };
    },
  };
  window.RVA_ENV = { supabaseUrl: 'http://localhost:12345', supabaseKey: 'sb_publishable_fixture' };
  window.supabase = { createClient: () => client };
  function surface(name, root, owner, clearMethod) {
    return {
      load() { calls.push([name, owner]); root.textContent = `${owner} ${name}`; },
      [clearMethod]() { root.replaceChildren(); },
    };
  }
  window.RvaMemberBilling = { mount: root => surface('billing', root, session.user.id, 'reset') };
  window.RVAMemberNotifications = {
    mount({ root, userId, onUnreadCountChange }) {
      reportUnread = onUnreadCountChange;
      return surface('notifications', root, userId, 'clear');
    },
  };
  window.eval(read('member/account/account.js'));
  return {
    window, calls,
    get unreadReporter() { return reportUnread; },
    el: id => window.document.getElementById(id),
    authenticate(event, id) {
      session = id ? { user: { id } } : null;
      authChanged(event, session);
    },
  };
}

test('direct account links wait for session restore and expose no private reads when signed out', async t => {
  const app = account(t, { hash: '#notifications' });
  assert.match(app.el('account-status').textContent, /Checking/);
  app.authenticate('INITIAL_SESSION', null);
  await tick();
  assert.deepEqual(app.calls, []);
  assert.equal(app.el('account-navigation').hidden, true);
  assert.equal(app.el('account-sign-in').getAttribute('href'), '/member/');
  assert.equal(app.el('account-sign-in').hidden, false);
});

test('linked clients can deep-link to notifications and open their billing', async t => {
  const app = account(t, { hash: '#notifications', access: () => ({ status: 'payment_suspended' }) });
  app.authenticate('INITIAL_SESSION', 'client-a');
  await tick();
  assert.deepEqual(app.calls, [['access', 'client-a'], ['notifications', 'client-a']]);
  assert.equal(app.el('account-heading').textContent, 'Notifications');
  assert.equal(app.el('member-notifications').hidden, false);
  app.unreadReporter(115);
  assert.equal(app.el('account-unread').textContent, '115');
  app.window.location.hash = '#billing';
  await tick();
  assert.equal(app.el('account-heading').textContent, 'Billing');
  assert.equal(app.el('member-notifications').hidden, true);
  assert.equal(app.el('member-billing').textContent, 'client-a billing');
});

test('unlinked, unclaimed, and inactive accounts never mount private surfaces', async t => {
  for (const access of [null, { status: 'active', needs_onboarding_claim: true }, { status: 'inactive' }]) {
    const app = account(t, { access: () => access });
    app.authenticate('INITIAL_SESSION', 'client-a');
    await tick();
    assert.deepEqual(app.calls, [['access', 'client-a']]);
    assert.match(app.el('account-status').textContent, /Open your enrollment/);
    assert.equal(app.el('account-navigation').hidden, true);
  }
});

test('account change clears private content and ignores stale access and unread responses', async t => {
  let finishAccess;
  const delayed = new Promise(resolve => { finishAccess = resolve; });
  const app = account(t, { hash: '#notifications', access: id => id === 'client-b' ? delayed : { status: 'active' } });
  app.authenticate('INITIAL_SESSION', 'client-a');
  await tick();
  const reportFromA = app.unreadReporter;
  reportFromA(7);
  app.authenticate('SIGNED_IN', 'client-b');
  assert.equal(app.el('member-notifications').textContent, '');
  reportFromA(3);
  assert.equal(app.el('account-unread').hidden, true);
  await tick();
  app.authenticate('SIGNED_OUT', null);
  finishAccess({ status: 'active' });
  await tick();
  assert.deepEqual(app.calls, [['access', 'client-a'], ['notifications', 'client-a'], ['access', 'client-b']]);
  assert.equal(app.el('member-notifications').textContent, '');
});

test('restoring a cached account page rechecks the current session and ignores stale reads', async t => {
  let finishAccess;
  const delayed = new Promise(resolve => { finishAccess = resolve; });
  const app = account(t, { hash: '#notifications', access: id => id === 'client-b' ? delayed : { status: 'active' } });
  const lifecycle = name => app.window.dispatchEvent(new app.window.PageTransitionEvent(name, { persisted: true }));
  app.authenticate('INITIAL_SESSION', 'client-a');
  await tick();
  const reportFromA = app.unreadReporter;
  reportFromA(4);
  assert.equal(app.el('member-notifications').textContent, 'client-a notifications');

  lifecycle('pagehide');
  assert.equal(app.el('member-notifications').textContent, '');
  assert.equal(app.el('account-navigation').hidden, true);
  reportFromA(8);
  assert.equal(app.el('account-unread').hidden, true);

  app.authenticate('SIGNED_IN', 'client-b');
  await tick();
  assert.deepEqual(app.calls, [['access', 'client-a'], ['notifications', 'client-a']]);
  lifecycle('pageshow');
  await tick();
  assert.deepEqual(app.calls.at(-1), ['access', 'client-b']);
  assert.equal(app.el('member-notifications').textContent, '');

  app.authenticate('SIGNED_IN', 'client-c');
  await tick();
  assert.equal(app.el('member-notifications').textContent, 'client-c notifications');
  finishAccess({ status: 'active' });
  await tick();
  assert.equal(app.el('member-notifications').textContent, 'client-c notifications');
  assert.deepEqual(app.calls.slice(-3), [['access', 'client-b'], ['access', 'client-c'], ['notifications', 'client-c']]);
});

test('sign-out removes billing details before the network call resolves', async t => {
  let finishSignOut;
  const app = account(t, { signOut: () => new Promise(resolve => { finishSignOut = resolve; }) });
  app.authenticate('INITIAL_SESSION', 'client-a');
  await tick();
  app.el('account-sign-out').click();
  assert.equal(app.el('member-billing').textContent, '');
  assert.equal(app.el('account-navigation').hidden, true);
  finishSignOut({ error: null });
  await tick();
  assert.match(app.el('account-status').textContent, /Signed out/);
});
