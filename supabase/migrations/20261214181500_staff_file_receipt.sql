BEGIN;
-- Record only verified deliveries. Do not give browsers write access to activity.
CREATE FUNCTION private.staff_file_receipt() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF private.active_staff_session() IS NOT TRUE OR NEW.uploaded_by_user_id IS DISTINCT FROM auth.uid()
     OR private.staff_can_access_contact(auth.uid(),NEW.contact_id) IS NOT TRUE
     OR private.staff_can_manage_document_category(NEW.category) IS NOT TRUE THEN
    RAISE insufficient_privilege;
  END IF;
  INSERT INTO public.contact_activity(contact_id,activity_type,title,detail,actor_user_id,metadata)
  VALUES(NEW.contact_id,'document_uploaded','Client document uploaded',NEW.title,auth.uid(),
    jsonb_build_object('document_id',NEW.id,'category',NEW.category));
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.staff_file_receipt() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER staff_file_receipt AFTER UPDATE OF staff_upload_pending ON public.client_documents
  FOR EACH ROW WHEN (OLD.staff_upload_pending AND NOT NEW.staff_upload_pending)
  EXECUTE FUNCTION private.staff_file_receipt();
COMMIT;
