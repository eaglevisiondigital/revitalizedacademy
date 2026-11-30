const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const script = fs.readFileSync(path.join(__dirname, '../portal/portal-advocate-booking.js'), 'utf8');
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

function createPage(t, api, access = { advocate: true }) {
  const dom = new JSDOM('<section id="advocate-booking-panel" class="hidden"></section><section id="preview"></section>', {
    runScripts: 'outside-only'
  });
  t.after(() => dom.window.close());
  const { window } = dom;
  const { document } = window;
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
