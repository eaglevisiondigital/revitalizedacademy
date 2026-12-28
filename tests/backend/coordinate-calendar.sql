-- Run inside the synthetic team-calendar-fixture.sql transaction only.
insert into auth.users(id,email,email_confirmed_at) values
  ('68141214-0000-4000-8000-000000000004','coordinator@example.invalid',now());
insert into public.staff_access(user_id,role,display_name,contact_scope,onboarding_status) values
  ('68141214-0000-4000-8000-000000000004','support','Test coordinator','none','complete');
do $$
begin
  if exists(select from public.staff_role_permission_defaults where permission_key='calendar.coordinate' and allowed)
    or has_function_privilege('anon','public.coordinator_calendar_items(timestamptz,timestamptz)','execute')
    or has_function_privilege('service_role','private.coordinator_calendar_items(timestamptz,timestamptz)','execute')
    or has_function_privilege('authenticated','private.can_coordinate_calendar()','execute')
  then raise exception 'Unexpected default access'; end if;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub','68141214-0000-4000-8000-000000000001',true),
       set_config('request.jwt.claim.role','authenticated',true);
select set_config('calendar.owner_item',public.schedule_calendar_appointment(
  auth.uid(),'2035-03-12 11:00Z','2035-03-12 12:00Z','UTC','consultation','Phone',null,
  null,'Owner','Example','owner-booking@example.invalid')::text,true);
select set_config('request.jwt.claim.sub','68141214-0000-4000-8000-000000000002',true);
select set_config('calendar.coach_item',public.schedule_calendar_appointment(
  auth.uid(),'2035-03-12 09:00Z','2035-03-12 10:00Z','UTC','coaching_session','Phone',null,
  current_setting('calendar.member_id')::uuid,null,null,null)::text,true);
reset role;
update public.coaching_sessions set client_agenda='Private member notes'
  where id=current_setting('calendar.coach_item')::uuid;
update public.journey_appointments set staff_notes='Private staff notes'
  where id=current_setting('calendar.owner_item')::uuid;
set local role authenticated;

-- Only the assigned appointment remains visible to this ordinary coach.
do $$
begin
  if (select count(*) from public.admin_team_calendar)<>1 then raise exception 'Ordinary coach scope changed'; end if;
  begin
    perform public.coordinator_calendar_items('2035-03-12','2035-03-13');
    raise exception 'Ordinary coach admitted to coordinator read';
  exception when insufficient_privilege then null; end;
  begin
    perform public.reschedule_calendar_item('journey_appointment',current_setting('calendar.owner_item')::uuid,
      '2035-03-12 15:00Z','2035-03-12 16:00Z','UTC','2035-03-12 11:00Z',null);
    raise exception 'Ordinary coach admitted to unassigned client';
  exception when insufficient_privilege then null; end;
end;
$$;

reset role;
insert into public.staff_permission_overrides(user_id,permission_key,allowed,reason,updated_by) values
  ('68141214-0000-4000-8000-000000000004','calendar.coordinate',true,'Test fixture',
   '68141214-0000-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claim.sub','68141214-0000-4000-8000-000000000004',true);
do $$
declare
  coach public.admin_team_calendar;
  owner_item public.admin_team_calendar;
begin
  if not exists(select from public.my_staff_permissions_view where permission_key='calendar.coordinate' and allowed)
    or private.my_schedule_access() or exists(select from public.contacts where id=current_setting('calendar.member_id')::uuid)
    or exists(select from public.admin_team_calendar)
  then raise exception 'Permission conflated with contacts or direct booking'; end if;
  select * into strict coach from public.coordinator_calendar_items('2035-03-12','2035-03-13')
    where item_id=current_setting('calendar.coach_item')::uuid;
  select * into strict owner_item from public.coordinator_calendar_items('2035-03-12','2035-03-13')
    where item_id=current_setting('calendar.owner_item')::uuid;
  if coach.staff_user_id<>'68141214-0000-4000-8000-000000000002'
    or owner_item.staff_user_id<>'68141214-0000-4000-8000-000000000001'
    or coach.client_notes is not null or owner_item.staff_notes is not null
    or exists(select from public.coordinator_calendar_items('2035-03-11','2035-03-12'))
  then raise exception 'Bad calendar projection or filter'; end if;
  begin
    perform public.coordinator_calendar_items('2035-03-01','2036-03-01');
    raise exception 'Unbounded query accepted';
  exception when invalid_parameter_value then null; end;
  perform public.check_schedule_capacity(coach.staff_user_id,'2035-03-12 09:30Z',coach.contact_id,coach.item_id);
  begin
    perform public.check_schedule_capacity(owner_item.staff_user_id,'2035-03-12 09:30Z',coach.contact_id,coach.item_id);
    raise exception 'Wrong staff accepted for appointment';
  exception when insufficient_privilege then null; end;
  perform public.reschedule_calendar_item(coach.item_type,coach.item_id,
    '2035-03-12 09:30Z','2035-03-12 10:30Z','UTC',coach.scheduled_start,null);
  perform public.reschedule_calendar_item(owner_item.item_type,owner_item.item_id,
    '2035-03-12 11:30Z','2035-03-12 12:30Z','UTC',owner_item.scheduled_start,'second@example.invalid');
  if not exists(select from public.coordinator_calendar_items('2035-03-12','2035-03-13')
      where item_id=coach.item_id and scheduled_start='2035-03-12 09:30Z' and status='scheduled'
      and contact_id=coach.contact_id and staff_user_id=coach.staff_user_id)
    or not exists(select from public.coordinator_calendar_items('2035-03-12','2035-03-13')
      where item_id=owner_item.item_id and scheduled_start='2035-03-12 11:30Z' and status='scheduled'
      and contact_id=owner_item.contact_id and staff_user_id=owner_item.staff_user_id and secondary_email='second@example.invalid')
  then raise exception 'Appointment changes did not persist'; end if;
  begin
    perform public.reschedule_calendar_item(coach.item_type,coach.item_id,
      '2035-03-12 12:00Z','2035-03-12 13:00Z','UTC',coach.scheduled_start,null);
    raise exception 'Stale update accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.schedule_calendar_appointment(coach.staff_user_id,'2035-03-13 09:00Z','2035-03-13 10:00Z','UTC',
      'coaching_session','Phone',null,coach.contact_id,null,null,null);
    raise exception 'New booking allowed';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;
do $$
begin
  if (select count(*) from public.contact_activity where activity_type='appointment_updated'
    and actor_user_id='68141214-0000-4000-8000-000000000004' and metadata->>'calendar_coordinate'='true')<>2
  then raise exception 'Missing coordination audit'; end if;
end;
$$;
-- A legacy linked session must move atomically with its original booking.
insert into public.journey_appointments(contact_id,appointment_type,status,provider,
  scheduled_start,scheduled_end,time_zone,format,assigned_to,created_by)
  select contact_id,'consultation','scheduled','team_calendar',scheduled_start,scheduled_end,'UTC',format,
         coach_user_id,created_by from public.coaching_sessions where id=current_setting('calendar.coach_item')::uuid;
update public.coaching_sessions set appointment_id=(select id from public.journey_appointments
  where contact_id=current_setting('calendar.member_id')::uuid) where id=current_setting('calendar.coach_item')::uuid;
set local role authenticated;
select public.reschedule_calendar_item('coaching_session',current_setting('calendar.coach_item')::uuid,
  '2035-03-12 10:00Z','2035-03-12 11:00Z','UTC','2035-03-12 09:30Z',null);
do $$
declare
  booking uuid;
begin
  select item_id into strict booking from public.coordinator_calendar_items('2035-03-12','2035-03-13')
    where item_type='journey_appointment' and scheduled_start='2035-03-12 10:00Z';
  perform public.reschedule_calendar_item('journey_appointment',booking,
    '2035-03-12 09:30Z','2035-03-12 10:30Z','UTC','2035-03-12 10:00Z',null);
  if (select count(*) from public.coordinator_calendar_items('2035-03-12','2035-03-13')
      where contact_id=current_setting('calendar.member_id')::uuid and scheduled_start='2035-03-12 09:30Z')<>2
  then raise exception 'Linked session split'; end if;
end;
$$;
reset role;
update public.staff_permission_overrides set allowed=false where permission_key='calendar.coordinate';
set local role authenticated;
do $$
begin
  perform public.coordinator_calendar_items('2035-03-12','2035-03-13');
  raise exception 'Revoked grant retained access';
exception when insufficient_privilege then null;
end;
$$;
reset role;
update public.staff_permission_overrides set allowed=true where permission_key='calendar.coordinate';
update public.staff_access set status='suspended' where user_id='68141214-0000-4000-8000-000000000004';
set local role authenticated;

-- Suspension must win over an existing allow. A member with a personal
-- appointment cannot query either team schedule or move the appointment.
do $$
declare
  actor text;
begin
  foreach actor in array array['68141214-0000-4000-8000-000000000004','68141214-0000-4000-8000-000000000003'] loop
    perform set_config('request.jwt.claim.sub',actor,true);
    begin
      perform public.coordinator_calendar_items('2035-03-12','2035-03-13');
      raise exception 'Team read succeeded for %',actor;
    exception when insufficient_privilege then null; end;
    begin
      perform public.reschedule_calendar_item('coaching_session',current_setting('calendar.coach_item')::uuid,
        '2035-03-12 10:00Z','2035-03-12 11:00Z','UTC','2035-03-12 09:30Z',null);
      raise exception 'Team write succeeded for %',actor;
    exception when insufficient_privilege then null; end;
    if exists(select from public.admin_team_calendar) then raise exception 'Direct team view exposed to %',actor; end if;
  end loop;
end;
$$;
rollback;
