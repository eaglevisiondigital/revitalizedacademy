-- Requires the existing Track 3 diary, dashboard consent gate, Meals access
-- helpers and 20261216001621_nutrition_target_sources.sql.
BEGIN;

-- No direct client grant. Each entry point must independently bind the client
-- to a verified caller before invoking this factual summary.
CREATE FUNCTION private.nutrition_diary_signals(p_contact_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH calendar AS (
    SELECT (now() AT TIME ZONE 'America/Chicago')::date AS today
  ), entries AS MATERIALIZED (
    SELECT d.log_date, d.meal_slot, d.nutrient_snapshot AS snapshot
    FROM public.nutrition_diary_items d CROSS JOIN calendar c
    WHERE d.contact_id = p_contact_id AND d.log_date BETWEEN c.today - 7 AND c.today - 1
  ), goals AS (
    SELECT t.nutrient_key, t.source,
      CASE WHEN t.minimum_value > 0 THEN t.minimum_value ELSE t.target_value END AS goal,
      CASE WHEN t.minimum_value > 0 THEN 'minimum' ELSE 'target' END AS goal_type
    FROM private.effective_nutrient_targets_for_contact(p_contact_id) t
    WHERE t.nutrient_key IN ('protein_g','water_g')
      AND t.source IN ('coach','program','member','system')
      AND t.unit = 'g'
  ), measurements AS (
    SELECT e.log_date, g.nutrient_key,
      CASE WHEN jsonb_typeof(e.snapshot -> g.nutrient_key) = 'number'
        THEN (e.snapshot ->> g.nutrient_key)::numeric END AS amount
    FROM entries e CROSS JOIN goals g
    -- A plain water log neither supplies nor invalidates a protein measurement.
    WHERE (g.nutrient_key = 'protein_g' AND e.meal_slot = 'water'
      AND jsonb_typeof(e.snapshot -> 'water_g') = 'number'
      AND e.snapshot = jsonb_build_object('water_g', e.snapshot -> 'water_g')) IS NOT TRUE
  ), complete_days AS (
    SELECT m.nutrient_key, m.log_date, sum(m.amount) AS total
    FROM measurements m
    GROUP BY m.nutrient_key, m.log_date
    HAVING count(m.amount) = count(*) AND min(m.amount) >= 0
  ), summary AS (
    SELECT g.nutrient_key, g.source, g.goal, g.goal_type,
      count(d.log_date) AS measured_days,
      count(*) FILTER (WHERE d.total < g.goal) AS below_days,
      coalesce(jsonb_agg(jsonb_build_object('date',d.log_date,'amount',d.total)
        ORDER BY d.log_date) FILTER (WHERE d.log_date IS NOT NULL),'[]'::jsonb) AS days
    FROM goals g LEFT JOIN complete_days d ON d.nutrient_key = g.nutrient_key
    WHERE g.goal > 0 AND g.goal < 'Infinity'::numeric
    GROUP BY g.nutrient_key, g.source, g.goal, g.goal_type
  )
  SELECT jsonb_build_object(
    'start_date', c.today - 7, 'end_date', c.today - 1,
    'logged_days', (SELECT count(DISTINCT e.log_date) FROM entries e),
    'nutrients', coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.nutrient_key) FROM summary s), '[]'::jsonb)
  ) FROM calendar c;
$$;
REVOKE ALL ON FUNCTION private.nutrition_diary_signals(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Keep health readings out of the CRM task queue, task history and activities.
CREATE FUNCTION public.coach_work_nutrition_signals()
RETURNS TABLE(contact_id uuid, first_name text, last_name text, signals jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF ((SELECT auth.uid()) IS NOT NULL AND private.active_staff_session()
    AND private.staff_has_permission(auth.uid(),'crm.view')
    AND private.staff_has_permission(auth.uid(),'coaching.view')
    AND private.staff_has_permission(auth.uid(),'health.private.view')) IS NOT TRUE THEN
    RAISE EXCEPTION 'Private coaching access required' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH eligible AS MATERIALIZED (
    SELECT c.id, c.first_name::text AS first_name, c.last_name::text AS last_name
    FROM public.client_access a JOIN public.contacts c ON c.id = a.contact_id
    WHERE a.status = 'active'
      AND private.client_surface_staff_access(c.id) IS TRUE
      AND private.coaching_member_entitled(c.id) IS TRUE
      AND EXISTS (
        SELECT 1 FROM public.nutrition_diary_items d WHERE d.contact_id = c.id
          AND d.log_date BETWEEN (now() AT TIME ZONE 'America/Chicago')::date - 7
            AND (now() AT TIME ZONE 'America/Chicago')::date - 1
      )
    GROUP BY c.id, c.first_name, c.last_name
  ), summaries AS MATERIALIZED (
    SELECT e.*, private.nutrition_diary_signals(e.id) AS evidence FROM eligible e
  )
  SELECT s.id, s.first_name, s.last_name, s.evidence
  FROM summaries s
  WHERE EXISTS (
    SELECT 1 FROM jsonb_array_elements(s.evidence -> 'nutrients') n WHERE (n ->> 'below_days')::int > 0
  )
  ORDER BY s.last_name, s.first_name, s.id;
END;
$$;
REVOKE ALL ON FUNCTION public.coach_work_nutrition_signals() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.coach_work_nutrition_signals() TO authenticated;

COMMIT;
