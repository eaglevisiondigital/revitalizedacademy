-- TEST's earlier get_my_migration_courses also inserts enrollments for tagged
-- standalone courses. Explicit course acceptance needs a read without this side
-- effect. Keep the existing catalog reader and RLS rules in force.
CREATE FUNCTION private.read_my_course_catalog()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'enrolled', coalesce((SELECT jsonb_agg(r ORDER BY r.title, r.enrollment_id)
      FROM private.client_migration_course_rows() r), '[]'::jsonb),
    'available', coalesce((SELECT jsonb_agg(a ORDER BY a.title, a.course_id)
      FROM private.my_entitled_courses() a), '[]'::jsonb)
  ) WHERE auth.uid() IS NOT NULL AND public.member_paid_access_allowed();
$$;
CREATE FUNCTION public.get_my_course_catalog()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.read_my_course_catalog();
$$;
REVOKE ALL ON FUNCTION private.read_my_course_catalog(), public.get_my_course_catalog() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.read_my_course_catalog(), public.get_my_course_catalog() TO authenticated;
