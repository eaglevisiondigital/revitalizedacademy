CREATE OR REPLACE FUNCTION private.member_course_catalog_overview(p_enrollment_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT pg_catalog.jsonb_build_object(
    'title', course.title, 'progress_percent', course.progress_percent,
    'lessons', (
      SELECT coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'module_id', module.id, 'module_title', module.title,
        'lesson_id', lesson.id, 'lesson_title', lesson.title,
        'bunny_video_id', CASE
          WHEN lesson.media_url ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
            THEN lower(lesson.media_url)
          ELSE substring(lesson.media_url from '(?i)^https://iframe[.]mediadelivery[.]net/embed/838059/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:[/?#]|$)')
        END,
        'progress_status', coalesce(progress.status, 'not_started')
      ) ORDER BY module.module_order, module.id, lesson.lesson_order, lesson.id), '[]'::jsonb)
      FROM public.learning_modules AS module
      JOIN public.learning_lessons AS lesson ON lesson.module_id = module.id AND lesson.status = 'published'
      LEFT JOIN public.lesson_progress AS progress
        ON progress.enrollment_id = course.enrollment_id AND progress.lesson_id = lesson.id
      WHERE module.course_id = course.course_id AND module.active
    )
  )
  FROM private.member_course_catalog_rows() AS course
  WHERE course.enrollment_id = p_enrollment_id;
$function$
;
