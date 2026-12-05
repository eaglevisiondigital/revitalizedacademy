BEGIN;

-- Retain the catalog's current serving basis and accept the legacy macro key
-- spellings on verified rows. Unverified rows can be logged without nutrients.
CREATE FUNCTION private.client_food_verified_nutrition(p_nutrition jsonb, p_verified boolean)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT coalesce(jsonb_object_agg(nutrient_key, value ORDER BY is_canonical), '{}'::jsonb)
  FROM (
    SELECT CASE key
      WHEN 'calories' THEN 'energy_kcal'
      WHEN 'carbs_g' THEN 'carbohydrate_g'
      WHEN 'sugar_g' THEN 'sugars_g'
      ELSE key END AS nutrient_key,
      value, key NOT IN ('calories', 'carbs_g', 'sugar_g') AS is_canonical
    FROM jsonb_each(CASE WHEN p_verified AND jsonb_typeof(p_nutrition) = 'object'
      THEN p_nutrition ELSE '{}'::jsonb END)
    WHERE jsonb_typeof(value) = 'number'
  ) AS nutrients;
$$;

CREATE FUNCTION private.client_food_lookup_payload(p_food public.food_catalog)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'id', p_food.id, 'name', p_food.name, 'brand', p_food.brand, 'category', p_food.category,
    'serving_size', p_food.serving_size, 'serving_unit', p_food.serving_unit,
    'grams_per_serving', p_food.grams_per_serving, 'nutrition', verified.nutrition,
    'nutrition_available', verified.nutrition <> '{}'::jsonb
  )
  FROM (SELECT private.client_food_verified_nutrition(p_food.nutrition, p_food.source_verified) AS nutrition) AS verified;
$$;

-- Store no new mappings. Index only valid, already recorded GTINs, so the
-- native scanner's zero-padded EAN/UPC representations resolve consistently.
CREATE FUNCTION private.client_food_gtin(p_barcode text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  WITH cleaned AS (SELECT regexp_replace(p_barcode, '[[:space:]-]', '', 'g') AS code),
  gtin AS (
    SELECT lpad(code, 14, '0') AS code
    FROM cleaned
    WHERE length(code) IN (8, 12, 13, 14) AND code ~ '^[0-9]+$' AND code ~ '[1-9]'
  )
  SELECT code FROM gtin
  WHERE CASE WHEN code ~ '^[0-9]{14}$' THEN (
    SELECT sum(substr(code, position, 1)::integer * CASE WHEN position % 2 = 1 THEN 3 ELSE 1 END)
    FROM generate_series(1, 14) AS digits(position)
  ) % 10 = 0 ELSE false END;
$$;

CREATE INDEX food_catalog_client_gtin_idx ON public.food_catalog (private.client_food_gtin(barcode))
  WHERE active AND barcode IS NOT NULL;

CREATE INDEX recipe_ingredients_client_food_idx ON public.recipe_ingredients (food_id)
  WHERE food_id IS NOT NULL;

CREATE FUNCTION public.search_my_nutrition_foods(p_query text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  query text;
BEGIN
  PERFORM private.client_nutrition_membership();
  IF length(coalesce(p_query, '')) > 100 THEN
    RAISE EXCEPTION 'Food search is limited to 100 characters' USING ERRCODE = '22023';
  END IF;
  query := btrim(regexp_replace(lower(coalesce(p_query, '')), '[^[:alnum:]]+', ' ', 'g'));
  IF length(query) < 2 THEN RETURN '[]'::jsonb; END IF;

  RETURN (
    SELECT coalesce(jsonb_agg(private.client_food_lookup_payload(result.food)
      ORDER BY result.rank, result.name, result.id), '[]'::jsonb)
    FROM (
      SELECT food, food.name, food.id,
        CASE WHEN terms.name = query THEN 0 WHEN starts_with(terms.name, query) THEN 1 ELSE 2 END AS rank
      FROM public.food_catalog AS food
      JOIN public.nutrition_methodologies AS methodology ON methodology.id = food.methodology_id
      CROSS JOIN LATERAL (SELECT
        btrim(regexp_replace(lower(food.name), '[^[:alnum:]]+', ' ', 'g')) AS name,
        regexp_replace(lower(concat_ws(' ', food.name, food.brand, food.category)), '[^[:alnum:]]+', ' ', 'g') AS text
      ) AS terms
      WHERE food.active AND methodology.status = 'published'
        AND (
          NOT EXISTS (
            SELECT 1 FROM unnest(string_to_array(query, ' ')) AS words(word)
            WHERE strpos(terms.text, word) = 0
          ) OR EXISTS (
            SELECT 1
            FROM public.recipe_ingredients AS ingredient
            JOIN public.recipes AS recipe ON recipe.id = ingredient.recipe_id
            JOIN public.nutrition_methodologies AS recipe_methodology ON recipe_methodology.id = recipe.methodology_id
            WHERE ingredient.food_id = food.id AND recipe.status = 'published' AND recipe_methodology.status = 'published'
              AND NOT EXISTS (
                SELECT 1 FROM unnest(string_to_array(query, ' ')) AS words(word)
                WHERE strpos(terms.text || ' ' || regexp_replace(lower(ingredient.ingredient), '[^[:alnum:]]+', ' ', 'g'), word) = 0
              )
          )
        )
      ORDER BY rank, food.name, food.id
      LIMIT 25
    ) AS result
  );
END;
$$;

CREATE FUNCTION public.lookup_my_nutrition_barcode(p_barcode text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  requested_gtin text;
BEGIN
  PERFORM private.client_nutrition_membership();
  IF length(coalesce(p_barcode, '')) <= 64 THEN
    requested_gtin := private.client_food_gtin(p_barcode);
  END IF;
  IF requested_gtin IS NULL THEN
    RAISE EXCEPTION 'Enter a valid UPC or EAN barcode' USING ERRCODE = '22023';
  END IF;

  -- A code assigned to more than one visible food is ambiguous. Let the
  -- member choose via search, rather than picking an arbitrary product.
  RETURN (
    SELECT CASE WHEN count(*) = 1 THEN jsonb_agg(private.client_food_lookup_payload(eligible.food))->0 END
    FROM (
      SELECT food
      FROM public.food_catalog AS food
      JOIN public.nutrition_methodologies AS methodology ON methodology.id = food.methodology_id
      WHERE food.active AND methodology.status = 'published' AND food.barcode IS NOT NULL
        AND private.client_food_gtin(food.barcode) = requested_gtin
      LIMIT 2
    ) AS eligible
  );
END;
$$;

CREATE OR REPLACE FUNCTION private.client_nutrition_sources()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'foods', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', food.id, 'name', food.name, 'brand', food.brand, 'category', food.category,
        'serving_size', food.serving_size, 'serving_unit', food.serving_unit,
        'grams_per_serving', food.grams_per_serving,
        'nutrition_available', private.client_food_verified_nutrition(food.nutrition, food.source_verified) <> '{}'::jsonb
      ) ORDER BY food.name, food.id)
      FROM public.food_catalog AS food
      JOIN public.nutrition_methodologies AS methodology ON methodology.id = food.methodology_id
      WHERE food.active AND methodology.status = 'published'
    ), '[]'::jsonb),
    'recipes', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', recipe.id, 'title', recipe.title) ORDER BY recipe.title, recipe.id)
      FROM public.recipes AS recipe
      JOIN public.nutrition_methodologies AS methodology ON methodology.id = recipe.methodology_id
      WHERE recipe.status = 'published' AND methodology.status = 'published'
    ), '[]'::jsonb)
  );
$$;

CREATE FUNCTION private.write_client_nutrition_item(
  p_log_date date, p_meal_slot text, p_source_type text, p_source_id uuid,
  p_quantity numeric, p_note text, p_custom_label text
)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  access public.client_access := private.client_nutrition_membership();
  label text;
  snapshot jsonb;
  scaled jsonb;
  food_id uuid;
  recipe_id uuid;
  serving_quantity numeric;
  serving_unit text;
  item_id uuid;
BEGIN
  IF p_log_date IS NULL OR NOT isfinite(p_log_date)
    OR p_meal_slot IS NULL OR p_meal_slot NOT IN ('breakfast', 'lunch', 'dinner', 'snack', 'supplement', 'water', 'other')
    OR p_quantity IS NULL OR p_quantity <= 0 OR p_quantity::text IN ('NaN', 'Infinity', '-Infinity')
    OR length(p_note) > 240 OR length(p_custom_label) > 120 THEN
    RAISE EXCEPTION 'Invalid diary entry' USING ERRCODE = '22023';
  END IF;

  IF p_source_type = 'food' AND p_custom_label IS NULL THEN
    SELECT food.id, food.name, private.client_food_verified_nutrition(food.nutrition, food.source_verified),
      coalesce(food.serving_size, 1), coalesce(food.serving_unit, 'serving')
    INTO food_id, label, snapshot, serving_quantity, serving_unit
    FROM public.food_catalog AS food
    JOIN public.nutrition_methodologies AS methodology ON methodology.id = food.methodology_id
    WHERE food.id = p_source_id AND food.active AND methodology.status = 'published';
  ELSIF p_source_type = 'recipe' AND p_custom_label IS NULL THEN
    SELECT recipe.id, recipe.title, recipe.nutrition, 1, 'serving'
    INTO recipe_id, label, snapshot, serving_quantity, serving_unit
    FROM public.recipes AS recipe
    JOIN public.nutrition_methodologies AS methodology ON methodology.id = recipe.methodology_id
    WHERE recipe.id = p_source_id AND recipe.status = 'published' AND methodology.status = 'published';
  ELSIF p_source_type = 'manual' AND p_source_id IS NULL THEN
    label := nullif(regexp_replace(p_custom_label, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
    snapshot := '{}'::jsonb;
    serving_quantity := 1;
    serving_unit := 'serving';
  END IF;

  IF label IS NULL THEN
    RAISE EXCEPTION 'Nutrition source is unavailable' USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(jsonb_object_agg(nutrient.key, round((nutrient.value #>> '{}')::numeric * p_quantity, 6)), '{}')
  INTO scaled
  FROM jsonb_each(CASE WHEN jsonb_typeof(snapshot) = 'object' THEN snapshot ELSE '{}'::jsonb END) AS nutrient
  WHERE jsonb_typeof(nutrient.value) = 'number';

  INSERT INTO public.nutrition_diary_items (
    contact_id, membership_id, log_date, meal_slot, food_id, recipe_id, custom_label,
    quantity, serving_quantity, serving_unit, nutrient_snapshot, source, note, created_by
  ) VALUES (
    access.contact_id, access.membership_id, p_log_date, p_meal_slot, food_id, recipe_id, label,
    p_quantity, serving_quantity, serving_unit, scaled, 'member', nullif(btrim(p_note), ''), (SELECT auth.uid())
  ) RETURNING id INTO item_id;

  RETURN item_id;
END;
$$;

-- Keep the original Food/Recipe signature for all current callers. Manual entry
-- supplies an additional label and takes the same authenticated diary write.
CREATE OR REPLACE FUNCTION public.log_my_client_nutrition_item(
  p_log_date date, p_meal_slot text, p_source_type text, p_source_id uuid,
  p_quantity numeric, p_note text DEFAULT NULL
)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.write_client_nutrition_item(p_log_date, p_meal_slot, p_source_type, p_source_id, p_quantity, p_note, NULL);
$$;

CREATE FUNCTION public.log_my_client_nutrition_item(
  p_log_date date, p_meal_slot text, p_source_type text, p_source_id uuid,
  p_quantity numeric, p_note text, p_custom_label text
)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.write_client_nutrition_item(p_log_date, p_meal_slot, p_source_type, p_source_id, p_quantity, p_note, p_custom_label);
$$;

REVOKE ALL ON FUNCTION private.client_food_verified_nutrition(jsonb, boolean),
  private.client_food_lookup_payload(public.food_catalog), private.client_food_gtin(text),
  private.write_client_nutrition_item(date, text, text, uuid, numeric, text, text)
  FROM PUBLIC, anon, authenticated;
-- Existing catalog writers need the pure normalization function to maintain the expression index.
GRANT EXECUTE ON FUNCTION private.client_food_gtin(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.search_my_nutrition_foods(text), public.lookup_my_nutrition_barcode(text),
  public.log_my_client_nutrition_item(date, text, text, uuid, numeric, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_my_nutrition_foods(text), public.lookup_my_nutrition_barcode(text),
  public.log_my_client_nutrition_item(date, text, text, uuid, numeric, text, text)
  TO authenticated;

COMMIT;
