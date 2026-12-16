BEGIN;

-- One open task and one transaction. A handoff must never leave a partial
-- due-date edit behind, and an old dialog must not complete changed work.
CREATE FUNCTION private.save_work_desk_task(
  p_task uuid, p_expected_assignee uuid, p_expected_due_at timestamptz,
  p_assignee uuid, p_due_at timestamptz, p_complete boolean
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  actor uuid := auth.uid();
  work public.follow_up_tasks%ROWTYPE;
BEGIN
  IF private.may_manage_work_desk() IS NOT TRUE THEN RAISE insufficient_privilege; END IF;

  SELECT * INTO work FROM public.follow_up_tasks t
    WHERE t.id=p_task AND t.status='open'
      AND t.assigned_to IS NOT DISTINCT FROM p_expected_assignee
      AND t.due_at IS NOT DISTINCT FROM p_expected_due_at
      AND (t.contact_id IS NULL OR private.staff_can_access_contact(actor,t.contact_id))
    FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  IF p_complete IS NULL OR (p_due_at IS NOT NULL AND NOT isfinite(p_due_at))
    OR (p_due_at IS NULL AND EXISTS (
      SELECT FROM private.work_desk_weeks WHERE task_id=p_task AND stopped_at IS NULL
    )) THEN
    RAISE invalid_parameter_value;
  END IF;

  -- Use the existing recipient checks and assignment history. This changes
  -- only the task, never the contact or journey owner (even for self).
  IF work.assigned_to IS DISTINCT FROM p_assignee THEN
    IF NOT private.assign_work_desk_task(p_task,p_assignee,p_expected_assignee) THEN RETURN false; END IF;
  END IF;

  -- The normal completion triggers stamp the actor, advance journey actions
  -- and create any weekly successor using the unchanged recurrence schedule.
  IF p_complete OR work.due_at IS DISTINCT FROM p_due_at THEN
    UPDATE public.follow_up_tasks
      SET due_at=p_due_at, status=CASE WHEN p_complete THEN 'completed' ELSE 'open' END
      WHERE id=p_task;
  END IF;
  IF p_complete AND work.contact_id IS NOT NULL THEN
    INSERT INTO public.contact_activity(contact_id,activity_type,title,detail,actor_user_id,metadata)
    VALUES(work.contact_id,'task_completed','Task completed',work.title,actor,
      jsonb_build_object('task_id',p_task,'journey_id',work.journey_id));
  END IF;
  RETURN true;
END;
$$;

CREATE FUNCTION public.save_work_desk_task(
  p_task uuid, p_expected_assignee uuid, p_expected_due_at timestamptz,
  p_assignee uuid, p_due_at timestamptz, p_complete boolean
) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
  SELECT private.save_work_desk_task(p_task,p_expected_assignee,p_expected_due_at,p_assignee,p_due_at,p_complete);
$$;
REVOKE ALL ON FUNCTION
  private.save_work_desk_task(uuid,uuid,timestamptz,uuid,timestamptz,boolean),
  public.save_work_desk_task(uuid,uuid,timestamptz,uuid,timestamptz,boolean)
FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION
  private.save_work_desk_task(uuid,uuid,timestamptz,uuid,timestamptz,boolean),
  public.save_work_desk_task(uuid,uuid,timestamptz,uuid,timestamptz,boolean)
TO authenticated;

COMMIT;
