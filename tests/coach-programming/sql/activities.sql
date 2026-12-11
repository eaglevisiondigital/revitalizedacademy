-- Run with psql in a disposable, empty PostgreSQL 17 database.
\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.test_user',true),'')::uuid$$;
create table public.gate(coach uuid, contact uuid);
create function private.habit_staff_access(uuid,boolean,boolean) returns boolean language sql stable as $$ select exists(select from public.gate where coach=auth.uid() and contact=$1) $$;
create table public.client_access(contact_id uuid primary key,membership_id uuid,user_id uuid,status text,needs_onboarding_claim boolean not null default false);
create table public.membership_entitlements(membership_id uuid,entitlement_key text,status text);
create table public.workout_templates(id uuid primary key,title text,status text);
create table public.client_fitness_plans(id uuid primary key default gen_random_uuid(),contact_id uuid not null,membership_id uuid,program_id uuid,assigned_by uuid not null,title text,starts_on date,status text,metadata jsonb not null default '{}',created_at timestamptz not null default now());
create table public.client_workout_assignments(id uuid primary key,fitness_plan_id uuid references public.client_fitness_plans,contact_id uuid,workout_id uuid references public.workout_templates,scheduled_date date,status text,assigned_by uuid,notes text);
create table public.client_habits(id uuid primary key,contact_id uuid,title text,frequency text,target_per_period numeric,unit text,starts_on date,status text,created_at timestamptz not null default now());
grant usage on schema public,auth,private to authenticated;
grant select on all tables in schema public to authenticated;
grant update on public.client_fitness_plans to authenticated;
grant insert on public.client_workout_assignments,public.client_fitness_plans to authenticated;
insert into public.gate values('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002');
insert into public.client_access values('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004','active',false);
insert into public.membership_entitlements values('00000000-0000-0000-0000-000000000003','fitness_plans','active');
insert into public.workout_templates values('00000000-0000-0000-0000-000000000005','Mobility','published'),('00000000-0000-0000-0000-000000000006','Archived','draft');
insert into public.client_fitness_plans(id,contact_id,membership_id,program_id,assigned_by,title,status,starts_on) values('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000001','Original plan','active',current_date);

\ir ../../../supabase/migrations/20261211161336_coach_activity_programming.sql
set role authenticated;
set app.test_user='00000000-0000-0000-0000-000000000001';
do $$
declare
  member uuid:='00000000-0000-0000-0000-000000000002';
  workout uuid:='00000000-0000-0000-0000-000000000005';
  assigned uuid:=gen_random_uuid();
  other uuid:=gen_random_uuid();
  data jsonb;
begin
  data:=public.get_coach_activity_programming(member,'workouts');
  assert jsonb_array_length(data->'templates')=1 and jsonb_array_length(data->'items')=0, 'wrong initial workbook';
  assert public.schedule_coach_client_workout(member,workout,current_date,assigned,'2 sets of 8')=assigned;
  assert public.schedule_coach_client_workout(member,workout,current_date,assigned,'2 sets of 8')=assigned;
  assert public.schedule_coach_client_workout(member,workout,current_date+1,other)=other;
  data:=public.get_coach_activity_programming(member,'workouts');
  assert jsonb_array_length(data->'items')=2;
  assert data->'items'->0->>'notes'='2 sets of 8';
  assert (select count(*) from public.client_fitness_plans where status='active')=2;
  assert (select count(*) from public.client_workout_assignments where fitness_plan_id='00000000-0000-0000-0000-000000000010')=0;
  begin perform public.schedule_coach_client_workout(member,workout,current_date+1,assigned);raise exception 'conflicting replay accepted'; exception when invalid_parameter_value then null;end;
  begin perform public.schedule_coach_client_workout(member,'00000000-0000-0000-0000-000000000006',current_date,gen_random_uuid());raise exception 'draft template accepted'; exception when invalid_parameter_value then null;end;
  begin perform public.schedule_coach_client_workout(other,workout,current_date,gen_random_uuid());raise exception 'cross-client write allowed'; exception when insufficient_privilege then null;end;
  begin perform public.get_coach_activity_programming(other,'habits');raise exception 'cross-client read allowed'; exception when insufficient_privilege then null;end;
  assert not has_function_privilege('anon','public.schedule_coach_client_workout(uuid,uuid,date,uuid,text)','execute');
end;
$$;
reset role;
update public.membership_entitlements set status='inactive';
set role authenticated;
do $$ begin
  begin perform public.schedule_coach_client_workout('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000005',current_date,gen_random_uuid());raise exception 'revoked workout access allowed';exception when invalid_parameter_value then null;end;
end; $$;

rollback;
