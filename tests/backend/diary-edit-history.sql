-- Isolated database only. Load coach-target-access.sql first for its synthetic roles.
create function private.client_nutrition_membership() returns public.client_access
language sql as $$ select auth.uid(), '22222222-2222-4222-8222-222222222222'::uuid $$;
create table public.food_catalog(id uuid primary key,name text);
create table public.recipes(id uuid primary key,title text);
create table private.member_personal_foods(id uuid,food jsonb,created_at timestamptz,created_by uuid,contact_id uuid);
create table public.nutrition_diary_items(
 id uuid primary key, contact_id uuid default '22222222-2222-4222-8222-222222222222',
 created_by uuid default auth.uid(),source text default 'member',log_date date default current_date,
 created_at timestamptz default now(),updated_at timestamptz,meal_slot text default 'lunch',
 custom_label text,recipe_id uuid,food_id uuid,note text,quantity numeric default 1,
 serving_unit text,serving_quantity numeric,nutrient_snapshot jsonb);
\ir ../../supabase/environment-migrations/client-nutrition/20261231233000_diary_edit_history.sql
begin;
insert into public.nutrition_nutrient_catalog(nutrient_key)
  select k from unnest(array['protein_g','energy_kcal']) k where not exists
    (select from public.nutrition_nutrient_catalog where nutrient_key=k);
insert into public.food_catalog values ('00000000-0000-4000-8000-000000000001','Apple');
insert into public.recipes values ('00000000-0000-4000-8000-000000000002','Soup');
insert into public.nutrition_diary_items(id,food_id,recipe_id,nutrient_snapshot,created_at) values
 ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001',null,'{"energy_kcal":52,"protein_g":0}',now()),
 ('00000000-0000-4000-8000-000000000004',null,'00000000-0000-4000-8000-000000000002','{"energy_kcal":80}',now()-interval '1 minute');
insert into public.nutrition_diary_items(id,created_by,custom_label,nutrient_snapshot)
 values ('00000000-0000-4000-8000-000000000005',gen_random_uuid(),'Private','{"protein_g":2}');
set local role authenticated;
do $test$
declare
  item uuid := '00000000-0000-4000-8000-000000000003';
  recent jsonb;
begin
  assert public.edit_my_diary_entry(item,current_date,1,'lunch',null,1.5,'dinner','changed');
  assert not public.edit_my_diary_entry(item,current_date,1,'lunch',null,2,'lunch',null);
  assert not public.edit_my_diary_entry('00000000-0000-4000-8000-000000000005',current_date,1,'lunch',null,2,'lunch',null);
  begin
    perform public.edit_my_diary_entry(item,current_date,1.5,'dinner','changed',0,'lunch',null);
    raise exception 'Zero quantity accepted';
  exception when invalid_parameter_value then null; end;
  recent := public.get_my_nutrition_library()->'recent';
  assert jsonb_array_length(recent)=2, recent::text;
  assert recent->0->>'name'='Apple' and recent->1->>'name'='Soup';
  assert recent->1->>'is_recipe'='true';
  assert recent->0->'nutrition'='{"energy_kcal":52,"protein_g":0}'::jsonb;
end $test$;
reset role;
do $$ begin
  assert (select nutrient_snapshot='{"energy_kcal":78,"protein_g":0}'::jsonb and note='changed' and meal_slot='dinner'
          from public.nutrition_diary_items where food_id is not null);
end $$;
rollback;
