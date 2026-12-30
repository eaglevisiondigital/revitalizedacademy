-- Local tests only. Extend member-days.sql to the TEST schema that precedes
-- the schedule change. The clock, assignment gate, milestone guard, staff
-- reader, snapshot and setter below retain their original function bodies.
-- Activation and staff permission inputs are synthetic.
alter table private.health_mission_checkins
  add column local_calendar boolean not null default false,
  drop constraint health_mission_checkins_pkey,
  add primary key(habit_id,checkin_date,local_calendar);
alter table private.health_missions add column last_checkin_zone text;
alter table private.health_mission_milestones
  add column focus_areas text not null default '', add column recommendations text not null default '';
create table private.health_mission_edits (
  id bigint generated always as identity primary key, mission_id uuid not null, end_day integer not null,
  changed_by uuid not null, previous_content jsonb not null
);
create table public.journey_enrollment_activations(id uuid, access_status text, gates_complete boolean);
create table public.client_memberships(id uuid, activation_id uuid, status text);
create table public.client_coach_assignments(
  coach_user_id uuid, contact_id uuid, membership_id uuid, status text, ended_at timestamptz
);
create table public.staff_access(user_id uuid, role text, status text, manage boolean, view_health boolean);
create function private.enrollment_gates_complete(public.journey_enrollment_activations)
returns boolean language sql stable as $$ select $1.gates_complete $$;
create function private.habit_staff_access(p_contact_id uuid,p_manage boolean,p_private boolean)
returns boolean language sql stable as $$
  select exists(select from public.staff_access s where s.user_id=auth.uid() and s.status='active'
    and (not p_manage or s.manage) and (not p_private or s.view_health));
$$;
create function private.browser_day(p_fallback text default 'UTC')
returns date language sql stable security invoker set search_path = '' as $$
  select (statement_timestamp() at time zone
    coalesce(nullif(current_setting('rva.browser_zone',true),''),p_fallback,'UTC'))::date;
$$;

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

CREATE OR REPLACE FUNCTION private.health_mission_milestone_is_editable(p_mission private.health_missions, p_end_day integer, p_can_manage boolean, p_can_view_completion boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT p_can_manage AND NOT EXISTS (
       SELECT 1 FROM private.health_mission_habits h JOIN private.health_mission_checkins ch ON ch.habit_id=h.id
       WHERE h.mission_id=p_mission.id AND h.end_day=p_end_day
     ) AND (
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
    'id', mission.id, 'revision', case when p_can_manage then mission.updated_at end,
    'starts_on', mission.starts_on,
    'ends_on', mission.starts_on + 39,
    'today', private.browser_day(mission.last_checkin_zone),
    'current_day', least(40, greatest(0, private.browser_day(mission.last_checkin_zone) - mission.starts_on + 1)),
    'state', CASE WHEN private.browser_day(mission.last_checkin_zone) < mission.starts_on THEN 'upcoming'
      WHEN private.browser_day(mission.last_checkin_zone) > mission.starts_on + 39 THEN 'ended' ELSE 'active' END,
    'can_manage', p_can_manage,
    'can_edit_start', p_can_manage AND current_date < mission.starts_on AND mission.last_checkin_zone IS NULL,
    'can_view_completion', p_can_view_completion,
    'milestones', (
      SELECT jsonb_agg(jsonb_build_object(
        'day', milestone.end_day,
        'start_day', milestone.end_day - 9,
        'target', milestone.target,
        'focus_areas', milestone.focus_areas,
        'recommendations', milestone.recommendations,
        'can_revise', p_can_manage and p_can_view_completion and
          private.browser_day(mission.last_checkin_zone) between mission.starts_on + milestone.end_day - 10
            and mission.starts_on + milestone.end_day - 1,
        'status', CASE WHEN private.browser_day(mission.last_checkin_zone) < mission.starts_on + milestone.end_day - 10 THEN 'upcoming'
          WHEN private.browser_day(mission.last_checkin_zone) > mission.starts_on + milestone.end_day - 1 THEN 'elapsed' ELSE 'active' END,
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
            SELECT bool_or(actual.day = private.browser_day(mission.last_checkin_zone)
                AND actual.completed) AS done_today,
              count(*) FILTER (WHERE actual.completed) AS completed_days
            FROM (
              SELECT DISTINCT ON (day)
                CASE WHEN ch.local_calendar THEN ch.checkin_date ELSE
                  (ch.updated_at AT TIME ZONE coalesce(nullif(current_setting('rva.browser_zone',true),''),
                    mission.last_checkin_zone,'UTC'))::date END AS day,
                ch.completed
              FROM private.health_mission_checkins ch
              WHERE p_can_view_completion AND ch.habit_id = habit.id
              ORDER BY day, ch.local_calendar DESC, ch.updated_at DESC
            ) actual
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

CREATE OR REPLACE FUNCTION private.set_client_health_mission(p_contact_id uuid, p_starts_on date, p_milestones jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  membership uuid;
  mission private.health_missions%rowtype;
  existing private.health_mission_milestones%rowtype;
  item jsonb;
  day_number integer;
  goal text;
  focus_text text;
  advice text;
  titles text[];
  previous_titles text[];
  can_view_completion boolean;
  today date;
  current_stage boolean;
begin
  membership := private.health_mission_staff_membership(p_contact_id,true);
  if membership is null then raise insufficient_privilege; end if;
  if p_starts_on is null or p_starts_on not between date '0001-01-01' and date '9999-11-22'
    or jsonb_typeof(p_milestones) is distinct from 'array' then raise invalid_parameter_value; end if;
  if jsonb_array_length(p_milestones)<>4 or octet_length(p_milestones::text)>250000 or exists (
    select from jsonb_array_elements(p_milestones) x where jsonb_typeof(x)<>'object'
      or coalesce(x->'day' not in ('10'::jsonb,'20'::jsonb,'30'::jsonb,'40'::jsonb),true))
    or (select count(distinct x->'day') from jsonb_array_elements(p_milestones) x)<>4
  then raise invalid_parameter_value; end if;

  insert into private.health_missions(contact_id,membership_id,starts_on,created_by,updated_by)
    values(p_contact_id,membership,p_starts_on,auth.uid(),auth.uid())
    on conflict (membership_id,contact_id) do nothing;
  select m.* into strict mission from private.health_missions m
    where m.contact_id=p_contact_id and m.membership_id=membership for update;
  if private.health_mission_staff_membership(p_contact_id,true) is distinct from membership then raise insufficient_privilege; end if;
  if p_starts_on<>mission.starts_on and (current_date>=mission.starts_on or mission.last_checkin_zone is not null)
    then raise exception 'The mission start date is locked once Day 1 begins.' using errcode='22023'; end if;

  can_view_completion := private.habit_staff_access(p_contact_id,false,true);
  today := private.browser_day(mission.last_checkin_zone);
  for item in select value from jsonb_array_elements(p_milestones) order by (value->>'day')::integer loop
    day_number := (item->>'day')::integer;
    if jsonb_typeof(item->'target') is distinct from 'string'
      or jsonb_typeof(item->'habits') is distinct from 'array'
      or (item ? 'focus_areas' and jsonb_typeof(item->'focus_areas')<>'string')
      or (item ? 'recommendations' and jsonb_typeof(item->'recommendations')<>'string')
    then raise invalid_parameter_value; end if;
    goal := btrim(item->>'target', E' \n\r\t\f\013');
    if char_length(goal) not between 1 and 2000 or jsonb_array_length(item->'habits')<>4
      or exists(select from jsonb_array_elements(item->'habits') h where jsonb_typeof(h)<>'string')
    then raise invalid_parameter_value; end if;
    select array_agg(btrim(h.value,E' \n\r\t\f\013') order by h.position) into titles
      from jsonb_array_elements_text(item->'habits') with ordinality h(value,position);
    if exists(select from unnest(titles) t where char_length(t) not between 1 and 1000)
      or (select count(distinct lower(regexp_replace(t,'\s+',' ','g'))) from unnest(titles) t)<>4
    then raise invalid_parameter_value; end if;

    select * into existing from private.health_mission_milestones m
      where m.mission_id=mission.id and m.end_day=day_number;
    select array_agg(h.title order by h.position) into previous_titles from private.health_mission_habits h
      where h.mission_id=mission.id and h.end_day=day_number;
    focus_text:=coalesce(btrim(item->>'focus_areas',E' \n\r\t\f\013'),existing.focus_areas,'');
    advice:=coalesce(btrim(item->>'recommendations',E' \n\r\t\f\013'),existing.recommendations,'');
    if char_length(focus_text)>2000 or char_length(advice)>2000 then raise invalid_parameter_value; end if;
    if (existing.target,previous_titles,existing.focus_areas,existing.recommendations)
       is not distinct from (goal,titles,focus_text,advice) then continue; end if;
    if existing.mission_id is not null then
      current_stage:=today between mission.starts_on+day_number-10 and mission.starts_on+day_number-1;
      if today>mission.starts_on+day_number-1 or (current_stage and can_view_completion is not true)
        or (not current_stage and private.health_mission_milestone_is_editable(mission,day_number,true,can_view_completion) is not true)
      then raise exception 'This milestone is locked.' using errcode='22023'; end if;
      if (current_stage or item ? 'revision' or item ? 'focus_areas' or item ? 'recommendations')
        and ((item->>'revision') is null or (item->>'revision')::timestamptz is distinct from mission.updated_at)
      then raise exception 'Reopen this client to review the latest changes.' using errcode='PT409'; end if;
      insert into private.health_mission_edits(mission_id,end_day,changed_by,previous_content)
        values(mission.id,day_number,auth.uid(),jsonb_build_object('target',existing.target,'habits',previous_titles,
          'focus_areas',existing.focus_areas,'recommendations',existing.recommendations));
    end if;
    insert into private.health_mission_milestones(mission_id,end_day,target,focus_areas,recommendations)
      values(mission.id,day_number,goal,focus_text,advice)
      on conflict on constraint health_mission_milestones_pkey do update set
        target=excluded.target,focus_areas=excluded.focus_areas,recommendations=excluded.recommendations;
    insert into private.health_mission_habits(mission_id,end_day,position,title)
      select mission.id,day_number,h.position,h.title from unnest(titles) with ordinality h(title,position)
      on conflict on constraint health_mission_habits_mission_id_end_day_position_key do update set title=excluded.title;
  end loop;
  update private.health_missions set starts_on=p_starts_on,updated_by=auth.uid(),updated_at=clock_timestamp()
    where id=mission.id;
  return private.health_mission_snapshot(p_contact_id,membership,true,can_view_completion);
end;
$function$;

CREATE OR REPLACE FUNCTION private.get_client_health_mission(p_contact_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  membership_id uuid;
  can_manage boolean;
  can_view_completion boolean;
BEGIN
  membership_id := private.health_mission_staff_membership(p_contact_id, false);
  IF membership_id IS NULL THEN
    RAISE EXCEPTION 'Health Mission is outside the current staff scope' USING ERRCODE = '42501';
  END IF;
  can_manage := private.health_mission_staff_membership(p_contact_id, true) IS NOT NULL;
  can_view_completion := private.habit_staff_access(p_contact_id, false, true);
  RETURN coalesce(private.health_mission_snapshot(p_contact_id, membership_id, can_manage, can_view_completion),
    jsonb_build_object('can_manage', can_manage, 'can_edit_start', can_manage,
      'can_view_completion', can_view_completion, 'milestones', '[]'::jsonb));
END;
$function$;

revoke all on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.get_my_health_mission(), private.get_client_health_mission(uuid),
  private.set_client_health_mission(uuid,date,jsonb) to authenticated;
