begin;

alter table public.client_documents add column client_workspace boolean not null default false;

alter table public.client_documents add constraint client_workspace_document_path_check
check (not client_workspace or (
  member_visible
  and split_part(storage_path, '/', 1) = contact_id::text
  and split_part(storage_path, '/', 2) = id::text
  and cardinality(string_to_array(storage_path, '/')) = 3
  and split_part(storage_path, '/', 3) ~ '^[A-Za-z0-9._-]+$'
  and split_part(storage_path, '/', 3) not in ('.', '..')
));

create function private.staff_in_client_file_care_team(p_contact_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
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
$$;

revoke all on function private.staff_in_client_file_care_team(uuid) from public, anon;
grant execute on function private.staff_in_client_file_care_team(uuid) to authenticated;

create function private.guard_client_workspace_document_scope()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.client_workspace is distinct from old.client_workspace or (
    old.client_workspace and (new.id, new.contact_id, new.storage_path)
      is distinct from (old.id, old.contact_id, old.storage_path)
  ) then
    raise exception 'File sharing scope cannot be changed' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function private.guard_client_workspace_document_scope() from public, anon, authenticated;

create trigger guard_client_workspace_document_scope
before update on public.client_documents for each row
execute function private.guard_client_workspace_document_scope();

-- The private Storage policies resolve objects through this RLS-protected table.
-- Apply the stricter sharing scope to these files while retaining the vault's
-- existing category permissions and document workflows.
create policy client_workspace_document_read on public.client_documents as restrictive
for select to authenticated using (
  not client_workspace or private.staff_in_client_file_care_team(contact_id)
  or (member_visible and status = 'active' and private.client_migration_access(contact_id))
);

-- Browser-side client inserts cannot bypass the authenticated upload function.
create policy client_workspace_document_insert on public.client_documents as restrictive
for insert to authenticated with check (
  not client_workspace or (
    private.staff_in_client_file_care_team(contact_id)
    and private.staff_can_manage_document_category(category)
    and uploaded_by_user_id = (select auth.uid())
    and exists (
      select 1 from public.contact_tags as tag
      where tag.contact_id = client_documents.contact_id and tag.tag = 'client'
    )
  )
);

create policy client_workspace_document_update on public.client_documents as restrictive
for update to authenticated
using (not client_workspace or private.staff_in_client_file_care_team(contact_id))
with check (not client_workspace or private.staff_in_client_file_care_team(contact_id));

-- A tagged active client can read the narrower workspace before the general
-- paid vault opens. Preserve all existing write and legacy access checks.
alter policy lifecycle_paid_access on public.client_documents
using (
  (select private.active_staff_session()) or (select private.full_member_access())
  or (client_workspace and private.client_migration_access(contact_id))
);

alter policy lifecycle_storage on storage.objects
using (
  (select private.active_staff_session()) or (select private.full_member_access())
  or (bucket_id = 'client-documents' and exists (
    select 1 from public.client_documents as document
    where document.storage_path = objects.name
      and document.client_workspace and document.status = 'active'
      and private.client_migration_access(document.contact_id)
  ))
);

create view public.my_client_files with (security_invoker = true) as
select id, title, description, category, original_filename, storage_path, created_at
from public.client_documents
where client_workspace and member_visible and status = 'active'
  and private.client_migration_access(contact_id);

revoke all on public.my_client_files from public, anon, authenticated;
grant select on public.my_client_files to authenticated;

create function public.client_files_access_allowed()
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (
    select 1 from public.client_access as access
    where access.user_id = (select auth.uid())
      and private.client_migration_access(access.contact_id)
  );
$$;

revoke all on function public.client_files_access_allowed() from public, anon;
grant execute on function public.client_files_access_allowed() to authenticated;

commit;
