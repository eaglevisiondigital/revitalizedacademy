'use strict';

const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { Client } = require('pg');
if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '')) {
  throw new Error('Disposable database required');
}

const db = new Client();
let owner, member;
const check = async (email, actor = owner) =>
  (await db.query('select public.staff_invitation_conflict($1,$2) as result', [actor, email])).rows[0].result;

before(async () => {
  await db.connect();
  await db.query('begin');
  await db.query(`
    insert into public.staff_permission_catalog(permission_key,label,category)
      values ('staff.manage','Manage Staff','Administration') on conflict do nothing;
    insert into public.staff_role_permission_defaults(role,permission_key,allowed)
      values ('owner','staff.manage',true) on conflict do nothing;
  `);
  const { rows } = await db.query(`
    insert into auth.users(id,email) values
      (gen_random_uuid(),'test-owner@example.invalid'),
      (gen_random_uuid(),'test-member@example.invalid')
    returning id
  `);
  owner = rows[0].id;
  member = rows[1].id;
  await db.query("insert into public.staff_access(user_id,role) values ($1,'owner')", [owner]);
  await db.query(`
    update public.contacts set email='test-staff-directory@example.invalid'
    where id=(select contact_id from public.profiles where user_id=$1)
  `, [owner]);
  await db.query(`
    insert into public.contacts(email,lifecycle_stage) values
      ('  TEST_Client@example.invalid  ','client'),
      ('test-access@example.invalid','inactive'),
      ('test-lead@example.invalid','lead');
    insert into public.client_access(contact_id,status)
      select id,'ready' from public.contacts where email='test-access@example.invalid'
  `);
  await db.query(`
    insert into public.staff_invitations(email,display_name,role,status,invited_by)
      values ('test-pending@example.invalid','TEST Pending','coach','pending',$1)
  `, [owner]);
});
after(async () => {
  await db.query('rollback');
  await db.end();
});

test('the exact-email check is service-only and requires an active authorized actor', async () => {
  for (const role of ['anon', 'authenticated', 'service_role']) {
    const { rows: [row] } = await db.query(`
      select has_function_privilege($1,'public.staff_invitation_conflict(uuid,text)','execute') as allowed
    `, [role]);
    assert.equal(row.allowed, role === 'service_role');
  }
  await db.query('savepoint unauthorized');
  await db.query('set local role service_role');
  await assert.rejects(check('test-owner@example.invalid', member), { code: '42501' });
  await db.query('rollback to savepoint unauthorized');
  await db.query('savepoint suspended');
  await db.query("update public.staff_access set status='suspended' where user_id=$1", [owner]);
  await assert.rejects(check('test-member@example.invalid'), { code: '42501' });
  await db.query('rollback to savepoint suspended');
});

test('guard covers both staff addresses, members before and after activation, and pending invitations', async () => {
  await db.query('set local role service_role');
  for (const [email, expected] of [
    ['  TEST-Owner@EXAMPLE.INVALID ', 'staff'],
    ['test-staff-directory@example.invalid', 'staff'],
    ['test-member@example.invalid', 'member'],
    ['test_client@example.invalid', 'member'],
    ['test-access@example.invalid', 'member'],
    ['test-pending@example.invalid', 'pending'],
    ['test-lead@example.invalid', 'available'],
    ['testXclient@example.invalid', 'available'],
    ['test-new@example.invalid', 'available']
  ]) assert.equal(await check(email), expected, email);
  await db.query('reset role');
  assert.equal((await db.query('select count(*) from public.staff_invitations')).rows[0].count, '1');
  assert.equal((await db.query('select count(*) from public.staff_access')).rows[0].count, '1');
});
