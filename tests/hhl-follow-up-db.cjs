'use strict';
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {db,id,first,role,install} = require('./founder-recurrence-db.cjs');
async function run(){
  await install();
  await db.exec(`reset role;
    create table public.follow_up_tasks(
      id uuid primary key default gen_random_uuid(), contact_id uuid, assigned_to uuid, created_by uuid,
      title text, due_at timestamptz, status text, priority text
    );
    create function private.staff_has_permission(uuid,text) returns boolean language sql as $$
      select $1='${id(1)}' and $2='crm.manage'
    $$;`);
  await db.exec(readFileSync(join(__dirname,'../supabase/environment-migrations/hhl-preview/20261218125854_hhl_registrant_follow_up.sql'),'utf8'));
  await db.exec('set role authenticated');
  const schedule = (contact=3,title='Check in',due='2027-01-15T12:00:00Z') =>
    first('public.hhl_schedule_follow_up($1,$2,$3)',[id(contact),title,due]);
  const task = await schedule();
  assert.ok(task);
  await assert.rejects(first('(select count(*) from public.follow_up_tasks)'),{code:'42501'});
  await assert.rejects(schedule(4),{code:'42501'});
  await assert.rejects(schedule(3,'  '),{code:'22023'});
  await assert.rejects(schedule(3,'Task','infinity'),{code:'22023'});
  await role(2);
  await assert.rejects(schedule(),{code:'42501'});
  await db.exec('set role anon');
  await assert.rejects(schedule(),{code:'42501'});
  await db.exec('reset role');
  assert.equal(await first(`(select count(*)::int from public.follow_up_tasks
    where id=$1 and assigned_to=$2 and created_by=$2 and contact_id=$3 and status='open')`,[task,id(1),id(3)]),1);
  await db.exec("create or replace function private.staff_has_permission(uuid,text) returns boolean language sql as $$ select false $$; set role authenticated");
  await role(1);
  await assert.rejects(schedule(),{code:'42501'});
  console.log('Scoped follow-up, server assignment, malformed input and unauthorized roles passed.');
}
run().catch(e=>{console.error(e.message,e.where,e.stack);process.exitCode=1}).finally(()=>db.close());
