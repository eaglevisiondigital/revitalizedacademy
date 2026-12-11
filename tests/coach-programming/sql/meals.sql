-- Run with psql in a disposable, empty PostgreSQL 17 database.
\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create schema auth;
create schema private;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
create function private.active_staff_session() returns boolean language sql stable as $$select current_setting('test.coach',true)='yes'$$;
create function private.staff_has_permission(uuid,text) returns boolean language sql stable as $$select private.active_staff_session()$$;
create function private.staff_can_access_contact(uuid,uuid) returns boolean language sql stable as $$select $2::text=current_setting('test.contact',true)$$;
create table public.client_access(contact_id uuid primary key,membership_id uuid,user_id uuid unique,status text,needs_onboarding_claim bool);
create table public.client_memberships(id uuid primary key,primary_contact_id uuid,activation_id uuid,status text);
create table public.journey_enrollment_activations(id uuid primary key,contact_id uuid,access_status text,gates_complete bool);
create function private.enrollment_gates_complete(public.journey_enrollment_activations) returns boolean language sql stable as $$select $1.gates_complete$$;
create table public.contact_tags(contact_id uuid, tag text);
create table public.nutrition_methodologies(id uuid,status text);
create table public.recipes(id uuid,status text,methodology_id uuid,title text,image_url text,image_alt text,nutrition jsonb);
create table public.client_meal_plan_items(id uuid primary key,meal_plan_id uuid,contact_id uuid,scheduled_date date,meal_slot text,recipe_id uuid,custom_title text,notes text,status text default 'planned',sort_order int default 100);
create table public.client_meal_plans(id uuid primary key default gen_random_uuid(),contact_id uuid,membership_id uuid,assigned_by uuid,title text,starts_on date,ends_on date,status text,notes text,updated_at timestamptz default now(),created_at timestamptz default now());
create table public.contact_activity(contact_id uuid,activity_type text,title text,actor_user_id uuid,metadata jsonb);
create function private.client_nutrition_day(uuid,date) returns jsonb language sql stable as $$select jsonb_build_object('date',$2,'items','[]'::jsonb)$$;
create function private.client_nutrition_targets(uuid) returns jsonb language sql stable as $$select '{}'::jsonb$$;
create function private.client_nutrition_sources() returns jsonb language sql stable as $$select '{}'::jsonb$$;
create function private.client_nutrition_trends(uuid,date,int) returns jsonb language sql stable as $$select '[]'::jsonb$$;
create function public.admin_get_client_nutrition_day(uuid,date) returns jsonb language plpgsql stable security definer as $$ begin
 if (private.active_staff_session() and private.staff_can_access_contact(auth.uid(),$1)) is not true then raise insufficient_privilege;end if;
 return private.client_nutrition_day($1,$2); end $$;

create function private.client_surface_staff_access(uuid) returns boolean language sql stable as $$
  select private.active_staff_session() and private.staff_can_access_contact(auth.uid(), $1)
    and current_setting('test.assigned',true)='yes' and current_setting('test.minor',true)='no';
$$;

\ir ../../../supabase/migrations/20261211161327_coach_meal_programming.sql
do $test$
declare
  contact uuid := gen_random_uuid(); member uuid := gen_random_uuid(); coach uuid := gen_random_uuid();
  activation uuid := gen_random_uuid(); membership uuid := gen_random_uuid(); request uuid := gen_random_uuid(); payload jsonb;
begin
  insert into public.client_access values(contact,membership,member,'active',false);
  insert into public.client_memberships values(membership,contact,activation,'active');
  insert into public.journey_enrollment_activations values(activation,contact,'active',true);
  perform set_config('test.uid',coach::text,true),set_config('test.contact',contact::text,true),set_config('test.coach','yes',true), set_config('test.assigned','yes',true), set_config('test.minor','no',true);
  assert public.get_my_client_nutrition_contact() is null;
  assert public.coach_add_client_meal(contact,current_date,'lunch','Test lunch',null,'Test note',request)=request;
  assert public.coach_add_client_meal(contact,current_date,'lunch','Test lunch',null,'Test note',request)=request;
  assert (select count(*)=1 from public.client_meal_plan_items);
  payload := public.coach_get_client_meals(contact,current_date);
  assert payload#>>'{plan,items,0,title}'='Test lunch';
  begin perform public.coach_add_client_meal(gen_random_uuid(),current_date,'lunch','Denied',null,null,gen_random_uuid()); raise exception 'wrong client allowed'; exception when insufficient_privilege then null; end;
  perform set_config('test.assigned','no',true);
  begin perform public.coach_get_client_meals(contact,current_date); raise exception 'CRM-only actor read private plan'; exception when insufficient_privilege then null; end;
  begin perform public.coach_add_client_meal(contact,current_date,'lunch','Denied',null,null,gen_random_uuid()); raise exception 'CRM-only actor programmed plan'; exception when insufficient_privilege then null; end;
  perform set_config('test.assigned','yes',true),set_config('test.minor','yes',true);
  begin perform public.coach_get_client_meals(contact,current_date); raise exception 'minor read allowed'; exception when insufficient_privilege then null; end;
  begin perform public.coach_add_client_meal(contact,current_date,'lunch','Denied',null,null,gen_random_uuid()); raise exception 'minor write allowed'; exception when insufficient_privilege then null; end;
  perform set_config('test.minor','no',true);
  perform set_config('test.uid',member::text,true),set_config('test.coach','no',true);
  assert public.get_my_client_nutrition_contact()=contact;
  assert public.get_my_client_nutrition(current_date)#>>'{plan,items,0,title}'='Test lunch';
  begin perform public.coach_add_client_meal(contact,current_date,'lunch','Denied',null,null,gen_random_uuid()); raise exception 'member programming allowed'; exception when insufficient_privilege then null; end;
  update public.journey_enrollment_activations set gates_complete=false where id=activation;
  assert public.get_my_client_nutrition_contact() is null;
  begin perform public.get_my_client_nutrition(current_date); raise exception 'not entitled allowed'; exception when insufficient_privilege then null; end;
  update public.client_memberships set activation_id=null where id=membership;
  assert public.get_my_client_nutrition_contact() is null;
  insert into public.contact_tags values(contact,'client');
  assert public.get_my_client_nutrition_contact()=contact;
  update public.client_access set needs_onboarding_claim=true where contact_id=contact;
  assert public.get_my_client_nutrition_contact() is null;
end;
$test$;

rollback;
