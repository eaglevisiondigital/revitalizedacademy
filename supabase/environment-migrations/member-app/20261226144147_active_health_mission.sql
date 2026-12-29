-- Member-app track only. Requires the multiline and member-local day releases.
-- Preserve the original creation/start-date rules and private membership gate.
begin;
alter table private.health_mission_milestones
  add column focus_areas text not null default '' check(char_length(focus_areas)<=2000),
  add column recommendations text not null default '' check(char_length(recommendations)<=2000);

-- A wording change must not erase a check-in or remove the record of what
-- the client was following at the time. Never expose this log through the API.
create table private.health_mission_edits (
  id bigint generated always as identity primary key,
  mission_id uuid not null references private.health_missions(id) on delete cascade,
  end_day integer not null,
  changed_by uuid not null,
  changed_at timestamptz not null default clock_timestamp(),
  previous_content jsonb not null
);
alter table private.health_mission_edits enable row level security;
revoke all on private.health_mission_edits from public,anon,authenticated,service_role;
create index health_mission_edits_mission on private.health_mission_edits(mission_id,end_day,changed_at);

-- Strictly extend the reviewed snapshot. The member's current day, completion
-- visibility, existing member RPCs, permissions and check-in math stay intact.
do $migration$
declare
  definition text;
begin
  if not exists(select from pg_proc where oid='private.set_client_health_mission(uuid,date,jsonb)'::regprocedure
    and prosecdef and md5(prosrc)='a67b3145b08e5e08885a5ce93341b8a4') then
    raise exception 'Reconcile the released mission editor before applying this change';
  end if;
  select pg_get_functiondef(oid) into definition from pg_proc
    where oid='private.health_mission_snapshot(uuid,uuid,boolean,boolean)'::regprocedure
      and prosecdef and md5(prosrc)='3fde68ddbf1b5b4d5ab4349d5b12c170';
  if definition is null then raise exception 'Reconcile the released mission snapshot before applying this change'; end if;
  definition:=replace(definition,$before$'id', mission.id,$before$,
    $after$'id', mission.id, 'revision', case when p_can_manage then mission.updated_at end,$after$);
  definition:=replace(definition,$before$'target', milestone.target,$before$,
    $after$'target', milestone.target,
        'focus_areas', milestone.focus_areas,
        'recommendations', milestone.recommendations,
        'can_revise', p_can_manage and p_can_view_completion and
          private.browser_day(mission.last_checkin_zone) between mission.starts_on + milestone.end_day - 10
            and mission.starts_on + milestone.end_day - 1,$after$);
  execute definition;
end;
$migration$;

-- Same signature and ACLs as the existing staff editor. Each active change
-- requires the coach's loaded revision and is serialized against check-ins.
create or replace function private.set_client_health_mission(p_contact_id uuid,p_starts_on date,p_milestones jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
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
$$;
commit;
