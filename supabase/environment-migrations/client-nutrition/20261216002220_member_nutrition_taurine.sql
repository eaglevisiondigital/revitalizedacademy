-- USDA nutrient.csv ID 1234 is taurine in grams. Keep existing catalog
-- choices intact, including any visibility, target and active-state overrides.
BEGIN;

INSERT INTO public.nutrition_nutrient_catalog
  (nutrient_key, name, category, unit, default_visible, sort_order, metadata)
VALUES ('taurine_g', 'Taurine', 'amino_acids', 'g', false, 102, '{"usda_nutrient_id":1234}'::jsonb)
ON CONFLICT (nutrient_key) DO NOTHING;

DO $$
BEGIN
  IF EXISTS (
    SELECT FROM public.nutrition_nutrient_catalog
    WHERE nutrient_key='taurine_g' AND unit <> 'g'
  ) THEN
    RAISE EXCEPTION 'Review the existing taurine unit before enabling USDA gram amounts';
  END IF;
END;
$$;

COMMIT;
