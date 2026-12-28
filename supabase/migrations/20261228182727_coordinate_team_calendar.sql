-- Coordinate existing appointments without granting access to People,
-- coaching records, team administration, new bookings or status commands.
begin;

insert into public.staff_permission_catalog
  (permission_key,label,category,description,sensitive,sort_order)
values ('calendar.coordinate','Coordinate team calendar','Scheduling',
        'View appointments for every coach and edit appointment times and second email addresses.',
        true,126);
insert into public.staff_role_permission_defaults(role,permission_key,allowed)
  select role,'calendar.coordinate',false
  from unnest(array['owner','admin','coach','support','financial']) as role;

-- An override cannot restore a suspended seat or an unfinished staff session.
-- Keep this capability separate from my_schedule_access, which also grants
-- booking and access to the staff library of meeting links.
create function private.can_coordinate_calendar()
returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select private.active_staff_session() is true and exists(
    select from public.staff_access s
    where s.user_id=auth.uid() and s.status='active' and s.onboarding_status in ('complete','waived')
      and s.role in ('owner','admin','coach','support')
      and private.staff_has_permission(s.user_id,'calendar.coordinate')
      and exists(select from public.staff_permission_catalog where permission_key='calendar.coordinate' and active)
  )
$$;
revoke all on function private.can_coordinate_calendar() from public,anon,authenticated,service_role;

-- Project only the appointment fields. Never return agendas, staff notes or
-- links into the client's journey. The normal staff view remains RLS scoped.
create function private.coordinator_calendar_items(p_start timestamptz,p_end timestamptz)
returns setof public.admin_team_calendar language plpgsql stable security definer set search_path=pg_catalog as $$
begin
  if private.can_coordinate_calendar() is not true then
    raise exception 'Team calendar coordination permission required.' using errcode='42501';
  end if;
  if p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end)
    or p_end<=p_start or p_end-p_start>interval '91 days' then
    raise exception 'Choose up to 91 calendar days.' using errcode='22023';
  end if;
  return query
    select a.item_type,a.item_id,a.contact_id,a.person_name,a.email,a.appointment_type,a.status,
           a.scheduled_start,a.scheduled_end,a.time_zone,a.format,a.location_url,a.staff_user_id,
           a.staff_name,null::uuid,null::uuid,null::text,null::text,a.created_at,a.updated_at,
           a.secondary_email,a.series_id,a.frequency,a.occurrence_number,a.occurrence_count
    from public.admin_team_calendar a
    where a.scheduled_start>=p_start and a.scheduled_start<p_end
    order by a.scheduled_start,a.item_type,a.item_id;
end;
$$;
create function public.coordinator_calendar_items(p_start timestamptz,p_end timestamptz)
returns setof public.admin_team_calendar language sql stable security invoker set search_path=pg_catalog as $$
  select * from private.coordinator_calendar_items(p_start,p_end)
$$;
revoke all on function public.coordinator_calendar_items(timestamptz,timestamptz),
  private.coordinator_calendar_items(timestamptz,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.coordinator_calendar_items(timestamptz,timestamptz),
  private.coordinator_calendar_items(timestamptz,timestamptz) to authenticated;

-- A coordinator's preview must match an existing appointment, its assignee
-- and its contact. Unrelated capacity lookups retain the original checks.
create or replace function private.check_schedule_capacity(
  p_staff_id uuid,p_start timestamptz,p_contact_id uuid,p_exclude_id uuid
) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  coordinating boolean:=p_exclude_id is not null and private.can_coordinate_calendar() and exists(
    select from public.journey_appointments where id=p_exclude_id and contact_id=p_contact_id
      and assigned_to=p_staff_id and status='scheduled'
    union all
    select from public.coaching_sessions where id=p_exclude_id and contact_id=p_contact_id
      and coach_user_id=p_staff_id and status='scheduled'
  );
begin
  if auth.uid() is null or private.can_schedule(p_staff_id) is not true or
    (coordinating is not true and (
      private.my_schedule_access() is not true
      or (p_contact_id is not null and private.staff_can_access_contact(auth.uid(),p_contact_id) is not true)
      or (p_exclude_id is not null and not exists(
        select from public.journey_appointments where id=p_exclude_id and contact_id=p_contact_id
        union all
        select from public.coaching_sessions where id=p_exclude_id and contact_id=p_contact_id
          and private.staff_has_permission(auth.uid(),'coaching.view')
      ))
    )) then
    raise exception 'Scheduling access required.' using errcode='42501';
  end if;
  if p_start is null or not isfinite(p_start) then raise exception 'Choose a valid start time.'; end if;
  return private.schedule_capacity(p_staff_id,p_start,p_contact_id,p_exclude_id);
end;
$$;

-- Keep the existing Reschedule API. The calendar grant bypasses only the
-- caller's contact assignment and booking permissions. No caller can select
-- a different contact, assignee, series, status or meeting link.
create or replace function private.reschedule_calendar_item(
  p_item_type text,p_item_id uuid,p_start timestamptz,p_end timestamptz,
  p_zone text,p_expected_start timestamptz,p_secondary_email text
) returns void language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor uuid:=auth.uid();
  coordinating boolean:=private.can_coordinate_calendar();
  person uuid;
  staff uuid;
  session_id uuid;
  appointment uuid;
begin
  if actor is null or p_expected_start is null or
    (coordinating is not true and private.my_schedule_access() is not true) then
    raise exception 'Scheduling access required.' using errcode='42501';
  end if;
  if p_item_type is null or p_item_type not in ('coaching_session','journey_appointment') then
    raise exception 'Choose a calendar appointment.';
  end if;

  -- Legacy linked sessions share a slot. For cross-team moves lock both
  -- records in session-first order, and refuse inconsistent or ambiguous pairs.
  if p_item_type='coaching_session' or coordinating then
    select c.contact_id,c.coach_user_id,c.id,case when coordinating then c.appointment_id end
      into person,staff,session_id,appointment from public.coaching_sessions c
      where (case when p_item_type='coaching_session' then c.id=p_item_id else c.appointment_id=p_item_id end)
        and c.status='scheduled' and c.scheduled_start=p_expected_start
        and (coordinating or (private.staff_action_allowed(actor,'coaching.manage',c.contact_id)
          and private.staff_has_permission(actor,'coaching.view'))) for update;
  end if;
  if p_item_type='journey_appointment' then appointment:=p_item_id; end if;
  if appointment is not null then
    if coordinating and exists(
      select from public.coaching_sessions c
      where c.appointment_id=appointment and c.id is distinct from session_id and c.status<>'cancelled'
    ) then
      raise exception 'Check the linked session before moving this appointment.' using errcode='42501';
    end if;
    select j.contact_id,j.assigned_to into person,staff from public.journey_appointments j
      where j.id=appointment and j.status='scheduled' and j.scheduled_start=p_expected_start
        and (session_id is null or (j.contact_id=person and j.assigned_to=staff))
        and (coordinating or private.staff_action_allowed(actor,'crm.manage',j.contact_id)) for update;
  end if;
  if person is null or private.can_schedule(staff) is not true
    or (session_id is not null and private.staff_has_permission(staff,'coaching.manage') is not true) then
    raise exception 'Appointment unavailable or changed. Refresh the calendar and try again.' using errcode='42501';
  end if;

  perform private.calendar_times(p_start,p_end,p_zone,null,null,null);
  perform private.save_calendar_details(p_item_type,p_item_id,person,p_secondary_email);
  if session_id is not null then
    update public.coaching_sessions set scheduled_start=p_start,scheduled_end=p_end,updated_at=clock_timestamp()
      where id=session_id;
  end if;
  if appointment is not null then
    update public.journey_appointments set scheduled_start=p_start,scheduled_end=p_end,time_zone=p_zone,updated_at=clock_timestamp()
      where id=appointment;
  end if;
  insert into public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
    values(person,'appointment_updated','Appointment updated',actor,
      jsonb_build_object('item_type',p_item_type,'item_id',p_item_id,'previous_start',p_expected_start,
                         'scheduled_start',p_start,'calendar_coordinate',coordinating));
end;
$$;

commit;
