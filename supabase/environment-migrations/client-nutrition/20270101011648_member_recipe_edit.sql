-- TEST client nutrition only. Requires 20261216001540_member_personal_foods.
-- Editing a private recipe leaves all previous diary and meal snapshots intact.
BEGIN;

CREATE FUNCTION public.update_my_personal_recipe(p_id uuid, p_food jsonb, p_expected jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access := private.client_nutrition_membership();
  actor uuid := auth.uid();
  original jsonb;
  saved jsonb;
BEGIN
  IF actor IS NULL OR p_id IS NULL OR jsonb_typeof(p_food) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_expected) IS DISTINCT FROM 'object'
     OR pg_column_size(p_food) > 524288 OR pg_column_size(p_expected) > 524288
     OR p_food->>'kind' IS DISTINCT FROM 'recipe'
     OR jsonb_typeof(p_food->'name') IS DISTINCT FROM 'string'
     OR p_food->>'name' !~ '[^[:space:]]' OR length(p_food->>'name') > 120
     OR jsonb_typeof(p_food->'yield') IS DISTINCT FROM 'number' THEN
    RAISE EXCEPTION 'Invalid recipe' USING ERRCODE = '22023';
  END IF;
  IF p_food - ARRAY['kind','name','ingredients','yield'] <> '{}'::jsonb
     OR jsonb_typeof(p_expected->'name') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_expected->'yield') IS DISTINCT FROM 'number'
     OR jsonb_typeof(p_expected->'ingredients') IS DISTINCT FROM 'array'
     OR p_expected - ARRAY['name','ingredients','yield'] <> '{}'::jsonb THEN
    RAISE EXCEPTION 'Invalid recipe fields' USING ERRCODE = '22023';
  END IF;

  SELECT f.food INTO original FROM private.member_personal_foods f
  WHERE f.contact_id=access.contact_id AND f.created_by=actor AND f.id=p_id
    AND f.food->>'kind'='recipe'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Recipe unavailable' USING ERRCODE = 'P0002';
  END IF;

  -- Use the same validation, coverage and serving math as the original save.
  saved := jsonb_strip_nulls(
    jsonb_build_object('kind','recipe', 'name',btrim(p_food->>'name'), 'note',original->'note')
    || private.member_recipe_profile(p_food->'ingredients', (p_food->>'yield')::numeric)
  );

  -- A retry after a lost response should succeed. Otherwise require the exact
  -- name, yield and ingredient snapshots that the member opened for editing.
  IF saved = original THEN RETURN p_id; END IF;
  IF p_expected <> jsonb_build_object('name',original->'name', 'yield',original->'yield',
                                    'ingredients',original->'ingredients') THEN
    RAISE EXCEPTION 'This recipe changed. Reopen it before saving.' USING ERRCODE = '40001';
  END IF;

  UPDATE private.member_personal_foods
  SET food=saved
  WHERE contact_id=access.contact_id AND created_by=actor AND id=p_id;
  RETURN p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.update_my_personal_recipe(uuid,jsonb,jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_my_personal_recipe(uuid,jsonb,jsonb) TO authenticated;

COMMIT;
