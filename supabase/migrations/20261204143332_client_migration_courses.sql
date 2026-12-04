BEGIN;

-- Use the member application gate with the specific course enrollment rather
-- than accepting caller-supplied profile, content or progress ownership.
CREATE FUNCTION private.client_migration_course_enrolled(p_course_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.client_course_enrollments enrollment
    WHERE enrollment.course_id = p_course_id
      AND enrollment.status IN ('active', 'completed')
      AND private.client_migration_access(enrollment.contact_id)
  );
$$;

CREATE FUNCTION private.client_migration_lesson_contact(p_enrollment_id uuid, p_lesson_id uuid)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT enrollment.contact_id
  FROM public.client_course_enrollments enrollment
  JOIN public.learning_courses course ON course.id = enrollment.course_id
  JOIN public.learning_modules module ON module.course_id = course.id
  JOIN public.learning_lessons lesson ON lesson.module_id = module.id
  WHERE enrollment.id = p_enrollment_id
    AND lesson.id = p_lesson_id
    AND enrollment.status IN ('active', 'completed')
    AND course.status = 'published'
    AND module.active
    AND lesson.status = 'published'
    AND private.client_migration_access(enrollment.contact_id);
$$;

REVOKE ALL ON FUNCTION private.client_migration_course_enrolled(uuid),
  private.client_migration_lesson_contact(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.client_migration_course_enrolled(uuid),
  private.client_migration_lesson_contact(uuid, uuid) TO authenticated;

-- Keep authoring access for active staff, and prevent direct REST reads from
-- circumventing the learner's tag or retrieving somebody else's curriculum.
CREATE POLICY migration_course_read ON public.learning_courses
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT private.active_staff_session()) OR (
    status = 'published' AND private.client_migration_course_enrolled(id)
  ));

CREATE POLICY migration_module_read ON public.learning_modules
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT private.active_staff_session()) OR (
    active AND private.client_migration_course_enrolled(course_id)
  ));

CREATE POLICY migration_lesson_read ON public.learning_lessons
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT private.active_staff_session()) OR (
    status = 'published' AND EXISTS (
      SELECT 1 FROM public.learning_modules module
      WHERE module.id = learning_lessons.module_id AND module.active
    )
  ));

CREATE POLICY migration_resource_read ON public.learning_lesson_resources
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT private.active_staff_session()) OR EXISTS (
    SELECT 1 FROM public.learning_lessons lesson
    WHERE lesson.id = learning_lesson_resources.lesson_id AND lesson.status = 'published'
  ));

CREATE POLICY migration_course_enrollment_read ON public.client_course_enrollments
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT private.active_staff_session()) OR private.client_migration_access(contact_id));

CREATE POLICY migration_lesson_progress_scope ON public.lesson_progress
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT private.active_staff_session()) OR
    contact_id = private.client_migration_lesson_contact(enrollment_id, lesson_id))
  WITH CHECK ((SELECT private.active_staff_session()) OR
    contact_id = private.client_migration_lesson_contact(enrollment_id, lesson_id));

-- The preview lineage may already carry the original personal workspace
-- table. Preserve its rows and apply the same scoped policy on both lineages.
CREATE TABLE IF NOT EXISTS public.member_lesson_workspace (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  enrollment_id uuid NOT NULL REFERENCES public.client_course_enrollments(id) ON DELETE CASCADE,
  lesson_id uuid NOT NULL REFERENCES public.learning_lessons(id) ON DELETE CASCADE,
  notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 10000),
  answers jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (
    jsonb_typeof(answers) = 'object' AND octet_length(answers::text) <= 262144
  ),
  playback_seconds integer NOT NULL DEFAULT 0 CHECK (playback_seconds >= 0),
  PRIMARY KEY (user_id, enrollment_id, lesson_id)
);

ALTER TABLE public.member_lesson_workspace ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.member_lesson_workspace FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.member_lesson_workspace TO authenticated;

DROP POLICY IF EXISTS member_lesson_workspace_owner ON public.member_lesson_workspace;
CREATE POLICY member_lesson_workspace_owner ON public.member_lesson_workspace
  FOR ALL TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND private.client_migration_lesson_contact(enrollment_id, lesson_id) IS NOT NULL
  );

CREATE FUNCTION public.get_my_migration_courses()
RETURNS TABLE (
  enrollment_id uuid, course_id uuid, title text, description text,
  estimated_minutes integer, status text, progress_percent integer, last_lesson_id uuid
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT enrollment.id, course.id, course.title, course.description,
      course.estimated_minutes, enrollment.status, enrollment.progress_percent, enrollment.last_lesson_id
  FROM public.client_course_enrollments enrollment
  JOIN public.learning_courses course ON course.id = enrollment.course_id
  WHERE private.client_migration_access(enrollment.contact_id)
    AND enrollment.status IN ('active', 'completed')
    AND course.status = 'published'
  ORDER BY course.title, enrollment.id;
$$;

CREATE FUNCTION public.get_my_migration_course(p_enrollment_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT to_jsonb(course) || jsonb_build_object('lessons', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'module_id', module.id,
      'module_title', module.title,
      'lesson_id', lesson.id,
      'lesson_title', lesson.title,
      'lesson_description', lesson.description,
      'content_html', lesson.content_html,
      'media_url', lesson.media_url,
      'questions', CASE WHEN jsonb_typeof(lesson.metadata->'questions') = 'array' THEN (
        SELECT COALESCE(jsonb_agg(
          jsonb_build_object('id', question->>'id', 'prompt', question->>'prompt') ORDER BY question_order
        ),
          '[]'::jsonb)
        FROM jsonb_array_elements(lesson.metadata->'questions') WITH ORDINALITY AS item(question, question_order)
        WHERE nullif(question->>'id', '') IS NOT NULL AND nullif(question->>'prompt', '') IS NOT NULL
      ) ELSE '[]'::jsonb END,
      'resources', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object('title', resource.title, 'url', resource.resource_url)
          ORDER BY resource.sort_order, resource.id
        )
        FROM public.learning_lesson_resources resource WHERE resource.lesson_id = lesson.id
      ), '[]'::jsonb),
      'progress_status', COALESCE(progress.status, 'not_started')
    ) ORDER BY module.module_order, module.id, lesson.lesson_order, lesson.id)
    FROM public.learning_modules module
    JOIN public.learning_lessons lesson ON lesson.module_id = module.id
    LEFT JOIN public.lesson_progress progress ON progress.enrollment_id = course.enrollment_id
      AND progress.contact_id = enrollment.contact_id
      AND progress.lesson_id = lesson.id
    WHERE module.course_id = course.course_id AND module.active AND lesson.status = 'published'
  ), '[]'::jsonb))
  FROM public.get_my_migration_courses() course
  JOIN public.client_course_enrollments enrollment ON enrollment.id = course.enrollment_id
  WHERE course.enrollment_id = p_enrollment_id;
$$;

-- Previously completed lessons may since have been unpublished. Count the
-- same active, published required lessons in both halves of the calculation.
CREATE OR REPLACE FUNCTION private.sync_course_progress()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_total integer;
  v_completed integer;
BEGIN
  SELECT count(*), count(*) FILTER (WHERE progress.status = 'completed')
  INTO v_total, v_completed
  FROM public.client_course_enrollments enrollment
  JOIN public.learning_modules module ON module.course_id = enrollment.course_id
  JOIN public.learning_lessons lesson ON lesson.module_id = module.id
  LEFT JOIN public.lesson_progress progress ON progress.enrollment_id = enrollment.id
    AND progress.contact_id = enrollment.contact_id AND progress.lesson_id = lesson.id
  WHERE enrollment.id = NEW.enrollment_id AND module.active
    AND lesson.status = 'published' AND lesson.requires_completion;

  UPDATE public.client_course_enrollments
  SET progress_percent = CASE WHEN v_total = 0 THEN 0 ELSE round(100.0 * v_completed / v_total)::integer END,
      last_lesson_id = NEW.lesson_id,
      last_activity_at = COALESCE(NEW.last_activity_at, now()),
      started_at = COALESCE(started_at, NEW.first_started_at, now()),
      status = CASE WHEN v_total > 0 AND v_completed >= v_total THEN 'completed' ELSE status END,
      completed_at = CASE WHEN v_total > 0 AND v_completed >= v_total THEN COALESCE(completed_at, now())
        ELSE completed_at END,
      updated_at = now()
  WHERE id = NEW.enrollment_id;

  RETURN NEW;
END;
$$;

CREATE FUNCTION public.update_my_migration_lesson(p_enrollment_id uuid, p_lesson_id uuid, p_complete boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_contact_id uuid;
  v_lesson_status text;
  v_seconds integer;
BEGIN
  -- The enrollment lock serializes the existing course progress trigger even
  -- when different lessons are completed from different browser tabs.
  SELECT enrollment.contact_id, lesson.duration_seconds
  INTO v_contact_id, v_seconds
  FROM public.client_course_enrollments enrollment
  JOIN public.learning_lessons lesson ON lesson.id = p_lesson_id
  WHERE enrollment.id = p_enrollment_id
    AND enrollment.status IN ('active', 'completed')
    AND enrollment.contact_id = private.client_migration_lesson_contact(p_enrollment_id, p_lesson_id)
  FOR UPDATE OF enrollment;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lesson is not available in this enrollment' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.lesson_progress (
    enrollment_id, contact_id, lesson_id, status, progress_seconds, completion_percent,
    first_started_at, last_activity_at, completed_at, created_by
  ) VALUES (
    p_enrollment_id, v_contact_id, p_lesson_id,
    CASE WHEN p_complete THEN 'completed' ELSE 'in_progress' END,
    CASE WHEN p_complete THEN COALESCE(v_seconds, 0) ELSE 0 END,
    CASE WHEN p_complete THEN 100 ELSE 0 END,
    now(), now(), CASE WHEN p_complete THEN now() END, auth.uid()
  )
  ON CONFLICT (enrollment_id, lesson_id) DO UPDATE SET
    contact_id = EXCLUDED.contact_id,
    status = CASE WHEN lesson_progress.status = 'completed' THEN lesson_progress.status ELSE EXCLUDED.status END,
    progress_seconds = greatest(lesson_progress.progress_seconds, EXCLUDED.progress_seconds),
    completion_percent = greatest(lesson_progress.completion_percent, EXCLUDED.completion_percent),
    first_started_at = COALESCE(lesson_progress.first_started_at, EXCLUDED.first_started_at),
    last_activity_at = EXCLUDED.last_activity_at,
    completed_at = COALESCE(lesson_progress.completed_at, EXCLUDED.completed_at)
  RETURNING status INTO v_lesson_status;

  RETURN (
    SELECT jsonb_build_object(
      'progress_percent', enrollment.progress_percent,
      'course_status', enrollment.status,
      'lesson_status', v_lesson_status
    )
    FROM public.client_course_enrollments enrollment WHERE enrollment.id = p_enrollment_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_migration_courses(), public.get_my_migration_course(uuid),
  public.update_my_migration_lesson(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_migration_courses(), public.get_my_migration_course(uuid),
  public.update_my_migration_lesson(uuid, uuid, boolean) TO authenticated;

COMMIT;
