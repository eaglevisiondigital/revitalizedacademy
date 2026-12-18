// RVA_TEST_PGPORT=55432 node --test tests/coach-member-profile-db.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync, readdirSync} = require('node:fs');
const {Client} = require('pg');
const dir='supabase/environment-migrations/member-profile';
const file=readdirSync(dir).find(filename => filename.endsWith('_coach_member_profile_read.sql'));
const migration=readFileSync(dir+'/'+file,'utf8');
const id=n=>'12345678-1234-4000-8000-'+String(n).padStart(12,'0');

test('Coach profile enforces scope, separates memberships and supports both dashboard contracts', async t => {
  const connection={host:'127.0.0.1',user:'postgres',port:Number(process.env.RVA_TEST_PGPORT || 55439)};
  const database='rva_coach_profile_'+process.pid+'_'+Date.now();
  const admin=new Client({...connection,database:'postgres'});
  const db=new Client({...connection,database});
  await admin.connect();
  await admin.query('CREATE DATABASE '+database);
  t.after(async()=>{
    await db.end();
    await admin.query('DROP DATABASE '+database);
    await admin.end();
  });
  await db.connect();
  await db.query(readFileSync('tests/backend/platform.sql','utf8'));
  await db.query(`
    create schema private;
    grant usage on schema private to authenticated;
    create function private.habit_staff_access(uuid,boolean,boolean) returns boolean language sql as $$
      select auth.uid()='${id(1)}' and $1='${id(2)}' and not $2 and $3
    $$;
    create function private.review_member_profile(text,uuid,jsonb) returns jsonb language sql as $$
      select '{"answers":{"height":"180 cm"},"carried":{}}'::jsonb
    $$;
    create table public.client_access(contact_id uuid, membership_id uuid, user_id uuid, status text, needs_onboarding_claim boolean);
    insert into public.client_access values ('${id(2)}','${id(3)}','${id(4)}','active',false);
    create table public.client_memberships(id uuid,status text);
    insert into public.client_memberships values ('${id(3)}','active');
    create table public.progress_entries(id uuid,contact_id uuid,membership_id uuid,metric_key text,value_numeric numeric,recorded_at date);
    create table public.progress_metric_catalog(metric_key text,unit text);
    insert into public.progress_metric_catalog values ('weight','lb');
    insert into public.progress_entries values (gen_random_uuid(),'${id(2)}','${id(3)}','weight',155,current_date);
    create table public.client_goals(id uuid,contact_id uuid,membership_id uuid,title text,description text,status text,scope text,created_at date);
    insert into public.client_goals values (gen_random_uuid(),'${id(2)}','${id(3)}','Walk',null,'active','individual',current_date),
      (gen_random_uuid(),'${id(2)}','${id(5)}','Old',null,'active','individual',current_date);
    create table public.progress_photo_sets(id uuid,contact_id uuid,membership_id uuid,created_by uuid,label text);
    create table public.progress_photos(id uuid,set_id uuid,contact_id uuid,membership_id uuid,created_by uuid,storage_path text,mime_type text,file_size_bytes int,angle text,created_at date);
    insert into public.progress_photo_sets values ('${id(6)}','${id(2)}','${id(3)}','${id(4)}','Intake - Before');
    insert into public.progress_photos values (gen_random_uuid(),'${id(6)}','${id(2)}','${id(3)}','${id(4)}','${id(2)}/before.png','image/png',40,'other',current_date);
    insert into storage.objects(id,bucket_id,name,metadata) values (gen_random_uuid(),'progress-photos','${id(2)}/before.png','{"mimetype":"image/png","size":40}');
    ${migration}
    set role anon;
  `);
  const read=async(target=id(2))=>(await db.query('select public.coach_member_profile($1) as profile',[target])).rows[0].profile;
  await assert.rejects(read(),{code:'42501'});
  await db.query(`set role authenticated; set request.jwt.claim.sub='${id(4)}'`);
  await assert.rejects(read(),{code:'42501'});
  await db.query(`set request.jwt.claim.sub='${id(1)}'`);
  await assert.rejects(read(id(7)),{code:'42501'});
  const profile=await read();
  assert.equal(profile.height,'180 cm');
  assert.equal(profile.weight,'155 lb');
  assert.deepEqual(profile.goals.map(g=>g.title),['Walk']);
  assert.equal(profile.photos.progress_before,id(2)+'/before.png');
  await db.query(`
    reset role;
    create function public.member_intake_state() returns jsonb language sql as $$select '{}'::jsonb$$;
    create function private.member_intake_body_measurements(uuid,uuid) returns jsonb language sql as $$select '{"height_cm":171,"weight_kg":70}'::jsonb$$;
    create function private.member_intake_vitals_snapshot(uuid,uuid) returns jsonb language sql as $$select '{"blood_pressure":{"systolic":120,"diastolic":80},"resting_pulse":{"value":65}}'::jsonb$$;
    create table private.member_intake_reported_ages(contact_id uuid,age_years int);
    insert into private.member_intake_reported_ages values ('${id(2)}',35);
    create table private.member_device_connection_profiles(contact_id uuid,membership_id uuid,ownership text,device_type text,device_name text);
    insert into private.member_device_connection_profiles values ('${id(2)}','${id(3)}','yes','band','Tracker');
    create table private.member_intake_checkpoints(contact_id uuid,membership_id uuid,item text,status text);
    insert into private.member_intake_checkpoints values ('${id(2)}','${id(3)}','progress_after','skipped');
    set role authenticated;
  `);
  const full=await read();
  assert.equal(full.age,'35');
  assert.equal(full.height,'171 cm');
  assert.equal(full.weight,'70 kg');
  assert.equal(full.resting_pulse.value,65);
  assert.equal(full.blood_pressure.systolic,120);
  assert.equal(full.wearable.name,'Tracker');
  assert.equal(full.items.progress_after,'skipped');
  await db.query("reset role; update public.client_access set needs_onboarding_claim=true; set role authenticated");
  await assert.rejects(read(),{code:'42501'});
});
