BEGIN;

-- The Client Files path check requires member_visible at INSERT time. Stage
-- the metadata behind a separate, restrictive policy until Storage confirms
-- the matching private object. Do not relax the care-team or lifecycle rules.
ALTER TABLE public.client_documents
  ADD COLUMN IF NOT EXISTS client_workspace boolean NOT NULL DEFAULT false,
  ADD COLUMN staff_upload_pending boolean NOT NULL DEFAULT false;

CREATE POLICY pending_staff_upload_read ON public.client_documents AS RESTRICTIVE
  FOR SELECT TO authenticated USING (
    NOT staff_upload_pending OR (
      uploaded_by_user_id = (SELECT auth.uid())
      AND (SELECT private.active_staff_session())
      AND private.staff_can_access_contact(auth.uid(),contact_id)
      AND private.staff_can_manage_document_category(category)
    )
  );

CREATE FUNCTION private.guard_staff_file_delivery() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF TG_OP='INSERT' AND NEW.staff_upload_pending THEN
    IF NOT private.active_staff_session() OR NEW.uploaded_by_user_id IS DISTINCT FROM auth.uid()
      OR NOT private.staff_can_access_contact(auth.uid(),NEW.contact_id)
      OR NOT private.staff_can_manage_document_category(NEW.category)
      OR NOT private.staff_can_view_document_category(NEW.category)
      OR NEW.size_bytes IS NULL OR NEW.size_bytes NOT BETWEEN 1 AND 26214400
      OR split_part(NEW.storage_path,'/',1) <> NEW.contact_id::text
      OR split_part(NEW.storage_path,'/',2) <> NEW.id::text
      OR cardinality(string_to_array(NEW.storage_path,'/'))<>3
      OR split_part(NEW.storage_path,'/',3) !~ '^[A-Za-z0-9._-]{1,180}$'
      OR split_part(NEW.storage_path,'/',3) IN ('.','..') THEN
      RAISE EXCEPTION 'Check the file and client permissions.' USING ERRCODE='42501';
    END IF;
  ELSIF TG_OP='UPDATE' AND (NEW.staff_upload_pending OR OLD.staff_upload_pending) THEN
    IF NOT OLD.staff_upload_pending OR OLD.uploaded_by_user_id IS DISTINCT FROM auth.uid()
      OR (NEW.id,NEW.contact_id,NEW.storage_path,NEW.size_bytes,NEW.category,NEW.uploaded_by_user_id,NEW.member_visible,NEW.client_workspace)
         IS DISTINCT FROM (OLD.id,OLD.contact_id,OLD.storage_path,OLD.size_bytes,OLD.category,OLD.uploaded_by_user_id,OLD.member_visible,OLD.client_workspace) THEN
      RAISE EXCEPTION 'The upload target cannot be changed.' USING ERRCODE='42501';
    END IF;
    IF NOT NEW.staff_upload_pending AND NOT EXISTS (
      SELECT 1 FROM storage.objects o WHERE o.bucket_id='client-documents'
        AND o.name=OLD.storage_path AND o.owner_id=auth.uid()::text
        AND (o.metadata->>'size')::bigint=OLD.size_bytes
    ) THEN
      RAISE EXCEPTION 'The private file could not be verified.' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.guard_staff_file_delivery() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_staff_file_delivery BEFORE INSERT OR UPDATE ON public.client_documents
  FOR EACH ROW EXECUTE FUNCTION private.guard_staff_file_delivery();

COMMIT;
