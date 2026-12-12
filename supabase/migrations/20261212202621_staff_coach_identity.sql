BEGIN;

-- Secondary identity only. Never rewrite the primary role, contact scope, agreement
-- state, or permission defaults. A primary Coach needs no additional flag.
ALTER TABLE public.staff_access ADD COLUMN is_coach boolean NOT NULL DEFAULT false;

-- Preserve the Team view's invoker policies and existing column order.
CREATE OR REPLACE VIEW public.admin_staff_access_directory WITH (security_invoker = true) AS
SELECT sa.user_id, sa.role, sa.display_name, sa.status, sa.onboarding_status,
       sa.created_at, sa.updated_at, sa.updated_by,
       c.id AS contact_id, c.email, c.phone, c.first_name, c.last_name,
       (SELECT jsonb_object_agg(pc.permission_key, private.staff_has_permission(sa.user_id, pc.permission_key))
        FROM public.staff_permission_catalog pc WHERE pc.active) AS effective_permissions,
       (SELECT count(*) FROM public.staff_agreements ag
        WHERE ag.staff_user_id = sa.user_id AND ag.required
          AND ag.status NOT IN ('signed','waived')) AS pending_required_agreements,
       (SELECT max(ag.signed_at) FROM public.staff_agreements ag
        WHERE ag.staff_user_id = sa.user_id AND ag.status = 'signed') AS last_staff_agreement_signed_at,
       sa.contact_scope, sa.is_coach
FROM public.staff_access sa
LEFT JOIN public.profiles p ON p.user_id = sa.user_id
LEFT JOIN public.contacts c ON c.id = p.contact_id;

-- CRM viewers can already see the staff directory, but may not read staff_access.
-- Expose only the extra flag and eligible IDs. Names and roles still use directory RLS.
CREATE FUNCTION private.staff_assignment_flags()
RETURNS TABLE (user_id uuid, is_coach boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT s.user_id, s.is_coach
  FROM public.staff_access s
  WHERE (SELECT auth.uid()) IS NOT NULL
    AND (SELECT private.active_staff_session())
    AND ((SELECT private.staff_has_permission(auth.uid(), 'crm.view'))
      OR (SELECT private.staff_has_permission(auth.uid(), 'staff.view')))
    AND s.status = 'active' AND s.onboarding_status IN ('complete','waived');
$$;
REVOKE ALL ON FUNCTION private.staff_assignment_flags() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION private.staff_assignment_flags() TO authenticated;

CREATE VIEW public.staff_assignment_directory WITH (security_invoker = true) AS
SELECT d.user_id, d.display_name, d.role, f.is_coach
FROM public.staff_directory d
JOIN private.staff_assignment_flags() f USING (user_id);
REVOKE ALL ON public.staff_assignment_directory FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.staff_assignment_directory TO authenticated;

-- A secondary Coach's existing capacity/acceptance settings must still be honored.
CREATE OR REPLACE VIEW public.admin_coach_capacity WITH (security_invoker = true) AS
SELECT sa.user_id, sa.display_name, sa.role,
       coalesce(scs.accepts_new_clients, true) AS accepts_new_clients,
       scs.max_active_clients, scs.max_sessions_per_day, scs.max_sessions_per_week,
       coalesce(scs.session_buffer_minutes, 15) AS session_buffer_minutes,
       coalesce(scs.default_session_minutes, 60) AS default_session_minutes,
       scs.time_zone, clients.active_clients,
       (SELECT count(*) FROM public.coaching_sessions cs
        WHERE cs.coach_user_id = sa.user_id AND cs.status = 'scheduled'
          AND cs.scheduled_start >= date_trunc('week', now())
          AND cs.scheduled_start < date_trunc('week', now()) + interval '7 days') AS scheduled_sessions_this_week,
       CASE WHEN scs.max_active_clients IS NOT NULL
         THEN greatest(0::bigint, scs.max_active_clients - clients.active_clients)
       END AS remaining_client_capacity
FROM public.staff_access sa
LEFT JOIN public.staff_capacity_settings scs ON scs.user_id = sa.user_id
CROSS JOIN LATERAL (
  SELECT count(*) AS active_clients FROM public.client_coach_assignments cca
  WHERE cca.coach_user_id = sa.user_id AND cca.role = 'primary' AND cca.status = 'active'
) clients
WHERE sa.status = 'active' AND sa.onboarding_status IN ('complete','waived')
  AND (sa.role IN ('owner','admin','coach') OR sa.is_coach);

-- No broad client UPDATE grant. Write and audit the flag in one transaction, using
-- the authenticated actor and locking the target before checking its current role.
CREATE FUNCTION private.set_staff_coach(p_user_id uuid, p_is_coach boolean, p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor_id uuid := auth.uid();
  actor_role text;
  target public.staff_access%rowtype;
BEGIN
  SELECT s.role INTO actor_role FROM public.staff_access s
  WHERE s.user_id = actor_id AND s.status = 'active'
    AND s.onboarding_status IN ('complete','waived') FOR NO KEY UPDATE;
  IF actor_role IS NULL OR private.staff_has_permission(actor_id, 'staff.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'Staff management permission required.' USING ERRCODE = '42501';
  END IF;
  IF p_is_coach IS NULL OR coalesce(p_reason,'') !~ '[^[:space:]]' OR length(p_reason) > 2000 THEN
    RAISE EXCEPTION 'Select Coach status and enter a reason of up to 2000 characters.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO target FROM public.staff_access WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Staff member not found.' USING ERRCODE = 'P0002';
  END IF;
  IF actor_role <> 'owner' AND (target.role = 'owner' OR actor_id = p_user_id) THEN
    RAISE EXCEPTION 'Only an Owner can change this Coach status.' USING ERRCODE = '42501';
  END IF;
  IF target.role = 'coach' THEN
    RAISE EXCEPTION 'This staff member already has Coach as their primary role.' USING ERRCODE = '22023';
  END IF;
  IF p_is_coach AND (target.status <> 'active' OR target.onboarding_status NOT IN ('complete','waived')) THEN
    RAISE EXCEPTION 'Active staff with completed onboarding required.' USING ERRCODE = '22023';
  END IF;
  IF target.is_coach IS DISTINCT FROM p_is_coach THEN
    UPDATE public.staff_access SET is_coach = p_is_coach, updated_by = actor_id, updated_at = now()
    WHERE user_id = target.user_id;
    INSERT INTO public.staff_access_audit (staff_user_id, action, actor_user_id, previous_value, new_value, reason)
    VALUES (target.user_id, 'staff_coach_changed', actor_id,
            jsonb_build_object('role', target.role, 'is_coach', target.is_coach),
            jsonb_build_object('role', target.role, 'is_coach', p_is_coach), btrim(p_reason));
  END IF;
  RETURN p_is_coach;
END;
$$;
CREATE FUNCTION public.set_staff_coach(p_user_id uuid, p_is_coach boolean, p_reason text)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.set_staff_coach(p_user_id, p_is_coach, p_reason);
$$;
REVOKE ALL ON FUNCTION private.set_staff_coach(uuid,boolean,text), public.set_staff_coach(uuid,boolean,text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION private.set_staff_coach(uuid,boolean,text), public.set_staff_coach(uuid,boolean,text)
  TO authenticated;

COMMIT;
