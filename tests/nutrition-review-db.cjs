'use strict';
// Run with @electric-sql/pglite@0.6.3 in NODE_PATH. No hosted database connection.
// This temporary schema supplies the deployed member-diary dependencies not present
// in the older recovered baseline. The migration under test is used without changes.
const {PGlite} = require('@electric-sql/pglite');
const path = require('node:path');
const fs=require('node:fs');
(async()=>{
const db=new PGlite();
const setup=`
create schema private;
create schema auth;
create role anon;
create role authenticated;
create role service_role;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select current_setting('app.user_id')::uuid $$;
create table public.contacts(id uuid primary key);
create table public.client_memberships(id uuid primary key);
create table public.client_access(contact_id uuid,user_id uuid,membership_id uuid,status text);
create table public.nutrition_methodologies(id uuid primary key,status text);
create table public.recipes(id uuid primary key,title text,status text,methodology_id uuid,nutrition jsonb);
create table public.food_catalog(id uuid primary key,name text,active bool,methodology_id uuid,nutrition jsonb, source_verified bool,serving_size numeric,serving_unit text);
create table public.nutrition_nutrient_catalog(id uuid default gen_random_uuid(),nutrient_key text,active bool default true);
insert into public.nutrition_nutrient_catalog(nutrient_key) values ('water_g'),('energy_kcal'),('protein_g'),('zinc_mg');
create function private.client_nutrition_membership() returns public.client_access language plpgsql stable as $$
declare access public.client_access;
begin
select ca.* into access from public.client_access ca where ca.user_id=auth.uid() and ca.status='active';
if access.contact_id is null then raise insufficient_privilege; end if;
return access;
end;
$$;
insert into auth.users values('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into public.contacts select * from auth.users;
insert into public.client_memberships select * from auth.users;
insert into public.client_access select id,id,id,'active' from auth.users;
select set_config('app.user_id','00000000-0000-4000-8000-000000000001',false);
insert into public.nutrition_methodologies values ('00000000-0000-4000-8000-000000000003','published');
insert into public.recipes values ('00000000-0000-4000-8000-000000000004','Sample meal','published','00000000-0000-4000-8000-000000000003','{"water_g":10,"protein_g":20,"zinc_mg":0}');
`;
const migration=path.join(__dirname,'../supabase/environment-migrations/client-nutrition/20261214173644_nutrition_water_and_saved_meals.sql');
const diaryFixture=`
create table public.nutrition_diary_items(
  id uuid primary key default gen_random_uuid(),contact_id uuid,membership_id uuid,
  log_date date,meal_slot text,custom_label text,food_id uuid,recipe_id uuid,
  quantity numeric,serving_quantity numeric,serving_unit text,nutrient_snapshot jsonb,
  source text,note text,created_by uuid
);
-- Minimal local substitute for the existing published recipe writer.
create function public.log_my_client_nutrition_item(
  p_log_date date,p_meal_slot text,p_source_type text,p_source_id uuid,p_quantity numeric,p_note text
) returns uuid language plpgsql as $$
declare entry uuid;
begin
  insert into public.nutrition_diary_items(log_date,recipe_id,quantity,nutrient_snapshot)
  select p_log_date,r.id,p_quantity,jsonb_build_object('protein_g',(r.nutrition->>'protein_g')::numeric*p_quantity)
  from public.recipes r join public.nutrition_methodologies m on m.id=r.methodology_id
  where p_source_type='recipe' and r.id=p_source_id and r.status='published' and m.status='published'
  returning id into entry;
  if entry is null then raise invalid_parameter_value; end if;
  return entry;
end;
$$;
`;
try {
  await db.exec(setup+diaryFixture);
  await db.exec(fs.readFileSync(migration,'utf8'));
  await db.exec(fs.readFileSync(path.join(__dirname,'nutrition-review.sql'),'utf8'));
  console.log('Water, meal, nutrient and authorization assertions passed.');
} finally {
  await db.close();
}
})().catch(error=>{console.error(error.message,error.where,error.detail);process.exitCode=1;});
