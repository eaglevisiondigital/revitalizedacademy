BEGIN;

-- Keep every occurrence in the existing queue. Only the Work Desk commands
-- and the completion trigger can supply recurrence metadata or history.
CREATE TABLE private.work_desk_weeks (
  task_id uuid PRIMARY KEY REFERENCES public.follow_up_tasks(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  previous_task_id uuid UNIQUE REFERENCES public.follow_up_tasks(id) ON DELETE SET NULL,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  zone_name text NOT NULL,
  local_time time NOT NULL,
  stopped_at timestamptz
);
CREATE TABLE private.work_desk_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.follow_up_tasks(id) ON DELETE CASCADE,
  assigned_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  assigned_by uuid NOT NULL,
  assigned_by_name text NOT NULL,
  assigned_to uuid NOT NULL,
  assigned_name text NOT NULL,
  previous_user uuid,
  previous_name text,
  title text NOT NULL
);
CREATE INDEX work_desk_assignments_task ON private.work_desk_assignments(task_id);
CREATE INDEX work_desk_assignments_history ON private.work_desk_assignments(assigned_at DESC, id DESC);

-- Respect the same task RLS, including contact scope, for each history read.
ALTER TABLE private.work_desk_weeks ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.work_desk_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY work_desk_weeks_read ON private.work_desk_weeks FOR SELECT TO authenticated USING (
  (SELECT private.active_staff_session()) AND (SELECT private.staff_has_permission(auth.uid(),'crm.view'))
  AND EXISTS (SELECT FROM public.follow_up_tasks t WHERE t.id=task_id)
);
CREATE POLICY work_desk_assignments_read ON private.work_desk_assignments FOR SELECT TO authenticated USING (
  (SELECT private.active_staff_session()) AND (SELECT private.staff_has_permission(auth.uid(),'crm.view'))
  AND EXISTS (SELECT FROM public.follow_up_tasks t WHERE t.id=task_id)
);
REVOKE ALL ON private.work_desk_weeks, private.work_desk_assignments FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON private.work_desk_weeks, private.work_desk_assignments TO authenticated;

CREATE VIEW public.admin_work_desk_assignments WITH (security_invoker=true) AS
  SELECT a.id,a.task_id,t.contact_id,a.title,a.assigned_at,a.assigned_by_name,a.assigned_name,a.previous_name
  FROM private.work_desk_assignments a JOIN public.follow_up_tasks t ON t.id=a.task_id;
REVOKE ALL ON public.admin_work_desk_assignments FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.admin_work_desk_assignments TO authenticated;

-- Append the weekly schedule to #338's staff view. The member RPC remains
-- limited to that member's own title, due date and priority.
CREATE OR REPLACE VIEW public.admin_work_desk WITH (security_invoker=true) AS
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
      ELSE 'upcoming' END) AS due_bucket,
    w.weekday AS recurrence_weekday, w.zone_name AS recurrence_timezone
  FROM public.follow_up_tasks t
  LEFT JOIN private.work_desk_weeks w ON w.task_id=t.id AND w.stopped_at IS NULL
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

CREATE FUNCTION private.may_manage_work_desk() RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
  SELECT auth.uid() IS NOT NULL AND private.active_staff_session()
    AND private.staff_has_permission(auth.uid(),'crm.view')
    AND private.staff_has_permission(auth.uid(),'crm.manage');
$$;
REVOKE ALL ON FUNCTION private.may_manage_work_desk() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.create_weekly_work_desk_task(p_title text,p_type text,p_recipient uuid,
  p_priority text,p_due_at timestamptz,p_weekday integer,p_timezone text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  task uuid;
  local_due timestamp;
BEGIN
  IF private.may_manage_work_desk() IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  IF p_due_at IS NULL OR NOT isfinite(p_due_at) OR p_weekday IS NULL OR p_weekday NOT BETWEEN 0 AND 6
     OR NOT EXISTS (SELECT FROM pg_timezone_names WHERE name=p_timezone) THEN
    RAISE EXCEPTION 'Choose a weekday, due date, time and valid time zone.' USING ERRCODE='22023';
  END IF;
  local_due := p_due_at AT TIME ZONE p_timezone;
  IF extract(dow FROM local_due) <> p_weekday THEN
    RAISE EXCEPTION 'The first due date must match the selected weekday.' USING ERRCODE='22023';
  END IF;
  task := private.create_work_desk_task(p_title,p_type,p_recipient,p_priority,p_due_at);
  INSERT INTO private.work_desk_weeks(task_id,weekday,zone_name,local_time)
    VALUES(task,p_weekday,p_timezone,local_due::time);
  RETURN task;
END;
$$;

CREATE FUNCTION private.stop_work_desk_recurrence(p_task uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF private.may_manage_work_desk() IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  -- Serialize Stop with completion, locking the queue row first in both paths.
  PERFORM 1 FROM public.follow_up_tasks t
    WHERE t.id=p_task AND t.status='open' AND t.task_type IN ('desk','desk_client')
      AND (t.contact_id IS NULL OR private.staff_can_access_contact(auth.uid(),t.contact_id))
    FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE private.work_desk_weeks SET stopped_at=statement_timestamp()
    WHERE task_id=p_task AND stopped_at IS NULL;
  RETURN FOUND;
END;
$$;

-- When the client completes an occurrence, the next task is still staff
-- authored. Only an internal recurrence row tied to that exact new UUID can
-- supply the original creator. Ordinary inserts still use the current actor.
CREATE OR REPLACE FUNCTION private.record_task_completion() RETURNS trigger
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
      SELECT prev.created_by INTO NEW.created_by
        FROM private.work_desk_weeks w JOIN public.follow_up_tasks prev ON prev.id=w.previous_task_id
        WHERE w.task_id=NEW.id AND prev.status='completed' AND prev.task_type=NEW.task_type
          AND prev.contact_id IS NOT DISTINCT FROM NEW.contact_id;
      IF NOT FOUND THEN NEW.created_by := actor; END IF;
      IF NEW.task_type = 'desk_client' AND (
        NOT private.staff_can_access_contact(NEW.created_by,NEW.contact_id)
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

CREATE FUNCTION private.repeat_work_desk_task() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  schedule private.work_desk_weeks%ROWTYPE;
  successor uuid := gen_random_uuid();
  recipient uuid := NEW.assigned_to;
  due_day date;
  today date;
  next_day date;
  next_due timestamptz;
BEGIN
  SELECT * INTO schedule FROM private.work_desk_weeks
    WHERE task_id=NEW.id AND stopped_at IS NULL;
  IF NOT FOUND THEN RETURN NULL; END IF;

  -- A revoked assignment must not grant new access or block completion.
  -- Keep general work available to the team if its assignee has since left.
  IF NEW.task_type='desk_client' AND (
    private.staff_can_access_contact(NEW.created_by,NEW.contact_id) IS NOT TRUE
    OR private.staff_has_permission(NEW.created_by,'crm.manage') IS NOT TRUE
    OR NOT EXISTS (SELECT FROM public.client_access ca WHERE ca.contact_id=NEW.contact_id
      AND ca.status='active' AND NOT ca.needs_onboarding_claim AND ca.user_id IS NOT NULL)
  ) THEN RETURN NULL; END IF;
  IF recipient IS NOT NULL AND NOT EXISTS (SELECT FROM public.staff_access s
    WHERE s.user_id=recipient AND s.status='active' AND private.staff_has_permission(s.user_id,'crm.view')
      AND (s.role<>'coach' OR s.onboarding_status IN ('complete','waived')))
  THEN recipient := NULL; END IF;

  -- Skip missed weeks and preserve the chosen local time across DST changes.
  -- An early completion still advances at least one occurrence.
  due_day := (NEW.due_at AT TIME ZONE schedule.zone_name)::date;
  today := (NEW.completed_at AT TIME ZONE schedule.zone_name)::date;
  next_day := greatest(due_day+1,today);
  next_day := next_day + ((schedule.weekday - extract(dow FROM next_day)::int + 7) % 7);
  next_due := (next_day + schedule.local_time) AT TIME ZONE schedule.zone_name;
  IF next_due <= NEW.completed_at THEN
    next_due := (next_day + 7 + schedule.local_time) AT TIME ZONE schedule.zone_name;
  END IF;

  -- Reserve exactly one successor before inserting it. The deferred key
  -- checks that the task exists at commit, including on member completions.
  INSERT INTO private.work_desk_weeks(task_id,previous_task_id,weekday,zone_name,local_time)
    VALUES(successor,NEW.id,schedule.weekday,schedule.zone_name,schedule.local_time)
    ON CONFLICT (previous_task_id) DO NOTHING;
  IF FOUND THEN
    INSERT INTO public.follow_up_tasks(id,contact_id,assigned_to,task_type,title,priority,due_at)
      VALUES(successor,NEW.contact_id,recipient,NEW.task_type,NEW.title,NEW.priority,next_due);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.repeat_work_desk_task() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER repeat_work_desk_task AFTER UPDATE OF status ON public.follow_up_tasks
  FOR EACH ROW WHEN (OLD.status='open' AND NEW.status='completed' AND NEW.task_type IN ('desk','desk_client'))
  EXECUTE FUNCTION private.repeat_work_desk_task();

-- The task itself can confer contact visibility in the CRM. Require the
-- recipient to have that visibility already, before updating assigned_to.
CREATE FUNCTION private.work_desk_assignees(p_task uuid)
RETURNS TABLE(user_id uuid,display_name text,role text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT s.user_id,coalesce(nullif(btrim(s.display_name),''),s.role),s.role
  FROM public.follow_up_tasks t CROSS JOIN public.staff_access s
  WHERE private.may_manage_work_desk() AND t.id=p_task AND t.status='open' AND t.task_type<>'desk_client'
    AND (t.contact_id IS NULL OR private.staff_can_access_contact(auth.uid(),t.contact_id))
    AND s.status='active' AND (s.role<>'coach' OR s.onboarding_status IN ('complete','waived'))
    AND private.staff_has_permission(s.user_id,'crm.view')
    AND (t.contact_id IS NULL OR private.staff_can_access_contact(s.user_id,t.contact_id))
  ORDER BY 2,1;
$$;

-- Snapshot names as well as IDs so that a later rename or reassignment does
-- not change the historical actor. A generated successor is not a new handoff.
CREATE FUNCTION private.record_work_desk_assignment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  actor uuid := auth.uid();
  prior uuid;
BEGIN
  IF NEW.assigned_to IS NULL OR actor IS NULL OR NEW.status<>'open' THEN RETURN NULL; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.task_type<>'desk' OR EXISTS (SELECT FROM private.work_desk_weeks WHERE task_id=NEW.id)
      THEN RETURN NULL; END IF;
  ELSE
    IF NEW.assigned_to IS NOT DISTINCT FROM OLD.assigned_to THEN RETURN NULL; END IF;
    prior := OLD.assigned_to;
  END IF;
  INSERT INTO private.work_desk_assignments(task_id,title,assigned_by,assigned_by_name,
    assigned_to,assigned_name,previous_user,previous_name)
  SELECT NEW.id,NEW.title,actor,coalesce(nullif(btrim(a.display_name),''),a.role),
    NEW.assigned_to,coalesce(nullif(btrim(s.display_name),''),s.role),prior,coalesce(nullif(btrim(p.display_name),''),p.role)
  FROM public.staff_access a JOIN public.staff_access s ON s.user_id=NEW.assigned_to
    LEFT JOIN public.staff_directory p ON p.user_id=prior
  WHERE a.user_id=actor;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.record_work_desk_assignment() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER record_work_desk_assignment AFTER INSERT OR UPDATE OF assigned_to ON public.follow_up_tasks
  FOR EACH ROW EXECUTE FUNCTION private.record_work_desk_assignment();

CREATE FUNCTION private.assign_work_desk_task(p_task uuid,p_assignee uuid,p_expected_assignee uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  actor uuid := auth.uid();
  work public.follow_up_tasks%ROWTYPE;
BEGIN
  IF private.may_manage_work_desk() IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO work FROM public.follow_up_tasks t WHERE t.id=p_task AND t.status='open'
    AND t.task_type<>'desk_client' AND t.assigned_to IS NOT DISTINCT FROM p_expected_assignee
    AND t.assigned_to IS DISTINCT FROM p_assignee
    AND (t.contact_id IS NULL OR private.staff_can_access_contact(actor,t.contact_id))
    FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT FROM private.work_desk_assignees(p_task) s WHERE s.user_id=p_assignee) THEN
    RAISE EXCEPTION 'Choose an active staff member with access to this work.' USING ERRCODE='42501';
  END IF;
  UPDATE public.follow_up_tasks SET assigned_to=p_assignee WHERE id=p_task;
  IF work.contact_id IS NOT NULL THEN
    INSERT INTO public.contact_activity(contact_id,activity_type,title,detail,actor_user_id,metadata)
      VALUES(work.contact_id,'work_assigned','Work assigned',work.title,actor,
        jsonb_build_object('task_id',p_task,'assigned_to',p_assignee,'journey_id',work.journey_id));
  END IF;
  RETURN true;
END;
$$;

CREATE FUNCTION public.create_weekly_work_desk_task(p_title text,p_type text,p_recipient uuid,
  p_priority text,p_due_at timestamptz,p_weekday integer,p_timezone text)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
  SELECT private.create_weekly_work_desk_task(p_title,p_type,p_recipient,p_priority,p_due_at,p_weekday,p_timezone);
$$;
CREATE FUNCTION public.stop_work_desk_recurrence(p_task uuid)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
  SELECT private.stop_work_desk_recurrence(p_task);
$$;
CREATE FUNCTION public.work_desk_assignees(p_task uuid)
RETURNS TABLE(user_id uuid,display_name text,role text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
  SELECT * FROM private.work_desk_assignees(p_task);
$$;
CREATE FUNCTION public.assign_work_desk_task(p_task uuid,p_assignee uuid,p_expected_assignee uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE
  work record;
BEGIN
  IF NOT private.assign_work_desk_task(p_task,p_assignee,p_expected_assignee) THEN RETURN false; END IF;

  -- Assign delegates just the task. Preserve Take It ownership updates under
  -- the caller's own RLS and grants where direct contact writes are supported.
  IF p_assignee=auth.uid() AND has_column_privilege('public.contacts','assigned_to','UPDATE')
      AND has_column_privilege('public.contacts','updated_at','UPDATE') THEN
    SELECT contact_id,journey_id,journey_step_id INTO work FROM public.follow_up_tasks
      WHERE id=p_task AND contact_id IS NOT NULL;
    IF FOUND THEN
      UPDATE public.contacts SET assigned_to=p_assignee,updated_at=statement_timestamp() WHERE id=work.contact_id;
      IF work.journey_id IS NOT NULL THEN
        UPDATE public.contact_journeys SET assigned_to=p_assignee,updated_at=statement_timestamp()
          WHERE id=work.journey_id AND contact_id=work.contact_id;
      END IF;
      IF work.journey_step_id IS NOT NULL THEN
        UPDATE public.contact_journey_steps step SET assigned_to=p_assignee,updated_at=statement_timestamp()
          FROM public.contact_journeys j WHERE step.id=work.journey_step_id AND step.journey_id=j.id
            AND j.contact_id=work.contact_id;
      END IF;
    END IF;
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION
  private.create_weekly_work_desk_task(text,text,uuid,text,timestamptz,integer,text),
  public.create_weekly_work_desk_task(text,text,uuid,text,timestamptz,integer,text),
  private.stop_work_desk_recurrence(uuid),public.stop_work_desk_recurrence(uuid),
  private.work_desk_assignees(uuid),public.work_desk_assignees(uuid),
  private.assign_work_desk_task(uuid,uuid,uuid),public.assign_work_desk_task(uuid,uuid,uuid)
FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION
  private.create_weekly_work_desk_task(text,text,uuid,text,timestamptz,integer,text),
  public.create_weekly_work_desk_task(text,text,uuid,text,timestamptz,integer,text),
  private.stop_work_desk_recurrence(uuid),public.stop_work_desk_recurrence(uuid),
  private.work_desk_assignees(uuid),public.work_desk_assignees(uuid),
  private.assign_work_desk_task(uuid,uuid,uuid),public.assign_work_desk_task(uuid,uuid,uuid)
TO authenticated;
COMMIT;
