'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');

const read = file => readFileSync(file, 'utf8');
const html = read('portal/index.html');
const coach = '31415926-0000-4000-8000-000000000001';
const first = '31415926-0000-4000-8000-000000000002';
const second = '31415926-0000-4000-8000-000000000003';
const settle = () => new Promise(resolve => setImmediate(resolve));

function fixture(t) {
  const { window } = new JSDOM(html, { runScripts: 'outside-only', url: 'https://example.invalid/portal/' });
  t.after(() => window.close());
  const { document } = window;
  const el = id => document.getElementById(id);
  const emit = (name, detail) => document.dispatchEvent(new window.CustomEvent(name, { detail }));
  const permissions = new Set(['coaching.view', 'health.private.view', 'crm.view']);
  const requests = [];
  const sources = [];
  let epoch = 1;
  const authClient = {
    from(table) {
      sources.push(table);
      const filters = {};
      return {
        select() { return this; }, order() { return this; }, limit() { return this; }, maybeSingle() { return this; },
        eq(k, v) { filters[k] = v; return this; },
        then(resolve) {
          if (table === 'client_access') return resolve({ data: {
            contact_id: filters.contact_id, membership_id: 'membership-' + filters.contact_id
          } });
          if (table === 'client_memberships') return resolve({ data: { id: filters.id, assigned_coach_id: coach } });
          return resolve({ data: [] });
        }
      };
    },
    rpc(name, args) {
      if (name === 'read_coaching_habit_checkins') return Promise.resolve({ data: [] });
      return new Promise(resolve => requests.push({ name, args: { ...args }, resolve }));
    }
  };
  window.RA_PORTAL = {
    authClient, currentUserId: () => coach, hasPermission: key => permissions.has(key),
    captureStaffSession: () => ({ userId: coach, epoch }),
    isStaffSessionCurrent: token => token.userId === coach && token.epoch === epoch,
    titleCase: value => value, staffDirectory: () => []
  };
  window.eval(read('js/personal-wins.js'));
  window.eval(read('portal/portal-coaching.js'));
  return {
    requests, sources, permissions, emit, el,
    panel: el('coaching-wins'),
    renew() { epoch++; },
    async select(id) {
      emit('ra:contact-opened', { contactId: id, contact: { id } });
      await settle();
    },
    open() { el('client-manage-coaching').click(); },
    close() { document.querySelector('button[data-coaching-close]').click(); },
    async answer(index, title) {
      const post = {
        post_id: '31415926-0000-4000-8000-000000000004', created_at: '2027-01-01T15:40:00Z',
        post_type: 'win', title, body: 'A walk outside', space_name: 'Members', imported_date_label: null
      };
      requests[index].resolve({ data: [post] });
      await settle();
    }
  };
}

test('Manage Coaching loads only the opened client’s own wins, independently of the group feed', async t => {
  const f = fixture(t);
  await f.select(first);
  assert.equal(f.requests.length, 0);
  f.open();
  assert.equal(f.requests.length, 1);
  assert.equal(f.requests[0].name, 'get_client_win_history');
  assert.deepEqual(f.requests[0].args, { p_contact_id: first, p_before_at: null, p_before_id: null, p_limit: 6 });
  await f.answer(0, 'Afternoon walk');
  assert.equal(f.panel.hidden, false);
  assert.match(f.panel.textContent, /Afternoon walk/);
  assert.equal(f.sources.some(name => name.includes('community')), false);
  f.close();
  assert.equal(f.panel.hidden, true);
  assert.equal(f.panel.textContent, '');
});

test('Late pages cannot cross contacts, a reopened dialog or a staff session renewal', async t => {
  const f = fixture(t);
  await f.select(first);
  f.open();
  await f.select(second);
  f.open();
  assert.equal(f.requests[1].args.p_contact_id, second);
  await f.answer(0, 'First client');
  assert.doesNotMatch(f.panel.textContent, /First client/);
  f.close();
  f.open();
  await f.answer(2, 'New visit');
  await f.answer(1, 'Old visit');
  assert.match(f.panel.textContent, /New visit/);
  assert.doesNotMatch(f.panel.textContent, /Old visit/);
  f.close();
  f.open();
  f.renew();
  await f.answer(3, 'Expired');
  assert.doesNotMatch(f.panel.textContent, /Expired/);
  f.emit('ra:staff-access-reset');
  assert.equal(f.panel.textContent, '');
  assert.equal(f.panel.hidden, true);
});

test('Wins clear on permission refresh and remain private after a denial', async t => {
  const f = fixture(t);
  await f.select(first);
  f.permissions.delete('health.private.view');
  f.open();
  assert.equal(f.requests.length, 0);
  f.permissions.add('health.private.view');
  f.emit('ra:permissions-loaded');
  await f.answer(0, 'Visible while assigned');
  assert.match(f.panel.textContent, /Visible while assigned/);
  f.emit('ra:staff-access-refreshing');
  assert.equal(f.panel.textContent, '');
  f.emit('ra:permissions-loaded');
  f.requests[1].resolve({ error: { code: '42501', message: 'Private server details' } });
  await settle();
  assert.equal(f.panel.hidden, true);
  assert.doesNotMatch(f.panel.textContent, /Private server details|Visible while assigned/);
  assert.equal(f.el('coaching-modal').getAttribute('aria-hidden'), 'false');
  f.permissions.delete('coaching.view');
  f.emit('ra:permissions-loaded');
  f.open();
  assert.equal(f.requests.length, 2);
});
