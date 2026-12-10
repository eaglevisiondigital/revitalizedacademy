const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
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

async function activateLocalClient(contact) {
  const program = 'd10-fixture-' + randomUUID();
  await query("INSERT INTO public.program_catalog(program_code,name,program_type) VALUES($1,'Synthetic D10 program','membership')", [program]);
  await query("INSERT INTO public.journey_definitions(journey_key,name,audience) VALUES($1,'Synthetic D10 journey','client')", [program]);
  const journey = await scalar('INSERT INTO public.contact_journeys(contact_id,journey_key) VALUES($1,$2) RETURNING id',
    [contact, program]);
  const verifiedEnrollment = await scalar(
    "SELECT to_regprocedure('private.enrollment_initial_net_paid(public.journey_enrollment_activations)') IS NOT NULL");
  const activation = await scalar(`INSERT INTO public.journey_enrollment_activations
    (contact_id,journey_id,program_code,program_name,payment_status,agreement_status)
    VALUES ($1,$2,$3,'Synthetic D10 program',$4,'waived') RETURNING id`,
    [contact, journey, program, verifiedEnrollment ? 'pending' : 'waived']);
  await query('UPDATE public.client_access SET user_id=$1,needs_onboarding_claim=false WHERE contact_id=$2',
    [ids.client, contact]);
  if (verifiedEnrollment) {
    // Seed the verified payment input inside the rolled-back local fixture. No service or checkout runs.
    await query(`INSERT INTO public.program_product_plans
      (plan_code,program_code,display_name,billing_cadence,minimum_commitment_months,post_commitment_behavior)
      VALUES ($1,$1,'Synthetic D10 plan','monthly',1,'continues_month_to_month')`, [program]);
    const price = await scalar(`INSERT INTO public.program_plan_prices
      (plan_code,market_code,country_code,currency,amount_cents,merchant_route,checkout_state)
      VALUES ($1,'CA','CA','CAD',8900,'CA_AUTHORIZE_NET','held') RETURNING id`, [program]);
    await query(`UPDATE public.journey_enrollment_activations
      SET plan_code=$2,plan_price_id=$3,market_code='CA',amount_cents=8900,currency='CAD' WHERE id=$1`,
    [activation, program, price]);
    await query("UPDATE private.payment_configuration SET provider_mode='sandbox' WHERE singleton");
    const request = await scalar(`INSERT INTO private.payment_requests
      (activation_id,contact_id,token_hash,nonce,product,plan_code,plan_price_id,market_code,description,
        payer_name,payer_email,country,currency,merchant_route,provider_mode,plan,total_cents)
      VALUES ($1,$2,repeat('a',64),gen_random_uuid(),'program_plan',$3,$4,'CA','Local D10 test',
        'Synthetic D10 buyer','d10-fixture@example.invalid','CA','CAD','CA_NMI','sandbox','one_time',8900)
      RETURNING id`, [activation, contact, program, price]);
    const installment = await scalar(`INSERT INTO private.payment_installments
      (request_id,number,amount_cents,due_at) VALUES ($1,1,8900,now()) RETURNING id`, [request]);
    await query(`INSERT INTO private.nmi_payment_attempts
      (contact_id,payment_request_id,installment_id,purpose,provider_mode,currency,amount_cents,
        status,provider_transaction_id,occurred_at)
      VALUES ($1,$2,$3,'sale','sandbox','CAD',8900,'succeeded','1001',now())`, [contact, request, installment]);
  }
  await query('SELECT private.refresh_client_lifecycle($1)', [activation]);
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
  const deadline = (await query(`SELECT request_expires_at,
    extract(epoch FROM request_expires_at-created_at)::int AS seconds,
    created_at > transaction_timestamp() AND updated_at=created_at AS stamped_at_creation
    FROM public.scheduling_bookings WHERE id=$1`, [pending.id])).rows[0];
  assert.equal(deadline.seconds, 2700);
  assert.equal(deadline.stamped_at_creation, true);
  assert.equal(Date.parse(pending.request_expires_at), +deadline.request_expires_at);
  assert.equal(await scalar('SELECT private.scheduling_expire_requests()'), 0);
  await query(`CREATE FUNCTION pg_temp.run_expiry_at(booking_id uuid, remaining_seconds integer)
    RETURNS integer LANGUAGE plpgsql AS $$
    BEGIN
      UPDATE public.scheduling_bookings
      SET created_at=statement_timestamp()-interval '45 minutes'+make_interval(secs=>remaining_seconds),
          request_expires_at=statement_timestamp()+make_interval(secs=>remaining_seconds)
      WHERE id=booking_id;
      RETURN private.scheduling_expire_requests();
    END;
    $$`);
  const advanceDeadline = (remainingSeconds) =>
    scalar('SELECT pg_temp.run_expiry_at($1,$2)', [pending.id, remainingSeconds]);
  assert.equal(await advanceDeadline(1), 0);
  assert((await requests(ids.booker)).some(request => request.id === pending.id && request.status === 'requested'));
  assert.equal(await advanceDeadline(0), 1);
  t.diagnostic('45-minute threshold with fixture clock: requested at 44:59, auto_declined at 45:00');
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

test('a recurring window keeps its configured zone and can be booked from another zone at the same instant', async t => {
  const day = 7;
  const hostZone = 'America/Chicago';
  const bookerZone = 'Asia/Tokyo';
  const weekday = await scalar('SELECT extract(dow FROM $1::date)::int', [dates[day]]);
  assert.equal((await rpc(ids.emptyHost, 'SELECT public.rva_scheduling_save_config($1)', [{
    host_user_id: ids.emptyHost,
    rules: [{ day_of_week: weekday, start_time: '10:00', end_time: '12:00', time_zone: hostZone,
      effective_from: dates[day], effective_until: dates[day] }]
  }])).saved, true);
  const instant = await scalar("SELECT ($1::date + time '10:00') AT TIME ZONE $2", [dates[day], hostZone]);
  const slot = (await slots(ids.booker, ids.emptyHost, 'half_hour', day))
    .find(choice => Date.parse(choice.starts_at) === +instant);
  assert(slot);
  assert.equal(slot.booking_mode, 'instant');
  assert.equal(slot.time_zone, hostZone);

  const bookerTime = await scalar(`SELECT to_char($1::timestamptz AT TIME ZONE $2,
    'YYYY-MM-DD"T"HH24:MI:SS') || '+09:00'`, [instant, bookerZone]);
  const booked = await rpc(ids.booker, 'SELECT public.rva_scheduling_book($1,$2,$3,$4)',
    [purposes.half_hour, ids.emptyHost, bookerTime,
      { client_name: 'Synthetic cross-zone booking', client_email: 'd10-fixture@example.invalid', answers: {} }]);
  assert.equal(booked.status, 'scheduled');
  assert.equal(Date.parse(booked.starts_at), +instant);
  for (const [user, zone, expected] of [[ids.emptyHost, hostZone, `${dates[day]}T10:00:00`],
    [ids.booker, bookerZone, bookerTime.slice(0, -6)]]) {
    const [row] = await actor(user, `SELECT scheduled_start, time_zone,
      to_char(scheduled_start AT TIME ZONE $4,'YYYY-MM-DD"T"HH24:MI:SS') AS local_start
      FROM public.rva_scheduling_calendar($1,$2) WHERE item_id=$3`,
    [iso(day, '08:00'), iso(day, '17:00'), booked.id, zone]);
    assert.equal(+row.scheduled_start, +instant);
    assert.equal(row.time_zone, hostZone);
    assert.equal(row.local_start, expected);
    t.diagnostic(`${row.local_start} ${zone} maps to ${instant.toISOString()}`);
  }
});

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

  await activateLocalClient(contact);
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

const memberThreeWayAnswers = { goal: 'Synthetic scheduling acceptance' };

async function setUpMemberThreeWay(primaryCoach) {
  const contact = await scalar('SELECT contact_id FROM public.profiles WHERE user_id=$1', [ids.client]);
  await activateLocalClient(contact);
  if (primaryCoach) {
    await query(`INSERT INTO public.client_coach_assignments(contact_id,coach_user_id)
      VALUES ($1,$2)`, [contact, primaryCoach]);
  }
  const purpose = await scalar("SELECT id FROM public.scheduling_purposes WHERE purpose_key='three_way_call'");
  return { contact, purpose };
}

function memberCall(purpose, host, day, time) {
  return rpc(ids.client, 'SELECT public.rva_scheduling_member_book($1,$2,$3,$4)',
    [purpose, host, iso(day,time), memberThreeWayAnswers]);
}

function memberTimes(purpose, host, day, previous = null) {
  return rpc(ids.client, 'SELECT public.rva_scheduling_member_slots($1,$2,$3,$4,$5)',
    [purpose, iso(day,'08:00'), iso(day,'17:00'), host, previous]);
}

function approveWithAdvocate(host, request, advocate) {
  return rpc(host, 'SELECT public.rva_scheduling_decide_request_with_advocate($1,$2)', [request, advocate]);
}

test('CL-20 member Three-way Call uses the real primary coach, not the initiator, for its advocate', async () => {
  const { purpose } = await setUpMemberThreeWay(ids.coach);
  assert.equal((await rpc(ids.client, 'SELECT public.rva_scheduling_access()')).client, true);
  const legacyWorkspace = await rpc(ids.client, 'SELECT public.rva_scheduling_member_workspace()');
  assert(!legacyWorkspace.purposes.some(row => row.id === purpose));
  const workspace = await rpc(ids.client, 'SELECT public.rva_scheduling_member_workspace(true)');
  const listed = workspace.purposes.find(row => row.id === purpose);
  assert(listed.hosts.some(host => host.user_id === ids.justyn));
  assert(!listed.hosts.some(host => host.user_id === ids.coach));
  assert.equal(slotAt(await memberTimes(purpose, ids.justyn, 0), 0, '09:30').booking_mode, 'instant');

  const booking = await memberCall(purpose, ids.justyn, 0, '09:30');
  assert.equal(booking.status, 'scheduled');
  assert.equal(await scalar('SELECT host_selected_advocate_user_id FROM public.scheduling_bookings WHERE id=$1', [booking.id]), null);
  const { rows: participants } = await query(`SELECT participant_role,user_id
    FROM public.scheduling_booking_participants WHERE booking_id=$1 ORDER BY participant_role`, [booking.id]);
  assert.deepEqual(participants, [
    { participant_role: 'advocate', user_id: ids.coach },
    { participant_role: 'client', user_id: ids.client },
    { participant_role: 'host', user_id: ids.justyn },
  ]);
  const { rows: tasks } = await query(`SELECT assigned_to FROM public.scheduling_booking_tasks WHERE booking_id=$1`, [booking.id]);
  assert.deepEqual(new Set(tasks.map(task => task.assigned_to)), new Set([ids.coach, ids.justyn]));
  assert.deepEqual(await outcomes(ids.coach, booking.id, 0), { calendar: 1, todos: 1 });
  assert.deepEqual(await outcomes(ids.client, booking.id, 0), { calendar: 1, todos: 0 });
  assert.equal(await scalar(`SELECT count(*)::int FROM public.member_notifications WHERE source_id=$1`, [booking.id]), 3);
  assert.equal(await scalar(`SELECT count(*)::int FROM public.notification_delivery_jobs d
    JOIN public.member_notifications n ON n.id=d.notification_id WHERE n.source_id=$1`, [booking.id]), 0);
});

test('CL-20 no-primary Three-way Call waits for the actual host to choose an eligible Health Advocate', async () => {
  const { purpose } = await setUpMemberThreeWay();
  assert.equal(slotAt(await memberTimes(purpose, ids.justyn, 0), 0, '09:30').booking_mode, 'request');
  const request = await memberCall(purpose, ids.justyn, 0, '09:30');
  assert.equal(request.status, 'requested');
  assert.equal(await scalar(`SELECT extract(epoch from request_expires_at-created_at)::int
    FROM public.scheduling_bookings WHERE id=$1`, [request.id]), 2700);
  assert.deepEqual(await outcomes(ids.justyn, request.id, 0), { calendar: 0, todos: 0 });
  assert.equal((await requests(ids.justyn)).find(row => row.id === request.id).needs_advocate_selection, true);
  assert.equal((await requests(ids.client)).find(row => row.id === request.id).needs_advocate_selection, false);
  const choice = await rpc(ids.justyn, 'SELECT public.rva_scheduling_request_advocates($1)', [request.id]);
  assert(choice.some(advocate => advocate.user_id === ids.booker));
  await assert.rejects(rpc(ids.elle, 'SELECT public.rva_scheduling_request_advocates($1)', [request.id]), { code: '42501' });
  await assert.rejects(approveWithAdvocate(ids.client, request.id, ids.booker), { code: '42501' });
  await assert.rejects(approveWithAdvocate(ids.elle, request.id, ids.booker), { code: '42501' });
  await assert.rejects(approveWithAdvocate(ids.justyn, request.id, ids.coach), { code: '42501', message: 'ADVOCATE_UNAVAILABLE' });
  await assert.rejects(decide(ids.justyn, request.id, true), { code: '22023', message: 'ADVOCATE_REQUIRED' });
  assert.equal((await approveWithAdvocate(ids.justyn, request.id, ids.booker)).status, 'scheduled');
  assert.equal((await approveWithAdvocate(ids.justyn, request.id, ids.peer)).status, 'scheduled');
  assert.equal(await scalar(`SELECT user_id FROM public.scheduling_booking_participants
    WHERE booking_id=$1 AND participant_role='advocate'`, [request.id]), ids.booker);
  assert.deepEqual(await outcomes(ids.booker, request.id, 0), { calendar: 1, todos: 1 });
  assert.deepEqual(await outcomes(ids.peer, request.id, 0), { calendar: 0, todos: 0 });
  assert.equal(await scalar('SELECT count(*)::int FROM public.scheduling_booking_participants WHERE booking_id=$1', [request.id]), 3);
});

test('CL-20 member cannot skip the role-gated flow even with a coach host and forged details', async () => {
  const { contact, purpose } = await setUpMemberThreeWay();
  await query(`INSERT INTO public.client_coach_assignments(contact_id,coach_user_id,role)
    VALUES ($1,$2,'secondary')`, [contact, ids.coach]);
  await query('UPDATE public.scheduling_purposes SET eligible_host_ids=ARRAY[$1::uuid] WHERE id=$2', [ids.coach, purpose]);
  await assert.rejects(rpc(ids.client, 'SELECT public.rva_scheduling_book($1,$2,$3,$4)', [
    purpose, ids.coach, iso(0,'09:30'), { client_name: 'Forged', client_email: 'forged@example.invalid', answers: memberThreeWayAnswers },
  ]), { code: '42501' });
  await assert.rejects(rpc(ids.client, 'SELECT private.scheduling_member_book_with_previous($1,$2,$3,$4,$5)', [
    purpose, ids.coach, iso(0,'09:30'), memberThreeWayAnswers, ids.booker,
  ]), { code: '42501' });
  assert.equal((await memberCall(purpose, ids.coach, 0, '09:30')).status, 'requested');
});

test('CL-20 Three-way reschedule keeps the same approved advocate and is atomic on slot conflict', async () => {
  const { purpose } = await setUpMemberThreeWay();
  const prior = await memberCall(purpose, ids.justyn, 0, '09:30');
  await approveWithAdvocate(ids.justyn, prior.id, ids.booker);
  const contender = await memberCall(purpose, ids.justyn, 0, '11:00');
  await approveWithAdvocate(ids.justyn, contender.id, ids.peer);
  const change = (id, time) => rpc(ids.client, 'SELECT public.rva_scheduling_member_change($1,$2)', [id, time]);
  await assert.rejects(change(prior.id, iso(0,'11:00')), { code: '23P01', message: 'SLOT_TAKEN' });
  assert.equal(await scalar('SELECT status FROM public.scheduling_bookings WHERE id=$1', [prior.id]), 'scheduled');
  assert.equal(slotAt(await memberTimes(purpose, ids.justyn, 0, prior.id), 0, '12:30').booking_mode, 'instant');
  const replacement = await change(prior.id, iso(0,'12:30'));
  assert.equal(replacement.status, 'scheduled');
  assert.equal(await scalar('SELECT host_selected_advocate_user_id FROM public.scheduling_bookings WHERE id=$1', [replacement.id]), ids.booker);
  assert.equal(await scalar('SELECT status FROM public.scheduling_bookings WHERE id=$1', [prior.id]), 'cancelled');
  assert.equal((await change(replacement.id, null)).status, 'cancelled');
  assert.equal(await scalar(`SELECT count(*)::int FROM private.scheduling_host_reservations
    WHERE source_id=any($1::uuid[])`, [[prior.id,replacement.id]]), 0);
});

test('CL-20 unassigned meeting expires after 45 minutes and restores the held open block', async () => {
  const { purpose } = await setUpMemberThreeWay();
  const request = await memberCall(purpose, ids.justyn, 0, '09:30');
  assert.equal(slotAt(await memberTimes(purpose, ids.justyn, 0), 0, '09:30'), undefined);
  await query('UPDATE public.scheduling_bookings SET request_expires_at=clock_timestamp()-interval \'1 second\' WHERE id=$1', [request.id]);
  assert.equal(await scalar('SELECT private.scheduling_expire_requests()'), 1);
  assert.equal(await scalar('SELECT status FROM public.scheduling_bookings WHERE id=$1', [request.id]), 'auto_declined');
  assert.equal(slotAt(await memberTimes(purpose, ids.justyn, 0), 0, '09:30').booking_mode, 'request');
});

test('CL-20 newly assigned primary coach takes precedence before a pending request is approved', async () => {
  const { contact, purpose } = await setUpMemberThreeWay();
  const request = await memberCall(purpose, ids.justyn, 0, '09:30');
  assert.equal((await requests(ids.justyn)).find(row => row.id === request.id).needs_advocate_selection, true);
  await query('INSERT INTO public.client_coach_assignments(contact_id,coach_user_id) VALUES ($1,$2)', [contact, ids.coach]);
  assert.equal((await requests(ids.justyn)).find(row => row.id === request.id).needs_advocate_selection, false);
  await assert.rejects(approveWithAdvocate(ids.justyn, request.id, ids.booker), {
    code: '22023', message: 'ADVOCATE_ALREADY_ASSIGNED'
  });
  assert.equal((await decide(ids.justyn, request.id, true)).status, 'scheduled');
  assert.equal(await scalar(`SELECT user_id FROM public.scheduling_booking_participants
    WHERE booking_id=$1 AND participant_role='advocate'`, [request.id]), ids.coach);
});

test('CL-20 current member access still supports ordinary client-enabled coaching bookings', async () => {
  const { contact } = await setUpMemberThreeWay(ids.coach);
  const purpose = purposes.coach_call;
  await query(`UPDATE public.scheduling_purposes
    SET bookable_by=ARRAY['advocate','client'],required_participants=ARRAY['client','host'] WHERE id=$1`, [purpose]);
  const workspace = await rpc(ids.client,'SELECT public.rva_scheduling_member_workspace()');
  assert(workspace.purposes.find(row => row.id === purpose).hosts.some(host => host.user_id === ids.coach));
  const booking = await rpc(ids.client,'SELECT public.rva_scheduling_member_book($1,$2,$3,$4)',
    [purpose,ids.coach,iso(0,'09:30'),{}]);
  assert.equal(booking.status,'scheduled');
  await query("UPDATE public.client_coach_assignments SET status='inactive',ended_at=now() WHERE contact_id=$1",[contact]);
  assert.deepEqual(await memberTimes(purpose,ids.coach,0),[]);
});

async function setUpMemberAdvocateHost(primaryCoach) {
  const { contact, purpose } = await setUpMemberThreeWay(primaryCoach);
  const host = ids.seniorAdvocate;
  const hostContact = await scalar('SELECT contact_id FROM public.profiles WHERE user_id=$1', [host]);
  await query("INSERT INTO public.scheduling_advocates(user_id,display_name) VALUES ($1,'Fixture Senior Health Advocate')", [host]);
  await query(`INSERT INTO public.scheduling_hosts(user_id,host_type,time_zone,identity_kind,require_booker_approval)
    VALUES ($1,'team','UTC','advocate',true)`, [host]);
  await query(`INSERT INTO public.staff_availability_rules
    (user_id,day_of_week,start_time,end_time,time_zone,effective_from)
    SELECT $1,weekday,'09:00','13:00','UTC',$2 FROM generate_series(0,6) AS weekday`, [host, dates[0]]);
  await query(`INSERT INTO public.referral_profiles(contact_id,user_id,referral_code)
    VALUES ($1,$2,$3)`, [hostContact, host, host.replaceAll('-', '')]);
  const referral = await scalar(`INSERT INTO public.referrals(referrer_contact_id,referred_contact_id,status)
    VALUES ($1,$2,'converted') RETURNING id`, [hostContact, contact]);
  return { host, purpose, referral };
}

function memberHosts(workspace, purpose) {
  return workspace.purposes.find(row => row.id === purpose)?.hosts.map(host => host.user_id) ?? [];
}

test('CL-20 approved member can book all three purposes on their Health Advocate’s open availability', async () => {
  const { host, purpose, referral } = await setUpMemberAdvocateHost(ids.coach);
  const { rows: nextPurposes } = await query(`SELECT id,purpose_key FROM public.scheduling_purposes
    WHERE purpose_key IN ('meet_and_greet','consultation') ORDER BY purpose_key`);
  const configuration = await rpc(host, 'SELECT public.rva_scheduling_list_bookers()');
  assert.equal(configuration.find(booker => booker.user_id === ids.client).enabled, false);
  assert.deepEqual(await memberTimes(purpose, host, 0), []);
  await assert.rejects(rpc(host, 'SELECT public.rva_scheduling_set_booker($1,true)', [ids.peer]), { code: '42501' });
  await assert.rejects(rpc(ids.client, 'SELECT public.rva_scheduling_set_booker($1,true)', [ids.client]), { code: '42501' });
  assert.equal(await rpc(host, 'SELECT public.rva_scheduling_set_booker($1,true)', [ids.client]), true);

  const workspace = await rpc(ids.client, 'SELECT public.rva_scheduling_member_workspace(true)');
  const legacyWorkspace = await rpc(ids.client, 'SELECT public.rva_scheduling_member_workspace()');
  const choices = [...nextPurposes, { id: purpose, purpose_key: 'three_way_call' }];
  for (const [day, choice] of choices.entries()) {
    assert(memberHosts(workspace, choice.id).includes(host));
    assert(!memberHosts(legacyWorkspace, choice.id).includes(host));
    assert.equal(slotAt(await memberTimes(choice.id, host, day), day, '10:30').booking_mode, 'instant');

    const threeWay = choice.purpose_key === 'three_way_call';
    const booking = await rpc(ids.client, 'SELECT public.rva_scheduling_member_book($1,$2,$3,$4)', [
      choice.id, host, iso(day, '10:30'), threeWay ? memberThreeWayAnswers : {},
    ]);
    assert.equal(booking.status, 'scheduled');
    const { rows: participants } = await query(`SELECT participant_role,user_id
      FROM public.scheduling_booking_participants WHERE booking_id=$1 ORDER BY participant_role`, [booking.id]);
    assert.deepEqual(participants, [
      ...(threeWay ? [{ participant_role: 'advocate', user_id: ids.coach }] : []),
      { participant_role: 'client', user_id: ids.client },
      { participant_role: 'host', user_id: host },
    ]);
    assert.deepEqual(await outcomes(host, booking.id, day), { calendar: 1, todos: 1 });
    assert.deepEqual(await outcomes(ids.client, booking.id, day), { calendar: 1, todos: 0 });
  }

  const consultation = nextPurposes.find(choice => choice.purpose_key === 'consultation').id;
  await assert.rejects(rpc(ids.client, 'SELECT public.rva_scheduling_book($1,$2,$3,$4)', [
    consultation, host, iso(3, '10:30'), { client_name: 'Unverified attendee', client_email: 'unverified@example.invalid', answers: {} },
  ]), { code: '42501' });
  await query('UPDATE public.scheduling_purposes SET eligible_host_ids=ARRAY[$1::uuid] WHERE id=$2', [ids.justyn, consultation]);
  assert.deepEqual(await memberTimes(consultation, host, 3), []);
  await query("UPDATE public.referrals SET status='cancelled' WHERE id=$1", [referral]);
  assert.deepEqual(await memberTimes(purpose, host, 3), []);
});

test('CL-20 Health Advocate host must select an eligible advocate for an unassigned member Three-way Call', async () => {
  const { host, purpose } = await setUpMemberAdvocateHost();
  await rpc(host, 'SELECT public.rva_scheduling_set_booker($1,true)', [ids.client]);
  assert.equal(slotAt(await memberTimes(purpose, host, 0), 0, '10:30').booking_mode, 'request');
  const request = await memberCall(purpose, host, 0, '10:30');
  assert.equal(request.status, 'requested');
  await assert.rejects(decide(host, request.id, true), { code: '22023', message: 'ADVOCATE_REQUIRED' });
  await assert.rejects(approveWithAdvocate(ids.justyn, request.id, ids.peer), { code: '42501' });
  await assert.rejects(approveWithAdvocate(host, request.id, host), { code: '42501', message: 'ADVOCATE_UNAVAILABLE' });
  await rpc(host, 'SELECT public.rva_scheduling_set_booker($1,false)', [ids.client]);
  await assert.rejects(approveWithAdvocate(host, request.id, ids.peer), { code: '42501', message: 'BOOKER_INELIGIBLE' });
  await rpc(host, 'SELECT public.rva_scheduling_set_booker($1,true)', [ids.client]);
  assert.equal((await approveWithAdvocate(host, request.id, ids.peer)).status, 'scheduled');
  assert.deepEqual(await outcomes(host, request.id, 0), { calendar: 1, todos: 1 });
  assert.deepEqual(await outcomes(ids.peer, request.id, 0), { calendar: 1, todos: 1 });
  assert.equal(await scalar(`SELECT user_id FROM public.scheduling_booking_participants
    WHERE booking_id=$1 AND participant_role='advocate'`, [request.id]), ids.peer);
});
