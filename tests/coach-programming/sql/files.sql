-- Run with psql in a disposable, empty PostgreSQL 17 database.
\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create schema auth;
create schema private;
create schema storage;
grant usage on schema auth,private,storage,public to authenticated;
create function auth.uid() returns uuid stable language sql as $$select current_setting('test.uid',true)::uuid$$;
create table public.household_members(contact_id uuid,status text,date_of_birth date,relationship_type text);
create table public.contacts(id uuid primary key);
create table public.contact_tags(contact_id uuid,tag text);
create table public.journey_enrollment_activations(id uuid, contact_id uuid,access_status text,legal_gates boolean);
create table public.client_memberships(id uuid, primary_contact_id uuid,status text, activation_id uuid);
create table public.client_access(contact_id uuid, membership_id uuid,user_id uuid,status text,needs_onboarding_claim bool);
create table public.client_coach_assignments(contact_id uuid,membership_id uuid,coach_user_id uuid,status text,ended_at timestamptz);
create table public.client_documents(id uuid primary key,contact_id uuid,title text,description text,category text,original_filename text,storage_path text,created_at timestamptz,member_visible bool, client_workspace bool,status text default 'active',uploaded_by_user_id uuid);
create table storage.objects(id uuid default gen_random_uuid(), name text, bucket_id text);
create function private.enrollment_gates_complete(a public.journey_enrollment_activations) returns boolean stable language sql as $$select a.legal_gates$$;
create function private.active_staff_session() returns boolean stable language sql as $$select auth.uid()='00000000-0000-4000-8000-000000000011'::uuid$$;
create function private.staff_can_manage_document_category(c text) returns boolean stable language sql as $$select c='coaching' and private.active_staff_session()$$;
create function private.staff_can_view_document_category(c text) returns boolean stable language sql as $$select private.staff_can_manage_document_category(c)$$;
create function private.staff_can_access_contact(u uuid,c uuid) returns boolean stable language sql as $$select u=auth.uid() and private.active_staff_session()$$;
alter table public.client_documents enable row level security;
alter table storage.objects enable row level security;
grant select on public.client_access, public.client_coach_assignments,public.client_memberships,public.journey_enrollment_activations,public.contact_tags to authenticated;
grant select,insert,update on public.client_documents to authenticated;
grant select,insert on storage.objects to authenticated;
create view public.my_client_files with (security_invoker=true) as select id,title,description,category,original_filename,storage_path,created_at from public.client_documents;
grant select on public.my_client_files to authenticated;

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

CREATE OR REPLACE FUNCTION private.client_migration_access(p_contact_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.client_access access
    join public.client_memberships membership on membership.id = access.membership_id
      and membership.primary_contact_id = access.contact_id and membership.status = 'active'
    join public.contact_tags tag on tag.contact_id = access.contact_id and tag.tag = 'client'
    where access.contact_id = p_contact_id
      and access.user_id = (select auth.uid())
      and access.status = 'active'
      and not access.needs_onboarding_claim
  );
$function$
;
CREATE OR REPLACE FUNCTION private.full_member_access()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
 SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM public.client_access ca JOIN public.client_memberships cm ON cm.id=ca.membership_id JOIN public.journey_enrollment_activations a ON a.id=cm.activation_id
 WHERE ca.user_id=auth.uid() AND ca.status='active' AND NOT ca.needs_onboarding_claim AND cm.status='active' AND a.access_status='active' AND private.enrollment_gates_complete(a));
$function$
;
CREATE OR REPLACE FUNCTION private.staff_in_client_file_care_team(p_contact_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.active_staff_session() and exists (
    select 1 from public.client_coach_assignments as assignment
    where assignment.contact_id = p_contact_id
      and assignment.coach_user_id = (select auth.uid())
      and assignment.status = 'active'
      and assignment.ended_at is null
      and (assignment.membership_id is null or exists (
        select 1 from public.client_memberships as member
        join public.client_access as access on access.membership_id = member.id
        where member.id = assignment.membership_id and member.status = 'active'
          and access.contact_id = assignment.contact_id
      ))
  );
$function$
;
CREATE POLICY client_document_object_delete ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'client-documents'::text) AND (EXISTS ( SELECT 1
   FROM client_documents d
  WHERE ((d.storage_path = objects.name) AND private.staff_can_manage_document_category(d.category)))))) ;
CREATE POLICY client_document_object_insert ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated  WITH CHECK (((bucket_id = 'client-documents'::text) AND (EXISTS ( SELECT 1
   FROM client_documents d
  WHERE ((d.storage_path = objects.name) AND (d.status = 'active'::text) AND (((d.contact_id IN ( SELECT ca.contact_id
           FROM client_access ca
          WHERE (ca.user_id = ( SELECT auth.uid() AS uid)))) AND (d.category = ANY (ARRAY['general'::text, 'progress'::text])) AND d.member_visible AND (d.uploaded_by_user_id = ( SELECT auth.uid() AS uid))) OR private.staff_can_manage_document_category(d.category)))))));
CREATE POLICY client_document_object_select ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'client-documents'::text) AND (EXISTS ( SELECT 1
   FROM client_documents d
  WHERE ((d.storage_path = objects.name) AND (d.status = 'active'::text) AND ((d.member_visible AND (d.contact_id IN ( SELECT ca.contact_id
           FROM client_access ca
          WHERE (ca.user_id = ( SELECT auth.uid() AS uid))))) OR private.staff_can_view_document_category(d.category))))))) ;
CREATE POLICY client_documents_insert ON public.client_documents AS PERMISSIVE FOR INSERT TO authenticated  WITH CHECK ((((contact_id IN ( SELECT ca.contact_id
   FROM client_access ca
  WHERE (ca.user_id = ( SELECT auth.uid() AS uid)))) AND (category = ANY (ARRAY['general'::text, 'progress'::text])) AND member_visible AND (uploaded_by_user_id = ( SELECT auth.uid() AS uid))) OR (private.staff_can_manage_document_category(category) AND private.staff_can_access_contact(( SELECT auth.uid() AS uid), contact_id))));
CREATE POLICY client_documents_select ON public.client_documents AS PERMISSIVE FOR SELECT TO authenticated USING (((member_visible AND (contact_id IN ( SELECT ca.contact_id
   FROM client_access ca
  WHERE (ca.user_id = ( SELECT auth.uid() AS uid))))) OR (private.staff_can_view_document_category(category) AND private.staff_can_access_contact(( SELECT auth.uid() AS uid), contact_id)))) ;
CREATE POLICY client_documents_update ON public.client_documents AS PERMISSIVE FOR UPDATE TO authenticated USING ((private.staff_can_manage_document_category(category) AND private.staff_can_access_contact(( SELECT auth.uid() AS uid), contact_id))) WITH CHECK ((private.staff_can_manage_document_category(category) AND private.staff_can_access_contact(( SELECT auth.uid() AS uid), contact_id)));
CREATE POLICY client_workspace_document_insert ON public.client_documents AS RESTRICTIVE FOR INSERT TO authenticated  WITH CHECK (((NOT client_workspace) OR (private.staff_in_client_file_care_team(contact_id) AND private.staff_can_manage_document_category(category) AND (uploaded_by_user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM contact_tags tag
  WHERE ((tag.contact_id = client_documents.contact_id) AND (tag.tag = 'client'::text)))))));
CREATE POLICY client_workspace_document_read ON public.client_documents AS RESTRICTIVE FOR SELECT TO authenticated USING (((NOT client_workspace) OR private.staff_in_client_file_care_team(contact_id) OR (member_visible AND (status = 'active'::text) AND private.client_migration_access(contact_id)))) ;
CREATE POLICY client_workspace_document_update ON public.client_documents AS RESTRICTIVE FOR UPDATE TO authenticated USING (((NOT client_workspace) OR private.staff_in_client_file_care_team(contact_id))) WITH CHECK (((NOT client_workspace) OR private.staff_in_client_file_care_team(contact_id)));
CREATE POLICY lifecycle_paid_access ON public.client_documents AS RESTRICTIVE FOR ALL TO authenticated USING ((( SELECT private.active_staff_session() AS active_staff_session) OR ( SELECT private.full_member_access() AS full_member_access) OR (client_workspace AND private.client_migration_access(contact_id)))) WITH CHECK ((( SELECT private.active_staff_session() AS active_staff_session) OR ( SELECT private.full_member_access() AS full_member_access)));
CREATE POLICY lifecycle_storage ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated USING ((( SELECT private.active_staff_session() AS active_staff_session) OR ( SELECT private.full_member_access() AS full_member_access) OR ((bucket_id = 'client-documents'::text) AND (EXISTS ( SELECT 1
   FROM client_documents document
  WHERE ((document.storage_path = objects.name) AND document.client_workspace AND (document.status = 'active'::text) AND private.client_migration_access(document.contact_id))))))) WITH CHECK ((( SELECT private.active_staff_session() AS active_staff_session) OR ( SELECT private.full_member_access() AS full_member_access)));

\ir ../../../supabase/migrations/20261211161343_coaching_client_files.sql
\set coach '00000000-0000-4000-8000-000000000011'
\set client '00000000-0000-4000-8000-000000000012'
\set other '00000000-0000-4000-8000-000000000013'
\set contact '00000000-0000-4000-8000-000000000021'
\set membership '00000000-0000-4000-8000-000000000022'
\set activation '00000000-0000-4000-8000-000000000023'
\set doc '00000000-0000-4000-8000-000000000024'
insert into public.journey_enrollment_activations values (:'activation',:'contact','active',true);
insert into public.client_memberships values(:'membership',:'contact','active',:'activation');
insert into public.client_access values(:'contact',:'membership',:'client','active',false);
insert into public.client_coach_assignments values(:'contact',:'membership',:'coach','active',null);
set role authenticated;
set test.uid to :'coach';
insert into public.client_documents(id,contact_id,title,category,storage_path,member_visible,client_workspace,uploaded_by_user_id) values (:'doc',:'contact','sample','coaching','test.pdf',false,true,:'coach');
insert into storage.objects(name,bucket_id) values('test.pdf','client-documents');
set test.uid to :'client';
do $$begin assert (select count(*)=0 from public.my_client_files);assert (select count(*)=0 from storage.objects);end$$;
set test.uid to :'coach';
update public.client_documents set member_visible=true where id=:'doc';
set test.uid to :'client';
do $$begin assert public.get_my_client_file_access()='{"can_read":true,"can_upload":false}'::jsonb;assert (select count(*)=1 from public.my_client_files);assert (select count(*)=1 from storage.objects);end$$;
set test.uid to :'other';
do $$begin assert public.get_my_client_file_access()='{"can_read":false,"can_upload":false}'::jsonb;assert (select count(*)=0 from public.my_client_files);assert (select count(*)=0 from storage.objects);end$$;
reset role;
update public.journey_enrollment_activations set legal_gates=false;
set role authenticated;
set test.uid to :'client';
do $$begin assert (select count(*)=0 from public.my_client_files);assert (select count(*)=0 from storage.objects);assert not (public.get_my_client_file_access()->>'can_read')::boolean;end$$;
reset role;
update public.journey_enrollment_activations set legal_gates=true;
insert into public.household_members values(:'contact','active',null,'dependent');
set role authenticated;
set test.uid to :'client';
do $$begin assert (select count(*)=0 from public.my_client_files);assert (select count(*)=0 from storage.objects);end$$;
set test.uid to :'coach';
do $$begin assert not private.coach_can_share_workspace_file('00000000-0000-4000-8000-000000000021');end$$;
reset role;
delete from public.household_members;
update public.client_coach_assignments set ended_at=now();
set role authenticated;
set test.uid to :'coach';
do $$begin begin insert into public.client_documents(id,contact_id,title,category,storage_path,member_visible,client_workspace,uploaded_by_user_id) values(gen_random_uuid(),'00000000-0000-4000-8000-000000000021','forbidden','coaching','deny.pdf',true,true,auth.uid());raise exception 'unassigned coach inserted';exception when insufficient_privilege then null;end;end$$;
reset role;
update public.client_memberships set activation_id=null;
insert into public.contact_tags values(:'contact','client');
set role authenticated;
set test.uid to :'client';
do $$begin assert (select count(*)=1 from public.my_client_files);assert (select count(*)=1 from storage.objects);assert public.get_my_client_file_access()='{"can_read":true,"can_upload":true}'::jsonb;end$$;

rollback;
