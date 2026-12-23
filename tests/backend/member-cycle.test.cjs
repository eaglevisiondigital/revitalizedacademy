'use strict';

const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Client } = require('pg');

if (process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE ||
    !/^rva_gate_\d+_\d+$/.test(process.env.PGDATABASE)) throw Error('Disposable loopback database required');

const db = new Client();
const query = (sql, args) => db.query(sql, args);
const [member, partner, other, unknown] = [1, 2, 3, 4].map(i => '68141223-0000-4000-8000-00000000000' + i);
const coach = randomUUID(), owner = randomUUID();
const contacts = new Map();
const denied = { code: '42501' };
const month = '2024-02-01';
const date = '2024-02-29';

before(() => db.connect());
after(() => db.end());
beforeEach(async () => {
  await query('BEGIN');
  await query(readFileSync(join(__dirname, 'member-cycle-fixture.sql'), 'utf8'));
  for (const { user_id, contact_id } of (await query('SELECT user_id, contact_id FROM public.client_access')).rows) {
    contacts.set(user_id, contact_id);
  }
  for (const id of [owner, coach]) {
    await query('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())', [id, id + '@example.invalid']);
  }
  await query("INSERT INTO staff_access(user_id,role,contact_scope) VALUES ($1,'owner','all'),($2,'coach','assigned')", [owner, coach]);
  await query("UPDATE staff_access SET onboarding_status='complete' WHERE user_id=$1", [coach]);
  await query('INSERT INTO client_coach_assignments(contact_id,coach_user_id,assigned_by) VALUES($1,$2,$3)',
    [contacts.get(member), coach, owner]);
});
afterEach(() => query('ROLLBACK'));

async function act(id, sql, args, role = id ? 'authenticated' : 'anon') {
  await query('SAVEPOINT actor');
  try {
    await query('SET LOCAL ROLE ' + role);
    await query("SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)", [id || '', role]);
    const result = await query('SELECT ' + sql + ' AS result', args);
    await query('RESET ROLE');
    await query("SELECT set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claim.role','',true)");
    return result.rows[0]?.result;
  } catch (error) {
    await query('ROLLBACK TO actor');
    throw error;
  } finally {
    await query('RELEASE actor');
  }
}
const available = (user, target = user) => act(user, 'public.my_cycle_available($1)', [contacts.get(target)]);
const read = (user, target = user, start = month) => act(user, 'public.get_my_cycle_month($1,$2)', [contacts.get(target), start]);
const save = (user, target = user, day = date, period = true, ovulation = false) =>
  act(user, 'public.set_my_cycle_day($1,$2,$3,$4)', [contacts.get(target), day, period, ovulation]);

test('a member can log, correct and clear local days, without duplicate or cross-month markers', async () => {
  await query("SET LOCAL TIME ZONE 'Pacific/Kiritimati'");
  assert.equal(await available(member), true);
  assert.deepEqual(await read(member), []);
  for (const day of [date, month, '2024-03-01', date]) assert.equal(await save(member, member, day), true);
  await save(member, member, date, true, true);
  assert.deepEqual(await read(member), [
    { day: month, period: true, ovulation: false }, { day: date, period: true, ovulation: true }
  ]);
  await save(member, member, month, false, false);
  await save(member, member, date, false, true);
  assert.deepEqual(await read(member), [{ day: date, period: false, ovulation: true }]);
  assert.deepEqual(await read(member, member, '2024-03-01'), [{ day: '2024-03-01', period: true, ovulation: false }]);
  for (const day of [null, 'infinity', '-infinity', '10000-01-01']) {
    await assert.rejects(save(member, member, day), { code: '22023' });
    await assert.rejects(read(member, member, day), { code: '22023' });
  }
  await assert.rejects(read(member, member, date), { code: '22023' });
  await assert.rejects(save(member, member, date, null, false), { code: '22023' });
  await assert.rejects(save(member, member, date, false, null), { code: '22023' });
  await save(member, member, date, false, false);
  assert.deepEqual(await read(member), []);
});

test('the member alone can read or change her record, including when her partner has an active membership', async () => {
  await save(member);
  for (const actor of [partner, unknown, coach, owner, other]) {
    assert.equal(await available(actor, member), false);
    await assert.rejects(read(actor, member), denied);
    await assert.rejects(save(actor, member), denied);
    await assert.rejects(save(actor, member, date, false, false), denied);
  }
  for (const actor of [partner, unknown]) {
    assert.equal(await available(actor), false);
    await assert.rejects(read(actor), denied);
    await assert.rejects(save(actor), denied);
  }
  assert.equal(await available(other), true);
  assert.deepEqual(await read(other), []);
  await save(other, other, date, false, true);
  assert.deepEqual(await read(other), [{ day: date, period: false, ovulation: true }]);
  assert.deepEqual(await read(member), [{ day: date, period: true, ovulation: false }]);
});

test('no direct table or service access, even for staff, and restrictive RLS survives a broad read grant', async () => {
  await save(member);
  for (const role of ['anon', 'authenticated', 'service_role']) {
    for (const id of [member, owner, coach]) {
      await assert.rejects(act(id, '(SELECT count(*) FROM private.member_cycle_days)', [], role), denied);
    }
    if (role === 'authenticated') continue;
    await assert.rejects(act(member, 'public.my_cycle_available($1)', [contacts.get(member)], role), denied);
    await assert.rejects(act(member, 'public.get_my_cycle_month($1,$2)', [contacts.get(member), month], role), denied);
    await assert.rejects(act(member, 'public.set_my_cycle_day($1,$2,false,false)', [contacts.get(member), date], role), denied);
  }
  await query(`GRANT SELECT,INSERT,UPDATE,DELETE ON private.member_cycle_days TO authenticated;
    CREATE POLICY broad ON private.member_cycle_days TO authenticated USING (true) WITH CHECK (true)`);
  for (const id of [member, partner, coach, owner, other]) {
    assert.equal(await act(id, '(SELECT count(*)::int FROM private.member_cycle_days)'), 0);
  }
  assert.equal((await read(member)).length, 1);
});

test('access, enrollment and sex changes are checked on every operation, including existing entries', async () => {
  const contact = contacts.get(other);
  await save(other);
  for (const change of [
    "UPDATE household_members SET sex='male' WHERE contact_id=$1",
    'UPDATE household_members SET sex=null WHERE contact_id=$1',
    "UPDATE household_members SET status='inactive' WHERE contact_id=$1",
    'UPDATE client_access SET needs_onboarding_claim=true WHERE contact_id=$1',
    "UPDATE client_access SET status='inactive' WHERE contact_id=$1",
    "UPDATE client_memberships SET status='pending' WHERE primary_contact_id=$1",
    'UPDATE client_access SET household_id=null WHERE contact_id=$1',
    "SELECT set_config('cycle.test_paid','false',true) WHERE $1::uuid IS NOT NULL",
  ]) {
    await query('SAVEPOINT changed');
    assert.equal((await query(change, [contact])).rowCount, 1);
    assert.equal(await available(other), false);
    await assert.rejects(read(other), denied);
    await assert.rejects(save(other), denied);
    await assert.rejects(save(other, other, date, false, false), denied);
    await query('ROLLBACK TO changed');
    await query('RELEASE changed');
  }
  assert.equal((await read(other)).length, 1);
});
