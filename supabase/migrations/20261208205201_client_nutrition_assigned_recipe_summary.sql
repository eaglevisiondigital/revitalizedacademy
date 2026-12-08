BEGIN;

-- Keep the tagged client's established nutrition gate and add only the recipe
-- fields needed to summarize the meals assigned to that same contact and date.
CREATE OR REPLACE FUNCTION public.get_my_client_nutrition(p_log_date date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access := private.client_nutrition_membership();
  plan jsonb;
BEGIN
  IF p_log_date IS NULL OR NOT isfinite(p_log_date) THEN
    RAISE EXCEPTION 'Diary date required' USING ERRCODE = '22023';
  END IF;

  SELECT jsonb_build_object(
    'title', assigned.title,
    'notes', assigned.notes,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'title', coalesce(item.custom_title, recipe.title),
        'meal_slot', item.meal_slot,
        'notes', item.notes,
        'recipe', CASE WHEN methodology.id IS NOT NULL THEN jsonb_build_object(
          'image_url', recipe.image_url,
          'image_alt', recipe.image_alt,
          'nutrition', (
            SELECT coalesce(jsonb_object_agg(nutrient.key, nutrient.value), '{}'::jsonb)
            FROM jsonb_each(CASE WHEN jsonb_typeof(recipe.nutrition) = 'object' THEN recipe.nutrition ELSE '{}'::jsonb END) AS nutrient
            WHERE nutrient.key IN ('energy_kcal', 'protein_g', 'carbohydrate_g', 'fat_g', 'fiber_g', 'water_g')
              AND jsonb_typeof(nutrient.value) = 'number'
          )
        ) END
      ) ORDER BY item.sort_order, item.id)
      FROM public.client_meal_plan_items AS item
      LEFT JOIN public.recipes AS recipe ON recipe.id = item.recipe_id AND recipe.status = 'published'
      LEFT JOIN public.nutrition_methodologies AS methodology
        ON methodology.id = recipe.methodology_id AND methodology.status = 'published'
      WHERE item.meal_plan_id = assigned.id
        AND item.contact_id = access.contact_id
        AND item.scheduled_date = p_log_date
    ), '[]'::jsonb)
  ) INTO plan
  FROM public.client_meal_plans AS assigned
  WHERE assigned.contact_id = access.contact_id
    AND assigned.status = 'active'
  ORDER BY assigned.starts_on DESC, assigned.created_at DESC, assigned.id
  LIMIT 1;

  RETURN jsonb_build_object(
    'day', private.client_nutrition_day(access.contact_id, p_log_date)
      || jsonb_build_object('targets', private.client_nutrition_targets(access.contact_id)),
    'sources', private.client_nutrition_sources(),
    'trends', private.client_nutrition_trends(access.contact_id, p_log_date, 7),
    'plan', plan
  );
END;
$$;

COMMIT;
