BEGIN;

-- Import uses the staff caller's RLS and leaves publication in Content Library.
CREATE FUNCTION public.import_learning_course_draft(p_draft jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  course_key text := p_draft->>'course_key';
  course_title text := p_draft->>'title';
  course_modules jsonb := p_draft->'modules';
  course public.learning_courses%ROWTYPE;
  module_data jsonb;
  lesson_data jsonb;
  resource_data jsonb;
  questions jsonb;
  module_id uuid;
  lesson_id uuid;
  media_url text;
  fingerprint text;
  existing_fingerprint text;
  resource_order integer;
  module_count integer := 0;
  lesson_count integer := 0;
  resource_count integer := 0;
BEGIN
  IF actor_id IS NULL OR NOT private.can_author_durable_content() THEN
    RAISE EXCEPTION 'Course authoring permission is required.' USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(p_draft) IS DISTINCT FROM 'object'
    OR octet_length(p_draft::text) > 2097152
    OR course_key IS NULL OR course_key !~ '^[a-z0-9][a-z0-9_-]{0,99}$'
    OR coalesce(length(btrim(course_title)), 0) NOT BETWEEN 1 AND 140
    OR jsonb_typeof(course_modules) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Choose a valid course draft JSON file.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(course_modules) NOT BETWEEN 1 AND 100
    OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(course_modules) AS item
      GROUP BY item->>'module_key' HAVING count(*) > 1
    ) THEN
    RAISE EXCEPTION 'Use 1–100 modules with distinct keys.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.learning_courses AS target (course_key, title, description, created_by)
  VALUES (course_key, btrim(course_title), nullif(btrim(p_draft->>'description'), ''), actor_id)
  ON CONFLICT ON CONSTRAINT learning_courses_course_key_key DO NOTHING;

  -- The course lock serializes concurrent imports and staff course updates.
  SELECT c.* INTO STRICT course
    FROM public.learning_courses c
    WHERE c.course_key = p_draft->>'course_key'
    FOR UPDATE;
  IF course.title <> btrim(course_title) OR course.status = 'archived' OR course.access_tag IS NULL THEN
    RAISE EXCEPTION 'The course key is already in use.' USING ERRCODE = '23505';
  END IF;

  FOR module_data IN SELECT value FROM jsonb_array_elements(course_modules) LOOP
    IF coalesce(module_data->>'module_key', '') !~ '^[a-z0-9][a-z0-9_-]{0,99}$'
      OR coalesce(length(btrim(module_data->>'title')), 0) NOT BETWEEN 1 AND 120
      OR coalesce((module_data->>'module_order')::integer, 0) <= 0
      OR jsonb_typeof(module_data->'lessons') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Each module needs a key, title, positive order and lessons.' USING ERRCODE = '22023';
    END IF;
    IF jsonb_array_length(module_data->'lessons') NOT BETWEEN 1 AND 200 THEN
      RAISE EXCEPTION 'Each module needs 1–200 lessons.' USING ERRCODE = '22023';
    END IF;

    fingerprint := encode(sha256(convert_to(module_data::text, 'UTF8')), 'hex');
    SELECT m.metadata->>'course_import_sha256' INTO existing_fingerprint
      FROM public.learning_modules m
      WHERE m.course_id = course.id AND m.module_key = module_data->>'module_key';
    IF FOUND THEN
      IF existing_fingerprint IS DISTINCT FROM fingerprint THEN
        RAISE EXCEPTION 'A module key or order is already in use.' USING ERRCODE = '23505';
      END IF;
      CONTINUE;
    END IF;

    INSERT INTO public.learning_modules (course_id, module_key, title, description, module_order, metadata)
    VALUES (
      course.id, module_data->>'module_key', btrim(module_data->>'title'),
      nullif(btrim(module_data->>'description'), ''), (module_data->>'module_order')::integer,
      jsonb_build_object('course_import_sha256', fingerprint)
    )
    RETURNING id INTO module_id;
    module_count := module_count + 1;

    FOR lesson_data IN SELECT value FROM jsonb_array_elements(module_data->'lessons') LOOP
      media_url := nullif(btrim(lesson_data->>'media_url'), '');
      questions := coalesce(lesson_data#>'{metadata,questions}', '[]'::jsonb);
      IF coalesce(lesson_data->>'lesson_key', '') !~ '^[a-z0-9][a-z0-9_-]{0,99}$'
        OR coalesce(length(btrim(lesson_data->>'title')), 0) NOT BETWEEN 1 AND 140
        OR coalesce((lesson_data->>'lesson_order')::integer, 0) <= 0
        OR (media_url IS NOT NULL AND media_url !~ '^https://[^[:space:]]+$')
        OR (media_url IS NULL AND coalesce(btrim(lesson_data->>'content_html'), '') = '')
        OR jsonb_typeof(questions) IS DISTINCT FROM 'array'
        OR jsonb_typeof(coalesce(lesson_data->'resources', '[]'::jsonb)) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Check the lesson key, title, order, content, HTTPS links and lists.' USING ERRCODE = '22023';
      END IF;
      IF jsonb_array_length(questions) > 64 OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(questions) AS question
        WHERE coalesce(length(btrim(question->>'id')), 0) NOT BETWEEN 1 AND 100
           OR coalesce(length(btrim(question->>'prompt')), 0) NOT BETWEEN 1 AND 2048
      ) OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(questions) AS question
        GROUP BY question->>'id' HAVING count(*) > 1
      ) THEN
        RAISE EXCEPTION 'Questions need distinct IDs and nonempty prompts.' USING ERRCODE = '22023';
      END IF;

      INSERT INTO public.learning_lessons (
        module_id, lesson_key, title, description, lesson_order, lesson_type, content_html,
        media_url, duration_seconds, requires_completion, metadata, created_by
      ) VALUES (
        module_id, lesson_data->>'lesson_key', btrim(lesson_data->>'title'),
        nullif(btrim(lesson_data->>'description'), ''), (lesson_data->>'lesson_order')::integer,
        coalesce(lesson_data->>'lesson_type', CASE WHEN media_url IS NULL THEN 'content' ELSE 'video' END),
        lesson_data->>'content_html', media_url, (lesson_data->>'duration_seconds')::integer,
        coalesce((lesson_data->>'requires_completion')::boolean, true),
        jsonb_build_object('questions', questions), actor_id
      )
      RETURNING id INTO lesson_id;
      lesson_count := lesson_count + 1;

      FOR resource_data, resource_order IN
        SELECT value, ordinality::integer
        FROM jsonb_array_elements(coalesce(lesson_data->'resources', '[]'::jsonb)) WITH ORDINALITY
      LOOP
        IF coalesce(length(btrim(resource_data->>'title')), 0) NOT BETWEEN 1 AND 200
          OR coalesce(resource_data->>'url', '') !~ '^https://[^[:space:]]+$' THEN
          RAISE EXCEPTION 'Resources need a title and HTTPS URL.' USING ERRCODE = '22023';
        END IF;
        INSERT INTO public.learning_lesson_resources (lesson_id, title, resource_type, resource_url, sort_order)
        VALUES (
          lesson_id, btrim(resource_data->>'title'), coalesce(resource_data->>'type', 'link'),
          resource_data->>'url', resource_order
        );
        resource_count := resource_count + 1;
      END LOOP;
    END LOOP;
  END LOOP;

  RETURN jsonb_build_object(
    'course_id', course.id, 'title', course.title, 'access_tag', course.access_tag, 'modules', module_count,
    'lessons', lesson_count, 'resources', resource_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.import_learning_course_draft(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_learning_course_draft(jsonb) TO authenticated;

COMMIT;
