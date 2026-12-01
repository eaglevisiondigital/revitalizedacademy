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
  await query('SAVEPOINT portal_actor');
  try {
    await query(role === 'authenticated' ? 'SET LOCAL ROLE authenticated' : 'SET LOCAL ROLE anon');
    const claims = JSON.stringify({ sub: userId, role, is_anonymous: anonymous });
    await query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true), set_config('request.jwt.claim.role',$3,true)", [userId || '', claims, role]);
    const result = await query(sql, params);
    await query('RESET ROLE');
    await query("select set_config('request.jwt.claim.sub','',true), set_config('request.jwt.claims','',true), set_config('request.jwt.claim.role','',true)");
    await query('RELEASE SAVEPOINT portal_actor');
    return result.rows;
  } catch (error) {
    await query('ROLLBACK TO SAVEPOINT portal_actor');
    await query('RELEASE SAVEPOINT portal_actor');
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
  await query('BEGIN');
  fixtures.justyn = await actor('preview-justyn', 'founder');
  fixtures.elle = await actor('preview-elle', 'founder');
  fixtures.admin = await actor('preview-admin', 'admin');
  fixtures.first = await actor('preview-advocate-a', 'advocate');
  fixtures.second = await actor('preview-advocate-b', 'advocate');
  fixtures.outsider = await actor('outside-account');
  await query(`insert into public.staff_permission_catalog(permission_key,category,label,description)
    values ('staff.manage','Staff','Manage staff','Local test fixture') on conflict (permission_key) do nothing`);
  await query(`insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
    values ($1,'staff.manage',true,$1),($2,'staff.manage',false,$1),($3,'staff.manage',false,$1)`,
    [fixtures.admin, fixtures.justyn, fixtures.elle]);
  fixtures.purpose = (await query(`insert into public.scheduling_purposes (purpose_key,title,duration_minutes)
    values ($1,'Three-way call',30) returning id`, ['r12_calendar_' + randomUUID().replaceAll('-', '')])).rows[0].id;
  fixtures.ownBooking = await makeBooking(fixtures.justyn, fixtures.first, 'Own client', 0);
  fixtures.participantBooking = await makeBooking(fixtures.elle, fixtures.second, 'Participating client', 1);
  fixtures.otherBooking = await makeBooking(fixtures.elle, fixtures.second, 'Other client', 2);
  await query(`insert into public.scheduling_booking_participants (booking_id,participant_role,user_id,display_name)
    values ($1,'client',$2,'Preview Participant')`, [fixtures.participantBooking, fixtures.first]);
});
after(async () => {
  try {
    await query('ROLLBACK');
  } finally {
    await db.end();
  }
});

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

test('managed Health Advocate directory uses approved membership with a scoped display name and no registry dependency', async () => {
  const canonical = await actor('preview-approved-canonical');
  const revoked = await actor('preview-revoked-canonical', 'advocate');
  await query(`create table private.affiliate_memberships (
    user_id uuid primary key references auth.users(id), contact_id uuid references public.contacts(id), active boolean
  )`);
  await query(`create function private.affiliate_current_authority(p_user_id uuid) returns boolean
    language sql stable security definer set search_path = pg_catalog as $$
      select exists (select 1 from private.affiliate_memberships a where a.user_id = p_user_id and a.active)
    $$`);
  await query(`create function private.affiliate_require_subject() returns uuid
    language plpgsql stable security definer set search_path = pg_catalog as $$
    begin
      if not private.affiliate_current_authority(auth.uid()) then
        raise exception using errcode = '42501', message = 'Synthetic membership is unavailable.';
      end if;
      return auth.uid();
    end;
    $$`);
  for (const [id, name, active] of [[canonical, 'Approved Advocate', true], [revoked, 'Revoked Advocate', false]]) {
    const contact = (await query(`insert into public.contacts (first_name,last_name,email)
      values ('Private','Contact',$1) returning id`, [id + '@example.invalid'])).rows[0].id;
    await query('insert into private.affiliate_memberships values ($1,$2,$3)', [id, contact, active]);
    await query(`insert into public.referral_profiles (contact_id,user_id,referral_code,display_name)
      values ($1,$2,$3,$4)`, [contact, id, id.replaceAll('-', ''), name]);
  }

  const people = user => asUser(user, 'select * from public.rva_project_task_access()');
  assert.deepEqual(await people(canonical), [{ user_id: canonical, display_name: 'Approved Advocate', is_self: true }]);
  assert.deepEqual(await people(revoked), []);
  assert.deepEqual(await people(fixtures.first), []);
  const managerChoices = await people(fixtures.admin);
  assert.deepEqual(managerChoices.find(row => row.user_id === canonical), {
    user_id: canonical, display_name: 'Approved Advocate', is_self: false
  });
  assert(!managerChoices.some(row => row.user_id === revoked || row.user_id === fixtures.first));
  assert.equal((await asUser(canonical, "select public.rva_project_task_create('My approved assignment',$1,null) as id", [canonical])).length, 1);
  assert.equal((await asUser(fixtures.admin, "select public.rva_project_task_create('Managed assignment',$1,null) as id", [canonical])).length, 1);
  await assert.rejects(asUser(fixtures.admin, "select public.rva_project_task_create('Unavailable assignment',$1,null)", [revoked]), { code: '42501' });
  await assert.rejects(asUser(canonical, 'select * from private.project_task_advocates($1,true)', [canonical]), { code: '42501' });
});
