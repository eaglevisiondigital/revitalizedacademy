-- Compare the previous member dashboard with the coach-visible metrics on the same fixture.
\set ON_ERROR_STOP on
begin;
-- Local PG17 only. No fixtures are written to the hosted database.
CREATE SCHEMA private;
CREATE SCHEMA auth;
CREATE ROLE authenticated;
CREATE ROLE anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.synthetic_actor', true),'')::uuid $$;
CREATE TABLE public.contacts(id uuid primary key, first_name text);
CREATE TABLE public.journey_enrollment_activations(id uuid primary key, access_status text, fixture_entitled bool);
CREATE TABLE public.client_memberships(id uuid primary key, activation_id uuid, status text);
CREATE TABLE public.client_access(user_id uuid, contact_id uuid, membership_id uuid,status text,needs_onboarding_claim bool, activated_at timestamptz,updated_at timestamptz);
CREATE TABLE public.staff_access(user_id uuid, status text, role text, fixture_private_permission bool);
CREATE TABLE public.client_coach_assignments(coach_user_id uuid, contact_id uuid, status text, membership_id uuid, ended_at timestamptz);
CREATE TABLE public.household_members(contact_id uuid, status text, date_of_birth date, relationship_type text);
CREATE TABLE public.client_habits(id uuid,contact_id uuid, title text,frequency text,status text,starts_on date,ends_on date, target_per_period numeric,unit text);
CREATE TABLE public.habit_checkins(id uuid,habit_id uuid, contact_id uuid, checkin_date date,value numeric);
CREATE TABLE public.wellness_score_snapshots(id uuid,contact_id uuid,score numeric,score_type text,calculated_at timestamptz);
CREATE TABLE public.client_meal_plan_items(id uuid,meal_plan_id uuid,contact_id uuid,recipe_id uuid,scheduled_date date,meal_slot text,custom_title text,status text,sort_order int);
CREATE TABLE public.client_meal_plans(id uuid,contact_id uuid,status text);
CREATE TABLE public.recipes(id uuid,title text);
CREATE TABLE public.nutrition_logs(contact_id uuid, log_date date, source text, adherence_percent numeric);
CREATE TABLE public.my_conversations(conversation_id uuid,title text,unread_count int,last_message_preview text,last_message_at timestamptz,conversation_type text);
CREATE TABLE public.member_conversations(id uuid,contact_id uuid);
CREATE TABLE public.coaching_sessions(id uuid,contact_id uuid,appointment_id uuid,scheduled_start timestamptz,coach_user_id uuid,format text,status text);
CREATE TABLE public.journey_appointments(id uuid,contact_id uuid, appointment_type text,scheduled_start timestamptz,assigned_to uuid,format text,status text);
CREATE VIEW public.my_member_dashboard AS SELECT id contact_id,first_name FROM public.contacts;
CREATE TABLE public.client_course_enrollments(id uuid,contact_id uuid,course_id uuid,status text,progress_percent numeric,last_activity_at timestamptz);
CREATE TABLE public.learning_courses(id uuid,title text,status text);
CREATE TABLE public.staff_directory(user_id uuid,display_name text);
CREATE TABLE private.member_intake_checkpoints(membership_id uuid,contact_id uuid,item text,status text);

-- Leaf identity, entitlement, private-intake and mission services use synthetic inputs.
CREATE FUNCTION private.active_staff_session() RETURNS bool LANGUAGE sql STABLE AS $$ SELECT EXISTS (select from public.staff_access where user_id=auth.uid() and status='active') $$;
CREATE FUNCTION private.staff_can_access_contact(uuid,uuid) RETURNS bool LANGUAGE sql STABLE AS $$ SELECT EXISTS (select from public.contacts where id=$2) $$;
CREATE FUNCTION private.staff_has_permission(uuid,text) RETURNS bool LANGUAGE sql STABLE AS $$ SELECT EXISTS (select from public.staff_access where user_id=$1 and ($2<>'health.private.view' or fixture_private_permission)) $$;
CREATE FUNCTION private.enrollment_gates_complete(public.journey_enrollment_activations) RETURNS bool LANGUAGE sql STABLE AS $$ SELECT $1.fixture_entitled $$;
CREATE FUNCTION private.member_intake_existing_items(uuid,uuid) RETURNS SETOF text LANGUAGE sql STABLE AS $$ SELECT 'height'::text $$;
CREATE FUNCTION private.health_mission_snapshot(uuid,uuid,bool,bool) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('can_manage',$3,'can_view_completion',$4) $$;

INSERT INTO public.contacts VALUES ('10000000-0000-4000-8000-000000000001','Fixture');
INSERT INTO public.journey_enrollment_activations VALUES('20000000-0000-4000-8000-000000000001','active',true);
INSERT INTO public.client_memberships VALUES('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','active');
INSERT INTO public.client_access VALUES('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','active',false,now(),now());
INSERT INTO public.staff_access VALUES('50000000-0000-4000-8000-000000000001','active','coach',true),('50000000-0000-4000-8000-000000000002','active','coach',true);
INSERT INTO public.client_coach_assignments VALUES('50000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','active','30000000-0000-4000-8000-000000000001',null);
INSERT INTO public.client_habits VALUES ('60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Water','daily','active',current_date-2,null,2,'glasses');
INSERT INTO public.habit_checkins SELECT gen_random_uuid(),'60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',current_date-n,2 FROM generate_series(0,2) AS n;
INSERT INTO public.wellness_score_snapshots VALUES(gen_random_uuid(),'10000000-0000-4000-8000-000000000001',73,'revitalized_health_score',now()),(gen_random_uuid(),'10000000-0000-4000-8000-000000000001',99,'revitalized_health_score',(current_date+2)::timestamptz);
INSERT INTO public.client_meal_plans VALUES('70000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','active');
INSERT INTO public.client_meal_plan_items VALUES(gen_random_uuid(),'70000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',null,current_date,'lunch','Fixture meal','completed',1);
INSERT INTO public.nutrition_logs VALUES('10000000-0000-4000-8000-000000000001',current_date,'member',75);
INSERT INTO public.learning_courses VALUES ('81000000-0000-4000-8000-000000000001','Fixture course','published');
INSERT INTO public.client_course_enrollments VALUES(gen_random_uuid(),'10000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000001','active',20,now());
INSERT INTO public.my_conversations VALUES('82000000-0000-4000-8000-000000000001','Fixture conversation',2,'Test message',now(),'coach_client');
INSERT INTO public.member_conversations VALUES('82000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001');
INSERT INTO public.coaching_sessions VALUES(gen_random_uuid(),'10000000-0000-4000-8000-000000000001',null,now()+interval '1 day','50000000-0000-4000-8000-000000000001','video','scheduled');
INSERT INTO public.staff_directory VALUES('50000000-0000-4000-8000-000000000001','Fixture coach');
INSERT INTO private.member_intake_checkpoints VALUES('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','age','completed');
GRANT USAGE ON SCHEMA public,private,auth TO authenticated;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
CREATE TEMP TABLE original_payloads(d DATE PRIMARY KEY,payload jsonb);
GRANT SELECT,INSERT ON original_payloads TO authenticated;

CREATE OR REPLACE FUNCTION private.habit_member_access(p_contact_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.client_access AS access
    JOIN public.client_memberships AS membership ON membership.id = access.membership_id
    JOIN public.journey_enrollment_activations AS activation ON activation.id = membership.activation_id
    WHERE access.user_id = (SELECT auth.uid())
      AND access.contact_id = p_contact_id
      AND access.status = 'active'
      AND NOT access.needs_onboarding_claim
      AND membership.status = 'active'
      AND activation.access_status = 'active'
      AND private.enrollment_gates_complete(activation)
  );
$function$;

CREATE OR REPLACE FUNCTION private.habit_staff_access(p_contact_id uuid, p_manage boolean, p_private boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
  SELECT private.active_staff_session()
    AND private.staff_can_access_contact(auth.uid(), p_contact_id)
    AND private.staff_has_permission(auth.uid(), CASE WHEN p_manage THEN 'coaching.manage' ELSE 'coaching.view' END)
    AND (NOT p_private OR private.staff_has_permission(auth.uid(), 'health.private.view'))
    AND EXISTS (
      SELECT 1 FROM public.staff_access AS staff
      WHERE staff.user_id = (SELECT auth.uid())
        AND (
          staff.role IN ('owner', 'admin')
          OR (staff.role = 'coach' AND EXISTS (
            SELECT 1 FROM public.client_coach_assignments AS assignment
            WHERE assignment.coach_user_id = staff.user_id
              AND assignment.contact_id = p_contact_id
              AND assignment.status = 'active'
          ))
        )
    );
$function$;

CREATE OR REPLACE FUNCTION private.client_surface_contact()
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT access.contact_id
  FROM public.client_access AS access
  WHERE access.user_id = (SELECT auth.uid())
    AND private.habit_member_access(access.contact_id)
  ORDER BY access.activated_at DESC NULLS LAST, access.updated_at DESC, access.contact_id
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION private.client_surface_staff_access(p_contact_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT private.habit_staff_access(p_contact_id, false, true)
    -- The shared production schema has no guardian consent read for this
    -- surface. Keep known minors in the existing consent-aware workflow.
    AND NOT EXISTS (
      SELECT 1 FROM public.household_members AS member
      WHERE member.contact_id = p_contact_id AND member.status = 'active'
        AND (
          member.date_of_birth > (current_date - interval '18 years')::date
          OR (member.date_of_birth IS NULL AND member.relationship_type IN ('child', 'dependent'))
        )
    );
$function$;

CREATE OR REPLACE FUNCTION private.client_surface_daily_habits(p_contact_id uuid, p_start_date date, p_end_date date)
 RETURNS TABLE(day date, habit_id uuid, name text, value numeric, target numeric, unit text, completed boolean, active boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  WITH date_bounds AS MATERIALIZED (
    SELECT p_start_date AS start_day, p_end_date AS end_day
    WHERE p_start_date >= date '0001-01-01' - 89 AND p_end_date <= current_date + 1
      AND p_start_date <= p_end_date
  ), days AS (
    SELECT start_day + offset_day AS day
    FROM date_bounds
    CROSS JOIN LATERAL generate_series(0, least(end_day - start_day, 89)) AS offset_day
  )
  SELECT days.day, habit.id, habit.title, coalesce(checkin.value, 0), habit.target_per_period,
    habit.unit, coalesce(checkin.value >= habit.target_per_period, false), habit.status = 'active'
  FROM public.client_habits AS habit
  CROSS JOIN days
  LEFT JOIN public.habit_checkins AS checkin
    ON checkin.habit_id = habit.id AND checkin.contact_id = habit.contact_id AND checkin.checkin_date = days.day
  WHERE habit.contact_id = p_contact_id AND habit.frequency = 'daily'
    -- Past check-ins remain visible after a habit is paused or completed.
    AND (habit.status = 'active' OR checkin.id IS NOT NULL)
    AND habit.starts_on <= days.day AND (habit.ends_on IS NULL OR habit.ends_on >= days.day)
    AND (p_contact_id = (SELECT private.client_surface_contact()) OR (SELECT private.client_surface_staff_access(p_contact_id)));
$function$;

CREATE OR REPLACE FUNCTION private.health_mission_staff_membership(p_contact_id uuid, p_manage boolean)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT access.membership_id
  FROM public.client_access access
  JOIN public.client_memberships membership ON membership.id = access.membership_id
  JOIN public.journey_enrollment_activations activation ON activation.id = membership.activation_id
  JOIN public.staff_access staff ON staff.user_id = (SELECT auth.uid()) AND staff.status = 'active'
  WHERE auth.uid() IS NOT NULL AND access.contact_id = p_contact_id
    AND access.status = 'active' AND NOT access.needs_onboarding_claim
    AND membership.status = 'active' AND activation.access_status = 'active'
    AND private.enrollment_gates_complete(activation)
    AND private.habit_staff_access(p_contact_id, p_manage, false)
    AND (
      staff.role IN ('owner', 'admin')
      OR EXISTS (
        SELECT 1
        FROM public.client_coach_assignments assignment
        WHERE assignment.coach_user_id = staff.user_id
          AND assignment.contact_id = access.contact_id
          AND assignment.status = 'active' AND assignment.ended_at IS NULL
          AND (assignment.membership_id IS NULL OR assignment.membership_id = membership.id)
      )
    );
$function$;

CREATE OR REPLACE FUNCTION public.get_my_client_dashboard(p_date date DEFAULT CURRENT_DATE)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  contact uuid := private.client_surface_contact();
  result jsonb;
BEGIN
  IF contact IS NULL THEN
    RAISE EXCEPTION 'Active member access is required' USING ERRCODE = '42501';
  END IF;
  IF p_date IS NULL OR NOT isfinite(p_date)
    OR p_date < date '0001-01-01' OR p_date > current_date + 1 THEN
    RAISE EXCEPTION 'A valid dashboard date is required' USING ERRCODE = '22023';
  END IF;

  WITH daily_habits AS MATERIALIZED (
    SELECT * FROM private.client_surface_daily_habits(contact, p_date - 29, p_date)
    WHERE active OR day < p_date
  ), habit_days AS (
    SELECT day, bool_and(completed) AS all_completed FROM daily_habits GROUP BY day
  ), meals AS (
    SELECT item.id, coalesce(recipe.title, item.custom_title) AS name, item.meal_slot,
      array_position(ARRAY['breakfast', 'lunch', 'dinner', 'snack'], item.meal_slot) AS slot_order,
      item.status = 'completed' AS completed, item.sort_order
    FROM public.client_meal_plan_items AS item
    JOIN public.client_meal_plans AS plan ON plan.id = item.meal_plan_id AND plan.contact_id = item.contact_id
    LEFT JOIN public.recipes AS recipe ON recipe.id = item.recipe_id
    WHERE item.contact_id = contact AND item.scheduled_date = p_date AND plan.status IN ('active', 'completed')
  ), nutrition_log AS (
    SELECT count(*) AS entries, round(avg(log.adherence_percent), 1) AS average_adherence
    FROM public.nutrition_logs AS log
    WHERE log.contact_id = contact AND log.log_date = p_date AND log.source = 'member'
  ), conversations AS MATERIALIZED (
    SELECT summary.conversation_id, summary.title, summary.unread_count,
      summary.last_message_preview, summary.last_message_at
    FROM public.my_conversations AS summary
    JOIN public.member_conversations AS conversation ON conversation.id = summary.conversation_id
    WHERE conversation.contact_id = contact AND summary.conversation_type IN ('coach_client', 'support')
  ), coaching AS (
    SELECT session.id, session.scheduled_start, session.coach_user_id AS coach_id, session.format
    FROM public.coaching_sessions AS session
    WHERE session.contact_id = contact AND session.status = 'scheduled'
      AND session.scheduled_start >= now()
    UNION ALL
    SELECT appointment.id, appointment.scheduled_start, appointment.assigned_to, appointment.format
    FROM public.journey_appointments AS appointment
    WHERE appointment.contact_id = contact AND appointment.appointment_type = 'coaching_session'
      AND appointment.status = 'scheduled' AND appointment.scheduled_start >= now()
      AND NOT EXISTS (
        SELECT 1 FROM public.coaching_sessions AS session
        WHERE session.contact_id = contact AND session.appointment_id = appointment.id
          AND session.status = 'scheduled'
      )
  )
  SELECT jsonb_build_object(
    'first_name', (SELECT dashboard.first_name FROM public.my_member_dashboard AS dashboard WHERE dashboard.contact_id = contact),
    'date', p_date,
    'habits', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', habit.habit_id, 'name', habit.name, 'completed', habit.completed, 'value', habit.value,
        'target', habit.target, 'unit', habit.unit
      ) ORDER BY habit.name, habit.habit_id)
      FROM daily_habits AS habit WHERE habit.day = p_date
    ), '[]'::jsonb),
    'nutrition', (
      SELECT jsonb_build_object(
        'planned', (SELECT count(*) FROM meals), 'completed', (SELECT count(*) FROM meals WHERE meals.completed),
        'logged_entries', nutrition_log.entries, 'average_logged_adherence', nutrition_log.average_adherence,
        'meals', coalesce((
          SELECT jsonb_agg(jsonb_build_object('name', name, 'slot', meal_slot, 'completed', completed) ORDER BY sort_order, slot_order, name, id)
          FROM meals
        ), '[]'::jsonb)
      ) FROM nutrition_log
    ),
    'course', (
      SELECT jsonb_build_object('title', course.title, 'progress_percent', enrollment.progress_percent, 'course_id', course.id)
      FROM public.client_course_enrollments AS enrollment
      JOIN public.learning_courses AS course ON course.id = enrollment.course_id
      WHERE enrollment.contact_id = contact AND enrollment.status = 'active' AND course.status = 'published'
      ORDER BY enrollment.last_activity_at DESC NULLS LAST, course.title, enrollment.id
      LIMIT 1
    ),
    'unread_messages', (SELECT coalesce(sum(unread_count), 0) FROM conversations),
    'messages', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', conversation_id, 'title', title, 'unread_count', unread_count, 'preview', last_message_preview
      ) ORDER BY (unread_count > 0) DESC, last_message_at DESC NULLS LAST, conversation_id)
      FROM (
        SELECT * FROM conversations ORDER BY (unread_count > 0) DESC, last_message_at DESC NULLS LAST, conversation_id
        LIMIT 10
      ) AS recent
    ), '[]'::jsonb),
    'next_coaching', (
      SELECT jsonb_build_object('date', coaching.scheduled_start, 'coach_name', coach.display_name, 'format', coaching.format)
      FROM coaching LEFT JOIN public.staff_directory AS coach ON coach.user_id = coaching.coach_id
      ORDER BY coaching.scheduled_start, coaching.id LIMIT 1
    ),
    'health_score', (
      SELECT score.score FROM public.wellness_score_snapshots AS score
      WHERE score.contact_id = contact AND score.score_type = 'revitalized_health_score'
        AND score.calculated_at < ((p_date + 1)::timestamp AT TIME ZONE 'UTC')
      ORDER BY score.calculated_at DESC, score.id LIMIT 1
    ),
    'streak', (
      SELECT CASE WHEN EXISTS (SELECT 1 FROM habit_days) THEN count(*) END
      FROM habit_days AS day
      WHERE day.all_completed AND day.day > coalesce((
        SELECT max(expected.day)
        FROM generate_series(0, 29) AS offset_day
        CROSS JOIN LATERAL (SELECT p_date - offset_day AS day) AS expected
        LEFT JOIN habit_days AS recorded USING (day)
        WHERE recorded.all_completed IS DISTINCT FROM true
      ), p_date - 30)
    )
  ) INTO result;
  RETURN result;
END;
$function$;

set role authenticated;
select set_config('test.synthetic_actor','40000000-0000-4000-8000-000000000001',false);
insert into original_payloads
select current_date - n, public.get_my_client_dashboard(current_date - n) from generate_series(-1,1) as n;
reset role;
\ir ../../../supabase/migrations/20261211161339_coach_client_home.sql
SET ROLE authenticated;
SELECT set_config('test.synthetic_actor','40000000-0000-4000-8000-000000000001',false);
DO $$ DECLARE d date; orig jsonb; v jsonb; BEGIN
 FOR d,orig IN SELECT * FROM original_payloads LOOP
  v:=public.get_my_client_dashboard(d);
  IF v IS DISTINCT FROM orig THEN RAISE 'Member before/after mismatch at %',d; END IF;
 END LOOP;
 v:=public.get_my_client_dashboard();
 IF (v->>'streak')::int<>3 OR (v->>'health_score')::int<>73 OR jsonb_array_length(v->'habits')<>1
   OR (v#>>'{nutrition,completed}')::int<>1 OR (v->>'unread_messages')::int<>2 THEN RAISE 'Nonempty member fixture expected'; END IF;
 BEGIN PERFORM public.get_my_client_dashboard(current_date+2); RAISE 'Future date accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
SELECT set_config('test.synthetic_actor','50000000-0000-4000-8000-000000000001',false);
DO $$ DECLARE coach jsonb; own jsonb; BEGIN
 coach:=public.get_coach_client_dashboard('10000000-0000-4000-8000-000000000001',current_date);
 SELECT payload INTO own FROM original_payloads WHERE d=current_date;
 IF (coach->'habits',coach->'health_score',coach->'streak',coach->'first_name') IS DISTINCT FROM
   (own->'habits',own->'health_score',own->'streak',own->'first_name') OR
   (coach#>>'{health_mission,can_manage}')::bool OR NOT(coach#>>'{health_mission,can_view_completion}')::bool OR
   coach#>>'{intake,height}'<>'completed' OR coach#>>'{intake,age}'<>'completed' OR coach#>>'{intake,weight}'<>'pending' THEN RAISE 'Coach payload mismatch'; END IF;
END $$;
CREATE FUNCTION pg_temp.check_denied() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF private.coach_client_home_membership('10000000-0000-4000-8000-000000000001') IS NOT NULL THEN RAISE 'membership leaked'; END IF;
 BEGIN PERFORM public.get_coach_client_dashboard('10000000-0000-4000-8000-000000000001',current_date);
 RAISE 'Coach RPC leaked'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM private.client_home_metrics('10000000-0000-4000-8000-000000000001',current_date);
 RAISE 'Private metrics leaked'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('test.synthetic_actor','50000000-0000-4000-8000-000000000002',false);
SELECT pg_temp.check_denied();
SELECT set_config('test.synthetic_actor','50000000-0000-4000-8000-000000000001',false);
RESET ROLE;
INSERT INTO public.household_members VALUES('10000000-0000-4000-8000-000000000001','active',current_date - 17*365,'child');
SET ROLE authenticated; SELECT pg_temp.check_denied(); RESET ROLE;
UPDATE public.household_members SET date_of_birth=null;
SET ROLE authenticated; SELECT pg_temp.check_denied(); RESET ROLE;
TRUNCATE public.household_members;
UPDATE public.client_coach_assignments SET ended_at=now();
SET ROLE authenticated; SELECT pg_temp.check_denied(); RESET ROLE;
UPDATE public.client_coach_assignments SET ended_at=null, membership_id=gen_random_uuid();
SET ROLE authenticated; SELECT pg_temp.check_denied(); RESET ROLE;
UPDATE public.client_coach_assignments SET membership_id='30000000-0000-4000-8000-000000000001';
UPDATE public.journey_enrollment_activations SET fixture_entitled=false;
SET ROLE authenticated; SELECT pg_temp.check_denied(); RESET ROLE;
UPDATE public.journey_enrollment_activations SET fixture_entitled=true;
UPDATE public.staff_access SET fixture_private_permission=false;
SET ROLE authenticated; SELECT pg_temp.check_denied(); RESET ROLE;
SELECT 'PASS: exact member JSON across three dates; assigned adult coach match; minor incl unknown age, unassigned coach, ended assignment, wrong membership, closed entitlement and missing private-health permission denied' proof;

rollback;
