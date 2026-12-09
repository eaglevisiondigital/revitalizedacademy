BEGIN;

-- Reuse the member's existing published-course enrollment and tag gates.
CREATE FUNCTION private.get_my_migration_course_thumbnails()
RETURNS TABLE (course_id uuid, thumbnail_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT DISTINCT course.id, course.thumbnail_url
  FROM private.client_migration_course_rows() AS enrollment
  JOIN public.learning_courses AS course ON course.id = enrollment.course_id
  WHERE (SELECT auth.uid()) IS NOT NULL
    AND nullif(pg_catalog.btrim(course.thumbnail_url), '') IS NOT NULL;
$$;

CREATE FUNCTION public.get_my_migration_course_thumbnails()
RETURNS TABLE (course_id uuid, thumbnail_url text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT thumbnail.course_id, thumbnail.thumbnail_url
  FROM private.get_my_migration_course_thumbnails() AS thumbnail;
$$;

REVOKE ALL ON FUNCTION private.get_my_migration_course_thumbnails(),
  public.get_my_migration_course_thumbnails() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.get_my_migration_course_thumbnails(),
  public.get_my_migration_course_thumbnails() TO authenticated;

COMMIT;
