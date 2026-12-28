'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');

const meeting = 'https://zoom.us/j/00000000000?pwd=test&from=coach';
const appointment = {
  item_type: 'journey_appointment', item_id: 'visit', appointment_type: 'consultation',
  scheduled_start: '2035-04-10T14:00:00Z', format: 'In person', location: 'Studio <B>',
};
const nextTick = () => new Promise(resolve => setTimeout(resolve, 0));

async function appointments(t, { rows = [appointment], sessions, requests, send, paid = true } = {}) {
  const { window } = new JSDOM(readFileSync('member/coaching/index.html', 'utf8'), {
    runScripts: 'outside-only', url: 'https://test.invalid/member/coaching/#appointments',
  });
  t.after(() => window.close());
  const user = { id: 'member' };
  let notify;
  const calls = [];
  const reads = [];
  const data = {
    my_member_dashboard: { membership_id: 'active' },
    my_coaching_sessions: sessions,
    my_coaching_requests: requests,
    my_calendar_appointments: rows,
    my_notifications: [{ title: 'Consultation scheduled', body: 'Studio <img> at noon' }],
  };
  const db = {
    auth: {
      onAuthStateChange(fn) { notify = fn; notify('INITIAL_SESSION', { user }); },
      async getUser() { return { data: { user } }; },
    },
    async rpc(name, args) {
      if (name === 'member_paid_access_allowed') return { data: paid };
      if (name !== 'request_calendar_reschedule') return { data: null };
      calls.push({ ...args });
      return send ? send() : { data: 'request' };
    },
    from(table) {
      reads.push(table);
      return {
        data: data[table],
        error: table === 'my_calendar_appointments' && rows === null ? { code: 'PGRST205' } : null,
        select() { return this; }, eq() { return this; }, or() { return this; },
        order() { return this; }, limit() { return this; }, maybeSingle() { return this; },
      };
    },
  };
  window.RVA_ENV = {};
  window.supabase = { createClient: () => db };
  window.eval(readFileSync('member/coaching/coaching.js', 'utf8'));
  await nextTick();
  const find = selector => window.document.querySelector(selector);
  function sendTime(time) {
    find('.reschedule input').value = time;
    find('.reschedule form').requestSubmit();
  }
  return { window, calls, reads, find, sendTime, signOut: () => notify('SIGNED_OUT', null) };
}

test('requesting a different time keeps the original booking and sends only the exact booking identity and local instant', async t => {
  const { find, calls, sendTime, window } = await appointments(t);
  assert.match(find('.appointments li').textContent, /Consultation.*Studio <B>/);
  assert.match(find('.booking-notices').textContent, /Consultation scheduled.*Studio <img>/);
  assert.equal(find('.booking-notices img'), null);
  find('.reschedule button').click();
  const time = '2035-04-12T11:45';
  sendTime(time);
  assert.ok(find('.reschedule button[type=submit]').disabled);
  await nextTick();
  assert.deepEqual(calls, [{ p_item_id: 'visit', p_item_type: 'journey_appointment', p_start: new Date(time).toISOString() }]);
  assert.match(find('.request-status').textContent, /Awaiting coach approval/);
  assert.equal(find('.appointments time').dateTime, new Date(appointment.scheduled_start).toISOString());
  window.location.hash = '#coach';
  window.dispatchEvent(new window.Event('hashchange'));
  assert.equal(find('.reschedule button').textContent, 'Change request');
});

test('a linked request supplies the meeting link, with a single reschedule action for the session', async t => {
  const session = { ...appointment, item_id: 'session', item_type: 'coaching_session',
    appointment_type: 'coaching_session', location_url: null, requested_start: '2035-04-13T16:00:00Z' };
  const { calls, find, sendTime } = await appointments(t, {
    rows: [session, { ...appointment, appointment_type: 'coaching_session' }],
    sessions: [{ session_id: 'session', appointment_id: 'visit' }],
    requests: [{ appointment_id: 'visit', location_url: meeting }],
  });
  assert.equal(find('.appointments li + li'), null);
  assert.equal(find('.appointments a').href, meeting);
  assert.match(find('.request-status').textContent, /Awaiting coach approval/);
  find('.reschedule button').click();
  sendTime('2035-04-15T10:05');
  await nextTick();
  assert.equal(calls[0].p_item_id, 'session');
  assert.equal(calls[0].p_item_type, 'coaching_session');
});

test('server rejection keeps the proposal editable and never confirms it', async t => {
  const { find, calls, sendTime } = await appointments(t, { send: () => ({ error: { code: '42501' } }) });
  find('.reschedule button').click();
  sendTime('2035-04-12T11:45');
  await nextTick();
  assert.equal(calls.length, 1);
  assert.match(find('.request-error').textContent, /not confirmed/);
  assert.equal(find('.request-status').textContent, '');
  assert.equal(find('.reschedule input').disabled, false);
});

test('a late response cannot re-open the signed-out workspace', async t => {
  let complete;
  const { find, sendTime, signOut } = await appointments(t, {
    send: () => new Promise(resolve => { complete = resolve; }),
  });
  find('.reschedule button').click();
  sendTime('2035-04-12T11:45');
  signOut();
  complete({ data: 'accepted' });
  await nextTick();
  assert.ok(find('#workspace').hidden);
  assert.equal(find('#workspace').textContent, '');
});

test('older installs keep read-only meetings, in-progress calls stay joinable without an edit, unpaid viewers are gated', async t => {
  const session = { scheduled_start: '2020-01-01T12:00:00Z', location_url: meeting };
  const older = await appointments(t, { rows: null, sessions: [session] });
  assert.equal(older.find('.appointments a').href, meeting);
  assert.equal(older.find('.reschedule'), null);
  const ongoing = await appointments(t, { rows: [{ ...appointment, ...session }] });
  assert.equal(ongoing.find('.appointments a').href, meeting);
  assert.equal(ongoing.find('.reschedule'), null);
  const unpaid = await appointments(t, { paid: false });
  assert.deepEqual(unpaid.reads, []);
  assert.equal(unpaid.find('.reschedule'), null);
});
