-- Forward change for the released Health Mission + coach Home schema.
-- The old recovered Git baseline does not contain these production dependencies.
-- Do not apply to a project with a different Home implementation.
DO $guard$
BEGIN
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'private.client_home_metrics(uuid,date)'::regprocedure)
       <> '39557d1cc3fa7619d4a90c86be835da0'
     OR (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'private.health_mission_snapshot(uuid,uuid,boolean,boolean)'::regprocedure)
       <> 'f340394a6ccb910bd3e2627dc419dbe9'
     OR (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'private.set_my_health_mission_habit(uuid,boolean)'::regprocedure)
       <> 'fac633a083a21e536ebcfaf5f6d1bb2a'
     OR (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'private.health_mission_milestone_is_editable(private.health_missions,integer,boolean,boolean)'::regprocedure)
       <> '133d09dbb7bfc3fead9e99bf0ea76cda' THEN
    RAISE EXCEPTION 'Reconcile changed member Home or Health Mission definitions before applying';
  END IF;
END;
$guard$;

-- Only the server supplies the instant. One local date per member, regardless
-- of the number of devices, foreground opens, saves or retries that day.
CREATE TABLE private.member_usage_days (
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  local_day date NOT NULL,
  first_time_zone text NOT NULL,
  first_seen_at timestamptz NOT NULL,
  time_zone text NOT NULL,
  last_seen_at timestamptz NOT NULL,
  PRIMARY KEY (contact_id, user_id, local_day)
);
ALTER TABLE private.member_usage_days ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.member_usage_days FROM PUBLIC, anon, authenticated;
CREATE INDEX member_usage_calendar ON private.member_usage_days (contact_id, last_seen_at DESC);

CREATE FUNCTION private.member_day_now() RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT statement_timestamp();
$$;

CREATE FUNCTION private.record_my_member_day(p_time_zone text) RETURNS date
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  contact uuid := private.client_surface_contact();
  instant timestamptz := private.member_day_now();
  today date;
BEGIN
  IF actor IS NULL OR contact IS NULL OR NOT private.habit_member_access(contact) THEN
    RAISE EXCEPTION 'Active member access is required' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = p_time_zone
    AND (name = 'UTC' OR name ~ '^[A-Za-z]+/')) THEN
    RAISE EXCEPTION 'A valid IANA time zone is required' USING ERRCODE = '22023';
  END IF;
  today := (instant AT TIME ZONE p_time_zone)::date;
  INSERT INTO private.member_usage_days AS usage
    (contact_id, user_id, local_day, first_time_zone, first_seen_at, time_zone, last_seen_at)
  VALUES (contact, actor, today, p_time_zone, instant, p_time_zone, instant)
  ON CONFLICT (contact_id, user_id, local_day) DO UPDATE SET
    time_zone = excluded.time_zone, last_seen_at = excluded.last_seen_at
  WHERE usage.last_seen_at < excluded.last_seen_at;
  RETURN today;
END;
$$;

CREATE FUNCTION public.record_my_member_day(p_time_zone text) RETURNS date
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.record_my_member_day(p_time_zone);
$$;

-- Use the member's calendar for staff snapshots as well. A legacy UTC check-in
-- has no recorded zone. Use the first observed zone consistently for those rows.
CREATE FUNCTION private.member_calendar_zone(p_contact_id uuid, p_legacy boolean DEFAULT false)
RETURNS text LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT coalesce(
    (SELECT CASE WHEN p_legacy THEN usage.first_time_zone ELSE usage.time_zone END
     FROM private.member_usage_days usage
     JOIN public.client_access a ON a.contact_id = usage.contact_id AND a.user_id = usage.user_id
     WHERE usage.contact_id = p_contact_id AND a.status = 'active'
     ORDER BY CASE WHEN p_legacy THEN usage.first_seen_at END ASC, usage.last_seen_at DESC LIMIT 1),
    (SELECT tz.name FROM public.client_access a
     JOIN public.notification_preferences prefs ON prefs.user_id = a.user_id
     JOIN pg_catalog.pg_timezone_names tz ON tz.name = prefs.time_zone
     WHERE a.contact_id = p_contact_id AND a.status = 'active' LIMIT 1),
    'UTC');
$$;

CREATE FUNCTION private.member_today(p_contact_id uuid) RETURNS date
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT (private.member_day_now() AT TIME ZONE private.member_calendar_zone(p_contact_id))::date;
$$;

-- Existing keys are UTC dates, so a check made last night can already occupy
-- today's key. Keep every original row unchanged and distinguish local writes.
ALTER TABLE private.health_mission_checkins
  ADD COLUMN local_calendar boolean NOT NULL DEFAULT false,
  DROP CONSTRAINT health_mission_checkins_pkey,
  ADD PRIMARY KEY (habit_id, checkin_date, local_calendar);
ALTER TABLE private.health_mission_checkins ALTER COLUMN local_calendar SET DEFAULT true;

-- A local check/undo supersedes any legacy value for that local date. Two
-- legacy UTC keys can also land on one date. The last actual change wins.
CREATE FUNCTION private.mission_habit_days(p_habit_id uuid, p_legacy_zone text)
RETURNS TABLE(day date, completed boolean) LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT DISTINCT ON (day)
    CASE WHEN c.local_calendar THEN c.checkin_date
         ELSE (c.updated_at AT TIME ZONE p_legacy_zone)::date END AS day,
    c.completed
  FROM private.health_mission_checkins c
  WHERE c.habit_id = p_habit_id
  ORDER BY day, c.local_calendar DESC, c.updated_at DESC, c.checkin_date DESC;
$$;

-- Read-time backfill. Return a count only, under the same scope as Home.
-- A check-in, partial progress or actual visit counts even without a full set
-- of assigned habits. Never infer activity from assignments or account age.
CREATE FUNCTION private.member_usage_streak(p_contact_id uuid, p_date date) RETURNS integer
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid;
  zone_name text;
  legacy_zone text;
  streak integer;
BEGIN
  IF p_contact_id IS NULL OR auth.uid() IS NULL OR NOT (
    private.habit_member_access(p_contact_id)
    OR private.coach_client_home_membership(p_contact_id) IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Dashboard access unavailable' USING ERRCODE = '42501';
  END IF;
  SELECT a.user_id INTO actor FROM public.client_access a
  WHERE a.contact_id = p_contact_id AND a.status = 'active';
  zone_name := private.member_calendar_zone(p_contact_id);
  legacy_zone := private.member_calendar_zone(p_contact_id, true);

  WITH events(instant) AS (
    SELECT occurred_at FROM public.member_app_events WHERE contact_id = p_contact_id AND user_id = actor
    UNION ALL SELECT started_at FROM public.member_app_sessions WHERE contact_id = p_contact_id AND user_id = actor
    UNION ALL SELECT created_at FROM public.nutrition_diary_items WHERE contact_id = p_contact_id AND created_by = actor AND source = 'member'
    UNION ALL SELECT created_at FROM public.nutrition_logs WHERE contact_id = p_contact_id AND created_by = actor AND source = 'member'
    UNION ALL SELECT created_at FROM public.workout_completions WHERE contact_id = p_contact_id AND created_by = actor AND source = 'member'
    UNION ALL SELECT created_at FROM public.progress_entries WHERE contact_id = p_contact_id AND created_by = actor AND source = 'member'
    UNION ALL SELECT submitted_at FROM public.client_checkins WHERE contact_id = p_contact_id AND created_by = actor
    UNION ALL SELECT first_started_at FROM public.lesson_progress WHERE contact_id = p_contact_id AND created_by = actor
    UNION ALL SELECT completed_at FROM public.lesson_progress WHERE contact_id = p_contact_id AND created_by = actor
    UNION ALL SELECT last_activity_at FROM public.lesson_progress WHERE contact_id = p_contact_id AND created_by = actor
    UNION ALL SELECT created_at FROM public.member_messages WHERE sender_contact_id = p_contact_id AND sender_user_id = actor
    UNION ALL SELECT created_at FROM public.community_posts WHERE author_contact_id = p_contact_id AND author_user_id = actor
    UNION ALL SELECT created_at FROM public.community_comments WHERE author_contact_id = p_contact_id AND author_user_id = actor
  ), activity(day) AS (
    SELECT local_day FROM private.member_usage_days WHERE contact_id = p_contact_id AND user_id = actor
      AND local_day BETWEEN p_date - 29 AND p_date
    UNION ALL
    SELECT checkin_date FROM public.habit_checkins
    WHERE contact_id = p_contact_id AND created_by = actor AND source = 'member'
      AND checkin_date BETWEEN p_date - 29 AND p_date
    UNION ALL
    SELECT CASE WHEN c.local_calendar THEN c.checkin_date ELSE (c.updated_at AT TIME ZONE legacy_zone)::date END
    FROM private.health_mission_checkins c
    JOIN private.health_mission_habits h ON h.id = c.habit_id
    JOIN private.health_missions m ON m.id = h.mission_id
    WHERE m.contact_id = p_contact_id AND c.member_user_id = actor
    UNION ALL
    SELECT (instant AT TIME ZONE zone_name)::date FROM events
    WHERE instant >= ((p_date - 29)::timestamp AT TIME ZONE zone_name)
      AND instant < ((p_date + 1)::timestamp AT TIME ZONE zone_name)
  )
  SELECT coalesce(min(offset_day), 30) INTO streak
  FROM generate_series(0, 29) AS offset_day
  WHERE NOT EXISTS (SELECT FROM activity WHERE day = p_date - offset_day);
  RETURN streak;
END;
$$;

-- Keep Home and the scoped coach mirror on the same calculation.
CREATE OR REPLACE FUNCTION private.client_home_metrics(p_contact_id uuid, p_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  result jsonb;
BEGIN
  IF p_contact_id IS NULL OR NOT (
    p_contact_id IS NOT DISTINCT FROM private.client_surface_contact()
    OR private.coach_client_home_membership(p_contact_id) IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Dashboard access unavailable' USING ERRCODE = '42501';
  END IF;
  IF p_date IS NULL OR NOT isfinite(p_date) OR p_date < date '0001-01-01' OR p_date > current_date + 1 THEN
    RAISE EXCEPTION 'A valid dashboard date is required' USING ERRCODE = '22023';
  END IF;
  SELECT jsonb_build_object(
    'habits', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', habit.habit_id, 'name', habit.name, 'completed', habit.completed, 'value', habit.value,
        'target', habit.target, 'unit', habit.unit
      ) ORDER BY habit.name, habit.habit_id)
      FROM private.client_surface_daily_habits(p_contact_id, p_date, p_date) AS habit WHERE habit.active
    ), '[]'::jsonb),
    'health_score', (
      SELECT score.score FROM public.wellness_score_snapshots AS score
      WHERE score.contact_id = p_contact_id AND score.score_type = 'revitalized_health_score'
        AND score.calculated_at < ((p_date + 1)::timestamp AT TIME ZONE 'UTC')
      ORDER BY score.calculated_at DESC, score.id LIMIT 1
    ),
    'streak', private.member_usage_streak(p_contact_id, p_date)
  ) INTO result;
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION private.health_mission_milestone_is_editable(p_mission private.health_missions, p_end_day integer, p_can_manage boolean, p_can_view_completion boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT p_can_manage AND (
    private.member_today(p_mission.contact_id) < p_mission.starts_on + p_end_day - 10
    OR (private.member_today(p_mission.contact_id) <= p_mission.starts_on + p_end_day - 1 AND p_can_view_completion AND NOT EXISTS (
      SELECT 1 FROM private.health_mission_habits habit
      JOIN private.health_mission_checkins checkin ON checkin.habit_id = habit.id
      WHERE habit.mission_id = p_mission.id AND habit.end_day = p_end_day
    ))
  );
$function$;

CREATE OR REPLACE FUNCTION private.health_mission_snapshot(p_contact_id uuid, p_membership_id uuid, p_can_manage boolean, p_can_view_completion boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  WITH calendar AS MATERIALIZED (
    SELECT private.member_today(p_contact_id) AS today,
           private.member_calendar_zone(p_contact_id, true) AS legacy_zone
  )
  SELECT jsonb_build_object(
    'id', mission.id,
    'starts_on', mission.starts_on,
    'ends_on', mission.starts_on + 39,
    'today', calendar.today,
    'current_day', least(40, greatest(0, calendar.today - mission.starts_on + 1)),
    'state', CASE WHEN calendar.today < mission.starts_on THEN 'upcoming'
      WHEN calendar.today > mission.starts_on + 39 THEN 'ended' ELSE 'active' END,
    'can_manage', p_can_manage,
    'can_edit_start', p_can_manage AND calendar.today < mission.starts_on,
    'can_view_completion', p_can_view_completion,
    'milestones', (
      SELECT jsonb_agg(jsonb_build_object(
        'day', milestone.end_day,
        'start_day', milestone.end_day - 9,
        'target', milestone.target,
        'status', CASE WHEN calendar.today < mission.starts_on + milestone.end_day - 10 THEN 'upcoming'
          WHEN calendar.today > mission.starts_on + milestone.end_day - 1 THEN 'elapsed' ELSE 'active' END,
        'can_edit', private.health_mission_milestone_is_editable(mission, milestone.end_day,
          p_can_manage, p_can_view_completion),
        'habits', (
          SELECT jsonb_agg(jsonb_build_object(
            'id', habit.id,
            'title', habit.title,
            'target_days', 10,
            'done_today', CASE WHEN p_can_view_completion THEN coalesce(progress.done_today, false) END,
            'completed_days', CASE WHEN p_can_view_completion THEN coalesce(progress.completed_days, 0) END
          ) ORDER BY habit.position)
          FROM private.health_mission_habits habit
          LEFT JOIN LATERAL (
            SELECT bool_or(checkin.day = calendar.today AND checkin.completed) AS done_today,
              count(*) FILTER (WHERE checkin.completed) AS completed_days
            FROM private.mission_habit_days(habit.id, calendar.legacy_zone) checkin
            WHERE p_can_view_completion
              AND checkin.day BETWEEN mission.starts_on + milestone.end_day - 10
                                  AND mission.starts_on + milestone.end_day - 1
          ) progress ON true
          WHERE habit.mission_id = mission.id AND habit.end_day = milestone.end_day
        )
      ) ORDER BY milestone.end_day)
      FROM private.health_mission_milestones milestone
      WHERE milestone.mission_id = mission.id
    )
  )
  FROM private.health_missions mission CROSS JOIN calendar
  WHERE mission.contact_id = p_contact_id AND mission.membership_id = p_membership_id;
$function$;

-- Preserve the installed staff editing contract, changing just the start lock.
DO $guard$
DECLARE
  definition text;
  digest text;
BEGIN
  SELECT pg_get_functiondef(oid), md5(prosrc) INTO definition, digest
  FROM pg_proc WHERE oid = 'private.set_client_health_mission(uuid,date,jsonb)'::regprocedure;
  IF digest IS DISTINCT FROM 'eca36cfb7c5558df59e72f3f80f1a972' THEN
    RAISE EXCEPTION 'Reconcile changed mission editor before applying';
  END IF;
  EXECUTE replace(definition, 'current_date >= mission.starts_on',
    'private.member_today(p_contact_id) >= mission.starts_on');
END;
$guard$;

CREATE OR REPLACE FUNCTION private.set_my_health_mission_habit(p_habit_id uuid, p_completed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  mission private.health_missions%rowtype;
  milestone_day integer;
  today date;
BEGIN
  IF p_habit_id IS NULL OR p_completed IS NULL THEN
    RAISE EXCEPTION 'Choose a habit and completion status' USING ERRCODE = '22023';
  END IF;

  SELECT m.* INTO mission
  FROM private.member_intake_subject() subject
  JOIN private.health_missions m ON m.membership_id = subject.membership_id AND m.contact_id = subject.contact_id
  JOIN private.health_mission_habits h ON h.mission_id = m.id AND h.id = p_habit_id
  FOR UPDATE OF m;

  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM private.member_intake_subject() subject
    WHERE subject.membership_id = mission.membership_id AND subject.contact_id = mission.contact_id
  ) THEN RAISE EXCEPTION 'Health Mission habit is unavailable' USING ERRCODE = '42501'; END IF;

  SELECT h.end_day INTO STRICT milestone_day FROM private.health_mission_habits h WHERE h.id = p_habit_id;
  today := private.member_today(mission.contact_id);
  IF today NOT BETWEEN mission.starts_on + milestone_day - 10 AND mission.starts_on + milestone_day - 1 THEN
    RAISE EXCEPTION 'Only habits in today’s milestone can be checked off' USING ERRCODE = '22023';
  END IF;

  INSERT INTO private.health_mission_checkins(habit_id, checkin_date, completed, member_user_id)
  VALUES (p_habit_id, today, p_completed, auth.uid())
  ON CONFLICT (habit_id, checkin_date, local_calendar) DO UPDATE SET
    completed = excluded.completed, member_user_id = excluded.member_user_id, updated_at = now()
  WHERE private.health_mission_checkins.completed IS DISTINCT FROM excluded.completed
    OR private.health_mission_checkins.member_user_id IS DISTINCT FROM excluded.member_user_id;

  RETURN private.health_mission_snapshot(mission.contact_id, mission.membership_id, false, true);
END;
$function$;

-- Older clients retain the existing two-argument RPC. The released overlay
-- also sends the displayed day as a precondition, never as the write date.
CREATE FUNCTION private.set_my_health_mission_habit_for_day(
  p_habit_id uuid, p_completed boolean, p_expected_day date
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  snapshot jsonb;
BEGIN
  IF p_expected_day IS NULL THEN
    RAISE EXCEPTION 'Expected day required' USING ERRCODE = '22023';
  END IF;
  snapshot := private.set_my_health_mission_habit(p_habit_id, p_completed);
  -- An exception aborts the entire statement, including the upsert.
  IF (snapshot->>'today')::date IS DISTINCT FROM p_expected_day THEN
    RAISE EXCEPTION 'Mission day changed. Refresh and try again.' USING ERRCODE = '22023';
  END IF;
  RETURN snapshot;
END;
$$;

CREATE FUNCTION public.set_my_health_mission_habit_for_day(
  p_habit_id uuid, p_completed boolean, p_expected_day date
) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.set_my_health_mission_habit_for_day(p_habit_id, p_completed, p_expected_day);
$$;

REVOKE ALL ON FUNCTION private.member_day_now(), private.member_calendar_zone(uuid,boolean),
  private.member_today(uuid), private.mission_habit_days(uuid,text),
  private.record_my_member_day(text), public.record_my_member_day(text),
  private.member_usage_streak(uuid,date),
  private.set_my_health_mission_habit_for_day(uuid,boolean,date),
  public.set_my_health_mission_habit_for_day(uuid,boolean,date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.record_my_member_day(text), public.record_my_member_day(text),
  private.member_usage_streak(uuid,date),
  private.set_my_health_mission_habit_for_day(uuid,boolean,date),
  public.set_my_health_mission_habit_for_day(uuid,boolean,date) TO authenticated;
