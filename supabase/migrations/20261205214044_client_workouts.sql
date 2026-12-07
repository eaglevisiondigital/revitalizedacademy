BEGIN;

-- Match the current paid client scope and the existing fitness/tracking benefits.
CREATE FUNCTION private.client_workout_contact()
RETURNS uuid LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT access.contact_id
  FROM public.client_access AS access
  JOIN public.membership_entitlements AS entitlement ON entitlement.membership_id = access.membership_id
  WHERE access.user_id = (SELECT auth.uid())
    AND access.contact_id = (SELECT private.client_surface_contact())
    AND access.status = 'active' AND NOT access.needs_onboarding_claim
    AND entitlement.status = 'active' AND entitlement.entitlement_key IN ('fitness_plans', 'tracking')
  LIMIT 1;
$$;

CREATE FUNCTION public.get_my_client_workouts(p_date date DEFAULT current_date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  member_contact uuid := private.client_workout_contact();
  week_start date;
  result jsonb;
BEGIN
  IF p_date IS NULL OR NOT isfinite(p_date) OR p_date < current_date - 1 OR p_date > current_date + 1 THEN
    RAISE EXCEPTION 'A current workout date is required' USING ERRCODE = '22023';
  END IF;
  week_start := p_date - (extract(isodow FROM p_date)::integer - 1);

  WITH plans AS MATERIALIZED (
    SELECT plan.id, plan.title, plan.starts_on, program.description, program.weeks, program.difficulty,
      to_jsonb(program) ->> 'image_url' AS image_url
    FROM public.client_fitness_plans AS plan
    LEFT JOIN public.fitness_programs AS program ON program.id = plan.program_id AND program.status = 'published'
    WHERE plan.contact_id = member_contact AND plan.status = 'active'
  ), workouts AS MATERIALIZED (
    SELECT assignment.id, assignment.fitness_plan_id AS plan_id, assignment.scheduled_date, assignment.status,
      template.title, template.duration_minutes, template.difficulty,
      coalesce(nullif(to_jsonb(template) ->> 'workout_type', ''), template.category) AS category,
      to_jsonb(template) -> 'muscle_groups' AS muscle_groups,
      to_jsonb(template) ->> 'image_url' AS image_url
    FROM public.client_workout_assignments AS assignment
    JOIN plans ON plans.id = assignment.fitness_plan_id
    JOIN public.workout_templates AS template ON template.id = assignment.workout_id AND template.status = 'published'
    WHERE assignment.contact_id = member_contact AND assignment.status <> 'cancelled'
  )
  SELECT jsonb_build_object(
    'available', member_contact IS NOT NULL,
    'today', p_date,
    'week_start', week_start,
    'week_end', week_start + 6,
    'plans', coalesce((SELECT jsonb_agg(to_jsonb(plans) ORDER BY starts_on DESC, title, id) FROM plans), '[]'::jsonb),
    'workouts', coalesce((SELECT jsonb_agg(to_jsonb(workouts) ORDER BY scheduled_date, title, id) FROM workouts), '[]'::jsonb)
  ) INTO result;
  RETURN result;
END;
$$;

CREATE FUNCTION public.get_my_client_workout_detail(p_assignment_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'description', template.description,
    'environment', template.environment,
    'plan_note', assignment.notes,
    'exercises', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'name', exercise.name, 'instructions', exercise.instructions,
        'equipment', exercise.equipment, 'video_url', exercise.video_url,
        'sets', item.sets, 'reps', item.reps, 'duration_seconds', item.duration_seconds,
        'rest_seconds', item.rest_seconds, 'notes', item.notes
      ) ORDER BY item.sort_order, item.id)
      FROM public.workout_template_exercises AS item
      JOIN public.exercise_catalog AS exercise ON exercise.id = item.exercise_id AND exercise.status = 'published'
      WHERE item.workout_id = template.id
    ), '[]'::jsonb)
  )
  FROM public.client_workout_assignments AS assignment
  JOIN public.client_fitness_plans AS plan ON plan.id = assignment.fitness_plan_id
    AND plan.contact_id = assignment.contact_id AND plan.status = 'active'
  JOIN public.workout_templates AS template ON template.id = assignment.workout_id AND template.status = 'published'
  WHERE assignment.id = p_assignment_id AND assignment.contact_id = (SELECT private.client_workout_contact())
    AND assignment.status <> 'cancelled';
$$;

CREATE FUNCTION public.complete_my_client_workout(p_assignment_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  member_contact uuid := private.client_workout_contact();
BEGIN
  -- Serialize retries on the assignment so the existing completion trigger runs once.
  PERFORM 1
  FROM public.client_workout_assignments AS assignment
  JOIN public.client_fitness_plans AS plan ON plan.id = assignment.fitness_plan_id
    AND plan.contact_id = assignment.contact_id AND plan.status = 'active'
  JOIN public.workout_templates AS template ON template.id = assignment.workout_id AND template.status = 'published'
  WHERE assignment.id = p_assignment_id AND assignment.contact_id = member_contact
    AND assignment.status IN ('assigned', 'completed')
  FOR UPDATE OF assignment;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workout assignment is unavailable' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.workout_completions(assignment_id, contact_id, source, created_by)
  VALUES (p_assignment_id, member_contact, 'member', (SELECT auth.uid()))
  ON CONFLICT (assignment_id) DO NOTHING;

  -- Earlier clients can already have a completion receipt for a reopened assignment.
  IF NOT FOUND THEN
    UPDATE public.client_workout_assignments
    SET status = 'completed', updated_at = now()
    WHERE id = p_assignment_id AND contact_id = member_contact AND status = 'assigned';
  END IF;
  RETURN true;
END;
$$;

CREATE FUNCTION public.get_my_client_workout_progress(p_end_date date DEFAULT current_date, p_time_zone text DEFAULT 'UTC')
RETURNS integer LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  member_contact uuid := private.client_workout_contact();
  result integer;
BEGIN
  IF p_end_date IS NULL OR NOT isfinite(p_end_date) OR p_end_date < current_date - 1 OR p_end_date > current_date + 1
    OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = p_time_zone) THEN
    RAISE EXCEPTION 'A current progress date and valid time zone are required' USING ERRCODE = '22023';
  END IF;
  IF member_contact IS NULL THEN RETURN NULL; END IF;

  SELECT count(*)::integer INTO result
  FROM public.progress_entries AS entry
  WHERE entry.contact_id = member_contact AND entry.metric_key = 'workouts'
    AND entry.metadata ? 'workout_completion_id'
    AND entry.recorded_at >= ((p_end_date - 29)::timestamp AT TIME ZONE p_time_zone)
    AND entry.recorded_at < ((p_end_date + 1)::timestamp AT TIME ZONE p_time_zone);
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION private.client_workout_contact(),
  public.get_my_client_workouts(date), public.get_my_client_workout_detail(uuid),
  public.complete_my_client_workout(uuid), public.get_my_client_workout_progress(date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.client_workout_contact(),
  public.get_my_client_workouts(date), public.get_my_client_workout_detail(uuid),
  public.complete_my_client_workout(uuid), public.get_my_client_workout_progress(date, text) TO authenticated;

COMMIT;
