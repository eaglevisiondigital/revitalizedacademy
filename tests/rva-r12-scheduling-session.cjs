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

test('member appointment UI books, reschedules and cancels through the existing member RPCs', async (t) => {
  const office = { user_id: 'assigned-coach', display_name: 'Coach Fixture', host_type: 'coach' };
  const purpose = { id: 'consult', title: 'Consultation', hosts: [office], preparation_questions: [] };
  const time = new Date();
  time.setHours(10, 0, 0, 0);
  const first = time.toISOString();
  time.setHours(12, 0, 0, 0);
  const second = time.toISOString();
  const controls = [];
  let appointments = [];
  const fixture = load(t, (name, args) => {
    switch (name) {
      case 'rva_scheduling_access':
        return { data: { advocate: false, book: true, client: true } };
      case 'rva_scheduling_member_workspace':
        assert.equal(args.p_include_three_way, true);
        return { data: { purposes: [purpose], appointments } };
      case 'rva_scheduling_member_slots':
        assert.equal(args.p_purpose_id, 'consult');
        assert.equal(args.p_host_user_id, office.user_id);
        assert.equal(args.p_booking_id, appointments[0]?.id);
        return { data: [{ starts_at: first, booking_mode: 'instant' }, { starts_at: second, booking_mode: 'instant' }] };
      case 'rva_scheduling_member_book':
        controls.push({ name, args });
        appointments = [{ id: 'member-booking', title: purpose.title, purpose_id: purpose.id,
          host_name: office.display_name, host_id: office.user_id, starts_at: args.p_starts_at,
          status: 'scheduled', meeting_url: 'https://example.test/meeting', can_manage: true }];
        return { data: appointments[0] };
      case 'rva_scheduling_member_change':
        controls.push({ name, args });
        appointments = args.p_starts_at ? [{ ...appointments[0], starts_at: args.p_starts_at }] : [];
        return { data: { id: args.p_booking_id } };
      default:
        assert.fail(`Unexpected member request ${name}`);
    }
  });
  fixture.window.confirm = () => true;
  fixture.window.eval(fs.readFileSync('portal/client-scheduling.js', 'utf8'));
  for (const module of [requestScript, bookingScript, calendarScript, workScript]) fixture.window.eval(module);
  fixture.emit('SIGNED_IN', { user: { id: 'verified-client' } });
  await fixture.settle();
  const q = selector => fixture.document.querySelector(selector);
  const click = selector => q(selector).click();
  const action = label => Array.from(q('[data-appointments]').querySelectorAll('button')).find(button => button.textContent === label);
  assert.equal(q('#rva-appointments-heading').textContent, 'Booking & Appointments');
  assert(q('#portal-view').classList.contains('rva-client-scheduling'));
  assert(q('#advocate-booking-panel').classList.contains('hidden'));
  assert(!q('[data-no-appointments]').hidden);
  click('[data-book-tab]');
  await fixture.settle();
  assert.equal(q('[data-host-name]').textContent, office.display_name);
  assert.equal(q('[data-days]').childElementCount, 5);
  assert.equal(q('[data-booking-form] button[type=submit]').disabled, true);
  click('[data-slots] button');
  click('[data-booking-form] button[type=submit]');
  await fixture.settle();
  assert.equal(controls[0].args.p_starts_at, first);
  assert.equal(q('[data-appointments] a').href, 'https://example.test/meeting');
  action('Reschedule').click();
  await fixture.settle();
  assert.equal(q('[data-slots]').childElementCount, 1);
  click('[data-slots] button');
  click('[data-booking-form] button[type=submit]');
  await fixture.settle();
  assert.equal(q('[data-appointments] time').dateTime, second);
  assert.equal(controls[1].args.p_booking_id, 'member-booking');
  assert.equal(controls[1].args.p_starts_at, second);
  action('Cancel').click();
  await fixture.settle();
  assert.equal(controls[2].args.p_starts_at, null);
  assert(!q('[data-no-appointments]').hidden);
  click('#scheduling-sign-out');
  await fixture.settle();
  assert(q('#member-booking-panel').hidden);
  assert.equal(q('#member-booking-panel').childElementCount, 0);
});

test('member requests display the pending card and 45-minute policy on real slot selection', async (t) => {
  const startsAt = new Date().toISOString();
  const coach = { user_id: 'fixture-host', display_name: 'Coach Fixture', host_type: 'coach' };
  const purpose = { id: 'three-way', title: 'Three-way call', hosts: [coach], preparation_questions: [] };
  let request;
  const fixture = load(t, (name, args) => {
    if (name === 'rva_scheduling_access') return { data: { client: true } };
    if (name === 'rva_scheduling_member_workspace') return { data: { purposes: [purpose], appointments: request ? [request] : [] } };
    if (name === 'rva_scheduling_member_slots') return { data: [{ starts_at: startsAt, booking_mode: 'request' }] };
    assert.equal(name, 'rva_scheduling_member_book');
    assert.equal(args.p_host_user_id, coach.user_id);
    request = { id: 'request-fixture', status: 'requested', title: purpose.title, starts_at: startsAt,
      host_name: coach.display_name, meeting_url: 'https://example.test/private' };
    return { data: request };
  });
  fixture.window.eval(fs.readFileSync('portal/client-scheduling.js', 'utf8'));
  fixture.emit('SIGNED_IN', { user: { id: 'verified-client' } });
  await fixture.settle();
  const q = selector => fixture.document.querySelector(selector);
  q('[data-book-tab]').click();
  await fixture.settle();
  q('[data-slots] button').click();
  assert.match(q('[data-booking-policy]').textContent, /auto-decline after 45 minutes/);
  const submit = q('[data-booking-form] button[type=submit]');
  assert.equal(submit.textContent, 'Send Request');
  submit.click();
  await fixture.settle();
  assert.match(q('[data-appointments]').textContent, /Pending Request.*awaiting approval from Coach Fixture/);
  assert.equal(q('[data-appointments] a'), null);
  q('[data-book-tab]').click();
  assert(!q('[data-pending-appointments]').hidden);
});

test('a host selects an eligible Health Advocate before approving a member Three-way request', async (t) => {
  const requests = [{ id: 'member-request', host_user_id: 'fixture-host', can_decide: true, status: 'requested',
    purpose_title: 'Three-way call', needs_advocate_selection: true, starts_at: new Date().toISOString() }];
  const approvals = [];
  const fixture = load(t, (name, args) => {
    switch (name) {
      case 'rva_scheduling_access':
        return { data: { advocate: false, book: false, manage_bookers: true } };
      case 'rva_scheduling_list_bookers':
        return { data: [] };
      case 'rva_scheduling_list_requests':
        return { data: requests };
      case 'rva_scheduling_request_advocates':
        assert.equal(args.p_request_id, 'member-request');
        return { data: [{ user_id: 'eligible', display_name: 'Eligible Health Advocate' }] };
      case 'rva_scheduling_decide_request_with_advocate':
        approvals.push(args);
        requests[0].status = 'scheduled';
        return { data: { status: 'scheduled' } };
      default:
        assert.fail(`Unexpected host request ${name}`);
    }
  });
  fixture.window.eval(requestScript);
  fixture.emit('SIGNED_IN', { user: { id: 'fixture-host' } });
  await fixture.settle();
  const action = label => Array.from(fixture.document.querySelectorAll('[data-request-list] button'))
    .find(button => button.textContent === label);
  assert(action('Approve booking').hidden);
  action('Choose Health Advocate').click();
  await fixture.settle();
  assert(action('Approve booking').disabled);
  const chooser = fixture.document.querySelector('[data-request-list] select');
  chooser.value = 'eligible';
  chooser.dispatchEvent(new fixture.window.Event('change'));
  action('Approve booking').click();
  await fixture.settle();
  assert.equal(approvals[0].p_request_id, 'member-request');
  assert.equal(approvals[0].p_advocate_user_id, 'eligible');
  assert.match(fixture.document.querySelector('[data-request-list]').textContent, /Approved and booked/);
});

test('a member following a request outcome link sees open blocks for the same eligible host', async (t) => {
  const today = new Date();
  const instant = new Date(today).setHours(12, 0, 0, 0);
  const request = new Date(today).setHours(14, 0, 0, 0);
  const coach = { user_id: 'linked-host', display_name: 'Linked Coach', host_type: 'coach' };
  const other = { user_id: 'other-host', display_name: 'Other Coach', host_type: 'coach' };
  const choices = [{ id: 'first-purpose', title: 'Consultation', hosts: [other] },
    { id: 'linked-purpose', title: 'Meet & Greet', hosts: [other, coach] }];
  const fixture = load(t, (name, args) => {
    if (name === 'rva_scheduling_access') return { data: { client: true } };
    if (name === 'rva_scheduling_member_workspace') return { data: { purposes: choices, appointments: [] } };
    assert.equal(name, 'rva_scheduling_member_slots');
    assert.equal(args.p_purpose_id, 'linked-purpose');
    assert.equal(args.p_host_user_id, 'linked-host');
    return { data: [{ starts_at: new Date(instant).toISOString(), booking_mode: 'instant' },
      { starts_at: new Date(request).toISOString(), booking_mode: 'request' }] };
  });
  fixture.window.history.replaceState({}, '', '?open=1&purpose=linked-purpose&host=linked-host');
  fixture.window.eval(fs.readFileSync('portal/client-scheduling.js', 'utf8'));
  fixture.emit('SIGNED_IN', { user: { id: 'verified-client' } });
  await fixture.settle();
  const q = selector => fixture.document.querySelector(selector);
  assert(!q('[data-booking-form]').hidden);
  assert.equal(q('[data-host-name]').textContent, coach.display_name);
  assert.equal(q('[data-slots]').childElementCount, 1);
  assert.equal(q('[data-slots] small'), null);
});
