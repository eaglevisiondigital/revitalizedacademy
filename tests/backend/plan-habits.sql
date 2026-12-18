-- Disposable loopback fixture. The owner has no synthetic members when saving.
BEGIN;
SET LOCAL plpgsql.check_asserts=on;
SET LOCAL TIME ZONE 'UTC';
INSERT INTO public.staff_permission_catalog(permission_key,label,category)
  SELECT p,p,'habit' FROM unnest(ARRAY['crm.view','coaching.view','coaching.manage','learning.manage']) p
  ON CONFLICT DO NOTHING;
INSERT INTO public.staff_role_permission_defaults(role,permission_key,allowed)
  SELECT role,p,true FROM unnest(ARRAY['owner','admin']) role
  CROSS JOIN unnest(ARRAY['crm.view','coaching.view','coaching.manage','learning.manage']) p
  ON CONFLICT(role,permission_key) DO UPDATE SET allowed=true;
INSERT INTO auth.users(id,email,email_confirmed_at)
  SELECT ('58141217-0000-4000-8000-00000000000'||i)::uuid,'plan-'||i||'@example.invalid',now()
    FROM generate_series(1,4) i;
INSERT INTO public.staff_access(user_id,role,display_name,contact_scope,onboarding_status) VALUES
 ('58141217-0000-4000-8000-000000000001','owner','Test owner','all','complete'),
 ('58141217-0000-4000-8000-000000000004','admin','Test staff','assigned','complete');
SELECT set_config('request.jwt.claim.sub','58141217-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
INSERT INTO public.standard_habits(title,frequency,target_per_period,instructions,created_by)
  SELECT 'Water '||i,'daily',i,'Instructions '||i,auth.uid() FROM generate_series(1,17) i;
DO $$
DECLARE ids uuid[]; plan text:='holistic_foundations_monthly_flex';
BEGIN
  ASSERT NOT has_function_privilege('anon','public.habit_plan_matrix()','execute');
  ASSERT NOT has_function_privilege('authenticated','private.sync_plan_habits(text,text,uuid,uuid)','execute');
  ASSERT NOT has_table_privilege('authenticated','private.plan_habit_defaults','select');
  SELECT array_agg(id ORDER BY title) INTO ids FROM public.standard_habits;
  ASSERT cardinality(ids)=17;
  ASSERT public.assign_habit_templates(ids[1:15],'plan',plan,'{}',true)=0;
  ASSERT (SELECT jsonb_array_length(c->'habit_ids')=15 FROM jsonb_array_elements(public.habit_plan_matrix()) c
    WHERE c->>'code'=plan);
  BEGIN
    PERFORM public.save_habit_plan('plan',plan,'{}',ids);
    ASSERT false,'Stale column accepted';
  EXCEPTION WHEN serialization_failure THEN NULL; END;
  BEGIN
    PERFORM public.assign_habit_templates(ARRAY[ids[16],gen_random_uuid()],'plan',plan,'{}',true);
    ASSERT false,'Unknown template accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  FOREACH plan IN ARRAY ARRAY['58141217-0000-4000-8000-000000000002','58141217-0000-4000-8000-000000000004'] LOOP
    PERFORM set_config('request.jwt.claim.sub',plan,true);
    ASSERT public.habit_plan_matrix()='[]'::jsonb;
    BEGIN
      PERFORM public.save_habit_plan('plan','holistic_foundations_monthly_flex',ids[1:15],ids);
      ASSERT false,'Member or scoped administrator changed defaults';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','58141217-0000-4000-8000-000000000001',true);
INSERT INTO public.client_memberships(primary_contact_id,program_code,plan_code,status)
  SELECT contact_id,'holistic-foundations',CASE WHEN user_id='58141217-0000-4000-8000-000000000002'
    THEN 'holistic_foundations_monthly_flex' ELSE 'holistic_foundations_3_month' END,'active'
  FROM public.profiles WHERE user_id IN ('58141217-0000-4000-8000-000000000002','58141217-0000-4000-8000-000000000003');
INSERT INTO public.client_access(membership_id,contact_id,user_id,status,needs_onboarding_claim)
  SELECT m.id,p.contact_id,p.user_id,'active',false FROM public.profiles p JOIN public.client_memberships m
    ON p.contact_id=m.primary_contact_id;
DO $$
DECLARE member_id uuid; other uuid; ids uuid[]; plan text:='holistic_foundations_monthly_flex'; new_membership uuid;
BEGIN
  SELECT contact_id INTO STRICT member_id FROM public.client_access WHERE user_id='58141217-0000-4000-8000-000000000002';
  SELECT contact_id INTO STRICT other FROM public.client_access WHERE user_id='58141217-0000-4000-8000-000000000003';
  SELECT array_agg(id ORDER BY title) INTO ids FROM public.standard_habits;
  ASSERT (SELECT count(*)=15 FROM public.client_habits WHERE contact_id=member_id AND metadata->>'assignment_source'='coach');
  ASSERT NOT EXISTS(SELECT FROM public.client_habits WHERE contact_id=other);
  UPDATE public.client_habits SET status='paused' WHERE contact_id=member_id AND standard_habit_id=ids[1];
  UPDATE public.client_habits SET target_per_period=99 WHERE contact_id=member_id AND standard_habit_id=ids[2];
  UPDATE public.client_habits SET status='completed' WHERE contact_id=member_id AND standard_habit_id=ids[3];
  UPDATE public.client_habits SET status='cancelled' WHERE contact_id=member_id AND standard_habit_id=ids[4];
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.assign_habit_templates(ids[16:17],'plan',plan,'{}',true);
    ASSERT false,'Stale roster accepted';
  EXCEPTION WHEN serialization_failure THEN NULL; END;
  ASSERT public.save_habit_plan('plan',plan,ids[1:15],ids[1:16])=1;
  ASSERT public.save_habit_plan('plan',plan,ids[1:16],ids[1:16])=0;
  ASSERT public.assign_habit_templates(ids[16:17],'member',member_id::text,ARRAY[member_id],false)=1;
  ASSERT public.save_habit_plan('plan',plan,ids[1:16],ids[1:15])=0;
  RESET ROLE;
  ASSERT (SELECT count(*)=17 FROM public.client_habits WHERE contact_id=member_id);
  ASSERT (SELECT status='paused' FROM public.client_habits WHERE contact_id=member_id AND standard_habit_id=ids[1]);
  ASSERT (SELECT status='completed' FROM public.client_habits WHERE contact_id=member_id AND standard_habit_id=ids[3]);
  ASSERT (SELECT status='cancelled' FROM public.client_habits WHERE contact_id=member_id AND standard_habit_id=ids[4]);
  UPDATE public.client_access SET status='suspended' WHERE contact_id=other;
  UPDATE public.client_memberships SET plan_code=plan,status='pending' WHERE primary_contact_id=other;
  ASSERT NOT EXISTS(SELECT FROM public.client_habits WHERE contact_id=other);
  UPDATE public.client_access SET status='active' WHERE contact_id=other;
  ASSERT NOT EXISTS(SELECT FROM public.client_habits WHERE contact_id=other);
  UPDATE public.client_memberships SET status='active' WHERE primary_contact_id=other;
  ASSERT (SELECT count(*)=15 FROM public.client_habits WHERE contact_id=other);
  INSERT INTO public.client_memberships(primary_contact_id,program_code,plan_code,status)
    VALUES(member_id,'holistic-foundations',plan,'active') RETURNING id INTO new_membership;
  UPDATE public.client_access SET membership_id=new_membership WHERE contact_id=member_id;
  ASSERT (SELECT membership_id=new_membership AND target_per_period=99 FROM public.client_habits
    WHERE contact_id=member_id AND standard_habit_id=ids[2]);
  UPDATE public.client_memberships SET plan_code='holistic_foundations_3_month' WHERE primary_contact_id=other;
  PERFORM public.save_habit_plan('plan','holistic_foundations_3_month','{}',ids[17:17]);
  ASSERT (SELECT count(*)=16 FROM public.client_habits WHERE contact_id=other);
  PERFORM public.save_habit_plan('program','holistic-foundations','{}',ids[16:17]);
  ASSERT (SELECT count(*)=17 FROM public.client_habits WHERE contact_id=other);
END $$;
ROLLBACK;
