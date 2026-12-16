-- CL-12 only. Requires the existing membership gate, barcode normalizer,
-- diary and 20261214173644_nutrition_water_and_saved_meals.sql.
BEGIN;

-- Personal foods and ingredient snapshots are self-reported. They never become
-- verified products, published recipes or changes to the shared food catalog.
CREATE TABLE private.member_personal_foods (
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  food jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (contact_id, created_by, id)
);
CREATE UNIQUE INDEX member_personal_foods_barcode
  ON private.member_personal_foods (contact_id, created_by, private.client_food_gtin(food->>'barcode'))
  WHERE food ? 'barcode';
CREATE INDEX member_personal_foods_creator ON private.member_personal_foods (created_by);

-- One receipt for the entire operation, including an empty day. A retry must
-- return the same count even if the source day has changed in the meantime.
CREATE TABLE private.member_nutrition_copies (
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  from_date date NOT NULL,
  to_date date NOT NULL,
  meal_slot text,
  copied_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (contact_id, created_by, request_id)
);
CREATE INDEX member_nutrition_copies_creator ON private.member_nutrition_copies (created_by);

ALTER TABLE private.member_personal_foods ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.member_nutrition_copies ENABLE ROW LEVEL SECURITY;
CREATE POLICY rpc_only ON private.member_personal_foods AS RESTRICTIVE
  FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY rpc_only ON private.member_nutrition_copies AS RESTRICTIVE
  FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
REVOKE ALL ON private.member_personal_foods, private.member_nutrition_copies
  FROM PUBLIC, anon, authenticated, service_role;

-- Each ingredient carries its per-serving nutrient profile and the number of
-- those servings used in the batch. Retain provenance and measured zeros.
CREATE FUNCTION private.member_recipe_profile(p_ingredients jsonb, p_yield numeric)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  ingredient jsonb;
  ingredient_count integer;
  per_serving jsonb;
  batch jsonb;
  coverage jsonb;
  grams numeric;
BEGIN
  IF jsonb_typeof(p_ingredients) IS DISTINCT FROM 'array' OR p_yield IS NULL
     OR p_yield NOT BETWEEN 0.01 AND 1000 THEN
    RAISE EXCEPTION 'Invalid recipe or yield' USING ERRCODE = '22023';
  END IF;
  ingredient_count := jsonb_array_length(p_ingredients);
  IF ingredient_count NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'A recipe needs 1 to 100 ingredients' USING ERRCODE = '22023';
  END IF;
  FOR ingredient IN SELECT value FROM jsonb_array_elements(p_ingredients) LOOP
    IF jsonb_typeof(ingredient) IS DISTINCT FROM 'object'
       OR jsonb_typeof(ingredient->'name') IS DISTINCT FROM 'string'
       OR ingredient->>'name' !~ '[^[:space:]]' OR length(ingredient->>'name') > 120
       OR jsonb_typeof(ingredient->'quantity') IS DISTINCT FROM 'number'
       OR jsonb_typeof(ingredient->'grams_per_serving') NOT IN ('number','null')
       OR jsonb_typeof(ingredient->'source') NOT IN ('string','null')
       OR length(ingredient->>'source') > 240 THEN
      RAISE EXCEPTION 'Invalid recipe ingredient' USING ERRCODE = '22023';
    END IF;
    IF ingredient - ARRAY['name','quantity','nutrition','grams_per_serving','source'] <> '{}'::jsonb
       OR (ingredient->>'quantity')::numeric NOT BETWEEN 0.01 AND 100
       OR (ingredient->>'grams_per_serving')::numeric NOT BETWEEN 0.01 AND 10000 THEN
      RAISE EXCEPTION 'Invalid ingredient field or serving' USING ERRCODE = '22023';
    END IF;
    PERFORM private.validate_meal_nutrients(ingredient->'nutrition');
  END LOOP;

  -- Missing is unknown. Aggregate a key only when every ingredient reports it.
  -- Coverage counts let the member distinguish partial data from zero.
  WITH sums AS (
    SELECT nutrient.key, count(*) AS known,
      sum((item->>'quantity')::numeric * nutrient.value::numeric) AS amount
    FROM jsonb_array_elements(p_ingredients) AS ingredients(item)
    CROSS JOIN LATERAL jsonb_each_text(item->'nutrition') AS nutrient
    GROUP BY nutrient.key
  )
  SELECT jsonb_object_agg(key, round(amount / p_yield, 6)) FILTER (WHERE known=ingredient_count),
         jsonb_object_agg(key, round(amount, 6)) FILTER (WHERE known=ingredient_count),
         jsonb_object_agg(key, known)
  INTO per_serving, batch, coverage FROM sums;
  IF per_serving IS NULL THEN
    RAISE EXCEPTION 'No nutrient is available for every ingredient' USING ERRCODE = '22023';
  END IF;
  PERFORM private.validate_meal_nutrients(per_serving);

  SELECT round(sum((item->>'quantity')::numeric * (item->>'grams_per_serving')::numeric) / p_yield, 6)
  INTO grams FROM jsonb_array_elements(p_ingredients) AS ingredients(item)
  HAVING count(item->>'grams_per_serving') = ingredient_count;
  RETURN jsonb_build_object(
    'ingredients',p_ingredients, 'yield',p_yield, 'nutrition',per_serving,
    'total_nutrition',batch, 'coverage',coverage, 'grams_per_serving',grams
  );
END;
$$;
REVOKE ALL ON FUNCTION private.member_recipe_profile(jsonb,numeric)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.save_my_personal_food(p_request_id uuid, p_food jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access := private.client_nutrition_membership();
  actor uuid := auth.uid();
  kind text := p_food->>'kind';
  barcode text := p_food->>'barcode';
  saved jsonb;
BEGIN
  IF actor IS NULL OR p_request_id IS NULL OR jsonb_typeof(p_food) IS DISTINCT FROM 'object'
     OR pg_column_size(p_food) > 524288 OR kind IS NULL OR kind NOT IN ('food','recipe','favorite')
     OR jsonb_typeof(p_food->'name') IS DISTINCT FROM 'string'
     OR p_food->>'name' !~ '[^[:space:]]' OR length(p_food->>'name') > 120
     OR jsonb_typeof(p_food->'note') NOT IN ('string','null') OR length(p_food->>'note') > 240
     OR jsonb_typeof(p_food->'barcode') NOT IN ('string','null') THEN
    RAISE EXCEPTION 'Invalid personal food' USING ERRCODE = '22023';
  END IF;
  IF p_food - ARRAY['kind','name','barcode','grams_per_serving','nutrition','ingredients','yield','note'] <> '{}'::jsonb THEN
    RAISE EXCEPTION 'Unexpected personal food field' USING ERRCODE = '22023';
  END IF;
  IF barcode IS NOT NULL THEN
    IF kind = 'recipe' OR length(barcode) > 40 OR private.client_food_gtin(barcode) IS NULL THEN
      RAISE EXCEPTION 'Invalid personal barcode' USING ERRCODE = '22023';
    END IF;
    barcode := regexp_replace(barcode, '[[:space:]-]', '', 'g');
  END IF;
  saved := jsonb_build_object(
    'kind',kind, 'name',btrim(p_food->>'name'), 'barcode',barcode,
    'note',nullif(btrim(p_food->>'note'),'')
  );
  IF kind = 'recipe' THEN
    IF jsonb_typeof(p_food->'yield') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'Invalid recipe yield' USING ERRCODE = '22023';
    END IF;
    -- Never accept client-computed nutrition or serving weights for recipes.
    saved := saved || private.member_recipe_profile(p_food->'ingredients', (p_food->>'yield')::numeric);
  ELSE
    IF p_food->>'ingredients' IS NOT NULL OR p_food->>'yield' IS NOT NULL
       OR jsonb_typeof(p_food->'grams_per_serving') NOT IN ('number','null') THEN
      RAISE EXCEPTION 'Invalid personal serving' USING ERRCODE = '22023';
    END IF;
    IF (p_food->>'grams_per_serving')::numeric NOT BETWEEN 0.01 AND 10000 THEN
      RAISE EXCEPTION 'Invalid serving weight' USING ERRCODE = '22023';
    END IF;
    PERFORM private.validate_meal_nutrients(p_food->'nutrition');
    saved := saved || jsonb_build_object(
      'nutrition',p_food->'nutrition', 'grams_per_serving',p_food->'grams_per_serving'
    );
  END IF;

  saved := jsonb_strip_nulls(saved);
  INSERT INTO private.member_personal_foods (contact_id, created_by, id, food)
  VALUES (access.contact_id, actor, p_request_id, saved)
  ON CONFLICT (contact_id, created_by, id) DO NOTHING;
  IF NOT FOUND AND NOT EXISTS (
    SELECT FROM private.member_personal_foods f
    WHERE f.contact_id=access.contact_id AND f.created_by=actor AND f.id=p_request_id AND f.food=saved
  ) THEN
    RAISE EXCEPTION 'Mismatched save request' USING ERRCODE = '22023';
  END IF;
  RETURN p_request_id;
END;
$$;

CREATE FUNCTION public.delete_my_personal_food(p_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access := private.client_nutrition_membership();
BEGIN
  DELETE FROM private.member_personal_foods
  WHERE id=p_id AND contact_id=access.contact_id AND created_by=auth.uid();
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.get_my_nutrition_library()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access := private.client_nutrition_membership();
  actor uuid := auth.uid();
  foods jsonb;
  recent jsonb;
BEGIN
  SELECT jsonb_agg(f.food || jsonb_build_object('id',f.id) ORDER BY f.created_at DESC, f.id)
  INTO foods FROM private.member_personal_foods f
  WHERE f.contact_id=access.contact_id AND f.created_by=actor;

  -- Diary snapshots are for the whole quantity. Convert the latest occurrence
  -- of each label back to one serving before offering a repeat or a favorite.
  WITH latest AS (
    SELECT DISTINCT ON (lower(d.custom_label)) d.*
    FROM public.nutrition_diary_items d
    WHERE d.contact_id=access.contact_id AND d.created_by=actor
      AND d.source IN ('member','barcode','photo','voice')
      AND length(btrim(d.custom_label)) BETWEEN 1 AND 120 AND d.quantity > 0
      AND jsonb_typeof(d.nutrient_snapshot)='object' AND d.nutrient_snapshot <> '{}'::jsonb
    ORDER BY lower(d.custom_label), d.log_date DESC, d.created_at DESC, d.id DESC
  ), recent_items AS (
    SELECT * FROM latest ORDER BY log_date DESC, created_at DESC, id DESC LIMIT 20
  )
  SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id',d.id, 'name',d.custom_label, 'meal_slot',d.meal_slot, 'quantity',d.quantity,
    'note',left(d.note,240), 'nutrition',p.profile,
    'grams_per_serving',CASE WHEN lower(d.serving_unit) IN ('g','gram','grams') THEN d.serving_quantity END
  )) ORDER BY d.log_date DESC, d.created_at DESC, d.id DESC)
  INTO recent FROM recent_items d
  CROSS JOIN LATERAL (
    SELECT jsonb_object_agg(n.key, round((n.value #>> '{}')::numeric / d.quantity, 12)) AS profile
    FROM jsonb_each(d.nutrient_snapshot) n
    JOIN public.nutrition_nutrient_catalog c ON c.nutrient_key=n.key AND c.active
    WHERE jsonb_typeof(n.value)='number'
  ) p WHERE p.profile IS NOT NULL;
  RETURN jsonb_build_object(
    'foods', coalesce(foods,'[]'::jsonb), 'recent', coalesce(recent,'[]'::jsonb)
  );
END;
$$;

CREATE FUNCTION public.copy_my_nutrition_day(
  p_request_id uuid, p_from date, p_to date, p_meal_slot text DEFAULT NULL
)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access := private.client_nutrition_membership();
  actor uuid := auth.uid();
  copied integer;
BEGIN
  IF actor IS NULL OR p_request_id IS NULL OR p_from IS NULL OR p_to IS NULL
     OR NOT isfinite(p_from) OR NOT isfinite(p_to) OR p_from=p_to
     OR p_meal_slot NOT IN ('breakfast','lunch','dinner','snack','supplement','water','other') THEN
    RAISE EXCEPTION 'Invalid dates or meal slot' USING ERRCODE = '22023';
  END IF;
  INSERT INTO private.member_nutrition_copies (contact_id, created_by, request_id, from_date, to_date, meal_slot)
  VALUES (access.contact_id, actor, p_request_id, p_from, p_to, p_meal_slot)
  ON CONFLICT (contact_id, created_by, request_id) DO NOTHING;
  IF NOT FOUND THEN
    SELECT r.copied_count INTO copied FROM private.member_nutrition_copies r
    WHERE r.contact_id=access.contact_id AND r.created_by=actor AND r.request_id=p_request_id
      AND r.from_date=p_from AND r.to_date=p_to AND r.meal_slot IS NOT DISTINCT FROM p_meal_slot;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Mismatched copy request' USING ERRCODE = '22023';
    END IF;
    RETURN copied;
  END IF;

  -- Append independent member entries. Preserve the original intake exactly,
  -- including label-only entries and measured water. No re-scaling or relinking
  -- to a mutable (or since withdrawn) shared catalog item.
  INSERT INTO public.nutrition_diary_items (
    contact_id,membership_id,log_date,meal_slot,custom_label,quantity,
    serving_quantity,serving_unit,nutrient_snapshot,source,note,created_by
  )
  SELECT access.contact_id,access.membership_id,p_to,d.meal_slot,
    coalesce(d.custom_label, f.name, r.title, 'Nutrition item'),d.quantity,
    d.serving_quantity,d.serving_unit,d.nutrient_snapshot,'member',d.note,actor
  FROM public.nutrition_diary_items d
  LEFT JOIN public.food_catalog f ON d.custom_label IS NULL AND f.id=d.food_id
  LEFT JOIN public.recipes r ON d.custom_label IS NULL AND r.id=d.recipe_id
  WHERE d.contact_id=access.contact_id AND d.created_by=actor
    AND d.source IN ('member','barcode','photo','voice') AND d.log_date=p_from
    AND (p_meal_slot IS NULL OR d.meal_slot=p_meal_slot);
  GET DIAGNOSTICS copied = ROW_COUNT;

  UPDATE private.member_nutrition_copies SET copied_count=copied
  WHERE contact_id=access.contact_id AND created_by=actor AND request_id=p_request_id;
  RETURN copied;
END;
$$;

REVOKE ALL ON FUNCTION
  public.get_my_nutrition_library(), public.save_my_personal_food(uuid,jsonb),
  public.delete_my_personal_food(uuid), public.copy_my_nutrition_day(uuid,date,date,text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  public.get_my_nutrition_library(), public.save_my_personal_food(uuid,jsonb),
  public.delete_my_personal_food(uuid), public.copy_my_nutrition_day(uuid,date,date,text)
  TO authenticated;

COMMIT;
