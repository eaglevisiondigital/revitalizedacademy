-- Hosted TEST regression, isolated project ferlxtisjxdvkjkgkqiy only.
-- The runner supplies five synthetic auth IDs as transaction settings (see README).
-- Existing TEST 382 records are required. No persistent writes, emails or auth changes.
SET LOCAL statement_timeout = '15s';
DO $fixtures$
DECLARE
  actor text;
BEGIN
  FOREACH actor IN ARRAY ARRAY['member','second','coach','other','owner'] LOOP
    IF NOT EXISTS (SELECT 1 FROM auth.users
      WHERE id=current_setting('rva.'||actor)::uuid AND email LIKE '%@example.invalid') THEN
      RAISE EXCEPTION 'Expected synthetic identity';
    END IF;
  END LOOP;
  IF current_setting('rva.member')=current_setting('rva.second') THEN
    RAISE EXCEPTION 'Separate synthetic members required';
  END IF;
  IF has_function_privilege('anon','public.coach_get_personalized_plans(uuid)','EXECUTE')
    OR has_function_privilege('anon','public.coach_save_personalized_plan(uuid,text,text,date,text,jsonb,jsonb,uuid)','EXECUTE')
    OR has_function_privilege('anon','public.get_my_advisor_plans()','EXECUTE') THEN
    RAISE EXCEPTION 'Anonymous grant';
  END IF;
END
$fixtures$;

-- Optional rollback-only admin test. Only narrow an existing synthetic owner.
DO $admin$
DECLARE
  fixture uuid := current_setting('rva.owner')::uuid;
BEGIN
  IF current_setting('rva.test_admin', true) IS DISTINCT FROM 'yes' THEN RETURN; END IF;
  IF EXISTS (SELECT FROM public.staff_permission_overrides WHERE user_id=fixture)
     OR EXISTS (
       SELECT FROM public.staff_role_permission_defaults ad
       WHERE ad.role='admin' AND ad.allowed AND NOT EXISTS (
         SELECT FROM public.staff_role_permission_defaults ow
         WHERE ow.role='owner' AND ow.allowed AND ow.permission_key=ad.permission_key
       )
     ) THEN RAISE EXCEPTION 'Expected a subset of the owner permissions'; END IF;
  UPDATE public.staff_access SET role='admin'
    WHERE user_id=fixture AND role='owner' AND status='active' AND contact_scope='all'
      AND EXISTS (SELECT FROM auth.users WHERE id=fixture AND email LIKE '%@example.invalid');
  IF NOT FOUND THEN RAISE EXCEPTION 'Expected synthetic all-client owner'; END IF;
  IF NOT EXISTS (SELECT FROM public.staff_access WHERE user_id=fixture AND role='admin' AND contact_scope='all')
    THEN RAISE EXCEPTION 'Expected transaction-local admin fixture'; END IF;
END
$admin$;

SET LOCAL ROLE authenticated;
DO $checks$
DECLARE
  actor text;
  a uuid;
  b uuid;
  assignment uuid;
  assigned jsonb;
  meal jsonb;
  upcoming jsonb;
  summary jsonb;
  plans jsonb;
  targets jsonb := '{"energy_kcal":2100,"protein_g":140,"carbohydrate_g":220,"fat_g":70}';
  day date := date '2026-12-16';
  saved uuid;
BEGIN
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('rva.member'),'role','authenticated')::text,true);
  a := private.client_workout_contact();
  SELECT id INTO STRICT assignment FROM public.client_workout_assignments
    WHERE contact_id=a AND status='completed' AND scheduled_date=day
      AND fitness_plan_id IN (SELECT id FROM public.client_fitness_plans
        WHERE contact_id=a AND title='Strength and walking · TEST 382' AND status='active');
  assigned := public.get_my_client_workouts(current_date);
  meal := public.get_my_client_nutrition(day);
  summary := public.get_my_advisor_plans();
  IF (assigned#>>'{plans,0,title}' = 'Strength and walking · TEST 382'
      AND assigned#>>'{workouts,1,day_number}'='8'
      AND assigned#>>'{workouts,0,status}'='completed'
      AND jsonb_array_length(public.get_my_client_workout_detail(assignment)->'exercises')>0
      AND meal#>>'{plan,title}'='Lunch routine · TEST 382'
      AND (meal#>>'{plan,items,0,recipe,id}')::uuid IS NOT NULL
      AND public.get_my_client_recipe((meal#>>'{plan,items,0,recipe,id}')::uuid) IS NOT NULL
      AND meal#>'{day,totals}' @> '{"energy_kcal":420,"protein_g":34,"carbohydrate_g":44,"fat_g":12}'::jsonb
      AND summary#>>'{workouts,0,completed}'='1'
      AND summary#>'{nutrition,targets}' = targets) IS NOT TRUE THEN
    RAISE EXCEPTION 'Member A progress or assigned content mismatch';
  END IF;
  PERFORM public.complete_my_client_workout(assignment);
  IF (SELECT count(*) FROM public.workout_completions WHERE assignment_id=assignment)<>1 THEN
    RAISE EXCEPTION 'Duplicate receipt';
  END IF;
  BEGIN
    UPDATE public.client_workout_assignments SET notes='unauthorized change' WHERE id=assignment;
    IF FOUND THEN RAISE EXCEPTION 'Member edited coach content'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  SELECT id INTO STRICT saved FROM public.client_meal_plan_items
    WHERE contact_id=a AND scheduled_date=day AND recipe_id=(meal#>>'{plan,items,0,recipe,id}')::uuid;
  BEGIN
    UPDATE public.client_meal_plan_items SET scheduled_date=day+2 WHERE id=saved;
    IF FOUND THEN RAISE EXCEPTION 'Member rescheduled meal'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('rva.second'),'role','authenticated')::text,true);
  b := private.client_workout_contact();
  IF b IS NULL OR b=a OR NOT public.member_paid_access_allowed() OR
      (public.get_my_client_workouts(current_date)->>'available') IS DISTINCT FROM 'true'
      OR public.get_my_client_workouts(current_date)->'plans'<>'[]'::jsonb
      OR public.get_my_client_nutrition(day)->'plan' IS DISTINCT FROM 'null'::jsonb
      OR public.get_my_advisor_plans() IS DISTINCT FROM '{"workouts":[],"nutrition":null}'::jsonb
      OR public.get_my_client_workout_detail(assignment) IS NOT NULL THEN
    RAISE EXCEPTION 'Member B scope failure';
  END IF;
  BEGIN
    PERFORM public.complete_my_client_workout(assignment);
    RAISE EXCEPTION 'Member B completed A session';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  SELECT value INTO STRICT upcoming FROM jsonb_array_elements(assigned->'workouts') WHERE value->>'day_number'='8';
  BEGIN
    INSERT INTO public.workout_completions(assignment_id,contact_id,created_by)
      VALUES ((upcoming->>'id')::uuid,b,auth.uid());
    RAISE EXCEPTION 'Member B created a receipt for A';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  FOREACH actor IN ARRAY ARRAY['second','other'] LOOP
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('rva.'||actor),'role','authenticated')::text,true);
    IF EXISTS (SELECT 1 FROM public.client_fitness_plans WHERE contact_id=a)
      OR EXISTS (SELECT 1 FROM public.client_workout_assignments WHERE contact_id=a)
      OR EXISTS (SELECT 1 FROM public.workout_completions WHERE contact_id=a)
      OR EXISTS (SELECT 1 FROM public.client_meal_plans WHERE contact_id=a)
      OR EXISTS (SELECT 1 FROM public.client_meal_plan_items WHERE contact_id=a)
      OR EXISTS (SELECT 1 FROM public.member_sync_events WHERE contact_id=a AND entity_type IN ('workout_assignment','meal_item')) THEN
      RAISE EXCEPTION 'Foreign records visible to %',actor;
    END IF;
    BEGIN
      PERFORM public.coach_get_personalized_plans(a);
      RAISE EXCEPTION 'Unassigned reader accepted';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
      PERFORM public.coach_save_personalized_plan(a,'workout','Denied',day,NULL,'[]','{}',NULL);
      RAISE EXCEPTION 'Unassigned writer accepted';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  FOREACH actor IN ARRAY ARRAY['coach','owner'] LOOP
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('rva.'||actor),'role','authenticated')::text,true);
    plans := public.coach_get_personalized_plans(a);
    IF plans->'targets' IS DISTINCT FROM targets OR plans#>>'{workout_plan,items,0,status}' IS DISTINCT FROM 'completed' THEN
      RAISE EXCEPTION 'Authorized review failed';
    END IF;
    BEGIN
      PERFORM public.coach_save_personalized_plan(a,'nutrition','Should roll back',day,'Three meals',
        '[{"day_number":1,"meal_slot":"lunch","recipe_id":"00000000-0000-0000-0000-000000000000"}]',
        targets||'{"protein_g":99}',(plans#>>'{nutrition_plan,id}')::uuid);
      RAISE EXCEPTION 'Unknown recipe accepted';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    IF public.coach_get_personalized_plans(a)->'targets' IS DISTINCT FROM targets THEN
      RAISE EXCEPTION 'Partial target change';
    END IF;
    BEGIN
      PERFORM public.coach_save_personalized_plan(a,'nutrition','Stale',day,'Three meals',
        plans#>'{nutrition_plan,items}', targets,NULL);
      RAISE EXCEPTION 'Stale editor accepted';
    EXCEPTION WHEN serialization_failure THEN NULL;
    END;
    BEGIN
      saved := public.coach_save_personalized_plan(a,'nutrition','Review replacement',day,'Three meals',
        plans#>'{nutrition_plan,items}',targets,(plans#>>'{nutrition_plan,id}')::uuid);
      IF (public.coach_get_personalized_plans(a)#>>'{nutrition_plan,id}')::uuid IS DISTINCT FROM saved THEN
        RAISE EXCEPTION 'Plan could not be reopened';
      END IF;
      RAISE EXCEPTION 'Undo replacement' USING ERRCODE='P0382';
    EXCEPTION WHEN SQLSTATE 'P0382' THEN NULL;
    END;
  END LOOP;
END
$checks$;
SELECT current_user AS tested_role, 'passed' AS plan_checks,
  CASE WHEN current_setting('rva.test_admin',true)='yes' THEN 'admin' ELSE 'owner' END AS all_client_role;
ROLLBACK;
