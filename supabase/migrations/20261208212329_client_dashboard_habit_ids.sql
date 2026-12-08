BEGIN;

-- Include the scoped daily habit identifier used by the existing check-in RPC.
CREATE OR REPLACE FUNCTION public.get_my_client_dashboard(p_date date DEFAULT current_date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  contact uuid := private.client_surface_contact();
  result jsonb;
BEGIN
  IF contact IS NULL THEN
    RAISE EXCEPTION 'Active member access is required' USING ERRCODE = '42501';
  END IF;
  IF p_date IS NULL OR NOT isfinite(p_date)
    OR p_date < date '0001-01-01' OR p_date > current_date + 1 THEN
    RAISE EXCEPTION 'A valid dashboard date is required' USING ERRCODE = '22023';
  END IF;

  WITH daily_habits AS MATERIALIZED (
    SELECT * FROM private.client_surface_daily_habits(contact, p_date - 29, p_date)
    WHERE active OR day < p_date
  ), habit_days AS (
    SELECT day, bool_and(completed) AS all_completed FROM daily_habits GROUP BY day
  ), meals AS (
    SELECT item.id, coalesce(recipe.title, item.custom_title) AS name, item.meal_slot,
      array_position(ARRAY['breakfast', 'lunch', 'dinner', 'snack'], item.meal_slot) AS slot_order,
      item.status = 'completed' AS completed, item.sort_order
    FROM public.client_meal_plan_items AS item
    JOIN public.client_meal_plans AS plan ON plan.id = item.meal_plan_id AND plan.contact_id = item.contact_id
    LEFT JOIN public.recipes AS recipe ON recipe.id = item.recipe_id
    WHERE item.contact_id = contact AND item.scheduled_date = p_date AND plan.status IN ('active', 'completed')
  ), nutrition_log AS (
    SELECT count(*) AS entries, round(avg(log.adherence_percent), 1) AS average_adherence
    FROM public.nutrition_logs AS log
    WHERE log.contact_id = contact AND log.log_date = p_date AND log.source = 'member'
  ), conversations AS MATERIALIZED (
    SELECT summary.conversation_id, summary.title, summary.unread_count,
      summary.last_message_preview, summary.last_message_at
    FROM public.my_conversations AS summary
    JOIN public.member_conversations AS conversation ON conversation.id = summary.conversation_id
    WHERE conversation.contact_id = contact AND summary.conversation_type IN ('coach_client', 'support')
  ), coaching AS (
    SELECT session.id, session.scheduled_start, session.coach_user_id AS coach_id, session.format
    FROM public.coaching_sessions AS session
    WHERE session.contact_id = contact AND session.status = 'scheduled'
      AND session.scheduled_start >= now()
    UNION ALL
    SELECT appointment.id, appointment.scheduled_start, appointment.assigned_to, appointment.format
    FROM public.journey_appointments AS appointment
    WHERE appointment.contact_id = contact AND appointment.appointment_type = 'coaching_session'
      AND appointment.status = 'scheduled' AND appointment.scheduled_start >= now()
      AND NOT EXISTS (
        SELECT 1 FROM public.coaching_sessions AS session
        WHERE session.contact_id = contact AND session.appointment_id = appointment.id
          AND session.status = 'scheduled'
      )
  )
  SELECT jsonb_build_object(
    'first_name', (SELECT dashboard.first_name FROM public.my_member_dashboard AS dashboard WHERE dashboard.contact_id = contact),
    'date', p_date,
    'habits', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', habit.habit_id, 'name', habit.name, 'completed', habit.completed, 'value', habit.value,
        'target', habit.target, 'unit', habit.unit
      ) ORDER BY habit.name, habit.habit_id)
      FROM daily_habits AS habit WHERE habit.day = p_date
    ), '[]'::jsonb),
    'nutrition', (
      SELECT jsonb_build_object(
        'planned', (SELECT count(*) FROM meals), 'completed', (SELECT count(*) FROM meals WHERE meals.completed),
        'logged_entries', nutrition_log.entries, 'average_logged_adherence', nutrition_log.average_adherence,
        'meals', coalesce((
          SELECT jsonb_agg(jsonb_build_object('name', name, 'slot', meal_slot, 'completed', completed) ORDER BY sort_order, slot_order, name, id)
          FROM meals
        ), '[]'::jsonb)
      ) FROM nutrition_log
    ),
    'course', (
      SELECT jsonb_build_object('title', course.title, 'progress_percent', enrollment.progress_percent, 'course_id', course.id)
      FROM public.client_course_enrollments AS enrollment
      JOIN public.learning_courses AS course ON course.id = enrollment.course_id
      WHERE enrollment.contact_id = contact AND enrollment.status = 'active' AND course.status = 'published'
      ORDER BY enrollment.last_activity_at DESC NULLS LAST, course.title, enrollment.id
      LIMIT 1
    ),
    'unread_messages', (SELECT coalesce(sum(unread_count), 0) FROM conversations),
    'messages', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', conversation_id, 'title', title, 'unread_count', unread_count, 'preview', last_message_preview
      ) ORDER BY (unread_count > 0) DESC, last_message_at DESC NULLS LAST, conversation_id)
      FROM (
        SELECT * FROM conversations ORDER BY (unread_count > 0) DESC, last_message_at DESC NULLS LAST, conversation_id
        LIMIT 10
      ) AS recent
    ), '[]'::jsonb),
    'next_coaching', (
      SELECT jsonb_build_object('date', coaching.scheduled_start, 'coach_name', coach.display_name, 'format', coaching.format)
      FROM coaching LEFT JOIN public.staff_directory AS coach ON coach.user_id = coaching.coach_id
      ORDER BY coaching.scheduled_start, coaching.id LIMIT 1
    ),
    'health_score', (
      SELECT score.score FROM public.wellness_score_snapshots AS score
      WHERE score.contact_id = contact AND score.score_type = 'revitalized_health_score'
        AND score.calculated_at < ((p_date + 1)::timestamp AT TIME ZONE 'UTC')
      ORDER BY score.calculated_at DESC, score.id LIMIT 1
    ),
    'streak', (
      SELECT CASE WHEN EXISTS (SELECT 1 FROM habit_days) THEN count(*) END
      FROM habit_days AS day
      WHERE day.all_completed AND day.day > coalesce((
        SELECT max(expected.day)
        FROM generate_series(0, 29) AS offset_day
        CROSS JOIN LATERAL (SELECT p_date - offset_day AS day) AS expected
        LEFT JOIN habit_days AS recorded USING (day)
        WHERE recorded.all_completed IS DISTINCT FROM true
      ), p_date - 30)
    )
  ) INTO result;
  RETURN result;
END;
$$;

COMMIT;
