-- Upgrade the member-local clock release or the already-versioned schedule
-- release directly. Do not replay previous environment migrations.
begin;
do $guard$
declare
  reader text := (select md5(prosrc) from pg_proc where prosecdef
    and oid = 'private.health_mission_snapshot(uuid,uuid,boolean,boolean)'::regprocedure);
  writer text := (select md5(prosrc) from pg_proc where prosecdef
    and oid = 'private.set_client_health_mission(uuid,date,jsonb)'::regprocedure);
begin
  if (select md5(prosrc) from pg_proc where prosecdef and
      oid = 'private.health_mission_milestone_is_editable(private.health_missions,integer,boolean,boolean)'::regprocedure)
      is distinct from 'a14d5a3318da8440e065c5ad69019601'
  then raise exception 'Reconcile the milestone permission check first.'; end if;

  if reader='3fde68ddbf1b5b4d5ab4349d5b12c170' and writer='a67b3145b08e5e08885a5ce93341b8a4' then
    -- This lineage never received the earlier active editing schema.
    alter table private.health_mission_milestones
      add column focus_areas text not null default '' check (char_length(focus_areas)<=2000),
      add column recommendations text not null default '' check (char_length(recommendations)<=2000);
    create table private.health_mission_edits (
      id bigint generated always as identity primary key,
      mission_id uuid not null references private.health_missions(id),
      end_day integer not null check (end_day in (10,20,30,40)),
      changed_by uuid not null,
      changed_at timestamptz not null default clock_timestamp(),
      previous_content jsonb not null
    );
    alter table private.health_mission_edits enable row level security;
    revoke all on private.health_mission_edits from public,anon,authenticated,service_role;
    revoke all on sequence private.health_mission_edits_id_seq from public,anon,authenticated,service_role;
  elsif reader='ecc32e0be1c61413a87abb92c8363df5' and writer='6591d6cad52486985ef04c4b21d8af3c' then
    -- Existing schedule release. Check dependencies without modifying its history.
    perform id,mission_id,end_day,changed_by,previous_content from private.health_mission_edits limit 0;
    perform focus_areas,recommendations from private.health_mission_milestones limit 0;
  else
    raise exception 'Reconcile the installed Health Mission reader and writer before upgrading.';
  end if;
end;
$guard$;

-- Keep the schedule RPC contracts, assignment gate, local calendar and grants.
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
    'can_edit_start', p_can_manage AND (
      (current_date < mission.starts_on AND mission.last_checkin_zone IS NULL)
      OR (p_can_view_completion AND private.browser_day(mission.last_checkin_zone)
        BETWEEN mission.starts_on AND mission.starts_on + 39)),
    'can_view_completion', p_can_view_completion,
    'milestones', (
      SELECT jsonb_agg(jsonb_build_object(
        'day', milestone.end_day,
        'start_day', milestone.end_day - 9,
        'target', milestone.target,
        'focus_areas', milestone.focus_areas,
        'recommendations', milestone.recommendations,
        'can_edit_target', p_can_manage AND p_can_view_completion AND
          private.browser_day(mission.last_checkin_zone) BETWEEN mission.starts_on AND mission.starts_on + 39,
        'can_revise', p_can_manage and p_can_view_completion and
          private.browser_day(mission.last_checkin_zone) between mission.starts_on and mission.starts_on + milestone.end_day - 1
          and (private.browser_day(mission.last_checkin_zone) >= mission.starts_on + milestone.end_day - 10
            or private.health_mission_milestone_is_editable(mission,milestone.end_day,p_can_manage,p_can_view_completion)),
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
  active_mission boolean;
  target_only boolean;
  creating boolean;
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
  creating := found;
  select m.* into strict mission from private.health_missions m
    where m.contact_id=p_contact_id and m.membership_id=membership for update;
  if private.health_mission_staff_membership(p_contact_id,true) is distinct from membership then raise insufficient_privilege; end if;
  can_view_completion := private.habit_staff_access(p_contact_id,false,true);
  today := private.browser_day(mission.last_checkin_zone);
  -- Authorize all fields against the locked schedule, never the submitted one.
  active_mission := today between mission.starts_on and mission.starts_on + 39;

  -- A date-only save has no changed milestone to trigger a per-row check.
  -- Check the whole active payload, including stale edits after a reschedule.
  if exists (
    select from jsonb_array_elements(p_milestones) x
    where ((active_mission and not creating) or x ? 'revision')
      and (creating or (x->>'revision')::timestamptz is distinct from mission.updated_at)
  ) then raise exception 'Reopen this client to review the latest changes.' using errcode='PT409'; end if;

  if p_starts_on <> mission.starts_on then
    if active_mission then
      if can_view_completion is not true then raise insufficient_privilege; end if;
      -- Associate a date correction with the milestone current at the time.
      insert into private.health_mission_edits(mission_id,end_day,changed_by,previous_content)
        values(mission.id,10 * (1 + (today - mission.starts_on) / 10),auth.uid(),
          jsonb_build_object('starts_on',mission.starts_on));
    elsif current_date >= mission.starts_on or mission.last_checkin_zone is not null then
      raise exception 'This mission start date is locked.' using errcode='22023';
    end if;
  end if;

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
      if active_mission and existing.target is distinct from goal and can_view_completion is not true
      then raise insufficient_privilege; end if;
      target_only := (previous_titles,existing.focus_areas,existing.recommendations)
        is not distinct from (titles,focus_text,advice);
      -- A coach may correct an elapsed target, but never its habits or notes.
      -- Current content can change even with check-ins. Keep the future lock
      -- when a reschedule put previously logged days ahead of today.
      if (existing.focus_areas,existing.recommendations) is distinct from (focus_text,advice)
         and can_view_completion is not true then raise insufficient_privilege; end if;
      if not (active_mission and can_view_completion is true and target_only) then
        current_stage := today between mission.starts_on+day_number-10 and mission.starts_on+day_number-1;
        if today>mission.starts_on+day_number-1 or (current_stage and can_view_completion is not true)
          or (not current_stage and private.health_mission_milestone_is_editable(mission,day_number,true,can_view_completion) is not true)
        then raise exception 'This milestone is locked.' using errcode='22023'; end if;
      end if;
      if (item ? 'focus_areas' or item ? 'recommendations') and (item->>'revision') is null
      then raise exception 'Reopen this client to review the latest changes.' using errcode='PT409'; end if;
      insert into private.health_mission_edits(mission_id,end_day,changed_by,previous_content)
        values(mission.id,day_number,auth.uid(),jsonb_build_object('target',existing.target,'habits',previous_titles,
          'focus_areas',existing.focus_areas,'recommendations',existing.recommendations));
      if target_only then
        update private.health_mission_milestones set target=goal
          where mission_id=mission.id and end_day=day_number;
        continue;
      end if;
    end if;
    insert into private.health_mission_milestones(mission_id,end_day,target,focus_areas,recommendations)
      values(mission.id,day_number,goal,focus_text,advice)
      on conflict on constraint health_mission_milestones_pkey do update set
        target=excluded.target,focus_areas=excluded.focus_areas,recommendations=excluded.recommendations;
    -- Position is the stable identity. Preserve all habit IDs and dated logs.
    insert into private.health_mission_habits(mission_id,end_day,position,title)
      select mission.id,day_number,h.position,h.title from unnest(titles) with ordinality h(title,position)
      on conflict on constraint health_mission_habits_mission_id_end_day_position_key do update set title=excluded.title;
  end loop;
  update private.health_missions set starts_on=p_starts_on,updated_by=auth.uid(),updated_at=clock_timestamp()
    where id=mission.id;
  return private.health_mission_snapshot(p_contact_id,membership,true,can_view_completion);
end;
$function$;

commit;
