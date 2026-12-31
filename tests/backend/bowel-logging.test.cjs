'use strict';

const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Client } = require('pg');
const metadata = require('../../supabase/baselines/2026-09-26/metadata.json');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Disposable loopback database required');
}

const db = new Client();
const query = (sql, params) => db.query(sql, params);
const owner = randomUUID(), coach = randomUUID(), member = randomUUID(), other = randomUUID();
let contact, otherContact;

// Exercise the same claims, privileges and RLS as PostgREST, including the
// failure paths. A rejected call must not abort the enclosing test.
async function asUser(uid, sql, params) {
  const role = uid ? 'authenticated' : 'anon';
  await query('SAVEPOINT actor');
  try {
    await query('SET LOCAL ROLE ' + role);
    await query("SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)", [uid || '', role]);
    const result = await query(sql, params);
    await query('RESET ROLE');
    await query("SELECT set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claim.role','',true)");
    return result.rows;
  } catch (error) {
    await query('ROLLBACK TO actor');
    throw error;
  } finally {
    await query('RELEASE SAVEPOINT actor');
  }
}

async function paidMember(uid) {
  // Synthetic diary fixture. Let the real enrollment and lifecycle triggers
  // populate membership and paid access, without replacing eligibility checks.
  const contactId = (await query('SELECT contact_id FROM public.profiles WHERE user_id=$1', [uid])).rows[0].contact_id;
  const code = 'bowel-' + uid;
  await query("INSERT INTO public.program_catalog(program_code,name,program_type) VALUES($1,'TEST diary','membership')", [code]);
  await query("INSERT INTO public.journey_definitions(journey_key,name,audience) VALUES($1,'TEST diary','client')", [code]);
  const journey = await query('INSERT INTO public.contact_journeys(contact_id,journey_key) VALUES($1,$2) RETURNING id', [contactId, code]);
  const activation = await query(`INSERT INTO public.journey_enrollment_activations
    (contact_id,journey_id,program_code,program_name,amount_cents,created_by)
    VALUES($1,$2,$3,'TEST diary',100,$4) RETURNING id`, [contactId, journey.rows[0].id, code, owner]);
  const id = activation.rows[0].id;
  await query('UPDATE public.client_access SET user_id=$1,needs_onboarding_claim=false WHERE contact_id=$2', [uid, contactId]);
  await query("UPDATE public.journey_enrollment_activations SET agreement_status='waived' WHERE id=$1", [id]);
  await query(`INSERT INTO public.payment_records(contact_id,activation_id,amount_cents,payment_method,recorded_by)
    VALUES($1,$2,100,'cash',$3)`, [contactId, id, owner]);
  return contactId;
}

before(async () => {
  await db.connect();
  const directory = join(__dirname, '../../supabase/environment-migrations/member-app');
  const files = readdirSync(directory).filter(file => file.endsWith('_bowel_logging.sql'));
  assert.equal(files.length, 1);
  // The recovered diary predates the TEST helper returning the access row.
  // Adapt its actual paid-member lookup only for this disposable database.
  await query(`CREATE FUNCTION private.client_nutrition_membership() RETURNS public.client_access
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
      SELECT ca FROM public.client_access ca
      JOIN private.current_member_access() access USING (contact_id, membership_id)
      WHERE ca.user_id = auth.uid()
    $$;
    REVOKE ALL ON FUNCTION private.client_nutrition_membership() FROM PUBLIC, anon, authenticated`);
  await query(readFileSync(join(directory, files[0]), 'utf8'));
  await query(readFileSync(join(directory, '20261226144224_member_detox_markers.sql'), 'utf8'));

  await query(`INSERT INTO public.staff_permission_catalog
    SELECT * FROM jsonb_populate_recordset(NULL::public.staff_permission_catalog,$1) ON CONFLICT DO NOTHING`,
  [JSON.stringify(metadata.permission_catalog)]);
  await query(`INSERT INTO public.staff_role_permission_defaults
    SELECT * FROM jsonb_populate_recordset(NULL::public.staff_role_permission_defaults,$1) ON CONFLICT DO NOTHING`,
  [JSON.stringify(metadata.permission_defaults)]);
  for (const [label, id] of Object.entries({ owner, coach, member, other })) {
    await query('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())', [id, `test-${label}-${id}@example.invalid`]);
  }
  await query("INSERT INTO public.staff_access(user_id,role,contact_scope) VALUES($1,'owner','all'),($2,'coach','assigned')", [owner, coach]);
  await query("UPDATE public.staff_access SET onboarding_status='complete' WHERE user_id=$1", [coach]);
  contact = await paidMember(member);
  otherContact = await paidMember(other);
  await query('INSERT INTO public.client_coach_assignments(contact_id,coach_user_id,assigned_by) VALUES($1,$2,$3)', [contact, coach, owner]);
});
after(() => db.end());
beforeEach(() => query('BEGIN'));
afterEach(() => query('ROLLBACK'));

const date = '2024-03-01';
const denied = { code: '42501' };
const rpc = async (uid, sql, params) => (await asUser(uid, 'SELECT public.' + sql + ' AS result', params))[0].result;
const day = (uid = member, when = date) => rpc(uid, 'get_my_bowel_day($1)', [when]);
const save = (uid, { id = null, when = date, time = '09:10', type = null, note = null } = {}) =>
  rpc(uid, 'save_my_bowel_entry($1,$2,$3,$4,$5)', [id, when, time, type, note]);
const remove = (uid, id) => rpc(uid, 'delete_my_bowel_entry($1)', [id]);
const review = (uid, target = contact, when = date) => rpc(uid, 'coach_get_bowel_day($1,$2)', [target, when]);
const visible = uid => asUser(uid, 'SELECT id FROM public.bowel_entries');

test('daily history reflects a quick save, an edit across midnight, and deletion', async () => {
  await query("SET LOCAL TIME ZONE 'Pacific/Kiritimati'");
  const empty = { items: [], count_7: 0, count_30: 0 };
  assert.deepEqual(await day(), empty);
  const id = await rpc(member, 'save_my_bowel_entry(null,$1,$2)', [date, '00:01']);
  assert.equal((await query(`SELECT 1 FROM public.bowel_entries e
    JOIN public.client_access a USING (contact_id,membership_id)
    WHERE e.id=$1 AND e.created_by=$2 AND a.user_id=$2 AND e.contact_id=$3`, [id, member, contact])).rowCount, 1);
  assert.deepEqual(await day(), {
    items: [{ id, log_date: date, log_time: '00:01:00', bristol_type: null, note: null }],
    count_7: 1, count_30: 1
  });
  const when = '2024-02-29';
  assert.equal(await save(member, { id, when, time: '23:59', type: 4, note: 'TEST edit' }), id);
  assert.deepEqual(await day(), { ...empty, count_7: 1, count_30: 1 });
  assert.deepEqual((await day(member, when)).items, [
    { id, log_date: when, log_time: '23:59:00', bristol_type: 4, note: 'TEST edit' }
  ]);
  assert.equal(await remove(member, id), true);
  assert.equal(await remove(member, id), false);
  await assert.rejects(save(member, { id }), denied);
  assert.deepEqual(await day(), empty);
  assert.deepEqual(await day(member, when), empty);
});

test('7- and 30-day counts include both endpoints and multiple entries on one date', async () => {
  for (const when of ['2024-01-31', '2024-02-01', '2024-02-23', '2024-02-24', date, date, '2024-03-02']) {
    await save(member, { when });
  }
  await save(other);
  const result = await day();
  assert.equal(result.items.length, 2);
  assert.equal(result.count_7, 3);
  assert.equal(result.count_30, 5);
  assert.equal((await day(other)).count_30, 1);
});

test('all seven Bristol types are accepted and invalid edits preserve the original', async () => {
  const id = await save(member);
  for (let type = 1; type <= 7; type++) {
    await save(member, { id, type, note: 'a'.repeat(1000) });
    assert.equal((await day()).items[0].bristol_type, type);
  }
  const original = await day();
  for (const invalid of [
    { type: 0 }, { type: 8 }, { note: 'a'.repeat(1001) }, { when: null },
    { time: null }, { time: '24:00' }, { when: 'infinity' }, { when: '-infinity' }
  ]) {
    await assert.rejects(save(member, { id, ...invalid }), { code: '22023' });
  }
  assert.deepEqual(await day(), original);
  for (const invalid of [null, 'infinity']) {
    await assert.rejects(day(member, invalid), { code: '22023' });
    await assert.rejects(review(coach, contact, invalid), { code: '22023' });
  }
});

test('another paid member cannot read, overwrite, or delete by ID', async () => {
  const id = await save(member, { note: 'TEST own row' });
  assert.deepEqual(await visible(member), [{ id }]);
  assert.deepEqual(await visible(other), []);
  assert.deepEqual(await day(other), { items: [], count_7: 0, count_30: 0 });
  await assert.rejects(review(other), denied);
  await assert.rejects(save(other, { id, type: 1 }), denied);
  assert.equal(await remove(other, id), false);
  assert.equal((await day()).items[0].note, 'TEST own row');
});

test('assigned coach reads just the requested day and cannot write through any member RPC', async () => {
  const id = await save(member, { note: 'TEST review', type: 3 });
  const earlier = await save(member, { when: '2024-02-29' });
  await save(other);
  assert.deepEqual((await review(coach)).items, (await day()).items);
  assert.deepEqual((await visible(coach)).map(row => row.id).sort(), [id, earlier].sort());
  await assert.rejects(review(coach, otherContact), denied);
  await assert.rejects(save(coach), denied);
  await assert.rejects(save(coach, { id, type: 7 }), denied);
  await assert.rejects(remove(coach, id), denied);
  assert.equal((await day()).items[0].note, 'TEST review');
});

test('a coach with a personal diary cannot mix client rows into their own history or edit them', async () => {
  await paidMember(coach);
  const clientId = await save(member, { note: 'TEST client' });
  const ownId = await save(coach, { note: 'TEST personal' });
  const personal = await day(coach);
  assert.deepEqual(personal.items.map(row => row.id), [ownId]);
  assert.equal(personal.count_30, 1);
  assert.deepEqual((await review(coach)).items.map(row => row.id), [clientId]);
  await assert.rejects(save(coach, { id: clientId }), denied);
  assert.equal(await remove(coach, clientId), false);
});

test('direct table writes are denied even with health management permission', async () => {
  const id = await save(member);
  for (const uid of [coach, other, member]) {
    await assert.rejects(asUser(uid, "INSERT INTO public.bowel_entries(contact_id,log_date,log_time) VALUES($1,$2,'09:10')", [contact, date]), denied);
    await assert.rejects(asUser(uid, "UPDATE public.bowel_entries SET note='changed' WHERE id=$1", [id]), denied);
    await assert.rejects(asUser(uid, 'DELETE FROM public.bowel_entries WHERE id=$1', [id]), denied);
  }
});

test('CRM ownership or unrestricted staff scope cannot replace an active coaching assignment', async () => {
  await save(member);
  await query('UPDATE public.contacts SET assigned_to=$1 WHERE id=$2', [coach, contact]);
  await query("UPDATE public.client_coach_assignments SET status='inactive',ended_at=now() WHERE coach_user_id=$1", [coach]);
  for (const uid of [coach, owner]) {
    assert.deepEqual(await visible(uid), []);
    await assert.rejects(review(uid), denied);
  }
});

for (const permission of ['health.private.view', 'crm.view', 'coaching.view']) {
  test(`revoking ${permission} blocks an assigned coach at both RPC and RLS`, async () => {
    await save(member);
    await query('INSERT INTO public.staff_permission_overrides(user_id,permission_key,allowed,updated_by) VALUES($1,$2,false,$3)',
      [coach, permission, owner]);
    await assert.rejects(review(coach), denied);
    assert.deepEqual(await visible(coach), []);
  });
}

test('inactive coach loses private access immediately', async () => {
  await save(member);
  await query("UPDATE public.staff_access SET status='inactive' WHERE user_id=$1", [coach]);
  await assert.rejects(review(coach), denied);
  assert.deepEqual(await visible(coach), []);
});

test('coach review excludes known minors and dependents with unknown age', async () => {
  await save(member);
  const updated = await query(`UPDATE public.household_members SET date_of_birth=current_date - interval '12 years'
    WHERE contact_id=$1 AND status='active'`, [contact]);
  assert.equal(updated.rowCount, 1);
  await assert.rejects(review(coach), denied);
  assert.deepEqual(await visible(coach), []);
  await query(`UPDATE public.households SET household_type='family'
    WHERE id=(SELECT household_id FROM public.client_access WHERE contact_id=$1)`, [contact]);
  await query(`UPDATE public.household_members SET relationship_type='dependent',date_of_birth=NULL
    WHERE contact_id=$1 AND status='active'`, [contact]);
  await assert.rejects(review(coach), denied);
  assert.deepEqual(await visible(coach), []);
});

test('a diary denial blocks logging even with an active paid membership', async () => {
  const id = await save(member);
  await query(`CREATE OR REPLACE FUNCTION private.client_nutrition_membership()
    RETURNS public.client_access LANGUAGE plpgsql STABLE SET search_path = '' AS $$
    BEGIN RAISE insufficient_privilege; END; $$`);
  assert.equal(await rpc(member, 'member_paid_access_allowed()'), true);
  await assert.rejects(day(), denied);
  await assert.rejects(save(member), denied);
  await assert.rejects(remove(member, id), denied);
  assert.deepEqual(await visible(member), []);
  // A denied member lookup must not break a separate coach identity.
  assert.deepEqual(await visible(coach), [{ id }]);
});

for (const state of ["status='payment_suspended'", "status='inactive'", 'needs_onboarding_claim=true']) {
  test(`member access with ${state} rejects reads and writes and hides existing rows`, async () => {
    const id = await save(member);
    await query(`UPDATE public.client_access SET ${state} WHERE user_id=$1`, [member]);
    assert.deepEqual(await visible(member), []);
    assert.deepEqual(await visible(coach), []);
    await assert.rejects(review(coach), denied);
    await assert.rejects(day(), denied);
    await assert.rejects(save(member), denied);
    await assert.rejects(save(member, { id }), denied);
    await assert.rejects(remove(member, id), denied);
  });
}

test('anonymous cannot use the table or any RPC', async () => {
  const id = await save(member);
  await assert.rejects(visible(null), denied);
  await assert.rejects(day(null), denied);
  await assert.rejects(review(null), denied);
  await assert.rejects(save(null), denied);
  await assert.rejects(remove(null, id), denied);
});

const markers = (uid, when = date) => rpc(uid, 'get_my_detox_markers($1)', [when]);
const urine = uid => rpc(uid, "save_my_detox_marker($1,'04:10','urine',1,2,null,null,'TEST urine')", [date]);
const stool = uid => rpc(uid, "save_my_detox_marker($1,'07:00','bowel',3,null,4,1,'TEST bowel')", [date]);
const removeUrine = (uid, id) => rpc(uid, 'delete_my_urination($1)', [id]);
const answers = { colon:'AAAAAAAA', kidneys:'AAAAAA', liver:'BBBBBBB', lymph:'AAAAAAA', brain:'AAAAAAA', men:'BBBB', lungs:'CCCC' };
const submitCheckin = (uid, values = answers) => rpc(uid, 'save_my_detox_checkin($1,$2)', [date, values]);

test('Detox combines existing bowel history and new private events, scoped to the diary member', async () => {
  const old = await save(member, { when: '2024-02-29', note: 'Historical note' });
  await save(member, { when: '2023-01-01' });
  await save(member, { when: '2022-12-31' });
  await save(member, { when: '2024-03-02' });
  const bowelId = await stool(member);
  const urineId = await urine(member);
  await submitCheckin(member);
  const history = await markers(member);
  assert.deepEqual(history.items.map(row => row.id), [bowelId, urineId]);
  assert.equal(history.items[0].duration, 1);
  assert.equal(history.items[1].color, 2);
  assert.deepEqual(history.counts, [
    { log_date:'2023-01-01', bowel:1, urine:0 },
    { log_date:'2024-02-29', bowel:1, urine:0 },
    { log_date:date, bowel:1, urine:1 },
  ]);
  assert.deepEqual(history.checkin, { date, answers });
  assert.equal((await markers(member, '2024-02-29')).checkin, null);
  assert.ok(!JSON.stringify(history).includes('Historical note'));
  assert.deepEqual((await day(member, '2024-02-29')).items.map(row => row.id), [old]);
  assert.deepEqual((await day()).items.map(row => row.id), [bowelId]);
  assert.deepEqual(await review(coach), { items:(await day()).items });
  assert.equal((await review(coach)).items[0].duration, undefined);
  assert.deepEqual(await markers(other), { date, items:[], counts:[], checkin:null });
  assert.equal(await removeUrine(other, urineId), false);
  assert.equal(await remove(other, bowelId), false);
  assert.deepEqual(await markers(member), history);
  assert.equal(await removeUrine(member, urineId), true);
  assert.equal(await remove(member, bowelId), true);
  assert.equal((await markers(member)).items.length, 0);
  assert.equal((await query('SELECT 1 FROM private.detox_bowel_details WHERE bowel_id=$1',[bowelId])).rowCount, 0);
});

test('Detox rejects malformed choices and denies direct table reads, anonymous, coach and inactive access', async () => {
  const invalid = { code:'22023' };
  for (const choices of ["'urine',5,1","'urine',1,6","'urine',1,1,4","'bowel',2,null,8,2","'bowel',2,null,3,0","'bogus',1,2"]) {
    await assert.rejects(rpc(member, "save_my_detox_marker($1,'06:45'," + choices + ')', [date]), invalid);
  }
  for (const bad of [{...answers,extra:'AAAA'},{...answers,men:'XAAA'},{...answers,women:'AAAA'},{...answers,lungs:null},{...answers,colon:'A'}]) {
    await assert.rejects(submitCheckin(member, bad), invalid);
  }
  const id = await urine(member);
  for (const table of ['detox_bowel_details','urination_entries','detox_checkins']) {
    await assert.rejects(asUser(member, 'SELECT * FROM private.' + table), denied);
  }
  await query("UPDATE public.client_access SET status='inactive' WHERE user_id=$1", [member]);
  for (const uid of [null, coach, member]) {
    await assert.rejects(markers(uid), denied);
    await assert.rejects(urine(uid), denied);
    await assert.rejects(stool(uid), denied);
    await assert.rejects(submitCheckin(uid), denied);
    await assert.rejects(removeUrine(uid,id), denied);
  }
});
