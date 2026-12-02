const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const page = fs.readFileSync('portal/scheduling.html', 'utf8');
const script = fs.readFileSync('portal/scheduling-session.js', 'utf8');
const bookingScript = fs.readFileSync('portal/portal-advocate-booking.js', 'utf8');
const requestScript = fs.readFileSync('portal/portal-scheduling-requests.js', 'utf8');
const calendarScript = fs.readFileSync('portal/portal-team-calendar.js', 'utf8');
const workScript = fs.readFileSync('portal/portal-work-desk.js', 'utf8');
const origin = 'https://deploy-preview-123--revitalizedacademy-staging.netlify.app';

function load(t, result = { data: { advocate: false, configure: false } }) {
  const { window } = new JSDOM(page, { url: `${origin}/portal/scheduling.html`, runScripts: 'outside-only' });
  const { document } = window;
  t.after(() => window.close());
  let listener;
  const calls = [];
  const tables = [];
  const events = [];
  const client = {
    rpc(name, args) { calls.push(name); return Promise.resolve(typeof result === 'function' ? result(name, args) : result); },
    from(table) {
      tables.push(table);
      const result = Promise.resolve({ data: [] });
      for (const method of ['select', 'eq', 'order', 'range']) result[method] = () => result;
      return result;
    },
    auth: {
      onAuthStateChange(callback) { listener = callback; },
      async signOut(options) {
        assert.equal(options.scope, 'local');
        listener('SIGNED_OUT', null);
        return { error: null };
      }
    }
  };
  window.RVA_ENV = { projectRef: 'ferlxtisjxdvkjkgkqiy' };
  window.supabase = { createClient: (url, key, options) => {
    assert.equal(options.auth.storageKey, 'rva-scheduling-auth-ferlxtisjxdvkjkgkqiy');
    assert.equal(options.auth.detectSessionInUrl, false);
    return client;
  } };
  document.addEventListener('ra:scheduling-access', event => events.push(event.detail.advocate));
  window.eval(script);
  const settle = () => new Promise(resolve => window.setTimeout(resolve, 5));
  return { window, document, calls, tables, events, settle, emit: (...args) => listener(...args) };
}

test('scheduling entry denies anonymous and signed-in users without advocate authority', async (t) => {
  const fixture = load(t, { data: { configure: true, advocate: false } });
  fixture.emit('INITIAL_SESSION', null);
  await fixture.settle();
  assert.deepEqual(fixture.calls, []);
  fixture.emit('SIGNED_IN', { user: { id: 'anonymous', is_anonymous: true } });
  await fixture.settle();
  assert.deepEqual(fixture.calls, []);
  fixture.emit('SIGNED_IN', { user: { id: 'founder' } });
  await fixture.settle();
  assert.deepEqual(fixture.calls, ['rva_scheduling_access']);
  assert(fixture.document.querySelector('#portal-view').classList.contains('hidden'));
  assert.equal(fixture.window.RA_PORTAL.currentUserId(), null);
  assert.match(fixture.document.querySelector('#scheduling-sign-in-status').textContent, /does not have Health Advocate/);
});

test('verified advocate gets a restricted workspace and sign-out clears its identity', async (t) => {
  const fixture = load(t, { data: { advocate: true, configure: false } });
  fixture.emit('SIGNED_IN', { user: { id: 'authorized-advocate' } });
  await fixture.settle();
  assert.equal(fixture.window.RA_PORTAL.currentUserId(), 'authorized-advocate');
  assert.equal(fixture.window.RA_PORTAL.hasPermission('crm.people.view'), false);
  assert(!fixture.document.querySelector('#portal-view').classList.contains('hidden'));
  assert(fixture.events.includes(true));
  fixture.document.querySelector('#scheduling-sign-out').click();
  await fixture.settle();
  assert.equal(fixture.window.RA_PORTAL.currentUserId(), null);
  assert(fixture.document.querySelector('#portal-view').classList.contains('hidden'));
  assert.equal(fixture.events.at(-1), false);
});

test('a delayed authority result cannot reopen scheduling after sign-out', async (t) => {
  let finish;
  const fixture = load(t, new Promise(resolve => { finish = resolve; }));
  fixture.emit('SIGNED_IN', { user: { id: 'authorized-advocate' } });
  await fixture.settle();
  fixture.emit('SIGNED_OUT', null);
  finish({ data: { advocate: true, configure: false } });
  await fixture.settle();
  assert.equal(fixture.window.RA_PORTAL.currentUserId(), null);
  assert(!fixture.events.includes(true));
});

test('a structurally eligible client enters the restricted scheduling workspace without advocate rights', async (t) => {
  const fixture = load(t, name => {
    if (name === 'rva_scheduling_access') return { data: { advocate: false, book: true, configure: false } };
    assert.equal(name, 'rva_scheduling_list_requests');
    return { data: [] };
  });
  fixture.window.eval(requestScript);
  fixture.emit('SIGNED_IN', { user: { id: 'assigned-client' } });
  await fixture.settle();
  assert(!fixture.document.querySelector('#portal-view').classList.contains('hidden'));
  assert.equal(fixture.window.RA_PORTAL.currentUserId(), 'assigned-client');
  assert.equal(fixture.window.RA_PORTAL.schedulingAccess().advocate, false);
  assert.equal(fixture.window.RA_PORTAL.schedulingAccess().book, true);
  assert.equal(fixture.window.RA_PORTAL.schedulingAccess().configure, false);
  assert.equal(fixture.document.querySelector('[data-bookers]').hidden, true);
  assert.deepEqual(fixture.calls, ['rva_scheduling_access', 'rva_scheduling_list_requests']);
});

test('an authorized host can manage their bookers in the restricted scheduling workspace', async (t) => {
  const responses = {
    rva_scheduling_access: { advocate: true, book: true, configure: false, manage_bookers: true },
    rva_scheduling_list_bookers: [{ user_id: 'fixture-booker', display_name: 'Fixture Booker', enabled: true }],
    rva_scheduling_list_requests: []
  };
  const fixture = load(t, name => {
    assert(Object.hasOwn(responses, name), `unexpected RPC ${name}`);
    return { data: responses[name] };
  });
  fixture.window.eval(requestScript);
  fixture.emit('SIGNED_IN', { user: { id: 'fixture-host' } });
  await fixture.settle();

  const bookers = fixture.document.querySelector('[data-bookers]');
  assert.equal(fixture.window.RA_PORTAL.schedulingAccess().configure, false);
  assert.equal(bookers.hidden, false);
  assert.equal(bookers.querySelector('label').textContent, 'Fixture Booker');
  assert.equal(bookers.querySelector('input').checked, true);

  fixture.document.querySelector('#scheduling-sign-out').click();
  await fixture.settle();
  assert.equal(bookers.hidden, true);
  assert.equal(bookers.querySelector('label'), null);
});

test('a host without booker access can approve requests and manage bookers in the restricted workspace', async (t) => {
  const pending = {
    id: 'fixture-request', host_user_id: 'fixture-host', requester_display_name: 'Fixture Booker',
    purpose_title: 'Consultation', starts_at: '2026-12-02T17:00:00Z', status: 'requested', can_decide: true
  };
  const fixture = load(t, (name, args) => {
    if (name === 'rva_scheduling_access') {
      return { data: { advocate: false, book: false, configure: false, manage_bookers: true } };
    }
    if (name === 'rva_scheduling_list_bookers') {
      return { data: [{ user_id: 'fixture-booker', display_name: 'Fixture Booker', enabled: true }] };
    }
    if (name === 'rva_scheduling_list_requests') return { data: [pending] };
    if (['rva_scheduling_calendar', 'rva_project_task_access', 'my_portal_work_items'].includes(name)) return { data: [] };
    assert.equal(name, 'rva_scheduling_decide_request');
    assert.equal(args.p_request_id, pending.id);
    assert.equal(args.p_approve, true);
    pending.status = 'scheduled';
    pending.can_decide = false;
    return { data: { id: pending.id, status: pending.status } };
  });
  fixture.window.eval(bookingScript);
  fixture.window.eval(requestScript);
  fixture.window.eval(calendarScript);
  fixture.window.eval(workScript);
  fixture.emit('SIGNED_IN', { user: { id: 'fixture-host' } });
  await fixture.settle();

  const access = fixture.window.RA_PORTAL.schedulingAccess();
  const booking = fixture.document.querySelector('#advocate-booking-panel');
  const calendar = fixture.document.querySelector('#team-calendar-panel');
  const work = fixture.document.querySelector('#work-desk-panel');
  const bookers = fixture.document.querySelector('[data-bookers]');
  const list = fixture.document.querySelector('[data-request-list]');
  const notice = fixture.document.querySelector('#scheduling-requests-notice');
  assert(!fixture.document.querySelector('#portal-view').classList.contains('hidden'));
  assert.equal(access.book, false);
  assert.equal(access.configure, false);
  assert(booking.classList.contains('hidden'));
  assert(calendar.classList.contains('hidden'));
  assert(work.classList.contains('hidden'));
  assert.equal(bookers.hidden, false);
  assert.equal(bookers.querySelector('label').textContent, 'Fixture Booker');
  assert.equal(notice.hidden, false);
  assert.equal(notice.textContent, '1 booking request');
  assert.equal(list.querySelector('button').textContent, 'Approve booking');

  list.querySelector('button').click();
  await fixture.settle();
  assert.match(list.textContent, /Approved and booked/);
  assert.equal(notice.hidden, true);
  fixture.document.querySelector('#calendar-refresh').click();
  fixture.document.querySelector('#work-refresh').click();
  fixture.document.querySelector('#project-task-form').dispatchEvent(new fixture.window.Event('submit', { cancelable: true }));
  await fixture.settle();
  assert(calendar.classList.contains('hidden'));
  assert(work.classList.contains('hidden'));
  assert.deepEqual(fixture.tables, []);
  assert.deepEqual(fixture.calls, [
    'rva_scheduling_access', 'rva_scheduling_list_bookers', 'rva_scheduling_list_requests',
    'rva_scheduling_decide_request', 'rva_scheduling_list_requests'
  ]);

  fixture.document.querySelector('#scheduling-sign-out').click();
  await fixture.settle();
  assert.equal(fixture.window.RA_PORTAL.currentUserId(), null);
  assert.equal(bookers.hidden, true);
  assert.equal(bookers.querySelector('label'), null);
  assert.equal(list.childElementCount, 0);
  assert(fixture.document.querySelector('#portal-view').classList.contains('hidden'));
});
