'use strict';
// NODE_PATH=<directory containing @electric-sql/pglite 0.6.3> node --test tests/challenge-detail-db.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');
const id = n => 'a1234567-1234-1234-1234-' + String(n).padStart(12, '0');
const read = path => readFileSync(path, 'utf8');

test('challenge detail uses scoped reads, row revisions, the original enrollment command and live aggregates', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const sql = read('supabase/baselines/2026-09-26/schema.sql');
  const block = (start,end) => sql.slice(sql.indexOf(start),sql.indexOf(end, sql.indexOf(start)) + end.length);
  const rows = async (q, args) => (await db.query(q, args)).rows;
  const actor = n => db.exec("set role authenticated; set app.actor='" + id(n) + "'");
  const readMine = async enrollment => (await rows('select public.member_challenges($1) as items', [enrollment]))[0].items;
  const save = async (item, value) => (await rows('select public.member_challenges($1,$2,$3,$4,$5,$6) as items',
    [item.enrollment_id, value, item.day, item.revision, item.definition, item.actor]))[0].items[0];

  await db.exec(`
    create role authenticated; create role anon; create role service_role;
    create schema auth; create schema private;
    grant usage on schema private,auth to authenticated;
    create function auth.uid() returns uuid language sql as $$select current_setting('app.actor')::uuid$$;
    create table contacts(id uuid primary key);
    create table client_access(contact_id uuid,user_id uuid,status text,membership_id uuid,needs_onboarding_claim boolean,household_id uuid);
    create table staff_access(user_id uuid);
    create table contact_activity(contact_id uuid,activity_type text,title text,detail text,actor_user_id uuid,metadata jsonb);
    create table household_members(household_id uuid,contact_id uuid,status text);
    create function private.active_staff_session() returns boolean language sql as $$select auth.uid()='${id(1)}'$$;
    create function private.habit_staff_access(uuid,boolean,boolean) returns boolean language sql as $$
      select private.active_staff_session() and $1='${id(12)}' and $2 and $3$$;
    create function private.staff_has_permission(uuid,text) returns boolean language sql as $$select $1='${id(1)}' and $2='learning.manage'$$;
    create function private.habit_member_access(uuid) returns boolean language sql as $$select exists(
      select from public.client_access where contact_id=$1 and user_id=auth.uid() and user_id<>'${id(4)}')$$;
    ${block('CREATE TABLE "public"."wellness_challenges"', '\n);')}
    ${block('CREATE TABLE "public"."challenge_enrollments"', '\n);')}
    ${block('CREATE TABLE "public"."challenge_activity"', '\n);')}
    ${block('CREATE TABLE "public"."progress_entries"', '\n);')}
    alter table challenge_enrollments add primary key(id);
    ${block('CREATE UNIQUE INDEX challenge_enrollment_individual_unique_idx', ';')}
    ${block('CREATE UNIQUE INDEX challenge_enrollment_household_unique_idx', ';')}
    ${block('CREATE OR REPLACE FUNCTION public.enroll_client_in_challenge', '$function$\n;')}
    ${block('CREATE OR REPLACE FUNCTION private.sync_progress_to_challenges()', '$function$\n;')}
    ${block('CREATE TRIGGER sync_progress_to_challenges_trigger', ';')}
    insert into contacts values('${id(12)}'),('${id(13)}'),('${id(14)}');
    insert into client_access values
      ('${id(12)}','${id(2)}','active','${id(22)}',false,'${id(8)}'),
      ('${id(13)}','${id(3)}','active','${id(23)}',false,'${id(8)}'),
      ('${id(14)}','${id(4)}','active','${id(24)}',false,null);
    insert into household_members select household_id,contact_id,status from client_access where household_id is not null;
    insert into staff_access values ('${id(1)}');
    insert into wellness_challenges(id,challenge_key,title,scope,goal_type,target_value,starts_on,ends_on,status)
      values ('${id(6)}','walk','Steps','both','custom',10000,current_date-1,current_date+7,'published');
  `);
  await db.exec(read('supabase/environment-migrations/member-app/20261214232415_challenge_detail_progress.sql'));
  await db.exec('set role anon');
  await assert.rejects(readMine(null), {code:'42501'});
  await actor(1);
  const enroll = async (scope, contact=12) => (await rows("select public.enroll_managed_challenge($1,$2,$3) as id",
    [id(6),id(contact),scope]))[0].id;
  await assert.rejects(enroll('individual',13), {code:'42501'});
  const own = await enroll('individual');
  const household = await enroll('household');
  await actor(2);
  await assert.rejects(enroll('individual'), {code:'42501'});
  await assert.rejects(rows('select * from private.challenge_daily_progress'), {code:'42501'});
  await assert.rejects(rows('select private.recalculate_challenge_enrollment($1)',[own]), {code:'42501'});
  const [start] = await readMine(own);
  assert.equal(start.can_edit,false);
  assert.equal(start.can_record,true);
  for (const bad of [-1,1.234,1e10,'NaN',null]) await assert.rejects(save(start,bad), {code:'22023'});
  let updated = await save(start,2500);
  assert.equal(updated.completion_percent,25);
  await assert.rejects(save(start,300), {code:'40001'});
  updated = await save(updated,4000);
  assert.equal(updated.completion_percent,40);
  assert.equal((await readMine(own))[0].entry,4000);
  assert.equal((await save((await readMine(household))[0],50)).current_value,50);
  await actor(3);
  assert.deepEqual(await readMine(own),[]);
  await assert.rejects(save(updated,600), {code:'42501'});
  await assert.rejects(save({...updated,actor:id(3)},600), {code:'42501'});
  const [other] = await readMine(household);
  assert.equal(other.entry,null);
  assert.equal((await save(other,80)).current_value,130);
  await actor(4);
  await assert.rejects(readMine(null),{code:'42501'});
  await db.exec(`reset role; update wellness_challenges set target_value=3000,updated_at=clock_timestamp()`);
  await actor(2);
  const [completed] = await readMine(own);
  assert.equal(completed.completion_percent,100);
  assert.equal(completed.enrollment_status,'completed');
  assert.equal((await save(completed,1500)).enrollment_status,'active');
  await db.exec(`reset role; update wellness_challenges set goal_type='metric', target_key='steps',updated_at=clock_timestamp()`);
  await actor(2);
  const [metric] = await readMine(own);
  assert.equal(metric.entry,null);
  assert.equal((await save(metric,150)).current_value,150);
  await db.exec(`reset role; insert into progress_entries(contact_id,metric_key,value_numeric) values ('${id(12)}','steps',300)`);
  await actor(2);
  assert.equal((await readMine(own))[0].current_value,450);
  await db.exec(`reset role; update wellness_challenges set starts_on=current_date+1,updated_at=clock_timestamp()`);
  await actor(2);
  const [closed] = await readMine(own);
  assert.equal(closed.current_value,0);
  assert.equal(closed.can_record,false);
  await assert.rejects(save(closed,900),{code:'42501'});
  await db.exec(`reset role; update wellness_challenges set starts_on=current_date,updated_at=clock_timestamp();
    update challenge_enrollments set status='paused' where id='${own}'`);
  await actor(2);
  await assert.rejects(save((await readMine(own))[0],250),{code:'42501'});
  await db.exec(`reset role; update client_access set status='suspended' where user_id='${id(2)}'`);
  await actor(2);
  await assert.rejects(readMine(null),{code:'42501'});
});
