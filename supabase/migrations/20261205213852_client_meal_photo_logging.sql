BEGIN;

-- The reviewed estimates are user-confirmed diary data, scoped to the same
-- verified client as the existing food, recipe and manual writers.
CREATE FUNCTION public.log_my_client_meal_photo(
  p_request_id uuid, p_log_date date, p_meal_slot text, p_label text, p_estimate jsonb
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access := private.client_nutrition_membership();
  actor uuid := (SELECT auth.uid());
  label text := nullif(btrim(p_label), '');
  normalized jsonb;
  item_id uuid;
BEGIN
  IF p_request_id IS NULL OR p_log_date IS NULL OR NOT isfinite(p_log_date)
    OR p_meal_slot IS NULL OR p_meal_slot NOT IN ('breakfast', 'lunch', 'dinner', 'snack', 'supplement', 'water', 'other')
    OR label IS NULL OR length(label) > 120 OR jsonb_typeof(p_estimate) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Invalid meal photo diary entry' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_each(p_estimate) AS nutrient
    WHERE CASE WHEN jsonb_typeof(nutrient.value) <> 'number' THEN true
      ELSE (nutrient.value #>> '{}')::numeric NOT BETWEEN 0 AND CASE nutrient.key
        WHEN 'energy_kcal' THEN 10000 WHEN 'protein_g' THEN 1000
        WHEN 'carbohydrate_g' THEN 1500 WHEN 'fat_g' THEN 1000 WHEN 'fiber_g' THEN 500
        ELSE -1 END
    END
  ) THEN
    RAISE EXCEPTION 'Invalid meal photo estimate' USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(jsonb_object_agg(nutrient.key, round((nutrient.value #>> '{}')::numeric, 2)), '{}')
  INTO normalized FROM jsonb_each(p_estimate) AS nutrient;

  INSERT INTO public.nutrition_diary_items (
    id, contact_id, membership_id, log_date, meal_slot, custom_label, quantity,
    serving_quantity, serving_unit, nutrient_snapshot, source, created_by
  ) VALUES (
    p_request_id, access.contact_id, access.membership_id, p_log_date, p_meal_slot, label, 1,
    1, 'meal', normalized, 'photo', actor
  ) ON CONFLICT (id) DO NOTHING RETURNING id INTO item_id;

  -- A retried confirmation returns the original entry only for the same
  -- caller and payload. No request can select or overwrite another diary.
  IF item_id IS NULL THEN
    SELECT item.id INTO item_id FROM public.nutrition_diary_items AS item
    WHERE item.id = p_request_id AND item.contact_id = access.contact_id
      AND item.created_by = actor AND item.source = 'photo' AND item.log_date = p_log_date
      AND item.meal_slot = p_meal_slot AND item.custom_label = label AND item.nutrient_snapshot = normalized;
    IF item_id IS NULL THEN
      RAISE EXCEPTION 'Invalid meal photo diary entry' USING ERRCODE = '22023';
    END IF;
  END IF;
  RETURN item_id;
END;
$$;

REVOKE ALL ON FUNCTION public.log_my_client_meal_photo(uuid, date, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_my_client_meal_photo(uuid, date, text, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION private.client_nutrition_day(p_contact_id uuid, p_log_date date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'date', p_log_date,
    'totals', private.nutrition_totals_for_day(p_contact_id, p_log_date),
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', item.id,
        'meal_slot', item.meal_slot,
        'label', coalesce(item.custom_label, food.name, recipe.title, 'Nutrition item'),
        'brand', food.brand,
        'quantity', item.quantity,
        'serving_quantity', item.serving_quantity,
        'serving_unit', item.serving_unit,
        'nutrients', item.nutrient_snapshot,
        'source', item.source,
        'note', item.note,
        'can_remove', item.source IN ('member', 'photo') AND item.created_by = (SELECT auth.uid())
      ) ORDER BY item.created_at, item.id)
      FROM public.nutrition_diary_items AS item
      LEFT JOIN public.food_catalog AS food ON food.id = item.food_id
      LEFT JOIN public.recipes AS recipe ON recipe.id = item.recipe_id
      WHERE item.contact_id = p_contact_id AND item.log_date = p_log_date
    ), '[]'::jsonb)
  );
$$;

CREATE OR REPLACE FUNCTION public.delete_my_client_nutrition_item(p_item_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access := private.client_nutrition_membership();
BEGIN
  DELETE FROM public.nutrition_diary_items
  WHERE id = p_item_id
    AND contact_id = access.contact_id
    AND source IN ('member', 'photo')
    AND created_by = (SELECT auth.uid());

  RETURN FOUND;
END;
$$;

COMMIT;
