BEGIN;

ALTER TABLE public.workout_templates
  ADD COLUMN joints_used jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.workout_templates.joints_used IS
  'Coach-authored JSON string array of joints used or strengthened during this workout.';

-- Return the template metadata with the existing own-client workout snapshot.
CREATE OR REPLACE FUNCTION public.get_my_client_workouts(p_date date DEFAULT current_date)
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
      template.joints_used,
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

COMMIT;
