-- TEST standalone-course contract. A member can accept only their own existing,
-- explicitly assigned entitlement. No credential, tag or enrollment is issued
-- from a lesson ID or a caller-provided contact.
CREATE FUNCTION private.my_entitled_courses()
RETURNS TABLE(course_id uuid, title text, first_lesson_id uuid, first_lesson_title text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT c.id, c.title, first_lesson.id, first_lesson.title
  FROM public.client_access a
  JOIN public.contact_tags t ON t.contact_id = a.contact_id
  JOIN public.learning_courses c ON t.tag = 'course:' || lower(c.course_key)
  CROSS JOIN LATERAL (
    SELECT l.id, l.title
    FROM public.learning_modules m JOIN public.learning_lessons l ON l.module_id = m.id
    WHERE m.course_id = c.id AND m.active AND l.status = 'published'
    ORDER BY m.module_order, m.id, l.lesson_order, l.id LIMIT 1
  ) AS first_lesson
  WHERE auth.uid() IS NOT NULL AND a.user_id = auth.uid()
    AND public.member_paid_access_allowed() AND c.status = 'published'
    AND private.client_migration_course_allowed(c.id, a.contact_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.client_course_enrollments e
      WHERE e.course_id = c.id AND e.contact_id = a.contact_id
    )
  ORDER BY c.title, c.id;
$$;

CREATE FUNCTION public.get_my_available_courses()
RETURNS TABLE(course_id uuid, title text, first_lesson_id uuid, first_lesson_title text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT * FROM private.my_entitled_courses();
$$;

CREATE FUNCTION private.accept_my_course(p_course_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor_id uuid := auth.uid();
  actor_contact uuid;
  actor_membership uuid;
  enrollment uuid;
  first_id uuid;
BEGIN
  IF actor_id IS NULL OR public.member_paid_access_allowed() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Course unavailable' USING ERRCODE = '42501';
  END IF;
  -- Lock the existing access and tag rows, not just the enrollment. An access
  -- withdrawal cannot race a second click and a paused row is never reactivated.
  SELECT a.contact_id, a.membership_id INTO actor_contact, actor_membership
  FROM public.client_access a
  JOIN public.contact_tags t ON t.contact_id = a.contact_id
  JOIN public.learning_courses c ON t.tag = 'course:' || lower(c.course_key)
  WHERE a.user_id = actor_id AND c.id = p_course_id AND c.status = 'published'
    AND private.client_migration_course_allowed(c.id, a.contact_id)
  FOR UPDATE OF a FOR SHARE OF t, c;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Course unavailable' USING ERRCODE = '42501';
  END IF;
  SELECT l.id INTO first_id
  FROM public.learning_modules m JOIN public.learning_lessons l ON l.module_id = m.id
  WHERE m.course_id = p_course_id AND m.active AND l.status = 'published'
  ORDER BY m.module_order, m.id, l.lesson_order, l.id LIMIT 1 FOR SHARE OF m, l;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Course unavailable' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.client_course_enrollments
    (contact_id, membership_id, course_id, source, status, assigned_by)
  VALUES (actor_contact, actor_membership, p_course_id, 'manual', 'active', actor_id)
  ON CONFLICT (contact_id, course_id) DO NOTHING;
  SELECT e.id INTO enrollment
  FROM public.client_course_enrollments e
  WHERE e.contact_id = actor_contact AND e.course_id = p_course_id
    AND e.status IN ('active','completed') AND e.membership_id = actor_membership
  FOR SHARE;
  IF enrollment IS NULL OR private.client_migration_lesson_contact(enrollment, first_id)
                            IS DISTINCT FROM actor_contact THEN
    RAISE EXCEPTION 'Course unavailable' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object('enrollment_id', enrollment, 'lesson_id', first_id);
END;
$$;

CREATE FUNCTION public.enroll_my_available_course(p_course_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.accept_my_course(p_course_id);
$$;
REVOKE ALL ON FUNCTION private.my_entitled_courses(), private.accept_my_course(uuid),
  public.get_my_available_courses(), public.enroll_my_available_course(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.my_entitled_courses(), private.accept_my_course(uuid),
  public.get_my_available_courses(), public.enroll_my_available_course(uuid) TO authenticated;
