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
  prep uuid;
  moved timestamptz := '2035-02-12 14:00-06';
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
  select id into strict prep from public.follow_up_tasks where contact_id=person and assigned_to=auth.uid()
    and title='Prepare for coaching session';
  update public.coaching_sessions set scheduled_start=moved, scheduled_end=moved+interval '30 minutes'
    where id=saved and status='scheduled';
  if (select count(*) from public.admin_team_calendar where contact_id=person)<>1
     or not exists(select from public.admin_team_calendar where item_id=saved and scheduled_start=moved
        and scheduled_end=moved+interval '30 minutes' and location_url=link and client_notes='TEST coaching session')
     or (select count(*) from public.follow_up_tasks where contact_id=person and title='Prepare for coaching session')<>1
     or not exists(select from public.follow_up_tasks where id=prep and due_at=moved-interval '24 hours') then
    raise exception 'Rescheduling did not move the original meeting and its prep task together';
  end if;
  update public.follow_up_tasks set status='completed', completed_at=now() where id=prep;
  update public.coaching_sessions set scheduled_start=moved+interval '2 days',
    scheduled_end=moved+interval '2 days 30 minutes' where id=saved;
  if exists(select from public.follow_up_tasks where contact_id=person and title='Prepare for coaching session'
    and (status<>'completed' or id<>prep or due_at<>moved-interval '24 hours')) then
    raise exception 'Reschedule changed a completed task or created a second prep task';
  end if;
  perform set_config('calendar.original_session',saved::text,true);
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
  -- Same week is allowed for the same session, but moving a second one
  -- into this week must roll back under the existing capacity trigger.
  update public.coaching_sessions set scheduled_start='2035-03-12 12:00-04',
    scheduled_end='2035-03-12 13:00-04' where id=booking;
  if not found then raise exception 'Assigned coach could not edit a calendar booking'; end if;
  begin
    update public.coaching_sessions set scheduled_start='2035-03-13 11:00-04',
      scheduled_end='2035-03-13 11:30-04' where id=current_setting('calendar.original_session')::uuid;
    raise exception 'Changing an existing session bypassed the weekly limit';
  exception when others then if sqlerrm not like 'Over capacity. Weekly session limit reached%' then raise; end if; end;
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
  update public.coaching_sessions set scheduled_start='2035-05-20 10:00-04'
    where id=current_setting('calendar.original_session')::uuid;
  if found then raise exception 'Member rescheduled a session without staff permission'; end if;
  begin
    perform public.check_schedule_capacity('68141214-0000-4000-8000-000000000001',now(),null,null);
    raise exception 'Member saw capacity';
  exception when insufficient_privilege then null; end;
end; $$;
rollback;
