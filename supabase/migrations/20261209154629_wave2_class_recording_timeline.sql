BEGIN;

CREATE TABLE private.class_recording_cues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id uuid NOT NULL REFERENCES public.learning_lessons(id) ON DELETE CASCADE,
  enrollment_id uuid REFERENCES public.client_course_enrollments(id) ON DELETE CASCADE,
  author_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('transcript', 'coach_note', 'client_note', 'coach_highlight')),
  start_ms integer NOT NULL CHECK (start_ms BETWEEN 0 AND 604800000),
  end_ms integer CHECK (end_ms > start_ms AND end_ms <= 604800000),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000),
  search_vector tsvector GENERATED ALWAYS AS (to_tsvector('pg_catalog.simple'::regconfig, body)) STORED,
  CONSTRAINT class_recording_cue_scope CHECK (
    (category = 'client_note' AND enrollment_id IS NOT NULL AND author_user_id IS NOT NULL) OR
    (category <> 'client_note' AND enrollment_id IS NULL)
  ),
  CONSTRAINT class_recording_transcript_duration CHECK (category <> 'transcript' OR end_ms IS NOT NULL)
);

-- Delete private notes with their author while retaining published class content.
ALTER TABLE private.class_recording_cues ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.class_recording_cues FROM PUBLIC, anon, authenticated;
CREATE INDEX class_recording_cues_timeline_idx ON private.class_recording_cues (lesson_id, start_ms, id);
CREATE INDEX class_recording_cues_enrollment_idx ON private.class_recording_cues (enrollment_id) WHERE enrollment_id IS NOT NULL;
CREATE INDEX class_recording_cues_author_idx ON private.class_recording_cues (author_user_id) WHERE author_user_id IS NOT NULL;
CREATE INDEX class_recording_cues_search_idx ON private.class_recording_cues USING gin (search_vector);

CREATE FUNCTION private.can_author_class_recording(p_lesson_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT (SELECT private.active_staff_session())
    AND (SELECT private.staff_has_permission((SELECT auth.uid()), 'learning.manage'))
    AND EXISTS (SELECT 1 FROM public.learning_lessons lesson
                WHERE lesson.id = p_lesson_id AND nullif(btrim(lesson.media_url), '') IS NOT NULL);
$$;

CREATE FUNCTION public.get_my_class_recording_timeline(p_enrollment_id uuid, p_lesson_id uuid, p_offset integer DEFAULT 0)
RETURNS TABLE (id uuid, category text, start_ms integer, end_ms integer, body text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT cue.id, cue.category, cue.start_ms, cue.end_ms, cue.body
  FROM private.class_recording_cues cue
  WHERE cue.lesson_id = p_lesson_id
    AND private.client_migration_lesson_contact(p_enrollment_id, p_lesson_id) IS NOT NULL
    AND (cue.enrollment_id IS NULL OR
      (cue.enrollment_id = p_enrollment_id AND cue.author_user_id = (SELECT auth.uid())))
  ORDER BY cue.start_ms, cue.id
  LIMIT 100 OFFSET greatest(0, least(p_offset, 100000));
$$;

CREATE FUNCTION public.search_my_class_recordings(
  p_query text, p_enrollment_id uuid DEFAULT NULL, p_lesson_id uuid DEFAULT NULL
)
RETURNS TABLE (
  id uuid, enrollment_id uuid, lesson_id uuid, course_title text, lesson_title text,
  category text, start_ms integer, end_ms integer, body text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH search AS (
    SELECT websearch_to_tsquery('pg_catalog.simple'::regconfig, left(btrim(p_query), 120)) AS terms
  ), eligible AS MATERIALIZED (
    SELECT course.enrollment_id, course.course_id, course.title FROM private.client_migration_course_rows() course
    WHERE p_enrollment_id IS NULL OR course.enrollment_id = p_enrollment_id
  )
  SELECT cue.id, eligible.enrollment_id, lesson.id, eligible.title, lesson.title,
         cue.category, cue.start_ms, cue.end_ms, cue.body
  FROM search
  JOIN private.class_recording_cues cue ON cue.search_vector @@ search.terms
  JOIN public.learning_lessons lesson ON lesson.id = cue.lesson_id AND lesson.status = 'published'
  JOIN public.learning_modules module ON module.id = lesson.module_id AND module.active
  JOIN eligible ON eligible.course_id = module.course_id
  WHERE numnode(search.terms) > 0 AND querytree(search.terms) NOT IN ('T', '')
    AND (p_lesson_id IS NULL OR lesson.id = p_lesson_id)
    AND (cue.enrollment_id IS NULL OR
      (cue.enrollment_id = eligible.enrollment_id AND cue.author_user_id = (SELECT auth.uid())))
  ORDER BY ts_rank(cue.search_vector, search.terms) DESC, eligible.title, lesson.title, cue.start_ms, cue.id, eligible.enrollment_id
  LIMIT 60;
$$;

CREATE FUNCTION public.get_class_recording_authoring(p_lesson_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF private.can_author_class_recording(p_lesson_id) IS NOT TRUE THEN
    RAISE EXCEPTION 'Recording is not available for editing' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'transcript_count', (SELECT count(*) FROM private.class_recording_cues cue
                          WHERE cue.lesson_id = p_lesson_id AND cue.category = 'transcript'),
    'annotations', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', cue.id, 'category', cue.category, 'start_ms', cue.start_ms, 'body', cue.body
      ) ORDER BY cue.start_ms, cue.id)
      FROM private.class_recording_cues cue
      WHERE cue.lesson_id = p_lesson_id AND cue.category IN ('coach_note', 'coach_highlight')
    ), '[]'::jsonb)
  );
END;
$$;

CREATE FUNCTION public.replace_class_recording_transcript(p_lesson_id uuid, p_cues jsonb)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_count integer;
BEGIN
  IF private.can_author_class_recording(p_lesson_id) IS NOT TRUE THEN
    RAISE EXCEPTION 'Recording is not available for editing' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_cues) IS DISTINCT FROM 'array' OR octet_length(p_cues::text) > 4000000 THEN
    RAISE EXCEPTION 'Invalid transcript' USING ERRCODE = '22023';
  END IF;
  v_count := jsonb_array_length(p_cues);
  IF v_count NOT BETWEEN 1 AND 10000 THEN
    RAISE EXCEPTION 'Expected between 1 and 10000 timed captions' USING ERRCODE = '22023';
  END IF;

  -- Concurrent uploads to the same lesson replace one another as complete transcripts.
  PERFORM 1 FROM public.learning_lessons WHERE id = p_lesson_id FOR UPDATE;
  DELETE FROM private.class_recording_cues WHERE lesson_id = p_lesson_id AND category = 'transcript';
  INSERT INTO private.class_recording_cues (lesson_id, category, start_ms, end_ms, body)
  SELECT p_lesson_id, 'transcript', caption.start_ms, caption.end_ms, caption.body
  FROM jsonb_to_recordset(p_cues) AS caption(start_ms integer, end_ms integer, body text);
  RETURN v_count;
END;
$$;

CREATE FUNCTION public.add_class_recording_note(
  p_lesson_id uuid, p_category text, p_start_ms integer, p_body text, p_enrollment_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_id uuid;
  v_author uuid := auth.uid();
BEGIN
  IF p_category = 'client_note' THEN
    IF v_author IS NULL OR private.client_migration_lesson_contact(p_enrollment_id, p_lesson_id) IS NULL
       OR NOT EXISTS (SELECT 1 FROM public.learning_lessons
                      WHERE id = p_lesson_id AND nullif(btrim(media_url), '') IS NOT NULL) THEN
      RAISE EXCEPTION 'Recording is not available for this enrollment' USING ERRCODE = '42501';
    END IF;
  ELSIF p_category IN ('coach_note', 'coach_highlight') AND p_enrollment_id IS NULL THEN
    IF private.can_author_class_recording(p_lesson_id) IS NOT TRUE THEN
      RAISE EXCEPTION 'Recording is not available for editing' USING ERRCODE = '42501';
    END IF;
    -- Published annotations are class content. Keep them independent of staff account deletion.
    v_author := NULL;
  ELSE
    RAISE EXCEPTION 'Invalid note category or enrollment' USING ERRCODE = '22023';
  END IF;
  INSERT INTO private.class_recording_cues (lesson_id, enrollment_id, author_user_id, category, start_ms, body)
  VALUES (p_lesson_id, p_enrollment_id, v_author, p_category, p_start_ms, btrim(p_body))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

CREATE FUNCTION public.remove_class_recording_note(p_lesson_id uuid, p_cue_id uuid, p_enrollment_id uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF p_enrollment_id IS NULL THEN
    IF private.can_author_class_recording(p_lesson_id) IS NOT TRUE THEN
      RAISE EXCEPTION 'Recording is not available for editing' USING ERRCODE = '42501';
    END IF;
    DELETE FROM private.class_recording_cues
    WHERE id = p_cue_id AND lesson_id = p_lesson_id AND category IN ('coach_note', 'coach_highlight');
  ELSE
    IF private.client_migration_lesson_contact(p_enrollment_id, p_lesson_id) IS NULL THEN
      RAISE EXCEPTION 'Recording is not available for this enrollment' USING ERRCODE = '42501';
    END IF;
    DELETE FROM private.class_recording_cues
    WHERE id = p_cue_id AND lesson_id = p_lesson_id AND enrollment_id = p_enrollment_id
      AND category = 'client_note' AND author_user_id = auth.uid();
  END IF;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION private.can_author_class_recording(uuid) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_my_class_recording_timeline(uuid, uuid, integer),
  public.search_my_class_recordings(text, uuid, uuid),
  public.get_class_recording_authoring(uuid), public.replace_class_recording_transcript(uuid, jsonb),
  public.add_class_recording_note(uuid, text, integer, text, uuid),
  public.remove_class_recording_note(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_my_class_recording_timeline(uuid, uuid, integer),
  public.search_my_class_recordings(text, uuid, uuid),
  public.get_class_recording_authoring(uuid), public.replace_class_recording_transcript(uuid, jsonb),
  public.add_class_recording_note(uuid, text, integer, text, uuid),
  public.remove_class_recording_note(uuid, uuid, uuid) TO authenticated;

COMMIT;
