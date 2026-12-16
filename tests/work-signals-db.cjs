'use strict';
// Local PGlite with the deployed contracts reconstructed from source, never a remote database.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {nutritionDb}=require('./fixtures/nutrition-db.cjs');
const read=file=>readFileSync(path.join(__dirname,'../supabase',file),'utf8');
const habits=read('migrations/20261202124000_scoped_habit_tracking.sql');
const staffAccess=habits.slice(habits.indexOf('CREATE FUNCTION private.habit_staff_access'),
  habits.indexOf('CREATE FUNCTION private.habit_membership_matches'));
const targets=read('environment-migrations/client-nutrition/20261216001621_nutrition_target_sources.sql');
const signals=read('environment-migrations/client-nutrition/20261216002724_nutrition_diary_signals.sql');
const a='00000000-0000-4000-8000-000000000001', b='00000000-0000-4000-8000-000000000002';
const staff='00000000-0000-4000-8000-000000000008';

const fixture=`
  alter table public.contacts add column first_name text, add column last_name text;
  alter table public.client_memberships add column primary_contact_id uuid, add column status text default 'active', add column activation_id uuid;
  alter table public.client_access add column needs_onboarding_claim boolean default false;
  update public.client_memberships set primary_contact_id=id;
  create table public.contact_tags(contact_id uuid,tag text);
  insert into public.contact_tags select id,'client' from public.contacts;
  create table public.journey_enrollment_activations(id uuid,contact_id uuid,access_status text);
  create function private.enrollment_gates_complete(public.journey_enrollment_activations) returns boolean language sql as $$ select false $$;
  create table public.household_members(contact_id uuid, status text, date_of_birth date, relationship_type text);
  create table public.staff_access(user_id uuid, role text,status text,permission_keys text[]);
  insert into public.staff_access values ('${staff}','coach','active','{crm.view,coaching.view,health.private.view}');
  create table public.client_coach_assignments(contact_id uuid,coach_user_id uuid,status text);
  insert into public.client_coach_assignments values ('${a}','${staff}','active');
  select set_config('app.user_id','${staff}',false);
  create function private.active_staff_session() returns boolean language sql stable as $$
    select status='active' from public.staff_access where user_id=auth.uid() $$;
  create function private.staff_can_access_contact(uuid,uuid) returns boolean language sql stable as $$
    select exists(select from public.contact_tags where contact_id=$2 and tag='scope') $$;
  insert into public.contact_tags select id,'scope' from public.contacts;
  create function private.staff_has_permission(uuid,text) returns boolean language sql stable as $$
    select $2=any(permission_keys) from public.staff_access where user_id=$1 $$;

  create table public.client_meal_plans(contact_id uuid,template_id uuid,status text,starts_on date,ends_on date,created_at timestamptz);
  create table public.meal_plan_templates(id uuid,methodology_id uuid);
  create table public.nutrition_methodology_targets(methodology_id uuid,nutrient_id uuid,active bool,
    minimum_value numeric,target_value numeric,maximum_value numeric,updated_at timestamptz);
  create table public.client_nutrient_targets(contact_id uuid,nutrient_id uuid,source text,active bool default true,
    minimum_value numeric,target_value numeric,maximum_value numeric,updated_at timestamptz default now());
  insert into public.client_nutrient_targets(contact_id,nutrient_id,source,minimum_value,target_value)
    select c.id,n.id,case n.nutrient_key when 'protein_g' then 'coach' else 'program' end,
      case when n.nutrient_key='protein_g' then 50 end,
      case n.nutrient_key when 'protein_g' then 60 else 1800 end
    from public.contacts c,public.nutrition_nutrient_catalog n where n.nutrient_key in ('protein_g','water_g');
  insert into public.nutrition_diary_items(contact_id,log_date,meal_slot,nutrient_snapshot,note)
  select c.id,(now() at time zone 'America/Chicago')::date-d.n,d.slot,d.nutrients::jsonb,'PRIVATE NOTE'
    from public.contacts c cross join (values
      (8,'breakfast','{"protein_g":1}'), (7,'breakfast','{"protein_g":0,"water_g":120}'),
      (7,'water','{"water_g":500}'), (6,'lunch','{"protein_g":30,"water_g":1800}'),
      (6,'dinner','{"protein_g":20,"water_g":0}'), (5,'water','{"water_g":600}'),
      (4,'lunch','{"protein_g":10,"water_g":90}'), (4,'snack','{"protein_g":null}'),
      (3,'breakfast','{"protein_g":"25"}'), (1,'lunch','{"protein_g":80}'),
      (0,'breakfast','{"protein_g":5}'), (-1,'breakfast','{"protein_g":2}')
    ) d(n,slot,nutrients);
`;

const dashboardAndMeals=`
-- 4c52db7, 20261205045203_client_dashboard_progress.sql
CREATE FUNCTION private.client_surface_staff_access(p_contact_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT private.habit_staff_access(p_contact_id, false, true)
    -- The shared production schema has no guardian consent read for this
    -- surface. Keep known minors in the existing consent-aware workflow.
    AND NOT EXISTS (
      SELECT 1 FROM public.household_members AS member
      WHERE member.contact_id = p_contact_id AND member.status = 'active'
        AND (
          member.date_of_birth > (current_date - interval '18 years')::date
          OR (member.date_of_birth IS NULL AND member.relationship_type IN ('child', 'dependent'))
        )
    );
$$;

-- acf0e0b, 20261211161327_coach_meal_programming.sql
-- Nutrition and explicitly scoped coach tools share the same client entitlement.
-- Callers must separately bind the contact to the member or authorize the coach.
create function private.coaching_member_entitled(p_contact_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.client_access ca
    join public.client_memberships m on m.id = ca.membership_id
      and m.primary_contact_id = ca.contact_id and m.status = 'active'
    left join public.journey_enrollment_activations a on a.id = m.activation_id and a.contact_id = ca.contact_id
    where ca.contact_id = p_contact_id and ca.user_id is not null and ca.status = 'active' and not ca.needs_onboarding_claim
      and case when m.activation_id is not null then a.access_status = 'active' and private.enrollment_gates_complete(a)
        else exists(select from public.contact_tags t where t.contact_id = ca.contact_id and t.tag = 'client') end
  );
$$;
revoke all on function private.coaching_member_entitled(uuid) from public, anon, authenticated;


`;

test('Only authorized care teams can review evidence from completed diary dates and real goals',async t=>{
  const db=await nutritionDb({fullCatalog:true});
  t.after(()=>db.close());
  for(const sql of [fixture,staffAccess,dashboardAndMeals,targets,signals])await db.exec(sql);
  const readAsStaff=async()=>{
    await db.exec('set role authenticated');
    const result=await db.query('select * from public.coach_work_nutrition_signals()');
    await db.exec('reset role');
    return result.rows;
  };
  const ids=async()=> (await readAsStaff()).map(row=>row.contact_id).sort();
  const deny=()=>assert.rejects(readAsStaff,{code:'42501'});
  const inTransaction=async(sql,check)=>{
    await db.exec('begin;'+sql);
    try{await check();}finally{await db.exec('rollback');}
  };
  const rows=await readAsStaff();
  assert.deepEqual(rows.map(row=>row.contact_id),[a]);
  assert.doesNotMatch(JSON.stringify(rows),/PRIVATE NOTE/);
  const {start_date,end_date,logged_days,nutrients}=rows[0].signals;
  assert.equal(logged_days,6);
  const [protein,water]=nutrients;
  assert.deepEqual([protein.goal_type,protein.goal,protein.measured_days,protein.below_days],['minimum',50,3,1]);
  assert.deepEqual([water.goal_type,water.goal,water.measured_days,water.below_days],['target',1800,3,2]);
  assert.deepEqual(protein.days.map(d=>d.amount),[0,50,80]);
  assert.deepEqual(water.days.map(d=>d.amount),[620,1800,600]);
  assert.equal(protein.days[0].date,start_date);
  assert.equal(protein.days.at(-1).date,end_date);
  for(const role of ['anon','authenticated','service_role']){
    const flags=(await db.query(`select
      has_function_privilege($1,'private.nutrition_diary_signals(uuid)','EXECUTE') as helper,
      has_function_privilege($1,'public.coach_work_nutrition_signals()','EXECUTE') as staff`,[role])).rows[0];
    assert.deepEqual(flags,{helper:false,staff:role==='authenticated'});
  }
  for(const role of ['owner','admin']){
    await inTransaction(`update public.staff_access set role='${role}'`,async()=>assert.deepEqual(await ids(),[a,b]));
  }
  for(const key of ['crm.view','coaching.view','health.private.view']){
    await inTransaction(`update public.staff_access set permission_keys=array_remove(permission_keys,'${key}')`,deny);
  }
  await inTransaction("update public.staff_access set status='inactive'",deny);
  await inTransaction(`select set_config('app.user_id','${a}',false)`,deny);
  for(const change of [
    "update public.client_coach_assignments set status='inactive'",
    "update public.staff_access set role='assistant'",
    "delete from public.contact_tags where tag='scope'",
    "update public.client_memberships set status='paused'",
    "update public.client_access set needs_onboarding_claim=true",
    `insert into public.household_members values ('${a}','active',current_date-100,'child')`,
    `insert into public.household_members values ('${a}','active',null,'dependent')`,
    "update public.client_nutrient_targets set active=false",
    "update public.client_nutrient_targets set minimum_value=null,target_value=0",
    "update public.client_nutrient_targets set minimum_value=null,target_value=null",
    "delete from public.nutrition_diary_items",
    "update public.nutrition_diary_items set nutrient_snapshot='{\"protein_g\":75,\"water_g\":2000}'"
  ])await inTransaction(change,async()=>assert.deepEqual(await ids(),[],change));
});

test('Advisor summary rechecks knowledge, identity and active diary membership and has no target contact argument',async t=>{
  const db=await nutritionDb({fullCatalog:true});
  t.after(()=>db.close());
  const advisor=read('environment-migrations/client-nutrition/20261216003156_member_advisor_nutrition.sql');
  for(const sql of [fixture,staffAccess,dashboardAndMeals,targets,signals])await db.exec(sql);
  // Stand-in for the hosted Advisor helper. It requires an entitled actor and
  // an approved, indexed knowledge source. Both conditions are rechecked.
  await db.exec(`
    create function private.my_ai_coach_knowledge_available() returns boolean language plpgsql as $$
    begin
      if current_setting('test.entitled') <> 'yes' then raise insufficient_privilege; end if;
      return current_setting('test.knowledge')='ready';
    end;
    $$;
    select set_config('app.user_id','${a}',false);
    select set_config('test.entitled','yes',false),set_config('test.knowledge','ready',false);
    delete from public.nutrition_diary_items where contact_id='${b}';
  `);
  await db.exec(advisor);
  const readSignals=async(role='authenticated')=>{
    await db.exec('set role '+role);
    try{return (await db.query('select public.get_my_advisor_nutrition() as result')).rows[0].result;}
    finally{await db.exec('reset role');}
  };
  const summary=await readSignals();
  assert.deepEqual(summary.nutrients.map(n=>[n.nutrient_key,n.measured_days,n.below_days]),[['protein_g',3,1],['water_g',3,2]]);
  assert.equal(summary.logged_days,6);
  assert.doesNotMatch(JSON.stringify(summary),/PRIVATE NOTE|contact_id|membership_id|custom_label/);
  for(const role of ['anon','service_role'])await assert.rejects(readSignals(role),{code:'42501'});
  await db.exec("select set_config('test.knowledge','unavailable',false)");
  await assert.rejects(readSignals(),{code:'42501'});
  await db.exec("select set_config('test.knowledge','ready',false),set_config('test.entitled','no',false)");
  await assert.rejects(readSignals(),{code:'42501'});
  await db.exec(`select set_config('test.entitled','yes',false),set_config('app.user_id','${b}',false)`);
  assert.equal((await readSignals()).logged_days,0);
  await db.exec(`update public.client_access set status='paused' where user_id='${b}'`);
  await assert.rejects(readSignals(),{code:'42501'});
});
