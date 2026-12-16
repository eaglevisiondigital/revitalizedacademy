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
