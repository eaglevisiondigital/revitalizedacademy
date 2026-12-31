'use strict';
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');
const metadata = require('../../supabase/baselines/2026-09-26/metadata.json');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw Error('Disposable loopback database required');
}
const db = new Client();
const query = (sql, args) => db.query(sql, args);
const value = async (sql, args) => Object.values((await query(sql, args)).rows[0])[0];
const [owner, staff, admin, member, other] = Array.from({length: 5}, () => randomUUID());
const email = member + '@example.invalid';
let contact;

async function act(role, user, sql, args) {
  await query('savepoint actor');
  try {
    await query('set local role ' + role);
    await query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)",
      [user || '', role]);
    const result = await value(sql, args);
    await query('reset role');
    return result;
  } catch (error) {
    await query('rollback to actor');
    throw error;
  } finally {
    await query('release actor');
  }
}

const start = 'select public.begin_member_recovery($1,$2,$3)';
const complete = 'select public.finish_member_recovery($1,$2)';
const latest = 'select public.member_recovery_status($1)';
const report = 'select public.member_recovery_summary()';
const self = address => act('service_role', null, start, [address, null, null]);
const send = user => act('service_role', null, start, [null, contact, user]);
const finish = (id, outcome) => act('service_role', null, complete, [id, outcome]);
const status = user => act('authenticated', user, latest, [contact]);
const summary = user => act('authenticated', user, report);
const coolDown = () => query("update private.production_member_recovery_limits set last_requested=now()-interval '2 minutes'");

before(() => db.connect());
after(() => db.end());
beforeEach(async () => {
  await query('begin');
  await query(`insert into staff_permission_catalog(permission_key,label,category)
    values ('crm.view','View','People'),('crm.manage','Manage','People') on conflict do nothing`);
  for (const { role, permission_key, allowed } of metadata.permission_defaults.filter(p => p.permission_key.startsWith('crm.'))) {
    await query('insert into staff_role_permission_defaults(role,permission_key,allowed) values ($1,$2,$3) on conflict do nothing',
      [role, permission_key, allowed]);
  }
  for (const id of [owner, staff, admin, member, other]) {
    await query('insert into auth.users(id,email) values ($1,$2)', [id, id + '@example.invalid']);
  }
  await query(`insert into staff_access(user_id,role,contact_scope)
    values ($1,'owner','all'),($2,'support','assigned'),($3,'admin','all')`, [owner, staff, admin]);
  contact = await value('select contact_id from profiles where user_id=$1', [member]);
  await query("insert into client_access(contact_id,user_id,status,needs_onboarding_claim) values ($1,$2,'onboarding',false)",
    [contact, member]);
});
afterEach(() => query('rollback'));

test('only the service can begin/finish recovery, and no API role can read or edit the private journal', async () => {
  const denied = call => assert.rejects(call, {code: '42501'});
  for (const role of ['anon','authenticated','service_role']) {
    await denied(act(role, owner, 'select * from private.member_recovery_attempts'));
    await denied(act(role, owner, "insert into private.member_recovery_attempts(outcome) values ('accepted') returning id"));
    if (role !== 'service_role') {
      await denied(act(role, owner, start, [null, contact, owner]));
      await denied(act(role, owner, complete, [randomUUID(), 'accepted']));
      await denied(act(role, owner, 'select private.recovery_member_id($1)', [contact]));
    }
  }
  await denied(act('anon', null, latest, [contact]));
  await denied(act('anon', null, report));
  assert.equal(await value("select relrowsecurity from pg_class where oid='private.member_recovery_attempts'::regclass"), true);
});

test('normalized onboarding account reaches the Auth check without any confirmation or activation write', async () => {
  assert.deepEqual(await status(owner), {can_send:true, outcome:null, requested_at:null});
  await query('update contacts set email=$1 where id=$2', [' ' + email.toUpperCase() + ' ', contact]);
  const result = await self(' ' + email.toUpperCase());
  assert.equal(result.outcome, 'pending');
  assert.equal(result.email, email);
  assert.equal(result.member_id, member);
  assert.equal(await value('select email_confirmed_at from auth.users where id=$1', [member]), null);
  assert.equal(await value('select status from client_access where contact_id=$1', [contact]), 'onboarding');
  assert.equal((await status(admin)).outcome, 'pending');
  assert.equal(await finish(result.attempt_id, 'raw error with ' + email), false);
  assert.equal(await finish(result.attempt_id, 'accepted'), true);
  assert.equal(await finish(result.attempt_id, 'send_failed'), false);
  assert.equal((await status(owner)).outcome, 'accepted');
  assert.deepEqual(await summary(admin), {failures:0, unmatched:0});
  assert.deepEqual(await send(owner), {outcome:'limited'});
  assert.equal((await status(admin)).outcome, 'limited');
  assert.equal(await value("select actor_id from private.member_recovery_attempts where outcome='limited'"), owner);
  assert.doesNotMatch(await value('select jsonb_agg(a)::text from private.member_recovery_attempts a'), /@|raw error/);
});

test('staff require current permissions and contact scope, derive the only recipient and audit the verified actor', async () => {
  for (const user of [staff, member, null]) {
    assert.equal(await status(user), null);
    assert.equal(await send(user), null);
    assert.equal(await summary(user), null);
  }
  assert.equal(await act('service_role', null, start, [other + '@example.invalid', contact, owner]), null);
  assert.equal(await act('service_role', null, start, [email, null, owner]), null);
  assert.equal(await value('select count(*)::int from private.production_member_recovery_limits'), 0);
  await query('update contacts set assigned_to=$1 where id=$2', [staff, contact]);
  assert.equal((await status(staff)).can_send, true);
  const {attempt_id, email: destination, member_id} = await send(staff);
  assert.equal(destination, email);
  assert.equal(member_id, member);
  assert.equal(await value('select actor_id from private.member_recovery_attempts where id=$1', [attempt_id]), staff);
  assert.equal(await finish(attempt_id, 'send_failed'), true);
  assert.equal((await status(staff)).outcome, 'send_failed');
  assert.deepEqual(await summary(owner), {failures:1, unmatched:0});
  await query("insert into staff_permission_overrides(user_id,permission_key,allowed,updated_by) values ($1,'crm.manage',false,$2)",
    [admin, owner]);
  await query("update staff_access set status='suspended' where user_id=$1", [staff]);
  await query("update staff_access set onboarding_status='pending' where user_id=$1", [owner]);
  for (const user of [staff, admin, owner]) {
    assert.equal(await status(user), null);
    assert.equal(await send(user), null);
    assert.equal(await summary(user), null);
  }
});

test('inactive, suspended, unlinked, mismatched and ambiguous identities fail closed', async () => {
  for (const state of ['inactive','suspended']) {
    await query('update client_access set status=$1', [state]);
    assert.equal((await status(owner)).can_send, false);
    assert.deepEqual(await self(email), {outcome:'ineligible'});
    await coolDown();
  }
  await query("update client_access set status='onboarding', user_id=null");
  assert.deepEqual(await send(owner), {outcome:'ineligible'});
  await coolDown();
  await query('update client_access set user_id=$1', [other]);
  assert.deepEqual(await self(email), {outcome:'identity'});
  await coolDown();
  await query('update client_access set user_id=$1', [member]);
  await query('update auth.users set email=$1 where id=$2', [email.toUpperCase(), other]);
  assert.deepEqual(await send(owner), {outcome:'identity'});
  await coolDown();
  await query('update auth.users set email=$1 where id=$2', [other + '@example.invalid', other]);
  await query('insert into contacts(email) values ($1)', [' ' + email]);
  assert.deepEqual(await send(owner), {outcome:'identity'});
});

test('a matching email cannot override a conflicting profile', async () => {
  await query('delete from profiles where user_id=$1', [other]);
  await query('update profiles set user_id=$1 where user_id=$2', [other, member]);
  assert.deepEqual(await self(email), {outcome:'identity'});
});

test('summary counts unmatched, throttled, malformed and interrupted requests without unbounded rejection rows', async () => {
  assert.deepEqual(await self('unknown@example.invalid'), {outcome:'no_match'});
  for (let i=0; i<5; i++) {
    assert.deepEqual(await self('bad input'), {outcome:'invalid'});
    assert.deepEqual(await self('unknown@example.invalid'), {outcome:'limited'});
  }
  assert.ok(await value('select count(*)::int from private.member_recovery_attempts') <= 5);
  const {attempt_id} = await self(email);
  assert.deepEqual(await summary(owner), {failures:11, unmatched:1});
  await query("update private.member_recovery_attempts set requested_at=now()-interval '3 minutes' where id=$1", [attempt_id]);
  assert.equal((await status(owner)).outcome, 'unavailable');
  assert.deepEqual(await summary(owner), {failures:12, unmatched:1});
  await query("update private.member_recovery_attempts set requested_at=requested_at-interval '25 hours'");
  assert.deepEqual(await summary(owner), {failures:0, unmatched:0});
});

test('five spaced retries for one unknown address count as five unmatched requests', async () => {
  for (let i = 0; i < 5; i++) {
    await coolDown();
    assert.deepEqual(await self('wrong-address@example.invalid'), {outcome:'no_match'});
  }
  assert.deepEqual(await summary(owner), {failures:5, unmatched:5});
  assert.equal(await value('select count(contact_id)::int from private.member_recovery_attempts'), 0);
  assert.equal((await self(email)).outcome, 'pending');
  assert.deepEqual(await summary(owner), {failures:5, unmatched:5});
});
