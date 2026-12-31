'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');
const read = file => readFileSync(resolve(__dirname, '../portal', file), 'utf8');
const html = read('index.html');
const flush = () => new Promise(resolve => setImmediate(resolve));

function fixture(t) {
  const { window } = new JSDOM(html, { runScripts: 'outside-only' });
  t.after(() => window.close());
  const { document } = window;
  const state = {
    epoch: 1, role: 'owner', manage: true, sent: [], reads: [],
    status: () => ({ data: { can_send: true } }),
    summary: () => ({ data: { failures: 0, unmatched: 0 } }),
    send: () => ({ data: { ok: true, outcome: 'accepted' } })
  };
  window.RA_PORTAL = {
    authClient: {
      rpc: async (name, body) => {
        state.reads.push(name);
        if (name === 'member_recovery_summary') return state.summary();
        if (name === 'member_recovery_status') return state.status(body.p_contact_id);
        throw Error('Unexpected RPC');
      },
      functions: { invoke: async (name, params) => {
        state.sent.push(JSON.parse(JSON.stringify({ name, ...params })));
        return state.send();
      } }
    },
    currentStaffRole: () => state.role,
    hasPermission: key => key === 'crm.manage' && state.manage,
    isStaffSessionCurrent: epoch => epoch === state.epoch,
    createAuthenticatedTaskGuard() {
      let revision = 0;
      return {
        begin: () => ({ id: ++revision, session: state.epoch }),
        current: task => task.id === revision && task.session === state.epoch,
        cancel: () => { revision++; }
      };
    },
    showStatus: (target, message, type) => {
      target.className = 'form-status ' + type;
      target.textContent = message;
    },
    formatDate: value => value === '2026-12-15T12:00:00Z' ? 'Dec 15, noon' : ''
  };
  window.eval(read('portal-member-recovery.js'));
  const dispatch = (name, detail) => document.dispatchEvent(new window.CustomEvent('ra:' + name, { detail }));
  return {
    state, dispatch,
    open: async contactId => {
      dispatch('contact-opened', { contactId, contact: { id: contactId, email: 'other@example.invalid' } });
      await flush();
    },
    button: () => document.querySelector('#contact-content > .contact-actions #contact-member-reset'),
    status: document.querySelector('#contact-member-reset-status'),
    summary: document.querySelector('.contacts-panel #people-member-reset-summary')
  };
}

test('a scoped staff member can request one reset by contact ID without choosing an address', async t => {
  const app = fixture(t);
  app.state.role = 'coach';
  app.state.send = () => pending;
  const { promise: pending, resolve: done } = Promise.withResolvers();
  await app.open('client-a');
  const button = app.button();
  assert.equal(button.textContent, 'Send password reset');
  assert.equal(button.className, 'contact-action contact-action-button');
  button.click();
  button.click();
  await app.open('client-a');
  assert.ok(app.button().disabled);
  app.button().click();
  assert.deepEqual(app.state.sent, [
    { name: 'member-password-reset', body: { action: 'staff_reset', contact_id: 'client-a' } }
  ]);
  app.state.status = () => ({ data: { can_send: true, outcome: 'accepted' } });
  done({ data: { ok: true, outcome: 'accepted' } });
  await flush();
  assert.match(app.status.textContent, /accepted.*Delivery is unconfirmed/);
  assert.ok(!app.state.reads.includes('member_recovery_summary'));
});

test('no CRM permission, an out-of-scope contact and an ineligible member cannot trigger a reset', async t => {
  const app = fixture(t);
  app.state.manage = false;
  await app.open('client');
  assert.deepEqual(app.state.reads, []);
  assert.equal(app.button(), null);
  app.state.manage = true;
  app.state.status = () => ({ data: null });
  await app.open('out-of-scope');
  assert.equal(app.button(), null);
  assert.ok(app.status.hidden);
  app.state.status = () => ({ data: { can_send: false, outcome: 'ineligible' } });
  await app.open('inactive');
  assert.equal(app.button(), null);
  assert.match(app.status.textContent, /member access/);
  app.state.status = () => ({ error: Error('PRIVATE') });
  await app.open('error');
  assert.equal(app.button(), null);
  assert.match(app.status.textContent, /status is unavailable/);
  assert.doesNotMatch(app.status.textContent, /PRIVATE/);
  assert.equal(app.state.sent.length, 0);
});

test('record and directory show scoped failures and clear them when permissions change', async t => {
  const app = fixture(t);
  app.state.role = 'admin';
  app.state.summary = () => ({ data: { failures: 3, unmatched: 1 } });
  app.state.status = () => ({ data: { can_send: true, outcome: 'identity', requested_at: '2026-12-15T12:00:00Z' } });
  app.dispatch('permissions-loaded');
  await app.open('client');
  assert.match(app.summary.textContent, /24 hours.*3.*1 unmatched/);
  assert.match(app.summary.textContent, /no contact with that email address.*No reset email was sent for those requests/);
  assert.match(app.status.textContent, /Dec 15, noon.*linked login/);
  assert.ok(!app.status.hidden && !app.summary.hidden);
  app.state.summary = () => ({ data: null });
  app.dispatch('workspace-changed', { workspace: 'people' });
  await flush();
  assert.ok(app.summary.hidden);
  const oldButton = app.button();
  app.state.manage = false;
  app.dispatch('permissions-loaded');
  oldButton.click();
  assert.equal(app.button(), null);
  assert.ok(app.status.hidden);
  assert.equal(app.state.sent.length, 0);
});

test('transport and audit uncertainty are visible without echoing provider details or claiming delivery', async t => {
  const app = fixture(t);
  for (const [response, expected] of [
    [{ data: { ok: false, outcome: 'limited' } }, /Wait before/],
    [{ data: { ok: false, outcome: 'token_failed' } }, /link could not be created/],
    [{ data: { ok: false, outcome: 'send_failed' } }, /did not confirm acceptance/],
    [{ data: { ok: false, outcome: 'audit_failed' } }, /acceptance is unknown.*log before retrying/],
    [{ data: { ok: false, outcome: 'PRIVATE' } }, /result is unknown/],
    [{ error: Error('PRIVATE') }, /result is unknown/],
    [{ data: { ok: true } }, /result is unknown/],
    [null, /result is unknown/]
  ]) {
    await app.open('client');
    app.state.send = () => { if (!response) throw Error('PRIVATE'); return response; };
    app.button().click();
    await flush();
    assert.match(app.status.textContent, expected);
    assert.match(app.status.textContent, /Reopen this record/);
    assert.doesNotMatch(app.status.textContent, /PRIVATE|accepted|delivered/);
    assert.ok(app.button().disabled && app.status.classList.contains('error'));
  }
});

test('a delayed lookup or send cannot affect another drawer, or a signed-out session', async t => {
  const app = fixture(t);
  const lookup = Promise.withResolvers();
  const send = Promise.withResolvers();
  app.state.status = id => id === 'first' ? lookup.promise : { data: { can_send: true } };
  await app.open('first');
  await app.open('second');
  lookup.resolve({ data: { can_send: true, outcome: 'token_failed' } });
  await flush();
  assert.ok(app.status.hidden);
  app.state.send = () => send.promise;
  app.button().click();
  assert.equal(app.state.sent[0].body.contact_id, 'second');
  app.dispatch('contact-closed');
  await app.open('third');
  send.resolve({ data: { ok: true, outcome: 'accepted' } });
  await flush();
  assert.ok(app.status.hidden);
  assert.equal(app.button().disabled, false);
  const stale = app.button();
  app.state.epoch++;
  stale.click();
  assert.equal(app.state.sent.length, 1);
  const summary = Promise.withResolvers();
  app.state.summary = () => summary.promise;
  app.dispatch('permissions-loaded');
  app.dispatch('staff-access-reset');
  summary.resolve({ data: { failures: 1, unmatched: 0 } });
  await flush();
  assert.ok(app.status.hidden && app.summary.hidden);
  assert.equal(app.button(), null);
});
