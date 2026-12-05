BEGIN;

-- Keep self reads attached to one current, paid contact. Use the same lifecycle
-- and claim checks already used by scoped habit tracking.
CREATE FUNCTION private.client_surface_contact()
RETURNS uuid LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT access.contact_id
  FROM public.client_access AS access
  WHERE access.user_id = (SELECT auth.uid())
    AND private.habit_member_access(access.contact_id)
  ORDER BY access.activated_at DESC NULLS LAST, access.updated_at DESC, access.contact_id
  LIMIT 1;
$$;

CREATE FUNCTION private.client_surface_staff_access(p_contact_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT private.habit_staff_access(p_contact_id, false, true)
    -- The shared production schema has no guardian consent read for this
    -- surface. Keep known minors in the existing consent-aware workflow.
    AND NOT EXISTS (
      SELECT 1 FROM public.household_members AS member
      WHERE member.contact_id = p_contact_id AND member.status = 'active'
        AND (
          member.date_of_birth > (current_date - interval '18 years')::date
          OR (member.date_of_birth IS NULL AND member.relationship_type IN ('child', 'dependent'))
        )
    );
$$;

CREATE FUNCTION private.client_surface_daily_habits(p_contact_id uuid, p_start_date date, p_end_date date)
RETURNS TABLE(day date, habit_id uuid, name text, value numeric, target numeric, unit text, completed boolean, active boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  WITH date_bounds AS MATERIALIZED (
    SELECT p_start_date AS start_day, p_end_date AS end_day
    WHERE p_start_date >= date '0001-01-01' - 89 AND p_end_date <= current_date + 1
      AND p_start_date <= p_end_date
  ), days AS (
    SELECT start_day + offset_day AS day
    FROM date_bounds
    CROSS JOIN LATERAL generate_series(0, least(end_day - start_day, 89)) AS offset_day
  )
  SELECT days.day, habit.id, habit.title, coalesce(checkin.value, 0), habit.target_per_period,
    habit.unit, coalesce(checkin.value >= habit.target_per_period, false), habit.status = 'active'
  FROM public.client_habits AS habit
  CROSS JOIN days
  LEFT JOIN public.habit_checkins AS checkin
    ON checkin.habit_id = habit.id AND checkin.contact_id = habit.contact_id AND checkin.checkin_date = days.day
  WHERE habit.contact_id = p_contact_id AND habit.frequency = 'daily'
    -- Past check-ins remain visible after a habit is paused or completed.
    AND (habit.status = 'active' OR checkin.id IS NOT NULL)
    AND habit.starts_on <= days.day AND (habit.ends_on IS NULL OR habit.ends_on >= days.day)
    AND (p_contact_id = (SELECT private.client_surface_contact()) OR (SELECT private.client_surface_staff_access(p_contact_id)));
$$;

CREATE FUNCTION public.get_my_client_dashboard(p_date date DEFAULT current_date)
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
        'name', habit.name, 'completed', habit.completed, 'value', habit.value,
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

CREATE FUNCTION private.client_surface_progress(p_contact_id uuid, p_days integer, p_end_date date, p_time_zone text, p_staff boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  start_date date;
  result jsonb;
BEGIN
  IF (CASE WHEN p_staff THEN private.client_surface_staff_access(p_contact_id)
    ELSE p_contact_id = private.client_surface_contact() END) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Progress is outside the current account scope' USING ERRCODE = '42501';
  END IF;
  IF p_days IS NULL OR p_days NOT BETWEEN 1 AND 90 OR p_end_date IS NULL
    OR NOT isfinite(p_end_date) OR p_end_date < date '0001-01-01' OR p_end_date > current_date + 1 THEN
    RAISE EXCEPTION 'A valid progress range of 1 to 90 days is required' USING ERRCODE = '22023';
  END IF;
  IF p_time_zone IS NULL OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_timezone_names AS zone WHERE zone.name = p_time_zone
  ) THEN
    RAISE EXCEPTION 'A valid progress time zone is required' USING ERRCODE = '22023';
  END IF;
  start_date := p_end_date - (p_days - 1);

  -- Health observations also have a mirrored progress row. Prefer the observation
  -- when present because it retains the original measurement unit.
  WITH observed AS MATERIALIZED (
    SELECT reading.id, reading.observed_at AS recorded_at, reading.value_numeric,
      coalesce(reading.unit, metric.unit) AS unit
    FROM public.health_observations AS reading
    LEFT JOIN public.health_metric_catalog AS metric ON metric.metric_key = reading.metric_key
    WHERE reading.contact_id = p_contact_id AND reading.metric_key = 'weight'
      AND reading.observed_at >= (start_date::timestamp AT TIME ZONE p_time_zone)
      AND reading.observed_at < ((p_end_date + 1)::timestamp AT TIME ZONE p_time_zone)
  ), readings AS (
    SELECT * FROM observed
    UNION ALL
    SELECT entry.id, entry.recorded_at, entry.value_numeric, metric.unit
    FROM public.progress_entries AS entry
    JOIN public.progress_metric_catalog AS metric ON metric.metric_key = entry.metric_key
    WHERE entry.contact_id = p_contact_id AND entry.metric_key = 'weight'
      AND entry.recorded_at >= (start_date::timestamp AT TIME ZONE p_time_zone)
      AND entry.recorded_at < ((p_end_date + 1)::timestamp AT TIME ZONE p_time_zone)
      AND NOT EXISTS (
        SELECT 1 FROM observed WHERE observed.id::text = entry.metadata->>'health_observation_id'
      )
  ), by_weight_day AS (
    SELECT DISTINCT ON ((recorded_at AT TIME ZONE p_time_zone)::date, unit)
      (recorded_at AT TIME ZONE p_time_zone)::date AS day, unit, value_numeric, recorded_at
    FROM readings
    WHERE value_numeric > '-Infinity'::numeric AND value_numeric < 'Infinity'::numeric
    ORDER BY (recorded_at AT TIME ZONE p_time_zone)::date, unit, recorded_at DESC, id DESC
  ), habit_days AS (
    SELECT day, count(*) FILTER (WHERE completed) AS completed, count(*) AS total
    FROM private.client_surface_daily_habits(p_contact_id, start_date, p_end_date)
    GROUP BY day
  ), meal_days AS (
    SELECT item.scheduled_date, count(*) AS planned, count(*) FILTER (WHERE item.status = 'completed') AS completed
    FROM public.client_meal_plan_items AS item
    JOIN public.client_meal_plans AS plan ON plan.id = item.meal_plan_id AND plan.contact_id = item.contact_id
    WHERE item.contact_id = p_contact_id AND item.scheduled_date BETWEEN start_date AND p_end_date
      AND plan.status <> 'cancelled'
    GROUP BY item.scheduled_date
  ), nutrition_log AS (
    SELECT count(*) AS entries, round(avg(log.adherence_percent), 1) AS average_adherence
    FROM public.nutrition_logs AS log
    WHERE log.contact_id = p_contact_id AND log.log_date BETWEEN start_date AND p_end_date AND log.source = 'member'
  )
  SELECT jsonb_build_object(
    'start_date', start_date,
    'end_date', p_end_date,
    'weight', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'date', day, 'value', value_numeric, 'unit', unit, 'recorded_at', recorded_at
      ) ORDER BY day, recorded_at, unit)
      FROM by_weight_day
    ), '[]'::jsonb),
    'habits', coalesce((
      SELECT jsonb_agg(jsonb_build_object('date', day, 'completed', completed, 'total', total) ORDER BY day)
      FROM habit_days
    ), '[]'::jsonb),
    'nutrition', (
      SELECT jsonb_build_object(
        'planned', coalesce(sum(planned), 0), 'completed', coalesce(sum(completed), 0),
        'days_with_plan', count(*), 'days_with_completion', count(*) FILTER (WHERE completed > 0),
        'logged_entries', (SELECT nutrition_log.entries FROM nutrition_log),
        'average_logged_adherence', (SELECT nutrition_log.average_adherence FROM nutrition_log)
      ) FROM meal_days
    )
  ) INTO result;
  RETURN result;
END;
$$;

CREATE FUNCTION public.get_my_client_progress(
  p_days integer DEFAULT 30, p_end_date date DEFAULT current_date, p_time_zone text DEFAULT 'UTC'
)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT private.client_surface_progress(private.client_surface_contact(), p_days, p_end_date, p_time_zone, false);
$$;

CREATE FUNCTION public.get_coaching_client_progress(
  p_contact_id uuid, p_days integer DEFAULT 30, p_end_date date DEFAULT current_date, p_time_zone text DEFAULT 'UTC'
)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT private.client_surface_progress(p_contact_id, p_days, p_end_date, p_time_zone, true);
$$;

REVOKE ALL ON FUNCTION
  private.client_surface_contact(),
  private.client_surface_staff_access(uuid),
  private.client_surface_daily_habits(uuid, date, date),
  private.client_surface_progress(uuid, integer, date, text, boolean),
  public.get_my_client_dashboard(date),
  public.get_my_client_progress(integer, date, text),
  public.get_coaching_client_progress(uuid, integer, date, text)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
  private.client_surface_contact(),
  private.client_surface_staff_access(uuid),
  private.client_surface_daily_habits(uuid, date, date),
  private.client_surface_progress(uuid, integer, date, text, boolean),
  public.get_my_client_dashboard(date),
  public.get_my_client_progress(integer, date, text),
  public.get_coaching_client_progress(uuid, integer, date, text)
TO authenticated;

COMMIT;
