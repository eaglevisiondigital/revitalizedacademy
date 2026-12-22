'use strict';
// Runs only in a new disposable production-lineage PostgreSQL database with
// the core migration. The member-app schema is a separate optional track.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync:read}=require('node:fs');
const {Client}=require('pg');
const {randomUUID}=require('node:crypto');
if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1')
  throw new Error('Disposable loopback database required');

test('member days preserve legacy credit and reject stale, unauthorized and ambiguous saves',async t=>{
  const db=new Client();
  await db.connect();
  t.after(async()=>{await db.query('rollback');await db.end()});
  const first=async (sql,args=[])=> (await db.query(sql,args)).rows[0];
  for (const file of ['tests/fixtures/member-days.sql',
      'supabase/environment-migrations/member-app/20261214232415_challenge_detail_progress.sql',
      'supabase/environment-migrations/member-app/20261216155252_member_local_days.sql']) {
    await db.query(read(file,'utf8'));
  }
  const nutrition='supabase/environment-migrations/client-nutrition/';
  for (const file of ['tests/fixtures/nutrition-days.sql',
      nutrition+'20261216001621_nutrition_target_sources.sql',
      nutrition+'20261216002724_nutrition_diary_signals.sql',
      nutrition+'20261216003156_member_advisor_nutrition.sql',
      'tests/fixtures/diary-day-reader.sql', nutrition+'20261216155320_nutrition_local_days.sql']) {
    await db.query(read(file,'utf8'));
  }
  const owner=randomUUID(),member=randomUUID(),other=randomUUID();
  const east='Pacific/Kiritimati', west='Pacific/Pago_Pago';
  const days=await first("select (statement_timestamp() at time zone $1)::date::text east,(statement_timestamp() at time zone $2)::date::text west",[east,west]);
  assert.notEqual(days.east,days.west);
  const [zone, today] = [east,days.east];
  await db.query('begin');
  await db.query(`insert into public.staff_permission_catalog(permission_key,label,category)
    values ('learning.manage','Manage content','Content') on conflict do nothing;
    insert into public.staff_role_permission_defaults(role,permission_key,allowed)
    values ('owner','learning.manage',true) on conflict do nothing;`);
  for(const id of [owner,member,other]){
    await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,id+'@example.invalid']);
    if(id===owner)await db.query("insert into staff_access(user_id,role) values($1,'owner')",[id]);
  }
  const {contact_id:contact}=await first('select contact_id from profiles where user_id=$1',[member]);
  const {id:membership}=await first(`insert into public.client_memberships(primary_contact_id,program_code,status)
    values ($1,'holistic-foundations','active') returning id`,[contact]);
  await db.query("insert into client_access(membership_id,contact_id,user_id,status,needs_onboarding_claim) values($1,$2,$3,'active',false)",[membership,contact,member]);
  const {id:mission}=await first("insert into private.health_missions(membership_id,contact_id,starts_on) values($1,$2,$3::date-9) returning id",[membership,contact,today]);
  await db.query('insert into private.health_mission_milestones select $1, n, n::text from generate_series(10,40,10)n',[mission]);
  await db.query("insert into private.health_mission_habits(mission_id,end_day,position,title) select $1, d,n,'Walk '||n from generate_series(10,40,10)d cross join generate_series(1,4)n",[mission]);
  const {id:habit}=await first('select id from private.health_mission_habits where end_day=10 and position=1');
  const {id:future}=await first('select id from private.health_mission_habits where end_day=20 and position=1');

  // Supabase may reject function-level SET for custom configuration names.
  // Verify the entire RPC surface, including the grants and fixed search path.
  const wrappers = await first(`select count(*)::int n,
      bool_and(not p.prosecdef and p.proconfig = array['search_path=""']
        and has_function_privilege('authenticated', p.oid, 'execute')
        and not has_function_privilege('anon', p.oid, 'execute')
        and not has_function_privilege('service_role', p.oid, 'execute')) safe
    from pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('challenge_owner_progress','member_challenges','get_my_health_mission',
        'set_my_health_mission_habit','get_my_client_nutrition','get_my_advisor_nutrition')
      and 'p_time_zone' = any(p.proargnames)`);
  assert.deepEqual(wrappers, {n:8,safe:true});

  async function as(actor,sql,params=[]){
    await db.query('savepoint attempt');
    try{
      await db.query('set local role '+(actor?'authenticated':'anon'));
      await db.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)",[actor||'',actor?'authenticated':'anon']);
      const result=await first(sql,params);
      await db.query('reset role');
      return result?.result;
    }catch(e){await db.query('rollback to attempt');throw e}
    finally{await db.query('release attempt')}
  }
  const readMission=(actor=member,z=zone)=>as(actor,'select public.get_my_health_mission($1) result',[z]);
  const save=(done,day=today,actor=member,id=habit,z=zone)=>as(actor,
    'select public.set_my_health_mission_habit($1,$2,$3,$4) result',[id,done,day,z]);
  const score=()=>as(member,'select public.get_my_habit_progress($1,$2) result',[today,zone]);
  const status=state=>state.milestones[0].habits[0];
  const denied=op=>assert.rejects(op,{code:'42501'});
  const invalid=op=>assert.rejects(op,{code:'22023'});
  await denied(readMission(null));
  await denied(save(true,today,other));
  await denied(as(member,'select * from private.health_mission_checkins'));
  await invalid(save(true,today,member,future));
  for (const z of [null,'','CST','+10','Not/AZone']) await invalid(readMission(member,z));
  assert.equal(await readMission(other),null);
  // Nested calls must preserve the caller's zone on success and error.
  const currentZone = async () => (await first("select current_setting('rva.browser_zone',true) v")).v;
  await db.query("select set_config('rva.browser_zone',$1,true)",[west]);
  const before=await readMission();
  assert.equal(await currentZone(),west);
  await assert.rejects(save(true,days.west),{code:'PT409'});
  assert.equal(await currentZone(),west);
  await db.query("select set_config('rva.browser_zone','',true)");
  assert.equal(before.current_day,10);
  assert.equal(before.today,today);
  assert.equal(before.milestones[0].status,'active');
  assert.equal((await readMission(member,west)).today,days.west);
  assert.equal((await score()).streak,0);
  assert.equal(status(await save(true)).done_today,true);
  const savedZone=await first('select last_checkin_zone from private.health_missions where id=$1',[mission]);
  assert.equal(savedZone.last_checkin_zone,zone);
  assert.equal((await first('select private.health_mission_snapshot($1,$2,true,true) state',[contact,membership])).state.today,today);
  assert.equal((await first('select private.health_mission_snapshot($1,$2,true,false) state',[contact,membership])).state.milestones[0].habits[0].done_today,null);
  assert.equal((await first('select private.health_mission_milestone_is_editable(m,10,true,true) permitted from private.health_missions m where id=$1',[mission])).permitted,false);
  assert.equal(status(await save(true)).completed_days,1);
  assert.equal((await score()).streak,1);
  assert.equal(status(await save(false)).done_today,false);
  assert.equal((await score()).streak,0);
  // A legacy UTC timestamp can fall on another civil day. A later local
  // correction must win without overwriting either physical row.
  await db.query(`insert into private.health_mission_checkins(habit_id,checkin_date,updated_at,member_user_id,completed)
    values ($1,$2::date-1,$2::date::timestamp at time zone $3,$4,true)`,[habit,today,zone,member]);
  assert.equal(status(await readMission()).completed_days,0);
  assert.equal((await score()).streak,0);
  assert.equal(status(await save(true)).completed_days,1);
  assert.equal((await first('select count(*)::int n from private.health_mission_checkins')).n,2);
  assert.equal((await first("select nullif(current_setting('rva.browser_zone',true),'') v")).v,null);
  await db.query('update private.health_missions set starts_on=$1::date-10',[today]);
  const transitioned=await readMission();
  assert.equal(transitioned.current_day,11);
  assert.equal(transitioned.milestones[1].status,'active');
  await invalid(save(true));
  await db.query('update private.health_missions set starts_on=$1::date-39',[today]);
  assert.equal((await readMission()).current_day,40);
  await db.query('update private.health_missions set starts_on=$1::date-40',[today]);
  assert.equal((await readMission()).state,'ended');

  const {id:challenge}=await first(`insert into public.wellness_challenges
    (challenge_key,title,goal_type,target_value,starts_on,ends_on,status,created_by)
    values ($1,'Taking a walk','custom',10000,$2::date,$2::date,'published',$3) returning id`,
    [randomUUID(),today,owner]);
  const {id:enrollment}=await first(`insert into public.challenge_enrollments
    (challenge_id,contact_id,membership_id,scope,status,enrolled_by)
    values($1,$2,$3,'individual','active',$4) returning id`,[challenge,contact,membership,owner]);
  const readChallenge=async z=>(await as(member,'select public.member_challenges($1::uuid,$2::text) result',[enrollment,z]))[0];
  const item=await readChallenge(zone);
  assert.equal(item.day,today);
  assert.equal(item.can_record,true);
  assert.equal((await readChallenge(west)).can_record,false);
  await denied(as(other,'select public.member_challenges($1::uuid,$2::text) result',[enrollment,zone]));
  const writeItem=day=>as(member,'select public.member_challenges($1,$2,$3,$4,$5,$6,$7) result',
    [enrollment,5,day,item.revision,item.definition,member,zone]);
  await assert.rejects(writeItem(days.west),{code:'PT409'});
  assert.equal((await writeItem(today))[0].entry,5);
  await assert.rejects(writeItem(today),{code:'PT409'});
  const creator=(z,actor=owner)=>as(actor,'select public.challenge_owner_progress($1::uuid,$2::text) result',[challenge,z]);
  const snapshot=await creator(zone);
  assert.equal(snapshot.day,today);
  assert.equal((await creator(west)).can_record,false);
  await denied(creator(zone,member));
  const writeOwn=day=>as(owner,'select public.challenge_owner_progress($1,$2,$3,$4,$5,$6) result',
    [challenge,2,day,snapshot.definition,snapshot.revision,zone]);
  await assert.rejects(writeOwn(days.west),{code:'PT409'});
  assert.equal((await writeOwn(today)).entry,2);
  assert.equal((await creator(west)).entry,null);
  await assert.rejects(writeOwn(today),{code:'PT409'});

  // A selected diary date is never silently changed. Availability of active
  // targets and the completed-day Advisor window both use the local clock.
  const {id:method}=await first("insert into nutrition_methodologies(methodology_key,name) values($1,'Test') returning id",[randomUUID()]);
  const {id:template}=await first("insert into meal_plan_templates(methodology_id,title) values($1,'Test') returning id",[method]);
  await db.query("insert into client_meal_plans(contact_id,membership_id,template_id,assigned_by,title,starts_on,ends_on) values($1,$2,$3,$4,'Test',$5,$5)",
    [contact,membership,template,owner,today]);
  await db.query(`insert into nutrition_methodology_targets(methodology_id,nutrient_id,active,target_value,updated_at)
    select $1,id,true,65,now() from nutrition_nutrient_catalog where nutrient_key='protein_g'`,[method]);
  await db.query(`insert into nutrition_diary_items values
    ($1,$2::date-1,'dinner','{"protein_g":40}'),($1,$2::date,'breakfast','{"protein_g":20}')`,[contact,today]);
  const diary=(z,who=member)=>as(who,'select public.get_my_client_nutrition($1,$2) result',[days.west,z]);
  const advisor=(z,who=member)=>as(who,'select public.get_my_advisor_nutrition($1) result',[z]);
  await denied(diary(zone,other));
  await denied(advisor(zone,other));
  await denied(diary(zone,null));
  await denied(advisor(zone,null));
  await invalid(advisor('PST'));
  const selected=await diary(zone);
  assert.equal(selected.date,days.west);
  assert.equal(selected.value,65);
  assert.equal((await diary(west)).source,'program_reference');
  const summary=await advisor(zone);
  assert.equal(summary.logged_days,1);
  assert.equal(summary.nutrients[0].days[0].amount,40);
  assert.equal((await advisor(west)).logged_days,0);
  assert.equal((await first("select nullif(current_setting('rva.browser_zone',true),'') v")).v,null);

  // After all real statement-time checks, substitute only the clock inside
  // this transaction to test DST dates without touching the host wall clock.
  const {definition}=await first("select pg_get_functiondef('private.browser_day(text)'::regprocedure) definition");
  await db.query(definition.replace("statement_timestamp()","current_setting('fixture.instant')::timestamptz"));
  const instant=async stamp=>{
    await db.query("select set_config('fixture.instant',$1,true)",[stamp]);
    return (await readMission(member,'America/Chicago')).today;
  };
  for (const [stamp,expected] of [
    ['2026-03-08T05:59:59Z','2026-03-07'],['2026-03-08T06:00:00Z','2026-03-08'],
    ['2026-03-09T04:59:59Z','2026-03-08'],['2026-03-09T05:00:00Z','2026-03-09'],
    ['2026-11-01T04:59:59Z','2026-10-31'],['2026-11-01T05:00:00Z','2026-11-01'],
    ['2026-11-02T05:59:59Z','2026-11-01'],['2026-11-02T06:00:00Z','2026-11-02'],
  ])assert.equal(await instant(stamp),expected);
  const session=await first("select current_setting('TimeZone') as zone");
  t.diagnostic(`America/Chicago spring and fall midnight boundaries passed in PostgreSQL zone ${session.zone}`);
});
