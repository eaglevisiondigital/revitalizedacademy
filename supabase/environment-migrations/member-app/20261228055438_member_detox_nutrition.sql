-- The general trends API uses a different enrollment gate. Match the diary
-- subject for the marker page, including eligible migrated memberships.
BEGIN;

CREATE FUNCTION private.get_my_detox_nutrition(p_end_date date, p_days integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  subject uuid := (SELECT contact_id FROM private.bowel_member());
BEGIN
  IF actor IS NULL OR subject IS NULL THEN RAISE insufficient_privilege; END IF;
  IF p_end_date IS NULL OR p_end_date NOT BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
     OR p_days IS NULL OR p_days NOT BETWEEN 1 AND 366 THEN
    RAISE invalid_parameter_value;
  END IF;

  -- Use only the caller's own snapshots. A missing value stays absent, and
  -- a real zero survives aggregation. Never return food, note or profile data.
  RETURN (
    WITH measured AS (
      SELECT d.log_date, k.key, sum((d.nutrient_snapshot ->> k.key)::numeric) AS amount
      FROM public.nutrition_diary_items d
      CROSS JOIN (VALUES ('water_g'),('fiber_g'),('protein_g'),('energy_kcal')) AS k(key)
      WHERE d.contact_id = subject AND d.created_by = actor
        AND d.log_date BETWEEN p_end_date - (p_days - 1) AND p_end_date
        AND jsonb_typeof(d.nutrient_snapshot -> k.key) = 'number'
        AND (d.nutrient_snapshot -> k.key) >= '0'::jsonb
      GROUP BY d.log_date, k.key
    ), days AS (
      SELECT log_date AS date, jsonb_object_agg(key, amount) AS totals
      FROM measured GROUP BY log_date
    )
    SELECT coalesce(jsonb_agg(days ORDER BY days.date), '[]'::jsonb) FROM days
  );
END;
$$;

CREATE FUNCTION public.get_my_detox_nutrition(p_end_date date, p_days integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
  RETURN private.get_my_detox_nutrition(p_end_date, p_days);
REVOKE ALL ON FUNCTION private.get_my_detox_nutrition(date,integer),
  public.get_my_detox_nutrition(date,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.get_my_detox_nutrition(date,integer),
  public.get_my_detox_nutrition(date,integer) TO authenticated;

COMMIT;
