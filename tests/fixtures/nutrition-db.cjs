'use strict';
// Only the dependencies of the existing snapshot writer are synthetic.
// Each caller gets a fresh in-memory database and must close it after use.
const { PGlite } = require('@electric-sql/pglite');
const path = require('node:path');
const fs = require('node:fs');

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
const minimalCatalog = `
create table public.nutrition_nutrient_catalog(id uuid default gen_random_uuid(),nutrient_key text,active bool default true);
insert into public.nutrition_nutrient_catalog(nutrient_key) values ('water_g'),('energy_kcal'),('protein_g'),('zinc_mg');
`;
function baselineCatalog() {
  // Exercise the actual 101 keys and units without the unrelated workout tables.
  const durable = fs.readFileSync(path.join(__dirname,
    '../../supabase/migrations/20261006164158_production_durable_content.sql'), 'utf8');
  const start = durable.indexOf('create table if not exists public.nutrition_nutrient_catalog');
  const end = durable.indexOf('-- Food records gain', start);
  if (start < 0 || end < start) throw new Error('Could not locate the nutrient catalog baseline');
  return durable.slice(start, end);
}
const migration=path.join(__dirname,'../../supabase/environment-migrations/client-nutrition/20261214173644_nutrition_water_and_saved_meals.sql');
const diaryFixture=`
create table public.nutrition_diary_items(
  id uuid primary key default gen_random_uuid(),contact_id uuid,membership_id uuid,
  log_date date,meal_slot text,custom_label text,food_id uuid,recipe_id uuid,
  quantity numeric,serving_quantity numeric,serving_unit text,nutrient_snapshot jsonb,
  source text,note text,created_by uuid,created_at timestamptz not null default now()
);
-- Existing CL-12 barcode helper from 20261205093739_client_food_barcode_logging.sql.
CREATE FUNCTION private.client_food_gtin(p_barcode text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  WITH cleaned AS (SELECT regexp_replace(p_barcode, '[[:space:]-]', '', 'g') AS code),
  gtin AS (
    SELECT lpad(code, 14, '0') AS code
    FROM cleaned
    WHERE length(code) IN (8, 12, 13, 14) AND code ~ '^[0-9]+$' AND code ~ '[1-9]'
  )
  SELECT code FROM gtin
  WHERE CASE WHEN code ~ '^[0-9]{14}$' THEN (
    SELECT sum(substr(code, position, 1)::integer * CASE WHEN position % 2 = 1 THEN 3 ELSE 1 END)
    FROM generate_series(1, 14) AS digits(position)
  ) % 10 = 0 ELSE false END;
$$;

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

async function nutritionDb({ fullCatalog = false } = {}) {
  const db = new PGlite();
  try {
    await db.exec(setup + (fullCatalog ? baselineCatalog() : minimalCatalog) + diaryFixture);
    await db.exec(fs.readFileSync(migration, 'utf8'));
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

module.exports = { nutritionDb };
