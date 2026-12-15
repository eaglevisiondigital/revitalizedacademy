-- Synthetic fixtures for an isolated database. March 11, 2035 is the 23-hour
-- Sunday before the next local calendar week in America/Toronto.
begin;
insert into public.staff_permission_catalog(permission_key,label,category)
select p,p,'calendar' from unnest(array['crm.view','crm.manage','coaching.view','coaching.manage','staff.manage','staff.view']) p
on conflict do nothing;
insert into public.staff_role_permission_defaults(role,permission_key,allowed)
select role,permission_key,role='owner' or permission_key not like 'staff.%'
from public.staff_permission_catalog cross join unnest(array['owner','coach']) role on conflict do nothing;
insert into auth.users(id,email,email_confirmed_at)
select ('68141214-0000-4000-8000-00000000000'||i)::uuid,'calendar-'||i||'@example.invalid',now()
from generate_series(1,3) i;
insert into public.staff_access(user_id,role,display_name,contact_scope,onboarding_status) values
 ('68141214-0000-4000-8000-000000000001','owner','Calendar owner','all','complete'),
 ('68141214-0000-4000-8000-000000000002','coach','Calendar coach','assigned','complete');
update public.staff_access set onboarding_status='complete' where role='coach';
insert into public.client_memberships(primary_contact_id,program_code,status,assigned_coach_id)
select contact_id,'holistic-foundations','active','68141214-0000-4000-8000-000000000002'
from public.profiles where user_id='68141214-0000-4000-8000-000000000003';
insert into public.client_access(membership_id,contact_id,user_id,status,needs_onboarding_claim)
select m.id,p.contact_id,p.user_id,'active',false
from public.profiles p join public.client_memberships m on m.primary_contact_id=p.contact_id;
insert into public.client_coach_assignments(contact_id,coach_user_id,assigned_by)
select contact_id,'68141214-0000-4000-8000-000000000002','68141214-0000-4000-8000-000000000001'
from public.client_access where user_id='68141214-0000-4000-8000-000000000003' on conflict do nothing;
select set_config('calendar.member_id',contact_id::text,true) from public.client_access
where user_id='68141214-0000-4000-8000-000000000003';

set local role authenticated;
select set_config('request.jwt.claim.sub','68141214-0000-4000-8000-000000000001',true),
       set_config('request.jwt.claim.role','authenticated',true);

-- The People → Coaching Session form inserts directly rather than calling the calendar RPC.
select set_config('request.jwt.claim.sub','68141214-0000-4000-8000-000000000002',true);
do $$
declare
  person uuid := current_setting('calendar.member_id')::uuid;
  membership uuid;
  saved uuid;
  slot timestamptz := '2026-12-15 14:00-06';
  link text := 'https://zoom.us/j/00000000000';
begin
  if exists(select from public.staff_capacity_settings where user_id=auth.uid()) then
    raise exception 'Test fixture must omit capacity settings';
  end if;
  select membership_id into strict membership from public.client_access where contact_id=person;
  insert into public.coaching_sessions(id,contact_id,membership_id,coach_user_id,session_number,
    status,scheduled_start,scheduled_end,format,location_url,client_agenda,created_by)
  values(gen_random_uuid(),person,membership,auth.uid(),1,'scheduled',slot,slot+interval '30 minutes',
    'Zoom / video',link,'TEST coaching session',auth.uid()) returning id into strict saved;
  if not exists(select from public.admin_team_calendar where item_id=saved and staff_user_id=auth.uid()
    and item_type='coaching_session' and scheduled_start=slot and scheduled_end=slot+interval '30 minutes'
    and location_url=link and client_notes='TEST coaching session') then
    raise exception 'Direct booking did not reach the Team Calendar';
  end if;
  if not exists(select from public.admin_work_desk where task_type='coaching' and assigned_to=auth.uid()
    and contact_id=person and title='Prepare for coaching session') then
    raise exception 'Direct booking did not create a Work Desk prep task';
  end if;
end;
$$;
select set_config('request.jwt.claim.sub','68141214-0000-4000-8000-000000000001',true);

insert into public.staff_capacity_settings(user_id,max_active_clients,max_sessions_per_day,max_sessions_per_week,time_zone)
values(auth.uid(),1,1,1,'America/Toronto'),('68141214-0000-4000-8000-000000000002',1,1,1,'America/Toronto');
insert into public.staff_zoom_links(scope,label,location_url) values
 ('coach','Personal','https://zoom.us/j/00000000000'),('group','Group','https://us02web.zoom.us/j/00000000001');

do $$
declare
  booking uuid;
  lead_id uuid;
  usage jsonb;
begin
  begin
    insert into public.staff_zoom_links(scope,label,location_url)
    values('group','Invalid','https://zoom.us.example.invalid/j/100');
    raise exception 'Invalid Zoom host accepted';
  exception when check_violation then null; end;
  booking:=public.schedule_calendar_appointment(auth.uid(),'2035-03-11 01:00-05','2035-03-11 01:30-05',
    'America/Toronto','consultation','Zoom / video','https://zoom.us/j/00000000000',null,'Jamie','Test','jamie-calendar@example.invalid');
  select contact_id into strict lead_id from public.admin_team_calendar where item_id=booking and journey_id is null;
  perform set_config('calendar.lead_id',lead_id::text,true);
  if not exists(select from public.contacts where id=lead_id and lifecycle_stage='lead') then raise exception 'Missing lead'; end if;
  if exists(select from public.contact_journeys where contact_id=lead_id) then raise exception 'Unexpected journey'; end if;
  usage:=public.check_schedule_capacity(auth.uid(),'2035-03-12 03:30Z',null,null);
  if usage->'reasons'<>'["Client limit reached","Daily session limit reached","Weekly session limit reached"]'::jsonb then
    raise exception 'Wrong local-day/week counts %',usage;
  end if;
  usage:=public.check_schedule_capacity(auth.uid(),'2035-03-12 04:00Z',lead_id,null);
  if usage->'reasons'<>'[]'::jsonb or usage->>'clients'<>'1' then raise exception 'Monday capacity incorrect %',usage; end if;
  usage:=public.check_schedule_capacity(auth.uid(),'2035-03-12 03:30Z',lead_id,booking);
  if usage->'reasons'<>'[]'::jsonb then raise exception 'Reschedule counted itself'; end if;
  begin
    perform public.schedule_calendar_appointment(auth.uid(),'2035-03-11 11:00-04','2035-03-11 12:00-04',
      'America/Toronto','consultation','Phone',null,null,'Taylor','Test','taylor-calendar@example.invalid');
    raise exception 'Overbooking accepted';
  exception when others then if sqlerrm not like 'Over capacity.%' then raise; end if; end;
  if exists(select from public.contacts where email='taylor-calendar@example.invalid') then raise exception 'Orphaned lead'; end if;
  begin
    perform public.schedule_calendar_appointment(auth.uid(),'2035-03-12 11:00-04','2035-03-12 12:00-04',
      'America/Toronto','consultation','Phone',null,null,'Duplicate','Lead','JAMIE-calendar@example.invalid');
    raise exception 'Duplicate lead accepted';
  exception when others then if sqlerrm not like 'Could not add this lead.%' then raise; end if; end;
  update public.journey_appointments set status='cancelled' where id=booking;
  usage:=public.check_schedule_capacity(auth.uid(),'2035-03-11 11:00-04',null,null);
  if usage->'reasons'<>'[]'::jsonb then raise exception 'Cancellation did not release hold'; end if;
end;
$$;

select set_config('request.jwt.claim.sub','68141214-0000-4000-8000-000000000002',true);
do $$
declare
  member_id uuid:=current_setting('calendar.member_id')::uuid;
  other_id uuid:=current_setting('calendar.lead_id')::uuid;
  booking uuid;
  usage jsonb;
begin
  update public.staff_zoom_links set location_url='https://zoom.us/j/00000000002';
  if found then raise exception 'Coach modified another coach or a group link'; end if;
  insert into public.staff_zoom_links(scope,label,location_url) values('coach','My meeting','https://zoom.us/my/test-account');
  if exists(select from public.journey_appointments where contact_id=other_id) then raise exception 'Out-of-scope appointment visible'; end if;
  begin
    perform public.schedule_calendar_appointment(auth.uid(),'2035-03-12 11:00-04','2035-03-12 12:00-04',
      'America/Toronto','consultation','Phone',null,other_id,null,null,null);
    raise exception 'Other contact booked';
  exception when insufficient_privilege then null; end;
  usage:=public.check_schedule_capacity(auth.uid(),'2035-03-12 11:00-04',member_id,null);
  if usage->>'clients'<>'1' or usage->'reasons'<>'[]'::jsonb then raise exception 'Primary client double counted %',usage; end if;
  booking:=public.schedule_calendar_appointment(auth.uid(),'2035-03-12 11:00-04','2035-03-12 12:00-04',
    'America/Toronto','coaching_session','Zoom / video','https://zoom.us/my/test-account',member_id,null,null,null);
  if not exists(select from public.coaching_sessions where id=booking and membership_id is not null) then
    raise exception 'Calendar coaching did not use the existing membership';
  end if;
  begin
    insert into public.coaching_sessions(contact_id,coach_user_id,status,scheduled_start)
    values(member_id,auth.uid(),'scheduled','2035-03-13 11:00-04');
    raise exception 'Direct booking bypassed the weekly limit';
  exception when others then if sqlerrm not like 'Over capacity. Weekly session limit reached%' then raise; end if; end;
end;
$$;

select set_config('request.jwt.claim.sub','68141214-0000-4000-8000-000000000003',true);
do $$ begin
  if exists(select from public.staff_zoom_links) then raise exception 'Member saw saved links'; end if;
  begin
    perform public.check_schedule_capacity('68141214-0000-4000-8000-000000000001',now(),null,null);
    raise exception 'Member saw capacity';
  exception when insufficient_privilege then null; end;
end; $$;
rollback;
