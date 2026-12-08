const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');
const metadata = require('../../supabase/baselines/2026-09-26/metadata.json');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '')) throw Error('Disposable database required');
if (!['127.0.0.1', 'localhost', '/private/tmp', '/tmp'].includes(process.env.PGHOST)) throw Error('Loopback host required');

const db = new Client();
const query = (sql, params = []) => db.query(sql, params);
const scalar = async (sql, params) => Object.values((await query(sql, params)).rows[0])[0];
let owner, coach, member, otherMember, contact, otherContact, day;

async function asUser(user, sql, params = []) {
  const role = user ? 'authenticated' : 'anon';
  await query('SAVEPOINT habit_actor');
  try {
    await query('SET LOCAL ROLE ' + role);
    await query("SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)", [user || '', role]);
    const result = await query(sql, params);
    await query('RESET ROLE');
    await query("SELECT set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claim.role','',true)");
    await query('RELEASE SAVEPOINT habit_actor');
    return result;
  } catch (error) {
    await query('ROLLBACK TO SAVEPOINT habit_actor');
    await query('RELEASE SAVEPOINT habit_actor');
    throw error;
  }
}

async function user(label) {
  const id = randomUUID();
  await query('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())', [id, `${label}-${id}@example.invalid`]);
  return id;
}

async function activeMember(uid) {
  const id = await scalar('SELECT contact_id FROM public.profiles WHERE user_id=$1', [uid]);
  const code = 'habit-' + randomUUID();
  await query("INSERT INTO public.program_catalog(program_code,name,program_type) VALUES($1,'Synthetic habit program','membership')", [code]);
  await query("INSERT INTO public.journey_definitions(journey_key,name,audience) VALUES($1,'Synthetic habit journey','client')", [code]);
  const journey = await scalar('INSERT INTO public.contact_journeys(contact_id,journey_key) VALUES($1,$2) RETURNING id', [id, code]);
  const activation = await scalar("INSERT INTO public.journey_enrollment_activations(contact_id,journey_id,program_code,program_name,amount_cents,created_by) VALUES($1,$2,$3,'Synthetic habit program',100,$4) RETURNING id", [id, journey, code, owner]);
  await query('UPDATE public.client_access SET user_id=$1,needs_onboarding_claim=false WHERE contact_id=$2', [uid, id]);
  await query("UPDATE public.journey_enrollment_activations SET agreement_status='waived' WHERE id=$1", [activation]);
  await query("INSERT INTO public.payment_records(contact_id,activation_id,amount_cents,payment_method,recorded_by) VALUES($1,$2,100,'cash',$3)", [id, activation, owner]);
  assert.equal((await asUser(uid, 'SELECT public.member_paid_access_allowed() AS allowed')).rows[0].allowed, true);
  return id;
}

async function actorWrite(user, sql, params) {
  return (await asUser(user, sql, params)).rows[0].id;
}

const assign = (actor, id) => actorWrite(actor,
  "INSERT INTO public.client_habits(contact_id,title,frequency,target_per_period,unit,created_by) VALUES($1,'Walk after lunch','daily',2,'walks',$2) RETURNING id",
  [id, actor]);
const log = (actor, habitId) => actorWrite(actor,
  "SELECT public.check_in_my_habit($1,2,'Synthetic member note',$2) AS id",
  [habitId, day]);
const read = (actor, id) => asUser(actor,
  'SELECT to_jsonb(checkin) AS record FROM public.read_coaching_habit_checkins($1) AS checkin', [id]);
const setPermission = (key, allowed) => query(
  'INSERT INTO public.staff_permission_overrides(user_id,permission_key,allowed,updated_by) VALUES($1,$2,$3,$4) ON CONFLICT(user_id,permission_key) DO UPDATE SET allowed=excluded.allowed',
  [coach, key, allowed, owner]);

before(async () => {
  await db.connect();
  for (const permission of metadata.permission_catalog) {
    const keys = Object.keys(permission);
    await query('INSERT INTO public.staff_permission_catalog(' + keys.join(',') + ') VALUES(' +
      keys.map((_, index) => '$' + (index + 1)).join(',') + ') ON CONFLICT DO NOTHING', Object.values(permission));
  }
  for (const entry of metadata.permission_defaults) {
    await query('INSERT INTO public.staff_role_permission_defaults(role,permission_key,allowed) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
      [entry.role, entry.permission_key, entry.allowed]);
  }
  await query("INSERT INTO public.achievement_catalog(achievement_key,title,description) VALUES('first_checkin','First check-in','Synthetic existing achievement fixture') ON CONFLICT DO NOTHING");
});
after(() => db.end());
beforeEach(async () => {
  await query('BEGIN');
  day = await scalar('SELECT current_date::text');
  owner = await user('owner');
  coach = await user('coach');
  member = await user('member');
  otherMember = await user('other-member');
  await query("INSERT INTO public.staff_access(user_id,role,contact_scope) VALUES($1,'owner','all'),($2,'coach','assigned')", [owner, coach]);
  await query("UPDATE public.staff_access SET onboarding_status='complete' WHERE user_id=$1", [coach]);
  contact = await activeMember(member);
  otherContact = await activeMember(otherMember);
  await query('INSERT INTO public.client_coach_assignments(contact_id,coach_user_id,assigned_by) VALUES($1,$2,$3)', [contact, coach, owner]);
});
afterEach(() => query('ROLLBACK'));

test('assigned coach creates a habit, the member logs it once, and authorized staff read it back', async () => {
  const habitId = await assign(coach, contact);
  const before = await asUser(member, 'SELECT title,today_value::int FROM public.my_habits WHERE id=$1', [habitId]);
  assert.deepEqual(before.rows, [{ title: 'Walk after lunch', today_value: 0 }]);
  const checkinId = await log(member, habitId);
  assert.equal(await log(member, habitId), checkinId);
  const after = await asUser(member, 'SELECT today_value::int FROM public.my_habits WHERE id=$1', [habitId]);
  assert.deepEqual(after.rows, [{ today_value: 2 }]);
  for (const actor of [coach, owner]) {
    const { rows } = await read(actor, contact);
    assert.deepEqual(rows.map(row => row.record), [{ habit_id: habitId, checkin_date: day, value: 2 }]);
  }
});

test('assigned coach cannot assign or review a habit for an unassigned contact', async () => {
  await assert.rejects(assign(coach, otherContact), /permission|row.level|scope|denied/i);
  const habitId = await assign(owner, otherContact);
  await log(otherMember, habitId);
  await assert.rejects(read(coach, otherContact), /permission|authoriz|scope|denied/i);
  assert.equal((await asUser(coach, 'SELECT id FROM public.habit_checkins WHERE contact_id=$1', [otherContact])).rowCount, 0);
});

for (const permission of ['coaching.view', 'health.private.view']) {
  test(`habit log review requires ${permission}`, async () => {
    const habitId = await assign(owner, contact);
    await log(member, habitId);
    await setPermission(permission, false);
    await assert.rejects(read(coach, contact), /permission|authoriz|scope|denied/i);
    assert.equal((await asUser(coach, 'SELECT id FROM public.habit_checkins WHERE contact_id=$1', [contact])).rowCount, 0);
  });
}

test('only the client with active access can log an assigned habit', async () => {
  const habitId = await assign(owner, contact);
  await assert.rejects(log(otherMember, habitId), /available|permission|access|denied/i);
  await assert.rejects(log(coach, habitId), /available|permission|access|denied/i);
  await query("UPDATE public.client_access SET status='inactive' WHERE contact_id=$1", [contact]);
  await assert.rejects(log(member, habitId), /available|permission|access|denied/i);
  assert.equal((await asUser(member, 'SELECT id FROM public.client_habits WHERE id=$1', [habitId])).rowCount, 0);
  await assert.rejects(read(null, contact), /permission|authoriz|scope|denied/i);
});

test('ending the active coaching assignment removes access even when the CRM contact remains assigned', async () => {
  const habitId = await assign(coach, contact);
  await log(member, habitId);
  await query('UPDATE public.contacts SET assigned_to=$1 WHERE id=$2', [coach, contact]);
  await query("UPDATE public.client_coach_assignments SET status='inactive',ended_at=now() WHERE coach_user_id=$1 AND contact_id=$2", [coach, contact]);
  await assert.rejects(read(coach, contact), /permission|authoriz|scope|denied/i);
  await assert.rejects(assign(coach, contact), /permission|row.level|scope|denied/i);
});

test('client Home check-in persists once and the client and assigned coach read back the same value', async () => {
  await query("INSERT INTO public.contact_tags (contact_id, tag) VALUES ($1, 'client'), ($2, 'client')", [contact, otherContact]);
  const habitId = await assign(coach, contact);
  const snapshot = async actor => (await asUser(actor,
    'SELECT id, title, value::int FROM public.get_my_client_migration_habits($1)', [day])).rows;
  const checkInToday = actor => asUser(actor, 'SELECT public.check_in_my_client_migration_habit($1,$2)', [habitId, day]);

  assert.deepEqual(await snapshot(member), [{ id: habitId, title: 'Walk after lunch', value: null }]);
  assert.deepEqual(await snapshot(otherMember), []);
  await checkInToday(otherMember);
  assert.equal(await scalar('SELECT count(*)::int FROM public.habit_checkins WHERE habit_id=$1', [habitId]), 0);

  await checkInToday(member);
  await checkInToday(member);
  assert.deepEqual(await snapshot(member), [{ id: habitId, title: 'Walk after lunch', value: 2 }]);
  assert.deepEqual((await read(coach, contact)).rows.map(row => row.record),
    [{ habit_id: habitId, checkin_date: day, value: 2 }]);
  assert.equal(await scalar('SELECT count(*)::int FROM public.habit_checkins WHERE habit_id=$1', [habitId]), 1);
  assert.deepEqual(await snapshot(otherMember), []);
});
