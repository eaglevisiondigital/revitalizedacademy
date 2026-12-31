-- Run on the disposable import rehearsal with psql -X -v ON_ERROR_STOP=1.
-- Source releases and USDA links are in docs/engineering/nutrition/usda-sources.md.
-- Validate both the original FDC measurement and the mapped 100 g panel.
BEGIN READ ONLY;
DO $$
DECLARE
  mismatch integer[];
BEGIN
  WITH expected(fdc_id, kind, description, kcal_id, kcal, nutrient_id, nutrient_key, amount, barcode) AS (
    VALUES
      (1750340, 'Foundation', 'Apples, fuji, with skin, raw', 2048, 58.20306, 1079, 'fiber_g', 2.075, null),
      (2346393, 'Foundation', 'Nuts, almonds, whole, raw', 2048, 583.597022, 1090, 'magnesium_mg', 257.6, null),
      (747447, 'Foundation', 'Broccoli, raw', 1008, 31, 1162, 'vitamin_c_mg', 91.3, null),
      (2684441, 'Foundation', 'Fish, salmon, Atlantic, farm raised, raw', 2048, 203.10632, 1272, 'omega3_dha_g', 0.585, null),
      (173944, 'SR Legacy', 'Bananas, raw', 1008, 89, 1092, 'potassium_mg', 358, null),
      (174924, 'SR Legacy', 'Bread, white, commercially prepared (includes soft bread crumbs)', 1008, 266, 1093, 'sodium_mg', 490, null),
      (171705, 'SR Legacy', 'Avocados, raw, all commercial varieties', 1008, 160, 1004, 'fat_g', 14.66, null),
      (172421, 'SR Legacy', 'Lentils, mature seeds, cooked, boiled, without salt', 1008, 116, 1003, 'protein_g', 9.02, null),
      (454004, 'Branded', 'APPLE', 1008, 52, 2000, 'sugars_g', 10.39, '867824000001'),
      (750854, 'Branded', 'Tuttorosso Green Italian Diced Tomatoes No Salt Added 14.5oz', 1008, 33, 1093, 'sodium_mg', 12, '00072940755050')
  )
  SELECT array_agg(e.fdc_id) INTO mismatch
  FROM expected e LEFT JOIN private.usda_foods f USING (fdc_id)
  WHERE (f.name = e.description AND f.source_data_type = e.kind
    AND f.barcode IS NOT DISTINCT FROM e.barcode
    AND f.nutrition @> jsonb_build_object('energy_kcal',e.kcal,e.nutrient_key,e.amount)
    AND f.source_metadata @> jsonb_build_object(
      'provider','usda_fdc','basis_grams',100,'fdc_id',e.fdc_id,
      'mapping_version', CASE WHEN e.fdc_id=750854 THEN 3 ELSE 2 END,
      'nutrients',jsonb_build_array(
        jsonb_build_object('id',e.kcal_id,'amount',e.kcal),
        jsonb_build_object('id',e.nutrient_id,'amount',e.amount)))
    AND f.source_metadata->>'archive_sha256' ~ '^[a-f0-9]{64}$') IS NOT TRUE;

  IF mismatch IS NOT NULL THEN
    RAISE EXCEPTION 'USDA source mismatch for FDC IDs %', mismatch;
  END IF;
  IF NOT EXISTS (
    SELECT FROM private.usda_foods
    WHERE fdc_id = 750854 AND NOT nutrition ? 'protein_g'
      AND nutrition @> '{"vitamin_d_ug":0}'
      AND source_metadata @> '{"nutrients":[{"id":1110,"amount":0}]}'
      AND source_portions @> '[{"id":"label-serving","amount":1,"gram_weight":121}]'
      AND (nutrition->>'energy_kcal')::numeric * 121 / 100 = 39.93
  ) THEN RAISE EXCEPTION 'Expected a 121 g serving with measured zero vitamin D and no reported protein'; END IF;
  RAISE NOTICE 'Ten USDA source, barcode, panel and serving checks passed';
END;
$$;
ROLLBACK;
