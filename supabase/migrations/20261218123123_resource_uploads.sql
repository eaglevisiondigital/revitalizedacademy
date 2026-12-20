-- Private objects only. Persist a stable reference, never an expiring signed URL.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('learning-resources', 'learning-resources', false, 26214400,
  array['application/pdf','image/jpeg','image/png','audio/mpeg','video/mp4']);

create policy learning_resource_upload on storage.objects for insert to authenticated
with check (
  bucket_id = 'learning-resources'
  and (select private.active_staff_session())
  and (select private.staff_has_permission(auth.uid(), 'learning.manage'))
  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png|mp3|mp4)$'
);

-- The existing view checks active membership and individual/program assignments.
create policy learning_resource_read on storage.objects for select to authenticated
using (
  bucket_id = 'learning-resources' and (
    ((select private.active_staff_session())
      and (select private.staff_has_permission(auth.uid(), 'learning.manage')))
    or exists (select 1 from public.my_resources r
               where r.resource_url = 'resource-file:' || storage.objects.name)
  )
);

-- Compensating cleanup after a failed draft insert. Saved files are immutable.
create policy learning_resource_cleanup on storage.objects for delete to authenticated
using (
  bucket_id = 'learning-resources'
  and (select private.active_staff_session())
  and (select private.staff_has_permission(auth.uid(), 'learning.manage'))
  and owner_id = (select auth.uid())::text
  and not exists (select 1 from public.resource_library r
                  where r.resource_url = 'resource-file:' || storage.objects.name)
);
