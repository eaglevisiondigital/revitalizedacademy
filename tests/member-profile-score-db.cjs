'use strict';
// Run from the repository root with @electric-sql/pglite@0.6.3 on NODE_PATH.
// Local fixtures only. No credentials or network access are needed.
const {PGlite}=require('@electric-sql/pglite');
const {readFileSync, readdirSync}=require('node:fs');

const assert=require('node:assert/strict');
const db=new PGlite(), read=p=>readFileSync(p,'utf8');
const sql=n=>read('supabase/migrations/'+readdirSync('supabase/migrations').find(x=>x.endsWith(n+'.sql')));
const id=n=>'68141214-0000-4000-8000-0000000000'+String(n).padStart(2,'0');
const actor=i=>db.exec("set app.actor='"+id(i)+"'");
const call=async(op,target=null,payload={})=>(await db.query('select public.review_member_profile($1,$2,$3) as result',[op,target&&id(target),JSON.stringify(payload)])).rows[0].result;
async function memberProfileFixture() {
await db.exec(`
create role authenticated; create role anon; create role service_role;
create schema private;create schema auth;
grant usage on schema private,auth to authenticated;
create table auth.users(id uuid primary key);
insert into auth.users values('${id(2)}');
create function auth.uid() returns uuid language sql as $$select current_setting('app.actor')::uuid$$;
create table contacts(id uuid primary key,first_name text,last_name text,email text);
create table client_access(contact_id uuid,user_id uuid,status text,membership_id uuid,needs_onboarding_claim boolean);
create table client_memberships(id uuid,activation_id uuid,status text,primary_contact_id uuid);
create table journey_enrollment_activations(id uuid,access_status text,contact_id uuid);
create table staff_access(user_id uuid,role text);
create table client_coach_assignments(contact_id uuid,coach_user_id uuid,status text);
create function private.enrollment_gates_complete(journey_enrollment_activations) returns boolean language sql as $$select true$$;
create function private.active_staff_session() returns boolean language sql as $$select auth.uid()='${id(2)}'$$;
create function private.staff_can_access_contact(uuid,uuid) returns boolean language sql as $$select true$$;
create function private.staff_has_permission(uuid,text) returns boolean language sql as $$select true$$;
create table private.vitality_assessment_drafts(id uuid default gen_random_uuid(),contact_id uuid,workflow_id uuid,recipient text,status text,verified_at timestamptz,
completed_at timestamptz,updated_at timestamptz default now(),snapshot jsonb,identity jsonb);
create table workflow_records(id uuid primary key,contact_id uuid,user_id uuid,workflow_type text,status text,current_step text,completion_percent int,started_at timestamptz,completed_at timestamptz);
create table contact_journeys(id uuid, contact_id uuid);
create table vitality_reports(id uuid primary key,contact_id uuid,workflow_id uuid,journey_id uuid,status text,approved_by uuid,approved_at timestamptz,sent_at timestamptz,created_at timestamptz default now());
insert into contacts values('${id(13)}','Test','A','a@example.invalid'),('${id(14)}','Test','B','b@example.invalid');
insert into client_access values('${id(13)}','${id(3)}','active','${id(23)}',false),('${id(14)}','${id(4)}','active','${id(24)}',false);
insert into client_memberships select membership_id,membership_id,'active',contact_id from client_access;
insert into journey_enrollment_activations select membership_id,'active',contact_id from client_access;
insert into staff_access values('${id(2)}','coach');
insert into client_coach_assignments values('${id(13)}','${id(2)}','active');
`);
const helpers=sql('scoped_habit_tracking');
await db.exec(helpers.slice(helpers.indexOf('CREATE FUNCTION'),helpers.indexOf('CREATE FUNCTION private.habit_membership_matches')));
const vitality=sql('vitality_assessment_staff_review');
await db.exec(vitality.slice(vitality.indexOf('create or replace function private.vitality_snapshot_values'),vitality.indexOf('create or replace function private.vitality_snapshot_first_text')));
// Keep the MK4 fixture but install the actual version store and issued-result
// reader before the profile migration.
await db.exec(sql('restore_hhl_registrants_and_roadmap_results'));
await db.exec(`
create table private.mk4_profiles(contact_id uuid primary key,answers jsonb,revision int,completed_at timestamptz);
create function private.mk4_intake(op text,target uuid,payload jsonb) returns jsonb language plpgsql set search_path='' as $$
declare cid uuid; p private.mk4_profiles; d private.vitality_assessment_drafts; f jsonb;
begin
  select contact_id into strict cid from public.client_access where user_id=auth.uid();
  if target is not null or private.habit_member_access(cid) is not true then raise insufficient_privilege; end if;
  select * into p from private.mk4_profiles where contact_id=cid;
  select * into d from private.vitality_assessment_drafts where contact_id=cid and status='completed' and verified_at is not null
    and snapshot->>'pathway'='Adult' and private.vitality_snapshot_values(snapshot,'assessment_for')='["Myself"]'::jsonb;
  select jsonb_object_agg(k,private.vitality_snapshot_values(d.snapshot,k)) into f from jsonb_object_keys(d.snapshot->'fields') k;
  if op='save' then
    if coalesce(p.revision,0) is distinct from (payload->>'revision')::int or d.id::text is distinct from payload->>'source' then
      raise exception 'Stale profile' using errcode='40001';
    end if;
    insert into private.mk4_profiles values(cid,payload->'answers',coalesce(p.revision,0)+1,null)
    on conflict(contact_id) do update set answers=excluded.answers,revision=excluded.revision,completed_at=null returning * into p;
  end if;
  return jsonb_build_object('revision',coalesce(p.revision,0),'answers',coalesce(p.answers,'{}'),'completed',p.completed_at,
    'source',d.id,'roadmap',coalesce(f,'{}'),'carried',jsonb_strip_nulls(jsonb_build_object('health3',f#>>'{most_concerning_symptoms,0}')));
end $$;
revoke all on function private.mk4_intake(text,uuid,jsonb) from public;
insert into workflow_records(id,contact_id,user_id,workflow_type,status,completed_at)
select ('68141214-0000-4000-8000-00000000003'||right(contact_id::text,1))::uuid,
 contact_id,user_id,'vitality_assessment','completed',now()-interval '1 day' from client_access;
insert into private.vitality_assessment_drafts(contact_id,workflow_id,status,verified_at,completed_at,snapshot)
select contact_id,id,'completed',now(),now(),'{"pathway":"Adult","fields":{
  "assessment_for":[{"type":"radio","value":"Myself","checked":true}],
  "primary_goals":[{"type":"checkbox","checked":true,"value":"Energy"},{"type":"checkbox","checked":true,"value":"Sleep"},{"type":"checkbox","checked":true,"value":"Mobility"}],
  "most_concerning_symptoms":[{"type":"textarea","value":"Afternoon tiredness"}]
 }}'::jsonb from workflow_records;
insert into vitality_reports(id,contact_id,workflow_id,status,approved_at,sent_at)
values('${id(44)}','${id(14)}','${id(34)}','sent',now(),now());
insert into private.vitality_roadmap_versions(report_id,contact_id,source_workflow_id,version,state,approved_snapshot,
  scoring_version,approved_by,approved_at,released_at) values
 ('${id(44)}','${id(14)}','${id(34)}',1,'released','{"score":78,"internal":"private"}','test','${id(2)}',now(),now()),
 ('${id(44)}','${id(14)}','${id(34)}',2,'released','{"score":90}','test','${id(2)}',now(),now()+interval '1 day'),
 ('${id(44)}','${id(14)}','${id(34)}',3,'draft','{"score":95}',null,null,null,null);
`);
const issued = async (contact, workflow) => (await db.query(
  'select private.client_roadmap_issued_results($1,$2,$3) as result',[id(44),id(contact),id(workflow)]
)).rows[0].result;
assert.deepEqual(await issued(14,34), {score:78});
assert.equal(await issued(13,34), null);
assert.equal(await issued(14,33), null);
await assert.rejects(db.exec("update private.vitality_roadmap_versions set state='draft' where version=1"),{code:'55000'});
await db.exec(read('supabase/environment-migrations/member-profile/20261214173540_member_profile_starting_score.sql'));
const healthSql=read('supabase/environment-migrations/member-profile/20261214201050_member_health_questions.sql');
await db.exec(healthSql);
await db.exec('set role authenticated');
return { db, actor, call, health, id, issued, healthSql };
}

module.exports = memberProfileFixture;
if (require.main === module) (async()=>{
const { issued, healthSql } = await memberProfileFixture();
await actor(3);
await assert.rejects(issued(14,34), {code:'42501'});
await assert.rejects(db.query('select * from private.vitality_roadmap_versions'), {code:'42501'});
const m=await call('summary');
assert.equal(m.starting_score,null);
assert.equal(m.items.height,'pending');
assert.equal(m.items.goals,'completed');
let p=await call('read');
assert.equal(p.carried.health3,'Afternoon tiredness');
assert.equal(p.carried.discovery10,'Energy, Sleep, Mobility');
assert.equal(p.roadmap,undefined);
await assert.rejects(call('read',14));
await assert.rejects(call('assign',13,{score:70}));
await assert.rejects(call('score',13));
await assert.rejects(call('measurement',null,{metric:'height',value:900}));
await call('measurement',null,{metric:'height',value:170});
await assert.rejects(call('measurement',null,{metric:'height',value:155}));
p=await call('read');
assert.equal(p.answers.height,'170 cm');
assert.equal((await call('summary')).items.height,'completed');
await assert.rejects(call('finish',null,p));
await assert.rejects(call('save',null,{...p,answers:{lead1:'No'}}));
for(const [pre,start,end] of [['basic',1,4],['discovery',1,63],['health',2,133],['rating',1,12]])for(let n=start;n<=end;n++)if(!p.carried[pre+n])p.answers[pre+n]='4';
p.answers.weight='71 kg';
const finished=await call('finish',null,p);assert(finished.completed);
assert.equal((await call('summary')).next_section,null);
await assert.rejects(call('save',null,p));
await actor(2);
await assert.rejects(call('score',14));
await assert.rejects(call('assign',13,{score:101}));
await assert.rejects(call('assign',13,{score:'99'}));
await assert.rejects(call('assign',13,{score:-1}));
await assert.rejects(call('assign',13,{score:0.111}));
let score=await call('assign',13,{score:0});assert.equal(score.starting_score,0);
await assert.rejects(call('assign',13,{score:40}));
score=await call('assign',13,{assignment_id:score.assignment_id,score:54.25});
await actor(3);assert.equal((await call('summary')).starting_score,54.25);
await actor(4);assert.equal((await call('summary')).starting_score,78);
await db.exec(`reset role; update private.vitality_assessment_drafts
  set snapshot=jsonb_set(snapshot,'{fields,assessment_for,0,value}','"My spouse"') where contact_id='${id(14)}';set role authenticated`);
assert.equal((await call('summary')).starting_score,null);
assert.equal((await call('read')).carried.health3,undefined);
await db.exec(`reset role;
  create function public.member_intake_state() returns jsonb language sql as $$select '{"age":"pending","height":"completed","weight":"completed"}'::jsonb$$;
  create function public.get_my_intake_body_measurements() returns jsonb language sql as $$select '{"height_cm":175,"weight_kg":70}'::jsonb$$;
  set role authenticated`);
const body=await call('read');
assert.equal(body.carried.height,'175 cm');
assert.equal(body.carried.weight,'70 kg');
assert.equal((await call('summary')).items.age,'pending');
await assert.rejects(call('measurement',null,{metric:'height',value:160}));
await db.exec(`reset role;
  insert into vitality_reports(id,contact_id,workflow_id,status,approved_at,sent_at)
    values('${id(43)}','${id(13)}','${id(33)}','sent',now(),now());
  insert into private.vitality_roadmap_versions(report_id,contact_id,source_workflow_id,version,state,approved_snapshot,
    scoring_version,approved_by,approved_at,released_at)
    values('${id(43)}','${id(13)}','${id(33)}',1,'released','{"score":78}','test','${id(2)}',now(),now());
  set role authenticated`);
await actor(3);assert.equal((await call('summary')).starting_score,78);
await actor(2);assert.equal((await call('score',13)).can_assign,false);await assert.rejects(call('assign',13,{score:95}));
await assert.rejects(db.query('select * from private.coach_starting_scores'));
await assert.rejects(db.query('select private.member_starting_score($1,$2)',[id(13),id(3)]));
await testHealthQuestions(healthSql);
await db.exec(`reset role;update client_access set status='suspended';set role authenticated`);
await actor(3);await assert.rejects(call('summary'));await assert.rejects(health('read'));
console.log('Member profile, guided Health Score inputs, coach and issued score checks passed.');
await db.close();
})().catch(e=>{console.error(e.message,e.where,e.detail,e.position,e.stack?.slice(0,1200));process.exit(1);});

async function health(op, payload={}) {
  const result = await db.query('select public.member_health_questions($1,$2) as result',[op, JSON.stringify(payload)]);
  return result.rows[0].result;
}

async function testHealthQuestions(healthSql) {
  // An assigned coach has no member route. Service and anonymous roles have no execute grant.
  await assert.rejects(health('read'));
  await db.exec('set role anon');
  await assert.rejects(health('summary'));
  await db.exec('set role service_role');
  await assert.rejects(health('read'));
  await db.exec('set role authenticated');
  await actor(3);
  await assert.rejects(db.query('select * from private.member_roadmap_supplements'));
  await assert.rejects(health('read',{target:id(14)}));
  await assert.rejects(health('assign',{score:100}));
  const summary = await health('summary');
  assert.equal(summary.roadmap_missing,true);
  assert.equal(summary.roadmap,undefined);
  assert.equal(summary.answers,undefined);
  assert.equal(summary.starting_score,78);

  await db.exec(`
    reset role;
    insert into workflow_records(id,contact_id,user_id,workflow_type,status)
    values ('${id(35)}','${id(13)}','${id(3)}','vitality_assessment','in_progress');
    insert into private.vitality_assessment_drafts(contact_id,workflow_id,status,verified_at,snapshot)
    values ('${id(13)}','${id(35)}','draft',now(),'{"pathway":"Adult","section":2,"fields":{
      "assessment_for":[{"type":"radio","value":"Myself","checked":true}],
      "most_concerning_symptoms":[{"type":"textarea","value":"   "}],
      "diagnosed_conditions":[{"type":"radio","value":"Yes","checked":false}],
      "water_source":[{"type":"select-one","value":"Historical response"}],
      "qol_sleep":[{"type":"range","value":5}],
      "cognitive_attention":[{"type":"range","value":5}],
      "training_sessions_weekly":[{"type":"select-one","value":0}],
      "unknown_field":[{"type":"textarea","value":"Omit"}]
    }}');
    set role authenticated`);
  let profile = await health('read');
  assert.ok(profile.completed);
  assert.deepEqual(profile.roadmap.most_concerning_symptoms,['Afternoon tiredness']);
  assert.deepEqual(profile.roadmap.water_source,['Historical response']);
  assert.deepEqual(profile.roadmap.qol_sleep,[5]);
  assert.deepEqual(profile.roadmap.training_sessions_weekly,[0]);
  for(const k of ['unknown_field','diagnosed_conditions','cognitive_attention']) assert.equal(profile.roadmap[k],undefined);

  // A valid member session is not authority for unrelated, unverified or proxy drafts.
  for (const predicate of [
    "update private.vitality_assessment_drafts set verified_at=null",
    `update private.vitality_assessment_drafts set snapshot=jsonb_set(snapshot,'{pathway}','"Child"')`,
    `update private.vitality_assessment_drafts set snapshot=jsonb_set(snapshot,'{fields,assessment_for,0,value}','"My child"')`,
    "update public.workflow_records set status='abandoned'",
    `update public.workflow_records set user_id='${id(4)}'`,
    `update public.workflow_records set contact_id='${id(14)}'`
  ]) {
    const key=predicate.includes('workflow_records')?'id':'workflow_id';
    await db.exec(`begin; reset role; ${predicate} where ${key}='${id(35)}'; set role authenticated`);
    assert.equal((await health('read')).roadmap.water_source,undefined);
    await db.exec('rollback');
  }

  const patch = ({revision,source,roadmap_revision}, roadmap) =>
    health('roadmap',{revision,source,roadmap_revision,roadmap});
  const consent = {assessment_consent:['Yes, continue'],disclaimer_acknowledgment:['Acknowledged']};
  await assert.rejects(patch(profile,{hydration_symptoms:['Dry mouth']}),{code:'22023'});
  await assert.rejects(patch({...profile,source:id(99)},consent),{code:'40001'});
  await assert.rejects(patch({...profile,revision:profile.revision+1},consent),{code:'40001'});
  const previous = profile;
  profile = await patch(profile,consent);
  assert.equal(profile.roadmap_revision,1);
  await assert.rejects(patch(previous,{hydration_symptoms:['Dry mouth']}),{code:'40001'});
  await assert.rejects(patch(profile,{water_source:['Other']}),{code:'40001'});
  for (const bad of [
    {starting_score:['80']}, {health3:['x']}, {ninety_day_goal:'x'},
    {ninety_day_goal:['  ']}, {ninety_day_goal:['x'.repeat(3001)]},
    {cognitive_memory:['0']}, {cognitive_memory:['11']}, {cognitive_memory:[2]},
    {hydration_symptoms:['Dry mouth','Dry mouth']},
    {hydration_symptoms:['Dry mouth','None of these']},
    {hydration_symptoms:['Incorrect']}, {hydration_dry_mouth_frequency:['Often']},
    {hormone_pathway:['Male'],hormone_pregnancy_symptoms:['Nausea'],hormone_pregnancy_nausea_frequency:['Often']},
    {regular_supplements:['No'],regular_supplements_details:['Invalid follow-up']}
  ]) await assert.rejects(patch(profile,bad),{code:'22023'});

  profile=await patch(profile,{
    ninety_day_goal:['Keep moving'], hydration_symptoms:['Dry mouth'],
    hydration_dry_mouth_frequency:['Sometimes'], hydration_dry_mouth_disruption:['Mild'],
    hormone_pathway:['Pregnant'], hormone_pregnancy_symptoms:['Nausea'],
    hormone_pregnancy_nausea_frequency:['Often'],hormone_pregnancy_nausea_disruption:['Mild'],
    hormone_pregnancy_nausea_duration:['2–3 months'],pregnancy_trimester:['Prefer not to answer']
  });
  assert.equal(profile.roadmap_revision,2);
  assert.deepEqual((await health('read')).roadmap,profile.roadmap);

  // Fill every other applicable question, leaving a single nested gap.
  const manifest=JSON.parse(healthSql.split('$catalog$')[1]);
  const answers={};
  for(const [key,field] of Object.entries(manifest)) {
    if(key==='_symptomDetails'||profile.roadmap[key])continue;
    if(field.when) {
      const parent=profile.roadmap[field.when.key]||answers[field.when.key]||[];
      if(!parent.some(value=>field.when.values.includes(value)))continue;
    }
    answers[key]=[field.symptom?'None of these':field.kind==='range'?'7':field.options?.[0]||'Sample answer'];
  }
  profile=await patch(profile,answers);
  assert.equal((await health('summary')).roadmap_missing,true);
  profile=await patch(profile,{hydration_dry_mouth_duration:['Less than 2 weeks']});
  assert.equal(profile.roadmap_missing,false);
  assert.equal((await health('summary')).roadmap_missing,false);
  assert.equal((await call('summary')).starting_score,78);
  assert.equal((await call('read')).revision,previous.revision);

  // The other member's proxy assessment and our supplement are both excluded.
  await actor(4);
  let other=await health('read');
  assert.deepEqual(other.roadmap,{});
  await assert.rejects(patch(other,{assessment_for:['My spouse']}),{code:'22023'});
  await assert.rejects(patch(other,{...consent,ninety_day_goal:['Test']}),{code:'22023'});
  await call('save',null,{source:other.source,revision:other.revision,answers:{health3:'Intake symptoms'}});
  other=await health('read');
  assert.deepEqual(other.roadmap.most_concerning_symptoms,['Intake symptoms']);
  assert.equal(other.roadmap_revision,0);
  assert.equal((await health('summary')).starting_score,null);

  await db.exec(`reset role;
    create or replace function public.member_intake_state() returns jsonb language sql as $$select '{"goals":"skipped"}'::jsonb$$;
    set role authenticated`);
  other=await patch(other,{...consent,assessment_for:['Myself'],ninety_day_goal:['Balance']});
  assert.equal(other.items.goals,'completed');
  assert.equal((await health('summary')).items.goals,'completed');
  assert.equal((await health('summary')).starting_score,null);
}
