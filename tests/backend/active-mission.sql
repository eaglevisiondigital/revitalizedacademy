-- Disposable TEST fixtures only. The mission package isn't part of the
-- recovered schema. Exercise the real coaching/health scope predicates.
insert into public.staff_permission_catalog(permission_key,label,category)
values('health.private.view','Private health','coaching') on conflict do nothing;
insert into public.staff_role_permission_defaults(role,permission_key,allowed)
values('coach','health.private.view',true) on conflict(role,permission_key) do update set allowed=true;
create or replace function private.health_mission_staff_membership(uuid,boolean)
returns uuid language sql stable security definer set search_path='' as $$
  select membership_id from public.client_access a where a.contact_id=$1 and a.status='active'
    and private.habit_staff_access($1,$2,false);
$$;
grant execute on function private.set_client_health_mission(uuid,date,jsonb) to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
do $$
declare
  person uuid:=current_setting('calendar.member_id')::uuid;
  coach uuid:='68141214-0000-4000-8000-000000000002';
  member uuid:='68141214-0000-4000-8000-000000000003';
  mission jsonb;
  draft jsonb;
  habit uuid;
  start_day date:=current_date-12;
begin
  perform set_config('request.jwt.claim.sub',coach::text,true);
  select jsonb_agg(jsonb_build_object('day',day,'target','Goal','habits',array['A','B','C','D']) order by day)
    into draft from generate_series(10,40,10) day;
  mission:=private.set_client_health_mission(person,start_day,draft);
  if mission#>>'{milestones,1,status}' is distinct from 'active' or mission->>'revision' is null then
    raise exception 'expected an active mission and revision'; end if;
  habit:=(mission#>>'{milestones,1,habits,0,id}')::uuid;
  perform set_config('request.jwt.claim.sub',member::text,true);
  perform public.set_my_health_mission_habit(habit,true,current_date,'UTC');
  begin
    perform private.set_client_health_mission(person,start_day,draft);
    raise exception 'member edited plan';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',coach::text,true);
  draft:=jsonb_set(draft,'{1}',(draft->1)||jsonb_build_object('revision',mission->'revision',
    'habits',array['Finish a walk','B','C','D'],'focus_areas','Movement','recommendations','Start slowly'));
  mission:=private.set_client_health_mission(person,start_day,draft);
  if mission#>>'{milestones,1,habits,0,title}' is distinct from 'Finish a walk'
    or (mission#>>'{milestones,1,habits,0,id}')::uuid is distinct from habit
    or mission#>>'{milestones,1,habits,0,completed_days}' is distinct from '1'
    or mission#>>'{milestones,1,can_revise}' is distinct from 'true'
    or mission#>>'{milestones,1,focus_areas}' is distinct from 'Movement'
    or mission#>>'{milestones,1,recommendations}' is distinct from 'Start slowly' then
    raise exception 'active edits or check-in credit lost'; end if;
  begin
    perform private.set_client_health_mission(person,start_day,jsonb_set(draft,'{1,recommendations}','"stale"'));
    raise exception 'stale plan accepted';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform private.set_client_health_mission(person,start_day,jsonb_set(draft,'{0,target}','"changed"'));
    raise exception 'elapsed day edited';
  exception when invalid_parameter_value then null; end;
  begin
    perform private.set_client_health_mission(person,start_day+1,draft);
    raise exception 'start changed';
  exception when invalid_parameter_value then null; end;
  begin
    perform private.set_client_health_mission(person,start_day,jsonb_set(draft,'{1,focus_areas}',to_jsonb(repeat('a',2001))));
    raise exception 'oversize focus accepted';
  exception when invalid_parameter_value then null; end;
  perform set_config('request.jwt.claim.sub',member::text,true);
  mission:=public.get_my_health_mission('UTC');
  if mission#>>'{milestones,1,recommendations}' is distinct from 'Start slowly' or mission->>'revision' is not null then
    raise exception 'member view incorrect'; end if;
  begin
    perform from private.health_mission_edits;
    raise exception 'member saw private history';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;
do $$
begin
  if not exists(select from private.health_mission_edits where previous_content#>>'{habits,0}'='A'
    and end_day=20 and changed_by='68141214-0000-4000-8000-000000000002')
  then raise exception 'prior guidance missing'; end if;
end;
$$;
rollback;
