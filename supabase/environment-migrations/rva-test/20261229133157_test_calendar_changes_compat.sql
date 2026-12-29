-- RVA TEST ferlxtisjxdvkjkgkqiy only. Apply this file as one transaction
-- IN PLACE OF 20261228185445_calendar_changes on the #459 + #460 TEST branch.
-- Never append it after that migration or change the production migration order.
-- The migration runner supplies the transaction. Use psql -1 for local tests.
set local lock_timeout='5s';
do $guard$
begin
  if current_database() !~ '^rva_gate_[0-9]+_[0-9]+$' then
    if (select count(*) from supabase_migrations.schema_migrations
        where (version,name) in (('20261227180218','scoped_coach_calendar'),
           ('20261228092320','calendar_series_and_recipients'),
           ('20261228092833','appointment_email_delivery'),
           ('20261228100717','test_elle_coach_calendar_hold'))) <> 4 then
      raise exception 'Isolated RVA TEST ledger required';
    end if;
  end if;
  if to_regprocedure('public.edit_calendar_appointment(text,uuid,timestamptz,timestamptz,timestamptz,text,text,text)') is null
    or to_regclass('private.calendar_details') is null
    or to_regclass('private.appointment_email_sources') is null
    or to_regclass('public.calendar_reschedule_requests') is not null
    or (select array_agg(attname::text order by attnum) from pg_attribute
        where attrelid='public.admin_team_calendar'::regclass and attnum>20 and not attisdropped)
       is distinct from array['secondary_email','series_id','frequency','occurrence_number','occurrence_count'] then
    raise exception 'Unexpected calendar shape. Review the TEST ledger before proceeding.';
  end if;
end
$guard$;

alter table public.journey_appointments add column location text check (length(location)<=250);
alter table public.coaching_sessions
  add column location text check (length(location)<=250),
  add column time_zone text;

-- One pending proposal per booking. Replacing the time rotates the request id,
-- so a staff tab can never accept a different proposal with the same button.
create table public.calendar_reschedule_requests (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid unique references public.journey_appointments on delete cascade,
  session_id uuid unique references public.coaching_sessions on delete cascade,
  requested_start timestamptz not null check (isfinite(requested_start)),
  requested_by uuid not null references auth.users on delete cascade,
  contact_id uuid not null references public.contacts on delete cascade,
  check (num_nonnulls(appointment_id,session_id)=1)
);
alter table public.calendar_reschedule_requests enable row level security;
revoke all on public.calendar_reschedule_requests from public,anon,authenticated,service_role;
grant select on public.calendar_reschedule_requests to authenticated;
create policy lifecycle_paid_access on public.calendar_reschedule_requests as restrictive
  for select to authenticated using ((select private.active_staff_session()) or (select private.full_member_access()));
create policy own_reschedule on public.calendar_reschedule_requests for select to authenticated using (
  (requested_by=(select auth.uid()) and exists (
    select from public.client_access ca where ca.user_id=(select auth.uid())
      and ca.contact_id=calendar_reschedule_requests.contact_id and ca.status='active' and not ca.needs_onboarding_claim
  )) or ((select private.my_schedule_access()) and private.staff_action_allowed((select auth.uid()),
      case when session_id is null then 'crm.manage' else 'coaching.manage' end,contact_id))
);

create or replace view public.admin_team_calendar with (security_invoker=true) as
select 'journey_appointment'::text item_type, a.id item_id, a.contact_id,
  trim(concat_ws(' ',c.first_name,c.last_name)) person_name,c.email,
  a.appointment_type,a.status,a.scheduled_start,a.scheduled_end,a.time_zone,a.format,a.location_url,
  a.assigned_to staff_user_id,s.display_name staff_name,a.journey_id,a.journey_step_id,
  a.client_notes,a.staff_notes,a.created_at,a.updated_at,
  d.secondary_email,d.series_id,d.frequency,d.occurrence_number,d.occurrence_count,
  a.location,r.id request_id,r.requested_start
from public.journey_appointments a
join public.contacts c on c.id=a.contact_id
left join public.staff_directory s on s.user_id=a.assigned_to
left join private.calendar_details d on d.item_type='journey_appointment'
  and d.item_id=a.id and d.contact_id=a.contact_id
left join public.calendar_reschedule_requests r on r.appointment_id=a.id
-- A converted coaching request and its session are one calendar slot.
where not exists (select from public.coaching_sessions cs
  where cs.appointment_id=a.id and cs.contact_id=a.contact_id and cs.status<>'cancelled')
union all
select 'coaching_session',a.id,a.contact_id,trim(concat_ws(' ',c.first_name,c.last_name)),c.email,
  'coaching_session',a.status,a.scheduled_start,a.scheduled_end,a.time_zone,a.format,a.location_url,
  a.coach_user_id,s.display_name,null::uuid,a.appointment_id,
  a.client_agenda,null::text,a.created_at,a.updated_at,
  d.secondary_email,d.series_id,d.frequency,d.occurrence_number,d.occurrence_count,
  a.location,r.id,r.requested_start
from public.coaching_sessions a
join public.contacts c on c.id=a.contact_id
left join public.staff_directory s on s.user_id=a.coach_user_id
left join private.calendar_details d on d.item_type='coaching_session'
  and d.item_id=a.id and d.contact_id=a.contact_id
left join public.calendar_reschedule_requests r on r.session_id=a.id;

create or replace view public.my_coaching_sessions with (security_invoker=true) as
select a.id session_id,a.contact_id,a.membership_id,a.coach_user_id,s.display_name coach_name,
  a.appointment_id,a.session_number,a.status,a.scheduled_start,a.scheduled_end,a.format,
  a.location_url,a.client_agenda,a.completed_at,a.created_at,a.location,r.id request_id,r.requested_start
from public.client_access ca
join public.coaching_sessions a on a.contact_id=ca.contact_id
left join public.staff_directory s on s.user_id=a.coach_user_id
left join public.calendar_reschedule_requests r on r.session_id=a.id
where ca.user_id=(select auth.uid())
order by a.scheduled_start desc nulls last,a.created_at desc;

-- Explicitly member-scoped. No contact, staff notes, or staff identifiers.
create view public.my_calendar_appointments with (security_invoker=true) as
select 'journey_appointment'::text item_type,a.id item_id,a.appointment_type,
  a.scheduled_start,a.scheduled_end,a.format,a.location_url,a.location,r.id request_id,r.requested_start
from public.journey_appointments a
left join public.calendar_reschedule_requests r on r.appointment_id=a.id
where not exists (select from public.coaching_sessions cs
  where cs.appointment_id=a.id and cs.contact_id=a.contact_id and cs.status<>'cancelled')
and a.status='scheduled' and (select private.full_member_access()) and exists (
  select from public.client_access ca where ca.contact_id=a.contact_id and ca.user_id=(select auth.uid())
    and ca.status='active' and not ca.needs_onboarding_claim
)
union all
select 'coaching_session',a.id,'coaching_session',a.scheduled_start,a.scheduled_end,
  a.format,a.location_url,a.location,r.id,r.requested_start
from public.coaching_sessions a
left join public.calendar_reschedule_requests r on r.session_id=a.id
where a.status='scheduled' and (select private.full_member_access()) and exists (
  select from public.client_access ca where ca.contact_id=a.contact_id and ca.user_id=(select auth.uid())
    and ca.status='active' and not ca.needs_onboarding_claim
    and (a.membership_id is null or ca.membership_id=a.membership_id)
);
revoke all on public.my_calendar_appointments from public,anon,authenticated,service_role;
grant select on public.my_calendar_appointments to authenticated;

-- The existing capacity calculator and before-write triggers already count both
-- tables. Allow a scoped coaching edit to exclude its own row from previews.
-- The installed capacity preview already excludes the selected coaching
-- session. Keep its permissions and the existing calendar_details prep-task
-- association used both when moving an occurrence and when closing it.

-- Delivery and push queues run on INSERT. Retire superseded notices and queued
-- work, leaving previously sent delivery history intact. Use a fresh insert
-- for the current schedule so quiet hours and channel preferences apply again.
-- The generic staff notice policy is broader than calendar contact scope.
-- Only recipients may read booking links and requested-time notices.
create policy calendar_notice_recipient on public.member_notifications as restrictive for select to authenticated
  using (notification_type not in ('appointment_scheduled','appointment_reschedule_requested')
    or user_id=(select auth.uid()));
create index calendar_notice_source on public.member_notifications(source_id)
  where source_id is not null;
-- #460 tracks each opt-in copy by its original job. Include coaching
-- confirmations and retire pending pushes before the source ID is cleared.
create or replace function private.copy_appointment_email()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare
  item private.calendar_details%rowtype;
begin
  select d.* into item
  from public.member_notifications n
  join private.calendar_details d on d.item_id = n.source_id and d.contact_id = n.contact_id
  where n.id = new.notification_id and n.user_id = new.user_id and n.contact_id = new.contact_id
    and (
      (d.item_type = 'journey_appointment' and (
        (n.notification_type = 'appointment_scheduled' and n.source_type = 'appointment')
        or (n.notification_type = 'appointment_reminder' and n.source_type in ('journey_appointment_24h','journey_appointment_2h'))
      ))
      or (d.item_type = 'coaching_session' and n.notification_type = 'appointment_scheduled'
        and n.source_type = 'coaching_session')
      or (d.item_type = 'coaching_session' and n.notification_type = 'coaching_reminder'
        and n.source_type in ('coaching_session_24h','coaching_session_2h'))
    ) for share of d;
  if found then
    insert into private.appointment_email_sources values(new.id,item.item_type,item.item_id);
    if item.secondary_email is not null then
      perform private.queue_appointment_copy(new.id,item.secondary_email);
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.retire_appointment_notices()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  with retired as (
    update public.member_notifications
    set status = 'dismissed', source_id = null, link_url = null
    where source_id = old.id and contact_id = old.contact_id and (
      (tg_table_name = 'journey_appointments' and source_type in ('appointment','journey_appointment_24h','journey_appointment_2h'))
      or (tg_table_name = 'coaching_sessions' and source_type in ('coaching_session_24h','coaching_session_2h'))
    )
    returning id
  ), retired_push as (
    update public.push_delivery_jobs set status='cancelled',updated_at=now()
      where status='queued' and notification_id in (select id from retired)
  ), obsolete as (
    select j.id from public.notification_delivery_jobs j join retired r on j.notification_id = r.id
  )
  update public.notification_delivery_jobs
    set status = 'cancelled', updated_at = now()
    where status in ('queued','blocked','failed')
      and (id in (select id from obsolete) or appointment_copy_of in (select id from obsolete));
  return new;
end;
$$;

create function private.retire_calendar_notice(p_kind text,p_source text,p_id uuid)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare
  old_id uuid;
begin
  for old_id in
    update public.member_notifications
    set status='dismissed',source_id=null,link_url=null
    where notification_type=p_kind and source_type=p_source and source_id=p_id
    returning id
  loop
    -- A link-only edit does not run the time-change trigger from #460.
    -- Retire the original and its partner copy together, preserving sent jobs.
    update public.notification_delivery_jobs set status='cancelled',updated_at=now()
      where status in ('queued','blocked','failed')
        and (notification_id=old_id or appointment_copy_of in
             (select id from public.notification_delivery_jobs where notification_id=old_id));
    update public.push_delivery_jobs set status='cancelled'
      where notification_id=old_id and status='queued';
  end loop;
end;
$$;
revoke all on function private.retire_calendar_notice(text,text,uuid) from public,anon,authenticated,service_role;

create function private.notify_calendar_request(p_staff uuid,p_contact uuid,p_start timestamptz,p_request uuid)
returns void language plpgsql security definer set search_path=pg_catalog as $$
begin
  if private.can_schedule(p_staff) and private.staff_can_access_contact(p_staff,p_contact) then
    insert into public.member_notifications(user_id,notification_type,title,body,source_type,source_id)
      values(p_staff,'appointment_reschedule_requested','New time requested',
        'Open the '||to_char(p_start at time zone 'UTC','Mon FMDD, YYYY FMHH12:MI AM')||
        ' UTC appointment in Team Calendar to review the request.','calendar_request',p_request);
  end if;
end;
$$;
revoke all on function private.notify_calendar_request(uuid,uuid,timestamptz,uuid) from public,anon,authenticated,service_role;

create or replace function private.notify_member_appointment()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare
  staff uuid;
  previous_staff uuid;
  member_plan uuid;
  kind text;
  source text;
  proposal uuid;
  heading text;
  summary text;
  safe_link text;
  zone text;
begin
  if tg_table_name='coaching_sessions' then
    staff:=new.coach_user_id;
    if tg_op='UPDATE' then previous_staff:=old.coach_user_id; end if;
    member_plan:=new.membership_id;
    kind:='coaching_session';
    source:='coaching_session';
  else
    staff:=new.assigned_to;
    if tg_op='UPDATE' then previous_staff:=old.assigned_to; end if;
    kind:=new.appointment_type;
    source:='appointment';
  end if;
  if tg_op='UPDATE' then
    if (old.status,old.scheduled_start,old.scheduled_end,old.format,old.location_url,old.location,
        old.time_zone,old.contact_id) is not distinct from
       (new.status,new.scheduled_start,new.scheduled_end,new.format,new.location_url,new.location,
        new.time_zone,new.contact_id) then
      if source='appointment' then
        if (staff,kind) is not distinct from (old.assigned_to,old.appointment_type) then return new; end if;
      elsif (staff,member_plan) is not distinct from (old.coach_user_id,old.membership_id) then return new;
      end if;
    end if;
    -- A changed slot or a terminal status makes an earlier proposal obsolete.
    if old.scheduled_start is distinct from new.scheduled_start or new.status<>'scheduled'
       or old.contact_id is distinct from new.contact_id then
      delete from public.calendar_reschedule_requests
      where (source='appointment' and appointment_id=new.id) or (source='coaching_session' and session_id=new.id)
      returning id into proposal;
      if proposal is not null then
        perform private.retire_calendar_notice('appointment_reschedule_requested','calendar_request',proposal);
      end if;
      if source='appointment' then
        perform private.retire_calendar_notice('appointment_reminder','journey_appointment_24h',new.id);
        perform private.retire_calendar_notice('appointment_reminder','journey_appointment_2h',new.id);
      else
        perform private.retire_calendar_notice('coaching_reminder','coaching_session_24h',new.id);
        perform private.retire_calendar_notice('coaching_reminder','coaching_session_2h',new.id);
      end if;
    elsif staff is distinct from previous_staff then
      select id into proposal from public.calendar_reschedule_requests
        where (source='appointment' and appointment_id=new.id) or (source='coaching_session' and session_id=new.id);
      if proposal is not null then
        perform private.retire_calendar_notice('appointment_reschedule_requested','calendar_request',proposal);
        perform private.notify_calendar_request(staff,new.contact_id,new.scheduled_start,proposal);
      end if;
    end if;
    perform private.retire_calendar_notice('appointment_scheduled',source,new.id);
  end if;
  if new.status<>'scheduled' or new.scheduled_start is null then return new; end if;
  zone:=case when exists(select from pg_timezone_names where name=new.time_zone) then new.time_zone else 'UTC' end;
  if new.location_url ~* '^https://[a-z0-9-]+([.][a-z0-9-]+)+(/[^[:space:]]*)?$' then
    safe_link:=new.location_url;
  end if;
  heading:=case kind when 'coaching_session' then 'Coaching session scheduled'
    when 'consultation' then 'Consultation scheduled'
    when 'application_interview' then 'Interview scheduled' else 'Appointment scheduled' end;
  summary:='Appointment scheduled for '||
    to_char(new.scheduled_start at time zone zone,'Mon FMDD, YYYY "at" FMHH12:MI AM')||' ('||zone||').';

  insert into public.member_notifications(
    user_id,contact_id,notification_type,title,body,link_url,source_type,source_id
  )
  select distinct ca.user_id,new.contact_id,'appointment_scheduled',heading,summary,safe_link,source,new.id
  from public.client_access ca
  where ca.contact_id=new.contact_id and ca.status='active' and ca.user_id is not null
    and not ca.needs_onboarding_claim and (member_plan is null or ca.membership_id=member_plan)
  union
  -- Staff notifications must never borrow the client's contact/SMS destination.
  select staff,null::uuid,'appointment_scheduled',heading,summary,safe_link,source,new.id
  where private.can_schedule(staff) and private.staff_can_access_contact(staff,new.contact_id)
    and not exists(select from public.client_access ca where ca.user_id=staff and ca.contact_id=new.contact_id
      and ca.status='active' and not ca.needs_onboarding_claim and (member_plan is null or ca.membership_id=member_plan));
  return new;
end;
$$;
revoke all on function private.notify_member_appointment() from public,anon,authenticated,service_role;
create or replace trigger notify_member_appointment_trigger after insert or update of status,scheduled_start,
  scheduled_end,time_zone,location_url,location,format,contact_id,assigned_to,appointment_type
  on public.journey_appointments for each row execute function private.notify_member_appointment();
create trigger notify_coaching_appointment_trigger after insert or update of status,scheduled_start,
  scheduled_end,time_zone,location_url,location,format,contact_id,coach_user_id,membership_id
  on public.coaching_sessions for each row execute function private.notify_member_appointment();

-- One lock order (booking first, proposal second) for edits, replacement
-- proposals and acceptances. A member cannot invoke this helper directly.
create function private.lock_calendar_booking(p_item_type text,p_item_id uuid,p_member boolean)
returns public.admin_team_calendar language plpgsql security definer set search_path=pg_catalog as $$
declare
  booking public.admin_team_calendar;
  permission text:=case p_item_type when 'coaching_session' then 'coaching.manage' else 'crm.manage' end;
begin
  if auth.uid() is null or not (case when p_member then private.full_member_access()
      else private.my_schedule_access() and private.staff_has_permission(auth.uid(),permission) end)
    or not (case when p_member then exists (
      select from public.my_calendar_appointments m where m.item_type=p_item_type and m.item_id=p_item_id
    ) else exists (
      select from public.admin_team_calendar a where a.item_type=p_item_type and a.item_id=p_item_id
        and private.staff_can_access_contact(auth.uid(),a.contact_id)
    ) end) then raise exception 'Appointment access required.' using errcode='42501'; end if;

  if p_item_type='coaching_session' then
    perform from public.coaching_sessions where id=p_item_id for update;
  else
    perform from public.journey_appointments where id=p_item_id for update;
  end if;
  select * into booking from public.admin_team_calendar a
    where a.item_type=p_item_type and a.item_id=p_item_id and a.status='scheduled';
  if not found then raise exception 'Refresh the calendar. This appointment is no longer scheduled.' using errcode='40001'; end if;
  if p_member then
    if not exists (select from public.my_calendar_appointments a where a.item_type=p_item_type and a.item_id=p_item_id)
    then raise exception 'Active member access required.' using errcode='42501'; end if;
  elsif not private.staff_action_allowed(auth.uid(),permission,booking.contact_id) then
    raise exception 'Scheduling access required.' using errcode='42501';
  end if;
  return booking;
end;
$$;
revoke all on function private.lock_calendar_booking(text,uuid,boolean) from public,anon,authenticated,service_role;

create function private.edit_calendar_appointment(
  p_item_type text,p_item_id uuid,p_updated_at timestamptz,p_staff_id uuid,
  p_start timestamptz,p_end timestamptz,p_zone text,p_type text,p_format text,p_location_url text,p_location text
) returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare
  booking public.admin_team_calendar:=private.lock_calendar_booking(p_item_type,p_item_id,false);
  permission text:=case p_item_type when 'coaching_session' then 'coaching.manage' else 'crm.manage' end;
begin
  if booking.updated_at is distinct from p_updated_at then
    raise exception 'Refresh the calendar. This appointment has changed.' using errcode='40001';
  end if;
  -- A shared calendar does not give a coach someone else's bookings.
  if private.active_staff_session() is not true
     or (booking.staff_user_id is distinct from auth.uid()
         and private.staff_has_permission(auth.uid(),'staff.manage') is not true) then
    raise exception 'Scheduling access required.' using errcode='42501';
  end if;
  if private.can_schedule(p_staff_id) is not true
    or not private.staff_action_allowed(p_staff_id,permission,booking.contact_id) then
    raise exception 'Choose staff with scheduling access to this client.' using errcode='42501';
  end if;
  if p_type is null or (p_type<>booking.appointment_type and
    (p_item_type<>'journey_appointment' or booking.journey_id is not null or booking.appointment_type='coaching_session'
      or p_type not in ('consultation','application_interview'))) then
    raise exception 'Keep the original appointment type for a journey or coaching session.';
  end if;
  if p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end) or p_end<=p_start
    or (p_start is distinct from booking.scheduled_start and p_start<=now())
    or not exists(select from pg_timezone_names where name=p_zone)
    or (p_format is distinct from booking.format and
        (p_format is null or p_format not in ('Zoom / video','Phone','In person','video','phone')))
    or (p_location_url is not null and (length(p_location_url)>1000
        or p_location_url !~* '^https://[a-z0-9-]+([.][a-z0-9-]+)+(/[^[:space:]]*)?$'))
    or length(p_location)>250 or p_location ~ '[[:cntrl:]]' then
    raise exception 'Check the future time, format, location and HTTPS meeting link.';
  end if;

  -- As in #467, a converted slot is edited through its session. Keep the
  -- linked source journey and the distinct eight-argument #459 API intact.
  -- The same capacity triggers that guard new bookings serialize the final
  -- write, excluding the current id. No status or entitlement transition.
  if p_item_type='coaching_session' then
    update public.coaching_sessions set scheduled_start=p_start,scheduled_end=p_end,
      coach_user_id=p_staff_id,time_zone=p_zone,format=p_format,
      location_url=p_location_url,location=nullif(trim(p_location),''),updated_at=clock_timestamp()
    where id=p_item_id;
  else
    update public.journey_appointments set scheduled_start=p_start,scheduled_end=p_end,
      assigned_to=p_staff_id,time_zone=p_zone,appointment_type=p_type,format=p_format,
      location_url=p_location_url,location=nullif(trim(p_location),''),updated_at=clock_timestamp()
    where id=p_item_id;
  end if;
  insert into public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
    values(booking.contact_id,'appointment_updated','Appointment updated',auth.uid(),
      jsonb_build_object('item_type',p_item_type,'item_id',p_item_id,'previous_start',booking.scheduled_start,
        'scheduled_start',p_start,'previous_staff',booking.staff_user_id,'assigned_to',p_staff_id));
  return p_item_id;
end;
$$;

create function private.request_calendar_reschedule(p_item_type text,p_item_id uuid,p_start timestamptz)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare
  booking public.admin_team_calendar:=private.lock_calendar_booking(p_item_type,p_item_id,true);
  proposal uuid;
begin
  if p_start is null or not isfinite(p_start) or p_start<=now() or booking.scheduled_start is null
     or booking.scheduled_start<=now() or p_start=booking.scheduled_start then
    raise exception 'Choose a different future time for an upcoming appointment.';
  end if;
  if booking.request_id is not null then
    if booking.requested_start=p_start then return booking.request_id; end if;
    delete from public.calendar_reschedule_requests where id=booking.request_id;
    perform private.retire_calendar_notice('appointment_reschedule_requested','calendar_request',booking.request_id);
  end if;
  insert into public.calendar_reschedule_requests(appointment_id,session_id,requested_start,requested_by,contact_id)
    values(case when p_item_type='journey_appointment' then p_item_id end,
      case when p_item_type='coaching_session' then p_item_id end,p_start,auth.uid(),booking.contact_id)
    returning id into proposal;
  perform private.notify_calendar_request(booking.staff_user_id,booking.contact_id,booking.scheduled_start,proposal);
  return proposal;
end;
$$;

create function private.accept_calendar_reschedule(p_request_id uuid)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare
  proposal public.calendar_reschedule_requests;
  booking public.admin_team_calendar;
  duration interval;
begin
  select * into proposal from public.calendar_reschedule_requests where id=p_request_id
    and private.my_schedule_access() and private.staff_can_access_contact(auth.uid(),contact_id);
  if not found then raise exception 'Request unavailable. Refresh the calendar.' using errcode='42501'; end if;
  booking:=private.lock_calendar_booking(
    case when proposal.session_id is null then 'journey_appointment' else 'coaching_session' end,
    coalesce(proposal.session_id,proposal.appointment_id),false);
  if booking.request_id is distinct from p_request_id or booking.requested_start<=now()
    or not exists (select from public.client_access ca join public.client_memberships cm on cm.id=ca.membership_id
      where ca.user_id=proposal.requested_by and ca.contact_id=booking.contact_id and ca.status='active'
        and cm.status='active' and not ca.needs_onboarding_claim
        and (proposal.session_id is null or exists (select from public.coaching_sessions cs
          where cs.id=proposal.session_id and (cs.membership_id is null or cs.membership_id=ca.membership_id)))) then
    raise exception 'Request unavailable. Refresh the calendar.' using errcode='40001';
  end if;
  duration:=booking.scheduled_end-booking.scheduled_start;
  if duration is null or duration<=interval '0' then duration:=interval '1 hour'; end if;
  return private.edit_calendar_appointment(
    booking.item_type,booking.item_id,booking.updated_at,booking.staff_user_id,
    proposal.requested_start,proposal.requested_start+duration,
    case when exists(select from pg_timezone_names where name=booking.time_zone) then booking.time_zone else 'UTC' end,
    booking.appointment_type,booking.format,booking.location_url,booking.location);
end;
$$;

create function public.edit_calendar_appointment(
  p_item_type text,p_item_id uuid,p_updated_at timestamptz,p_staff_id uuid,
  p_start timestamptz,p_end timestamptz,p_zone text,p_type text,p_format text,p_location_url text,p_location text
) returns uuid language sql security invoker set search_path=pg_catalog as $$
  select private.edit_calendar_appointment(p_item_type,p_item_id,p_updated_at,p_staff_id,
    p_start,p_end,p_zone,p_type,p_format,p_location_url,p_location);
$$;
create function public.request_calendar_reschedule(p_item_type text,p_item_id uuid,p_start timestamptz)
returns uuid language sql security invoker set search_path=pg_catalog as $$
  select private.request_calendar_reschedule(p_item_type,p_item_id,p_start);
$$;
create function public.accept_calendar_reschedule(p_request_id uuid)
returns uuid language sql security invoker set search_path=pg_catalog as $$
  select private.accept_calendar_reschedule(p_request_id);
$$;
revoke all on function
  public.edit_calendar_appointment(text,uuid,timestamptz,uuid,timestamptz,timestamptz,text,text,text,text,text),
  private.edit_calendar_appointment(text,uuid,timestamptz,uuid,timestamptz,timestamptz,text,text,text,text,text),
  public.request_calendar_reschedule(text,uuid,timestamptz),
  private.request_calendar_reschedule(text,uuid,timestamptz),
  public.accept_calendar_reschedule(uuid),private.accept_calendar_reschedule(uuid)
  from public,anon,authenticated,service_role;
grant execute on function
  public.edit_calendar_appointment(text,uuid,timestamptz,uuid,timestamptz,timestamptz,text,text,text,text,text),
  private.edit_calendar_appointment(text,uuid,timestamptz,uuid,timestamptz,timestamptz,text,text,text,text,text),
  public.request_calendar_reschedule(text,uuid,timestamptz),
  private.request_calendar_reschedule(text,uuid,timestamptz),
  public.accept_calendar_reschedule(uuid),private.accept_calendar_reschedule(uuid)
  to authenticated;

-- Verify the public contracts before the migration transaction can commit.
do $verify$
begin
  if (select array_agg(attname::text order by attnum) from pg_attribute
      where attrelid='public.admin_team_calendar'::regclass and attnum>20 and not attisdropped)
     is distinct from array['secondary_email','series_id','frequency','occurrence_number','occurrence_count',
       'location','request_id','requested_start']
    or to_regprocedure('public.edit_calendar_appointment(text,uuid,timestamptz,timestamptz,timestamptz,text,text,text)') is null
    or to_regprocedure('public.edit_calendar_appointment(text,uuid,timestamptz,uuid,timestamptz,timestamptz,text,text,text,text,text)') is null
    or to_regprocedure('public.request_calendar_reschedule(text,uuid,timestamptz)') is null
    or to_regprocedure('public.accept_calendar_reschedule(uuid)') is null
    or exists (select from pg_attribute where attrelid in ('public.my_calendar_appointments'::regclass,
          'public.my_coaching_sessions'::regclass) and attname='secondary_email' and not attisdropped) then
    raise exception 'Calendar compatibility contract failed';
  end if;
end
$verify$;
notify pgrst, 'reload schema';
