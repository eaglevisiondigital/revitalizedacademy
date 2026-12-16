BEGIN;
-- Some deployments deliberately deny direct queue and CRM activity writes.
-- Keep task creation, attribution and contact activity in one transaction.
CREATE FUNCTION private.create_work_desk_task(p_title text, p_type text, p_recipient uuid, p_priority text, p_due_at timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  actor uuid := auth.uid();
  person uuid;
  task uuid;
BEGIN
  IF actor IS NULL OR private.active_staff_session() IS NOT TRUE OR
    private.staff_has_permission(actor,'crm.view') IS NOT TRUE OR
    private.staff_has_permission(actor,'crm.manage') IS NOT TRUE THEN
    RAISE insufficient_privilege;
  END IF;
  IF p_type IS NULL OR p_type NOT IN ('general','client','staff') OR
    (p_type = 'general') <> (p_recipient IS NULL) OR
    p_priority IS NULL OR p_priority NOT IN ('low','normal','high','urgent') OR
    p_title IS NULL OR char_length(btrim(p_title)) NOT BETWEEN 1 AND 240 OR
    (p_due_at IS NOT NULL AND NOT isfinite(p_due_at)) THEN
    RAISE invalid_parameter_value;
  END IF;
  IF p_type='client' THEN
    IF private.staff_can_access_contact(actor,p_recipient) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
    person := p_recipient;
  END IF;
  -- record_task_completion validates current staff and active client recipients.
  INSERT INTO public.follow_up_tasks(contact_id,assigned_to,task_type,title,priority,due_at,created_by)
    VALUES(person, CASE WHEN p_type='staff' THEN p_recipient END,
      CASE WHEN p_type='client' THEN 'desk_client' ELSE 'desk' END,
      btrim(p_title),p_priority,p_due_at,actor)
  RETURNING id INTO task;
  IF person IS NOT NULL THEN
    INSERT INTO public.contact_activity(contact_id,activity_type,title,detail,actor_user_id,metadata)
    VALUES(person,'task_created','Client task created',btrim(p_title),actor,jsonb_build_object('task_id',task));
  END IF;
  RETURN task;
END;
$$;

CREATE FUNCTION private.finish_work_desk_task(p_task uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  actor uuid := auth.uid();
  done public.follow_up_tasks%ROWTYPE;
BEGIN
  IF actor IS NULL OR private.active_staff_session() IS NOT TRUE OR
    private.staff_has_permission(actor,'crm.view') IS NOT TRUE OR
    private.staff_has_permission(actor,'crm.manage') IS NOT TRUE THEN
    RAISE insufficient_privilege;
  END IF;
  UPDATE public.follow_up_tasks t SET status='completed'
  WHERE t.id=p_task AND t.status='open' AND t.task_type IN ('desk','desk_client')
    AND (t.contact_id IS NULL OR private.staff_can_access_contact(actor,t.contact_id))
  RETURNING t.* INTO done;
  IF NOT FOUND THEN RETURN false; END IF;
  IF done.contact_id IS NOT NULL THEN
    INSERT INTO public.contact_activity(contact_id,activity_type,title,detail,actor_user_id,metadata)
    VALUES(done.contact_id,'task_completed','Task completed',done.title,actor,jsonb_build_object('task_id',done.id));
  END IF;
  RETURN true;
END;
$$;
CREATE FUNCTION public.create_work_desk_task(p_title text, p_type text, p_recipient uuid, p_priority text, p_due_at timestamptz)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
  SELECT private.create_work_desk_task(p_title,p_type,p_recipient,p_priority,p_due_at);
$$;
CREATE FUNCTION public.finish_work_desk_task(p_task uuid)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
  SELECT private.finish_work_desk_task(p_task);
$$;
REVOKE ALL ON FUNCTION private.create_work_desk_task(text,text,uuid,text,timestamptz),
  public.create_work_desk_task(text,text,uuid,text,timestamptz),private.finish_work_desk_task(uuid),
  public.finish_work_desk_task(uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.create_work_desk_task(text,text,uuid,text,timestamptz),
  public.create_work_desk_task(text,text,uuid,text,timestamptz),private.finish_work_desk_task(uuid),
  public.finish_work_desk_task(uuid) TO authenticated;
COMMIT;
