'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {prepareGroups} = require('./class-groups-db.cjs');
const {db,id,first,role,staff,plan} = require('./founder-recurrence-db.cjs');

test('coach rosters enforce ownership and assignment independently of scheduling',async t=>{
  t.after(()=>db.close());
  await prepareGroups();
  await db.exec(`
    reset role;
    alter table public.staff_access add column role text, add column status text, add column onboarding_status text;
    insert into auth.users values ('${id(31)}'), ('${id(32)}');
    insert into public.staff_access(user_id,role,status,onboarding_status)
      values ('${id(31)}','coach','active','complete'), ('${id(32)}','coach','active','waived');
    create function private.active_staff_session() returns boolean language sql as $$
      select exists(select from public.staff_access where user_id=auth.uid() and status='active') $$;
    create function private.staff_has_permission(uuid,text) returns boolean language sql as $$
      select $2='coaching.manage' and $1 in ('${id(31)}','${id(32)}') $$;
    create function private.habit_staff_access(uuid,boolean,boolean) returns boolean language sql as $$
      select $1='${id(102)}' and $2 and not $3 $$;
  `);
  await db.exec(readFileSync('supabase/environment-migrations/hhl-preview/20261223102005_hhl_coach_owned_groups.sql','utf8'));
  await db.exec('set role authenticated');
  const create=name=>staff('group-create',{name,group_type:'Club'});
  const list=()=>first('public.my_managed_groups()');
  const denied=promise=>assert.rejects(promise,{code:'42501'});
  const existing=await create('Owner group');
  await role(31);
  assert.deepEqual(await list(),[]);
  await assert.rejects(staff('group-roster',{group_id:existing.id}),{code:'22023'});
  const own=await create('Coach group');
  assert.deepEqual(await list(),[own]);
  const roster=()=>staff('group-roster',{group_id:own.id});
  const update=(action,n)=>staff('group-'+action,{group_id:own.id,contact_id:id(n)});
  assert.deepEqual((await roster()).candidates.map(c=>c.contact_id),[id(102)]);
  await denied(update('add',112));
  await update('add',102);
  assert.equal((await roster()).members.length,1);
  await denied(staff('class-save',{...plan,group_id:own.id}));
  await role(32);
  assert.deepEqual(await list(),[]);
  await assert.rejects(roster(),{code:'22023'});
  await assert.rejects(update('remove',102),{code:'22023'});
  await role(2);
  await denied(list());
  await denied(create('Forbidden'));
  await denied(roster());
  await denied(update('remove',102));
  await role(31);
  await update('remove',102);
  assert.deepEqual((await roster()).members,[]);
  await db.exec("reset role; update public.staff_access set status='inactive'; set role authenticated");
  await denied(list());
  await denied(update('add',102));
  await role(1);
  assert.equal((await list()).length,2);
  await db.exec('set role anon');
  await denied(list());
});
