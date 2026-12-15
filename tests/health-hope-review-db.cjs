'use strict';
// Disposable database. Provide @electric-sql/pglite@0.6.3 in NODE_PATH.
// Minimal contracts for the HHL environment absent from the recovered baseline.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {PGlite} = require('@electric-sql/pglite');
const {pgcrypto} = require('@electric-sql/pglite/contrib/pgcrypto');
const db = new PGlite({extensions:{pgcrypto}});
const id = n => '10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const first = async (sql,args=[]) => (await db.query('SELECT '+sql+' AS result',args)).rows[0].result;
const staff = (action,data = {}) => first('public.hhl_event_operations($1,$2)',[action,JSON.stringify(data)]);
const role = n => db.exec("set app.actor='"+id(n)+"'");
const setup = `
create role anon; create role authenticated; create role service_role;
create schema private; create schema auth; create schema extensions;
grant usage on schema private to authenticated;
create extension pgcrypto with schema extensions;
create table auth.users(id uuid primary key);
insert into auth.users values('${id(1)}'),('${id(2)}');
create function auth.uid() returns uuid language sql as $$select current_setting('app.actor')::uuid$$;
create function private.full_member_access() returns boolean language sql as $$select auth.uid()='${id(2)}'$$;
create function private.hhl_staff_allowed(boolean,uuid default null) returns boolean language sql as $$
 select auth.uid()='${id(1)}' and ($2 is null or $2='${id(3)}')$$;
create table public.contacts(id uuid primary key, first_name text,last_name text,email text,lifecycle_stage text);
create table public.staff_access(user_id uuid, contact_scope text);
create table public.workflow_records(id uuid primary key);
create table public.vitality_reports(id uuid primary key);
create table private.hhl_requests(request_id uuid,registration_id uuid);
create table private.affiliate_form_pins(id uuid,hhl_request_id uuid,source_surface text,created_at timestamptz,touch_id uuid);
create table private.affiliate_touches(id uuid, referral_profile_id uuid);
create table public.referral_profiles(id uuid,display_name text,referral_code text);
create table public.client_access(contact_id uuid,status text);
create table private.hhl_sessions(id uuid primary key, starts_at timestamptz, status text, public_note text,
 expired_at timestamptz, revision int, join_mode text, manual_join_url text);
create table private.hhl_registrations(id uuid primary key, session_id uuid,contact_id uuid,registered_at timestamptz,
 state text, attended_at timestamptz, attendance_status text, privacy_hold boolean, zoom_join_url text);
create view private.hhl_live_registrations as
 select *, null::text as first_name, null::text as last_name, null::text as email from private.hhl_registrations;
create view private.hhl_deliverable_registrations as select * from private.hhl_live_registrations where not privacy_hold;
create table private.hhl_jobs(id uuid primary key, kind text, registration_id uuid, state text, revision int,lease uuid,leased_at timestamptz);
create function public.hhl_service_command(text,jsonb) returns jsonb language sql as $$
 select jsonb_build_object('sessions',jsonb_agg(jsonb_build_object('id',id,'starts_at',starts_at,'status',status))) from private.hhl_sessions where status='published'$$;
create function public.hhl_staff_command(text,jsonb) returns jsonb language sql as $$
 select case when $1='session-save' then jsonb_build_object('session_id',$2->>'id')
  when $1='history' then (select jsonb_agg(jsonb_build_object('registration_id',id)) from private.hhl_registrations)
  else (select jsonb_build_object('sessions',jsonb_agg(jsonb_build_object('id',id))) from private.hhl_sessions) end$$;
insert into public.contacts values('${id(3)}','Rowan','Test','test@example.invalid','registered_guest'),
 ('${id(4)}','Outside','Scope','scope@example.invalid','registered_guest');
insert into private.hhl_sessions values('${id(5)}',now()+interval '5 minutes','published','Next',null,1,'manual','https://zoom.us/j/000000000'),
 ('${id(6)}',now()+interval '2 hours','draft','Hidden',null,1,'manual',null);
insert into private.hhl_registrations values ('${id(7)}','${id(5)}','${id(3)}',now(),'confirmed',null,'unreviewed',false,null),
 ('${id(8)}','${id(5)}','${id(4)}',now(),'confirmed',null,'unreviewed',false,null);
insert into private.hhl_jobs values ('${id(9)}','confirmation','${id(7)}','leased',1,'${id(10)}',now());
`;
async function run() {
  await db.exec(setup);
  const signatures = [
    'public.hhl_staff_registrants(jsonb)',
    'private.hhl_staff_registrants(jsonb)',
    'private.client_roadmap_issued_results(uuid,uuid,uuid)',
  ];
  const present = () => first('array(select to_regprocedure(signature) is not null from unnest($1::text[]) as signature)', [signatures]);
  assert.deepEqual(await present(), [false,false,false]);
  await db.exec(readFileSync(join(__dirname,'../supabase/migrations/20261215015537_restore_hhl_registrants_and_roadmap_results.sql'),'utf8'));
  assert.deepEqual(await present(), [true,true,true]);
  console.log('Isolated PostgreSQL, absent before and present after migration:', signatures.join(', '));
  await db.exec(readFileSync(join(__dirname,'../supabase/environment-migrations/hhl-preview/20261214173518_hhl_guest_sessions.sql'),'utf8'));
  await db.exec(readFileSync(join(__dirname,'../supabase/environment-migrations/hhl-preview/20261215170240_hhl_member_class_registration.sql'),'utf8'));
  await role(1);
  await staff('session-save',{id:id(5),guest_name:'Taylor',guest_topic:'A daily walk'});
  await db.exec('set role authenticated');
  const registrants = await staff('registrants');
  assert.deepEqual(registrants.people.map(p => p.contact_id), [id(3)]);
  assert.deepEqual(registrants.next_people.map(p => p.contact_id), [id(3)]);
  assert.equal(registrants.next_session.guest_name, 'Taylor');
  assert.equal((await first('public.hhl_staff_registrants()')).total, 1);
  await assert.rejects(staff('registrants', {offset:-1}), {code:'22023'});
  await db.exec('reset role');
  const offered = await first('public.hhl_public_sessions()');
  assert.equal(offered.sessions.length,1);
  assert.equal(offered.sessions[0].guest_name,'Taylor');
  assert.equal(offered.sessions[0].guest_topic,'A daily walk');
  assert.doesNotMatch(JSON.stringify(offered),/zoom\.us|example\.invalid|checked_in/);
  assert.equal(await first('public.hhl_email_invitation($1,$2)',[id(9),id(11)]),null);
  const invite = await first('public.hhl_email_invitation($1,$2)',[id(9),id(10)]);
  assert.equal(invite.guest_name,'Taylor');
  const checkIn = (token=invite.token) => first('public.hhl_email_join($1)',[token]);
  assert.equal(await checkIn(),null); // Job still leased
  await db.exec("update private.hhl_jobs set state='done',lease=null");
  assert.equal(await checkIn(id(9)+'.'+'0'.repeat(64)),null);
  for (const update of ["status='cancelled'","revision=2","starts_at=now()-interval '31 minutes'","starts_at=now()+interval '31 minutes'"]) {
    await db.exec('begin;update private.hhl_sessions set '+update);
    assert.equal(await checkIn(),null);
    await db.exec('rollback');
  }
  await db.exec("update private.hhl_registrations set privacy_hold=true");
  assert.equal(await checkIn(),null);
  await db.exec("update private.hhl_registrations set privacy_hold=false");
  assert.equal((await checkIn()).join_url,'https://zoom.us/j/000000000');
  await checkIn();
  assert.equal(await first('(select count(*)::int from private.hhl_email_checkins)'),1);
  const directory = await staff('guests',{session_id:id(5)});
  assert.equal(directory.people.length,1);
  assert.equal(directory.people[0].attended,1);
  assert.equal(directory.people[0].link_checkins,1);
  assert.equal((await staff('history',{contact_id:id(3)}))[0].attendance_method,'email_link');
  await db.exec("update private.hhl_registrations set attendance_status='no_show'");
  assert.equal((await staff('guests')).people[0].attended,0);
  await db.exec("update private.hhl_registrations set attendance_status='attended', attended_at=now()");
  assert.equal((await staff('guests')).people[0].link_checkins,0);
  assert.equal((await staff('guests')).people[0].attended,1);
  const plan = {title:'Weekly',repeat:'weekly',minutes:60,status:'published',eastern_start:'2022-01-03T19:00'};
  const saved = await staff('class-save', plan);
  await assert.rejects(staff('class-save',{...plan,id:saved.id,revision:0}),/class_revision_conflict/);
  await assert.rejects(staff('class-save',{...plan,eastern_start:'2026-03-08T02:30'}),/ambiguous_or_missing_time/);
  await assert.rejects(first('public.my_member_events()'),/insufficient_privilege/);
  await role(2);
  await db.exec('set role authenticated');
  await assert.rejects(first('public.hhl_staff_registrants()'), {code:'42501'});
  await assert.rejects(staff('guests'),/insufficient_privilege/);
  await assert.rejects(checkIn(),/permission denied/);
  await assert.rejects(first('private.hhl_email_token($1)',[id(9)]),/permission denied/);
  const schedule = await first('public.my_member_events()');
  assert.equal(schedule.filter(e => e.kind==='health_hope').length,1);
  assert.ok(schedule.some(e => e.guest_topic==='A daily walk'));
  const classes = schedule.filter(e => e.kind==='class');
  assert.ok(classes.length>=7 && classes.length<=9);
  const eastern = new Intl.DateTimeFormat('en-US',{weekday:'long',hour:'numeric',timeZone:'America/New_York'});
  assert.ok(classes.every(e => /Monday.*7 PM/.test(eastern.format(new Date(e.starts_at)))));
  assert.ok(classes.every(e => e.weekly && e.minutes===60));
  assert.doesNotMatch(JSON.stringify(schedule),/zoom\.us|example\.invalid|checked_in/);
  const firstClass = classes.find(row => Date.parse(row.starts_at)>Date.now());
  assert.ok(classes.every(row=>row.registered===false));
  const register = (row=firstClass) => first('public.register_my_group_class($1,$2)',[row.id,row.starts_at]);
  await assert.rejects(register({...firstClass,starts_at:new Date(Date.parse(firstClass.starts_at)+60000).toISOString()}), {code:'22023'});
  await assert.rejects(register(schedule.find(row=>row.kind==='health_hope')), {code:'22023'});
  await assert.rejects(register({...firstClass,starts_at:'2020-03-01T09:00Z'}), {code:'22023'});
  assert.equal(await register(),true);
  assert.equal(await register(),true);
  assert.deepEqual((await first('public.my_member_events()')).filter(row=>row.registered),[{...firstClass,registered:true}]);
  await assert.rejects(first('(select count(*) from private.hhl_class_registrations)'),{code:'42501'});
  await db.exec('reset role');
  assert.equal(await first('(select count(*)::int from private.hhl_class_registrations)'),1);
  await db.exec(`insert into auth.users values('${id(12)}');
    create or replace function private.full_member_access() returns boolean language sql as $$
    select auth.uid() in ('${id(2)}','${id(12)}')$$;`);
  await role(12);
  await db.exec('set role authenticated');
  assert.ok((await first('public.my_member_events()')).every(row=>!row.registered));
  await role(1);
  await assert.rejects(register(), {code:'42501'});
  await role(2);
  await db.exec('reset role; set role anon');
  await assert.rejects(register(), {code:'42501'});
  await db.exec("reset role; update private.hhl_group_classes set status='cancelled'; set role authenticated");
  await assert.rejects(register(), {code:'22023'});
  await db.exec("reset role; delete from private.hhl_registrations");
  assert.equal(await first('(select count(*)::int from private.hhl_email_checkins)'),0);
  console.log('HHL attendance, permissions, guest and schedule assertions passed.');
}
module.exports = {db,id,first,role,staff,setup};
if (require.main === module) run().catch(error=>{console.error(error.message,error.where,error.stack);process.exitCode=1;}).finally(()=>db.close());
