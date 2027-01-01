'use strict';
// Existing Track 3 tables are reduced to the columns touched by the resolver.
// Run with @electric-sql/pglite@0.6.3 in NODE_PATH. No hosted database.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {nutritionDb}=require('./fixtures/nutrition-db.cjs');
const migration=readFileSync(path.join(__dirname,
  '../supabase/environment-migrations/client-nutrition/20261216001621_nutrition_target_sources.sql'),'utf8');
const client='00000000-0000-4000-8000-000000000001';
const other='00000000-0000-4000-8000-000000000002';
const tables=`
  alter table public.nutrition_nutrient_catalog
    add column name text, add column unit text, add column category text,
    add column default_visible boolean default true, add column sort_order int default 0;
  create table public.client_meal_plans(
    contact_id uuid, template_id uuid, status text, starts_on date, ends_on date, created_at timestamptz default now()
  );
  create table public.meal_plan_templates(id uuid, methodology_id uuid);
  create table public.client_nutrient_targets(
    contact_id uuid, nutrient_id uuid, source text, minimum_value numeric, target_value numeric,
    maximum_value numeric, active boolean default true, updated_at timestamptz default now()
  );
  create table public.nutrition_methodology_targets(
    methodology_id uuid, nutrient_id uuid, minimum_value numeric, target_value numeric,
    maximum_value numeric, active boolean default true, updated_at timestamptz default now()
  );
`;

test('Current program and client goals keep missing values separate from reference values',async t=>{
  const db=await nutritionDb();
  t.after(()=>db.close());
  await db.exec(tables);
  await db.exec(migration);
  const goal=async (id=client,key='protein_g')=>{
    const result=await db.query(`
      select source,minimum_value::float8 as minimum,target_value::float8 as target,maximum_value::float8 as maximum
      from private.effective_nutrient_targets_for_contact($1) where nutrient_key=$2`,[id,key]);
    return result.rows[0];
  };
  for(const role of ['anon','authenticated']){
    const result=await db.query(`select has_function_privilege($1,
      'private.effective_nutrient_targets_for_contact(uuid)','EXECUTE') as allowed`,[role]);
    assert.equal(result.rows[0].allowed,false);
  }
  const reference={source:'program_reference',minimum:null,target:50,maximum:null};
  assert.deepEqual(await goal(),reference);
  assert.equal((await goal(client,'zinc_mg')).target,null);
  await db.exec(`
    insert into public.meal_plan_templates select gen_random_uuid(),id from public.nutrition_methodologies;
    insert into public.client_meal_plans(contact_id,template_id,status,starts_on)
      select '${client}',id,'active',current_date-1 from public.meal_plan_templates;
    insert into public.nutrition_methodology_targets(methodology_id,nutrient_id,target_value)
      select t.methodology_id,c.id,100 from public.meal_plan_templates t,public.nutrition_nutrient_catalog c
      where c.nutrient_key='protein_g';
    insert into public.client_nutrient_targets(contact_id,nutrient_id,source,target_value)
      select '${client}',id,'member',85 from public.nutrition_nutrient_catalog where nutrient_key='protein_g';
  `);
  const program={source:'program',minimum:null,target:100,maximum:null};
  assert.deepEqual(await goal(),program);
  assert.deepEqual(await goal(other),reference);
  await db.exec(`insert into public.client_nutrient_targets(contact_id,nutrient_id,source,minimum_value)
    select '${client}',id,'coach',75 from public.nutrition_nutrient_catalog where nutrient_key='protein_g'`);
  assert.deepEqual(await goal(),{source:'coach',minimum:75,target:null,maximum:null});
  await db.exec("update public.client_nutrient_targets set minimum_value=null where source='coach'");
  assert.deepEqual(await goal(),{source:'coach',minimum:null,target:null,maximum:null});
  await db.exec("update public.client_nutrient_targets set target_value=0 where source='coach'");
  assert.equal((await goal()).target,0);
  await db.exec("update public.client_nutrient_targets set active=false where source='coach'");
  assert.deepEqual(await goal(),program);
  await db.exec("update public.client_meal_plans set ends_on=current_date-1");
  assert.deepEqual(await goal(),{source:'member',minimum:null,target:85,maximum:null});
  await db.exec('update public.client_nutrient_targets set active=false');
  assert.deepEqual(await goal(),reference);
});

test('The portal, save and clear use the current assignment even with broad CRM access',async t=>{
  const db=await nutritionDb();
  t.after(()=>db.close());
  const coach='00000000-0000-4000-8000-000000000003';
  const sql=readFileSync(path.join(__dirname,
    '../supabase/environment-migrations/client-nutrition/20270101052748_assigned_coach_nutrition_targets.sql'),'utf8');
  await db.exec(tables);
  await db.exec(migration);
  await db.exec(`
    alter table public.client_nutrient_targets
      add column id uuid primary key default gen_random_uuid(), add column created_by uuid,
      add unique (contact_id,nutrient_id,source);
    alter table public.client_memberships add column primary_contact_id uuid, add column status text;
    update public.client_memberships set primary_contact_id=id, status='active';
    create table public.staff_access(user_id uuid,role text,status text);
    insert into public.staff_access values ('${coach}','coach','active');
    create table public.client_coach_assignments(contact_id uuid,coach_user_id uuid,status text,
      assigned_at timestamptz, ended_at timestamptz, membership_id uuid);
    insert into public.client_coach_assignments values ('${client}','${coach}','active',now(),null,'${client}');
    create function private.active_staff_session() returns boolean language sql stable as $$
      select exists(select from public.staff_access where user_id=auth.uid() and status='active') $$;
    create function private.staff_has_permission(actor uuid,permission text) returns boolean language sql stable as $$
      select actor='${coach}' and (permission=current_setting('app.grant_name')
        or (permission in ('health.private.view','coaching.view') and permission<>current_setting('app.revoke')) ) $$;
    create function private.staff_can_access_contact(actor uuid,contact uuid) returns boolean language sql stable as $$
      select actor='${coach}' and current_setting('app.scope')='yes' $$;
    create function private.client_surface_staff_access(contact uuid) returns boolean language sql stable as $$
      select current_setting('app.surface')='yes' $$;
    create function private.coaching_member_entitled(contact uuid) returns boolean language sql stable as $$
      select current_setting('app.entitled')='yes' $$;
    create function private.client_nutrition_targets(contact uuid) returns jsonb language sql stable as $$
      select jsonb_agg(jsonb_build_object('nutrient_key',nutrient_key,'target',target_value,'source',source)
                       order by nutrient_key) from private.effective_nutrient_targets_for_contact(contact) $$;
    set app.user_id='${coach}'; set app.grant_name='health.progress.manage'; set app.revoke='none';
    set app.scope='yes'; set app.surface='yes'; set app.entitled='yes';
  `);
  await db.exec(sql);
  const scalar=async(expr,args=[])=>(await db.query('select '+expr+' as result',args)).rows[0].result;
  const read=id=>scalar('public.admin_get_client_nutrition_targets($1)',[id]);
  const save=(id,kcal=2150)=>scalar("public.admin_set_client_nutrient_target($1,'energy_kcal',null,$2,null)",[id,kcal]);
  const clear=id=>scalar("public.admin_clear_client_nutrient_target($1,'energy_kcal')",[id]);
  const denial=operation=>assert.rejects(operation,e=>e.code==='42501');
  const configure=sql=>db.exec('reset role; '+sql+'; set role authenticated');
  const checkScope=async(id,editable)=>{
    const rows=await read(id);
    assert.deepEqual(rows.map(r=>r.nutrient_key),['energy_kcal','protein_g','water_g','zinc_mg']);
    assert.ok(rows.every(r=>r.can_override===editable));
    if(!editable){
      await denial(()=>save(id));
      await denial(()=>clear(id));
    }
  };
  for(const role of ['anon','authenticated','service_role']){
    assert.equal(await scalar("has_function_privilege($1,'private.can_edit_client_nutrition_targets(uuid)','EXECUTE')",[role]),false);
  }
  await db.exec('set role authenticated');
  await checkScope(client,true);
  await checkScope(other,false);
  const id=await save(client,2090);
  assert.equal(await save(client),id);
  assert.equal((await read(client))[0].target,2150);
  assert.equal((await read(other))[0].target,2000);
  await assert.rejects(()=>save(client,-1),/Invalid target/);
  for(const [change,restore] of [
    ["set app.grant_name='none'","set app.grant_name='health.progress.manage'"],
    ["set app.revoke='coaching.view'","set app.revoke='none'"],
    ["set app.surface='no'","set app.surface='yes'"],
    ["set app.entitled='no'","set app.entitled='yes'"],
    ["update client_memberships set status='ended'","update client_memberships set status='active'"],
    ["update client_coach_assignments set status='ended'","update client_coach_assignments set status='active'"],
    ["update client_coach_assignments set ended_at=now()","update client_coach_assignments set ended_at=null"],
    ["update client_coach_assignments set assigned_at=now()+interval '1 day'","update client_coach_assignments set assigned_at=now()"]
  ]){
    await configure(change);
    await checkScope(client,false);
    await configure(restore);
  }
  for(const [change,restore] of [
    ["set app.scope='no'","set app.scope='yes'"],
    ["set app.revoke='health.private.view'","set app.revoke='none'"],
    ["update staff_access set status='inactive'","update staff_access set status='active'"]
  ]){
    await configure(change);
    await denial(()=>read(client));
    await denial(()=>save(client));
    await denial(()=>clear(client));
    await configure(restore);
  }
  await configure("update staff_access set role='owner'; update client_coach_assignments set membership_id=null");
  await checkScope(client,true);
  await checkScope(other,false);
  assert.equal((await read(client))[0].target,2150);
  assert.equal(await clear(client),true);
  assert.equal((await read(client))[0].target,2000);
  await configure("update staff_access set role='coach'; set app.grant_name='plan.override'");
  await checkScope(other,false);
  await configure("update staff_access set role='admin'");
  await checkScope(other,true);
  assert.ok(await save(other));
  assert.equal(await clear(other),true);
  await configure(`set app.user_id='${client}'`);
  await denial(()=>read(client));
  await denial(()=>save(client));
  await denial(()=>clear(client));
});
