-- No prompt or external provider. Only the authenticated member's own facts.
BEGIN;
CREATE FUNCTION public.get_my_advisor_plans()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  today date := (now() AT TIME ZONE 'America/Chicago')::date;
  fitness jsonb;
  diary jsonb;
  workouts jsonb;
  nutrition jsonb;
BEGIN
  IF auth.uid() IS NULL OR private.my_ai_coach_knowledge_available() IS NOT TRUE THEN
    RAISE insufficient_privilege;
  END IF;

  fitness := public.get_my_client_workouts(today);
  IF fitness->'available' = 'true'::jsonb THEN
    SELECT jsonb_agg(jsonb_build_object(
      'title', plan->>'title', 'starts_on', plan->>'starts_on',
      'total', sessions.total, 'completed', sessions.completed
    ) ORDER BY position) INTO workouts
    FROM jsonb_array_elements(fitness->'plans') WITH ORDINALITY AS p(plan, position)
    CROSS JOIN LATERAL (
      SELECT count(*) AS total, count(*) FILTER (WHERE item->>'status' = 'completed') AS completed
      FROM jsonb_array_elements(fitness->'workouts') AS w(item)
      WHERE item->>'plan_id' = plan->>'id'
    ) AS sessions
    WHERE plan->'personalized' = 'true'::jsonb;
  END IF;

  BEGIN
    diary := public.get_my_client_nutrition(today);
  EXCEPTION WHEN insufficient_privilege THEN
    diary := NULL;
  END;
  IF diary->'plan'->'personalized' = 'true'::jsonb THEN
    SELECT jsonb_build_object(
      'title', diary->'plan'->>'title', 'notes', diary->'plan'->>'notes',
      'targets', coalesce(jsonb_object_agg(goal->>'nutrient_key', goal->'target'), '{}'::jsonb)
    ) INTO nutrition
    FROM jsonb_array_elements(diary->'day'->'targets') AS t(goal)
    WHERE goal->>'source' = 'coach' AND jsonb_typeof(goal->'target') = 'number'
      AND goal->>'nutrient_key' IN ('energy_kcal','protein_g','carbohydrate_g','fat_g');
  END IF;
  RETURN jsonb_build_object('workouts', coalesce(workouts, '[]'::jsonb), 'nutrition', nutrition);
END;
$$;
REVOKE ALL ON FUNCTION public.get_my_advisor_plans() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_advisor_plans() TO authenticated;
COMMIT;
