const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { after, before, test } = require('node:test');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '')) {
  throw Error('Run npm run test:backend against the disposable database.');
}
const db = new Client();
const query = (sql, params = []) => db.query(sql, params);
const fixtures = {};
const start = '2030-01-07T15:00:00Z';
const until = '2030-01-08T00:00:00Z';

async function asUser(userId, sql, params = [], role = 'authenticated', anonymous = false) {
  await query('BEGIN');
  try {
    await query(role === 'authenticated' ? 'SET LOCAL ROLE authenticated' : 'SET LOCAL ROLE anon');
    const claims = JSON.stringify({ sub: userId, role, is_anonymous: anonymous });
    await query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)", [userId || '', claims]);
    const result = await query(sql, params);
    await query('COMMIT');
    return result.rows;
  } catch (error) {
    await query('ROLLBACK');
    throw error;
  }
}

async function actor(name, kind) {
  const id = randomUUID();
  await query('insert into auth.users (id,email) values ($1,$2)', [id, name + '@example.invalid']);
  if (kind === 'advocate') {
    await query('insert into public.scheduling_advocates (user_id,display_name) values ($1,$2)', [id, name]);
  }
  if (kind === 'founder' || kind === 'admin') {
    await query('insert into public.staff_access (user_id,display_name,role) values ($1,$2,$3)', [id, name, kind === 'founder' ? 'owner' : 'admin']);
  }
  if (kind === 'founder') {
    await query("insert into public.scheduling_hosts (user_id,host_type,time_zone) values ($1,'founder','America/Chicago')", [id]);
  }
  return id;
}

async function makeBooking(host, advocate, clientName, hoursAfterStart) {
  const id = randomUUID();
  const bookingStart = new Date(Date.parse(start) + hoursAfterStart * 3600000);
  const bookingEnd = new Date(bookingStart.getTime() + 30 * 60000);
  await query(`insert into public.scheduling_bookings
    (id,purpose_id,purpose_title,host_user_id,host_name,advocate_user_id,starts_at,ends_at,occupied_start,occupied_end,time_zone,client_name,client_email,meeting_url,notes,answers)
    values ($1,$2,'Three-way call',$3,'Preview Host',$4,$5,$6,$5,$6,'America/Chicago',$7,
      'client@example.invalid','https://meet.example.invalid/synthetic','private fixture note','{"fixture":"private answer"}')`,
    [id, fixtures.purpose, host, advocate, bookingStart, bookingEnd, clientName]);
  return id;
}

before(async () => {
  await db.connect();
  fixtures.justyn = await actor('preview-justyn', 'founder');
  fixtures.elle = await actor('preview-elle', 'founder');
  fixtures.admin = await actor('preview-admin', 'admin');
  fixtures.first = await actor('preview-advocate-a', 'advocate');
  fixtures.second = await actor('preview-advocate-b', 'advocate');
  fixtures.outsider = await actor('outside-account');
  await query(`insert into public.staff_permission_catalog(permission_key,category,label,description)
    values ('staff.manage','Staff','Manage staff','Local test fixture') on conflict (permission_key) do nothing`);
  await query(`insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
    values ($1,'staff.manage',true,$1)`, [fixtures.admin]);
  fixtures.purpose = (await query(`insert into public.scheduling_purposes (purpose_key,title,duration_minutes)
    values ('r12_calendar_fixture','Three-way call',30) returning id`)).rows[0].id;
  fixtures.ownBooking = await makeBooking(fixtures.justyn, fixtures.first, 'Own client', 0);
  fixtures.participantBooking = await makeBooking(fixtures.elle, fixtures.second, 'Participating client', 1);
  fixtures.otherBooking = await makeBooking(fixtures.elle, fixtures.second, 'Other client', 2);
  await query(`insert into public.scheduling_booking_participants (booking_id,participant_role,user_id,display_name)
    values ($1,'client',$2,'Preview Participant')`, [fixtures.participantBooking, fixtures.first]);
});
after(() => db.end());

const calendar = user => asUser(user,
  'select * from public.rva_scheduling_calendar($1,$2)', [start, until]);

test('calendar permits owned and participant appointments while hiding unrelated appointments and private fields', async () => {
  const ownAndParticipant = await calendar(fixtures.first);
  assert.deepEqual(ownAndParticipant.map(row => row.item_id), [fixtures.ownBooking, fixtures.participantBooking]);
  assert(ownAndParticipant.every(row => row.can_manage === false));
  assert(ownAndParticipant.every(row => !('client_email' in row) && !('notes' in row) && !('answers' in row)));
  assert.deepEqual((await calendar(fixtures.second)).map(row => row.item_id), [fixtures.participantBooking, fixtures.otherBooking]);
  assert.deepEqual(await calendar(fixtures.outsider), []);
  assert.deepEqual((await calendar(fixtures.justyn)).map(row => [row.item_id, row.can_manage]), [[fixtures.ownBooking, true]]);
  assert.equal((await calendar(fixtures.admin)).length, 3);
  await assert.rejects(asUser(null, 'select * from public.rva_scheduling_calendar($1,$2)', [start, until], 'anon'), { code: '42501' });
  await assert.rejects(asUser(fixtures.first, 'select * from public.rva_scheduling_calendar($1,$2)', [start, until], 'authenticated', true), { code: '42501' });
});

test('appointment status changes require authorized admin or booked host and the expected old status', async () => {
  const change = (user, id, status) => asUser(user,
    "select public.rva_scheduling_update_status($1,'scheduled',$2,null)", [id, status]);
  await assert.rejects(change(fixtures.first, fixtures.ownBooking, 'cancelled'), { code: '42501' });
  await assert.rejects(change(fixtures.justyn, fixtures.otherBooking, 'cancelled'), { code: '42501' });
  await change(fixtures.justyn, fixtures.ownBooking, 'completed');
  await assert.rejects(change(fixtures.justyn, fixtures.ownBooking, 'cancelled'), { code: '42501' });
  await change(fixtures.admin, fixtures.otherBooking, 'no_show');
  assert.equal((await calendar(fixtures.first))[0].status, 'completed');
  assert.equal((await calendar(fixtures.second))[1].status, 'no_show');
});

test('project assignment appears to its assignee alongside only that user’s booking follow-ups', async () => {
  const create = (user, assignee) => asUser(user,
    "select public.rva_project_task_create('Confirm program plan',$1,'2030-01-08') as id", [assignee]);
  const people = user => asUser(user, 'select * from public.rva_project_task_access()');
  const ownProjects = user => asUser(user, 'select id,title,status,due_date::text from public.project_tasks');
  const ownFollowUps = user => asUser(user, 'select id,title from public.scheduling_booking_tasks');
  assert.deepEqual((await people(fixtures.first)).map(row => row.user_id), [fixtures.first]);
  assert((await people(fixtures.admin)).some(row => row.user_id === fixtures.first));
  assert.deepEqual(await people(fixtures.outsider), []);
  await assert.rejects(create(fixtures.first, fixtures.second), { code: '42501' });
  const [{ id }] = await create(fixtures.admin, fixtures.first);
  const followUp = (await query(`insert into public.scheduling_booking_tasks (booking_id,assigned_to,title,due_at)
    values ($1,$2,'Prepare three-way call',$3) returning id`, [fixtures.ownBooking, fixtures.first, until])).rows[0].id;
  assert.deepEqual(await ownProjects(fixtures.first), [
    { id, title: 'Confirm program plan', status: 'todo', due_date: '2030-01-08' }
  ]);
  assert.deepEqual(await ownFollowUps(fixtures.first), [{ id: followUp, title: 'Prepare three-way call' }]);
  assert.deepEqual(await ownProjects(fixtures.second), []);
  assert.deepEqual(await ownFollowUps(fixtures.second), []);
  const move = (user, expected, status) => asUser(user, 'select public.rva_project_task_move($1,$2,$3)', [id, expected, status]);
  await assert.rejects(move(fixtures.second, 'todo', 'done'), { code: '42501' });
  await assert.rejects(asUser(fixtures.first, "update public.project_tasks set assigned_to = $1 where id = $2", [fixtures.second, id]), { code: '42501' });
  await move(fixtures.first, 'todo', 'in_progress');
  await assert.rejects(move(fixtures.first, 'todo', 'done'), { code: '42501' });
  await move(fixtures.first, 'in_progress', 'done');
  assert.equal((await ownProjects(fixtures.first))[0].status, 'done');
  await assert.rejects(asUser(null, 'select * from public.project_tasks', [], 'anon'), { code: '42501' });
  assert.deepEqual(await asUser(fixtures.first, 'select * from public.project_tasks', [], 'authenticated', true), []);
});
