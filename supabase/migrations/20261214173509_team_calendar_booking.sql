-- Calendar appointments, booking limits and staff meeting links. No seed data.
begin;

create function private.can_schedule(p_staff uuid) returns boolean
language sql stable security definer set search_path=pg_catalog as $$
  select exists (
    select 1 from public.staff_access s
    where s.user_id=p_staff and s.status='active' and s.onboarding_status in ('complete','waived')
      and s.role in ('owner','admin','coach','support') and s.contact_scope<>'none'
      and (private.staff_has_permission(s.user_id,'crm.manage') or private.staff_has_permission(s.user_id,'coaching.manage'))
  );
$$;
revoke all on function private.can_schedule(uuid) from public,anon,authenticated,service_role;
create function private.my_schedule_access() returns boolean
language sql stable security definer set search_path=pg_catalog as $$
  select private.can_schedule(auth.uid());
$$;
revoke all on function private.my_schedule_access() from public,anon,service_role;
grant execute on function private.my_schedule_access() to authenticated;

-- Each coach owns their personal meeting. Only staff managers curate team classes.
create table public.staff_zoom_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  scope text not null check (scope in ('coach','group')),
  label text not null check (length(trim(label)) between 1 and 90),
  location_url text not null check (length(location_url)<=1000 and
    location_url ~* '^https://([a-z0-9-]+[.])*zoom[.](us|com)/(j|my|w|meeting|webinar)/[^[:space:]]+$')
);
create unique index staff_zoom_personal on public.staff_zoom_links(user_id) where scope='coach';
create unique index staff_zoom_class on public.staff_zoom_links(lower(trim(label))) where scope='group';
alter table public.staff_zoom_links enable row level security;
revoke all on table public.staff_zoom_links from public,anon,authenticated;
grant select,insert,update(label,location_url),delete on public.staff_zoom_links to authenticated;
create policy zoom_scheduler_read on public.staff_zoom_links for select to authenticated
  using ((select private.my_schedule_access()) and (scope='group' or user_id=(select auth.uid()) or exists (
    select 1 from public.staff_directory s where s.user_id=staff_zoom_links.user_id
  )));
create policy zoom_scheduler_insert on public.staff_zoom_links for insert to authenticated
  with check ((select private.my_schedule_access()) and user_id=(select auth.uid())
    and (scope='coach' or private.staff_has_permission((select auth.uid()),'staff.manage')));
create policy zoom_scheduler_update on public.staff_zoom_links for update to authenticated
  using ((select private.my_schedule_access()) and
    case scope when 'coach' then user_id=(select auth.uid()) else private.staff_has_permission((select auth.uid()),'staff.manage') end);
create policy zoom_scheduler_delete on public.staff_zoom_links for delete to authenticated
  using ((select private.my_schedule_access()) and
    case scope when 'coach' then user_id=(select auth.uid()) else private.staff_has_permission((select auth.uid()),'staff.manage') end);

-- A calendar hold must not start a sales journey or move an existing one forward.
alter table public.journey_appointments alter column journey_id drop not null;
alter table public.journey_appointments add constraint calendar_hold_origin
  check (journey_id is not null or (provider is not distinct from 'team_calendar' and journey_step_id is null
    and appointment_type in ('consultation','application_interview') and scheduled_start is not null));
create policy calendar_hold_read on public.journey_appointments as restrictive for select to authenticated
  using (journey_id is not null or private.staff_can_access_contact((select auth.uid()),contact_id)
    or exists(select 1 from public.client_access ca where ca.contact_id=journey_appointments.contact_id
      and ca.user_id=(select auth.uid()) and ca.status='active'));
create policy calendar_hold_insert on public.journey_appointments as restrictive for insert to authenticated
  with check (journey_id is not null or ((select private.my_schedule_access()) and created_by=(select auth.uid())
    and private.staff_action_allowed((select auth.uid()),'crm.manage',contact_id)));
create policy calendar_hold_update on public.journey_appointments as restrictive for update to authenticated
  using (journey_id is not null or ((select private.my_schedule_access())
    and private.staff_action_allowed((select auth.uid()),'crm.manage',contact_id)));
create index calendar_staff_time on public.journey_appointments(assigned_to,scheduled_start)
  where status in ('scheduled','completed','no_show');

-- Derive both previews and the final write decision from the same counts. The
-- staff-facing function returns no identities, schedules, meeting URLs or notes.
create function private.schedule_capacity(p_staff_id uuid,p_start timestamptz,p_contact_id uuid,p_exclude_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  settings public.staff_capacity_settings%rowtype;
  zone text;
  target_day date;
  week_start date;
  n_clients integer;
  same_client boolean;
  n_day integer;
  n_week integer;
  reasons text[] := '{}';
begin
  select * into settings from public.staff_capacity_settings where user_id=p_staff_id;
  zone:=coalesce(nullif(trim(settings.time_zone),''),'UTC');
  if not exists(select from pg_timezone_names where name=zone) then
    raise exception 'Set a valid time zone in Team → Capacity first.';
  end if;
  target_day := (p_start at time zone zone)::date;
  week_start := date_trunc('week',target_day::timestamp)::date;
  -- Include existing primary clients and reserve a place for each distinct
  -- upcoming client or lead. A returning client does not take a second place.
  with sessions as (
    select c.contact_id,c.scheduled_start,c.status from public.coaching_sessions c
      where c.coach_user_id=p_staff_id and c.status in ('scheduled','completed','no_show')
        and c.id is distinct from p_exclude_id
    union all
    select a.contact_id,a.scheduled_start,a.status from public.journey_appointments a
      where a.assigned_to=p_staff_id and a.status in ('scheduled','completed','no_show')
        and a.id is distinct from p_exclude_id
        and not exists(select from public.coaching_sessions c where c.appointment_id=a.id and c.status<>'cancelled')
  ), clients as (
    select contact_id from public.client_coach_assignments
      where coach_user_id=p_staff_id and status='active' and role='primary'
    union select primary_contact_id from public.client_memberships
      where assigned_coach_id=p_staff_id and status='active'
    union select contact_id from sessions where status='scheduled' and scheduled_start>=now()
  )
  select (select count(*) from clients),exists(select from clients where contact_id=p_contact_id),
    count(*) filter(where (scheduled_start at time zone zone)::date=target_day),count(*)
  into n_clients,same_client,n_day,n_week from sessions
  where scheduled_start >= (week_start::timestamp at time zone zone)
    and scheduled_start < ((week_start+7)::timestamp at time zone zone);
  if not same_client and settings.accepts_new_clients=false then
    reasons:=array_append(reasons,'Not accepting new clients');
  end if;
  if n_clients + (case when same_client then 0 else 1 end) > settings.max_active_clients then
    reasons:=array_append(reasons,'Client limit reached');
  end if;
  if n_day>=settings.max_sessions_per_day then reasons:=array_append(reasons,'Daily session limit reached'); end if;
  if n_week>=settings.max_sessions_per_week then reasons:=array_append(reasons,'Weekly session limit reached'); end if;
  return jsonb_build_object('clients',n_clients,'max_clients',settings.max_active_clients,
    'day',n_day,'max_day',settings.max_sessions_per_day,'week',n_week,'max_week',settings.max_sessions_per_week,
    'zone',zone,'reasons',reasons);
end;
$$;
revoke all on function private.schedule_capacity(uuid,timestamptz,uuid,uuid) from public,anon,authenticated,service_role;

create function private.check_schedule_capacity(p_staff_id uuid,p_start timestamptz,p_contact_id uuid,p_exclude_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
  if auth.uid() is null or not private.my_schedule_access() or not private.can_schedule(p_staff_id)
    or (p_contact_id is not null and not private.staff_can_access_contact(auth.uid(),p_contact_id))
    or (p_exclude_id is not null and not exists(select from public.journey_appointments
      where id=p_exclude_id and contact_id=p_contact_id)) then
    raise exception 'Scheduling access required.' using errcode='42501';
  end if;
  if p_start is null or not isfinite(p_start) then raise exception 'Choose a valid start time.'; end if;
  return private.schedule_capacity(p_staff_id,p_start,p_contact_id,p_exclude_id);
end;
$$;
revoke all on function private.check_schedule_capacity(uuid,timestamptz,uuid,uuid) from public,anon,service_role;
grant execute on function private.check_schedule_capacity(uuid,timestamptz,uuid,uuid) to authenticated;
create function public.check_schedule_capacity(p_staff_id uuid,p_start timestamptz,p_contact_id uuid,p_exclude_id uuid)
returns jsonb language sql security invoker set search_path=pg_catalog as $$
  select private.check_schedule_capacity(p_staff_id,p_start,p_contact_id,p_exclude_id);
$$;
revoke all on function public.check_schedule_capacity(uuid,timestamptz,uuid,uuid) from public,anon,service_role;
grant execute on function public.check_schedule_capacity(uuid,timestamptz,uuid,uuid) to authenticated;

create function private.enforce_schedule_capacity() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare
  staff uuid;
  result jsonb;
begin
  if new.status<>'scheduled' or new.scheduled_start is null then return new; end if;
  if tg_table_name='coaching_sessions' then staff:=new.coach_user_id;
  else staff:=new.assigned_to; end if;
  if staff is null then return new; end if;
  if tg_op='UPDATE' and old.status='scheduled' and old.scheduled_start=new.scheduled_start
    and old.contact_id=new.contact_id then
    if tg_table_name='coaching_sessions' then
      if old.coach_user_id=staff then return new; end if;
    elsif old.assigned_to=staff then return new; end if;
  end if;
  -- Serialize competing inserts across both appointment and coaching tables.
  perform 1 from public.staff_capacity_settings where user_id=staff for update;
  if not found then return new; end if;
  result:=private.schedule_capacity(staff,new.scheduled_start,new.contact_id,new.id);
  if jsonb_array_length(result->'reasons')>0 then
    raise exception 'Over capacity. %.', array_to_string(array(select jsonb_array_elements_text(result->'reasons')),'. ');
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_schedule_capacity() from public,anon,authenticated,service_role;
create trigger coaching_capacity before insert or update of coach_user_id,scheduled_start,status,contact_id
on public.coaching_sessions for each row execute function private.enforce_schedule_capacity();
create trigger appointment_capacity before insert or update of assigned_to,scheduled_start,status,contact_id
on public.journey_appointments for each row execute function private.enforce_schedule_capacity();

-- Lead creation and appointment insertion share one transaction. A race for
-- the last place or an existing email leaves no duplicate or orphan record.
create function private.schedule_calendar_appointment(
  p_staff_id uuid,p_start timestamptz,p_end timestamptz,p_zone text,p_type text,
  p_format text,p_location_url text,p_contact_id uuid,p_first text,p_last text,p_email text
) returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor uuid:=auth.uid();
  person uuid:=p_contact_id;
  booking uuid;
  membership uuid;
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
  if not private.staff_can_access_contact(actor,person)
     or not exists(select from public.contacts where id=person and record_kind='crm') then
    raise exception 'Contact access required.' using errcode='42501';
  end if;
  if p_type='coaching_session' then
    select ca.membership_id into membership from public.client_access ca
      join public.client_memberships cm on cm.id=ca.membership_id
      where ca.contact_id=person and ca.status='active' and cm.status='active' for update of cm;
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
$$;
revoke all on function private.schedule_calendar_appointment(uuid,timestamptz,timestamptz,text,text,text,text,uuid,text,text,text) from public,anon,service_role;
grant execute on function private.schedule_calendar_appointment(uuid,timestamptz,timestamptz,text,text,text,text,uuid,text,text,text) to authenticated;
create function public.schedule_calendar_appointment(p_staff_id uuid,p_start timestamptz,p_end timestamptz,p_zone text,p_type text,p_format text,p_location_url text,p_contact_id uuid,p_first text,p_last text,p_email text)
returns uuid language sql security invoker set search_path=pg_catalog as $$
  select private.schedule_calendar_appointment(p_staff_id,p_start,p_end,p_zone,p_type,p_format,p_location_url,p_contact_id,p_first,p_last,p_email);
$$;
revoke all on function public.schedule_calendar_appointment(uuid,timestamptz,timestamptz,text,text,text,text,uuid,text,text,text) from public,anon,service_role;
grant execute on function public.schedule_calendar_appointment(uuid,timestamptz,timestamptz,text,text,text,text,uuid,text,text,text) to authenticated;
commit;
