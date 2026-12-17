-- Isolated TEST's catalog predates the lesson page API. Expose the same contract
-- over its own enrolled catalog and caller-scoped workspace. Never run on main.
-- CREATE (without OR REPLACE) also refuses a deployment with existing RPCs.
DO $$
BEGIN
  IF to_regclass('private.member_course_lesson_work') IS NOT NULL
     OR NOT EXISTS (SELECT FROM pg_class WHERE oid = 'public.member_lesson_workspace'::regclass AND relrowsecurity)
     OR NOT EXISTS (SELECT FROM public.learning_courses WHERE course_key = 'rva-proof-20261207-holistic-clarity'
                    AND metadata @> '{"test_fixture":true}'::jsonb) THEN
    RAISE EXCEPTION 'Requires TEST course contract and RLS';
  END IF;
END $$;

CREATE FUNCTION public.get_my_member_course_lesson(p_enrollment_id uuid, p_lesson_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT lesson || jsonb_build_object(
    'course_title', course->>'title', 'progress_percent', course->'progress_percent',
    'notes', coalesce(work.notes, ''), 'answers', coalesce(work.answers, '{}'::jsonb),
    'playback_seconds', coalesce(work.playback_seconds, 0)
  )
  FROM public.get_my_migration_course(p_enrollment_id) AS course,
       LATERAL jsonb_array_elements(course->'lessons') AS lesson
  LEFT JOIN public.member_lesson_workspace AS work
    ON work.user_id = (SELECT auth.uid()) AND work.enrollment_id = p_enrollment_id AND work.lesson_id = p_lesson_id
  WHERE lesson->>'lesson_id' = p_lesson_id::text;
$$;

CREATE FUNCTION public.record_my_member_course_lesson_progress(p_enrollment_id uuid, p_lesson_id uuid, p_complete boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF p_complete IS NULL THEN
    RAISE EXCEPTION 'Choose a lesson state' USING ERRCODE = '22023';
  END IF;
  RETURN public.update_my_migration_lesson(p_enrollment_id, p_lesson_id, p_complete);
END;
$$;

CREATE FUNCTION public.save_my_member_course_lesson_work(p_enrollment_id uuid, p_lesson_id uuid,
  p_notes text DEFAULT NULL, p_answers jsonb DEFAULT NULL, p_playback_seconds integer DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR public.get_my_member_course_lesson(p_enrollment_id, p_lesson_id) IS NULL THEN
    RAISE EXCEPTION 'Lesson unavailable' USING ERRCODE = '42501';
  END IF;
  IF (p_notes IS NULL AND p_answers IS NULL AND p_playback_seconds IS NULL)
     OR jsonb_typeof(p_answers) <> 'object'
     OR EXISTS (SELECT FROM jsonb_each(p_answers) WHERE jsonb_typeof(value) <> 'string') THEN
    RAISE EXCEPTION 'Invalid lesson work' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.member_lesson_workspace AS work
    (user_id, enrollment_id, lesson_id, notes, answers, playback_seconds)
  VALUES (auth.uid(), p_enrollment_id, p_lesson_id, coalesce(p_notes, ''), coalesce(p_answers, '{}'::jsonb),
          coalesce(p_playback_seconds, 0))
  ON CONFLICT (user_id, enrollment_id, lesson_id) DO UPDATE SET
    notes = coalesce(p_notes, work.notes), answers = coalesce(p_answers, work.answers),
    playback_seconds = coalesce(p_playback_seconds, work.playback_seconds);
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_member_course_lesson(uuid, uuid),
  public.record_my_member_course_lesson_progress(uuid, uuid, boolean),
  public.save_my_member_course_lesson_work(uuid, uuid, text, jsonb, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_member_course_lesson(uuid, uuid),
  public.record_my_member_course_lesson_progress(uuid, uuid, boolean),
  public.save_my_member_course_lesson_work(uuid, uuid, text, jsonb, integer)
  TO authenticated;
