const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { chmodSync, readFileSync, renameSync, statSync, writeFileSync } = require('node:fs');
const { after, afterEach, before, beforeEach, test } = require('node:test');
const { Client } = require('pg');
const { assertD10NotificationRouting } = require('./helpers/d10-notification-routing.cjs');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '')
    || !['127.0.0.1', 'localhost', '/tmp', '/private/tmp'].includes(process.env.PGHOST)) {
  throw new Error('Disposable local scheduling test database required.');
}

const db = new Client();
const teamHosts = {
  seniorAdvocate: 'Fixture Senior Health Advocate',
  manager: 'Fixture Manager',
  executive: 'Fixture Executive'
};
const ids = Object.fromEntries(['justyn', 'elle', 'coach', 'booker', 'peer', 'emptyHost', 'client', ...Object.keys(teamHosts)]
  .map(name => [name, randomUUID()]));
const purposes = {};
const dates = [];
const query = (sql, args = []) => db.query(sql, args);
const iso = (day, time) => `${dates[day]}T${time}:00Z`;

async function scalar(sql, args = []) {
  return Object.values((await query(sql, args)).rows[0])[0];
}

async function actor(id, sql, args = []) {
  await query('SAVEPOINT booking_actor');
  try {
    await query('SET LOCAL ROLE authenticated');
    await query("SELECT set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claim.role','authenticated',true)", [id]);
    const result = await query(sql, args);
    await query('RESET ROLE');
    await query("SELECT set_config('request.jwt.claim.sub','',true), set_config('request.jwt.claim.role','',true)");
    return result.rows;
  } catch (error) {
    await query('ROLLBACK TO SAVEPOINT booking_actor');
    throw error;
  } finally {
    await query('RELEASE SAVEPOINT booking_actor');
  }
}

async function rpc(id, sql, args = []) {
  return Object.values((await actor(id, sql, args))[0])[0];
}

function slots(booker, host, purpose, day) {
  return rpc(booker, 'SELECT public.rva_scheduling_list_slots($1,$2,$3,$4)',
    [purposes[purpose], iso(day, '08:00'), iso(day, '17:00'), host]);
}

function slotAt(choices, day, time) {
  return choices.find(slot => Date.parse(slot.starts_at) === Date.parse(iso(day, time)));
}

function book(booker, host, purpose, day, time) {
  return rpc(booker, 'SELECT public.rva_scheduling_book($1,$2,$3,$4)',
    [purposes[purpose], host, iso(day, time), {
      client_name: 'Synthetic D10 booking',
      client_email: 'd10-fixture@example.invalid',
      answers: {}
    }]);
}

function decide(host, id, approve) {
  return rpc(host, 'SELECT public.rva_scheduling_decide_request($1,$2)', [id, approve]);
}

function requests(user) {
  return rpc(user, 'SELECT public.rva_scheduling_list_requests()');
}

async function outcomes(user, id, day) {
  const calendar = await actor(user,
    'SELECT item_id FROM public.rva_scheduling_calendar($1,$2) WHERE item_id=$3',
    [iso(day, '08:00'), iso(day, '17:00'), id]);
  const todos = await actor(user, 'SELECT id FROM public.scheduling_booking_tasks WHERE booking_id=$1', [id]);
  return { calendar: calendar.length, todos: todos.length };
}

before(async () => {
  await db.connect();
  await query('BEGIN');
  await query(`INSERT INTO auth.users(id,email,email_confirmed_at)
    SELECT id,id||'@example.invalid',now() FROM unnest($1::uuid[]) id`, [Object.values(ids)]);
  await query(`INSERT INTO public.staff_access(user_id,role,display_name)
    SELECT id,'support',name FROM unnest($1::uuid[],$2::text[]) AS staff(id,name)`,
  [[ids.justyn, ids.elle, ids.coach, ids.emptyHost], ['Fixture Justyn', 'Fixture Elle', 'Fixture Coach', 'Fixture Empty Host']]);
  await query(`INSERT INTO public.scheduling_hosts(user_id,host_type,time_zone)
    SELECT id,kind,'UTC' FROM unnest($1::uuid[],$2::text[]) AS host(id,kind)`,
  [[ids.justyn, ids.elle, ids.coach, ids.emptyHost], ['founder', 'founder', 'coach', 'founder']]);
  await query(`INSERT INTO public.scheduling_advocates(user_id,display_name)
    VALUES ($1,'Fixture Bookable Advocate'),($2,'Fixture Other Advocate')`, [ids.booker, ids.peer]);
  const contact = await scalar(`INSERT INTO public.contacts(first_name,last_name,email)
    VALUES ('Synthetic','D10 Advocate',$1) RETURNING id`, ['structure-' + ids.booker + '@example.invalid']);
  await query(`INSERT INTO public.referral_profiles(contact_id,user_id,referral_code,display_name)
    VALUES ($1,$2,$3,'Fixture Bookable Advocate')`, [contact, ids.booker, ids.booker.replaceAll('-', '')]);
  await query('INSERT INTO public.client_coach_assignments(contact_id,coach_user_id) VALUES ($1,$2)',
    [contact, ids.coach]);

  const dateRows = await query(`SELECT ((now() AT TIME ZONE 'UTC')::date + offset_day)::text AS day
    FROM generate_series(3,10) AS offset_day ORDER BY offset_day`);
  dates.push(...dateRows.rows.map(row => row.day));
  for (const host of [ids.justyn, ids.elle, ids.coach]) {
    await query(`INSERT INTO public.staff_availability_rules
      (user_id,day_of_week,start_time,end_time,time_zone,effective_from)
      SELECT $1,weekday,'09:00','13:00','UTC',$2 FROM generate_series(0,6) AS weekday`, [host, dates[0]]);
  }

  for (const [key, duration, hosts] of [
    ['half_hour', 30, [ids.justyn, ids.elle, ids.emptyHost]],
    ['full_hour', 60, [ids.justyn]],
    ['coach_call', 30, [ids.coach]]
  ]) {
    purposes[key] = await scalar(`INSERT INTO public.scheduling_purposes
      (purpose_key,title,active,duration_minutes,eligible_host_ids,bookable_by,minimum_notice_minutes,follow_up_tasks)
      VALUES ('d10_'||$1,'Synthetic policy call',true,$2,$3,ARRAY['advocate'],0,
        '[{"title":"Prepare follow-up","assignee_role":"advocate","due_offset_minutes":60}]')
      RETURNING id`, [key, duration, hosts]);
  }
});

beforeEach(() => query('SAVEPOINT d10_case'));
afterEach(async () => {
  await query('ROLLBACK TO SAVEPOINT d10_case');
  await query('RELEASE SAVEPOINT d10_case');
});

after(async () => {
  try {
    await query('ROLLBACK');
  } finally {
    await db.end();
  }
});

test('D10 accepts the first instant booking inside a host open block', async () => {
  const inside = slotAt(await slots(ids.booker, ids.justyn, 'half_hour', 0), 0, '09:30');
  assert.equal(inside.booking_mode, 'instant');
  assert.deepEqual(await slots(ids.booker, ids.emptyHost, 'half_hour', 0), []);
  const confirmed = await book(ids.booker, ids.justyn, 'half_hour', 0, '09:30');
  assert.equal(confirmed.status, 'scheduled');
  assert.deepEqual(await outcomes(ids.booker, confirmed.id, 0), { calendar: 1, todos: 1 });
  await assert.rejects(book(ids.peer, ids.justyn, 'half_hour', 0, '09:30'), /SLOT_TAKEN/);
});

test('D10 request stays separate until its host approves, then generates one calendar entry and follow-up', async () => {
  const outside = slotAt(await slots(ids.booker, ids.justyn, 'half_hour', 1), 1, '14:00');
  assert.equal(outside.booking_mode, 'request');
  const pending = await book(ids.booker, ids.justyn, 'half_hour', 1, '14:00');
  assert.equal(pending.status, 'requested');
  assert((await requests(ids.booker)).some(request => request.id === pending.id && request.status === 'requested'));
  assert((await requests(ids.justyn)).some(request => request.id === pending.id));
  assert(!(await requests(ids.peer)).some(request => request.id === pending.id));
  assert.deepEqual(await outcomes(ids.booker, pending.id, 1), { calendar: 0, todos: 0 });
  assert.deepEqual(await outcomes(ids.justyn, pending.id, 1), { calendar: 0, todos: 0 });
  await assert.rejects(decide(ids.peer, pending.id, true), { code: '42501' });
  await assert.rejects(decide(ids.elle, pending.id, true), { code: '42501' });
  assert.equal((await decide(ids.justyn, pending.id, true)).status, 'scheduled');
  assert.deepEqual(await outcomes(ids.booker, pending.id, 1), { calendar: 1, todos: 1 });
  assert.deepEqual(await outcomes(ids.justyn, pending.id, 1), { calendar: 1, todos: 0 });
});

test('D10 manual decline returns the slot and creates no calendar entry or follow-up', async () => {
  await query("INSERT INTO public.staff_access(user_id,role,display_name) VALUES ($1,'support','Fixture staff booker')", [ids.booker]);
  const pending = await book(ids.booker, ids.justyn, 'half_hour', 2, '14:00');
  assert.equal(pending.status, 'requested');
  assert.equal(slotAt(await slots(ids.peer, ids.justyn, 'half_hour', 2), 2, '14:00'), undefined);
  const declined = await decide(ids.justyn, pending.id, false);
  assert.equal(declined.status, 'declined');
  assert((await requests(ids.booker)).some(request => request.id === pending.id && request.status === 'declined'));
  assert.equal(slotAt(await slots(ids.peer, ids.justyn, 'half_hour', 2), 2, '14:00').booking_mode, 'request');
  assert.deepEqual(await outcomes(ids.booker, pending.id, 2), { calendar: 0, todos: 0 });
  const link = await scalar(`SELECT link_url FROM public.member_notifications
    WHERE source_id=$1 AND user_id=$2 AND notification_type='scheduling_booking_declined'`, [pending.id, ids.booker]);
  assert.equal(link, `/portal/?open=1&purpose=${purposes.half_hour}&host=${ids.justyn}#calendar`);
});

test('D10-A uses the installed 45-minute deadline, releases the request slot, and directs the booker to open availability', async t => {
  const configuredMinutes = await scalar('SELECT request_auto_decline_minutes FROM private.scheduling_booking_policy');
  assert.equal(configuredMinutes, 45);
  t.diagnostic(`private.scheduling_booking_policy.request_auto_decline_minutes = ${configuredMinutes}`);
  assert.equal(await scalar('SELECT private.scheduling_request_timeout()'), 45);
  const pending = await book(ids.booker, ids.justyn, 'half_hour', 3, '14:00');
  const minutes = await scalar(`SELECT round(extract(epoch FROM
    (request_expires_at-statement_timestamp()))/60)::int
    FROM public.scheduling_bookings WHERE id=$1`, [pending.id]);
  assert.equal(minutes, 45);
  assert.equal(await scalar('SELECT private.scheduling_expire_requests()'), 0);
  await query("UPDATE public.scheduling_bookings SET request_expires_at=statement_timestamp()-interval '1 minute' WHERE id=$1",
    [pending.id]);
  assert.equal(await scalar('SELECT private.scheduling_expire_requests()'), 1);
  assert.equal(await scalar('SELECT private.scheduling_expire_requests()'), 0);
  assert((await requests(ids.booker)).some(request => request.id === pending.id && request.status === 'auto_declined'));
  const choices = await slots(ids.booker, ids.justyn, 'half_hour', 3);
  assert.equal(slotAt(choices, 3, '09:30').booking_mode, 'instant');
  assert.equal(slotAt(choices, 3, '14:00').booking_mode, 'request');
  assert.deepEqual(await outcomes(ids.booker, pending.id, 3), { calendar: 0, todos: 0 });
  const notice = (await query(`SELECT body,link_url FROM public.member_notifications
    WHERE source_id=$1 AND user_id=$2 AND notification_type='scheduling_booking_auto_declined'`, [pending.id, ids.booker])).rows;
  assert.equal(notice.length, 1);
  assert.match(notice[0].body, /open (availability|hours|window|block)/i);
  assert.equal(notice[0].link_url, `/portal/scheduling.html?open=1&purpose=${purposes.half_hour}&host=${ids.justyn}`);
});

const clockFile = process.env.RVA_TEST_FAKE_CLOCK_FILE;
if (clockFile) {
  test('D10-A job distinguishes approved, due, and later requests at the 45-minute boundary', async t => {
    const originalClock = readFileSync(clockFile);
    const clockPermissions = statSync(clockFile).mode & 0o777;
    const setClock = value => {
      writeFileSync(`${clockFile}.next`, value);
      chmodSync(`${clockFile}.next`, clockPermissions);
      renameSync(`${clockFile}.next`, clockFile);
    };
    const setTime = async time => {
      setClock(`${time.toISOString().slice(0, 19).replace('T', ' ')}\n`);
      assert.deepEqual(await scalar('SELECT statement_timestamp()'), time);
    };
    const row = async id => (await query(`SELECT status,created_at,request_expires_at,updated_at
      FROM public.scheduling_bookings WHERE id=$1`, [id])).rows[0];
    const noticeKinds = async id => (await query(`SELECT notification_type FROM public.member_notifications
      WHERE source_id=$1 ORDER BY notification_type`, [id])).rows.map(record => record.notification_type);

    try {
      const opened = await scalar("SELECT date_trunc('second', statement_timestamp())");
      await setTime(opened);
      assert.equal(await scalar('SELECT private.scheduling_request_timeout()'), 45);
      const expires = new Date(opened.getTime() + 45 * 60_000);
      const laterExpires = new Date(expires.getTime() + 1000);
      const approved = await book(ids.booker, ids.justyn, 'half_hour', 0, '14:00');
      const due = await book(ids.booker, ids.justyn, 'half_hour', 1, '14:00');
      const lateApproval = await book(ids.booker, ids.justyn, 'half_hour', 2, '14:00');
      assert.equal((await decide(ids.justyn, approved.id, true)).status, 'scheduled');
      assert.equal((await decide(ids.justyn, approved.id, true)).status, 'scheduled');
      assert.deepEqual(await outcomes(ids.booker, approved.id, 0), { calendar: 1, todos: 1 });

      await setTime(new Date(opened.getTime() + 1000));
      const later = await book(ids.booker, ids.justyn, 'half_hour', 3, '14:00');
      assert.deepEqual((await row(due.id)).created_at, opened);
      assert.deepEqual((await row(due.id)).request_expires_at, expires);
      assert.deepEqual((await row(later.id)).request_expires_at, laterExpires);

      await setTime(new Date(expires.getTime() - 1000));
      const beforeCount = await scalar('SELECT private.scheduling_expire_requests()');
      assert.equal(beforeCount, 0);
      assert.equal((await row(due.id)).status, 'requested');

      await setTime(expires);
      assert.equal((await decide(ids.justyn, lateApproval.id, true)).status, 'auto_declined');
      const dueCount = await scalar('SELECT private.scheduling_expire_requests()');
      assert.equal(dueCount, 1);
      assert.equal(await scalar('SELECT private.scheduling_expire_requests()'), 0);
      assert.deepEqual(await row(due.id), {
        status: 'auto_declined', created_at: opened, request_expires_at: expires, updated_at: expires
      });
      assert.equal((await row(later.id)).status, 'requested');
      assert.equal((await row(approved.id)).status, 'scheduled');
      assert.deepEqual(await outcomes(ids.booker, lateApproval.id, 2), { calendar: 0, todos: 0 });
      assert.deepEqual(await outcomes(ids.booker, due.id, 1), { calendar: 0, todos: 0 });
      assert.deepEqual(await noticeKinds(due.id), ['scheduling_booking_auto_declined', 'scheduling_booking_request']);
      const returnLink = await scalar(`SELECT link_url FROM public.member_notifications
        WHERE source_id=$1 AND user_id=$2 AND notification_type='scheduling_booking_auto_declined'`, [due.id, ids.booker]);
      assert.equal(returnLink, `/portal/scheduling.html?open=1&purpose=${purposes.half_hour}&host=${ids.justyn}`);
      assert.equal(slotAt(await slots(ids.booker, ids.justyn, 'half_hour', 1), 1, '09:30').booking_mode, 'instant');

      await setTime(laterExpires);
      const laterCount = await scalar('SELECT private.scheduling_expire_requests()');
      assert.equal(laterCount, 1);
      assert.equal((await row(later.id)).status, 'auto_declined');
      t.diagnostic(`config=45; submitted=${opened.toISOString()}; deadline=${expires.toISOString()}; job before=${beforeCount}; at deadline=${dueCount}; at second deadline=${laterCount}`);
      t.diagnostic(`job target=${due.id}; late approval=auto_declined; approved control=scheduled (one Calendar item, one follow-up); later control=requested until ${laterExpires.toISOString()}; return=${returnLink}`);
    } finally {
      setClock(originalClock);
    }
  });
}

test('window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name', async () => {
  const day = 5;
  const window = {
    starts_at: iso(day, '09:00'), ends_at: iso(day, '15:00'), exception_type: 'override',
    time_zone: 'America/Chicago', max_bookings: 2, buffer_before_minutes: 45, buffer_after_minutes: 15,
    minimum_notice_minutes: 0, booking_horizon_days: 20
  };
  const save = (value, keep = false) => rpc(ids.justyn, 'SELECT public.rva_scheduling_save_config($1,$2)', [value, keep]);
  assert.equal((await save({ host_user_id: ids.justyn, exceptions: [window] })).saved, true);
  const row = (await query('SELECT * FROM public.staff_availability_exceptions WHERE user_id=$1', [ids.justyn])).rows[0];
  assert.equal(row.minimum_notice_minutes, 0);
  const choices = await slots(ids.booker, ids.justyn, 'half_hour', day);
  assert.equal(slotAt(choices, day, '09:30'), undefined);
  assert.equal(slotAt(choices, day, '09:45').time_zone, 'America/Chicago');
  assert.equal(slotAt(choices, day, '15:30').booking_mode, 'request');
  const first = await book(ids.booker, ids.justyn, 'half_hour', day, '09:45');
  assert.equal(first.status, 'scheduled');
  assert.equal(await scalar('SELECT extract(epoch FROM ends_at-occupied_start)::int FROM public.scheduling_bookings WHERE id=$1', [first.id]), 4500);
  assert.equal(await scalar('SELECT extract(epoch FROM occupied_end-ends_at)::int FROM public.scheduling_bookings WHERE id=$1', [first.id]), 900);
  await assert.rejects(book(ids.peer, ids.justyn, 'half_hour', day, '11:00'), /SLOT_TAKEN/);
  const second = await book(ids.peer, ids.justyn, 'half_hour', day, '11:15');
  assert.equal(second.status, 'scheduled');
  assert.equal(slotAt(await slots(ids.booker, ids.justyn, 'half_hour', day), day, '13:00'), undefined);
  await assert.rejects(book(ids.booker, ids.justyn, 'half_hour', day, '13:00'), /SLOT_TAKEN/);

  const change = { host_user_id: ids.justyn, exceptions: [{ ...window, id: row.id, max_bookings: 1 }] };
  const proposed = await save(change);
  assert.equal(proposed.saved, false);
  assert(proposed.conflicts.some(conflict => conflict.id === second.id && conflict.person_name === 'Synthetic D10 booking'));
  assert(!proposed.conflicts.some(conflict => conflict.id === first.id));
  assert.equal((await save({ ...change, confirmed_conflict_ids: [second.id] }, true)).saved, true);
  assert.equal(await scalar('SELECT status FROM public.scheduling_bookings WHERE id=$1', [second.id]), 'scheduled');
  assert.equal(await scalar(`SELECT new_value->>'max_bookings' FROM public.scheduling_config_audit
    WHERE configuration='staff_availability_exceptions' AND record_id=$1 AND operation='UPDATE'`, [row.id]), '1');
});

test('weekly notices and horizons replace inherited limits without turning ineligible openings into requests', async () => {
  const day = 6;
  const row = (await query(`SELECT * FROM public.staff_availability_rules
    WHERE user_id=$1 AND day_of_week=extract(dow FROM $2::date)`, [ids.justyn, dates[day]])).rows[0];
  const save = (settings) => rpc(ids.justyn, 'SELECT public.rva_scheduling_save_config($1)', [{
    host_user_id: ids.justyn,
    rules: [{ id: row.id, day_of_week: row.day_of_week, start_time: row.start_time, end_time: row.end_time,
      time_zone: row.time_zone, effective_from: dates[0], ...settings }]
  }]);
  assert.equal((await save({ booking_horizon_days: 1, buffer_before_minutes: 0 })).saved, true);
  assert.equal(slotAt(await slots(ids.booker, ids.justyn, 'half_hour', day), day, '09:30'), undefined);
  await assert.rejects(book(ids.booker, ids.justyn, 'half_hour', day, '09:30'), /FOUNDER_UNAVAILABLE/);
  assert.equal((await save({ minimum_notice_minutes: 129600 })).saved, true);
  assert.deepEqual((await query('SELECT booking_horizon_days,buffer_before_minutes FROM public.staff_availability_rules WHERE id=$1', [row.id])).rows[0],
    { booking_horizon_days: 1, buffer_before_minutes: 0 });
  await assert.rejects(book(ids.booker, ids.justyn, 'half_hour', day, '09:30'), /MINIMUM_NOTICE/);
  assert.equal((await save({ minimum_notice_minutes: 0, booking_horizon_days: null })).saved, true);
  assert.equal(slotAt(await slots(ids.booker, ids.justyn, 'half_hour', day), day, '09:30').booking_mode, 'instant');
  assert.equal((await book(ids.booker, ids.justyn, 'half_hour', day, '09:30')).status, 'scheduled');
  const far = await rpc(ids.booker, `SELECT public.rva_scheduling_list_slots($1,
    statement_timestamp()+interval '400 days',statement_timestamp()+interval '401 days',$2)`, [purposes.half_hour, ids.justyn]);
  assert.deepEqual(far, []);
});

test('D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders', async () => {
  const ownBookers = await rpc(ids.coach, 'SELECT public.rva_scheduling_list_bookers()');
  assert(ownBookers.some(booker => booker.user_id === ids.booker));
  assert(!ownBookers.some(booker => booker.user_id === ids.peer));
  await assert.rejects(book(ids.peer, ids.coach, 'coach_call', 4, '09:30'), { code: '42501' });
  await assert.rejects(rpc(ids.peer, 'SELECT public.rva_scheduling_set_booker($1,true)', [ids.booker]),
    { code: '42501' });
  await rpc(ids.coach, 'SELECT public.rva_scheduling_set_booker($1,false)', [ids.booker]);
  assert.deepEqual(await slots(ids.booker, ids.coach, 'coach_call', 4), []);
  await assert.rejects(book(ids.booker, ids.coach, 'coach_call', 4, '09:30'), { code: '42501' });
  await rpc(ids.coach, 'SELECT public.rva_scheduling_set_booker($1,true)', [ids.booker]);
  const audit = (await query(`SELECT operation,new_value->>'enabled' AS enabled
    FROM public.scheduling_config_audit WHERE actor_user_id=$1 AND record_id=$2
    AND configuration='scheduling_booker_preferences' ORDER BY occurred_at`, [ids.coach, ids.booker])).rows;
  assert.deepEqual(audit, [{ operation: 'INSERT', enabled: 'false' }, { operation: 'UPDATE', enabled: 'true' }]);
  assert.equal((await book(ids.booker, ids.coach, 'coach_call', 4, '09:30')).status, 'scheduled');
  assert.equal((await book(ids.justyn, ids.coach, 'coach_call', 4, '10:30')).status, 'scheduled');
  assert.equal((await book(ids.elle, ids.coach, 'coach_call', 4, '11:30')).status, 'scheduled');
});

test('D10 grants a client an allowed call after verified membership and a current coach assignment', async () => {
  const contact = await scalar('SELECT contact_id FROM public.profiles WHERE user_id=$1', [ids.client]);
  await query("UPDATE public.scheduling_purposes SET bookable_by=ARRAY['advocate','client'] WHERE id=$1",
    [purposes.coach_call]);
  await assert.rejects(book(ids.client, ids.coach, 'coach_call', 4, '12:30'), { code: '42501' });

  // Prepare a local membership with synthetic waivers. No external payment or email occurs.
  const program = 'd10-fixture-' + randomUUID();
  await query("INSERT INTO public.program_catalog(program_code,name,program_type) VALUES($1,'Synthetic D10 program','membership')", [program]);
  await query("INSERT INTO public.journey_definitions(journey_key,name,audience) VALUES($1,'Synthetic D10 journey','client')", [program]);
  const journey = await scalar('INSERT INTO public.contact_journeys(contact_id,journey_key) VALUES($1,$2) RETURNING id',
    [contact, program]);
  const activation = await scalar(`INSERT INTO public.journey_enrollment_activations
    (contact_id,journey_id,program_code,program_name,payment_status,agreement_status)
    VALUES ($1,$2,$3,'Synthetic D10 program','waived','waived') RETURNING id`, [contact, journey, program]);
  await query('UPDATE public.client_access SET user_id=$1,needs_onboarding_claim=false WHERE contact_id=$2',
    [ids.client, contact]);
  await query('SELECT private.refresh_client_lifecycle($1)', [activation]);
  assert.equal(await rpc(ids.client, 'SELECT public.member_paid_access_allowed()'), true);
  await assert.rejects(book(ids.client, ids.coach, 'coach_call', 4, '12:30'), { code: '42501' });

  await query('INSERT INTO public.client_coach_assignments(contact_id,coach_user_id) VALUES ($1,$2)', [contact, ids.coach]);
  const access = await rpc(ids.client, 'SELECT public.rva_scheduling_access()');
  assert.equal(access.advocate, false);
  assert.equal(access.book, true);
  const offered = slotAt(await slots(ids.client, ids.coach, 'coach_call', 4), 4, '12:30');
  assert.equal(offered.booking_mode, 'instant');
  assert.equal((await book(ids.client, ids.coach, 'coach_call', 4, '12:30')).status, 'scheduled');
  await query("UPDATE public.client_coach_assignments SET status='inactive',ended_at=now() WHERE contact_id=$1", [contact]);
  await assert.rejects(book(ids.client, ids.coach, 'coach_call', 5, '09:30'), { code: '42501' });
});

test('D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot', async () => {
  await book(ids.booker, ids.justyn, 'half_hour', 5, '09:30');
  const instantChoices = await slots(ids.booker, ids.justyn, 'half_hour', 5);
  assert.equal(slotAt(instantChoices, 5, '10:15'), undefined);
  assert.equal(slotAt(instantChoices, 5, '10:30').booking_mode, 'instant');
  await assert.rejects(book(ids.booker, ids.justyn, 'half_hour', 5, '10:15'), /SLOT_TAKEN/);

  await book(ids.booker, ids.justyn, 'half_hour', 6, '12:30');
  const requestChoices = await slots(ids.booker, ids.justyn, 'full_hour', 6);
  assert.equal(slotAt(requestChoices, 6, '13:45'), undefined);
  assert.equal(slotAt(requestChoices, 6, '14:00').booking_mode, 'request');
  await assert.rejects(book(ids.booker, ids.justyn, 'full_hour', 6, '13:45'), /SLOT_TAKEN/);
});

test('D10 new request creates one private website notice and routes push only to the host’s registered device', async () => {
  await assertD10NotificationRouting({
    db,
    asActor: rpc,
    host: ids.justyn,
    peer: ids.elle,
    createRequest: async () => (await book(ids.booker, ids.justyn, 'half_hour', 7, '14:00')).id
  });
});

test('provisioned team hosts apply individual booker approval to host lists, slots and bookings', async () => {
  const hostIds = Object.keys(teamHosts).map(tier => ids[tier]);
  await query(`INSERT INTO public.staff_access(user_id,role,display_name)
    SELECT id,'support',name FROM unnest($1::uuid[],$2::text[]) AS staff(id,name)`,
  [hostIds, Object.values(teamHosts)]);
  await query(`INSERT INTO public.scheduling_hosts(user_id,host_type,time_zone,require_booker_approval)
    SELECT id,'team','UTC',true FROM unnest($1::uuid[]) AS hosts(id)`, [hostIds]);
  await query(`INSERT INTO public.staff_availability_rules
    (user_id,day_of_week,start_time,end_time,time_zone,effective_from)
    SELECT id,weekday,'09:00','13:00','UTC',$2
    FROM unnest($1::uuid[]) AS hosts(id) CROSS JOIN generate_series(0,6) AS weekday`, [hostIds, dates[0]]);
  await query(`INSERT INTO private.scheduling_booker_preferences(host_user_id,booker_user_id,enabled)
    SELECT id,$2,true FROM unnest($1::uuid[]) AS hosts(id)`, [hostIds, ids.booker]);

  for (const [key, eligibleHosts] of [['founder_scope', []], ['team_scope', hostIds]]) {
    purposes[key] = await scalar(`INSERT INTO public.scheduling_purposes
      (purpose_key,title,active,duration_minutes,eligible_host_ids,bookable_by,minimum_notice_minutes)
      VALUES ('d10_'||$1,'Synthetic host scope',true,30,$2,ARRAY['advocate'],0) RETURNING id`, [key, eligibleHosts]);
  }
  const listHosts = async (booker, purpose) => {
    const listed = await rpc(booker, 'SELECT public.rva_scheduling_list_purposes()');
    return (listed.find(row => row.id === purposes[purpose])?.hosts || []).map(host => host.user_id);
  };
  assert.deepEqual(new Set(await listHosts(ids.booker, 'founder_scope')), new Set([ids.justyn, ids.elle, ids.emptyHost]));
  assert.deepEqual(new Set(await listHosts(ids.booker, 'team_scope')), new Set(hostIds));
  assert.deepEqual(await listHosts(ids.peer, 'team_scope'), []);
  for (const host of hostIds) {
    assert.equal(slotAt(await slots(ids.booker, host, 'team_scope', 0), 0, '09:30').booking_mode, 'instant');
    assert.deepEqual(await slots(ids.peer, host, 'team_scope', 0), []);
    await assert.rejects(book(ids.peer, host, 'team_scope', 0, '09:30'), { code: '42501' });
    assert.equal((await book(ids.booker, host, 'team_scope', 0, '09:30')).status, 'scheduled');
  }

  const listed = await rpc(ids.executive, 'SELECT public.rva_scheduling_list_bookers()');
  assert.deepEqual(listed.map(({ user_id, enabled }) => ({ user_id, enabled })),
    [{ user_id: ids.booker, enabled: true }]);
  await assert.rejects(rpc(ids.executive, 'SELECT public.rva_scheduling_set_booker($1,true)', [ids.peer]),
    { code: '42501' });
  await rpc(ids.executive, 'SELECT public.rva_scheduling_set_booker($1,false)', [ids.booker]);
  assert.deepEqual(await slots(ids.booker, ids.executive, 'team_scope', 0), []);
  await assert.rejects(book(ids.booker, ids.executive, 'team_scope', 0, '11:30'), { code: '42501' });
  assert.equal(slotAt(await slots(ids.booker, ids.manager, 'team_scope', 0), 0, '11:30').booking_mode, 'instant');
  await rpc(ids.executive, 'SELECT public.rva_scheduling_set_booker($1,true)', [ids.booker]);
  assert.equal((await book(ids.booker, ids.executive, 'team_scope', 0, '11:30')).status, 'scheduled');

  const pending = await book(ids.booker, ids.executive, 'team_scope', 1, '14:00');
  assert.equal(pending.status, 'requested');
  await rpc(ids.executive, 'SELECT public.rva_scheduling_set_booker($1,false)', [ids.booker]);
  await assert.rejects(decide(ids.executive, pending.id, true), { code: '42501' });
  await rpc(ids.executive, 'SELECT public.rva_scheduling_set_booker($1,true)', [ids.booker]);
  await query('UPDATE public.scheduling_advocates SET active=false WHERE user_id=$1', [ids.booker]);
  assert.deepEqual(await rpc(ids.executive, 'SELECT public.rva_scheduling_list_bookers()'), []);
  await assert.rejects(decide(ids.executive, pending.id, true), { code: '42501' });
  assert.deepEqual(await outcomes(ids.executive, pending.id, 1), { calendar: 0, todos: 0 });
  await query('UPDATE public.scheduling_advocates SET active=true WHERE user_id=$1', [ids.booker]);
  assert.equal((await decide(ids.executive, pending.id, true)).status, 'scheduled');

  await assert.rejects(actor(ids.peer, `INSERT INTO public.scheduling_hosts(user_id,host_type,time_zone,require_booker_approval)
    VALUES ($1,'team','UTC',true)`, [ids.peer]), { code: '42501' });
});

test('configured team host rosters can narrow across synthetic closer tiers', async () => {
  const bookers = [ids.booker, ids.peer, ids.client];
  await query("INSERT INTO public.scheduling_advocates(user_id,display_name) VALUES ($1,'Fixture third booker')", [ids.client]);
  const tiers = Object.entries(teamHosts);
  const hostIds = tiers.map(([tier]) => ids[tier]);
  purposes.tier_scope = await scalar(`INSERT INTO public.scheduling_purposes
    (purpose_key,title,active,duration_minutes,eligible_host_ids,bookable_by,minimum_notice_minutes)
    VALUES ('d10_tier_scope','Fixture tier scope',true,30,$1,ARRAY['advocate'],0) RETURNING id`, [hostIds]);

  for (const [index, [tier, label]] of tiers.entries()) {
    const host = ids[tier];
    const roster = bookers.slice(0, bookers.length - index);
    await query("INSERT INTO public.staff_access(user_id,role,display_name) VALUES ($1,'support',$2)", [host, label]);
    await query(`INSERT INTO public.scheduling_hosts(user_id,host_type,time_zone,require_booker_approval)
      VALUES ($1,'team','UTC',true)`, [host]);
    await query(`INSERT INTO public.staff_availability_rules
      (user_id,day_of_week,start_time,end_time,time_zone,effective_from)
      SELECT $1,weekday,'09:00','13:00','UTC',$2 FROM generate_series(0,6) AS weekday`, [host, dates[0]]);
    await query(`INSERT INTO private.scheduling_booker_preferences(host_user_id,booker_user_id,enabled)
      SELECT $1,booker,true FROM unnest($2::uuid[]) AS booker`, [host, roster]);

    const visible = await rpc(host, 'SELECT public.rva_scheduling_list_bookers()');
    assert.deepEqual(new Set(visible.filter(row => row.enabled).map(row => row.user_id)), new Set(roster));
    for (const [day, booker] of bookers.entries()) {
      if (roster.includes(booker)) {
        assert.equal(slotAt(await slots(booker, host, 'tier_scope', day), day, '09:30').booking_mode, 'instant');
        assert.equal((await book(booker, host, 'tier_scope', day, '09:30')).status, 'scheduled');
      } else {
        assert.deepEqual(await slots(booker, host, 'tier_scope', day), []);
        await assert.rejects(book(booker, host, 'tier_scope', day, '09:30'), { code: '42501' });
      }
    }
  }
});

test('an explicitly provisioned Health Advocate can host without unrelated staff access', async () => {
  const host = ids.seniorAdvocate;
  const admin = ids.manager;
  await query("INSERT INTO public.scheduling_advocates(user_id,display_name) VALUES ($1,'Fixture Senior Health Advocate')", [host]);
  assert.equal((await rpc(host, 'SELECT public.rva_scheduling_access()')).manage_bookers, false);
  await query(`INSERT INTO public.scheduling_hosts(user_id,host_type,time_zone,identity_kind,require_booker_approval)
    VALUES ($1,'team','UTC','advocate',true)`, [host]);
  assert.equal(await scalar('SELECT count(*)::int FROM public.staff_access WHERE user_id=$1', [host]), 0);
  assert.equal((await rpc(host, 'SELECT public.rva_scheduling_access()')).manage_bookers, true);
  await assert.rejects(rpc(host, 'SELECT public.rva_scheduling_get_config()'), { code: '42501' });
  await assert.rejects(actor(host, 'SELECT * FROM private.scheduling_rostered_hosts(null)'), { code: '42501' });
  const config = await rpc(ids.justyn, 'SELECT public.rva_scheduling_get_config()');
  assert(config.hosts.some(item => item.user_id === host && item.display_name === 'Fixture Senior Health Advocate'));

  await query(`INSERT INTO public.staff_permission_catalog(permission_key,label,category)
    VALUES ('staff.manage','Manage staff','Staff') ON CONFLICT DO NOTHING`);
  await query(`INSERT INTO public.staff_role_permission_defaults(role,permission_key,allowed)
    VALUES ('admin','staff.manage',true) ON CONFLICT (role,permission_key) DO UPDATE SET allowed=true`);
  await query("INSERT INTO public.staff_access(user_id,role,display_name) VALUES ($1,'admin','Fixture Admin')", [admin]);
  const availability = { host_user_id: host, rules: [{
    day_of_week: new Date(iso(0, '12:00')).getUTCDay(), start_time: '09:00', end_time: '13:00',
    time_zone: 'UTC', effective_from: dates[0]
  }] };
  await assert.rejects(rpc(host, 'SELECT public.rva_scheduling_save_config($1)', [availability]), { code: '42501' });
  assert.equal((await rpc(admin, 'SELECT public.rva_scheduling_save_config($1)', [availability])).saved, true);
  await query(`INSERT INTO private.scheduling_booker_preferences(host_user_id,booker_user_id,enabled)
    VALUES ($1,$2,false)`, [host, ids.booker]);
  const saved = await rpc(ids.justyn, 'SELECT public.rva_scheduling_save_config($1)', [{ purpose: {
    purpose_key: 'd10_scheduling_only_host', title: 'Synthetic team booking', active: true, duration_minutes: 30,
    eligible_host_ids: [host], bookable_by: ['advocate'], minimum_notice_minutes: 0
  } }]);
  purposes.advocate_host = saved.purpose_id;

  assert.deepEqual(await slots(ids.booker, host, 'advocate_host', 0), []);
  await rpc(host, 'SELECT public.rva_scheduling_set_booker($1,true)', [ids.booker]);
  assert.equal(slotAt(await slots(ids.booker, host, 'advocate_host', 0), 0, '09:30').booking_mode, 'instant');
  await assert.rejects(book(ids.peer, host, 'advocate_host', 0, '09:30'), { code: '42501' });
  const pending = await book(ids.booker, host, 'advocate_host', 0, '14:00');
  assert.equal(pending.status, 'requested');
  assert((await requests(host)).some(row => row.id === pending.id && row.can_decide));
  assert.equal(await scalar(`SELECT link_url FROM public.member_notifications WHERE user_id=$1
    AND source_id=$2 AND notification_type='scheduling_booking_request'`, [host, pending.id]), '/portal/scheduling.html');

  await query('UPDATE public.scheduling_advocates SET active=false WHERE user_id=$1', [host]);
  assert.equal((await rpc(host, 'SELECT public.rva_scheduling_access()')).manage_bookers, false);
  assert.deepEqual(await slots(ids.booker, host, 'advocate_host', 0), []);
  await assert.rejects(decide(host, pending.id, true), { code: '42501' });
  await query('UPDATE public.scheduling_advocates SET active=true WHERE user_id=$1', [host]);
  assert.equal((await decide(host, pending.id, true)).status, 'scheduled');
  assert.deepEqual(await outcomes(host, pending.id, 0), { calendar: 1, todos: 0 });
  assert.equal(await scalar(`SELECT link_url FROM public.member_notifications WHERE user_id=$1
    AND source_id=$2 AND notification_type='scheduling_booking_confirmed'`, [host, pending.id]), '/portal/scheduling.html');
});

test('scheduling-only host assignments follow current managed advocate authority and preserve staff cascade', async () => {
  const host = ids.seniorAdvocate;
  const staffHost = ids.manager;
  await query("INSERT INTO public.scheduling_advocates(user_id,display_name) VALUES ($1,'Local fallback')", [host]);
  await query(`INSERT INTO public.scheduling_hosts(user_id,host_type,time_zone,identity_kind,require_booker_approval)
    VALUES ($1,'team','UTC','advocate',true)`, [host]);
  assert.equal((await rpc(host, 'SELECT public.rva_scheduling_access()')).manage_bookers, true);

  // These local fixture functions match the managed directory's checked interface.
  await query(`CREATE TABLE private.affiliate_memberships (user_id uuid primary key, contact_id uuid, active boolean);
    CREATE FUNCTION private.affiliate_current_authority(p_user uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT EXISTS (SELECT 1 FROM private.affiliate_memberships m WHERE m.user_id=p_user AND m.active)
    $$;
    CREATE FUNCTION private.affiliate_require_subject() RETURNS uuid LANGUAGE plpgsql STABLE AS $$
      BEGIN
        IF NOT private.affiliate_current_authority(auth.uid()) THEN
          RAISE EXCEPTION 'fixture authority unavailable' USING ERRCODE='42501';
        END IF;
        RETURN auth.uid();
      END
    $$`);
  assert.equal((await rpc(host, 'SELECT public.rva_scheduling_access()')).manage_bookers, false);
  await query('INSERT INTO private.affiliate_memberships(user_id,active) VALUES ($1,true)', [host]);
  assert.equal((await rpc(host, 'SELECT public.rva_scheduling_access()')).manage_bookers, true);
  await query('UPDATE private.affiliate_memberships SET active=false WHERE user_id=$1', [host]);
  assert.equal((await rpc(host, 'SELECT public.rva_scheduling_access()')).manage_bookers, false);

  await query("INSERT INTO public.staff_access(user_id,role,display_name) VALUES ($1,'support','Fixture Manager')", [staffHost]);
  await query(`INSERT INTO public.scheduling_hosts(user_id,host_type,time_zone,require_booker_approval)
    VALUES ($1,'team','UTC',true)`, [staffHost]);
  assert.equal((await rpc(staffHost, 'SELECT public.rva_scheduling_access()')).manage_bookers, true);
  await query('DELETE FROM public.staff_access WHERE user_id=$1', [staffHost]);
  assert.equal(await scalar('SELECT count(*)::int FROM public.scheduling_hosts WHERE user_id=$1', [staffHost]), 0);
});

test('configured Meet and Greet and consultation lengths carry through slots and confirmed bookings', async () => {
  for (const [day, key, title, minutes] of [
    [0, 'meet_greet', 'Meet and Greet', 15],
    [1, 'consult_short', 'Health Consultation', 30],
    [2, 'consult_long', 'Health Consultation', 45]
  ]) {
    const saved = await rpc(ids.justyn, 'SELECT public.rva_scheduling_save_config($1)', [{ purpose: {
      purpose_key: `d10_fixture_${key}`,
      title,
      active: true,
      duration_minutes: minutes,
      eligible_host_ids: [ids.justyn],
      bookable_by: ['advocate'],
      minimum_notice_minutes: 0
    } }]);
    assert.equal(saved.saved, true);
    purposes[key] = saved.purpose_id;
    const offered = slotAt(await slots(ids.booker, ids.justyn, key, day), day, '09:30');
    assert.equal((Date.parse(offered.ends_at) - Date.parse(offered.starts_at)) / 60_000, minutes);
    const confirmed = await book(ids.booker, ids.justyn, key, day, '09:30');
    assert.equal(confirmed.status, 'scheduled');
    assert.equal(await scalar(`SELECT extract(epoch FROM (ends_at-starts_at))::integer / 60
      FROM public.scheduling_bookings WHERE id=$1`, [confirmed.id]), minutes);
  }
});

test('explicit coach approval tightens booker scope and preserves the structural rule and founder access', async () => {
  await query('UPDATE public.scheduling_hosts SET require_booker_approval=true WHERE user_id=$1', [ids.coach]);
  assert.deepEqual(await slots(ids.booker, ids.coach, 'coach_call', 0), []);
  await assert.rejects(book(ids.booker, ids.coach, 'coach_call', 0, '09:30'), { code: '42501' });
  await rpc(ids.coach, 'SELECT public.rva_scheduling_set_booker($1,true)', [ids.booker]);
  await query(`INSERT INTO private.scheduling_booker_preferences(host_user_id,booker_user_id,enabled)
    VALUES ($1,$2,true)`, [ids.coach, ids.peer]);
  await assert.rejects(book(ids.peer, ids.coach, 'coach_call', 0, '09:30'), { code: '42501' });
  assert.equal((await book(ids.booker, ids.coach, 'coach_call', 0, '09:30')).status, 'scheduled');
  assert.equal((await book(ids.justyn, ids.coach, 'coach_call', 0, '10:30')).status, 'scheduled');
  assert.equal((await book(ids.elle, ids.coach, 'coach_call', 0, '11:30')).status, 'scheduled');
});
