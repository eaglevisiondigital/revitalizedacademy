const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {after, afterEach, before, beforeEach, test} = require('node:test');
const {Client} = require('pg');
const metadata = require('../../supabase/baselines/2026-09-26/metadata.json');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '')) {
  throw new Error('Run npm run test:backend; isolated database required');
}

const db = new Client();
const query = (statement, args) => db.query(statement, args);
const first = async (statement, args) => (await query(statement, args)).rows[0];
const denied = {code: '42501'};
let fixtures;

async function asActor(userId, statement, args = [], role = 'authenticated', claims = {}) {
  await query('SAVEPOINT r12_actor');
  try {
    await query(role === 'anon' ? 'SET LOCAL ROLE anon' : 'SET LOCAL ROLE authenticated');
    await query(`SELECT set_config('request.jwt.claim.sub',$1,true),
      set_config('request.jwt.claim.role',$2,true), set_config('request.jwt.claims',$3,true)`,
    [userId || '', role, JSON.stringify(claims)]);
    const result = await query(statement, args);
    await query('RESET ROLE');
    await query(`SELECT set_config('request.jwt.claim.sub','',true),
      set_config('request.jwt.claim.role','',true), set_config('request.jwt.claims','{}',true)`);
    await query('RELEASE SAVEPOINT r12_actor');
    return result.rows;
  } catch (error) {
    await query('ROLLBACK TO SAVEPOINT r12_actor');
    await query('RELEASE SAVEPOINT r12_actor');
    throw error;
  }
}

async function identity(label, role) {
  const id = randomUUID();
  await query('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())',
    [id, `${label.toLowerCase().replaceAll(' ', '-')}@example.invalid`]);
  if (role) {
    await query('INSERT INTO public.staff_access(user_id,role,display_name,onboarding_status) VALUES($1,$2,$3,$4)',
      [id, role, label, 'complete']);
  }
  return id;
}

async function appointment(purpose, host, booker, name, offsetHours) {
  const row = await first(`INSERT INTO public.scheduling_bookings(purpose_id,purpose_title,host_user_id,
    host_name,advocate_user_id,starts_at,ends_at,occupied_start,occupied_end,time_zone,client_name,client_email)
    VALUES($1,'Three-way call',$2,'Synthetic founder',$3,
      now()+make_interval(hours=>$4),now()+make_interval(hours=>$4,mins=>30),
      now()+make_interval(hours=>$4),now()+make_interval(hours=>$4,mins=>30),
      'America/Chicago',$5,'synthetic-client@example.invalid') RETURNING id`,
  [purpose, host, booker, offsetHours, name]);
  return row.id;
}

before(() => db.connect());
after(() => db.end());
beforeEach(async () => {
  await query('BEGIN');
  for (const permission of metadata.permission_catalog.filter((row) => row.permission_key === 'staff.manage')) {
    await query(`INSERT INTO public.staff_permission_catalog(permission_key,label,category,description,sensitive,sort_order,active)
      VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
    [permission.permission_key, permission.label, permission.category, permission.description, permission.sensitive, permission.sort_order, permission.active]);
  }
  await query(`INSERT INTO public.staff_role_permission_defaults(role,permission_key,allowed)
    VALUES ('admin','staff.manage',true) ON CONFLICT (role,permission_key) DO UPDATE SET allowed=true`);
  const justyn = await identity('Synthetic Justyn', 'support');
  const elle = await identity('Synthetic Elle', 'support');
  const admin = await identity('Synthetic Admin', 'admin');
  const deniedAdmin = await identity('Synthetic Denied Admin', 'admin');
  const advocateA = await identity('Synthetic Advocate A');
  const advocateB = await identity('Synthetic Advocate B');
  await query(`INSERT INTO public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
    VALUES($1,'staff.manage',false,$2)`, [deniedAdmin, admin]);
  await query(`INSERT INTO public.scheduling_hosts(user_id,host_type,time_zone) VALUES
    ($1,'founder','America/Chicago'),($2,'founder','America/Chicago')`, [justyn, elle]);
  await query(`INSERT INTO public.scheduling_advocates(user_id,display_name) VALUES
    ($1,'Synthetic Advocate A'),($2,'Synthetic Advocate B')`, [advocateA, advocateB]);
  const purpose = (await first("SELECT id FROM public.scheduling_purposes WHERE purpose_key='three_way_call'")).id;
  fixtures = {justyn, elle, admin, deniedAdmin, advocateA, advocateB, purpose};
});
afterEach(() => query('ROLLBACK'));

test('RLS denies an advocate raw availability reads, inserts and full-table maintenance', async () => {
  const {advocateA, justyn} = fixtures;
  await query(`INSERT INTO public.staff_availability_rules(user_id,day_of_week,start_time,end_time,time_zone)
    VALUES($1,1,'09:00','10:00','America/Chicago'),($2,1,'09:00','10:00','America/Chicago')`,
  [justyn, advocateA]);
  await query(`INSERT INTO public.staff_availability_exceptions(user_id,starts_at,ends_at,exception_type)
    VALUES($1,now()+interval '1 day',now()+interval '2 days','unavailable'),
      ($2,now()+interval '1 day',now()+interval '2 days','unavailable')`, [justyn, advocateA]);
  assert.deepEqual(await asActor(advocateA, 'SELECT id FROM public.staff_availability_rules'), []);
  assert.deepEqual(await asActor(advocateA, 'SELECT id FROM public.staff_availability_exceptions'), []);
  await assert.rejects(asActor(advocateA, `INSERT INTO public.staff_availability_rules(user_id,day_of_week,start_time,end_time,time_zone)
    VALUES($1,2,'09:00','10:00','America/Chicago')`, [advocateA]), denied);
  await assert.rejects(asActor(advocateA, `INSERT INTO public.staff_availability_exceptions(user_id,starts_at,ends_at)
    VALUES($1,now()+interval '3 days',now()+interval '4 days')`, [advocateA]), denied);
  const row = await first(`SELECT
    has_table_privilege('authenticated','public.staff_availability_rules','TRUNCATE') AS rules,
    has_table_privilege('authenticated','public.staff_availability_exceptions','TRUNCATE') AS exceptions`);
  assert.deepEqual(row, {rules: false, exceptions: false});
});

test('RLS gives advocates their own and participant appointments only on both calendar and base reads', async () => {
  const {advocateA, advocateB, justyn, elle, purpose} = fixtures;
  const own = await appointment(purpose, justyn, advocateA, 'Synthetic Client A', 24);
  const participant = await appointment(purpose, justyn, advocateB, 'Synthetic Client B', 26);
  const unrelated = await appointment(purpose, elle, advocateB, 'Synthetic Client C', 28);
  await query(`INSERT INTO public.scheduling_booking_participants(booking_id,participant_role,user_id,display_name)
    VALUES($1,'client',$2,'Synthetic Advocate A'),($3,'advocate',$2,'Synthetic Advocate A'),
      ($4,'advocate',$5,'Synthetic Advocate B')`, [participant, advocateA, own, unrelated, advocateB]);
  const calendar = `SELECT item_id AS id,can_manage FROM public.rva_scheduling_calendar(now(), now()+interval '3 days')`;
  assert.deepEqual(await asActor(advocateA, calendar), [
    {id: own, can_manage: false}, {id: participant, can_manage: false},
  ]);
  assert.deepEqual(await asActor(advocateB, calendar), [
    {id: participant, can_manage: false}, {id: unrelated, can_manage: false},
  ]);
  assert.deepEqual(await asActor(advocateA, 'SELECT id FROM public.scheduling_bookings ORDER BY starts_at'),
    [{id: own}, {id: participant}]);
  assert.deepEqual(await asActor(advocateA, `SELECT DISTINCT booking_id FROM public.scheduling_booking_participants
    WHERE booking_id=$1`, [unrelated]), []);
  assert.deepEqual(await asActor(justyn, calendar), [
    {id: own, can_manage: true}, {id: participant, can_manage: true},
  ]);
  const cancel = "SELECT public.rva_scheduling_update_status($1,'scheduled','cancelled',null)";
  await assert.rejects(asActor(advocateA, cancel, [own]), denied);
  await assert.rejects(asActor(justyn, cancel, [unrelated]), denied);
  assert.deepEqual(await asActor(justyn, cancel, [own]), [{rva_scheduling_update_status: own}]);
});

test('RLS gives advocates their assigned project tasks and booking follow-ups only', async () => {
  const {admin, advocateA, advocateB, justyn, purpose} = fixtures;
  const booking = await appointment(purpose, justyn, advocateA, 'Synthetic Client A', 24);
  const projectTask = await first(`INSERT INTO public.project_tasks(title,assigned_to,assigned_name,created_by)
    VALUES('Synthetic board task',$1,'Synthetic Advocate A',$2) RETURNING id`, [advocateA, admin]);
  const followUp = await first(`INSERT INTO public.scheduling_booking_tasks(booking_id,assigned_to,title,due_at)
    VALUES($1,$2,'Synthetic booking follow-up',now()+interval '2 days') RETURNING id`, [booking, advocateA]);
  assert.deepEqual(await asActor(advocateA, 'SELECT id FROM public.project_tasks'), [projectTask]);
  assert.deepEqual(await asActor(advocateA, 'SELECT id FROM public.scheduling_booking_tasks'), [followUp]);
  assert.deepEqual(await asActor(advocateB, 'SELECT id FROM public.project_tasks WHERE id=$1', [projectTask.id]), []);
  assert.deepEqual(await asActor(advocateB, 'SELECT id FROM public.scheduling_booking_tasks WHERE id=$1', [followUp.id]), []);
  await assert.rejects(asActor(advocateB, "SELECT public.rva_project_task_move($1,'todo','in_progress')",
    [projectTask.id]), denied);
});

test('RLS denies signed-out routes for configuration, calendar, appointments and project tasks', async () => {
  for (const statement of [
    'SELECT id FROM public.scheduling_purposes',
    'SELECT id FROM public.staff_availability_rules',
    'SELECT id FROM public.scheduling_bookings',
    'SELECT booking_id FROM public.scheduling_booking_participants',
    'SELECT id FROM public.scheduling_booking_tasks',
    'SELECT id FROM public.project_tasks',
    "SELECT item_id FROM public.rva_scheduling_calendar(now(),now()+interval '3 days')",
    'SELECT * FROM public.rva_project_task_access()',
  ]) {
    await assert.rejects(asActor(null, statement, [], 'anon'), denied);
  }
});

test('Anonymous Auth sessions cannot see appointments or project task assignments', async () => {
  const {admin, advocateA, justyn, purpose} = fixtures;
  const booking = await appointment(purpose, justyn, advocateA, 'Synthetic Client A', 24);
  const anonymous = {is_anonymous: true};
  const check = (statement, args = []) => asActor(advocateA, statement, args, 'authenticated', anonymous);
  assert.deepEqual(await check('SELECT id FROM public.scheduling_bookings WHERE id=$1', [booking]), []);
  assert.deepEqual(await check('SELECT user_id FROM public.rva_project_task_access()'), []);
  await assert.rejects(check("SELECT public.rva_project_task_create('Unexpected', $1, null)", [admin]), denied);
  await assert.rejects(check("SELECT item_id FROM public.rva_scheduling_calendar(now(),now()+interval '3 days')"), denied);
});

test('All three seeded purposes produce scoped calendar, participant, notification and follow-up records atomically', async () => {
  const {admin, advocateA, justyn} = fixtures;
  const {starts, ends, due_date: dueDate} = await first(`WITH fixture_day AS (
    SELECT (now() AT TIME ZONE 'America/Chicago')::date + 2 AS day
  )
  SELECT (day + time '09:00') AT TIME ZONE 'America/Chicago' AS starts,
    (day + time '15:00') AT TIME ZONE 'America/Chicago' AS ends, day::text AS due_date
  FROM fixture_day`);
  await query(`INSERT INTO public.staff_availability_exceptions(user_id,starts_at,ends_at,exception_type)
    VALUES($1,$2,$3,'available')`, [justyn, starts, ends]);

  const list = async () => (await asActor(advocateA, 'SELECT public.rva_scheduling_list_purposes() AS purposes'))[0].purposes;
  const purposes = await list();
  const records = [
    {key: 'three_way_call', participants: ['advocate', 'client', 'host'], assignees: [advocateA, justyn], answers: {goal: 'Synthetic goal'}},
    {key: 'meet_and_greet', participants: ['client', 'host'], assignees: [advocateA], answers: {}},
    {key: 'consultation', participants: ['client', 'host'], assignees: [justyn], answers: {goal: 'Synthetic preparation'}},
  ];
  const bookingStatement = 'SELECT public.rva_scheduling_book($1,$2,$3,$4) AS confirmation';
  const counts = () => first(`SELECT
    (SELECT count(*)::int FROM public.scheduling_bookings) AS bookings,
    (SELECT count(*)::int FROM public.scheduling_booking_participants) AS participants,
    (SELECT count(*)::int FROM public.scheduling_booking_tasks) AS tasks,
    (SELECT count(*)::int FROM public.member_notifications WHERE source_type='scheduling_booking') AS notifications`);

  for (const expected of records) {
    const purpose = purposes.find((item) => item.purpose_key === expected.key);
    assert.ok(purpose, expected.key + ' visible');
    const [{slots}] = await asActor(advocateA, 'SELECT public.rva_scheduling_list_slots($1,$2,$3,$4) AS slots',
      [purpose.id, starts, ends, justyn]);
    assert.ok(slots.length, expected.key + ' slot');
    const args = [purpose.id, slots[0].host_user_id, slots[0].starts_at, {
      client_name: 'Synthetic Client ' + expected.key,
      client_email: 'synthetic-client@example.invalid',
      answers: expected.answers,
    }];
    const [{confirmation}] = await asActor(advocateA, bookingStatement, args);
    assert.equal(confirmation.status, 'scheduled');
    expected.bookingId = confirmation.id;
    const calendar = await asActor(advocateA,
      'SELECT item_id,status FROM public.rva_scheduling_calendar($1,$2) WHERE item_id=$3',
      [starts, ends, confirmation.id]);
    assert.deepEqual(calendar, [{item_id: confirmation.id, status: 'scheduled'}]);

    const participantRows = await query(`SELECT participant_role FROM public.scheduling_booking_participants
      WHERE booking_id=$1 ORDER BY participant_role`, [confirmation.id]);
    assert.deepEqual(participantRows.rows.map((row) => row.participant_role), expected.participants);
    const taskRows = await query('SELECT assigned_to FROM public.scheduling_booking_tasks WHERE booking_id=$1',
      [confirmation.id]);
    assert.deepEqual(taskRows.rows.map((row) => row.assigned_to).sort(), expected.assignees.toSorted());
    const noticeRows = await query(`SELECT user_id FROM public.member_notifications
      WHERE source_type='scheduling_booking' AND source_id=$1`, [confirmation.id]);
    assert.deepEqual(noticeRows.rows.map((row) => row.user_id).sort(), [advocateA, justyn].sort());

    const beforeRetry = await counts();
    await assert.rejects(asActor(advocateA, bookingStatement, args), {code: '23P01', message: 'SLOT_TAKEN'});
    assert.deepEqual(await counts(), beforeRetry, 'stale retry left no partial records');
  }
  assert.deepEqual(await counts(), {bookings: 3, participants: 7, tasks: 4, notifications: 6});

  const [{id}] = await asActor(admin, "SELECT public.rva_project_task_create('Synthetic project task',$1,$2) AS id",
    [advocateA, dueDate]);
  await asActor(admin, "SELECT public.rva_project_task_move($1,'todo','in_progress')", [id]);
  assert.deepEqual(await asActor(advocateA, 'SELECT title,status,due_date::text FROM public.project_tasks WHERE id=$1', [id]),
    [{title: 'Synthetic project task', status: 'in_progress', due_date: dueDate}]);
  assert.deepEqual(await asActor(advocateA, `SELECT title FROM public.scheduling_booking_tasks
    WHERE booking_id=$1`, [records[0].bookingId]), [{title: 'Follow up after the three-way call'}]);
});

test('Both founders and authorized admin can configure, with host ownership and matching audit actors', async () => {
  const {justyn, elle, admin, deniedAdmin, advocateA, purpose} = fixtures;
  const get = 'SELECT public.rva_scheduling_get_config() AS config';
  const save = 'SELECT public.rva_scheduling_save_config($1,false) AS result';
  const ownWindow = (host) => ({
    host_user_id: host,
    rules: [{day_of_week: 1, start_time: '09:00', end_time: '11:00', time_zone: 'America/Chicago'}],
  });

  for (const founder of [justyn, elle]) {
    const [{config}] = await asActor(founder, get);
    assert.deepEqual(config.hosts.filter((h) => h.can_edit).map((h) => h.user_id), [founder]);
    const [{result}] = await asActor(founder, save, [ownWindow(founder)]);
    assert.equal(result.saved, true);
  }

  const [{config}] = await asActor(admin, get);
  assert.deepEqual(config.hosts.filter((h) => h.can_edit).map((h) => h.user_id).sort(), [justyn, elle].sort());
  const [{result}] = await asActor(admin, save, [{purpose: {id: purpose, title: 'Synthetic Three-way call'}}]);
  assert.deepEqual({saved: result.saved, purposeId: result.purpose_id}, {saved: true, purposeId: purpose});

  await assert.rejects(asActor(justyn, save, [ownWindow(elle)]), denied);
  for (const actor of [advocateA, deniedAdmin]) {
    await assert.rejects(asActor(actor, get), denied);
    await assert.rejects(asActor(actor, save, [ownWindow(justyn)]), denied);
    await assert.rejects(asActor(actor, `SELECT public.rva_scheduling_preview_config($1,now(),now()+interval '1 day')`,
      [ownWindow(justyn)]), denied);
  }
  await assert.rejects(asActor(null, get, [], 'anon'), denied);
  await assert.rejects(asActor(null, save, [ownWindow(justyn)], 'anon'), denied);
  assert.deepEqual(await asActor(advocateA, 'SELECT id FROM public.scheduling_config_audit'), []);
  const {rows} = await query(`SELECT actor_user_id,configuration,operation FROM public.scheduling_config_audit
    WHERE actor_user_id IS NOT NULL ORDER BY occurred_at`);
  assert.deepEqual(rows, [
    {actor_user_id: justyn, configuration: 'staff_availability_rules', operation: 'INSERT'},
    {actor_user_id: elle, configuration: 'staff_availability_rules', operation: 'INSERT'},
    {actor_user_id: admin, configuration: 'scheduling_purposes', operation: 'UPDATE'},
  ]);
});

test('Advocates see only active, bookable purposes, with no raw configuration access', async () => {
  const {advocateA} = fixtures;
  await query(`INSERT INTO public.scheduling_purposes(purpose_key,title,active,duration_minutes,bookable_by)
    VALUES('fixture_admin_only','Synthetic admin only',true,30,ARRAY['admin']),
      ('fixture_deactivated','Synthetic deactivated purpose',false,30,ARRAY['advocate'])`);
  await assert.rejects(asActor(advocateA, 'SELECT id FROM public.scheduling_purposes'), denied);
  const [{purposes}] = await asActor(advocateA, 'SELECT public.rva_scheduling_list_purposes() AS purposes');
  assert.deepEqual(purposes.map((purpose) => purpose.purpose_key).sort(),
    ['consultation', 'meet_and_greet', 'three_way_call']);
  await assert.rejects(asActor(null, 'SELECT public.rva_scheduling_list_purposes()', [], 'anon'), denied);
});
