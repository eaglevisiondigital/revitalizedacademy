-- Run only in an empty disposable Postgres database with psql -X -v ON_ERROR_STOP=1 -f.
create schema auth;
create schema private;
create role anon;
create role authenticated;
create role service_role;
create table auth.users(id uuid primary key);
create table public.contacts(id uuid primary key);
create table public.client_access(user_id uuid,contact_id uuid);
create table public.client_coach_assignments(contact_id uuid,coach_user_id uuid,status text,ended_at timestamptz);
create table public.nutrition_nutrient_catalog(id uuid default gen_random_uuid(),nutrient_key text,active boolean default true);
create table public.client_nutrient_targets(id uuid default gen_random_uuid(),contact_id uuid,nutrient_id uuid,
 minimum_value numeric,target_value numeric,maximum_value numeric,source text,active boolean,created_by uuid,
 updated_at timestamptz,unique(contact_id,nutrient_id,source));
create function auth.uid() returns uuid language sql as $$ select '11111111-1111-4111-8111-111111111111'::uuid $$;
create function private.active_staff_session() returns boolean language sql as $$ select current_setting('fixture.active')::boolean $$;
create function private.staff_has_permission(uuid,text) returns boolean language sql as $$
 select $2=any(string_to_array(current_setting('fixture.permissions'),','))
$$;
create function private.staff_can_access_contact(uuid,uuid) returns boolean language sql as $$
 select $2='22222222-2222-4222-8222-222222222222'::uuid
$$;
create function private.client_surface_staff_access(uuid) returns boolean language sql as $$ select true $$;
create function private.coaching_member_entitled(uuid) returns boolean language sql as $$ select true $$;
create function private.client_nutrition_targets(uuid) returns jsonb language sql as $$
 select '[{"nutrient_key":"energy_kcal"},{"nutrient_key":"protein_g"}]'::jsonb
$$;
\ir ../../supabase/environment-migrations/client-nutrition/20261230201452_diary_highlights.sql
\ir ../../supabase/environment-migrations/client-nutrition/20261231230000_coach_target_access.sql

insert into public.nutrition_nutrient_catalog(nutrient_key) values ('protein_g'),('energy_kcal');
insert into public.client_coach_assignments values ('22222222-2222-4222-8222-222222222222',auth.uid(),'active',null);
begin;
set local fixture.active='true';
set local fixture.permissions='health.private.view,coaching.view,health.progress.manage';
set local role authenticated;
do $test$
declare
  c uuid := '22222222-2222-4222-8222-222222222222';
  result jsonb;
begin
  result := public.admin_get_client_nutrition_targets(c);
  assert result = '[{"nutrient_key":"energy_kcal","can_override":true},{"nutrient_key":"protein_g","can_override":true}]'::jsonb;
  perform public.admin_set_client_nutrient_target(c,'energy_kcal',null,2100);
  perform public.admin_set_client_nutrient_target(c,'protein_g',null,95);
  perform public.admin_set_client_nutrient_target(c,'protein_g',null,105);
  begin
    perform public.admin_set_client_nutrient_target('33333333-3333-4333-8333-333333333333','protein_g',null,77);
    raise exception 'Wrong contact was editable';
  exception when insufficient_privilege then null; end;
  perform set_config('fixture.permissions','health.private.view,coaching.view',true);
  assert public.admin_get_client_nutrition_targets(c)->0->'can_override'='false'::jsonb;
  begin
    perform public.admin_clear_client_nutrient_target(c,'protein_g');
    raise exception 'Read-only coach cleared a target';
  exception when insufficient_privilege then null; end;
end $test$;
reset role;
do $$ begin
 assert (select count(*) from public.client_nutrient_targets where active and target_value in (105,2100))=2;
end $$;
update public.client_coach_assignments set ended_at=now()-interval '1 hour';
set local role authenticated;
set local fixture.permissions='health.private.view,coaching.view,health.progress.manage';
do $test$
declare c uuid := '22222222-2222-4222-8222-222222222222';
begin
  assert public.admin_get_client_nutrition_targets(c)->0->'can_override'='false'::jsonb;
  begin
    perform public.admin_set_client_nutrient_target(c,'protein_g',null,70);
    raise exception 'Expired coach assignment was accepted';
  exception when insufficient_privilege then null; end;
  perform set_config('fixture.permissions','health.private.view,plan.override',true);
  assert public.admin_clear_client_nutrient_target(c,'protein_g');
  perform set_config('fixture.active','false',true);
  begin
    perform public.admin_set_client_nutrient_target(c,'protein_g',null,75);
    raise exception 'Inactive staff session was accepted';
  exception when insufficient_privilege then null; end;
end $test$;
rollback;
