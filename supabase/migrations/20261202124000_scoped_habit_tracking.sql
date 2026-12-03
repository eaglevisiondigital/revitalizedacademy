BEGIN;

CREATE FUNCTION private.habit_member_access(p_contact_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.client_access AS access
    JOIN public.client_memberships AS membership ON membership.id = access.membership_id
    JOIN public.journey_enrollment_activations AS activation ON activation.id = membership.activation_id
    WHERE access.user_id = (SELECT auth.uid())
      AND access.contact_id = p_contact_id
      AND access.status = 'active'
      AND NOT access.needs_onboarding_claim
      AND membership.status = 'active'
      AND activation.access_status = 'active'
      AND private.enrollment_gates_complete(activation)
  );
$$;

CREATE FUNCTION private.habit_staff_access(p_contact_id uuid, p_manage boolean, p_private boolean)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
  SELECT private.active_staff_session()
    AND private.staff_can_access_contact(auth.uid(), p_contact_id)
    AND private.staff_has_permission(auth.uid(), CASE WHEN p_manage THEN 'coaching.manage' ELSE 'coaching.view' END)
    AND (NOT p_private OR private.staff_has_permission(auth.uid(), 'health.private.view'))
    AND EXISTS (
      SELECT 1 FROM public.staff_access AS staff
      WHERE staff.user_id = (SELECT auth.uid())
        AND (
          staff.role IN ('owner', 'admin')
          OR (staff.role = 'coach' AND EXISTS (
            SELECT 1 FROM public.client_coach_assignments AS assignment
            WHERE assignment.coach_user_id = staff.user_id
              AND assignment.contact_id = p_contact_id
              AND assignment.status = 'active'
          ))
        )
    );
$$;

CREATE FUNCTION private.habit_membership_matches(p_contact_id uuid, p_membership_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT p_membership_id IS NULL OR EXISTS (
    SELECT 1 FROM public.client_access
    WHERE contact_id = p_contact_id AND membership_id = p_membership_id
  );
$$;

REVOKE ALL ON FUNCTION private.habit_member_access(uuid), private.habit_staff_access(uuid, boolean, boolean),
  private.habit_membership_matches(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.habit_member_access(uuid), private.habit_staff_access(uuid, boolean, boolean),
  private.habit_membership_matches(uuid, uuid) TO authenticated;

ALTER POLICY client_habits_select ON public.client_habits USING (
  private.habit_member_access(contact_id) OR private.habit_staff_access(contact_id, false, false)
);

ALTER POLICY client_habits_insert ON public.client_habits WITH CHECK (
  created_by = (SELECT auth.uid())
  AND private.habit_membership_matches(contact_id, membership_id)
  AND (private.habit_member_access(contact_id) OR private.habit_staff_access(contact_id, true, false))
);

ALTER POLICY client_habits_update ON public.client_habits
USING (private.habit_member_access(contact_id) OR private.habit_staff_access(contact_id, true, false))
WITH CHECK (private.habit_member_access(contact_id) OR private.habit_staff_access(contact_id, true, false));

-- Both existing habit surfaces update status. The assignment's identity remains fixed.
REVOKE UPDATE ON public.client_habits FROM authenticated;
GRANT UPDATE (status, updated_at) ON public.client_habits TO authenticated;

ALTER POLICY habit_checkins_select ON public.habit_checkins USING (
  (private.habit_member_access(contact_id) OR private.habit_staff_access(contact_id, false, true))
  AND EXISTS (
    SELECT 1 FROM public.client_habits AS habit
    WHERE habit.id = habit_checkins.habit_id AND habit.contact_id = habit_checkins.contact_id
  )
);

ALTER POLICY habit_checkins_insert ON public.habit_checkins WITH CHECK (
  private.habit_member_access(contact_id)
  AND created_by = (SELECT auth.uid()) AND source = 'member'
  AND EXISTS (
    SELECT 1 FROM public.client_habits AS habit
    WHERE habit.id = habit_checkins.habit_id AND habit.contact_id = habit_checkins.contact_id
      AND habit.status = 'active'
  )
);

ALTER POLICY habit_checkins_update ON public.habit_checkins
USING (private.habit_member_access(contact_id))
WITH CHECK (
  private.habit_member_access(contact_id)
  AND created_by = (SELECT auth.uid()) AND source = 'member'
  AND EXISTS (
    SELECT 1 FROM public.client_habits AS habit
    WHERE habit.id = habit_checkins.habit_id AND habit.contact_id = habit_checkins.contact_id
      AND habit.status = 'active'
  )
);

-- The legacy check-in RPC upserts by (habit, contact, date). Grant only the columns it sets on conflict.
REVOKE UPDATE ON public.habit_checkins FROM authenticated;
GRANT UPDATE (value, note, source, created_by) ON public.habit_checkins TO authenticated;

CREATE FUNCTION public.read_coaching_habit_checkins(p_contact_id uuid)
RETURNS TABLE (habit_id uuid, checkin_date date, value numeric)
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
BEGIN
  IF NOT private.habit_staff_access(p_contact_id, false, true) THEN
    RAISE EXCEPTION 'Habit check-in review is outside the current staff scope' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
    SELECT checkin.habit_id, checkin.checkin_date, checkin.value
    FROM public.habit_checkins AS checkin
    WHERE checkin.contact_id = p_contact_id
    ORDER BY checkin.checkin_date DESC, checkin.habit_id;
END;
$$;

REVOKE ALL ON FUNCTION public.read_coaching_habit_checkins(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_coaching_habit_checkins(uuid) TO authenticated;

COMMIT;
