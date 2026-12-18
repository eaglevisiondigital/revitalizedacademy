-- After HHL guest sessions. No table grants. Only a scoped staff registrant
-- can be selected and the caller cannot supply either actor or recipient.
BEGIN;
CREATE FUNCTION private.hhl_schedule_follow_up(p_contact_id uuid,p_title text,p_due_at timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid := auth.uid(); result uuid;
BEGIN
  IF actor IS NULL OR p_contact_id IS NULL
    OR private.hhl_staff_allowed(false,p_contact_id) IS NOT TRUE
    OR private.staff_has_permission(actor,'crm.manage') IS NOT TRUE THEN
    RAISE insufficient_privilege;
  END IF;
  IF p_due_at IS NULL OR NOT isfinite(p_due_at) OR p_title IS NULL
    OR length(btrim(p_title)) NOT BETWEEN 1 AND 180 OR p_title ~ '[[:cntrl:]]' THEN
    RAISE invalid_parameter_value;
  END IF;
  PERFORM pg_advisory_xact_lock_shared(hashtextextended('hhl-privacy',0));
  IF NOT EXISTS (SELECT 1 FROM private.hhl_scoped_attendance a WHERE a.contact_id=p_contact_id) THEN
    RAISE insufficient_privilege;
  END IF;
  INSERT INTO public.follow_up_tasks(contact_id,assigned_to,created_by,title,due_at,status,priority)
    VALUES(p_contact_id,actor,actor,btrim(p_title),p_due_at,'open','normal') RETURNING id INTO result;
  RETURN result;
END $$;
CREATE FUNCTION public.hhl_schedule_follow_up(p_contact_id uuid,p_title text,p_due_at timestamptz)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.hhl_schedule_follow_up(p_contact_id,p_title,p_due_at)
$$;
REVOKE ALL ON FUNCTION private.hhl_schedule_follow_up(uuid,text,timestamptz),
  public.hhl_schedule_follow_up(uuid,text,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.hhl_schedule_follow_up(uuid,text,timestamptz),
  public.hhl_schedule_follow_up(uuid,text,timestamptz) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
