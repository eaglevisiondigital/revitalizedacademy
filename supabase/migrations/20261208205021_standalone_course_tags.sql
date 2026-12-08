BEGIN;

ALTER TABLE public.learning_courses ADD COLUMN access_tag text;

COMMENT ON COLUMN public.learning_courses.access_tag IS
  'Account tag granting access to a standalone course. NULL preserves existing course access.';

CREATE FUNCTION private.set_standalone_course_tag()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.access_tag := 'course:' || lower(NEW.course_key);
  ELSIF OLD.access_tag IS DISTINCT FROM NEW.access_tag THEN
    RAISE EXCEPTION 'The course access tag cannot be changed.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER set_standalone_course_tag
  BEFORE INSERT OR UPDATE OF access_tag ON public.learning_courses
  FOR EACH ROW EXECUTE FUNCTION private.set_standalone_course_tag();

CREATE UNIQUE INDEX learning_courses_access_tag_key ON public.learning_courses (access_tag)
  WHERE access_tag IS NOT NULL;

CREATE FUNCTION private.reject_standalone_course_program_access()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.learning_courses course WHERE course.id = NEW.course_id AND course.access_tag IS NOT NULL) THEN
    RAISE EXCEPTION 'Grant access to standalone courses using the account tag.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER reject_standalone_course_program_access
  BEFORE INSERT OR UPDATE OF course_id, active ON public.program_course_access
  FOR EACH ROW EXECUTE FUNCTION private.reject_standalone_course_program_access();

CREATE FUNCTION private.client_migration_course_allowed(p_course_id uuid, p_contact_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.client_migration_access(p_contact_id) AND EXISTS (
    SELECT 1 FROM public.learning_courses course
    WHERE course.id = p_course_id AND (
      course.access_tag IS NULL OR EXISTS (
        SELECT 1 FROM public.contact_tags tag
        WHERE tag.contact_id = p_contact_id AND lower(btrim(tag.tag)) = course.access_tag
      )
    )
  );
$$;

REVOKE ALL ON FUNCTION private.set_standalone_course_tag(),
  private.reject_standalone_course_program_access(),
  private.client_migration_course_allowed(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.client_migration_course_allowed(uuid, uuid) TO authenticated;

ALTER POLICY migration_course_enrollment_read ON public.client_course_enrollments
  USING ((SELECT private.active_staff_session()) OR private.client_migration_course_allowed(course_id, contact_id));

CREATE OR REPLACE FUNCTION private.client_migration_course_enrolled(p_course_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.client_course_enrollments enrollment
    WHERE enrollment.course_id = p_course_id
      AND enrollment.status IN ('active', 'completed')
      AND private.client_migration_course_allowed(enrollment.course_id, enrollment.contact_id)
  );
$$;

CREATE OR REPLACE FUNCTION private.client_migration_lesson_contact(p_enrollment_id uuid, p_lesson_id uuid)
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
    AND private.client_migration_course_allowed(enrollment.course_id, enrollment.contact_id);
$$;

CREATE FUNCTION private.client_migration_course_rows()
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
  WHERE private.client_migration_course_allowed(enrollment.course_id, enrollment.contact_id)
    AND enrollment.status IN ('active', 'completed')
    AND course.status = 'published'
  ORDER BY course.title, enrollment.id;
$$;

REVOKE ALL ON FUNCTION private.client_migration_course_rows() FROM PUBLIC, anon, authenticated;

-- Create a progress record for a tagged member on their first visit. The
-- current account tag continues to gate access even when a progress row exists.
CREATE OR REPLACE FUNCTION public.get_my_migration_courses()
RETURNS TABLE (
  enrollment_id uuid, course_id uuid, title text, description text,
  estimated_minutes integer, status text, progress_percent integer, last_lesson_id uuid
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.client_course_enrollments AS enrollment (contact_id, course_id, source)
  SELECT DISTINCT access.contact_id, course.id, 'system'
  FROM public.client_access access
  JOIN public.contact_tags tag ON tag.contact_id = access.contact_id
  JOIN public.learning_courses course ON course.access_tag = lower(btrim(tag.tag))
  WHERE access.user_id = (SELECT auth.uid())
    AND course.status = 'published'
    AND private.client_migration_access(access.contact_id)
  ON CONFLICT ON CONSTRAINT client_course_enrollments_contact_id_course_id_key DO UPDATE
    SET status = 'active', updated_at = now()
    WHERE enrollment.status NOT IN ('active', 'completed');

  RETURN QUERY SELECT rows.* FROM private.client_migration_course_rows() rows;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_migration_course(p_enrollment_id uuid)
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
  FROM private.client_migration_course_rows() course
  JOIN public.client_course_enrollments enrollment ON enrollment.id = course.enrollment_id
  WHERE course.enrollment_id = p_enrollment_id;
$$;

COMMIT;
