BEGIN;

CREATE FUNCTION public.get_my_published_workout_library(p_workout_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  result jsonb;
BEGIN
  IF NOT coalesce(public.member_paid_access_allowed(), false) THEN
    RAISE EXCEPTION 'Member access is required' USING ERRCODE = '42501';
  END IF;

  IF p_workout_id IS NULL THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', w.id, 'title', w.title, 'duration_minutes', w.duration_minutes,
      'difficulty', w.difficulty, 'category', coalesce(nullif(w.workout_type, ''), w.category),
      'muscle_groups', w.muscle_groups, 'joints_used', to_jsonb(w)->'joints_used'
    ) ORDER BY w.title, w.id), '[]'::jsonb)
    INTO result
    FROM public.workout_templates w
    WHERE w.status = 'published';
  ELSE
    SELECT jsonb_build_object(
      'description', w.description, 'environment', w.environment, 'equipment', w.equipment,
      'video_url', to_jsonb(w)->>'video_url',
      'exercises', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'name', e.name, 'instructions', e.instructions, 'video_url', e.video_url,
          'equipment', e.equipment, 'restriction_notes', e.restriction_notes,
          'coaching_cues', e.coaching_cues, 'muscle_groups', e.rva_muscles,
          'primary_muscle_group', e.primary_muscle_group, 'secondary_muscle_groups', e.secondary_muscle_groups,
          'sets', item.sets, 'reps', item.reps, 'duration_seconds', item.duration_seconds,
          'rest_seconds', item.rest_seconds, 'notes', item.notes
        ) ORDER BY item.sort_order, item.id)
        FROM public.workout_template_exercises item
        JOIN public.exercise_catalog e ON e.id = item.exercise_id AND e.status = 'published'
        WHERE item.workout_id = w.id
      ), '[]'::jsonb)
    ) INTO result
    FROM public.workout_templates w
    WHERE w.id = p_workout_id AND w.status = 'published';
  END IF;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_published_workout_library(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_published_workout_library(uuid) TO authenticated;

COMMIT;
