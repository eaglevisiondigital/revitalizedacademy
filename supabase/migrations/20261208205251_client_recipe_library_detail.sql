BEGIN;

-- Use the established access gates to read published recipes for the member library.
CREATE FUNCTION public.get_my_client_recipes()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH access AS MATERIALIZED (
    SELECT private.full_member_access() AS paid,
      public.get_my_client_migration_access() IS NOT NULL AS migration_client
  )
  SELECT CASE WHEN access.paid OR access.migration_client THEN (
    SELECT coalesce(jsonb_agg(to_jsonb(recipe) ORDER BY recipe.title, recipe.id), '[]'::jsonb)
    FROM (
      SELECT recipe.id, recipe.title, recipe.meal_type, recipe.servings, recipe.prep_minutes,
        recipe.cook_minutes, recipe.instructions, recipe.nutrition, recipe.tags, recipe.image_url,
        recipe.image_alt, access.migration_client AND methodology.status = 'published' AS can_log
      FROM public.recipes AS recipe
      JOIN public.nutrition_methodologies AS methodology ON methodology.id = recipe.methodology_id
      WHERE recipe.status = 'published'
      ORDER BY recipe.title, recipe.id
      LIMIT 150
    ) AS recipe
  ) END
  FROM access;
$$;

CREATE FUNCTION public.get_my_client_recipe(p_recipe_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH access AS MATERIALIZED (
    SELECT private.full_member_access() AS paid,
      public.get_my_client_migration_access() IS NOT NULL AS migration_client
  )
  SELECT jsonb_build_object(
    'id', recipe.id,
    'title', recipe.title,
    'meal_type', recipe.meal_type,
    'servings', recipe.servings,
    'prep_minutes', recipe.prep_minutes,
    'cook_minutes', recipe.cook_minutes,
    'instructions', recipe.instructions,
    'nutrition', recipe.nutrition,
    'tags', recipe.tags,
    'image_url', recipe.image_url,
    'image_alt', recipe.image_alt,
    'recipe_ingredients', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', item.id, 'ingredient', item.ingredient, 'quantity', item.quantity,
        'unit', item.unit, 'note', item.note, 'sort_order', item.sort_order
      ) ORDER BY item.sort_order, item.id)
      FROM public.recipe_ingredients AS item
      WHERE item.recipe_id = recipe.id
    ), '[]'::jsonb),
    'nutrient_catalog', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'nutrient_key', nutrient.nutrient_key, 'name', nutrient.name,
        'unit', nutrient.unit, 'sort_order', nutrient.sort_order
      ) ORDER BY nutrient.sort_order, nutrient.nutrient_key)
      FROM public.nutrition_nutrient_catalog AS nutrient
      WHERE jsonb_typeof(recipe.nutrition -> nutrient.nutrient_key) = 'number'
    ), '[]'::jsonb),
    'can_log', access.migration_client AND methodology.status = 'published'
  )
  FROM public.recipes AS recipe
  JOIN public.nutrition_methodologies AS methodology ON methodology.id = recipe.methodology_id
  CROSS JOIN access
  WHERE recipe.id = p_recipe_id AND recipe.status = 'published'
    AND (access.paid OR access.migration_client);
$$;

REVOKE ALL ON FUNCTION public.get_my_client_recipes(), public.get_my_client_recipe(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_client_recipes(), public.get_my_client_recipe(uuid)
  TO authenticated;

COMMIT;
