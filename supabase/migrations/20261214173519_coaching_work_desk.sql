BEGIN;

-- Continue to use the journey/CRM queue. A desk task can be team work, work
-- assigned to a staff user, or work explicitly shared with an enrolled client.
ALTER TABLE public.follow_up_tasks
  ALTER COLUMN contact_id DROP NOT NULL,
  ADD COLUMN completed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN completed_by_name text,
  ADD CONSTRAINT follow_up_tasks_desk_recipient CHECK (
    (contact_id IS NOT NULL OR task_type = 'desk')
    AND (task_type <> 'desk' OR contact_id IS NULL)
    AND (task_type <> 'desk_client' OR (contact_id IS NOT NULL AND assigned_to IS NULL))
    AND (task_type NOT IN ('desk','desk_client') OR (
      journey_id IS NULL AND journey_step_id IS NULL AND journey_action_id IS NULL
      AND char_length(btrim(title)) BETWEEN 1 AND 240
    ))
  );
CREATE INDEX follow_up_tasks_history ON public.follow_up_tasks(completed_at DESC, id)
  WHERE status = 'completed';
CREATE INDEX follow_up_tasks_completed_by ON public.follow_up_tasks(completed_by);

-- The existing contact-scoped policies stay in force for all contact work.
-- These extra grants cover only stand-alone tasks without any contact data.
CREATE POLICY desk_team_read ON public.follow_up_tasks FOR SELECT TO authenticated
  USING (contact_id IS NULL AND (SELECT private.active_staff_session())
    AND (SELECT private.staff_has_permission(auth.uid(), 'crm.view')));
CREATE POLICY desk_team_insert ON public.follow_up_tasks FOR INSERT TO authenticated
  WITH CHECK (contact_id IS NULL AND (SELECT private.active_staff_session())
    AND (SELECT private.staff_has_permission(auth.uid(), 'crm.view'))
    AND (SELECT private.staff_has_permission(auth.uid(), 'crm.manage')));
CREATE POLICY desk_team_update ON public.follow_up_tasks FOR UPDATE TO authenticated
  USING (contact_id IS NULL AND (SELECT private.active_staff_session())
    AND (SELECT private.staff_has_permission(auth.uid(), 'crm.view'))
    AND (SELECT private.staff_has_permission(auth.uid(), 'crm.manage')))
  WITH CHECK (contact_id IS NULL AND (SELECT private.active_staff_session())
    AND (SELECT private.staff_has_permission(auth.uid(), 'crm.view'))
    AND (SELECT private.staff_has_permission(auth.uid(), 'crm.manage')));

CREATE FUNCTION private.record_task_completion() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  actor uuid := auth.uid();
BEGIN
  IF TG_OP = 'UPDATE' AND (OLD.task_type IN ('desk','desk_client') OR NEW.task_type IN ('desk','desk_client'))
     AND (NEW.task_type,NEW.contact_id,NEW.created_by) IS DISTINCT FROM (OLD.task_type,OLD.contact_id,OLD.created_by) THEN
    RAISE EXCEPTION 'The task recipient type and contact cannot be changed.';
  END IF;
  IF NEW.task_type IN ('desk','desk_client') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.created_by := actor;
      IF NEW.task_type = 'desk_client' AND (
        NOT private.staff_can_access_contact(actor,NEW.contact_id)
        OR NOT EXISTS (SELECT 1 FROM public.client_access ca WHERE ca.contact_id=NEW.contact_id
          AND ca.status='active' AND NOT ca.needs_onboarding_claim AND ca.user_id IS NOT NULL)
      ) THEN
        RAISE EXCEPTION 'Choose an active client in your directory.' USING ERRCODE='42501';
      END IF;
    END IF;
    IF NEW.assigned_to IS NOT NULL AND (TG_OP='INSERT' OR OLD.assigned_to IS DISTINCT FROM NEW.assigned_to)
       AND NOT EXISTS (SELECT 1 FROM public.staff_access s WHERE s.user_id=NEW.assigned_to
         AND s.status='active' AND (s.role<>'coach' OR s.onboarding_status IN ('complete','waived'))) THEN
      RAISE EXCEPTION 'Choose an active staff member.';
    END IF;
  END IF;
  IF NEW.status <> 'completed' THEN
    NEW.completed_by := NULL;
    NEW.completed_by_name := NULL;
    IF NEW.status = 'open' THEN NEW.completed_at := NULL; END IF;
  ELSIF TG_OP = 'INSERT' OR OLD.status <> 'completed' THEN
    NEW.completed_at := statement_timestamp();
    NEW.completed_by := actor;
    SELECT coalesce(nullif(btrim(s.display_name),''),nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),s.role)
      INTO NEW.completed_by_name
      FROM (SELECT actor AS id) u
      LEFT JOIN public.staff_access s ON s.user_id=u.id
      LEFT JOIN public.client_access a ON a.user_id=u.id AND a.contact_id=NEW.contact_id
      LEFT JOIN public.contacts c ON c.id=a.contact_id;
    NEW.completed_by_name := coalesce(NEW.completed_by_name, CASE WHEN actor IS NULL THEN 'Automation' ELSE 'Account ' || left(actor::text,8) END);
  ELSE
    NEW.completed_at := OLD.completed_at;
    NEW.completed_by := OLD.completed_by;
    NEW.completed_by_name := OLD.completed_by_name;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.record_task_completion() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER record_task_completion BEFORE INSERT OR UPDATE ON public.follow_up_tasks
  FOR EACH ROW EXECUTE FUNCTION private.record_task_completion();

CREATE VIEW public.work_desk_clients WITH (security_invoker=true) AS
  SELECT c.id, c.first_name, c.last_name, c.email
  FROM public.contacts c JOIN public.client_access ca ON ca.contact_id=c.id
  WHERE ca.status='active' AND ca.user_id IS NOT NULL AND NOT ca.needs_onboarding_claim
    AND private.active_staff_session() AND private.staff_has_permission(auth.uid(),'crm.manage')
    AND private.staff_can_access_contact(auth.uid(),c.id);

-- Retain the original open queue's categories. For older completions use only
-- an activity with an explicit task ID, never infer the actor from the assignee.
CREATE VIEW public.admin_work_desk WITH (security_invoker=true) AS
  SELECT t.id AS task_id, t.contact_id, t.title, t.status, t.priority, t.task_type, t.created_at,
    t.due_at, t.assigned_to, staff.display_name AS assigned_name, t.completed_at, t.completed_by,
    coalesce(t.completed_by_name, history.actor_name) AS completed_by_name,
    t.journey_id, t.journey_step_id, q.journey_name, q.journey_step_name,
    c.first_name, c.last_name, c.email, c.phone, c.lifecycle_stage,
    coalesce(q.work_category, 'Follow-Up') AS work_category,
    coalesce(q.overdue, t.status='open' AND t.due_at IS NOT NULL AND t.due_at<now()) AS overdue,
    coalesce(q.due_bucket, CASE
      WHEN t.due_at < now() THEN 'overdue'
      WHEN t.due_at < date_trunc('day',now()) + interval '1 day' THEN 'today'
      WHEN t.due_at < now() + interval '72 hours' THEN 'soon'
      ELSE 'upcoming' END) AS due_bucket
  FROM public.follow_up_tasks t
  LEFT JOIN public.admin_work_queue q ON q.task_id=t.id
  LEFT JOIN public.contacts c ON c.id=t.contact_id
  LEFT JOIN public.staff_directory staff ON staff.user_id=t.assigned_to
  LEFT JOIN LATERAL (
    SELECT d.display_name AS actor_name FROM public.contact_activity a
    JOIN public.staff_directory d ON d.user_id=a.actor_user_id
    WHERE t.status='completed' AND t.completed_by_name IS NULL AND a.contact_id=t.contact_id
      AND a.activity_type='task_completed' AND a.metadata->>'task_id'=t.id::text
    ORDER BY a.created_at DESC LIMIT 1
  ) history ON true
  WHERE t.status IN ('open','completed') AND private.active_staff_session()
    AND private.staff_has_permission(auth.uid(), 'crm.view');

REVOKE ALL ON public.work_desk_clients, public.admin_work_desk FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.work_desk_clients, public.admin_work_desk TO authenticated;

-- Never expose private CRM notes or general staff tasks to members. The member
-- can read and complete only explicitly assigned work for their own active plan.
CREATE FUNCTION private.my_work_desk_tasks()
RETURNS TABLE (id uuid,title text,due_at timestamptz,priority text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT t.id,t.title,t.due_at,t.priority
  FROM public.follow_up_tasks t JOIN public.client_access a ON a.contact_id=t.contact_id
  WHERE t.task_type='desk_client' AND t.status='open'
    AND a.user_id=auth.uid() AND a.status='active' AND NOT a.needs_onboarding_claim
    AND private.full_member_access()
  ORDER BY t.due_at NULLS LAST,t.created_at;
$$;
CREATE FUNCTION public.my_work_desk_tasks()
RETURNS TABLE (id uuid,title text,due_at timestamptz,priority text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
  SELECT * FROM private.my_work_desk_tasks();
$$;
CREATE FUNCTION private.complete_my_work_desk_task(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  UPDATE public.follow_up_tasks t SET status='completed'
  FROM public.client_access a
  WHERE t.id=p_id AND t.task_type='desk_client' AND t.status='open'
    AND a.contact_id=t.contact_id AND a.user_id=auth.uid() AND a.status='active'
    AND NOT a.needs_onboarding_claim AND private.full_member_access();
  RETURN FOUND;
END;
$$;
CREATE FUNCTION public.complete_my_work_desk_task(p_id uuid) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path = pg_catalog AS $$
  SELECT private.complete_my_work_desk_task(p_id);
$$;
REVOKE ALL ON FUNCTION private.my_work_desk_tasks(),public.my_work_desk_tasks(),
  private.complete_my_work_desk_task(uuid),public.complete_my_work_desk_task(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.my_work_desk_tasks(),public.my_work_desk_tasks(),
  private.complete_my_work_desk_task(uuid),public.complete_my_work_desk_task(uuid) TO authenticated;
COMMIT;
