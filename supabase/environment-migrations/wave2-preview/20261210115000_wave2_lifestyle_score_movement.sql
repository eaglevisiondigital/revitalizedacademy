BEGIN;

-- This migration belongs exclusively to the isolated Wave 2 preview. It
-- deliberately lives outside the production migration sequence.
CREATE TABLE private.wave2_score_configurations (
  version text PRIMARY KEY CHECK (version ~ '^[a-z0-9][a-z0-9-]{2,59}$'),
  placeholder boolean NOT NULL,
  lookback_days integer NOT NULL CHECK (lookback_days BETWEEN 7 AND 90),
  reassessment_days integer NOT NULL CHECK (reassessment_days BETWEEN 7 AND 730),
  blend_days integer NOT NULL CHECK (blend_days BETWEEN 1 AND 365),
  score_floor numeric(5,2) NOT NULL CHECK (score_floor >= 0),
  score_ceiling numeric(5,2) NOT NULL CHECK (score_ceiling <= 100 AND score_ceiling > score_floor),
  weekly_cap numeric(5,2) NOT NULL CHECK (weekly_cap > 0 AND weekly_cap <= 100),
  movement_points numeric(5,2) NOT NULL CHECK (movement_points > 0 AND movement_points <= 100),
  behavior_start numeric(5,4) NOT NULL CHECK (behavior_start BETWEEN 0 AND 1),
  behavior_end numeric(5,4) NOT NULL CHECK (behavior_end BETWEEN 0 AND 1),
  outcome_start numeric(5,4) NOT NULL CHECK (outcome_start BETWEEN 0 AND 1),
  outcome_end numeric(5,4) NOT NULL CHECK (outcome_end BETWEEN 0 AND 1),
  milestone_start numeric(5,4) NOT NULL CHECK (milestone_start BETWEEN 0 AND 1),
  milestone_end numeric(5,4) NOT NULL CHECK (milestone_end BETWEEN 0 AND 1),
  sleep_hours_min numeric(4,2) NOT NULL CHECK (sleep_hours_min BETWEEN 0 AND 24),
  sleep_hours_max numeric(4,2) NOT NULL CHECK (sleep_hours_max >= sleep_hours_min AND sleep_hours_max <= 24),
  CHECK (behavior_start + outcome_start + milestone_start = 1),
  CHECK (behavior_end + outcome_end + milestone_end = 1)
);

CREATE TABLE private.wave2_score_factors (
  config_version text NOT NULL REFERENCES private.wave2_score_configurations(version),
  factor_key text NOT NULL CHECK (factor_key ~ '^[a-z0-9_]{2,70}$'),
  label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 80),
  unit text NOT NULL CHECK (char_length(unit) <= 24),
  category text NOT NULL CHECK (category IN ('behavior', 'outcome', 'milestone')),
  input_kind text NOT NULL CHECK (input_kind IN ('activity', 'progress')),
  direction text NOT NULL CHECK (direction IN ('higher', 'lower', 'own_target')),
  weight numeric(10,4) NOT NULL CHECK (weight BETWEEN 0 AND 1000),
  full_change numeric(12,4) NOT NULL CHECK (full_change BETWEEN .0001 AND 1000000),
  PRIMARY KEY (config_version, factor_key)
);

CREATE TABLE private.wave2_score_activation (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  config_version text NOT NULL REFERENCES private.wave2_score_configurations(version)
);

-- The existing Vitality flow permits one assessment workflow per contact.
-- Its authorized issuer can link an independently completed retake to a new,
-- immutable released version without overwriting the first assessment.
CREATE TABLE private.wave2_score_reassessments (
  roadmap_version_id uuid PRIMARY KEY REFERENCES private.vitality_roadmap_versions(id) ON DELETE CASCADE,
  completed_at timestamptz NOT NULL CHECK (isfinite(completed_at))
);

CREATE TABLE private.wave2_score_baselines (
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  assessment_id uuid NOT NULL,
  config_version text NOT NULL REFERENCES private.wave2_score_configurations(version),
  observations jsonb NOT NULL CHECK (jsonb_typeof(observations) = 'object'),
  PRIMARY KEY (contact_id, assessment_id, config_version)
);

CREATE TABLE private.wave2_score_daily (
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  assessment_id uuid NOT NULL,
  config_version text NOT NULL REFERENCES private.wave2_score_configurations(version),
  day date NOT NULL,
  score numeric(5,2) NOT NULL CHECK (score BETWEEN 0 AND 100),
  points jsonb NOT NULL CHECK (jsonb_typeof(points) = 'object'),
  PRIMARY KEY (contact_id, day, config_version, assessment_id)
);

ALTER TABLE private.wave2_score_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.wave2_score_factors ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.wave2_score_activation ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.wave2_score_reassessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.wave2_score_baselines ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.wave2_score_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.wave2_score_configurations, private.wave2_score_factors,
  private.wave2_score_activation, private.wave2_score_reassessments,
  private.wave2_score_baselines, private.wave2_score_daily
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.wave2_score_inputs(
  p_contact uuid, p_version text, p_start date, p_end date, p_as_of timestamptz
) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = ''
AS $$
DECLARE
  cfg private.wave2_score_configurations;
  reference_day timestamptz := (p_start::timestamp AT TIME ZONE 'UTC');
  next_day timestamptz := ((p_end + 1)::timestamp AT TIME ZONE 'UTC');
  current_values jsonb;
  activity jsonb;
  symptom_level numeric;
BEGIN
  IF p_start > p_end THEN RETURN '{}'::jsonb; END IF;
  SELECT * INTO STRICT cfg FROM private.wave2_score_configurations c WHERE c.version = p_version;

  -- Every numeric factor consumes the same Progress rows. Use one measurement
  -- per factor and day, ordered only by measurement/record time and identity.
  -- Provider, manual entry, and CSV carry no scoring weight or priority.
  WITH metric_keys AS (
    SELECT factor_key FROM private.wave2_score_factors
      WHERE config_version = p_version AND input_kind = 'progress'
    UNION SELECT 'sleep_duration'
  ), mapped AS (
    SELECT CASE entry.metric_key WHEN 'sleep_hours' THEN 'sleep_duration' ELSE entry.metric_key END AS key,
      entry.value_numeric AS value, entry.recorded_at, entry.created_at, entry.id
    FROM public.progress_entries entry
    WHERE entry.contact_id = p_contact
      AND (entry.metric_key IN (SELECT factor_key FROM metric_keys) OR entry.metric_key = 'sleep_hours')
      AND entry.recorded_at >= reference_day AND entry.recorded_at < next_day
      AND entry.recorded_at <= p_as_of AND entry.value_numeric BETWEEN -100000000 AND 100000000
  ), daily AS (
    SELECT DISTINCT ON (key, (recorded_at AT TIME ZONE 'UTC')::date) key, value
    FROM mapped
    ORDER BY key, (recorded_at AT TIME ZONE 'UTC')::date, recorded_at DESC, created_at DESC, id DESC
  ), averages AS (
    SELECT key, avg(value) AS value FROM daily GROUP BY key
  )
  SELECT coalesce((SELECT jsonb_object_agg(key, value) FROM averages), '{}'::jsonb) ||
    jsonb_build_object('sleep_target_nights', (
      SELECT 100.0 * count(*) FILTER (WHERE value BETWEEN cfg.sleep_hours_min AND cfg.sleep_hours_max) /
        nullif(count(*), 0) FROM daily WHERE key = 'sleep_duration'
    )) INTO current_values;

  -- Symptom tracking is a separate draft. Its absence means no symptom signal.
  IF to_regclass('private.wave2_symptom_entries') IS NOT NULL THEN
    EXECUTE 'select avg((details->>''severity'')::numeric) from private.wave2_symptom_entries
      where contact_id = $1 and kind in (''symptom'', ''inflammation_sign'')
        and occurred_at >= $2 and occurred_at < $3 and occurred_at <= $4'
      INTO symptom_level USING p_contact, reference_day, next_day, p_as_of;
  END IF;

  SELECT jsonb_build_object(
    'habit_completion', (
      SELECT 100.0 * count(*) FILTER (WHERE completed) / nullif(count(*), 0)
      FROM private.client_surface_daily_habits(p_contact, p_start, p_end)
    ),
    'daily_task_completion', (
      SELECT 100.0 * count(*) FILTER (WHERE task.status = 'completed' AND task.completed_at <= p_as_of) /
        nullif(count(*), 0)
      FROM public.follow_up_tasks task
      WHERE task.contact_id = p_contact AND task.assigned_to = (SELECT auth.uid())
        AND task.status <> 'cancelled' AND task.due_at >= reference_day AND task.due_at < next_day
    ),
    'workout_completion', (
      SELECT 100.0 * count(*) FILTER (WHERE assignment.status = 'completed' OR EXISTS (
        SELECT 1 FROM public.workout_completions completion
        WHERE completion.assignment_id = assignment.id AND completion.contact_id = p_contact
          AND completion.completed_at <= p_as_of
      )) / nullif(count(*), 0)
      FROM public.client_workout_assignments assignment
      WHERE assignment.contact_id = p_contact AND assignment.status <> 'cancelled'
        AND assignment.scheduled_date BETWEEN p_start AND p_end
    ),
    'meal_plan_adherence', (
      SELECT avg(coalesce(item.adherence_percent, CASE WHEN item.status IN ('completed', 'substituted') THEN 100 ELSE 0 END))
      FROM public.client_meal_plan_items item
      JOIN public.client_meal_plans plan ON plan.id = item.meal_plan_id AND plan.contact_id = p_contact
      WHERE item.contact_id = p_contact AND item.scheduled_date BETWEEN p_start AND p_end
        AND plan.status IN ('active', 'completed')
    ),
    'nutrition_logging', (
      SELECT 100.0 * count(*) / (p_end - p_start + 1)
      FROM (
        SELECT log.log_date FROM public.nutrition_logs log
        WHERE log.contact_id = p_contact AND log.log_date BETWEEN p_start AND p_end
        UNION
        SELECT item.log_date FROM public.nutrition_diary_items item
        WHERE item.contact_id = p_contact AND item.log_date BETWEEN p_start AND p_end
      ) AS recorded
    ),
    'weekly_checkins', (
      SELECT 100.0 * count(DISTINCT date_trunc('week', checkin.submitted_at AT TIME ZONE 'UTC')) /
        (1 + (date_trunc('week', p_end::timestamp)::date - date_trunc('week', p_start::timestamp)::date) / 7)
      FROM public.client_checkins checkin
      JOIN public.checkin_templates template ON template.id = checkin.template_id
      WHERE checkin.contact_id = p_contact AND template.cadence = 'weekly'
        AND checkin.status IN ('submitted', 'reviewed')
        AND checkin.submitted_at >= reference_day AND checkin.submitted_at < next_day AND checkin.submitted_at <= p_as_of
    ),
    'symptom_level', symptom_level,
    'roadmap_steps', (
      SELECT count(*) FROM public.contact_journey_steps step
      JOIN public.contact_journeys journey ON journey.id = step.journey_id
      WHERE journey.contact_id = p_contact AND journey.journey_key = 'assessment_first'
        AND step.status = 'completed' AND step.completed_at >= reference_day AND step.completed_at < next_day
        AND step.completed_at <= p_as_of
    ),
    'classes_attended', (
      SELECT count(*) FROM private.wave2_group_class_attendance
      WHERE contact_id = p_contact AND attended_on BETWEEN p_start AND p_end
    )
  ) || private.wave2_lifestyle_community(reference_day, least(next_day, p_as_of))
    || private.wave2_lifestyle_coach_replies(reference_day, least(next_day, p_as_of))
    INTO activity;

  RETURN jsonb_strip_nulls(current_values || activity);
END;
$$;

CREATE FUNCTION private.wave2_score_assessment(p_contact uuid, p_as_of timestamptz)
RETURNS TABLE(id uuid, completed_on date, starting_score numeric, previous_completed_on date)
LANGUAGE sql STABLE SET search_path = ''
AS $$
  WITH approved AS (
    SELECT workflow.id AS workflow_id, workflow.completed_at AS workflow_completed_at,
      version.id AS version_id, version.released_at, version.version,
      (version.approved_snapshot->>'score')::numeric AS starting_score
    FROM public.workflow_records workflow
    JOIN public.vitality_reports report ON report.workflow_id = workflow.id AND report.contact_id = p_contact
    JOIN private.vitality_roadmap_versions version ON version.report_id = report.id
      AND version.contact_id = p_contact AND version.source_workflow_id = workflow.id
    WHERE workflow.contact_id = p_contact AND workflow.workflow_type = 'vitality_assessment'
      AND (workflow.user_id IS NULL OR workflow.user_id = (SELECT auth.uid()))
      AND workflow.status = 'completed' AND workflow.completed_at <= p_as_of
      AND report.status = 'sent' AND report.approved_at IS NOT NULL AND report.sent_at <= p_as_of
      AND version.state = 'released' AND version.released_at <= p_as_of
      AND jsonb_typeof(version.approved_snapshot->'score') = 'number'
      AND version.approved_snapshot->'score' BETWEEN '0'::jsonb AND '100'::jsonb
  ), initial AS (
    SELECT DISTINCT ON (workflow_id) workflow_id AS id, workflow_completed_at AS completed_at, starting_score
    FROM approved
    WHERE NOT EXISTS (
      SELECT 1 FROM private.wave2_score_reassessments retake WHERE retake.roadmap_version_id = approved.version_id
    )
    ORDER BY workflow_id, released_at DESC, version DESC, version_id
  ), issued AS (
    SELECT * FROM initial
    UNION ALL
    SELECT approved.version_id, retake.completed_at, approved.starting_score
    FROM approved JOIN private.wave2_score_reassessments retake ON retake.roadmap_version_id = approved.version_id
    WHERE retake.completed_at > approved.workflow_completed_at AND retake.completed_at <= approved.released_at
  )
  SELECT id, (completed_at AT TIME ZONE 'UTC')::date, starting_score,
    lead((completed_at AT TIME ZONE 'UTC')::date) OVER (ORDER BY completed_at DESC, id)
  FROM issued ORDER BY completed_at DESC, id LIMIT 1;
$$;

CREATE FUNCTION private.wave2_calculate_score_movement(subject uuid, evaluated_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  today date := (evaluated_at AT TIME ZONE 'UTC')::date;
  cfg private.wave2_score_configurations;
  assessment record;
  previous private.wave2_score_daily;
  baseline jsonb;
  updates jsonb;
  prior_points jsonb := '{}'::jsonb;
  points jsonb;
  factor_rows jsonb;
  change_for_factors numeric;
  total_points numeric;
  pace numeric;
  base_score numeric;
  previous_score numeric;
  projected_score numeric;
  bounded_score numeric;
  old_lower numeric;
  old_upper numeric;
  recalibrated boolean;
  configuration_changed boolean;
  result jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('wave2-score:' || subject::text, 0));
  SELECT configuration.* INTO cfg
    FROM private.wave2_score_activation active
    JOIN private.wave2_score_configurations configuration ON configuration.version = active.config_version
    WHERE active.singleton;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'unavailable'); END IF;
  SELECT * INTO assessment FROM private.wave2_score_assessment(subject, evaluated_at);
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'awaiting_assessment', 'placeholder', cfg.placeholder, 'config_version', cfg.version);
  END IF;

  base_score := greatest(cfg.score_floor, least(cfg.score_ceiling, assessment.starting_score));
  SELECT * INTO previous FROM private.wave2_score_daily day_record
  WHERE day_record.contact_id = subject AND (day_record.day < today OR
    (day_record.day = today AND (day_record.assessment_id <> assessment.id OR day_record.config_version <> cfg.version)))
  ORDER BY day_record.day DESC, day_record.config_version = cfg.version DESC, day_record.assessment_id DESC
  LIMIT 1;

  recalibrated := previous.assessment_id IS NOT NULL AND previous.assessment_id <> assessment.id;
  configuration_changed := previous.config_version IS NOT NULL AND previous.config_version <> cfg.version;
  previous_score := coalesce(previous.score, base_score);
  IF NOT recalibrated AND NOT configuration_changed THEN
    prior_points := coalesce(previous.points, '{}'::jsonb);
  END IF;

  SELECT observations INTO baseline FROM private.wave2_score_baselines
    WHERE contact_id = subject AND assessment_id = assessment.id AND config_version = cfg.version;
  IF NOT FOUND THEN
    baseline := private.wave2_score_inputs(subject, cfg.version,
      assessment.completed_on - cfg.lookback_days, assessment.completed_on - 1, evaluated_at);
  END IF;

  updates := private.wave2_score_inputs(subject, cfg.version,
    greatest(assessment.completed_on, today - cfg.lookback_days + 1), today, evaluated_at);
  IF assessment.previous_completed_on IS NOT NULL THEN
    updates := updates || jsonb_build_object('on_schedule_reassessment',
      (assessment.completed_on <= assessment.previous_completed_on + cfg.reassessment_days)::integer);
    baseline := jsonb_build_object('on_schedule_reassessment', 0) || baseline;
  END IF;

  -- The first present input for a factor becomes its own baseline when no
  -- pre-assessment instrument reading exists. Missing inputs never redistribute weight.
  baseline := updates || baseline;
  INSERT INTO private.wave2_score_baselines(contact_id, assessment_id, config_version, observations)
    VALUES (subject, assessment.id, cfg.version, baseline)
    ON CONFLICT (contact_id, assessment_id, config_version)
    DO UPDATE SET observations = excluded.observations;

  pace := least(1, (today - assessment.completed_on)::numeric / cfg.blend_days);
  WITH configured AS (
    SELECT factor.*,
      sum(factor.weight) OVER (PARTITION BY factor.category) AS category_weight,
      (baseline->>factor.factor_key)::numeric AS initial,
      (updates->>factor.factor_key)::numeric AS value,
      CASE factor.category
        WHEN 'behavior' THEN cfg.behavior_start + pace * (cfg.behavior_end - cfg.behavior_start)
        WHEN 'outcome' THEN cfg.outcome_start + pace * (cfg.outcome_end - cfg.outcome_start)
        ELSE cfg.milestone_start + pace * (cfg.milestone_end - cfg.milestone_start)
      END AS share
    FROM private.wave2_score_factors factor WHERE factor.config_version = cfg.version
  ), compared AS (
    SELECT configured.*, CASE direction
      WHEN 'higher' THEN value - initial
      WHEN 'lower' THEN initial - value
      WHEN 'own_target' THEN abs(initial - goal.target_value) - abs(value - goal.target_value)
    END AS improvement
    FROM configured
    LEFT JOIN LATERAL (
      SELECT target_value FROM public.client_goals goal
      WHERE configured.direction = 'own_target' AND goal.contact_id = subject
        AND goal.scope = 'individual' AND goal.goal_key = configured.factor_key
        AND goal.status IN ('active', 'completed') AND goal.target_unit = configured.unit
        AND goal.target_value BETWEEN -100000000 AND 100000000
      ORDER BY goal.status = 'active' DESC, goal.created_at DESC, goal.id LIMIT 1
    ) goal ON true
  ), scored AS (
    SELECT compared.*,
      CASE WHEN weight > 0 AND improvement IS NOT NULL AND NOT recalibrated
        THEN round(cfg.movement_points * share * weight / category_weight *
          greatest(-1, least(1, improvement / full_change)), 2)
        ELSE 0::numeric END AS contribution
    FROM compared
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'key', factor_key, 'label', label, 'group', category, 'unit', unit,
      'baseline', CASE WHEN category = 'outcome' OR initial IS NOT NULL THEN round(initial, 2) END,
      'current', round(value, 2), 'points', contribution,
      'change_points', CASE WHEN recalibrated OR configuration_changed THEN 0
        ELSE contribution - coalesce((prior_points->>factor_key)::numeric, 0) END,
      'status', CASE WHEN weight = 0 THEN 'disabled' WHEN improvement IS NULL THEN 'missing' ELSE 'included' END
    ) ORDER BY array_position(ARRAY['behavior', 'outcome', 'milestone'], category), abs(contribution) DESC, label), '[]'::jsonb),
    coalesce(jsonb_object_agg(factor_key, contribution), '{}'::jsonb),
    coalesce(sum(contribution), 0),
    CASE WHEN recalibrated OR configuration_changed THEN 0
      ELSE coalesce(sum(contribution - coalesce((prior_points->>factor_key)::numeric, 0)), 0) END
    INTO factor_rows, points, total_points, change_for_factors FROM scored;

  projected_score := greatest(cfg.score_floor, least(cfg.score_ceiling, base_score + total_points));
  IF recalibrated THEN
    bounded_score := base_score;
  ELSE
    -- Compare with every retained daily score in the trailing seven days. A
    -- refresh or a sequence of small edits cannot compound the allowed move.
    SELECT max(score - cfg.weekly_cap), min(score + cfg.weekly_cap) INTO old_lower, old_upper
    FROM private.wave2_score_daily daily WHERE daily.contact_id = subject
      AND daily.assessment_id = assessment.id AND daily.config_version = cfg.version
      AND daily.day >= today - 7 AND daily.day < today;
    old_lower := coalesce(old_lower, previous_score - cfg.weekly_cap);
    old_upper := coalesce(old_upper, previous_score + cfg.weekly_cap);
    bounded_score := round(greatest(cfg.score_floor, least(cfg.score_ceiling,
      greatest(old_lower, least(old_upper, projected_score)))), 2);
  END IF;

  result := jsonb_build_object(
    'status', 'ready', 'placeholder', cfg.placeholder, 'config_version', cfg.version, 'as_of', today,
    'baseline_date', assessment.completed_on, 'baseline_score', assessment.starting_score,
    'score', bounded_score, 'previous_score', previous_score, 'moved', bounded_score - previous_score,
    'recalibrated', recalibrated, 'configuration_changed', configuration_changed,
    'reassessment_due_on', assessment.completed_on + cfg.reassessment_days,
    'adjustment', bounded_score - previous_score - change_for_factors, 'factors', factor_rows
  );

  INSERT INTO private.wave2_score_daily(contact_id, assessment_id, config_version, day, score, points)
    VALUES (subject, assessment.id, cfg.version, today, bounded_score, points)
    ON CONFLICT (contact_id, day, config_version, assessment_id)
    DO UPDATE SET score = excluded.score, points = excluded.points;
  RETURN result;
END;
$$;

CREATE FUNCTION public.get_my_wave2_score_movement()
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  SELECT private.wave2_calculate_score_movement(private.wave2_my_client_contact(), statement_timestamp());
$$;

REVOKE ALL ON FUNCTION private.wave2_calculate_score_movement(uuid, timestamptz), private.wave2_score_inputs(uuid, text, date, date, timestamptz),
  private.wave2_score_assessment(uuid, timestamptz), public.get_my_wave2_score_movement()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_wave2_score_movement() TO authenticated;

INSERT INTO private.wave2_score_configurations VALUES
  ('placeholder-20261210', true, 28, 90, 84, 0, 100, 4, 12, .70, .40, .20, .50, .10, .10, 7, 8);

-- These are test weights, ranges and directions. A zero keeps the candidate
-- visible in configuration without using it to move the member's preview.
INSERT INTO private.wave2_score_factors VALUES
  ('placeholder-20261210', 'habit_completion', 'Habit completion', '%', 'behavior', 'activity', 'higher', 20, 40),
  ('placeholder-20261210', 'daily_task_completion', 'Daily-task completion', '%', 'behavior', 'activity', 'higher', 10, 50),
  ('placeholder-20261210', 'workout_completion', 'Assigned workouts', '%', 'behavior', 'activity', 'higher', 15, 50),
  ('placeholder-20261210', 'meal_plan_adherence', 'Meal-plan adherence', '%', 'behavior', 'activity', 'higher', 15, 40),
  ('placeholder-20261210', 'nutrition_logging', 'Nutrition logging', '%', 'behavior', 'activity', 'higher', 10, 40),
  ('placeholder-20261210', 'sleep_target_nights', 'Nights in the sleep range', '%', 'behavior', 'activity', 'higher', 20, 40),
  ('placeholder-20261210', 'weekly_checkins', 'Weekly check-ins', '%', 'behavior', 'activity', 'higher', 10, 50),
  ('placeholder-20261210', 'classes_attended', 'Group class attendance', 'classes', 'behavior', 'activity', 'higher', 0, 4),
  ('placeholder-20261210', 'community_posts', 'Community posts', 'posts', 'behavior', 'activity', 'higher', 0, 4),
  ('placeholder-20261210', 'community_replies', 'Community replies', 'replies', 'behavior', 'activity', 'higher', 0, 6),
  ('placeholder-20261210', 'peer_connections', 'Member connections', 'connections', 'behavior', 'activity', 'higher', 0, 2),
  ('placeholder-20261210', 'coach_reply_minutes', 'Coach reply time', 'min', 'behavior', 'activity', 'lower', 0, 30),
  ('placeholder-20261210', 'weight', 'Weight trend', 'lb', 'outcome', 'progress', 'own_target', 20, 6),
  ('placeholder-20261210', 'bmi', 'BMI trend', 'kg/m²', 'outcome', 'progress', 'own_target', 10, 2),
  ('placeholder-20261210', 'blood_pressure_systolic', 'Systolic blood pressure', 'mmHg', 'outcome', 'progress', 'own_target', 10, 10),
  ('placeholder-20261210', 'blood_pressure_diastolic', 'Diastolic blood pressure', 'mmHg', 'outcome', 'progress', 'own_target', 10, 10),
  ('placeholder-20261210', 'waist_circumference', 'Waist circumference', 'in', 'outcome', 'progress', 'own_target', 10, 2),
  ('placeholder-20261210', 'body_fat_percent', 'Body fat', '%', 'outcome', 'progress', 'own_target', 10, 5),
  ('placeholder-20261210', 'lean_body_mass', 'Lean body mass', 'lb', 'outcome', 'progress', 'own_target', 10, 6),
  ('placeholder-20261210', 'symptom_level', 'Recorded symptom severity', '1–5', 'outcome', 'activity', 'lower', 20, 2),
  ('placeholder-20261210', 'steps', 'Daily steps', 'steps', 'behavior', 'progress', 'own_target', 0, 2000),
  ('placeholder-20261210', 'active_minutes', 'Daily activity', 'min', 'behavior', 'progress', 'own_target', 0, 20),
  ('placeholder-20261210', 'workouts', 'Workout sessions', 'sessions', 'behavior', 'progress', 'own_target', 0, 2),
  ('placeholder-20261210', 'sleep_duration', 'Sleep duration', 'hours', 'behavior', 'progress', 'own_target', 0, 1),
  ('placeholder-20261210', 'sleep_awake_minutes', 'Awake sleep stage', 'min', 'outcome', 'progress', 'own_target', 0, 30),
  ('placeholder-20261210', 'sleep_light_minutes', 'Light sleep stage', 'min', 'outcome', 'progress', 'own_target', 0, 30),
  ('placeholder-20261210', 'sleep_deep_minutes', 'Deep sleep stage', 'min', 'outcome', 'progress', 'own_target', 0, 30),
  ('placeholder-20261210', 'sleep_rem_minutes', 'REM sleep stage', 'min', 'outcome', 'progress', 'own_target', 0, 30),
  ('placeholder-20261210', 'resting_heart_rate', 'Resting pulse', 'bpm', 'outcome', 'progress', 'own_target', 0, 10),
  ('placeholder-20261210', 'heart_rate', 'Heart rate', 'bpm', 'outcome', 'progress', 'own_target', 0, 10),
  ('placeholder-20261210', 'heart_rate_variability_sdnn', 'Heart-rate variability (SDNN)', 'ms', 'outcome', 'progress', 'own_target', 0, 10),
  ('placeholder-20261210', 'heart_rate_variability_rmssd', 'Heart-rate variability (RMSSD)', 'ms', 'outcome', 'progress', 'own_target', 0, 10),
  ('placeholder-20261210', 'oxygen_saturation', 'Blood oxygen', '%', 'outcome', 'progress', 'own_target', 0, 2),
  ('placeholder-20261210', 'respiratory_rate', 'Respiratory rate', 'breaths/min', 'outcome', 'progress', 'own_target', 0, 3),
  ('placeholder-20261210', 'skin_temperature_c', 'Skin temperature', '°C', 'outcome', 'progress', 'own_target', 0, .5),
  ('placeholder-20261210', 'skin_temperature_delta_c', 'Skin temperature change', '°C', 'outcome', 'progress', 'own_target', 0, .5),
  ('placeholder-20261210', 'workout_heart_rate', 'Workout heart rate', 'bpm', 'outcome', 'progress', 'own_target', 0, 15),
  ('placeholder-20261210', 'roadmap_steps', 'Roadmap steps completed', 'steps', 'milestone', 'activity', 'higher', 80, 3),
  ('placeholder-20261210', 'on_schedule_reassessment', 'On-schedule reassessment', '', 'milestone', 'activity', 'higher', 20, 1);

INSERT INTO private.wave2_score_activation(config_version) VALUES ('placeholder-20261210');

COMMIT;
