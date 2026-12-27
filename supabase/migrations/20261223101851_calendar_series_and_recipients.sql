-- Keep partner addresses off member-readable appointment rows. An occurrence is a
-- normal appointment with its own identity, capacity checks and notification jobs.
begin;

create table private.calendar_details (
  item_type text not null check (item_type in ('journey_appointment','coaching_session')),
  item_id uuid not null,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  secondary_email text,
  prep_task_id uuid unique references public.follow_up_tasks(id) on delete set null,
  series_id uuid,
  frequency text check (frequency in ('daily','weekly','biweekly','monthly')),
  occurrence_number integer,
  occurrence_count integer,
  primary key (item_type,item_id),
  check (num_nonnulls(series_id,frequency,occurrence_number,occurrence_count)=0 or
    (num_nonnulls(series_id,frequency,occurrence_number,occurrence_count)=4 and
     occurrence_count between 2 and 52 and occurrence_number between 1 and occurrence_count)),
  -- The address must be present when the appointment's AFTER triggers run.
  journey_appointment_id uuid generated always as (case when item_type='journey_appointment' then item_id end) stored
    references public.journey_appointments(id) on delete cascade deferrable initially deferred,
  session_id uuid generated always as (case when item_type='coaching_session' then item_id end) stored
    references public.coaching_sessions(id) on delete cascade deferrable initially deferred
);
create unique index calendar_series_position on private.calendar_details(series_id,occurrence_number) where series_id is not null;
create index calendar_details_contact on private.calendar_details(contact_id);
create index calendar_details_appointment on private.calendar_details(journey_appointment_id) where journey_appointment_id is not null;
create index calendar_details_session on private.calendar_details(session_id) where session_id is not null;
alter table private.calendar_details enable row level security;
revoke all on private.calendar_details from public,anon,authenticated,service_role;
grant select on private.calendar_details to authenticated,service_role;
create policy staff_calendar_details_read on private.calendar_details for select to authenticated
  using ((select private.active_staff_session()) and private.staff_can_access_contact((select auth.uid()),contact_id)
    and (item_type='journey_appointment' or (select private.staff_has_permission(auth.uid(),'coaching.view'))));

create view public.staff_journey_appointments with (security_invoker=true) as
  select j.*,d.secondary_email from public.journey_appointments j
  left join private.calendar_details d on d.item_type='journey_appointment' and d.item_id=j.id and d.contact_id=j.contact_id
  where (select private.active_staff_session()) and private.staff_can_access_contact((select auth.uid()),j.contact_id);
create view public.staff_coaching_sessions with (security_invoker=true) as
  select s.*,d.secondary_email from public.coaching_sessions s
  left join private.calendar_details d on d.item_type='coaching_session' and d.item_id=s.id and d.contact_id=s.contact_id
  where (select private.active_staff_session()) and (select private.staff_has_permission(auth.uid(),'coaching.view'))
    and private.staff_can_access_contact((select auth.uid()),s.contact_id);
revoke all on public.staff_journey_appointments,public.staff_coaching_sessions from public,anon,authenticated,service_role;
grant select on public.staff_journey_appointments,public.staff_coaching_sessions to authenticated;

create or replace view public.admin_team_calendar with (security_invoker=true) as
  select 'journey_appointment'::text as item_type,j.id as item_id,j.contact_id,
    trim(concat_ws(' ',c.first_name,c.last_name)) as person_name,c.email,
    j.appointment_type,j.status,j.scheduled_start,j.scheduled_end,j.time_zone,j.format,j.location_url,
    j.assigned_to as staff_user_id,sd.display_name as staff_name,j.journey_id,j.journey_step_id,
    j.client_notes,j.staff_notes,j.created_at,j.updated_at,
    d.secondary_email,d.series_id,d.frequency,d.occurrence_number,d.occurrence_count
  from public.journey_appointments j join public.contacts c on c.id=j.contact_id
  left join public.staff_directory sd on sd.user_id=j.assigned_to
  left join private.calendar_details d on d.item_type='journey_appointment' and d.item_id=j.id and d.contact_id=j.contact_id
  union all
  select 'coaching_session',s.id,s.contact_id,trim(concat_ws(' ',c.first_name,c.last_name)),c.email,
    'coaching_session',s.status,s.scheduled_start,s.scheduled_end,null::text,s.format,s.location_url,
    s.coach_user_id,sd.display_name,null::uuid,s.appointment_id,
    s.client_agenda,null::text,s.created_at,s.updated_at,
    d.secondary_email,d.series_id,d.frequency,d.occurrence_number,d.occurrence_count
  from public.coaching_sessions s join public.contacts c on c.id=s.contact_id
  left join public.staff_directory sd on sd.user_id=s.coach_user_id
  left join private.calendar_details d on d.item_type='coaching_session' and d.item_id=s.id and d.contact_id=s.contact_id;

-- Use the same single-address validation for a new lead and their partner.
create function private.calendar_email(p_address text)
returns text language plpgsql immutable set search_path=pg_catalog as $$
declare
  address text:=nullif(lower(trim(p_address)),'');
begin
  if length(address)>320 or address !~ '^[^@,;<>[:space:][:cntrl:]]+@[^@,;<>[:space:][:cntrl:]]+[.][^@,;<>[:space:][:cntrl:]]+$' then
    raise exception 'Enter a valid email address.';
  end if;
  return address;
end;
$$;
revoke all on function private.calendar_email(text) from public,anon,authenticated,service_role;

-- Called only by the checked writers below. Updating this occurrence preserves
-- its series position and does not affect the contact or any other appointment.
create function private.save_calendar_details(
  p_kind text,p_id uuid,p_contact uuid,p_secondary_email text,
  p_series uuid default null,p_frequency text default null,p_number integer default null,p_total integer default null
) returns text language plpgsql set search_path=pg_catalog as $$
declare
  address text:=private.calendar_email(p_secondary_email);
begin
  if address is not null and exists(select from public.contacts where id=p_contact and lower(trim(email))=address) then
    raise exception 'Use a different email address for the second person.';
  end if;
  insert into private.calendar_details as d(item_type,item_id,contact_id,secondary_email,series_id,frequency,occurrence_number,occurrence_count)
    values(p_kind,p_id,p_contact,address,p_series,p_frequency,p_number,p_total)
  on conflict (item_type,item_id) do update set secondary_email=excluded.secondary_email
    where d.contact_id=excluded.contact_id;
  if not found then raise exception 'Reopen the appointment to check the contact.'; end if;
  return address;
end;
$$;
revoke all on function private.save_calendar_details(text,uuid,uuid,text,uuid,text,integer,integer) from public,anon,authenticated,service_role;

-- Anchor every interval to the first local date. Jan 31 becomes Feb 28/29,
-- then Mar 31. Never interpolate a nonexistent wall time during spring forward.
create function private.calendar_times(
  p_start timestamptz,p_end timestamptz,p_zone text,p_frequency text,p_count integer,p_until date
) returns table(starts_at timestamptz,ends_at timestamptz)
language plpgsql set search_path=pg_catalog as $$
declare
  step interval;
  anchor timestamp;
  local_start timestamp;
  local_end timestamp;
  n integer:=0;
begin
  if p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end) or p_end<=p_start
    or not exists(select from pg_timezone_names where name=p_zone) then
    raise exception 'Check the appointment date, time and time zone.';
  end if;
  step:=case p_frequency when 'daily' then interval '1 day' when 'weekly' then interval '7 days'
    when 'biweekly' then interval '14 days' when 'monthly' then interval '1 month' end;
  if p_frequency is null and p_count is null and p_until is null then
    return query select p_start,p_end;
    return;
  end if;
  if step is null or num_nonnulls(p_count,p_until)<>1 or p_count not between 2 and 52 or not isfinite(p_until) then
    raise exception 'Choose a repeat pattern and either an end date or 2 to 52 appointments.';
  end if;
  anchor:=p_start at time zone p_zone;
  loop
    local_start:=anchor+n*step;
    exit when n=p_count or local_start::date>p_until;
    if n>=52 then raise exception 'Choose an earlier end date. A series can have up to 52 appointments.'; end if;
    local_end:=local_start+((p_end at time zone p_zone)-anchor);
    starts_at:=case when n=0 then p_start else local_start at time zone p_zone end;
    ends_at:=case when n=0 then p_end else local_end at time zone p_zone end;
    if starts_at at time zone p_zone<>local_start or ends_at at time zone p_zone<>local_end or ends_at<=starts_at then
      raise exception 'Choose a different time. The clock changes on %.',local_start::date;
    end if;
    return next;
    n:=n+1;
  end loop;
  if n<2 then raise exception 'Choose an end date that includes at least two appointments.'; end if;
end;
$$;
revoke all on function private.calendar_times(timestamptz,timestamptz,text,text,integer,date) from public,anon,authenticated,service_role;

-- Replace the old signature with trailing defaults so old callers still resolve
-- unambiguously. A single transaction creates the lead and all occurrences.
drop function public.schedule_calendar_appointment(uuid,timestamptz,timestamptz,text,text,text,text,uuid,text,text,text);
drop function private.schedule_calendar_appointment(uuid,timestamptz,timestamptz,text,text,text,text,uuid,text,text,text);
create function private.schedule_calendar_appointment(
  p_staff_id uuid,p_start timestamptz,p_end timestamptz,p_zone text,p_type text,
  p_format text,p_location_url text,p_contact_id uuid,p_first text,p_last text,p_email text,
  p_secondary_email text default null,p_frequency text default null,p_count integer default null,p_until date default null
) returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor uuid:=auth.uid();
  person uuid:=p_contact_id;
  coaching boolean:=p_type='coaching_session';
  kind text:=case when coaching then 'coaching_session' else 'journey_appointment' end;
  permission text:=case when coaching then 'coaching.manage' else 'crm.manage' end;
  series uuid:=case when p_frequency is not null then gen_random_uuid() end;
  mail text;
  membership uuid;
  last_number integer;
  slot record;
  booking uuid;
  first_booking uuid;
  n integer:=0;
begin
  if actor is null or not private.my_schedule_access() or not private.can_schedule(p_staff_id)
    or not private.staff_has_permission(actor,permission)
    or (coaching and not private.staff_has_permission(p_staff_id,'coaching.manage')) then
    raise exception 'Scheduling access required.' using errcode='42501';
  end if;
  if p_type is null or p_type not in ('consultation','application_interview','coaching_session')
    or p_format is null or p_format not in ('Zoom / video','Phone','In person')
    or (p_location_url is not null and (length(p_location_url)>1000
      or p_location_url !~* '^https://[a-z0-9-]+([.][a-z0-9-]+)+(/[^[:space:]]*)?$')) then
    raise exception 'Check the appointment type, format and meeting link.';
  end if;
  if person is null then
    mail:=private.calendar_email(p_email);
    if coaching or coalesce(length(trim(p_first)),0) not between 1 and 100
      or coalesce(length(trim(p_last)),0) not between 1 and 100 or mail is null then
      raise exception 'Enter a name and email for a consultation or interview.';
    end if;
    begin
      insert into public.contacts(first_name,last_name,email,lifecycle_stage,first_source,last_source,assigned_to,consultation_status)
      values(trim(p_first),trim(p_last),mail,'lead','team_calendar','team_calendar',p_staff_id,
        case when p_type='consultation' then 'scheduled' else 'not_scheduled' end)
      returning id into person;
    exception when unique_violation then
      raise exception 'Could not add this lead. Search existing contacts or check with a manager.';
    end;
  end if;
  if not private.staff_can_access_contact(actor,person)
    or not exists(select from public.contacts where id=person and record_kind='crm') then
    raise exception 'Contact access required.' using errcode='42501';
  end if;
  if coaching then
    select ca.membership_id into membership from public.client_access ca
      join public.client_memberships cm on cm.id=ca.membership_id
      where ca.contact_id=person and ca.status='active' and cm.status='active' for update of cm;
    if membership is null then raise exception 'Choose an active member for a coaching session.'; end if;
    select coalesce(max(session_number),0) into last_number from public.coaching_sessions
      where membership_id=membership and contact_id=person;
  end if;
  -- Each insert runs the existing serialized capacity guard over both tables.
  for slot in select *,count(*) over()::integer as total
    from private.calendar_times(p_start,p_end,p_zone,p_frequency,p_count,p_until)
    order by starts_at
  loop
    n:=n+1;
    booking:=gen_random_uuid();
    first_booking:=coalesce(first_booking,booking);
    perform private.save_calendar_details(kind,booking,person,p_secondary_email,series,p_frequency,
      case when series is not null then n end,case when series is not null then slot.total end);
    if coaching then
      insert into public.coaching_sessions(id,contact_id,membership_id,coach_user_id,session_number,
        status,scheduled_start,scheduled_end,format,location_url,created_by)
      values(booking,person,membership,p_staff_id,last_number+n,'scheduled',
        slot.starts_at,slot.ends_at,p_format,p_location_url,actor);
    else
      insert into public.journey_appointments(id,contact_id,appointment_type,status,provider,
        scheduled_start,scheduled_end,time_zone,format,location_url,assigned_to,created_by)
      values(booking,person,p_type,'scheduled','team_calendar',slot.starts_at,slot.ends_at,p_zone,p_format,p_location_url,p_staff_id,actor);
    end if;
  end loop;
  return first_booking;
end;
$$;
create function public.schedule_calendar_appointment(
  p_staff_id uuid,p_start timestamptz,p_end timestamptz,p_zone text,p_type text,
  p_format text,p_location_url text,p_contact_id uuid,p_first text,p_last text,p_email text,
  p_secondary_email text default null,p_frequency text default null,p_count integer default null,p_until date default null
) returns uuid language sql security invoker set search_path=pg_catalog as $$
  select private.schedule_calendar_appointment(p_staff_id,p_start,p_end,p_zone,p_type,p_format,p_location_url,
    p_contact_id,p_first,p_last,p_email,p_secondary_email,p_frequency,p_count,p_until);
$$;
revoke all on function
  private.schedule_calendar_appointment(uuid,timestamptz,timestamptz,text,text,text,text,uuid,text,text,text,text,text,integer,date),
  public.schedule_calendar_appointment(uuid,timestamptz,timestamptz,text,text,text,text,uuid,text,text,text,text,text,integer,date)
  from public,anon,authenticated,service_role;
grant execute on function
  private.schedule_calendar_appointment(uuid,timestamptz,timestamptz,text,text,text,text,uuid,text,text,text,text,text,integer,date),
  public.schedule_calendar_appointment(uuid,timestamptz,timestamptz,text,text,text,text,uuid,text,text,text,text,text,integer,date)
  to authenticated;

-- Previously a status change completed every open preparation task for this
-- coach and contact. Give each occurrence its own task and move that same task
-- with it. For old unlinked sessions, match only an unambiguous original task.
create function private.calendar_prep_task(p_session public.coaching_sessions)
returns uuid language sql stable set search_path=pg_catalog as $$
  select coalesce(
    (select prep_task_id from private.calendar_details where session_id=p_session.id
      and contact_id=p_session.contact_id),
    (select (array_agg(t.id))[1] from public.follow_up_tasks t
      where t.contact_id=p_session.contact_id and t.assigned_to=p_session.coach_user_id
        and t.task_type='coaching' and t.title='Prepare for coaching session' and t.status='open'
        and t.created_at=p_session.created_at and t.due_at=greatest(t.created_at,p_session.scheduled_start-interval '24 hours')
        and not exists(select from private.calendar_details where prep_task_id=t.id)
      having count(*)=1)
  );
$$;
revoke all on function private.calendar_prep_task(public.coaching_sessions) from public,anon,authenticated,service_role;

create or replace function private.create_coaching_session_prep_task()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare
  task uuid;
  due timestamptz:=greatest(now(),new.scheduled_start-interval '24 hours');
  urgency text:=case when new.scheduled_start<=now()+interval '24 hours' then 'high' else 'normal' end;
begin
  if new.status<>'scheduled' or new.scheduled_start is null then return new; end if;
  if tg_op='UPDATE' and old.status='scheduled' and old.contact_id=new.contact_id then
    if (new.scheduled_start,new.coach_user_id) is not distinct from (old.scheduled_start,old.coach_user_id) then
      return new;
    end if;
    task:=private.calendar_prep_task(old);
    if task is not null then
      update public.follow_up_tasks set due_at=due,priority=urgency,
        assigned_to=case when assigned_to=old.coach_user_id then new.coach_user_id else assigned_to end
      where id=task and contact_id=new.contact_id and status='open';
    end if;
  end if;
  if task is null then
    insert into public.follow_up_tasks(contact_id,assigned_to,title,due_at,status,priority,task_type,instructions)
    values(new.contact_id,new.coach_user_id,'Prepare for coaching session',due,'open',urgency,'coaching',
      'Review the client’s latest goals, habits, progress entries, weekly check-in, open assignments and prior coaching notes before the session.')
    returning id into task;
  end if;
  insert into private.calendar_details as d(item_type,item_id,contact_id,prep_task_id)
    values('coaching_session',new.id,new.contact_id,task)
  on conflict (item_type,item_id) do update set prep_task_id=excluded.prep_task_id where d.contact_id=excluded.contact_id;
  return new;
end;
$$;

create or replace function private.sync_coaching_session_status()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
  if old.status is distinct from new.status and new.status in ('completed','cancelled','no_show') then
    update public.follow_up_tasks set status='completed',completed_at=coalesce(completed_at,now())
      where id=private.calendar_prep_task(old) and contact_id=new.contact_id and status='open';
    if new.status='completed' and new.completed_at is null then
      update public.coaching_sessions set completed_at=now() where id=new.id;
    end if;
    insert into public.contact_activity(contact_id,activity_type,title,detail,actor_user_id,metadata)
    values(new.contact_id,
      case new.status when 'completed' then 'coaching_session_completed'
        when 'no_show' then 'coaching_session_no_show' else 'coaching_session_cancelled' end,
      case new.status when 'completed' then 'Coaching session completed'
        when 'no_show' then 'Coaching session missed' else 'Coaching session cancelled' end,
      case when new.scheduled_start is not null then new.scheduled_start::text end,
      new.coach_user_id,jsonb_build_object('session_id',new.id,'status',new.status));
  end if;
  return new;
end;
$$;
revoke all on function private.create_coaching_session_prep_task(),private.sync_coaching_session_status()
  from public,anon,authenticated,service_role;

-- A coaching appointment must also be able to exclude itself from the preview.
create or replace function private.check_schedule_capacity(
  p_staff_id uuid,p_start timestamptz,p_contact_id uuid,p_exclude_id uuid
) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
  if auth.uid() is null or not private.my_schedule_access() or not private.can_schedule(p_staff_id)
    or (p_contact_id is not null and not private.staff_can_access_contact(auth.uid(),p_contact_id))
    or (p_exclude_id is not null and not exists(
      select from public.journey_appointments where id=p_exclude_id and contact_id=p_contact_id
      union all
      select from public.coaching_sessions where id=p_exclude_id and contact_id=p_contact_id
        and private.staff_has_permission(auth.uid(),'coaching.view')
    )) then
    raise exception 'Scheduling access required.' using errcode='42501';
  end if;
  if p_start is null or not isfinite(p_start) then raise exception 'Choose a valid start time.'; end if;
  return private.schedule_capacity(p_staff_id,p_start,p_contact_id,p_exclude_id);
end;
$$;

-- Lock only the selected occurrence. A stale tab cannot undo a later move,
-- cancellation or completion. Never accept the contact or assignee from the UI.
create function private.reschedule_calendar_item(
  p_item_type text,p_item_id uuid,p_start timestamptz,p_end timestamptz,
  p_zone text,p_expected_start timestamptz,p_secondary_email text
) returns void language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor uuid:=auth.uid();
  person uuid;
  staff uuid;
  coaching boolean:=p_item_type='coaching_session';
begin
  if actor is null or not private.my_schedule_access() or p_expected_start is null then
    raise exception 'Scheduling access required.' using errcode='42501';
  end if;
  if coaching then
    select contact_id,coach_user_id into person,staff from public.coaching_sessions
      where id=p_item_id and status='scheduled' and scheduled_start=p_expected_start
        and private.staff_action_allowed(actor,'coaching.manage',contact_id)
        and private.staff_has_permission(actor,'coaching.view') for update;
  elsif p_item_type='journey_appointment' then
    select contact_id,assigned_to into person,staff from public.journey_appointments
      where id=p_item_id and status='scheduled' and scheduled_start=p_expected_start
        and private.staff_action_allowed(actor,'crm.manage',contact_id) for update;
  else
    raise exception 'Choose a calendar appointment.';
  end if;
  if person is null or not private.can_schedule(staff)
    or (coaching and not private.staff_has_permission(staff,'coaching.manage')) then
    raise exception 'Appointment unavailable or changed. Refresh the calendar and try again.' using errcode='42501';
  end if;
  perform private.calendar_times(p_start,p_end,p_zone,null,null,null);
  perform private.save_calendar_details(p_item_type,p_item_id,person,p_secondary_email);
  if coaching then
    update public.coaching_sessions set scheduled_start=p_start,scheduled_end=p_end,updated_at=clock_timestamp()
      where id=p_item_id;
  else
    update public.journey_appointments set scheduled_start=p_start,scheduled_end=p_end,time_zone=p_zone,updated_at=clock_timestamp()
      where id=p_item_id;
  end if;
  insert into public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
    values(person,'appointment_updated','Appointment updated',actor,
      jsonb_build_object('item_type',p_item_type,'item_id',p_item_id,'previous_start',p_expected_start,'scheduled_start',p_start));
end;
$$;
create function public.reschedule_calendar_item(
  p_item_type text,p_item_id uuid,p_start timestamptz,p_end timestamptz,
  p_zone text,p_expected_start timestamptz,p_secondary_email text
) returns void language sql security invoker set search_path=pg_catalog as $$
  select private.reschedule_calendar_item(p_item_type,p_item_id,p_start,p_end,p_zone,p_expected_start,p_secondary_email);
$$;
revoke all on function
  private.reschedule_calendar_item(text,uuid,timestamptz,timestamptz,text,timestamptz,text),
  public.reschedule_calendar_item(text,uuid,timestamptz,timestamptz,text,timestamptz,text)
  from public,anon,authenticated,service_role;
grant execute on function
  private.reschedule_calendar_item(text,uuid,timestamptz,timestamptz,text,timestamptz,text),
  public.reschedule_calendar_item(text,uuid,timestamptz,timestamptz,text,timestamptz,text)
  to authenticated;

-- People / Coaching and Journey use their own single-appointment forms.
-- Whitelist their fields, derive the actor and persist the address atomically.
create function private.save_contact_appointment(p_item_type text,p_booking jsonb,p_secondary_email text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor uuid:=auth.uid();
  person uuid:=(p_booking->>'contact_id')::uuid;
  booking uuid:=coalesce((p_booking->>'id')::uuid,gen_random_uuid());
  coaching boolean:=p_item_type='coaching_session';
  permission text:=case when coaching then 'coaching.manage' else 'crm.manage' end;
  starts_at timestamptz:=(p_booking->>'scheduled_start')::timestamptz;
  ends_at timestamptz:=(p_booking->>'scheduled_end')::timestamptz;
  meeting text:=p_booking->>'location_url';
  address text;
  appointment public.journey_appointments%rowtype;
  session public.coaching_sessions%rowtype;
  result jsonb;
begin
  if actor is null or not private.my_schedule_access() or person is null
    or not private.staff_action_allowed(actor,permission,person)
    or not exists(select from public.contacts where id=person and record_kind='crm') then
    raise exception 'Scheduling access required.' using errcode='42501';
  end if;
  if (starts_at is null and (coaching or p_booking->>'status' in ('scheduled','completed')))
    or not isfinite(starts_at) or not isfinite(ends_at) or ends_at<=starts_at
    or (meeting is not null and (length(meeting)>1000 or meeting !~* '^https://[a-z0-9-]+([.][a-z0-9-]+)+(/[^[:space:]]*)?$')) then
    raise exception 'Check the appointment time and meeting link.';
  end if;
  if coaching then
    session:=jsonb_populate_record(null::public.coaching_sessions,p_booking);
    if not private.staff_has_permission(actor,'coaching.view') or not private.can_schedule(session.coach_user_id)
      or not private.staff_has_permission(session.coach_user_id,'coaching.manage')
      or not exists(select from public.client_access ca join public.client_memberships cm on cm.id=ca.membership_id
        where ca.membership_id=session.membership_id and ca.contact_id=person and ca.status='active' and cm.status='active') then
      raise exception 'Choose an active member and coach.' using errcode='42501';
    end if;
    address:=private.save_calendar_details(p_item_type,booking,person,p_secondary_email);
    insert into public.coaching_sessions(id,contact_id,membership_id,coach_user_id,session_number,
      status,scheduled_start,scheduled_end,format,location_url,client_agenda,created_by)
    values(booking,person,session.membership_id,session.coach_user_id,session.session_number,
      'scheduled',starts_at,ends_at,session.format,meeting,session.client_agenda,actor)
    returning to_jsonb(coaching_sessions.*) into result;
  elsif p_item_type='journey_appointment' then
    appointment:=jsonb_populate_record(null::public.journey_appointments,p_booking);
    if appointment.appointment_type not in ('consultation','application_interview')
      or (appointment.assigned_to is not null and not private.can_schedule(appointment.assigned_to))
      or not exists(select from public.contact_journeys j join public.contact_journey_steps s on s.journey_id=j.id
        where j.id=appointment.journey_id and j.contact_id=person and s.id=appointment.journey_step_id) then
      raise exception 'Check the journey, step and assigned coach.' using errcode='42501';
    end if;
    if appointment.time_zone is not null and not exists(select from pg_timezone_names where name=appointment.time_zone) then
      raise exception 'Choose a valid time zone, such as America/Chicago.';
    end if;
    if appointment.id is not null then
      perform 1 from public.journey_appointments j
        where j.id=booking and j.contact_id=person and j.journey_id=appointment.journey_id
          and j.appointment_type=appointment.appointment_type for update;
      if not found then raise exception 'Reopen the appointment to check the contact.' using errcode='42501'; end if;
    end if;
    address:=private.save_calendar_details(p_item_type,booking,person,p_secondary_email);
    if appointment.id is null then
      insert into public.journey_appointments(id,contact_id,journey_id,journey_step_id,appointment_type,
        status,provider,scheduled_start,scheduled_end,time_zone,format,location_url,assigned_to,created_by)
      values(booking,person,appointment.journey_id,appointment.journey_step_id,appointment.appointment_type,
        appointment.status,'manual',starts_at,ends_at,appointment.time_zone,appointment.format,meeting,appointment.assigned_to,actor)
      returning to_jsonb(journey_appointments.*) into result;
    else
      update public.journey_appointments set journey_step_id=appointment.journey_step_id,status=appointment.status,
        scheduled_start=starts_at,scheduled_end=ends_at,time_zone=appointment.time_zone,format=appointment.format,
        location_url=meeting,assigned_to=appointment.assigned_to,updated_at=clock_timestamp()
      where id=booking returning to_jsonb(journey_appointments.*) into result;
    end if;
  else
    raise exception 'Choose a calendar appointment.';
  end if;
  return result||jsonb_build_object('secondary_email',address);
end;
$$;
create function public.save_contact_appointment(p_item_type text,p_booking jsonb,p_secondary_email text)
returns jsonb language sql security invoker set search_path=pg_catalog as $$
  select private.save_contact_appointment(p_item_type,p_booking,p_secondary_email);
$$;
revoke all on function private.save_contact_appointment(text,jsonb,text),public.save_contact_appointment(text,jsonb,text)
  from public,anon,authenticated,service_role;
grant execute on function private.save_contact_appointment(text,jsonb,text),public.save_contact_appointment(text,jsonb,text)
  to authenticated;

commit;
