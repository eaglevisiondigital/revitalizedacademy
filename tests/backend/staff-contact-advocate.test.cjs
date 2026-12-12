'use strict';

const { before, after, beforeEach, afterEach, test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw Error('Disposable loopback database required');
}
const db = new Client();
const query = (sql, args) => db.query(sql, args);
const value = async (sql, args) => Object.values((await query(sql, args)).rows[0])[0];
const owner = randomUUID(), scoped = randomUUID(), advocate = randomUUID();
let contact, other;
before(() => db.connect());
after(() => db.end());

async function asUser(user, sql, args = []) {
  await query('savepoint actor');
  try {
    await query('set local role authenticated');
    await query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claim.role','authenticated',true)", [user]);
    return (await query(sql, args)).rows;
  } finally {
    await query('rollback to actor');
    await query('release actor');
  }
}
const marker = async (actor, id) => (await asUser(actor, 'select public.staff_contact_advocate($1) as marker', [id]))[0].marker;
const roster = actor => asUser(actor, 'select * from public.staff_active_advocates order by name');
beforeEach(async () => {
  await query('begin');
  await query(`
    insert into public.staff_permission_catalog(permission_key,label,description,category,sensitive,sort_order,active)
      values ('crm.view','View CRM','TEST','People',false,10,true),
             ('referrals.manage','Manage Referrals','TEST','People',false,20,true)
    on conflict do nothing`);
  for (const user of [owner, scoped, advocate]) {
    await query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [user, 'test-' + user + '@example.invalid']);
    if (user === advocate) continue;
    await query(`insert into public.staff_access(user_id,role,display_name,status,onboarding_status,contact_scope)
      values ($1,$2,'TEST staff','active','complete',$3)`, [user, user === owner ? 'owner' : 'support', user === owner ? 'all' : 'assigned']);
    await query(`insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
      values($1,'crm.view',true,$2),($1,'referrals.manage',true,$2)`, [user, owner]);
  }
  contact = await value('select contact_id from public.profiles where user_id=$1', [advocate]);
  await query("update public.contacts set first_name='TEST',last_name='Alpha',assigned_to=$1,record_kind='crm' where id=$2", [scoped, contact]);
  other = await value("insert into public.contacts(first_name,last_name,email) values ('TEST','Beta','test-beta@example.invalid') returning id");
  await query(`insert into public.referral_profiles(contact_id,user_id,status,referral_code)
    values ($1,$2,'active','RVA-0000000001'),($3,null,'paused','RVA-0000000002')`, [contact, advocate, other]);
});
afterEach(() => query('rollback'));

// The recovered baseline predates the private Office subsystem. Model only the
// two contracts read here, within this test transaction.
async function officeFixture() {
  await query(`
    create table private.affiliate_memberships (
      user_id uuid primary key, contact_id uuid unique, referral_profile_id uuid unique,
      status text, revoked_at timestamptz, authority boolean
    );
    create function private.affiliate_referral_authority(subject uuid) returns boolean
      language sql stable as 'select authority from private.affiliate_memberships where user_id = subject';
    insert into private.affiliate_memberships(user_id,contact_id,referral_profile_id,status,authority)
      select user_id,contact_id,id,'active',true from public.referral_profiles where user_id is not null;
  `);
}

test('roster includes zero-referral profiles by name, counts active profiles and follows CRM scope', async () => {
  const row = {contact_id: contact, name: 'TEST Alpha', referral_code: 'RVA-0000000001'};
  assert.deepEqual(await roster(owner), [row]);
  assert.deepEqual(await roster(scoped), [row]);
  await query("update public.referral_profiles set status='active' where contact_id=$1", [other]);
  assert.equal((await roster(owner)).length, Number((await asUser(owner, 'select active_ambassadors from public.admin_referral_metrics'))[0].active_ambassadors));
  assert.deepEqual(await roster(scoped), [row]);
  await query("update public.referral_profiles set status='disabled' where contact_id=$1", [contact]);
  assert.deepEqual((await roster(owner)).map(r => r.name), ['TEST Beta']);
});

test('profile status is never mistaken for authorized Office access', async () => {
  const expected = {office_status: 'unavailable', referral_status: 'active', referral_code: 'RVA-0000000001'};
  assert.deepEqual(await marker(owner, contact), expected);
  await officeFixture();
  assert.deepEqual(await marker(scoped, contact), {...expected, office_status: 'active'});
  assert.deepEqual(await marker(owner, other), {office_status: 'not_granted', referral_status: 'paused', referral_code: 'RVA-0000000002'});
  await query('update private.affiliate_memberships set authority=false');
  assert.equal((await marker(owner, contact)).office_status, 'inactive');
  for (const status of ['suspended', 'pending', 'revoked']) {
    await query('update private.affiliate_memberships set status=$1', [status]);
    assert.equal((await marker(owner, contact)).office_status, status);
  }
});

test('linked client records require a claimed identity and visibility of both contacts', async () => {
  await officeFixture();
  await query('delete from public.referral_profiles where contact_id=$1', [other]);
  await query("update public.contacts set first_name='TEST',last_name='Alpha',assigned_to=$1 where id=$2", [scoped, other]);
  assert.equal(await marker(owner, other), null);
  await query("insert into public.client_access(contact_id,user_id,status,needs_onboarding_claim) values($1,$2,'onboarding',true)", [other, advocate]);
  assert.equal(await marker(owner, other), null);
  await query("update public.client_access set status='active', needs_onboarding_claim=false where contact_id=$1", [other]);
  const clientCode = await value('select referral_code from public.referral_profiles where contact_id=$1', [other]);
  assert.deepEqual(await marker(owner, other), {
    office_status: 'active', office_referral_code: 'RVA-0000000001',
    referral_status: 'active', referral_code: clientCode,
  });
  assert.deepEqual((await roster(owner)).map(r => r.referral_code).sort(), ['RVA-0000000001', clientCode].sort());
  // Conflicting account and profile owners must not inherit an Office grant.
  await query('update public.referral_profiles set user_id=$1 where contact_id=$2', [scoped, other]);
  assert.deepEqual(await marker(owner, other), {
    office_status: 'not_granted', referral_code: clientCode, referral_status: 'active',
  });
  // A secondary CRM record can also have only its existing account link.
  await query('delete from public.referral_profiles where contact_id=$1', [other]);
  assert.deepEqual(await marker(owner, other), await marker(owner, contact));
  await query('update public.contacts set assigned_to=null where id=$1', [contact]);
  assert.equal(await marker(scoped, other), null);
});

test('members, out-of-scope staff and stale overrides cannot reveal Office information', async () => {
  await officeFixture();
  for (const [actor, id] of [[advocate, contact], [scoped, other], [owner, null]]) {
    await assert.rejects(marker(actor, id), {code: '42501'});
  }
  assert.deepEqual(await roster(advocate), []);
  await query("update public.staff_permission_overrides set allowed=false where user_id=$1 and permission_key='referrals.manage'", [scoped]);
  await assert.rejects(marker(scoped, contact), {code: '42501'});
  assert.deepEqual(await roster(scoped), []);
  await query("update public.staff_access set status='inactive' where user_id=$1", [owner]);
  await assert.rejects(marker(owner, contact), {code: '42501'});
  assert.deepEqual(await roster(owner), []);
  assert.equal(await value("select has_function_privilege('anon','public.staff_contact_advocate(uuid)','execute')"), false);
  assert.equal(await value("select has_table_privilege('anon','public.staff_active_advocates','select')"), false);
});
