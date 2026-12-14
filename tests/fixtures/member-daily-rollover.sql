-- Disposable PostgreSQL only. This fixture represents a subset of the installed
-- member contracts missing from main. CREATE SCHEMA intentionally fails on a
-- populated Supabase database. No credential, account or customer data is used.
CREATE SCHEMA auth;
CREATE SCHEMA private;
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
END $$;
GRANT USAGE ON SCHEMA auth TO authenticated, anon;
GRANT USAGE ON SCHEMA private TO authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE TABLE public.contacts (id uuid PRIMARY KEY, first_name text);
CREATE TABLE public.journey_enrollment_activations (id uuid PRIMARY KEY, access_status text, gates_complete boolean);
CREATE TABLE public.client_memberships (id uuid PRIMARY KEY, activation_id uuid, status text);
CREATE TABLE public.client_access (
  contact_id uuid, user_id uuid, membership_id uuid, status text DEFAULT 'active',
  needs_onboarding_claim boolean DEFAULT false, activated_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now()
);
CREATE TABLE public.client_coach_assignments (
  coach_user_id uuid, contact_id uuid, membership_id uuid, status text DEFAULT 'active', ended_at timestamptz
);
CREATE TABLE public.staff_access (user_id uuid, role text, status text DEFAULT 'active');
CREATE TABLE public.client_habits (
  id uuid PRIMARY KEY, contact_id uuid, title text, frequency text DEFAULT 'daily', status text DEFAULT 'active',
  starts_on date, ends_on date, unit text, target_per_period numeric DEFAULT 1
);
CREATE TABLE public.habit_checkins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), contact_id uuid, habit_id uuid, checkin_date date, value numeric,
  note text, source text DEFAULT 'member', created_by uuid, created_at timestamptz DEFAULT now(),
  UNIQUE (habit_id, contact_id, checkin_date)
);
CREATE TABLE public.member_devices (id uuid, user_id uuid, revoked_at timestamptz);
CREATE TABLE public.member_mutation_receipts (
  user_id uuid, contact_id uuid, device_id uuid, idempotency_key text, mutation_type text,
  request_hash text, response_payload jsonb, PRIMARY KEY (user_id, idempotency_key)
);
CREATE TABLE private.health_missions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), membership_id uuid, contact_id uuid, starts_on date,
  created_by uuid, updated_by uuid, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(),
  UNIQUE (membership_id, contact_id)
);
CREATE TABLE private.health_mission_milestones (
  mission_id uuid REFERENCES private.health_missions, end_day integer, target text, PRIMARY KEY (mission_id, end_day)
);
CREATE TABLE private.health_mission_habits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), mission_id uuid, end_day integer, position integer,
  title text, UNIQUE (mission_id, end_day, position),
  FOREIGN KEY (mission_id, end_day) REFERENCES private.health_mission_milestones
);
CREATE TABLE private.health_mission_checkins (
  habit_id uuid REFERENCES private.health_mission_habits, checkin_date date, completed boolean NOT NULL,
  member_user_id uuid, updated_at timestamptz DEFAULT now(),
  PRIMARY KEY (habit_id, checkin_date)
);

-- Only the attribution and timing columns used by the activity summary.
CREATE TABLE public.notification_preferences (user_id uuid PRIMARY KEY, time_zone text);
CREATE TABLE public.wellness_score_snapshots (id uuid, contact_id uuid, score_type text, score numeric, calculated_at timestamptz);
CREATE TABLE public.nutrition_diary_items (contact_id uuid, created_by uuid, created_at timestamptz DEFAULT now(), source text DEFAULT 'member');
CREATE TABLE public.nutrition_logs (LIKE public.nutrition_diary_items INCLUDING DEFAULTS);
CREATE TABLE public.workout_completions (LIKE public.nutrition_logs INCLUDING DEFAULTS);
CREATE TABLE public.progress_entries (LIKE public.nutrition_logs INCLUDING DEFAULTS);
CREATE TABLE public.client_checkins (LIKE public.nutrition_diary_items INCLUDING DEFAULTS, submitted_at timestamptz);
CREATE TABLE public.lesson_progress (
  LIKE public.nutrition_diary_items INCLUDING DEFAULTS,
  last_activity_at timestamptz, first_started_at timestamptz, completed_at timestamptz
);
CREATE TABLE public.member_app_events (contact_id uuid, user_id uuid, occurred_at timestamptz);
CREATE TABLE public.member_app_sessions (contact_id uuid, user_id uuid, started_at timestamptz);
CREATE TABLE public.member_messages (sender_contact_id uuid, sender_user_id uuid, created_at timestamptz);
CREATE TABLE public.community_posts (author_user_id uuid, author_contact_id uuid, created_at timestamptz);
CREATE TABLE public.community_comments (LIKE public.community_posts);

-- Replace the wider enrollment and permission systems with scoped test predicates.
CREATE FUNCTION private.enrollment_gates_complete(public.journey_enrollment_activations)
RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT $1.gates_complete $$;
CREATE FUNCTION private.habit_staff_access(uuid, boolean, boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS (
    SELECT FROM public.client_coach_assignments ca
    JOIN public.staff_access s ON s.user_id=ca.coach_user_id
    WHERE ca.contact_id=$1 AND ca.coach_user_id=auth.uid() AND ca.status='active' AND ca.ended_at IS NULL
      AND s.role='coach' AND s.status='active'
  )
$$;
CREATE FUNCTION private.client_surface_staff_access(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT private.habit_staff_access($1,false,true)
$$;
CREATE OR REPLACE FUNCTION private.habit_member_access(p_contact_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.client_access AS access
    JOIN public.client_memberships AS membership ON membership.id = access.membership_id
    JOIN public.journey_enrollment_activations AS activation ON activation.id = membership.activation_id
    WHERE access.user_id = (SELECT auth.uid())
      AND access.contact_id = p_contact_id
      AND access.status = 'active'
      AND NOT access.needs_onboarding_claim
      AND membership.status = 'active'
      AND activation.access_status = 'active'
      AND private.enrollment_gates_complete(activation)
  );
$function$
;
CREATE OR REPLACE FUNCTION private.member_intake_subject()
 RETURNS TABLE(membership_id uuid, contact_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
  SELECT access.membership_id, access.contact_id
  FROM public.client_access access
  JOIN public.client_memberships membership ON membership.id = access.membership_id
  JOIN public.journey_enrollment_activations activation ON activation.id = membership.activation_id
  WHERE access.user_id = auth.uid() AND access.status = 'active'
    AND NOT access.needs_onboarding_claim AND membership.status = 'active'
    AND activation.access_status = 'active'
    AND private.enrollment_gates_complete(activation)
  ORDER BY access.activated_at DESC NULLS LAST, access.membership_id, access.contact_id
  LIMIT 1;
$function$
;
CREATE OR REPLACE FUNCTION private.health_mission_staff_membership(p_contact_id uuid, p_manage boolean)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT access.membership_id
  FROM public.client_access access
  JOIN public.client_memberships membership ON membership.id = access.membership_id
  JOIN public.journey_enrollment_activations activation ON activation.id = membership.activation_id
  JOIN public.staff_access staff ON staff.user_id = (SELECT auth.uid()) AND staff.status = 'active'
  WHERE auth.uid() IS NOT NULL AND access.contact_id = p_contact_id
    AND access.status = 'active' AND NOT access.needs_onboarding_claim
    AND membership.status = 'active' AND activation.access_status = 'active'
    AND private.enrollment_gates_complete(activation)
    AND private.habit_staff_access(p_contact_id, p_manage, false)
    AND (
      staff.role IN ('owner', 'admin')
      OR EXISTS (
        SELECT 1
        FROM public.client_coach_assignments assignment
        WHERE assignment.coach_user_id = staff.user_id
          AND assignment.contact_id = access.contact_id
          AND assignment.status = 'active' AND assignment.ended_at IS NULL
          AND (assignment.membership_id IS NULL OR assignment.membership_id = membership.id)
      )
    );
$function$
;
CREATE OR REPLACE FUNCTION private.coach_client_home_membership(p_contact_id uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT CASE WHEN private.client_surface_staff_access(p_contact_id)
    THEN private.health_mission_staff_membership(p_contact_id, false) END;
$function$
;
CREATE OR REPLACE FUNCTION private.client_surface_contact()
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT access.contact_id
  FROM public.client_access AS access
  WHERE access.user_id = (SELECT auth.uid())
    AND private.habit_member_access(access.contact_id)
  ORDER BY access.activated_at DESC NULLS LAST, access.updated_at DESC, access.contact_id
  LIMIT 1;
$function$
;
CREATE OR REPLACE FUNCTION private.client_surface_daily_habits(p_contact_id uuid, p_start_date date, p_end_date date)
 RETURNS TABLE(day date, habit_id uuid, name text, value numeric, target numeric, unit text, completed boolean, active boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
$function$
;

CREATE FUNCTION public.member_paid_access_allowed() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT private.client_surface_contact() IS NOT NULL
$$;
CREATE FUNCTION private.existing_mutation_response(key text, kind text, digest text)
RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE receipt public.member_mutation_receipts;
BEGIN
  SELECT * INTO receipt FROM public.member_mutation_receipts WHERE user_id=auth.uid() AND idempotency_key=key;
  IF FOUND AND (receipt.mutation_type<>kind OR receipt.request_hash<>digest) THEN
    RAISE EXCEPTION 'Idempotency key conflict';
  END IF;
  RETURN receipt.response_payload;
END $$;
CREATE FUNCTION private.touch_member_device(uuid) RETURNS void LANGUAGE plpgsql AS $$ BEGIN END $$;

-- Released definitions for the before/after regression and migration guards.
-- Keep body text and whitespace identical to pg_proc.prosrc.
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
  WITH daily_habits AS MATERIALIZED (
    SELECT * FROM private.client_surface_daily_habits(p_contact_id, p_date - 29, p_date)
    WHERE active OR day < p_date
  ), habit_days AS (
    SELECT day, bool_and(completed) AS all_completed FROM daily_habits GROUP BY day
  )
  SELECT jsonb_build_object(
    'habits', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', habit.habit_id, 'name', habit.name, 'completed', habit.completed, 'value', habit.value,
        'target', habit.target, 'unit', habit.unit
      ) ORDER BY habit.name, habit.habit_id)
      FROM daily_habits AS habit WHERE habit.day = p_date
    ), '[]'::jsonb),
    'health_score', (
      SELECT score.score FROM public.wellness_score_snapshots AS score
      WHERE score.contact_id = p_contact_id AND score.score_type = 'revitalized_health_score'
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
$function$
;
CREATE OR REPLACE FUNCTION private.health_mission_milestone_is_editable(p_mission private.health_missions, p_end_day integer, p_can_manage boolean, p_can_view_completion boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT p_can_manage AND (
    current_date < p_mission.starts_on + p_end_day - 10
    OR (current_date <= p_mission.starts_on + p_end_day - 1 AND p_can_view_completion AND NOT EXISTS (
      SELECT 1 FROM private.health_mission_habits habit
      JOIN private.health_mission_checkins checkin ON checkin.habit_id = habit.id
      WHERE habit.mission_id = p_mission.id AND habit.end_day = p_end_day
    ))
  );
$function$
;
CREATE OR REPLACE FUNCTION private.health_mission_snapshot(p_contact_id uuid, p_membership_id uuid, p_can_manage boolean, p_can_view_completion boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'id', mission.id,
    'starts_on', mission.starts_on,
    'ends_on', mission.starts_on + 39,
    'today', current_date,
    'current_day', least(40, greatest(0, current_date - mission.starts_on + 1)),
    'state', CASE WHEN current_date < mission.starts_on THEN 'upcoming'
      WHEN current_date > mission.starts_on + 39 THEN 'ended' ELSE 'active' END,
    'can_manage', p_can_manage,
    'can_edit_start', p_can_manage AND current_date < mission.starts_on,
    'can_view_completion', p_can_view_completion,
    'milestones', (
      SELECT jsonb_agg(jsonb_build_object(
        'day', milestone.end_day,
        'start_day', milestone.end_day - 9,
        'target', milestone.target,
        'status', CASE WHEN current_date < mission.starts_on + milestone.end_day - 10 THEN 'upcoming'
          WHEN current_date > mission.starts_on + milestone.end_day - 1 THEN 'elapsed' ELSE 'active' END,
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
            SELECT bool_or(checkin.checkin_date = current_date AND checkin.completed) AS done_today,
              count(*) FILTER (WHERE checkin.completed) AS completed_days
            FROM private.health_mission_checkins checkin
            WHERE p_can_view_completion AND checkin.habit_id = habit.id
          ) progress ON true
          WHERE habit.mission_id = mission.id AND habit.end_day = milestone.end_day
        )
      ) ORDER BY milestone.end_day)
      FROM private.health_mission_milestones milestone
      WHERE milestone.mission_id = mission.id
    )
  )
  FROM private.health_missions mission
  WHERE mission.contact_id = p_contact_id AND mission.membership_id = p_membership_id;
$function$
;
CREATE OR REPLACE FUNCTION private.set_my_health_mission_habit(p_habit_id uuid, p_completed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  mission private.health_missions%rowtype;
  milestone_day integer;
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
  IF current_date NOT BETWEEN mission.starts_on + milestone_day - 10 AND mission.starts_on + milestone_day - 1 THEN
    RAISE EXCEPTION 'Only habits in today’s milestone can be checked off' USING ERRCODE = '22023';
  END IF;

  INSERT INTO private.health_mission_checkins(habit_id, checkin_date, completed, member_user_id)
  VALUES (p_habit_id, current_date, p_completed, auth.uid())
  ON CONFLICT (habit_id, checkin_date) DO UPDATE SET
    completed = excluded.completed, member_user_id = excluded.member_user_id, updated_at = now()
  WHERE private.health_mission_checkins.completed IS DISTINCT FROM excluded.completed
    OR private.health_mission_checkins.member_user_id IS DISTINCT FROM excluded.member_user_id;

  RETURN private.health_mission_snapshot(mission.contact_id, mission.membership_id, false, true);
END;
$function$
;

CREATE FUNCTION public.get_my_client_dashboard(p_date date DEFAULT current_date)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT private.client_home_metrics(private.client_surface_contact(),p_date) ||
    jsonb_build_object('date',p_date,'first_name',(SELECT first_name FROM public.contacts WHERE id=private.client_surface_contact()))
$$;
CREATE FUNCTION private.coach_client_home_details(p_contact_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE membership uuid := private.coach_client_home_membership(p_contact_id);
BEGIN
  IF membership IS NULL THEN RAISE EXCEPTION 'Active client membership required' USING ERRCODE='42501'; END IF;
  RETURN jsonb_build_object('health_mission',private.health_mission_snapshot(p_contact_id,membership,false,true));
END $$;
CREATE OR REPLACE FUNCTION public.get_coach_client_dashboard(p_contact_id uuid, p_date date DEFAULT CURRENT_DATE)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  details jsonb;
BEGIN
  details := private.coach_client_home_details(p_contact_id);
  RETURN details || private.client_home_metrics(p_contact_id, p_date) || jsonb_build_object(
    'date', p_date, 'first_name', (SELECT first_name FROM public.contacts WHERE id = p_contact_id)
  );
END;
$function$
;
CREATE OR REPLACE FUNCTION private.get_client_health_mission(p_contact_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  membership_id uuid;
  can_manage boolean;
  can_view_completion boolean;
BEGIN
  membership_id := private.health_mission_staff_membership(p_contact_id, false);
  IF membership_id IS NULL THEN
    RAISE EXCEPTION 'Health Mission is outside the current staff scope' USING ERRCODE = '42501';
  END IF;
  can_manage := private.health_mission_staff_membership(p_contact_id, true) IS NOT NULL;
  can_view_completion := private.habit_staff_access(p_contact_id, false, true);
  RETURN coalesce(private.health_mission_snapshot(p_contact_id, membership_id, can_manage, can_view_completion),
    jsonb_build_object('can_manage', can_manage, 'can_edit_start', can_manage,
      'can_view_completion', can_view_completion, 'milestones', '[]'::jsonb));
END;
$function$
;
CREATE OR REPLACE FUNCTION public.get_client_health_mission(p_contact_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$ SELECT private.get_client_health_mission(p_contact_id); $function$
;
CREATE OR REPLACE FUNCTION private.get_my_health_mission()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT private.health_mission_snapshot(subject.contact_id, subject.membership_id, false, true)
  FROM private.member_intake_subject() subject;
$function$
;
CREATE OR REPLACE FUNCTION public.get_my_health_mission()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$ SELECT private.get_my_health_mission(); $function$
;
CREATE OR REPLACE FUNCTION public.set_my_health_mission_habit(p_habit_id uuid, p_completed boolean)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$ SELECT private.set_my_health_mission_habit(p_habit_id, p_completed); $function$
;

-- Preserve the released staff definition exactly to exercise the migration's
-- definition guard and retain the installed idempotent daily habit write.
CREATE OR REPLACE FUNCTION private.set_client_health_mission(p_contact_id uuid, p_starts_on date, p_milestones jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  scope_membership_id uuid;
  mission private.health_missions%rowtype;
  item jsonb;
  end_day integer;
  target text;
  titles text[];
  existing_target text;
  existing_titles text[];
  can_view_completion boolean;
BEGIN
  scope_membership_id := private.health_mission_staff_membership(p_contact_id, true);
  IF scope_membership_id IS NULL THEN
    RAISE EXCEPTION 'Health Mission is outside the current staff scope' USING ERRCODE = '42501';
  END IF;

  IF p_starts_on IS NULL OR p_starts_on NOT BETWEEN date '0001-01-01' AND date '9999-11-22'
    OR jsonb_typeof(p_milestones) IS DISTINCT FROM 'array'
  THEN RAISE EXCEPTION 'Provide a start date and milestones for Day 10, 20, 30 and 40' USING ERRCODE = '22023'; END IF;
  IF jsonb_array_length(p_milestones) <> 4 OR octet_length(p_milestones::text) > 10000 OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_milestones) element
    WHERE jsonb_typeof(element) <> 'object'
      OR coalesce(element->'day' NOT IN ('10'::jsonb, '20'::jsonb, '30'::jsonb, '40'::jsonb), true)
  ) OR (SELECT count(DISTINCT element->'day') FROM jsonb_array_elements(p_milestones) element) <> 4
  THEN RAISE EXCEPTION 'Enter each milestone day exactly once' USING ERRCODE = '22023'; END IF;

  INSERT INTO private.health_missions(contact_id, membership_id, starts_on, created_by, updated_by)
  VALUES (p_contact_id, scope_membership_id, p_starts_on, auth.uid(), auth.uid())
  ON CONFLICT (membership_id, contact_id) DO NOTHING;

  SELECT stored.* INTO STRICT mission FROM private.health_missions stored
  WHERE stored.contact_id = p_contact_id AND stored.membership_id = scope_membership_id
  FOR UPDATE;
  IF private.health_mission_staff_membership(p_contact_id, true) IS DISTINCT FROM scope_membership_id THEN
    RAISE EXCEPTION 'Health Mission staff scope changed' USING ERRCODE = '42501';
  END IF;
  IF p_starts_on <> mission.starts_on AND current_date >= mission.starts_on THEN
    RAISE EXCEPTION 'The mission start date is locked once Day 1 begins' USING ERRCODE = '22023';
  END IF;
  can_view_completion := private.habit_staff_access(p_contact_id, false, true);

  FOR item IN SELECT element FROM jsonb_array_elements(p_milestones) element ORDER BY (element->>'day')::integer LOOP
    end_day := (item->>'day')::integer;
    IF jsonb_typeof(item->'target') IS DISTINCT FROM 'string'
      OR jsonb_typeof(item->'habits') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'Each milestone needs a target and four habit names' USING ERRCODE = '22023'; END IF;
    target := btrim(regexp_replace(item->>'target', '\s+', ' ', 'g'));
    IF char_length(target) NOT BETWEEN 1 AND 240 OR jsonb_array_length(item->'habits') <> 4 OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(item->'habits') title WHERE jsonb_typeof(title) <> 'string'
    ) THEN RAISE EXCEPTION 'Enter a target of up to 240 characters and four habit names' USING ERRCODE = '22023'; END IF;

    SELECT array_agg(btrim(regexp_replace(habit.value, '\s+', ' ', 'g')) ORDER BY habit.position)
    INTO titles
    FROM jsonb_array_elements_text(item->'habits') WITH ORDINALITY habit(value, position);
    IF EXISTS (SELECT 1 FROM unnest(titles) title WHERE char_length(title) NOT BETWEEN 1 AND 100)
      OR (SELECT count(DISTINCT lower(title)) FROM unnest(titles) title) <> 4
    THEN RAISE EXCEPTION 'Enter four distinct habit names of up to 100 characters for each milestone' USING ERRCODE = '22023'; END IF;

    SELECT stored.target INTO existing_target FROM private.health_mission_milestones stored
    WHERE stored.mission_id = mission.id AND stored.end_day = (item->>'day')::integer;
    SELECT array_agg(stored.title ORDER BY stored.position) INTO existing_titles FROM private.health_mission_habits stored
    WHERE stored.mission_id = mission.id AND stored.end_day = (item->>'day')::integer;

    IF existing_target IS DISTINCT FROM target OR existing_titles IS DISTINCT FROM titles THEN
      IF existing_target IS NOT NULL
        AND NOT private.health_mission_milestone_is_editable(mission, end_day, true, can_view_completion)
      THEN RAISE EXCEPTION 'This milestone is locked. Future milestones remain editable.' USING ERRCODE = '22023'; END IF;

      INSERT INTO private.health_mission_milestones(mission_id, end_day, target)
      VALUES (mission.id, end_day, target)
      ON CONFLICT ON CONSTRAINT health_mission_milestones_pkey DO UPDATE SET target = excluded.target;

      INSERT INTO private.health_mission_habits(mission_id, end_day, position, title)
      SELECT mission.id, end_day, habit.position, habit.title
      FROM unnest(titles) WITH ORDINALITY habit(title, position)
      ON CONFLICT ON CONSTRAINT health_mission_habits_mission_id_end_day_position_key DO UPDATE SET title = excluded.title;
    END IF;
  END LOOP;

  UPDATE private.health_missions
  SET starts_on = p_starts_on, updated_by = auth.uid(), updated_at = now()
  WHERE id = mission.id;

  RETURN private.health_mission_snapshot(p_contact_id, scope_membership_id, true, can_view_completion);
END;
$function$
;
CREATE OR REPLACE FUNCTION public.set_client_health_mission(p_contact_id uuid, p_starts_on date, p_milestones jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$ SELECT private.set_client_health_mission(p_contact_id, p_starts_on, p_milestones); $function$
;
CREATE OR REPLACE FUNCTION public.sync_my_habit_checkin(p_idempotency_key text, p_habit_id uuid, p_checkin_date date, p_value numeric, p_note text DEFAULT NULL::text, p_device_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_contact_id uuid;
  v_hash text;
  v_existing jsonb;
  v_id uuid;
  v_response jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Active member access is required' USING ERRCODE = '42501';
  END IF;
  IF coalesce(length(trim(p_idempotency_key)), 0) < 8 THEN
    RAISE EXCEPTION 'A valid idempotency key is required' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_user_id::text || ':' || p_idempotency_key, 0));

  SELECT habit.contact_id INTO v_contact_id
  FROM public.client_habits AS habit
  WHERE habit.id = p_habit_id AND habit.status = 'active'
    AND private.habit_member_access(habit.contact_id);

  IF v_contact_id IS NULL THEN
    RAISE EXCEPTION 'Habit is not available to the current member' USING ERRCODE = '42501';
  END IF;
  IF p_device_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.member_devices AS device
    WHERE device.id = p_device_id AND device.user_id = v_user_id AND device.revoked_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Device is not available to the current member' USING ERRCODE = '42501';
  END IF;

  v_hash := md5(concat_ws('|', p_habit_id::text, p_checkin_date::text, p_value::text, coalesce(p_note, '')));
  v_existing := private.existing_mutation_response(p_idempotency_key, 'habit_checkin', v_hash);
  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  INSERT INTO public.habit_checkins (habit_id, contact_id, checkin_date, value, note, source, created_by)
  VALUES (p_habit_id, v_contact_id, p_checkin_date, p_value, nullif(trim(p_note), ''), 'member', v_user_id)
  ON CONFLICT (habit_id, contact_id, checkin_date) DO UPDATE
    SET value = excluded.value, note = excluded.note, source = 'member', created_by = v_user_id
  RETURNING id INTO v_id;

  v_response := jsonb_build_object(
    'status', 'ok', 'mutation_type', 'habit_checkin', 'record_id', v_id,
    'contact_id', v_contact_id, 'checkin_date', p_checkin_date
  );
  INSERT INTO public.member_mutation_receipts (
    user_id, contact_id, device_id, idempotency_key, mutation_type, request_hash, response_payload
  ) VALUES (v_user_id, v_contact_id, p_device_id, p_idempotency_key, 'habit_checkin', v_hash, v_response);

  PERFORM private.touch_member_device(p_device_id);
  RETURN v_response;
END;
$function$
;

REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA private, public FROM PUBLIC, anon;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;
GRANT EXECUTE ON FUNCTION
  private.habit_member_access(uuid), private.habit_staff_access(uuid,boolean,boolean),
  private.client_surface_contact(), private.client_surface_staff_access(uuid),
  private.client_surface_daily_habits(uuid,date,date), private.coach_client_home_membership(uuid),
  private.client_home_metrics(uuid,date), private.coach_client_home_details(uuid),
  private.get_my_health_mission(), private.set_my_health_mission_habit(uuid,boolean),
  private.get_client_health_mission(uuid), private.set_client_health_mission(uuid,date,jsonb)
TO authenticated;
ALTER TABLE public.client_access ENABLE ROW LEVEL SECURITY;
CREATE POLICY self_access ON public.client_access FOR SELECT TO authenticated USING (user_id=auth.uid());
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY scoped_contact ON public.contacts FOR SELECT TO authenticated
  USING (private.habit_member_access(id) OR private.client_surface_staff_access(id));
GRANT SELECT ON public.client_access, public.contacts TO authenticated;
DO $$
DECLARE rel regclass;
BEGIN
  FOREACH rel IN ARRAY ARRAY['public.client_habits'::regclass,'public.habit_checkins','public.wellness_score_snapshots'] LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',rel);
    EXECUTE format('CREATE POLICY scoped ON %s FOR SELECT TO authenticated USING
      (private.habit_member_access(contact_id) OR private.client_surface_staff_access(contact_id))',rel);
    EXECUTE format('GRANT SELECT ON %s TO authenticated',rel);
  END LOOP;
END $$;

-- UUID prefix gives the entity type. Final digits 1,2,3,4 identify the TEST
-- member, unrelated member, assigned coach and denied member respectively.
CREATE FUNCTION pg_temp.fixture_id(kind integer,n integer) RETURNS uuid LANGUAGE sql AS $$
  SELECT ($1||'0000000-0000-4000-8000-'||lpad($2::text,12,'0'))::uuid
$$;
INSERT INTO auth.users SELECT pg_temp.fixture_id(1,n) FROM generate_series(1,4) n;
INSERT INTO public.contacts SELECT pg_temp.fixture_id(2,n),'TEST' FROM unnest(array[1,2,4]) n;
INSERT INTO public.journey_enrollment_activations SELECT pg_temp.fixture_id(4,n),'active',n<>4 FROM unnest(array[1,2,4]) n;
INSERT INTO public.client_memberships SELECT pg_temp.fixture_id(3,n),pg_temp.fixture_id(4,n),'active' FROM unnest(array[1,2,4]) n;
INSERT INTO public.client_access(contact_id,user_id,membership_id)
  SELECT pg_temp.fixture_id(2,n),pg_temp.fixture_id(1,n),pg_temp.fixture_id(3,n) FROM unnest(array[1,2,4]) n;
INSERT INTO public.staff_access(user_id,role) VALUES (pg_temp.fixture_id(1,3),'coach');
INSERT INTO public.client_coach_assignments(coach_user_id,contact_id,membership_id)
  VALUES (pg_temp.fixture_id(1,3),pg_temp.fixture_id(2,1),pg_temp.fixture_id(3,1));
INSERT INTO public.client_habits(id,contact_id,title,starts_on)
  VALUES (pg_temp.fixture_id(7,1),pg_temp.fixture_id(2,1),'TEST Daily walk','2026-12-11');
INSERT INTO private.health_missions(id,contact_id,membership_id,starts_on,created_by,updated_by)
  VALUES (pg_temp.fixture_id(5,1),pg_temp.fixture_id(2,1),pg_temp.fixture_id(3,1),'2026-12-11',
          pg_temp.fixture_id(1,3),pg_temp.fixture_id(1,3));
INSERT INTO private.health_mission_milestones
  SELECT pg_temp.fixture_id(5,1),d,'TEST milestone '||d FROM generate_series(10,40,10) d;
INSERT INTO private.health_mission_habits(id,mission_id,end_day,position,title)
  SELECT pg_temp.fixture_id(6,(d/10-1)*4+p),pg_temp.fixture_id(5,1),d,p,
         (ARRAY['Drink water','Stretch','Eat vegetables','Read a book'])[p]
  FROM generate_series(10,40,10) d CROSS JOIN generate_series(1,4) p;
