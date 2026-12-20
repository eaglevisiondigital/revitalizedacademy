-- Run with psql -X -v ON_ERROR_STOP=1 -f tests/advocate-reassignment.sql
-- in a fresh, disposable local database only. The role and permission stubs
-- exercise the migration contract. They do not represent staff sessions.
create schema auth;
create schema private;
create role authenticated;
create role anon;
create role service_role;
grant usage on schema private to authenticated;
create table public.contacts(id uuid primary key, record_kind text, lifecycle_stage text, assigned_to uuid);
create table public.referral_profiles(id int, display_name text, referral_code text);
create table private.affiliate_memberships(user_id uuid, referral_profile_id int, eligible boolean);
create table private.affiliate_lead_owners(
  contact_id uuid primary key, affiliate_user_id uuid, source_surface text, first_conversion_id uuid,
  acquired_at timestamptz default now(), revision bigint default 1
);
create table private.affiliate_manual_assignment_history(
  contact_id uuid, affiliate_user_id uuid, assigned_by uuid, assigned_at timestamptz default now()
);
create table private.affiliate_conversions(contact_id uuid);

create function auth.uid() returns uuid language sql stable as $$
  select current_setting('test.actor',true)::uuid;
$$;
create function private.can_assign_affiliate_contact(uuid) returns boolean language sql stable as $$
  select $1='10000000-0000-4000-8000-000000000001';
$$;
create function private.staff_can_access_contact(uuid,uuid) returns boolean language sql stable as $$
  select current_setting('test.scope',true)='allowed';
$$;
create function private.affiliate_referral_authority(uuid) returns boolean language sql stable as $$
  select eligible from private.affiliate_memberships where user_id=$1;
$$;

\ir ../supabase/environment-migrations/advocate-preview/20261220183208_advocate_manual_reassignment.sql

do $test$
declare
  owner_id uuid := '10000000-0000-4000-8000-000000000001';
  first_id uuid := gen_random_uuid();
  second_id uuid := gen_random_uuid();
  lead_id uuid := gen_random_uuid();
  inactive_id uuid := gen_random_uuid();
  result jsonb;
  target uuid;
begin
  insert into public.contacts values(lead_id,'crm','lead',owner_id);
  insert into public.referral_profiles values(1,'First',null),(2,'Second',null),(3,'Inactive',null);
  insert into private.affiliate_memberships values(first_id,1,true),(second_id,2,true),(inactive_id,3,false);
  insert into private.affiliate_lead_owners(contact_id,affiliate_user_id,source_surface) values(lead_id,first_id,'manual');
  perform set_config('test.scope','allowed',true);
  perform set_config('test.actor',owner_id::text,true);
  -- An advocate-created contact lacks a manual staff assignment.
  begin
    perform public.staff_reassign_affiliate_contact(lead_id,first_id,1,second_id);
    raise exception 'Accepted missing history';
  exception when insufficient_privilege then null; end;
  insert into private.affiliate_manual_assignment_history(contact_id,affiliate_user_id,assigned_by)
    values(lead_id,first_id,owner_id);
  insert into private.affiliate_conversions values(lead_id);
  begin
    perform public.staff_reassign_affiliate_contact(lead_id,first_id,1,second_id);
    raise exception 'Transferred a tracked conversion';
  exception when insufficient_privilege then null; end;
  delete from private.affiliate_conversions;
  update public.contacts set lifecycle_stage='client';
  begin
    perform public.staff_reassign_affiliate_contact(lead_id,first_id,1,second_id);
    raise exception 'Transferred a client';
  exception when insufficient_privilege then null; end;
  update public.contacts set lifecycle_stage='lead';
  if has_function_privilege('anon','public.staff_reassign_affiliate_contact(uuid,uuid,bigint,uuid)','execute')
    or has_function_privilege('service_role','public.staff_reassign_affiliate_contact(uuid,uuid,bigint,uuid)','execute')
    or has_function_privilege('authenticated','private.is_manual_advocate_lead(uuid,uuid)','execute')
  then raise exception 'Unexpected execute grant'; end if;
  set local role authenticated;
  perform set_config('test.actor',first_id::text,true);
  result := public.staff_affiliate_contact_assignment(lead_id);
  if result->'owner' ? 'id' or result->'owner' ? 'can_reassign' or result->>'eligible_affiliates' is not null
    then raise exception 'Advocate received owner controls'; end if;
  begin
    perform public.staff_reassign_affiliate_contact(lead_id,first_id,1,second_id);
    raise exception 'Advocate could transfer';
  exception when insufficient_privilege then
    if sqlerrm <> 'affiliate_assignment_denied' then raise; end if;
  end;
  perform set_config('test.actor',owner_id::text,true);
  perform set_config('test.scope','denied',true);
  begin
    perform public.staff_reassign_affiliate_contact(lead_id,first_id,1,second_id);
    raise exception 'Owner without contact access could transfer';
  exception when insufficient_privilege then null; end;
  perform set_config('test.scope','allowed',true);
  result := public.staff_affiliate_contact_assignment(lead_id);
  if result->'owner'->>'id' is distinct from first_id::text or result->'owner'->>'can_reassign' is distinct from 'true'
    or jsonb_array_length(result->'eligible_affiliates') is distinct from 2
    then raise exception 'Missing owner controls'; end if;
  foreach target in array array[first_id,inactive_id,null::uuid,gen_random_uuid()] loop
    begin
      perform public.staff_reassign_affiliate_contact(lead_id,first_id,1,target);
      raise exception 'Accepted invalid target';
    exception when invalid_parameter_value then null; end;
  end loop;
  begin
    perform public.staff_reassign_affiliate_contact(lead_id,second_id,1,first_id);
    raise exception 'Ignored expected advocate';
  exception when serialization_failure then null; end;
  result := public.staff_reassign_affiliate_contact(lead_id,first_id,1,second_id);
  if result->>'changed' is distinct from 'true' or result->>'previous_affiliate_user_id' is distinct from first_id::text
    or result->>'affiliate_user_id' is distinct from second_id::text then raise exception 'Bad receipt'; end if;
  begin
    perform public.staff_reassign_affiliate_contact(lead_id,second_id,1,first_id);
    raise exception 'Ignored stale revision';
  exception when serialization_failure then null; end;
  result := public.staff_affiliate_contact_assignment(lead_id);
  if result->'owner'->>'id' is distinct from second_id::text or result->'owner'->>'revision' is distinct from '2'
    then raise exception 'Saved assignment did not match receipt'; end if;
  reset role;
  if (select assigned_to from public.contacts where id=lead_id) is distinct from owner_id
    or (select count(*) from private.affiliate_manual_assignment_history) <> 2
    or not exists(select from private.affiliate_manual_assignment_history where affiliate_user_id=second_id and assigned_by=owner_id)
    then raise exception 'Staff assignment or history incorrect'; end if;
end;
$test$;
