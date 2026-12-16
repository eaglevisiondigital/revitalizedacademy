'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Disposable loopback database required');
}

test('only an active challenge creator can read and correct their own staff progress', async t => {
  const db = new Client();
  await db.connect();
  t.after(async () => { await db.query('rollback'); await db.end(); });
  await db.query('begin');
  const [creator, peer, client] = [randomUUID(), randomUUID(), randomUUID()];
  await db.query(`
    insert into public.staff_permission_catalog(permission_key,label,category)
    values('learning.manage','Manage content','Content') on conflict do nothing;
    insert into public.staff_role_permission_defaults(role,permission_key,allowed)
    values('owner','learning.manage',true) on conflict do nothing;
  `);
  for (const id of [creator, peer, client]) {
    await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",
      [id, id+'@example.invalid']);
    if (id !== client) await db.query("insert into staff_access(user_id,role) values($1,'owner')", [id]);
  }

  async function as(user, query, params = []) {
    await db.query('savepoint user_action');
    try {
      await db.query('set local role ' + (user ? 'authenticated' : 'anon'));
      await db.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)",
        [user || '', user ? 'authenticated' : 'anon']);
      const {rows} = await db.query(query, params);
      await db.query('reset role');
      return rows;
    } catch (error) {
      await db.query('rollback to user_action');
      throw error;
    } finally {
      await db.query('release user_action');
    }
  }
  const create = actor => as(actor, `insert into wellness_challenges
    (challenge_key,title,goal_type,target_value,starts_on,ends_on,status,created_by)
    values ($1,'Taking a walk','custom',10000,current_date-2,current_date+1,'published',$2) returning id`,
    [randomUUID(),creator]);
  const denied = promise => assert.rejects(promise, {code:'42501'});
  await denied(create(client));
  await denied(create(peer));
  const [{id}] = await create(creator);
  async function progress(actor, snapshot = {}, value = null) {
    const [row] = await as(actor, 'select public.challenge_owner_progress($1,$2,$3,$4,$5) as saved',
      [id, value, snapshot.day, snapshot.definition, snapshot.revision]);
    return row.saved;
  }
  const edit = (user, changes) => as(user, "update wellness_challenges set " + changes + " where id=$1 returning id", [id]);
  const initial = await progress(creator);
  assert.equal(initial.entry, null);
  assert.equal(initial.can_record, true);
  for (const actor of [null, client, peer]) {
    await denied(progress(actor));
    await denied(progress(actor, initial, 50));
    await denied(as(actor, 'select * from private.challenge_owner_entries'));
  }
  assert.deepEqual(await edit(client, "title='Client edit'"), []);
  await denied(edit(peer, 'created_by=auth.uid()'));
  await denied(as(creator, 'select * from private.challenge_owner_entries'));
  for (const value of [-1, 0.001, 1e9, 'NaN', null]) {
    await assert.rejects(progress(creator, initial, value), {code:'22023'});
  }
  const added = await progress(creator, initial, 2500);
  assert.equal(added.total, 2500);
  await assert.rejects(progress(creator, initial, 2400), {code:'40001'});
  await assert.rejects(progress(creator, {...added,day:'2001-01-01'}, 2400), {code:'40001'});
  const corrected = await progress(creator, added, 4000);
  assert.equal(corrected.total, 4000);
  assert.equal((await progress(creator)).entry, 4000);
  assert.equal((await db.query('select * from challenge_enrollments where challenge_id=$1', [id])).rowCount, 0);
  await edit(creator, "title='Step count', target_value=8000");
  await assert.rejects(progress(creator, corrected, 6000), {code:'40001'});
  assert.equal((await progress(creator)).target, 8000);
  assert.equal((await progress(creator)).total, 4000);
  await db.query(`insert into private.challenge_owner_entries(challenge_id,actor,day,goal_type,metric,value)
    values ($1,$2,current_date-1,'custom','',2000)`, [id,creator]);
  for (const [mode,total] of [['sum',6000],['count',2],['average',3000],['latest',4000]]) {
    await edit(creator, `aggregation='${mode}'`);
    assert.equal((await progress(creator)).total,total);
  }
  await edit(creator, "goal_type='metric',target_key='steps'");
  assert.equal((await progress(creator)).entry,null);
  await edit(creator, "goal_type='custom',target_key=null,ends_on=current_date-1");
  const ended = await progress(creator);
  assert.equal(ended.can_record,false);
  assert.equal(ended.total,2000);
  await denied(progress(creator, ended, 7000));
  await edit(creator, "status='draft'");
  await denied(progress(creator));
  await edit(creator, "status='active',ends_on=current_date");
  await db.query(`insert into staff_permission_overrides(user_id,permission_key,allowed,updated_by)
                  values ($1,'learning.manage',false,$2)`,[creator,peer]);
  await denied(progress(creator));
  await db.query("update staff_permission_overrides set allowed=true where user_id=$1", [creator]);
  await db.query("update staff_access set status='inactive' where user_id=$1", [creator]);
  await denied(progress(creator));
});
