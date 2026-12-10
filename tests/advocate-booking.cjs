const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const script = fs.readFileSync(path.join(__dirname, '../portal/portal-advocate-booking.js'), 'utf8');
const requestScript = fs.readFileSync(path.join(__dirname, '../portal/portal-scheduling-requests.js'), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
const hosts = [
  { user_id: 'founder-justyn', display_name: 'Fixture Justyn', host_type: 'founder', time_zone: 'America/Chicago' },
  { user_id: 'founder-elle', display_name: 'Fixture Elle', host_type: 'founder', time_zone: 'America/Los_Angeles' }
];
const purposes = [
  { id: 'three_way_call', title: 'Three-way call', duration_minutes: 30, required_participants: ['advocate', 'client', 'host'] },
  { id: 'meet_and_greet', title: 'Meet and greet', duration_minutes: 15, required_participants: ['advocate', 'host'] },
  { id: 'consultation', title: 'Consultation', duration_minutes: 60, required_participants: ['client', 'host'] }
].map(purpose => ({
  ...purpose,
  location: 'Video call',
  preparation_questions: [{ key: 'goal', label: 'What is the main goal?', required: true }],
  hosts
}));
const startsAt = '2099-03-15T16:00:00Z';
const endsAt = '2099-03-15T16:30:00Z';
const slotFor = host => ({
  host_user_id: host.user_id, host_name: host.display_name, starts_at: startsAt, ends_at: endsAt, time_zone: host.time_zone
});

function rpcFixture() {
  const calls = [];
  const reservations = [];
  let failure = null;
  const handlers = {
    rva_scheduling_list_purposes: () => ({ data: purposes }),
    rva_scheduling_list_slots(args) {
      const available = hosts.filter(host => (!args.p_host_user_id || args.p_host_user_id === host.user_id)
        && !reservations.some(row => row.calendar.host_user_id === host.user_id));
      return { data: available.map(slotFor) };
    },
    rva_scheduling_book(args) {
      if (failure) return { error: { message: failure } };
      if (reservations.some(row => row.calendar.host_user_id === args.p_host_user_id)) return { error: { message: 'SLOT_TAKEN' } };
      const purpose = purposes.find(row => row.id === args.p_purpose_id);
      const host = hosts.find(row => row.user_id === args.p_host_user_id);
      const calendar = { id: `booking-${reservations.length + 1}`, ...slotFor(host), status: 'scheduled', location: purpose.location };
      const record = {
        calendar,
        participants: purpose.required_participants,
        tasks: [{ assignee: host.user_id, source: 'booking_follow_up' }, { assignee: 'fixture-advocate', source: 'booking_follow_up' }]
      };
      reservations.push(record);
      return { data: calendar };
    }
  };
  return {
    reservations, calls, handlers,
    fail(code) { failure = code; },
    async rpc(name, args) {
      calls.push({ name, args });
      assert.equal(typeof handlers[name], 'function', `unexpected RPC ${name}`);
      return handlers[name](args);
    }
  };
}

function createPage(t, api, access = { advocate: true }, url, timeZone) {
  const dom = new JSDOM('<section id="advocate-booking-panel" class="hidden"></section><section id="preview"></section>', {
    runScripts: 'outside-only', url
  });
  t.after(() => dom.window.close());
  const { window } = dom;
  const { document } = window;
  if (timeZone) {
    window.Intl.DateTimeFormat = function (locale, options) {
      return new Intl.DateTimeFormat(locale || 'en-US', { timeZone, ...options });
    };
  }
  window.RA_PORTAL = { authClient: api, schedulingAccess: () => access };
  window.eval(script);
  const get = id => document.getElementById(`advocate-booking-${id}`);
  const choose = (id, value) => {
    const control = get(id);
    control.value = value;
    control.dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  const slots = () => [...document.querySelectorAll('[name="advocate-booking-slot"]')];
  const selectSlot = hostId => slots().find(radio => radio.dataset.hostUserId === hostId).click();
  const enterDetails = () => {
    get('client-name').value = 'Fixture Client';
    get('client-email').value = 'fixture@example.invalid';
    get('notes').value = 'Preview fixture only';
    document.querySelector('[data-question-key="goal"]').value = 'Review the next steps.';
  };

  return { window, document, get, choose, slots, selectSlot, enterDetails };
}

for (const purpose of purposes) {
  test(`${purpose.title} sends the selected server slot, client details and preparation to one booking RPC`, async t => {
    const api = rpcFixture();
    const page = createPage(t, api);
    await settle();
    assert.deepEqual([...page.get('purpose').options].slice(1).map(option => option.textContent), purposes.map(row => row.title));
    page.choose('purpose', purpose.id);
    await settle();
    assert.equal(api.calls.at(-1).args.p_host_user_id, null);
    assert.deepEqual(page.slots().map(slot => slot.dataset.hostUserId), hosts.map(host => host.user_id));
    page.choose('start-date', '2099-03-15');
    page.choose('host', hosts[1].user_id);
    await settle();
    const query = api.calls.at(-1).args;
    assert.equal(query.p_purpose_id, purpose.id);
    assert.equal(query.p_host_user_id, hosts[1].user_id);
    assert.equal(new Date(query.p_range_start).getDate(), 15);
    assert.equal(new Date(query.p_range_end).getDate(), 22);
    assert.deepEqual(page.slots().map(slot => slot.dataset.hostUserId), [hosts[1].user_id]);
    page.selectSlot(hosts[1].user_id);
    page.enterDetails();
    const refreshes = [];
    page.document.addEventListener('ra:scheduling-booked', event => refreshes.push(event.detail.bookingId));
    page.get('confirm').click();
    await settle();

    const booking = api.calls.find(call => call.name === 'rva_scheduling_book');
    assert.deepEqual(JSON.parse(JSON.stringify(booking.args)), {
      p_purpose_id: purpose.id,
      p_host_user_id: hosts[1].user_id,
      p_starts_at: startsAt,
      p_details: {
        client_name: 'Fixture Client', client_email: 'fixture@example.invalid', notes: 'Preview fixture only',
        answers: { goal: 'Review the next steps.' }
      }
    });
    assert.match(page.get('status').textContent, /Booking confirmed/);
    assert.match(page.get('receipt').textContent, /Fixture Elle/);
    assert.deepEqual(refreshes, ['booking-1']);
    assert.equal(api.reservations[0].calendar.status, 'scheduled');
    assert.deepEqual(api.reservations[0].participants, purpose.required_participants);
    assert.equal(api.reservations[0].tasks.length, 2);
    assert.equal(page.get('client-name').value, '');
  });
}

test('founder preview and advocate booking display one server instant in each browser time zone', async t => {
  const api = rpcFixture();
  const host = hosts[1];
  const purpose = purposes[0];
  const founder = createPage(t, api, { advocate: false }, undefined, 'America/Los_Angeles');
  const advocate = createPage(t, api, undefined, undefined, 'America/New_York');
  await settle();

  const preview = founder.document.getElementById('preview');
  founder.window.RVA_BOOKING_PREVIEW.render(preview, { purpose, slots: [slotFor(host)] });
  assert.match(preview.textContent, /9:00 AM PDT.*9:30 AM PDT/);

  advocate.choose('purpose', purpose.id);
  advocate.choose('host', host.user_id);
  await settle();
  const slot = advocate.slots()[0];
  assert.equal(slot.dataset.startsAt, startsAt);
  assert.match(slot.parentElement.textContent, /12:00 PM EDT.*12:30 PM EDT/);
  advocate.selectSlot(host.user_id);
  advocate.enterDetails();
  advocate.get('confirm').click();
  await settle();

  const booking = api.calls.find(call => call.name === 'rva_scheduling_book');
  assert.equal(booking.args.p_starts_at, startsAt);
  assert.equal(api.reservations[0].calendar.starts_at, startsAt);
  assert.match(advocate.get('receipt').textContent, /12:00 PM EDT.*12:30 PM EDT/);
});

test('last slot taken refreshes availability and retains details without showing a second confirmation', async t => {
  const api = rpcFixture();
  const first = createPage(t, api);
  const second = createPage(t, api);
  await settle();
  for (const page of [first, second]) {
    page.choose('purpose', purposes[0].id);
    page.choose('host', hosts[0].user_id);
  }
  await settle();
  for (const page of [first, second]) {
    page.selectSlot(hosts[0].user_id);
    page.enterDetails();
    page.get('confirm').click();
  }
  await settle();
  assert.equal(api.calls.filter(call => call.name === 'rva_scheduling_book').length, 2);
  assert.equal(api.reservations.length, 1);
  assert.match(first.get('status').textContent, /Booking confirmed/);
  assert.match(second.get('status').textContent, /Someone just booked that time/);
  assert.equal(second.get('receipt').hidden, true);
  assert.equal(second.slots().length, 0);
  assert.equal(second.get('client-name').value, 'Fixture Client');
});

test('host withdrawal and minimum notice explain the rejection and preserve client details', async t => {
  const api = rpcFixture();
  const page = createPage(t, api);
  await settle();
  page.choose('purpose', purposes[0].id);
  await settle();
  for (const [code, message] of [['FOUNDER_UNAVAILABLE', /host is unavailable/], ['MINIMUM_NOTICE', /minimum notice/]]) {
    api.fail(code);
    page.selectSlot(hosts[0].user_id);
    page.enterDetails();
    page.get('confirm').click();
    await settle();
    assert.match(page.get('status').textContent, message);
    assert.equal(page.get('receipt').hidden, true);
    assert.equal(page.get('client-name').value, 'Fixture Client');
  }
  assert.equal(api.reservations.length, 0);
});

test('purpose deactivation refreshes the catalog and retains the entered client details', async t => {
  const api = rpcFixture();
  const page = createPage(t, api);
  await settle();
  page.choose('purpose', purposes[0].id);
  await settle();
  page.selectSlot(hosts[0].user_id);
  page.enterDetails();
  assert.equal(page.get('client-name').maxLength, 160);
  assert.equal(page.get('notes').maxLength, 4000);
  api.handlers.rva_scheduling_list_purposes = () => ({ data: purposes.slice(1) });
  api.fail('PURPOSE_UNAVAILABLE');
  page.get('confirm').click();
  await settle();
  assert.equal(page.get('purpose').querySelector(`option[value="${purposes[0].id}"]`), null);
  assert.match(page.get('status').textContent, /call purpose is no longer available/);
  assert.equal(page.get('client-name').value, 'Fixture Client');
  assert.equal(api.reservations.length, 0);
});

test('incomplete preparation prevents submission and a stale slot request never replaces the current result', async t => {
  const api = rpcFixture();
  let finishStaleRequest;
  const stale = new Promise(resolve => { finishStaleRequest = resolve; });
  const loadSlots = api.handlers.rva_scheduling_list_slots;
  api.handlers.rva_scheduling_list_slots = args => args.p_host_user_id ? loadSlots(args) : stale;
  const page = createPage(t, api);
  await settle();
  page.choose('purpose', purposes[0].id);
  page.choose('host', hosts[1].user_id);
  await settle();
  finishStaleRequest({ data: [slotFor(hosts[0])] });
  await settle();
  assert.deepEqual(page.slots().map(slot => slot.dataset.hostUserId), [hosts[1].user_id]);
  page.selectSlot(hosts[1].user_id);
  page.enterDetails();
  page.document.querySelector('[data-question-key="goal"]').value = '  ';
  page.get('confirm').click();
  await settle();
  assert.equal(api.calls.filter(call => call.name === 'rva_scheduling_book').length, 0);
  assert.match(page.get('status').textContent, /required preparation answers/);
});

test('unauthorized sessions do not load data and revoked sessions clear private fields before stale result', async t => {
  const api = rpcFixture();
  const page = createPage(t, api, null);
  await settle();
  assert.equal(api.calls.length, 0);
  let finishBooking;
  const pending = new Promise(resolve => { finishBooking = resolve; });
  api.handlers.rva_scheduling_book = () => pending;
  page.document.dispatchEvent(new page.window.CustomEvent('ra:scheduling-access', { detail: { advocate: true } }));
  await settle();
  page.choose('purpose', purposes[0].id);
  await settle();
  page.selectSlot(hosts[0].user_id);
  page.enterDetails();
  page.get('confirm').click();
  page.get('confirm').click();
  assert.equal(api.calls.filter(call => call.name === 'rva_scheduling_book').length, 1);
  page.document.dispatchEvent(new page.window.CustomEvent('ra:scheduling-access', { detail: { advocate: false } }));
  finishBooking({ data: { id: 'stale-booking', ...slotFor(hosts[0]) } });
  await settle();
  assert.equal(page.get('panel').classList.contains('hidden'), true);
  assert.equal(page.get('panel').childElementCount, 0);
});

test('founder preview shares host, slot and preparation controls without booking capability', async t => {
  const api = rpcFixture();
  const page = createPage(t, api, { configure: true, advocate: false });
  const preview = page.document.getElementById('preview');
  page.window.RVA_BOOKING_PREVIEW.render(preview, { purpose: purposes[0], slots: hosts.map(slotFor) });
  const hostChoice = preview.querySelector('[data-preview-host]');
  hostChoice.value = hosts[1].user_id;
  hostChoice.dispatchEvent(new page.window.Event('change'));
  const visibleSlot = preview.querySelector('input[type="radio"]');
  assert.equal(visibleSlot.dataset.hostUserId, hosts[1].user_id);
  visibleSlot.click();
  assert.equal(preview.querySelector('[data-preview-details]').hidden, false);
  assert.match(preview.querySelector('[data-preparation]').textContent, /What is the main goal/);
  assert.equal(preview.querySelector('button').disabled, true);
  assert.equal(api.calls.length, 0);
});

test('request-mode selection and receipt stay distinct from a confirmed appointment', async t => {
  const api = rpcFixture();
  api.handlers.rva_scheduling_list_slots = () => ({ data: [{ ...slotFor(hosts[0]), booking_mode: 'request' }] });
  api.handlers.rva_scheduling_book = () => ({ data: {
    ...slotFor(hosts[0]), id: 'request-1', status: 'requested', request_expires_at: '2099-03-15T15:30:00Z',
    meeting_url: 'https://example.invalid/confirmed-only'
  } });
  const page = createPage(t, api);
  const requested = [];
  const confirmed = [];
  page.document.addEventListener('ra:scheduling-requested', event => requested.push(event.detail.bookingId));
  page.document.addEventListener('ra:scheduling-booked', event => confirmed.push(event.detail.bookingId));
  await settle();
  page.choose('purpose', purposes[0].id);
  await settle();
  assert.match(page.slots()[0].parentElement.textContent, /Host approval required/);
  page.selectSlot(hosts[0].user_id);
  page.enterDetails();
  assert.equal(page.get('confirm').textContent, 'Request booking');
  page.get('confirm').click();
  await settle();
  assert.equal(page.get('status').textContent, 'Booking request sent. Awaiting host approval.');
  assert.match(page.get('receipt').textContent, /Awaiting host approval until/);
  assert.equal(page.get('receipt').querySelector('a'), null);
  assert.deepEqual(requested, ['request-1']);
  assert.deepEqual(confirmed, []);
  page.document.dispatchEvent(new page.window.CustomEvent('ra:scheduling-request-status', {
    detail: { id: 'request-1', status: 'auto_declined' }
  }));
  assert(page.get('receipt').hidden);
  assert.match(page.get('status').textContent, /Booking request expired/);
});

function requestFor(id, overrides = {}) {
  return {
    id,
    purpose_id: purposes[0].id,
    purpose_title: purposes[0].title,
    host_user_id: hosts[0].user_id,
    host_display_name: hosts[0].display_name,
    advocate_user_id: 'fixture-advocate',
    requester_display_name: 'Fixture Advocate',
    starts_at: startsAt,
    ends_at: endsAt,
    status: 'requested',
    request_expires_at: '2099-03-15T15:30:00Z',
    can_decide: false,
    ...overrides
  };
}

function createRequestPage(t, { user, advocate = false, manageBookers = false, rows, bookingApi = rpcFixture() }) {
  const { window } = new JSDOM(`
    <button type="button" id="scheduling-requests-notice" hidden></button>
    <section id="scheduling-requests-panel" class="hidden"></section>
    <section id="advocate-booking-panel" class="hidden"></section>`, { runScripts: 'outside-only' });
  t.after(() => window.close());
  const { document } = window;
  const calls = [];
  const access = { book: true, advocate, manage_bookers: manageBookers };
  let actor = user;
  let bookerEnabled = true;
  window.RA_PORTAL = {
    schedulingWorkspace: advocate ? 'advocate' : undefined,
    schedulingAccess: advocate ? () => access : undefined,
    currentUserId: () => actor,
    authClient: {
      async rpc(name, args) {
        calls.push({ name, args: args && JSON.parse(JSON.stringify(args)) });
        if (name === 'rva_scheduling_access') return { data: access };
        if (name === 'rva_scheduling_list_requests') return { data: rows };
        if (name === 'rva_scheduling_list_bookers') return { data: [{ user_id: 'assigned-booker', display_name: 'Assigned Bookers', enabled: bookerEnabled }] };
        if (name === 'rva_scheduling_set_booker') {
          bookerEnabled = args.p_enabled;
          return { data: true };
        }
        if (name === 'rva_scheduling_decide_request') {
          const row = rows.find(item => item.id === args.p_request_id);
          row.status = args.p_approve ? 'scheduled' : 'declined';
          row.can_decide = false;
          return { data: { id: row.id, status: row.status } };
        }
        return bookingApi.rpc(name, args);
      }
    }
  };
  window.eval(script);
  window.eval(requestScript);
  return {
    window, document, calls,
    panel: document.querySelector('#scheduling-requests-panel'),
    notice: document.querySelector('#scheduling-requests-notice'),
    signOut() {
      actor = null;
      document.dispatchEvent(new window.CustomEvent('ra:staff-access-reset'));
    }
  };
}

test('staff host receives a website request notice, can approve or decline, and can disable a structural booker', async t => {
  const rows = [requestFor('request-1', { can_decide: true }), requestFor('request-2', { can_decide: true })];
  const page = createRequestPage(t, { user: hosts[0].user_id, manageBookers: true, rows });
  const confirmations = [];
  page.document.addEventListener('ra:scheduling-booked', event => confirmations.push(event.detail.bookingId));
  await settle();
  assert(!page.notice.hidden);
  assert.equal(page.notice.textContent, '2 booking requests');
  assert(!page.document.querySelector('#advocate-booking-panel').classList.contains('hidden'));
  page.notice.click();
  assert.equal(page.document.activeElement.id, 'scheduling-requests-title');
  const buttonsNamed = label => [...page.panel.querySelectorAll('button')].filter(button => button.textContent === label);
  buttonsNamed('Approve booking')[0].click();
  await settle();
  assert.match(page.panel.textContent, /Approved and booked/);
  assert.equal(page.notice.textContent, '1 booking request');
  buttonsNamed('Decline request')[0].click();
  await settle();
  assert.match(page.panel.textContent, /Declined/);
  assert(page.notice.hidden);
  assert.deepEqual(confirmations, ['request-1']);
  assert.deepEqual(page.calls.filter(call => call.name === 'rva_scheduling_decide_request').map(call => call.args), [
    { p_request_id: 'request-1', p_approve: true }, { p_request_id: 'request-2', p_approve: false }
  ]);
  page.panel.querySelector('[data-booker-list] input').click();
  await settle();
  assert.deepEqual(page.calls.find(call => call.name === 'rva_scheduling_set_booker').args,
    { p_booker_user_id: 'assigned-booker', p_enabled: false });
  assert.match(page.panel.querySelector('[data-booker-status]').textContent, /Booking access updated/);
  page.signOut();
  assert(page.panel.classList.contains('hidden'));
  assert.equal(page.panel.querySelector('[data-request-list]').textContent, '');
  assert.equal(page.panel.querySelector('[data-booker-list]').textContent, '');
});

test('booker sees approval and expiry and can return to open slots for the affected host', async t => {
  const rows = [requestFor('request-1'), requestFor('request-2')];
  const api = rpcFixture();
  api.handlers.rva_scheduling_list_slots = () => ({ data: [
    { ...slotFor(hosts[0]), booking_mode: 'instant' }, { ...slotFor(hosts[0]), booking_mode: 'request' }
  ] });
  const page = createRequestPage(t, { user: 'fixture-advocate', advocate: true, rows, bookingApi: api });
  const confirmations = [];
  page.document.addEventListener('ra:scheduling-booked', event => confirmations.push(event.detail.bookingId));
  await settle();
  assert(page.notice.hidden);
  assert.match(page.panel.textContent, /Awaiting host approval/);
  assert.doesNotMatch(page.panel.textContent, /Approve booking|Decline request|Who can book you.*Assigned Bookers/);
  rows[0].status = 'scheduled';
  rows[1].status = 'auto_declined';
  page.panel.querySelector('[data-request-refresh]').click();
  await settle();
  assert.deepEqual(confirmations, ['request-1']);
  assert.match(page.panel.textContent, /Expired without approval. Choose an open block to book instantly/);
  [...page.panel.querySelectorAll('button')].find(button => button.textContent === 'Choose an open block').click();
  await settle();
  const slots = [...page.document.querySelectorAll('[name="advocate-booking-slot"]')];
  assert.deepEqual(slots.map(slot => slot.dataset.bookingMode), ['instant']);
  assert.equal(api.calls.at(-1).args.p_purpose_id, purposes[0].id);
  assert.equal(api.calls.at(-1).args.p_host_user_id, hosts[0].user_id);
  rows[0].status = 'completed';
  page.panel.querySelector('[data-request-refresh]').click();
  await settle();
  assert.match(page.panel.textContent, /Approved booking completed/);
});

test('expiry notification link opens the fresh booking page filtered to instant slots', async t => {
  const api = rpcFixture();
  api.handlers.rva_scheduling_list_slots = () => ({ data: [
    { ...slotFor(hosts[0]), booking_mode: 'instant' }, { ...slotFor(hosts[0]), booking_mode: 'request' }
  ] });
  const page = createPage(t, api, undefined, 'https://example.invalid/portal/scheduling.html?open=1');
  await settle();
  assert.equal(page.document.activeElement, page.get('purpose'));
  assert.match(page.get('status').textContent, /Choose a call purpose to find an open block/);
  page.choose('purpose', purposes[0].id);
  await settle();
  assert(page.document.querySelector('[data-open-only]').checked);
  assert.deepEqual(page.slots().map(slot => slot.dataset.bookingMode), ['instant']);
});

test('request outcome links select the original purpose and host and show only instant slots', async t => {
  const purposeId = purposes[1].id;
  const hostId = hosts[1].user_id;
  for (const pathname of ['/portal/scheduling.html', '/portal/']) {
    const api = rpcFixture();
    api.handlers.rva_scheduling_list_slots = () => ({ data: [
      { ...slotFor(hosts[1]), booking_mode: 'instant' }, { ...slotFor(hosts[1]), booking_mode: 'request' }
    ] });
    const page = createPage(t, api, undefined,
      `https://example.invalid${pathname}?open=1&purpose=${purposeId}&host=${hostId}#calendar`);
    await settle();
    assert.equal(page.get('purpose').value, purposeId);
    assert.equal(page.get('host').value, hostId);
    assert.equal(api.calls.at(-1).args.p_purpose_id, purposeId);
    assert.equal(api.calls.at(-1).args.p_host_user_id, hostId);
    assert.deepEqual(page.slots().map(slot => slot.dataset.bookingMode), ['instant']);
  }
});

test('request outcome links for unlisted purposes or hosts wait for a new selection', async t => {
  for (const [purposeId, hostId] of [
    ['unlisted-purpose', hosts[1].user_id], [purposes[1].id, 'unlisted-host']
  ]) {
    const api = rpcFixture();
    const page = createPage(t, api, undefined,
      `https://example.invalid/portal/scheduling.html?open=1&purpose=${purposeId}&host=${hostId}`);
    await settle();
    assert.equal(page.get('purpose').value, '');
    assert.equal(page.get('host').value, '');
    assert.match(page.get('status').textContent, /Choose a call purpose to find an open block/);
    assert(page.document.querySelector('[data-open-only]').checked);
    assert.equal(api.calls.some(call => call.name === 'rva_scheduling_list_slots'), false);
  }
});
