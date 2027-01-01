-- Preserve normal assigned-contact and all-contact scheduling. A staff member
-- who is also an active client may select their own CRM record in New appointment.
begin;

create function private.calendar_own_membership(p_staff_id uuid,p_contact_id uuid)
returns uuid language sql stable security definer set search_path=pg_catalog as $$
  select ca.membership_id
  from public.profiles p
  join public.contacts c on c.id=p.contact_id and c.record_kind='crm'
  join public.client_access ca on ca.user_id=p.user_id and ca.contact_id=p.contact_id
  join public.client_memberships cm on cm.id=ca.membership_id
  where p.user_id=auth.uid() and p.contact_id=p_contact_id
    -- A self-assigned prep task would confer broader CRM rights.
    and p_staff_id<>auth.uid()
    and ca.status='active' and not ca.needs_onboarding_claim and cm.status='active'
    and private.my_schedule_access() and private.can_schedule(p_staff_id)
    and private.staff_has_permission(auth.uid(),'crm.view')
    and private.staff_has_permission(auth.uid(),'coaching.manage')
    and private.staff_has_permission(p_staff_id,'coaching.manage');
$$;
revoke all on function private.calendar_own_membership(uuid,uuid) from public,anon,authenticated,service_role;

-- The preview does not take an appointment type. Only allow this extra route
-- for a new booking with an eligible coach. Keep exclusion checks on edits.
CREATE OR REPLACE FUNCTION private.check_schedule_capacity(p_staff_id uuid, p_start timestamp with time zone, p_contact_id uuid, p_exclude_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
begin
  if auth.uid() is null or not private.my_schedule_access() or not private.can_schedule(p_staff_id)
    or (p_contact_id is not null and not private.staff_can_access_contact(auth.uid(),p_contact_id)
        and (p_exclude_id is not null or private.calendar_own_membership(p_staff_id,p_contact_id) is null))
    or (p_exclude_id is not null and not exists (
      select from public.journey_appointments where id=p_exclude_id and contact_id=p_contact_id
      union all
      select from public.coaching_sessions where id=p_exclude_id and contact_id=p_contact_id
        and private.staff_has_permission(auth.uid(),'coaching.manage')
    )) then
    raise exception 'Scheduling access required.' using errcode='42501';
  end if;
  if p_start is null or not isfinite(p_start) then raise exception 'Choose a valid start time.'; end if;
  return private.schedule_capacity(p_staff_id,p_start,p_contact_id,p_exclude_id);
end;
$function$;

CREATE OR REPLACE FUNCTION private.schedule_calendar_appointment(p_staff_id uuid, p_start timestamp with time zone, p_end timestamp with time zone, p_zone text, p_type text, p_format text, p_location_url text, p_contact_id uuid, p_first text, p_last text, p_email text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  actor uuid:=auth.uid();
  person uuid:=p_contact_id;
  booking uuid;
  membership uuid;
  own_membership uuid;
  mail text:=lower(trim(p_email));
  permission text:=case p_type when 'coaching_session' then 'coaching.manage' else 'crm.manage' end;
begin
  if auth.uid() is null or not private.my_schedule_access() or not private.can_schedule(p_staff_id)
    or not private.staff_has_permission(actor,permission)
    or (p_type='coaching_session' and not private.staff_has_permission(p_staff_id,'coaching.manage')) then
    raise exception 'Scheduling access required.' using errcode='42501';
  end if;
  if p_type is null or p_type not in ('consultation','application_interview','coaching_session')
    or p_format is null or p_format not in ('Zoom / video','Phone','In person')
    or p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end) or p_end<=p_start
    or not exists(select from pg_timezone_names where name=p_zone)
    or (p_location_url is not null and (length(p_location_url)>1000
      or p_location_url !~* '^https://[a-z0-9-]+([.][a-z0-9-]+)+(/[^[:space:]]*)?$')) then
    raise exception 'Check the appointment date, time, format and meeting link.';
  end if;
  if person is null then
    if p_type='coaching_session' or coalesce(length(trim(p_first)),0) not between 1 and 100
      or coalesce(length(trim(p_last)),0) not between 1 and 100
      or mail is null or length(mail)>320 or mail !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then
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
  if not exists(select from public.contacts where id=person and record_kind='crm') then
    raise exception 'Contact access required.' using errcode='42501';
  end if;
  if not private.staff_can_access_contact(actor,person) then
    -- A linked member can schedule their own coaching session without being
    -- their own CRM assignee. This grants no right to edit any appointment.
    if p_type='coaching_session' then
      own_membership:=private.calendar_own_membership(p_staff_id,person);
    end if;
    if own_membership is null then
      raise exception 'Contact access required.' using errcode='42501';
    end if;
  end if;
  if p_type='coaching_session' then
    select ca.membership_id into membership from public.client_access ca
      join public.client_memberships cm on cm.id=ca.membership_id
      where ca.contact_id=person and ca.status='active' and cm.status='active'
        and (own_membership is null or (cm.id=own_membership and ca.user_id=actor and not ca.needs_onboarding_claim))
      for update of cm,ca;
    if membership is null then raise exception 'Choose an active member for a coaching session.'; end if;
    insert into public.coaching_sessions(contact_id,membership_id,coach_user_id,session_number,
      status,scheduled_start,scheduled_end,format,location_url,created_by)
    values(person,membership,p_staff_id,(select coalesce(max(session_number),0)+1 from public.coaching_sessions
      where membership_id=membership and contact_id=person),'scheduled',p_start,p_end,p_format,p_location_url,actor)
    returning id into booking;
  else
    insert into public.journey_appointments(contact_id,appointment_type,status,provider,
      scheduled_start,scheduled_end,time_zone,format,location_url,assigned_to,created_by)
    values(person,p_type,'scheduled','team_calendar',p_start,p_end,p_zone,p_format,p_location_url,p_staff_id,actor)
    returning id into booking;
  end if;
  return booking;
end;
$function$;

commit;
