-- TEST only. Begin a transaction and supply local settings rva.coach,
-- rva.other, rva.target (Intensive fixture) and rva.control (cohort).
-- All assignments, role changes and enrollment transitions roll back.
SET LOCAL statement_timeout = '15s';
DO $fixtures$
DECLARE
  target uuid := current_setting('rva.target')::uuid;
  control uuid := current_setting('rva.control')::uuid;
  coach uuid := current_setting('rva.coach')::uuid;
  other_coach uuid := current_setting('rva.other')::uuid;
BEGIN
  IF (SELECT count(*) FROM public.staff_access s JOIN auth.users u ON u.id=s.user_id
      WHERE s.user_id IN (coach,other_coach) AND u.email LIKE '%@example.invalid'
        AND s.role='coach' AND s.status='active' AND s.contact_scope='assigned') <> 2
    OR (SELECT count(*) FROM public.client_access a JOIN auth.users u ON u.id=a.user_id
        JOIN public.client_memberships m ON m.id=a.membership_id
        JOIN public.client_coach_assignments c ON c.contact_id=a.contact_id AND c.membership_id=m.id
        WHERE a.contact_id IN (target,control) AND u.email LIKE 'rva-workout-%@example.invalid'
          AND m.status='active' AND a.status='active' AND NOT a.needs_onboarding_claim
          AND c.coach_user_id=coach AND c.status='active'
          AND ((a.contact_id=target AND m.program_code='total-wellness-6')
            OR (a.contact_id=control AND m.program_code='vitality-accelerator-cohort'))) <> 2
    OR EXISTS (SELECT FROM public.client_coach_assignments
      WHERE contact_id=target AND coach_user_id=other_coach AND status='active') THEN
    RAISE EXCEPTION 'Only the isolated synthetic coach fixtures may run this regression';
  END IF;
  IF has_function_privilege('anon','public.get_coach_activity_programming(uuid,text)','execute')
     OR has_function_privilege('anon','public.schedule_coach_client_workout(uuid,uuid,date,uuid,text)','execute')
  THEN RAISE EXCEPTION 'Unexpected anonymous grant'; END IF;
END
$fixtures$;

SET LOCAL ROLE authenticated;
DO $scope$
DECLARE
  target uuid := current_setting('rva.target')::uuid;
  control uuid := current_setting('rva.control')::uuid;
  w uuid;
  request uuid := gen_random_uuid();
  editor jsonb;
BEGIN
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('rva.coach'),'role','authenticated')::text,true);
  editor := public.coach_get_personalized_plans(target);
  w := (editor#>>'{workouts,0,id}')::uuid;
  IF w IS NULL OR (editor->>'can_workout')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'No workouts'; END IF;
  PERFORM public.schedule_coach_client_workout(target,w,current_date,request,'TEST retry');
  PERFORM public.schedule_coach_client_workout(target,w,current_date,request,'TEST retry');
  IF (SELECT count(*) FROM jsonb_array_elements(public.get_coach_activity_programming(target,'workouts')->'items') i
      WHERE i->>'id'=request::text) <> 1 THEN RAISE EXCEPTION 'Schedule readback failed'; END IF;
  IF (public.coach_get_personalized_plans(control)->>'can_workout')::boolean IS NOT FALSE
    THEN RAISE EXCEPTION 'Cohort received workout access'; END IF;
  BEGIN
    PERFORM public.get_coach_activity_programming(control,'workouts');
    RAISE EXCEPTION 'Cohort read accepted';
  EXCEPTION WHEN invalid_parameter_value THEN
    IF SQLERRM <> 'The client has no active workout access' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.schedule_coach_client_workout(control,w,current_date,gen_random_uuid());
    RAISE EXCEPTION 'Cohort write accepted';
  EXCEPTION WHEN invalid_parameter_value THEN
    IF SQLERRM <> 'The client has no active workout access' THEN RAISE; END IF;
  END;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('rva.other'),'role','authenticated')::text,true);
  IF NOT private.staff_has_permission(auth.uid(),'coaching.manage') THEN RAISE EXCEPTION 'Other coach lacks role'; END IF;
  BEGIN
    PERFORM public.get_coach_activity_programming(target,'workouts');
    RAISE EXCEPTION 'Unassigned read accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.schedule_coach_client_workout(target,w,current_date,gen_random_uuid());
    RAISE EXCEPTION 'Unassigned write accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.coach_save_personalized_plan(target,'workout','TEST denial',current_date,null,
      jsonb_build_array(jsonb_build_object('workout_id',w,'day_number',1)), '{}', (editor#>>'{workout_plan,id}')::uuid);
    RAISE EXCEPTION 'Unassigned replacement accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF EXISTS (SELECT FROM public.client_workout_assignments WHERE contact_id=target)
    THEN RAISE EXCEPTION 'Unassigned row visible'; END IF;
END
$scope$;
RESET ROLE;

-- Having People access alone is insufficient. Give the second coach CRM
-- ownership temporarily without adding them to client_coach_assignments.
SELECT set_config('request.jwt.claims','{}',true);
UPDATE public.contacts SET assigned_to=current_setting('rva.other')::uuid
WHERE id=current_setting('rva.target')::uuid;
SET LOCAL ROLE authenticated;
DO $crm$
DECLARE
  target uuid := current_setting('rva.target')::uuid;
BEGIN
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('rva.other'),'role','authenticated')::text,true);
  IF private.staff_can_access_contact(auth.uid(),target) IS NOT TRUE THEN
    RAISE EXCEPTION 'CRM-only control did not gain People access';
  END IF;
  BEGIN
    PERFORM public.coach_get_personalized_plans(target);
    RAISE EXCEPTION 'CRM access alone exposed private plans';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.schedule_coach_client_workout(target,(SELECT id FROM public.workout_templates WHERE status='published' LIMIT 1),current_date,gen_random_uuid());
    RAISE EXCEPTION 'CRM access alone permitted a workout';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$crm$;
RESET ROLE;

-- Simulate program correction, an explicit withdrawal and a pending plan
-- that already has active entitlement rows. Keep unrelated activity intact.
SELECT set_config('request.jwt.claims','{}',true);
DO $transition$
DECLARE
  m uuid := (SELECT membership_id FROM public.client_access WHERE contact_id=current_setting('rva.target')::uuid);
  program text;
BEGIN
  FOREACH program IN ARRAY ARRAY['holistic-foundations','total-wellness-12','vitality-accelerator','total-wellness-6'] LOOP
    UPDATE public.client_memberships SET program_code=program WHERE id=m;
    IF NOT EXISTS (SELECT FROM public.membership_entitlements WHERE membership_id=m AND entitlement_key='fitness_plans' AND status='active')
      OR (program <> 'holistic-foundations' AND EXISTS (SELECT FROM public.membership_entitlements
          WHERE membership_id=m AND entitlement_key='tracking' AND status='active')) THEN
      RAISE EXCEPTION 'Incorrect benefit after program correction';
    END IF;
  END LOOP;
  UPDATE public.membership_entitlements SET status='inactive' WHERE membership_id=m AND entitlement_key='fitness_plans';
END
$transition$;
SET LOCAL ROLE authenticated;
DO $withdrawn$
DECLARE
  target uuid := current_setting('rva.target')::uuid;
BEGIN
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('rva.coach'),'role','authenticated')::text,true);
  IF (public.coach_get_personalized_plans(target)->>'can_workout')::boolean IS NOT FALSE
    THEN RAISE EXCEPTION 'Inactive workout benefit accepted'; END IF;
  BEGIN
    PERFORM public.get_coach_activity_programming(target,'workouts');
    RAISE EXCEPTION 'Inactive benefit accepted by scheduler';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END
$withdrawn$;
RESET ROLE;
SELECT set_config('request.jwt.claims','{}',true);
UPDATE public.client_memberships SET status='pending'
WHERE id=(SELECT membership_id FROM public.client_access WHERE contact_id=current_setting('rva.target')::uuid);
SET LOCAL ROLE authenticated;
DO $pending$
DECLARE
  target uuid := current_setting('rva.target')::uuid;
BEGIN
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('rva.coach'),'role','authenticated')::text,true);
  BEGIN
    PERFORM public.coach_get_personalized_plans(target);
    RAISE EXCEPTION 'Pending plan accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.schedule_coach_client_workout(target,(SELECT id FROM public.workout_templates WHERE status='published' LIMIT 1),current_date,gen_random_uuid());
    RAISE EXCEPTION 'Pending membership accepted';
  EXCEPTION WHEN invalid_parameter_value THEN
    IF SQLERRM <> 'The client has no active workout access' THEN RAISE; END IF;
  END;
END
$pending$;
SELECT 'PASS' AS coach_workout_regression;
ROLLBACK;
