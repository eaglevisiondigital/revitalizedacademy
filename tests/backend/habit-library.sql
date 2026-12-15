-- Test-only. Run by habit-library.test.cjs on a disposable database with the
-- recovered baseline. No fixtures, settings or helper changes survive rollback.
BEGIN;
SET LOCAL plpgsql.check_asserts=on;
SET LOCAL TIME ZONE 'UTC';

INSERT INTO public.staff_permission_catalog(permission_key,label,category)
SELECT p,p,'habit' FROM unnest(ARRAY['crm.view','coaching.view','coaching.manage','learning.manage','health.private.view']) p
ON CONFLICT DO NOTHING;
INSERT INTO public.staff_role_permission_defaults(role,permission_key,allowed)
SELECT 'coach',permission_key,true FROM public.staff_permission_catalog ON CONFLICT DO NOTHING;
INSERT INTO auth.users(id,email,email_confirmed_at)
SELECT ('58141214-0000-4000-8000-00000000000'||i)::uuid,'habit-'||i||'@example.invalid',now() FROM generate_series(1,3) i;
INSERT INTO public.staff_access(user_id,role,display_name,contact_scope,onboarding_status)
VALUES('58141214-0000-4000-8000-000000000001','coach','Test coach','assigned','complete');
INSERT INTO public.client_memberships(primary_contact_id,program_code,status)
SELECT contact_id,'holistic-foundations','active' FROM public.profiles WHERE user_id IN
  ('58141214-0000-4000-8000-000000000002','58141214-0000-4000-8000-000000000003');
INSERT INTO public.client_access(membership_id,contact_id,user_id,status,needs_onboarding_claim)
SELECT m.id,p.contact_id,p.user_id,'active',false FROM public.profiles p JOIN public.client_memberships m
  ON p.contact_id=m.primary_contact_id;
INSERT INTO public.client_coach_assignments(contact_id,coach_user_id,assigned_by)
SELECT contact_id,'58141214-0000-4000-8000-000000000001','58141214-0000-4000-8000-000000000001'
  FROM public.client_access WHERE user_id='58141214-0000-4000-8000-000000000002';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','58141214-0000-4000-8000-000000000001',true),
  set_config('request.jwt.claim.role','authenticated',true);

DO $$
DECLARE
  t uuid;
  recipient uuid;
  h record;
BEGIN
  ASSERT NOT has_function_privilege('anon','public.get_my_habit_progress(date,text)','execute');
  ASSERT NOT has_table_privilege('authenticated','private.habit_previous_targets','select');
  ASSERT (SELECT count(*)=0 FROM public.standard_habits);
  INSERT INTO public.standard_habits(title,frequency,target_per_period,instructions,created_by)
    VALUES ('Test standard','weekly',2,'Test instructions',auth.uid()) RETURNING id INTO t;
  SELECT contact_id INTO STRICT recipient FROM public.habit_assignment_targets();
  BEGIN
    PERFORM public.assign_habit_template(t,'program','holistic-foundations',ARRAY[recipient,gen_random_uuid()]);
    ASSERT false,'Stale roster accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  ASSERT public.assign_habit_template(t,'program','holistic-foundations',ARRAY[recipient])=1;
  ASSERT public.assign_habit_template(t,'member',recipient::text,ARRAY[recipient])=0;
  SELECT * INTO STRICT h FROM public.client_habits WHERE standard_habit_id=t;
  ASSERT public.edit_coaching_habit(recipient,h.id,h.updated_at,'Test edit',null,'daily',3,'times')=h.id;
  ASSERT (SELECT frequency='weekly' AND target_per_period=2 FROM public.standard_habits WHERE id=t);
  ASSERT (SELECT frequency='daily' AND target_per_period=3 FROM public.client_habits WHERE id=h.id);
  BEGIN
    PERFORM public.edit_coaching_habit(recipient,h.id,h.updated_at,'Stale edit',null,'daily',1,null);
    ASSERT false,'Stale edit accepted';
  EXCEPTION WHEN serialization_failure THEN NULL; END;
  BEGIN
    PERFORM public.edit_coaching_habit(gen_random_uuid(),h.id,h.updated_at,'Wrong client',null,'daily',1,null);
    ASSERT false,'Cross-contact edit accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.edit_coaching_habit(recipient,h.id,h.updated_at,'Invalid',null,'daily',0,null);
    ASSERT false,'Invalid target accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  PERFORM set_config('request.jwt.claim.sub','58141214-0000-4000-8000-000000000002',true);
  ASSERT NOT EXISTS(SELECT FROM public.habit_assignment_targets());
  ASSERT NOT EXISTS(SELECT FROM public.standard_habits);
  BEGIN
    PERFORM public.edit_coaching_habit(recipient,h.id,h.updated_at,'Member edit',null,'daily',3,null);
    ASSERT false,'Member edit accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.get_my_habit_progress(current_date,'UTC');
    ASSERT false,'Access accepted without a completed activation';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$$;
RESET ROLE;

-- Isolate the calculation after verifying the unmodified paid-access gate.
-- Only the two test actors participate. Stub the optional Home schema here.
CREATE OR REPLACE FUNCTION private.habit_member_access(p_contact_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS(SELECT FROM public.client_access a WHERE a.user_id=auth.uid()
    AND a.contact_id=p_contact_id AND a.status='active');
$$;
CREATE TABLE private.health_missions(id uuid DEFAULT gen_random_uuid(),membership_id uuid,contact_id uuid);
CREATE TABLE private.health_mission_habits(id uuid DEFAULT gen_random_uuid(),mission_id uuid);
CREATE TABLE private.health_mission_checkins(habit_id uuid,updated_at timestamptz,member_user_id uuid,completed boolean,checkin_date date, local_calendar boolean);
INSERT INTO private.health_missions(membership_id,contact_id)
SELECT membership_id,contact_id FROM public.client_access WHERE user_id='58141214-0000-4000-8000-000000000002';
INSERT INTO private.health_mission_habits(mission_id) SELECT id FROM private.health_missions;
INSERT INTO private.health_mission_checkins SELECT id,now()-days*interval '1 day',
  '58141214-0000-4000-8000-000000000002',true,current_date-days,false FROM private.health_mission_habits
  CROSS JOIN (VALUES (1),(4)) offsets(days);
INSERT INTO public.achievement_catalog(achievement_key,title,description)
  VALUES ('first_checkin','First check-in','Test only') ON CONFLICT DO NOTHING;
UPDATE public.client_habits SET starts_on=current_date-6;
INSERT INTO public.habit_checkins(habit_id,contact_id,checkin_date,value,created_by,source)
SELECT id,contact_id,current_date-offset_days,amount,'58141214-0000-4000-8000-000000000002','member'
  FROM public.client_habits CROSS JOIN (VALUES (0,3),(1,3),(2,1),(3,3),(-1,3)) checks(offset_days,amount);
SET LOCAL ROLE authenticated;
DO $$
DECLARE progress jsonb;
BEGIN
  progress:=public.get_my_habit_progress(current_date,'UTC');
  ASSERT progress->>'streak'='2','One credit for each consecutive completed date';
  ASSERT progress->>'dashboard_level'='4','Include mission days. No credit for partial, duplicate or future dates';
  ASSERT progress#>>'{habits,0,completed}'='true';
  PERFORM set_config('request.jwt.claim.sub','58141214-0000-4000-8000-000000000003',true);
  progress:=public.get_my_habit_progress(current_date,'UTC');
  ASSERT progress->>'streak'='0' AND progress->>'dashboard_level'='0';
  ASSERT progress->'habits'='[]'::jsonb;
END;
$$;

-- Raising today's target cannot remove credit for prior completed days.
SELECT set_config('request.jwt.claim.sub','58141214-0000-4000-8000-000000000001',true);
SELECT public.edit_coaching_habit(contact_id,id,updated_at,title,category,'daily',4,unit) FROM public.client_habits;
SELECT set_config('request.jwt.claim.sub','58141214-0000-4000-8000-000000000002',true);
DO $$
DECLARE progress jsonb := public.get_my_habit_progress(current_date,'UTC');
BEGIN
  ASSERT progress->>'streak'='1','Yesterday remains credited while today is open';
  ASSERT progress->>'dashboard_level'='3','Previous completions are preserved';
  ASSERT progress#>>'{habits,0,completed}'='false';
END;
$$;
RESET ROLE;
INSERT INTO private.health_mission_checkins SELECT id,now(),
  '58141214-0000-4000-8000-000000000002',false,current_date-4,true FROM private.health_mission_habits;
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  ASSERT public.get_my_habit_progress(current_date,'UTC')->>'dashboard_level'='2','Local undo supersedes old mission completion';
END;
$$;
ROLLBACK;
