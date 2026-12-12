const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw Error('Run npm run test:backend with a disposable local database.');
}

const db = new Client();
const query = (sql, args) => db.query(sql, args);
const owner = randomUUID(), manager = randomUUID(), support = randomUUID(), coach = randomUUID(), member = randomUUID();
const save = 'select public.set_staff_coach($1, $2, $3) as value';
const read = 'select role, is_coach from public.staff_assignment_directory where user_id=$1';

async function actor(id, sql, args) {
  await query('savepoint actor');
  try {
    await query(id ? 'set local role authenticated' : 'set local role anon');
    await query("select set_config('request.jwt.claim.sub',$1,true)", [id || '']);
    const result = await query(sql, args);
    await query('reset role');
    await query("select set_config('request.jwt.claim.sub','',true)");
    return result.rows;
  } catch (error) {
    await query('rollback to actor');
    throw error;
  } finally {
    await query('release savepoint actor');
  }
}

before(() => db.connect());
after(() => db.end());
beforeEach(async () => {
  await query('begin');
  for (const key of ['staff.view', 'staff.manage', 'crm.view']) {
    await query('insert into public.staff_permission_catalog(permission_key, label, category) values ($1,$1,$1) on conflict do nothing', [key]);
    await query(`insert into public.staff_role_permission_defaults(role, permission_key, allowed)
      values ('owner',$1,true), ('admin',$1,true), ('support',$1,($1='crm.view'))
      on conflict (role, permission_key) do update set allowed=excluded.allowed`, [key]);
  }
  for (const [id, role] of [[owner, 'owner'], [manager, 'admin'], [support, 'support'], [coach, 'coach'], [member, null]]) {
    await query('insert into auth.users(id,email) values ($1,$2)', [id, 'test-' + role + '@example.invalid']);
    if (role) {
      await query("insert into public.staff_access(user_id, role, display_name, contact_scope) values ($1,$2,$3,'assigned')", [id, role, 'TEST ' + role]);
      await query("update public.staff_access set onboarding_status='complete' where user_id=$1", [id]);
    }
  }
});
afterEach(() => query('rollback'));

test('Owner can toggle a secondary Coach identity without changing role, scope or access', async () => {
  const before = await actor(owner, 'select role, status, contact_scope, onboarding_status, effective_permissions from public.admin_staff_access_directory where user_id=$1', [owner]);
  assert.equal(before[0].role, 'owner');
  assert.deepEqual(await actor(owner, read, [owner]), [{role:'owner', is_coach:false}]);
  assert.deepEqual(await actor(owner, save, [owner, true, 'TEST enable']), [{value:true}]);
  await actor(owner, save, [owner, true, 'TEST idempotent retry']);
  assert.deepEqual(await actor(owner, read, [owner]), [{role:'owner', is_coach:true}]);
  assert.deepEqual(await actor(owner, 'select role, status, contact_scope, onboarding_status, effective_permissions from public.admin_staff_access_directory where user_id=$1 and is_coach', [owner]), before);
  assert.deepEqual(await actor(owner, save, [owner, false, 'TEST disable']), [{value:false}]);
  assert.deepEqual(await actor(owner, read, [owner]), [{role:'owner', is_coach:false}]);
  const log = await query("select actor_user_id,reason,previous_value,new_value from public.staff_access_audit where staff_user_id=$1 and action='staff_coach_changed' order by reason", [owner]);
  assert.equal(log.rowCount, 2);
  assert.deepEqual(log.rows[1], {actor_user_id:owner, reason:'TEST enable', previous_value:{role:'owner',is_coach:false}, new_value:{role:'owner',is_coach:true}});
});

test('Existing coach, capacity, CRM visibility and inactive/pending exclusions use the original identity', async () => {
  assert.deepEqual(await actor(support, read, [coach]), [{role:'coach',is_coach:false}]);
  await actor(manager, save, [support, true, 'TEST assign']);
  assert.deepEqual(await actor(support, read, [support]), [{role:'support',is_coach:true}]);
  assert.equal((await actor(owner, 'select * from public.admin_coach_capacity where user_id=$1', [support])).length, 1);
  for (const [status,onboarding] of [['inactive','complete'], ['suspended','complete'], ['active','pending']]) {
    await query('update public.staff_access set status=$2, onboarding_status=$3 where user_id=$1', [support,status,onboarding]);
    assert.deepEqual(await actor(owner, read, [support]), []);
    await assert.rejects(actor(owner, save, [support, true, 'TEST unavailable']), /Active staff/);
  }
  assert.deepEqual(await actor(member, read, [owner]), []);
  await assert.rejects(actor(null, read, [owner]), /permission denied/);
});

test('No role escalation, unaudited writes, malformed input, or inactive-manager override', async () => {
  for (const id of [null, member, support, manager]) {
    await assert.rejects(actor(id, save, [owner, true, 'TEST denied']), {code:'42501'});
  }
  await assert.rejects(actor(manager, save, [manager, true, 'TEST self']), {code:'42501'});
  await assert.rejects(actor(owner, save, [coach, false, 'TEST primary']), /primary role/);
  await assert.rejects(actor(owner, save, [owner, true, '   ']), {code:'22023'});
  await assert.rejects(actor(owner, save, [owner, null, 'TEST missing value']), {code:'22023'});
  await assert.rejects(actor(owner, 'update public.staff_access set is_coach=true where user_id=$1 returning user_id', [owner]), {code:'42501'});
  await query("insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by) values ($1,'staff.manage',false,$1),($2,'staff.manage',true,$1)", [owner,manager]);
  await query("update public.staff_access set status='inactive' where user_id=$1", [manager]);
  await assert.rejects(actor(manager, save, [support, true, 'TEST inactive']), {code:'42501'});
  await assert.rejects(actor(owner, save, [owner, true, 'TEST explicit denial']), {code:'42501'});
  assert.equal((await query("select * from public.staff_access_audit where action='staff_coach_changed'")).rowCount, 0);
});

test('Audit failure rolls back the secondary flag', async () => {
  await query(`create function public.test_fail_coach_audit() returns trigger language plpgsql as $$
    begin raise exception 'TEST audit unavailable'; end $$;
    create trigger fail_coach_audit before insert on public.staff_access_audit for each row execute function public.test_fail_coach_audit()`);
  await assert.rejects(actor(owner, save, [owner, true, 'TEST rollback']), /TEST audit unavailable/);
  assert.deepEqual(await actor(owner, read, [owner]), [{role:'owner',is_coach:false}]);
});

test('scoped primary assignment commits one matching activity and rejects stale, closed and ineligible coaches', async () => {
  const set = 'select public.staff_set_primary_coach($1,$2,$3)';
  for (const key of ['crm.manage','coaching.manage']) {
    await query('insert into public.staff_permission_catalog(permission_key,label,category) values ($1,$1,$1) on conflict do nothing',[key]);
    await query(`insert into public.staff_role_permission_defaults(role,permission_key,allowed)
      values ('owner',$1,true),('admin',$1,true) on conflict(role,permission_key) do update set allowed=true`,[key]);
  }
  await query("update public.staff_access set contact_scope='all' where user_id=$1",[owner]);
  await query(`insert into public.program_catalog(program_code,name,program_type,default_commitment_months)
    values ('test-e1','TEST E1','membership',6) on conflict do nothing`);
  const contact = (await query('select contact_id from public.profiles where user_id=$1',[member])).rows[0].contact_id;
  const membership = (await query(`insert into public.client_memberships(primary_contact_id,program_code,status,created_by)
    values ($1,'test-e1','pending',$2) returning id`,[contact,owner])).rows[0].id;
  for (const id of [null,member,manager,support]) {
    await assert.rejects(actor(id,set,[membership,coach,null]),{code:'42501'});
  }
  await assert.rejects(actor(owner,set,[membership,support,null]),{code:'22023'});
  await actor(owner,save,[support,true,'TEST E1']);
  await query('insert into public.staff_capacity_settings(user_id,accepts_new_clients) values ($1,false)',[support]);
  await assert.rejects(actor(owner,set,[membership,support,null]),{code:'22023'});
  await query('update public.staff_capacity_settings set accepts_new_clients=true where user_id=$1',[support]);
  await actor(owner,set,[membership,support,null]);
  await actor(owner,set,[membership,support,support]);
  await assert.rejects(actor(owner,set,[membership,coach,null]),{code:'40001'});
  const rows=await query(`select detail,actor_user_id,metadata->>'coach_user_id' coach_id from public.contact_activity
    where contact_id=$1 and activity_type='primary_coach_assigned'`,[contact]);
  assert.deepEqual(rows.rows,[{detail:'TEST support',actor_user_id:owner,coach_id:support}]);
  await query(`create function public.test_fail_activity() returns trigger language plpgsql as $$
    begin raise exception 'TEST activity unavailable'; end $$;
    create trigger fail_activity before insert on public.contact_activity for each row execute function public.test_fail_activity()`);
  await assert.rejects(actor(owner,set,[membership,coach,support]),/TEST activity unavailable/);
  const stored=await query('select assigned_coach_id from public.client_memberships where id=$1',[membership]);
  assert.equal(stored.rows[0].assigned_coach_id,support);
});
