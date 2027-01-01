// Apply the TEST-only candidate inside the fixture transaction on either calendar schema.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Client } = require('pg');

const { PGHOST, PGPORT, PGDATABASE, RVA_TEST_DATABASE } = process.env;
if (PGHOST !== '127.0.0.1' || PGPORT !== (process.env.RVA_TEST_PGPORT || '55439') ||
    PGDATABASE !== RVA_TEST_DATABASE || !/^rva_gate_\d+_\d+$/.test(PGDATABASE)) {
  throw new Error('Disposable loopback database required');
}

const db = new Client();
const migration = readFileSync(join(__dirname, '../../supabase/environment-migrations/rva-test',
  '20270101062749_coach_zoom_booking_defaults.sql'), 'utf8');
assert(!/^(begin|commit|rollback);/im.test(migration), 'The fixture manages the transaction');
const [owner, coach, member, other] = [1, 2, 3, 4].map((n) => '68141214-0000-4000-8000-00000000000' + n);
const original = 'https://zoom.us/j/00000000000';
const rotated = 'https://us02web.zoom.us/j/00000000000';
const custom = 'https://us03web.zoom.us/j/00000000000';
const slot = (day) => `2035-03-${day}T14:00:00Z`;

async function as(user, sql, values = []) {
  await db.query('set local role authenticated');
  await db.query(
    "select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role','authenticated',true)",
    [user],
  );
  const result = await db.query(sql, values);
  await db.query('reset role');
  return result.rows;
}

async function one(...args) {
  const rows = await as(...args);
  assert.equal(rows.length, 1, 'Expected exactly one visible row');
  return rows[0];
}

async function book(type, day, expected, format = 'Zoom / video', supplied = null) {
  const { id } = await one(owner, `select public.schedule_calendar_appointment(
    $1,$2::timestamptz,$2::timestamptz + interval '45 minutes','UTC',$3,$4,$5,
    (select contact_id from public.client_access where user_id=$6),null,null,null) id`,
  [coach, slot(day), type, format, supplied, member]);
  const source = type === 'coaching_session'
    ? 'public.coaching_sessions where appointment_id is null and coach_user_id=$1'
    : 'public.journey_appointments where assigned_to=$1';
  const row = await one(coach, `select location_url is not distinct from $3 as matches
    from ${source} and id=$2 and created_by=$4`, [coach, id, expected, owner]);
  assert(row.matches, `Unexpected ${type} meeting link on day ${day}`);
  return id;
}

// Omit location_url entirely on both authenticated writes. The appointment's own
// keys and timestamps are the source for the linked session, never its URL.
async function appointment(journey, day) {
  const { id } = await one(owner, `insert into public.journey_appointments(
      contact_id,journey_id,appointment_type,status,provider,scheduled_start,scheduled_end,
      time_zone,format,assigned_to,created_by)
    values (current_setting('calendar.member_id')::uuid,$1,'coaching_session','scheduled','manual',
      $2::timestamptz,$2::timestamptz + interval '45 minutes','UTC','Zoom / video',$3,auth.uid())
    returning id`, [journey, slot(day), coach]);
  return id;
}

async function link(appointmentId, format = 'Zoom / video') {
  const { id } = await one(coach, `insert into public.coaching_sessions(
      appointment_id,contact_id,membership_id,coach_user_id,session_number,status,
      scheduled_start,scheduled_end,format,created_by)
    select a.id,a.contact_id,c.membership_id,auth.uid(),
      (select coalesce(max(session_number),0)+1 from public.coaching_sessions where membership_id=c.membership_id),
      'scheduled',a.scheduled_start,a.scheduled_end,$3,auth.uid()
    from public.journey_appointments a join public.client_access c on c.contact_id=a.contact_id
    where a.id=$1 and c.user_id=$2 and a.assigned_to=auth.uid() returning id`, [appointmentId, member, format]);
  return id;
}

async function verifyPair(appointmentId, sessionId, expected) {
  const result = await one(owner, `select a.id appointment_id,s.id session_id,
      a.location_url is not distinct from $3 as appointment_matches,
      s.location_url is not distinct from $3 as session_matches
    from public.journey_appointments a join public.coaching_sessions s
      on s.appointment_id=a.id and s.contact_id=a.contact_id and s.coach_user_id=a.assigned_to
    where a.id=$1 and s.id=$2 and a.assigned_to=$4`, [appointmentId, sessionId, expected, coach]);
  assert(result.appointment_matches && result.session_matches, 'Unexpected meeting link in linked records');
  for (const [actor, view] of [[coach, 'admin_team_calendar'], [member, 'my_calendar_appointments']]) {
    const row = await one(actor, `select item_id,location_url is not distinct from $3 as matches
      from public.${view} where item_id in ($1,$2)`, [appointmentId, sessionId, expected]);
    assert.equal(row.item_id, sessionId);
    assert(row.matches, 'Calendar link differs from saved link');
  }
  const own = await one(member, `select location_url is not distinct from $3 as matches
    from public.my_coaching_sessions where session_id=$1 and appointment_id=$2`, [sessionId, appointmentId, expected]);
  assert(own.matches, 'Member session link differs from saved link');
  return result;
}

async function run() {
  // team-calendar-fixture.sql opens the transaction. Its setup and all bookings roll back together.
  for (const name of ['team-calendar-fixture.sql', 'calendar-changes-fixture.sql']) {
    await db.query(readFileSync(join(__dirname, name), 'utf8'));
  }
  await db.query("insert into public.journey_definitions(journey_key,name,audience) values ('zoom_test','Zoom','client')");
  const { rows: [{ id: journey }] } = await db.query(`insert into public.contact_journeys(journey_key,contact_id)
    values ('zoom_test',current_setting('calendar.member_id')::uuid) returning id`);

  // Reproduce a legacy blank pair despite the coach having a saved URL.
  await one(coach, `insert into public.staff_zoom_links(scope,label,location_url)
    values ('coach','Recurring',$1) returning id`, [original]);
  await as(owner, `insert into public.staff_zoom_links(scope,label,location_url)
    values ('coach','Owner',$1),('group','Class',$2)`, [custom, rotated]);
  const old = await appointment(journey, 12);
  const oldSession = await link(old);
  await verifyPair(old, oldSession, null);
  await db.query(migration);
  await verifyPair(old, oldSession, null);
  // Neither the booking actor's personal link nor a group link should be inherited.
  await one(coach, "delete from public.staff_zoom_links where scope='coach' and user_id=auth.uid() returning id");
  const withoutLink = await appointment(journey, 11);
  const withoutLinkSession = await link(withoutLink);
  await verifyPair(withoutLink, withoutLinkSession, null);
  await one(coach, `insert into public.staff_zoom_links(scope,label,location_url)
    values ('coach','Recurring',$1) returning id`, [original]);

  const consultation = await book('consultation', 13, original);
  const standalone = await book('coaching_session', 14, original);
  await book('consultation', 15, null, 'Phone');
  await book('consultation', 16, custom, 'Zoom / video', custom);
  await book('coaching_session', 17, custom, 'Zoom / video', custom);

  const id = await appointment(journey, 18);
  const session = await link(id);
  const pair = await verifyPair(id, session, original);
  for (const user of [coach, member]) {
    const notices = await as(user, `select link_url=$1 as matches from public.my_notifications
      where body like '%Mar 18, 2035%' and notification_type='appointment_scheduled'`, [original]);
    assert.equal(notices.length, 2);
    assert(notices.every(row => row.matches), 'Booking notice omitted the stored link');
  }
  assert.equal((await as(other, 'select item_id from public.my_calendar_appointments where item_id in ($1,$2)',
    [id, session])).length, 0);
  assert.equal((await as(member, 'select id from public.staff_zoom_links')).length, 0);

  const pending = await appointment(journey, 19);
  await one(coach, `update public.staff_zoom_links set location_url=$1
    where user_id=auth.uid() and scope='coach' returning id`, [rotated]);
  await verifyPair(pending, await link(pending), original);
  await book('consultation', 20, rotated);
  const implicit = await appointment(journey, 22);
  await verifyPair(implicit, await link(implicit, null), rotated);
  const phone = await appointment(journey, 23);
  const phoneSession = await link(phone, 'Phone');
  assert((await one(owner, 'select location_url is null as blank from public.coaching_sessions where id=$1',
    [phoneSession])).blank, 'Explicit phone session inherited a Zoom link');
  const requested = await one(owner, `insert into public.journey_appointments(
    contact_id,journey_id,appointment_type,status,assigned_to,created_by,format)
    values (current_setting('calendar.member_id')::uuid,$1,'coaching_session','requested',$2,auth.uid(),'Zoom/video')
    returning id, location_url is null as blank`, [journey, coach]);
  assert(requested.blank, 'An unscheduled request received a link');
  const confirmed = await one(owner, `update public.journey_appointments set status='scheduled',
    scheduled_start=$2::timestamptz, scheduled_end=$2::timestamptz + interval '45 minutes'
    where id=$1 returning location_url=$3 as matches`, [requested.id, slot(24), rotated]);
  assert(confirmed.matches, 'First confirmation missed the coach default');
  const cleared = await one(owner, `update public.journey_appointments set status='scheduled',location_url=null
    where id=$1 returning location_url is null as blank`, [requested.id]);
  assert(cleared.blank, 'An edit restored a deliberately removed link');

  const { request } = await one(member,
    "select public.request_calendar_reschedule('coaching_session',$1,$2) request", [session, slot(21)]);
  const accepted = await one(coach, 'select public.accept_calendar_reschedule($1) id', [request]);
  assert.equal(accepted.id, session);
  const moved = await one(member, 'select scheduled_start from public.my_calendar_appointments where item_id=$1', [session]);
  assert.equal(+moved.scheduled_start, Date.parse(slot(21)));
  await verifyPair(id, session, original);
  await verifyPair(old, oldSession, null);
  await verifyPair(withoutLink, withoutLinkSession, null);

  return {
    coach_id: coach, consultation_id: consultation, standalone_session_id: standalone, ...pair,
    rpc_defaults: true, single_calendar_entry: true, member_visible: true, member_isolated: true,
    explicit_preserved: true, phone_blank: true, no_default_blank: true, rotation_preserved: true,
    reschedule_preserved: true, first_confirmation: true, edit_removal_preserved: true,
    booking_notices_match: true, older_pair_backfilled: false,
  };
}

test('scheduled Zoom bookings inherit the assigned coach room without backfilling legacy records', async t => {
  await db.connect();
  let result;
  try {
    result = await run();
  } finally {
    await db.query('rollback');
    await db.end();
  }
  t.diagnostic(JSON.stringify({ ...result, rolled_back: true }));
});
