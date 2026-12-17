-- LOCAL TEST ONLY. Names and fixtures are synthetic. The Health Mission
-- functions below are schema-only Dec 16 definitions, absent from the Sept
-- recovery baseline. Their prosrc hashes are checked by the forward SQL.
create table private.health_missions(
  id uuid primary key default gen_random_uuid(), contact_id uuid, membership_id uuid, starts_on date,
  created_by uuid, updated_by uuid, created_at timestamptz default now(), updated_at timestamptz default now(),
  unique (membership_id,contact_id));
create table private.health_mission_milestones(mission_id uuid,end_day int,target text,primary key(mission_id,end_day));
create table private.health_mission_habits(
  id uuid primary key default gen_random_uuid(),mission_id uuid,end_day int,position int,title text,
  unique(mission_id,end_day,position));
create table private.health_mission_checkins(
  habit_id uuid,checkin_date date,completed boolean,member_user_id uuid,updated_at timestamptz default now(),
  primary key(habit_id,checkin_date));
alter table private.health_mission_checkins enable row level security;

-- Only substitute the activation fixture in this disposable database.
-- Membership, contact, authorization, stale-day and revision checks are run
-- under the authenticated database role, including wrong-actor tests.
create or replace function private.habit_member_access(p_contact_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from public.client_access ca where ca.user_id=auth.uid() and ca.contact_id=p_contact_id and ca.status='active');
$$;
create function private.member_intake_subject() returns table(membership_id uuid,contact_id uuid)
language sql stable security definer set search_path='' as $$
  select ca.membership_id,ca.contact_id from public.client_access ca where ca.user_id=auth.uid() and ca.status='active';
$$;
create function private.health_mission_staff_membership(uuid,boolean) returns uuid language sql as $$
  select null::uuid;
$$;

CREATE OR REPLACE FUNCTION private.health_mission_milestone_is_editable(p_mission private.health_missions, p_end_day integer, p_can_manage boolean, p_can_view_completion boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT p_can_manage AND (
    current_date < p_mission.starts_on + p_end_day - 10
    OR (current_date <= p_mission.starts_on + p_end_day - 1 AND p_can_view_completion AND NOT EXISTS (
      SELECT 1 FROM private.health_mission_habits habit
      JOIN private.health_mission_checkins checkin ON checkin.habit_id = habit.id
      WHERE habit.mission_id = p_mission.id AND habit.end_day = p_end_day
    ))
  );
$function$;

CREATE OR REPLACE FUNCTION private.health_mission_snapshot(p_contact_id uuid, p_membership_id uuid, p_can_manage boolean, p_can_view_completion boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'id', mission.id,
    'starts_on', mission.starts_on,
    'ends_on', mission.starts_on + 39,
    'today', current_date,
    'current_day', least(40, greatest(0, current_date - mission.starts_on + 1)),
    'state', CASE WHEN current_date < mission.starts_on THEN 'upcoming'
      WHEN current_date > mission.starts_on + 39 THEN 'ended' ELSE 'active' END,
    'can_manage', p_can_manage,
    'can_edit_start', p_can_manage AND current_date < mission.starts_on,
    'can_view_completion', p_can_view_completion,
    'milestones', (
      SELECT jsonb_agg(jsonb_build_object(
        'day', milestone.end_day,
        'start_day', milestone.end_day - 9,
        'target', milestone.target,
        'status', CASE WHEN current_date < mission.starts_on + milestone.end_day - 10 THEN 'upcoming'
          WHEN current_date > mission.starts_on + milestone.end_day - 1 THEN 'elapsed' ELSE 'active' END,
        'can_edit', private.health_mission_milestone_is_editable(mission, milestone.end_day,
          p_can_manage, p_can_view_completion),
        'habits', (
          SELECT jsonb_agg(jsonb_build_object(
            'id', habit.id,
            'title', habit.title,
            'target_days', 10,
            'done_today', CASE WHEN p_can_view_completion THEN coalesce(progress.done_today, false) END,
            'completed_days', CASE WHEN p_can_view_completion THEN coalesce(progress.completed_days, 0) END
          ) ORDER BY habit.position)
          FROM private.health_mission_habits habit
          LEFT JOIN LATERAL (
            SELECT bool_or(checkin.checkin_date = current_date AND checkin.completed) AS done_today,
              count(*) FILTER (WHERE checkin.completed) AS completed_days
            FROM private.health_mission_checkins checkin
            WHERE p_can_view_completion AND checkin.habit_id = habit.id
          ) progress ON true
          WHERE habit.mission_id = mission.id AND habit.end_day = milestone.end_day
        )
      ) ORDER BY milestone.end_day)
      FROM private.health_mission_milestones milestone
      WHERE milestone.mission_id = mission.id
    )
  )
  FROM private.health_missions mission
  WHERE mission.contact_id = p_contact_id AND mission.membership_id = p_membership_id;
$function$;

CREATE OR REPLACE FUNCTION private.get_my_health_mission()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT private.health_mission_snapshot(subject.contact_id, subject.membership_id, false, true)
  FROM private.member_intake_subject() subject;
$function$;

CREATE OR REPLACE FUNCTION private.set_my_health_mission_habit(p_habit_id uuid, p_completed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  mission private.health_missions%rowtype;
  milestone_day integer;
BEGIN
  IF p_habit_id IS NULL OR p_completed IS NULL THEN
    RAISE EXCEPTION 'Choose a habit and completion status' USING ERRCODE = '22023';
  END IF;

  SELECT m.* INTO mission
  FROM private.member_intake_subject() subject
  JOIN private.health_missions m ON m.membership_id = subject.membership_id AND m.contact_id = subject.contact_id
  JOIN private.health_mission_habits h ON h.mission_id = m.id AND h.id = p_habit_id
  FOR UPDATE OF m;

  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM private.member_intake_subject() subject
    WHERE subject.membership_id = mission.membership_id AND subject.contact_id = mission.contact_id
  ) THEN RAISE EXCEPTION 'Health Mission habit is unavailable' USING ERRCODE = '42501'; END IF;

  SELECT h.end_day INTO STRICT milestone_day FROM private.health_mission_habits h WHERE h.id = p_habit_id;
  IF current_date NOT BETWEEN mission.starts_on + milestone_day - 10 AND mission.starts_on + milestone_day - 1 THEN
    RAISE EXCEPTION 'Only habits in today’s milestone can be checked off' USING ERRCODE = '22023';
  END IF;

  INSERT INTO private.health_mission_checkins(habit_id, checkin_date, completed, member_user_id)
  VALUES (p_habit_id, current_date, p_completed, auth.uid())
  ON CONFLICT (habit_id, checkin_date) DO UPDATE SET
    completed = excluded.completed, member_user_id = excluded.member_user_id, updated_at = now()
  WHERE private.health_mission_checkins.completed IS DISTINCT FROM excluded.completed
    OR private.health_mission_checkins.member_user_id IS DISTINCT FROM excluded.member_user_id;

  RETURN private.health_mission_snapshot(mission.contact_id, mission.membership_id, false, true);
END;
$function$;

CREATE OR REPLACE FUNCTION private.set_client_health_mission(p_contact_id uuid, p_starts_on date, p_milestones jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  scope_membership_id uuid;
  mission private.health_missions%rowtype;
  item jsonb;
  end_day integer;
  target text;
  titles text[];
  existing_target text;
  existing_titles text[];
  can_view_completion boolean;
BEGIN
  scope_membership_id := private.health_mission_staff_membership(p_contact_id, true);
  IF scope_membership_id IS NULL THEN
    RAISE EXCEPTION 'Health Mission is outside the current staff scope' USING ERRCODE = '42501';
  END IF;

  IF p_starts_on IS NULL OR p_starts_on NOT BETWEEN date '0001-01-01' AND date '9999-11-22'
    OR jsonb_typeof(p_milestones) IS DISTINCT FROM 'array'
  THEN RAISE EXCEPTION 'Provide a start date and milestones for Day 10, 20, 30 and 40' USING ERRCODE = '22023'; END IF;
  IF jsonb_array_length(p_milestones) <> 4 OR octet_length(p_milestones::text) > 150000 OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_milestones) element
    WHERE jsonb_typeof(element) <> 'object'
      OR coalesce(element->'day' NOT IN ('10'::jsonb, '20'::jsonb, '30'::jsonb, '40'::jsonb), true)
  ) OR (SELECT count(DISTINCT element->'day') FROM jsonb_array_elements(p_milestones) element) <> 4
  THEN RAISE EXCEPTION 'Enter each milestone day exactly once' USING ERRCODE = '22023'; END IF;

  INSERT INTO private.health_missions(contact_id, membership_id, starts_on, created_by, updated_by)
  VALUES (p_contact_id, scope_membership_id, p_starts_on, auth.uid(), auth.uid())
  ON CONFLICT (membership_id, contact_id) DO NOTHING;

  SELECT stored.* INTO STRICT mission FROM private.health_missions stored
  WHERE stored.contact_id = p_contact_id AND stored.membership_id = scope_membership_id
  FOR UPDATE;
  IF private.health_mission_staff_membership(p_contact_id, true) IS DISTINCT FROM scope_membership_id THEN
    RAISE EXCEPTION 'Health Mission staff scope changed' USING ERRCODE = '42501';
  END IF;
  IF p_starts_on <> mission.starts_on AND current_date >= mission.starts_on THEN
    RAISE EXCEPTION 'The mission start date is locked once Day 1 begins' USING ERRCODE = '22023';
  END IF;
  can_view_completion := private.habit_staff_access(p_contact_id, false, true);

  FOR item IN SELECT element FROM jsonb_array_elements(p_milestones) element ORDER BY (element->>'day')::integer LOOP
    end_day := (item->>'day')::integer;
    IF jsonb_typeof(item->'target') IS DISTINCT FROM 'string'
      OR jsonb_typeof(item->'habits') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'Each milestone needs a target and four habit names' USING ERRCODE = '22023'; END IF;
    target := btrim(item->>'target', E' \n\r\t\f\013');
    IF char_length(target) NOT BETWEEN 1 AND 2000 OR jsonb_array_length(item->'habits') <> 4 OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(item->'habits') title WHERE jsonb_typeof(title) <> 'string'
    ) THEN RAISE EXCEPTION 'Enter a target of up to 2000 characters and four habit names' USING ERRCODE = '22023'; END IF;

    SELECT array_agg(btrim(habit.value, E' \n\r\t\f\013') ORDER BY habit.position)
    INTO titles
    FROM jsonb_array_elements_text(item->'habits') WITH ORDINALITY habit(value, position);
    IF EXISTS (SELECT 1 FROM unnest(titles) title WHERE char_length(title) NOT BETWEEN 1 AND 1000)
      OR (SELECT count(DISTINCT lower(regexp_replace(title, '\s+', ' ', 'g'))) FROM unnest(titles) title) <> 4
    THEN RAISE EXCEPTION 'Enter four distinct habit names of up to 1000 characters for each milestone' USING ERRCODE = '22023'; END IF;

    SELECT stored.target INTO existing_target FROM private.health_mission_milestones stored
    WHERE stored.mission_id = mission.id AND stored.end_day = (item->>'day')::integer;
    SELECT array_agg(stored.title ORDER BY stored.position) INTO existing_titles FROM private.health_mission_habits stored
    WHERE stored.mission_id = mission.id AND stored.end_day = (item->>'day')::integer;

    IF existing_target IS DISTINCT FROM target OR existing_titles IS DISTINCT FROM titles THEN
      IF existing_target IS NOT NULL
        AND NOT private.health_mission_milestone_is_editable(mission, end_day, true, can_view_completion)
      THEN RAISE EXCEPTION 'This milestone is locked. Future milestones remain editable.' USING ERRCODE = '22023'; END IF;

      INSERT INTO private.health_mission_milestones(mission_id, end_day, target)
      VALUES (mission.id, end_day, target)
      ON CONFLICT ON CONSTRAINT health_mission_milestones_pkey DO UPDATE SET target = excluded.target;

      INSERT INTO private.health_mission_habits(mission_id, end_day, position, title)
      SELECT mission.id, end_day, habit.position, habit.title
      FROM unnest(titles) WITH ORDINALITY habit(title, position)
      ON CONFLICT ON CONSTRAINT health_mission_habits_mission_id_end_day_position_key DO UPDATE SET title = excluded.title;
    END IF;
  END LOOP;

  UPDATE private.health_missions
  SET starts_on = p_starts_on, updated_by = auth.uid(), updated_at = now()
  WHERE id = mission.id;

  RETURN private.health_mission_snapshot(p_contact_id, scope_membership_id, true, can_view_completion);
END;
$function$;
grant execute on function private.get_my_health_mission(),private.set_my_health_mission_habit(uuid,boolean) to authenticated;
revoke all on function private.health_mission_snapshot(uuid,uuid,boolean,boolean) from public,anon,authenticated,service_role;
