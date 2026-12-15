-- Disposable local DB only. Requires the two synthetic contacts and recipe from
-- tests/nutrition-review-db.cjs. No member or credential information is needed.
DO $$
DECLARE
  water_id uuid := gen_random_uuid();
  recipe_id uuid := '00000000-0000-4000-8000-000000000004';
  template_id uuid;
  repeat_id uuid;
  test_date date := date '2026-12-13'; -- Sunday
  diary_id uuid;
BEGIN
  ASSERT NOT has_function_privilege('anon','public.get_my_meal_templates()','execute');
  ASSERT NOT has_table_privilege('authenticated','private.member_saved_meals','select');
  ASSERT NOT has_table_privilege('authenticated','private.member_saved_meals','insert');
  ASSERT has_function_privilege('authenticated','public.get_my_meal_templates()','execute');
  FOR i IN 1..2 LOOP
    ASSERT public.log_my_client_nutrition_snapshot(water_id,test_date,'water','Water',1,
      '{"water_g":250}','water',NULL) = water_id;
  END LOOP;
  ASSERT (SELECT count(*)=1 FROM public.nutrition_diary_items);
  PERFORM public.log_my_client_nutrition_snapshot(gen_random_uuid(),test_date,'water','Water search',2.5,
    '{"water_g":99.9,"energy_kcal":0,"zinc_mg":0.05}','100g',NULL);
  ASSERT (SELECT sum((nutrient_snapshot->>'water_g')::numeric)=499.75 FROM public.nutrition_diary_items);
  ASSERT (SELECT nutrient_snapshot->'zinc_mg'='0.125'::jsonb AND nutrient_snapshot->'energy_kcal'='0'::jsonb
    AND NOT nutrient_snapshot ? 'protein_g' FROM public.nutrition_diary_items WHERE id<>water_id);
  BEGIN
    PERFORM public.log_my_client_nutrition_snapshot(gen_random_uuid(),test_date,'water','Water',1,
      '{"water_g":0}','water',NULL);
    ASSERT false;
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.log_my_client_nutrition_snapshot(gen_random_uuid(),test_date,'water','Water',1,
      '{"unknown_key":4}','100g',NULL);
    ASSERT false;
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.save_my_meal_template('lunch','recipe',recipe_id,1,NULL,ARRAY[7],NULL,NULL);
    ASSERT false;
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  template_id := public.save_my_meal_template('lunch','recipe',recipe_id,1,'Test','{}',NULL,NULL);
  repeat_id := public.save_my_meal_template('dinner','recipe',recipe_id,1.5,NULL,ARRAY[0,3],NULL,NULL);
  ASSERT jsonb_array_length(public.get_my_meal_templates())=2;
  ASSERT (SELECT count(*)=2 FROM public.nutrition_diary_items);
  diary_id := public.log_my_meal_template(repeat_id,test_date,gen_random_uuid());
  ASSERT (SELECT nutrient_snapshot->'protein_g'='30'::jsonb FROM public.nutrition_diary_items WHERE id=diary_id);
  PERFORM public.log_my_meal_template(template_id,test_date+1,gen_random_uuid());
  BEGIN
    PERFORM public.log_my_meal_template(repeat_id,test_date+1,gen_random_uuid());
    ASSERT false;
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  PERFORM set_config('app.user_id','00000000-0000-4000-8000-000000000002',true);
  ASSERT public.get_my_meal_templates()='[]'::jsonb;
  ASSERT NOT public.delete_my_meal_template(template_id);
  BEGIN
    PERFORM public.log_my_meal_template(repeat_id,test_date,gen_random_uuid());
    ASSERT false;
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  PERFORM set_config('app.user_id','00000000-0000-4000-8000-000000000001',true);
  ASSERT public.delete_my_meal_template(template_id);
  ASSERT (SELECT count(*)=4 FROM public.nutrition_diary_items);
  UPDATE public.recipes SET status='draft',title='Private';
  ASSERT public.get_my_meal_templates()->0->>'available'='false';
  ASSERT public.get_my_meal_templates()->0->>'label'='Sample meal';
  BEGIN
    PERFORM public.log_my_meal_template(repeat_id,test_date,gen_random_uuid());
    ASSERT false;
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  UPDATE public.client_access SET status='inactive';
  BEGIN
    PERFORM public.get_my_meal_templates();
    ASSERT false;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$$;
