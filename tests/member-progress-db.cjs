'use strict';
// Local only. Use the same PostgreSQL test cluster and roles as test:backend.
// RVA_PROGRESS_READER may name an audited schema-only pg_get_functiondef
// export for the exact member-app reader, absent from the recovery baseline.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {Client} = require('pg');
const {createHash} = require('node:crypto');
const id = n => '12345678-1234-4000-8000-'+String(n).padStart(12,'0');
const migration = readFileSync('supabase/environment-migrations/member-app/20261215131034_progress_scheduled_habits.sql','utf8');

test('member Progress counts weekly due dates, prior targets, missing check-ins and contact scope', async t => {
  const connection = {host:'127.0.0.1',user:'postgres',port:Number(process.env.RVA_TEST_PGPORT||55439)};
  const admin = new Client({...connection,database:'postgres'});
  await admin.connect();
  const database = 'rva_progress_'+process.pid+'_'+Date.now();
  const db = new Client({...connection,database});
  let created = false;
  t.after(async () => {
    try {
      await db.end();
      if (created) await admin.query('DROP DATABASE '+database);
    } finally { await admin.end(); }
  });
  await admin.query('CREATE DATABASE '+database);
  created = true;
  await db.connect();
  await db.query(`
    create schema private;
    create schema auth;
    grant usage on schema private, auth to authenticated;
    create function auth.uid() returns uuid language sql stable as $$select current_setting('test.actor')::uuid$$;
    create function private.client_surface_contact() returns uuid language sql stable as $$select auth.uid()$$;
    create function private.client_surface_staff_access(uuid) returns boolean language sql as $$select false$$;
    create function private.habit_member_access(uuid) returns boolean language sql stable as $$select $1=auth.uid()$$;
    create function private.habit_staff_access(uuid,boolean,boolean) returns boolean language sql as $$select false$$;
    create table public.client_habits(id int,contact_id uuid,starts_on date,ends_on date,frequency text,status text,target_per_period numeric);
    create table public.habit_checkins(id uuid,habit_id int,contact_id uuid,checkin_date date,value numeric);
    create table private.habit_previous_targets(checkin_id uuid,target numeric);
    revoke all on private.habit_previous_targets from public,authenticated;
    insert into client_habits values
      (1,'${id(1)}',current_date-1,null,'daily','active',1),
      (2,'${id(1)}',current_date-7,null,'weekly','active',1),
      (3,'${id(1)}',current_date+1,null,'weekly','active',1),
      (4,'${id(1)}',current_date-7,current_date-5,'daily','paused',1),
      (5,'${id(2)}',current_date-7,null,'daily','active',1);
    insert into habit_checkins values
      ('${id(11)}',1,'${id(1)}',current_date,1),
      ('${id(12)}',1,'${id(1)}',current_date-1,1),
      ('${id(13)}',4,'${id(1)}',current_date-6,1),
      ('${id(14)}',5,'${id(2)}',current_date-1,1);
    insert into private.habit_previous_targets values ('${id(12)}',2),('${id(13)}',1),('${id(14)}',1);
    create table health_observations(id uuid,observed_at timestamptz,value_numeric numeric,unit text,metric_key text,contact_id uuid);
    create table health_metric_catalog(metric_key text, unit text);
    create table progress_entries(id uuid,recorded_at timestamptz,value_numeric numeric,metric_key text,contact_id uuid,metadata jsonb);
    create table progress_metric_catalog(metric_key text, unit text);
    create table client_meal_plan_items(scheduled_date date,status text,meal_plan_id uuid,contact_id uuid);
    create table client_meal_plans(id uuid,contact_id uuid,status text);
    create table nutrition_logs(adherence_percent numeric,contact_id uuid,log_date date,source text);
    grant select on all tables in schema public to authenticated;
    -- Minimal contract of the daily-only source used in the recovered reader.
    create function private.client_surface_daily_habits(uuid,date,date)
      returns table(day date,completed boolean) language sql stable as $$
      select d.day,coalesce(c.value>=h.target_per_period,false)
      from public.client_habits h cross join (select $2 + n as day from generate_series(0,$3-$2) n) d
      left join public.habit_checkins c on c.habit_id=h.id and c.contact_id=h.contact_id and c.checkin_date=d.day
      where h.contact_id=$1 and h.frequency='daily' and (h.status='active' or c.id is not null)
        and h.starts_on<=d.day and (h.ends_on is null or h.ends_on>=d.day)
    $$;
    create function private.client_surface_progress(p_contact_id uuid,p_days integer,p_end_date date,p_time_zone text,p_staff boolean)
      returns jsonb language plpgsql stable set search_path='' as $$begin return null; end;$$;
  `);
  await assert.rejects(db.query(migration), /Reconcile the installed Progress reader/);
  await db.query('rollback');
  if (process.env.RVA_PROGRESS_READER) {
    const reader = readFileSync(process.env.RVA_PROGRESS_READER,'utf8').trim();
    assert.equal(createHash('sha256').update(reader).digest('hex'),'87e21965f45f3add8ec9444ec0de4a282f58eb4d4a12fd184e41a4bec7659b18');
    await db.query(reader);
    await db.query(`set role authenticated; set test.actor='${id(1)}'`);
    const before = (await db.query(
      "select private.client_surface_progress($1,1,current_date,'UTC',false) as data",[id(1)]
    )).rows[0].data.habits;
    assert.deepEqual(before.map(d=>[d.completed,d.total]),[[1,1]]);
    await db.query('reset role');
    await db.query(migration);
  } else {
    // Exercise the actual aggregate and helper even when the environment
    // function is unavailable. The deployment guard is never disabled.
    const helper = migration.slice(migration.indexOf('CREATE FUNCTION'),migration.indexOf('-- Only replace'));
    const aggregate = migration.split('$new$')[1];
    await db.query(helper+`
      create or replace function private.client_surface_progress(p_contact_id uuid,p_days integer,p_end_date date,p_time_zone text,p_staff boolean)
      returns jsonb language plpgsql stable set search_path='' as $$
      declare start_date date:=p_end_date-p_days+1;
      begin
        if p_contact_id is distinct from private.client_surface_contact() then raise insufficient_privilege; end if;
        return jsonb_build_object('habits',(select jsonb_agg(h order by day) from (${aggregate}) h));
      end;$$;`);
  }
  await db.query(`set role authenticated; set test.actor='${id(1)}'`);
  const read = async actor => (await db.query(
    "select private.client_surface_progress($1,8,current_date,'UTC',false) as data",[actor]
  )).rows[0].data.habits;
  const days = await read(id(1));
  assert.deepEqual(days.map(d=>[d.completed,d.total]),[[0,1],[1,1],[0,1],[1,2]]);
  await assert.rejects(read(id(2)),{code:'42501'});
  await assert.rejects(db.query('select * from private.habit_previous_targets'),{code:'42501'});
  const result = async n => (await db.query('select private.progress_previous_result($1) as met',[id(n)])).rows[0].met;
  assert.equal(await result(12),false);
  assert.equal(await result(13),true);
  assert.equal(await result(14),null);
  await db.query(`set test.actor='${id(2)}'`);
  assert.equal(await result(14),true);
  assert.equal(await result(12),null);
  assert.equal((await db.query("select has_function_privilege('anon','private.progress_previous_result(uuid)','execute') allowed")).rows[0].allowed,false);
});
