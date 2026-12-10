const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { Client } = require("pg");

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || "")
    || !["127.0.0.1", "localhost", "/private/tmp", "/tmp"].includes(process.env.PGHOST || "")) {
  throw new Error("Disposable local scheduling test database required.");
}

const db = new Client();
const founderA = randomUUID();
const founderB = randomUUID();
const advocateA = randomUUID();
const advocateB = randomUUID();
const seededPurposes = ["three_way_call", "meet_and_greet", "consultation"];
const purposeIds = {};
const chicago = "America/Chicago";
const london = "Europe/London";
let weeklyDay;
let threeWayAt;
let conflictedBooking;

async function scalar(client, sql, params = []) {
  return Object.values((await client.query(sql, params)).rows[0])[0];
}

async function assumeActor(client, id) {
  await client.query("SET LOCAL ROLE authenticated");
  await client.query(
    "SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role','authenticated',true)",
    [id]
  );
}

async function asActor(id, sql, params = []) {
  await db.query("BEGIN");
  try {
    await assumeActor(db, id);
    const result = await scalar(db, sql, params);
    await db.query("COMMIT");
    return result;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}

async function whenLocal(dayOffset, time, zone = chicago) {
  return scalar(db, "SELECT (($1::date + $2::int) + $3::time) AT TIME ZONE $4",
    [weeklyDay, dayOffset, time, zone]);
}

async function save(actor, change, acknowledge = false) {
  return asActor(actor, "SELECT public.rva_scheduling_save_config($1,$2)", [change, acknowledge]);
}

async function slots(purpose, offset, host) {
  const start = await whenLocal(offset, "00:00");
  const end = await whenLocal(offset + 1, "00:00");
  return asActor(advocateA, "SELECT public.rva_scheduling_list_slots($1,$2,$3,$4)", [purpose, start, end, host]);
}

function details(name, purpose) {
  return {
    client_name: name,
    client_email: "synthetic-r12-client@example.invalid",
    answers: purpose === "three_way_call" ? { goal: "Review synthetic scheduling evidence" } : {}
  };
}

async function book(actor, purpose, host, startsAt, name) {
  return asActor(actor, "SELECT public.rva_scheduling_book($1,$2,$3,$4)",
    [purposeIds[purpose], host, startsAt, details(name, purpose)]);
}

before(async () => {
  await db.connect();
  await db.query(
    "INSERT INTO auth.users(id,email,email_confirmed_at) SELECT id,id||'@example.invalid',now() FROM unnest($1::uuid[]) id",
    [[founderA, founderB, advocateA, advocateB]]
  );
  await db.query(
    "INSERT INTO public.staff_access(user_id,role,display_name) VALUES ($1,'support','Fixture Justyn'),($2,'support','Fixture Elle')",
    [founderA, founderB]
  );
  await db.query(
    "INSERT INTO public.scheduling_hosts(user_id,host_type,time_zone) VALUES ($1,'founder',$2),($3,'founder',$4)",
    [founderA, chicago, founderB, london]
  );
  await db.query("INSERT INTO public.scheduling_advocates(user_id,display_name) VALUES ($1,'Fixture Advocate A'),($2,'Fixture Advocate B')",
    [advocateA, advocateB]);
  // Keep the preceding Monday in the future so the effective-date check can see request slots.
  weeklyDay = await scalar(db, "SELECT date_trunc('week',now() + interval '15 days')::date::text");
  for (const row of (await db.query(
    "SELECT purpose_key,id FROM public.scheduling_purposes WHERE purpose_key = ANY($1)",
    [seededPurposes]
  )).rows) {
    purposeIds[row.purpose_key] = row.id;
  }
});

after(() => db.end());

test("founder saves recurring windows, empty host remains valid, purpose and availability changes are audited", async () => {
  const config = await asActor(founderB, "SELECT public.rva_scheduling_get_config()");
  assert.equal(config.rules.length, 0);
  assert(config.hosts.some((host) => host.user_id === founderB && host.can_edit));
  assert.equal((await slots(purposeIds.three_way_call, 0, founderB)).length, 0);

  const monday = { day_of_week: 1, start_time: "09:00", end_time: "13:00", time_zone: chicago, effective_from: weeklyDay };
  const tuesday = { ...monday, day_of_week: 2 };
  const thursday = { ...monday, day_of_week: 4 };
  const friday = { ...monday, day_of_week: 5 };
  assert((await save(founderA, { host_user_id: founderA, rules: [monday, tuesday, thursday, friday] })).saved);
  assert((await save(founderB, {
    host_user_id: founderB,
    rules: [{ ...monday, start_time: "09:00", end_time: "10:00", time_zone: london }]
  })).saved);
  assert((await save(founderA, { purpose: {
    id: purposeIds.three_way_call, buffer_before_minutes: 15, buffer_after_minutes: 15
  } })).saved);
  const audit = (await db.query("SELECT actor_user_id,configuration,operation FROM public.scheduling_config_audit WHERE actor_user_id IS NOT NULL")).rows;
  assert(audit.some((record) => record.actor_user_id === founderA && record.configuration === "staff_availability_rules" && record.operation === "INSERT"));
  assert(audit.some((record) => record.actor_user_id === founderB && record.configuration === "staff_availability_rules" && record.operation === "INSERT"));
  assert(audit.some((record) => record.actor_user_id === founderA && record.configuration === "scheduling_purposes" && record.operation === "UPDATE"));
});

test("slot generation applies each host time zone, both buffers, overrides, exceptions, effective dates, notice and horizon", async () => {
  const all = await asActor(advocateA, "SELECT public.rva_scheduling_list_slots($1,$2,$3,null)",
    [purposeIds.three_way_call, await whenLocal(0, "00:00", london), await whenLocal(1, "00:00")]);
  const justyn = all.filter((slot) => slot.host_user_id === founderA && slot.booking_mode === "instant");
  const elle = all.filter((slot) => slot.host_user_id === founderB && slot.booking_mode === "instant");
  threeWayAt = await whenLocal(0, "09:15");
  assert.equal(+new Date(justyn[0].starts_at), +threeWayAt);
  assert.equal(+new Date(justyn.at(-1).starts_at), +await whenLocal(0, "12:15"));
  assert.equal(elle.length, 1);
  assert.equal(+new Date(elle[0].starts_at), +await whenLocal(0, "09:15", london));
  const beforeEffectiveDate = await slots(purposeIds.three_way_call, -7, founderA);
  assert(beforeEffectiveDate.length > 0);
  assert(beforeEffectiveDate.every((slot) => slot.booking_mode === "request"));

  const change = {
    host_user_id: founderA,
    preview_purpose_id: purposeIds.three_way_call,
    exceptions: [
      { starts_at: await whenLocal(1, "14:00"), ends_at: await whenLocal(1, "17:00"), exception_type: "override" },
      { starts_at: await whenLocal(1, "15:00"), ends_at: await whenLocal(1, "15:30"), exception_type: "unavailable" },
      { starts_at: await whenLocal(2, "14:00"), ends_at: await whenLocal(2, "15:00"), exception_type: "available" },
      { starts_at: await whenLocal(4, "00:00"), ends_at: await whenLocal(5, "00:00"), exception_type: "unavailable" }
    ]
  };
  const preview = await asActor(founderA, "SELECT public.rva_scheduling_preview_config($1,$2,$3)",
    [change, await whenLocal(1, "00:00"), await whenLocal(3, "00:00")]);
  assert.equal(preview.saved, false);
  assert(preview.slots.some((slot) => +new Date(slot.starts_at) === +new Date(change.exceptions[0].starts_at) + 15 * 60_000));
  assert.equal(await scalar(db, "SELECT count(*)::int FROM public.staff_availability_exceptions WHERE user_id=$1", [founderA]), 0);
  assert((await save(founderA, change)).saved);
  const overridden = (await slots(purposeIds.three_way_call, 1, founderA)).filter((slot) => slot.booking_mode === "instant");
  assert(!overridden.some((slot) => +new Date(slot.starts_at) < +new Date(change.exceptions[0].starts_at)));
  assert(!overridden.some((slot) => +new Date(slot.starts_at) > +new Date(change.exceptions[1].starts_at) - 45 * 60_000
    && +new Date(slot.starts_at) < +new Date(change.exceptions[1].ends_at) + 15 * 60_000));
  assert.equal((await slots(purposeIds.three_way_call, 2, founderA)).filter((slot) => slot.booking_mode === "instant").length, 1);
  assert.equal((await slots(purposeIds.three_way_call, 4, founderA)).length, 0);
  assert.equal((await slots(purposeIds.three_way_call, 35, founderA)).length, 0);
  await assert.rejects(book(advocateA, "three_way_call", founderA, new Date(), "Too Soon"), /MINIMUM_NOTICE/);
});

test("spring-forward gaps do not generate fake slots and fall-back wall minutes map to both real ranges", async () => {
  const gap = await scalar(db, "SELECT isempty(private.scheduling_wall_window('2026-03-08','02:00','03:00',$1))", [chicago]);
  assert.equal(gap, true);
  const repeated = await scalar(db, "SELECT count(*)::int FROM unnest(private.scheduling_wall_window('2026-11-01','01:15','01:45',$1))", [chicago]);
  assert.equal(repeated, 2);
  const durations = (await db.query("SELECT extract(epoch from upper(r)-lower(r))::int AS duration FROM unnest(private.scheduling_wall_window('2026-11-01','01:15','01:45',$1)) r", [chicago])).rows;
  assert.deepEqual(durations.map((row) => row.duration), [1800, 1800]);
});

test("all three seeded purposes create a calendar row, participants, follow-up assignments, confirmations and reminders", async () => {
  const catalog = await asActor(advocateA, "SELECT public.rva_scheduling_list_purposes()");
  assert.deepEqual(new Set(catalog.filter((purpose) => seededPurposes.includes(purpose.purpose_key)).map((purpose) => purpose.purpose_key)),
    new Set(seededPurposes));
  assert.equal(catalog.find(purpose => purpose.purpose_key === "meet_and_greet").duration_minutes, 15);
  const cases = [
    ["three_way_call", threeWayAt, 3, 2],
    ["meet_and_greet", await whenLocal(0, "10:30"), 2, 1],
    ["consultation", await whenLocal(0, "11:45"), 2, 1]
  ];
  for (const [purpose, start, participantCount, taskCount] of cases) {
    const booked = await book(advocateA, purpose, founderA, start, "Scheduling Fixture " + purpose);
    const participants = (await db.query("SELECT participant_role,user_id FROM public.scheduling_booking_participants WHERE booking_id=$1", [booked.id])).rows;
    assert.equal(participants.length, participantCount);
    assert(participants.some((person) => person.participant_role === "host" && person.user_id === founderA));
    assert(participants.some((person) => person.participant_role === "client"));
    if (purpose === "three_way_call") {
      assert(participants.some((person) => person.participant_role === "advocate" && person.user_id === advocateA));
      conflictedBooking = booked.id;
    }
    assert.equal(await scalar(db, "SELECT status FROM public.scheduling_bookings WHERE id=$1", [booked.id]), "scheduled");
    const assigned = (await db.query("SELECT assigned_to FROM public.scheduling_booking_tasks WHERE booking_id=$1", [booked.id])).rows;
    assert.equal(assigned.length, taskCount);
    if (purpose !== "consultation") assert(assigned.some((task) => task.assigned_to === advocateA));
    if (purpose !== "meet_and_greet") assert(assigned.some((task) => task.assigned_to === founderA));
    assert.equal(await scalar(db, "SELECT count(*)::int FROM public.member_notifications WHERE source_id=$1 AND source_type='scheduling_booking'", [booked.id]), 2);
    assert.equal(await scalar(db, "SELECT count(*)::int FROM private.scheduling_reminders WHERE booking_id=$1", [booked.id]), 2);
  }
  await db.query("UPDATE private.scheduling_reminders SET due_at=now()-interval '1 minute' WHERE booking_id=$1", [conflictedBooking]);
  assert.equal(await scalar(db, "SELECT private.queue_upcoming_appointment_reminders()"), 2);
  assert.equal(await scalar(db, "SELECT private.queue_upcoming_appointment_reminders()"), 0);
  assert.equal(await scalar(db, `SELECT count(*)::int FROM public.member_notifications n
    JOIN private.scheduling_reminders r ON n.source_id=r.id
    WHERE n.source_type='scheduling_booking_reminder' AND r.booking_id=$1`, [conflictedBooking]), 2);
});

test("configuration warns with affected booking names, requires matching acknowledgement and preserves existing dates/status", async () => {
  const change = {
    host_user_id: founderA,
    exceptions: [{ starts_at: await whenLocal(0, "09:00"), ends_at: await whenLocal(0, "10:05"), exception_type: "unavailable" }]
  };
  const before = await scalar(db, "SELECT count(*)::int FROM public.scheduling_config_audit");
  const warning = await save(founderA, change);
  assert.equal(warning.saved, false);
  assert.deepEqual(warning.conflicts.map(conflict => conflict.id), [conflictedBooking]);
  assert.equal(warning.conflicts[0].person_name, "Scheduling Fixture three_way_call");
  assert.equal(await scalar(db, "SELECT count(*)::int FROM public.scheduling_config_audit"), before);
  assert.equal((await save(founderA, { ...change, confirmed_conflict_ids: [] }, true)).saved, false);
  assert.equal((await save(founderA, { ...change, confirmed_conflict_ids: [conflictedBooking] }, true)).saved, true);
  const booked = (await db.query("SELECT starts_at,status FROM public.scheduling_bookings WHERE id=$1", [conflictedBooking])).rows[0];
  assert.equal(+booked.starts_at, +threeWayAt);
  assert.equal(booked.status, "scheduled");
});

test("two simultaneous attempts on one last slot yield exactly one booking, with zero duplicate consequences", async () => {
  const racingSlot = await whenLocal(5, "09:15");
  assert((await save(founderA, {
    host_user_id: founderA,
    exceptions: [{
      starts_at: await whenLocal(5, "09:00"),
      ends_at: await whenLocal(5, "10:00"),
      exception_type: "override"
    }]
  })).saved);
  assert.equal((await slots(purposeIds.three_way_call, 5, founderA)).filter((slot) => slot.booking_mode === "instant").length, 1);
  const first = new Client();
  const second = new Client();
  try {
    await Promise.all([first.connect(), second.connect()]);
    await Promise.all([first.query("BEGIN"), second.query("BEGIN")]);
    await Promise.all([assumeActor(first, advocateA), assumeActor(second, advocateB)]);
    const attempt = async (client, name) => {
      try {
        const result = await scalar(client, "SELECT public.rva_scheduling_book($1,$2,$3,$4)",
          [purposeIds.three_way_call, founderA, racingSlot, details(name, "three_way_call")]);
        await client.query("COMMIT");
        return { result };
      } catch (error) {
        await client.query("ROLLBACK");
        return { error: error.message, code: error.code };
      }
    };
    const outcomes = await Promise.all([attempt(first, "Race Attempt A"), attempt(second, "Race Attempt B")]);
    assert.equal(outcomes.filter((outcome) => outcome.result).length, 1);
    assert.deepEqual(outcomes.find((outcome) => outcome.error), { error: "SLOT_TAKEN", code: "23P01" });
    const winner = outcomes.find((outcome) => outcome.result).result;
    assert.equal(await scalar(db, "SELECT count(*)::int FROM public.scheduling_bookings WHERE host_user_id=$1 AND starts_at=$2", [founderA, racingSlot]), 1);
    assert.equal(await scalar(db, "SELECT count(*)::int FROM public.scheduling_booking_participants WHERE booking_id=$1", [winner.id]), 3);
    assert.equal(await scalar(db, "SELECT count(*)::int FROM public.scheduling_booking_tasks WHERE booking_id=$1", [winner.id]), 2);
    assert.equal(await scalar(db, "SELECT count(*)::int FROM public.member_notifications WHERE source_id=$1", [winner.id]), 2);
  } finally {
    await Promise.all([first.end(), second.end()]);
  }
});

test("legacy coaching without an end reserves sixty minutes across scopes and cannot overlap a new booking", async () => {
  const legacyStart = await whenLocal(3, "10:30");
  const contactId = await scalar(db, "INSERT INTO public.contacts(first_name,last_name,email) VALUES('Scheduling','Legacy','legacy-r12@example.invalid') RETURNING id");
  const legacy = await scalar(db,
    "INSERT INTO public.coaching_sessions(contact_id,coach_user_id,scheduled_start) VALUES($1,$2,$3) RETURNING id",
    [contactId, founderA, legacyStart]);
  assert.equal(await scalar(db, "SELECT extract(epoch from upper(occupied)-lower(occupied))::int FROM private.scheduling_host_reservations WHERE source_id=$1", [legacy]), 3600);
  const late = await whenLocal(3, "11:15");
  assert(!(await slots(purposeIds.three_way_call, 3, founderA)).some((slot) => +new Date(slot.starts_at) === +late));
  await assert.rejects(book(advocateA, "three_way_call", founderA, late, "Overlap"), /SLOT_TAKEN/);
  await assert.rejects(db.query("INSERT INTO public.coaching_sessions(contact_id,coach_user_id,scheduled_start) VALUES($1,$2,$3)",
    [contactId, founderA, await whenLocal(5, "09:30")]), { code: "23P01" });
});

test("a purpose daily cap uses the host's civil day and failed writes leave no partial booking", async () => {
  assert((await save(founderA, { purpose: { id: purposeIds.consultation, max_bookings_per_host_per_day: 1 } })).saved);
  const first = await whenLocal(8, "09:00");
  const next = await whenLocal(8, "12:00");
  await book(advocateA, "consultation", founderA, first, "Day cap winner");
  assert(!(await slots(purposeIds.consultation, 8, founderA)).some((slot) => +new Date(slot.starts_at) === +next));
  await assert.rejects(book(advocateB, "consultation", founderA, next, "Day cap reject"), /SLOT_TAKEN/);
  assert.equal(await scalar(db, "SELECT count(*)::int FROM public.scheduling_bookings WHERE client_name='Day cap reject'"), 0);
});

test("a follow-up failure rolls back the booking, its reservations and its participant/notification writes", async () => {
  const failureAt = await whenLocal(3, "12:15");
  const countBefore = await scalar(db, "SELECT count(*)::int FROM private.scheduling_host_reservations");
  await db.query(`CREATE FUNCTION private.synthetic_scheduling_task_failure() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'synthetic task creation failure'; END
  $$`);
  await db.query(`CREATE TRIGGER synthetic_scheduling_task_failure BEFORE INSERT ON public.scheduling_booking_tasks
    FOR EACH ROW EXECUTE FUNCTION private.synthetic_scheduling_task_failure()`);
  try {
    await assert.rejects(book(advocateA, "meet_and_greet", founderA, failureAt, "Atomic rollback fixture"), /synthetic task creation failure/);
    assert.equal(await scalar(db, "SELECT count(*)::int FROM public.scheduling_bookings WHERE client_name='Atomic rollback fixture'"), 0);
    assert.equal(await scalar(db, "SELECT count(*)::int FROM private.scheduling_host_reservations"), countBefore);
    assert((await slots(purposeIds.meet_and_greet, 3, founderA)).some((slot) => +new Date(slot.starts_at) === +failureAt));
  } finally {
    await db.query("DROP TRIGGER synthetic_scheduling_task_failure ON public.scheduling_booking_tasks");
    await db.query("DROP FUNCTION private.synthetic_scheduling_task_failure()");
  }
});

test("a managed Health Advocate authority takes precedence over the standalone registry", async () => {
  assert.equal((await asActor(advocateA, "SELECT public.rva_scheduling_access()")).advocate, true);
  await db.query(`CREATE FUNCTION private.affiliate_require_subject() RETURNS uuid LANGUAGE plpgsql AS $$
    BEGIN
      IF auth.uid() = '${advocateB}'::uuid THEN RETURN auth.uid(); END IF;
      RAISE EXCEPTION 'affiliate_access_unavailable' USING errcode = '42501';
    END
  $$`);
  try {
    assert.equal((await asActor(advocateA, "SELECT public.rva_scheduling_access()")).advocate, false);
    assert.equal((await asActor(advocateB, "SELECT public.rva_scheduling_access()")).advocate, true);
    assert.deepEqual(await asActor(advocateA, "SELECT public.rva_scheduling_list_purposes()"), []);
  } finally {
    await db.query("DROP FUNCTION private.affiliate_require_subject()");
  }
});

test("confirmations and reminders link Health Advocates, hosts and verified clients to their own portals", async () => {
  const linkedClient = randomUUID();
  const clientEmail = `${linkedClient}@example.invalid`;
  await db.query("INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ($1,$2,now())",
    [linkedClient, clientEmail]);
  const clientContact = await scalar(db, "SELECT contact_id FROM public.profiles WHERE user_id=$1", [linkedClient]);
  const advocateContact = await scalar(db, "SELECT contact_id FROM public.profiles WHERE user_id=$1", [advocateA]);
  await db.query("INSERT INTO public.client_access(contact_id,user_id,status) VALUES ($1,$2,'active')",
    [clientContact, linkedClient]);
  await scalar(db, "SELECT private.ensure_referral_profile($1,$2)", [advocateContact, advocateA]);
  await db.query("INSERT INTO public.referrals(referrer_contact_id,referred_contact_id) VALUES ($1,$2)",
    [advocateContact, clientContact]);

  const booking = await asActor(advocateA, "SELECT public.rva_scheduling_book($1,$2,$3,$4)", [
    purposeIds.three_way_call, founderA, await whenLocal(7, "09:15"),
    { ...details("Linked client fixture", "three_way_call"), client_email: clientEmail }
  ]);
  const expected = {
    [founderA]: "/portal/#calendar",
    [advocateA]: "/portal/scheduling.html",
    [linkedClient]: "/member/"
  };
  const links = (rows) => Object.fromEntries(rows.map((row) => [row.user_id, row.link_url]));
  const confirmations = await db.query(
    "SELECT user_id,link_url FROM public.member_notifications WHERE source_type='scheduling_booking' AND source_id=$1",
    [booking.id]);
  assert.deepEqual(links(confirmations.rows), expected);

  await db.query("UPDATE private.scheduling_reminders SET due_at=now()-interval '1 minute' WHERE booking_id=$1", [booking.id]);
  assert.equal(await scalar(db, "SELECT private.queue_upcoming_appointment_reminders()"), 3);
  const reminders = await db.query(`SELECT n.user_id,n.link_url FROM public.member_notifications n
    JOIN private.scheduling_reminders r ON n.source_id=r.id
    WHERE n.source_type='scheduling_booking_reminder' AND r.booking_id=$1`, [booking.id]);
  assert.deepEqual(links(reminders.rows), expected);
});

if (process.env.RVA_TEST_SCHEDULING_ROLLBACK === "1") {
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const teamRollback = "20261130211614_d10_team_scheduling_hosts.sql";
  const advocateRollback = "20261130224709_d10_advocate_team_hosts.sql";
  const outcomeLinkRollback = "20261201001949_d10_request_outcome_links.sql";
  const d10aMigration = "20261201073914_d10a_booking_request_timeout.sql";
  const windowRollback = "20261201074308_scheduling_window_booking_controls.sql";
  const greetMigration = "20261201075104_scheduling_meet_and_greet_default.sql";
  const rollbackSql = (filename) => readFileSync(join(__dirname, "../../supabase/rollbacks", filename), "utf8");
  const forwardSql = (filename) => readFileSync(join(__dirname, "../../supabase/migrations", filename), "utf8");

  test("advocate host rollback preserves existing scheduling-only host assignments", async () => {
    await db.query(`INSERT INTO public.scheduling_hosts(user_id,host_type,time_zone,identity_kind,require_booker_approval)
      VALUES ($1,'team',$2,'advocate',true)`, [advocateA, chicago]);
    await assert.rejects(db.query(rollbackSql(advocateRollback)), /D10_ADVOCATE_TEAM_ROLLBACK_CONFIGURED_HOSTS/);
    await db.query("ROLLBACK");
    assert.equal(await scalar(db, "SELECT identity_kind FROM public.scheduling_hosts WHERE user_id=$1", [advocateA]), "advocate");
    await db.query("DELETE FROM public.scheduling_hosts WHERE user_id=$1", [advocateA]);
  });

  test("team scheduling rollback refuses to erase an active explicit booker policy", async () => {
    await db.query("UPDATE public.scheduling_hosts SET require_booker_approval=true WHERE user_id=$1", [founderA]);
    await assert.rejects(db.query(rollbackSql(teamRollback)), /D10_TEAM_ROLLBACK_CONFIGURED_HOSTS/);
    await db.query("ROLLBACK");
    assert.equal(await scalar(db, "SELECT require_booker_approval FROM public.scheduling_hosts WHERE user_id=$1", [founderA]), true);
    await db.query("UPDATE public.scheduling_hosts SET require_booker_approval=false WHERE user_id=$1", [founderA]);
  });

  test("rollback in a populated local database archives Round 12 records and restores legacy configuration", async () => {
    const previousBookingCount = await scalar(db, "SELECT count(*)::int FROM public.scheduling_bookings");
    const previousCoachingCount = await scalar(db, "SELECT count(*)::int FROM public.coaching_sessions");
    assert(previousBookingCount >= 5);
    const meetDuration = () => scalar(db, "SELECT duration_minutes FROM public.scheduling_purposes WHERE id=$1", [purposeIds.meet_and_greet]);
    assert.equal(await meetDuration(), 15);
    await db.query(rollbackSql(greetMigration));
    assert.equal(await meetDuration(), 20);
    await db.query(forwardSql(greetMigration));
    assert.equal(await meetDuration(), 15);
    const durationEdit = { purpose: { id: purposeIds.meet_and_greet, duration_minutes: 17 } };
    const affectedMeetings = await save(founderA, durationEdit);
    assert.equal(affectedMeetings.saved, false);
    assert(affectedMeetings.conflicts.length > 0);
    assert((await save(founderA, { ...durationEdit, confirmed_conflict_ids: affectedMeetings.conflicts.map(booking => booking.id) }, true)).saved);
    await db.query(rollbackSql(greetMigration));
    assert.equal(await meetDuration(), 17);
    await db.query(forwardSql(greetMigration));
    assert.equal(await meetDuration(), 17);
    await db.query(rollbackSql(greetMigration));
    await db.query("UPDATE public.staff_availability_rules SET max_bookings=2 WHERE user_id=$1", [founderA]);
    await assert.rejects(db.query(rollbackSql(windowRollback)), /SCHEDULING_WINDOW_ROLLBACK_CONFIGURED_WINDOWS/);
    await db.query("ROLLBACK");
    assert.equal(await scalar(db, "SELECT max_bookings FROM public.staff_availability_rules WHERE user_id=$1 LIMIT 1", [founderA]), 2);
    await db.query("UPDATE public.staff_availability_rules SET max_bookings=NULL WHERE user_id=$1", [founderA]);
    await db.query(rollbackSql(windowRollback));
    assert.equal(await scalar(db, "SELECT private.scheduling_request_timeout()"), 45);
    await db.query(rollbackSql(d10aMigration));
    assert.equal(await scalar(db, "SELECT private.scheduling_request_timeout()"), null);
    await db.query("UPDATE private.scheduling_booking_policy SET request_auto_decline_minutes=60");
    await db.query(forwardSql(d10aMigration));
    assert.equal(await scalar(db, "SELECT private.scheduling_request_timeout()"), 45);
    await assert.rejects(db.query("UPDATE private.scheduling_booking_policy SET request_auto_decline_minutes=60"), {code:"23514"});
    await db.query(rollbackSql(d10aMigration));
    assert.equal(await scalar(db, "SELECT private.scheduling_request_timeout()"), 60);
    await db.query(rollbackSql(outcomeLinkRollback));
    const notificationDefinition = await scalar(db, `SELECT pg_get_functiondef(
      'private.scheduling_notify_request(public.scheduling_bookings,text)'::regprocedure)`);
    assert.match(notificationDefinition, /\/portal\/scheduling\.html\?open=1'/);
    assert.doesNotMatch(notificationDefinition, /&purpose=/);
    const rollbacks = [
      advocateRollback,
      teamRollback,
      "20261130202000_d10_booking_policy.sql",
      "20261130051918_round12_calendar_and_project_tasks.sql",
      "20261130051859_round12_scheduling_rules.sql"
    ];
    for (const filename of rollbacks) {
      await db.query(rollbackSql(filename));
    }
    assert.equal(await scalar(db, "SELECT to_regclass('public.scheduling_bookings')"), null);
    assert.equal(await scalar(db, "SELECT to_regprocedure('public.rva_scheduling_get_config()')"), null);
    assert.equal(await scalar(db, "SELECT count(*)::int FROM private.scheduling_rollback_archive WHERE source='public.scheduling_bookings'"), previousBookingCount);
    assert.equal(await scalar(db, "SELECT count(*)::int FROM public.coaching_sessions"), previousCoachingCount);
    assert.equal(await scalar(db, "SELECT count(*)::int FROM public.staff_availability_rules WHERE user_id=$1", [founderA]), 0);
    assert.equal(await scalar(db, "SELECT count(*)::int FROM public.member_notifications WHERE source_type in ('scheduling_booking','scheduling_booking_reminder')"), 0);
    assert.equal(await scalar(db, "SELECT has_table_privilege('authenticated','public.staff_availability_rules','INSERT')"), true);
    assert.equal(await scalar(db, "SELECT has_table_privilege('authenticated','public.staff_availability_rules','TRUNCATE')"), false);
    assert.equal(await scalar(db, "SELECT private.queue_upcoming_appointment_reminders()"), 0);
  });
}
