-- Scheduled work stays on its original record. Sharing a calendar does not
-- confer contact, clinical, messaging, export or appointment write access.
begin;

create function private.edit_calendar_appointment(
  p_type text,p_id uuid,p_version timestamptz,p_start timestamptz,p_end timestamptz,
  p_zone text,p_format text,p_location_url text
) returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor uuid := auth.uid();
  person uuid;
  coach uuid;
  version timestamptz;
  journey uuid;
  session_id uuid;
  original_start timestamptz;
begin
  if actor is null or private.active_staff_session() is not true or private.my_schedule_access() is not true
    or p_type is null or p_type not in ('journey_appointment','coaching_session')
    or private.staff_has_permission(actor,case p_type when 'coaching_session' then 'coaching.manage' else 'crm.manage' end) is not true
  then raise insufficient_privilege; end if;
  if p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end) or p_end<=p_start
    or p_format is null or p_format not in ('Zoom / video','Phone','In person')
    or not exists(select from pg_timezone_names where name=p_zone)
    or (p_location_url is not null and (length(p_location_url)>1000 or
      p_location_url !~* '^https://[a-z0-9-]+([.][a-z0-9-]+)+(/[^[:space:]]*)?$'))
  then raise invalid_parameter_value; end if;

  -- Lock in the same order even if a linked pair is opened from either side.
  select c.id,c.appointment_id,c.contact_id,c.coach_user_id,c.updated_at,c.scheduled_start
    into session_id,journey,person,coach,version,original_start
    from public.coaching_sessions c
    where case when p_type='coaching_session' then c.id=p_id else c.appointment_id=p_id end
      and c.status='scheduled' for update;
  if p_type='coaching_session' and session_id is null then raise insufficient_privilege; end if;
  if p_type='journey_appointment' then journey := p_id; end if;
  if journey is not null then
    if session_id is not null and (private.staff_has_permission(actor,'coaching.manage') is not true
      or private.staff_has_permission(actor,'crm.manage') is not true
      or exists(select from public.coaching_sessions c where c.appointment_id=journey and c.id<>session_id and c.status<>'cancelled'))
    then raise insufficient_privilege; end if;
    select j.contact_id,j.assigned_to,
      case when p_type='coaching_session' then version else j.updated_at end,j.scheduled_start
      into person,coach,version,original_start
      from public.journey_appointments j
      where j.id=journey and j.status='scheduled'
        and (session_id is null or (j.contact_id=person and j.assigned_to=coach and j.scheduled_start=original_start))
      for update;
    if not found then raise insufficient_privilege; end if;
  end if;
  if person is null or private.staff_can_access_contact(actor,person) is not true
    or private.can_schedule(coach) is not true
    or (coach<>actor and private.staff_has_permission(actor,'staff.manage') is not true)
  then raise insufficient_privilege; end if;
  if version is null or version is distinct from p_version then
    raise exception 'The appointment changed. Refresh the calendar and open it again.' using errcode='PT409';
  end if;
  if session_id is not null then
    -- The original capacity trigger counts this booking only once and
    -- excludes it when testing the new date. Avoid a prep task on link edits.
    if original_start is distinct from p_start then
      update public.coaching_sessions set scheduled_start=p_start,scheduled_end=p_end,
        format=p_format,location_url=p_location_url,updated_at=clock_timestamp() where id=session_id;
    else
      update public.coaching_sessions set scheduled_end=p_end,format=p_format,
        location_url=p_location_url,updated_at=clock_timestamp() where id=session_id;
    end if;
  end if;
  if journey is not null then
    update public.journey_appointments set scheduled_start=p_start,scheduled_end=p_end,
      time_zone=p_zone,format=p_format,location_url=p_location_url,updated_at=clock_timestamp()
      where id=journey;
  end if;
  insert into public.contact_activity(contact_id,actor_user_id,activity_type,title,metadata)
    values(person,actor,'appointment_updated','Appointment updated',
      jsonb_build_object('item_id',p_id,'item_type',p_type,'previous_start',original_start,'start',p_start));
  return p_id;
end;
$$;

create table private.coach_team_shares (
  coach_id uuid not null references public.staff_access(user_id) on delete cascade,
  staff_id uuid not null references public.staff_access(user_id) on delete cascade,
  granted_by uuid not null references auth.users(id),
  granted_at timestamptz not null default statement_timestamp(),
  primary key(coach_id,staff_id), check(coach_id<>staff_id)
);
create index coach_team_shares_by_staff on private.coach_team_shares(staff_id);
alter table private.coach_team_shares enable row level security;
revoke all on private.coach_team_shares from public,anon,authenticated,service_role;

create function private.coach_sharing_eligible(p_user uuid,p_coach boolean)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select exists(select from public.staff_access s where s.user_id=p_user and s.status='active'
    and s.onboarding_status in ('complete','waived') and s.contact_scope in ('assigned','all')
    and s.role in ('coach','owner','admin','support')
    and (not p_coach or (s.role<>'support' and private.staff_has_permission(s.user_id,'coaching.manage')))
    and private.staff_has_permission(s.user_id,'crm.view')
    and private.staff_has_permission(s.user_id,'coaching.view'))
$$;
create function private.can_manage_coach_sharing()
returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select private.active_staff_session() and private.staff_has_permission(auth.uid(),'staff.manage')
    and private.staff_has_permission(auth.uid(),'coaching.manage')
    and exists(select from public.staff_access where user_id=auth.uid() and contact_scope='all'
      and onboarding_status in ('complete','waived') and role in ('owner','admin'))
$$;
revoke all on function private.coach_sharing_eligible(uuid,boolean),private.can_manage_coach_sharing()
  from public,anon,authenticated,service_role;

create function private.set_coach_team_share(p_coach uuid,p_staff uuid,p_enabled boolean)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
  if private.can_manage_coach_sharing() is not true or p_enabled is null then raise insufficient_privilege; end if;
  if p_enabled then
    if p_coach=p_staff or not private.coach_sharing_eligible(p_coach,true)
      or not private.coach_sharing_eligible(p_staff,false) then raise invalid_parameter_value; end if;
    insert into private.coach_team_shares(coach_id,staff_id,granted_by) values(p_coach,p_staff,auth.uid())
      on conflict do nothing;
  else
    delete from private.coach_team_shares where coach_id=p_coach and staff_id=p_staff;
  end if;
  if found then
    insert into public.staff_access_audit(staff_user_id,actor_user_id,action,previous_value,new_value)
    values (p_staff,auth.uid(),'coach_team_sharing',
      jsonb_build_object('coach',p_coach,'enabled',not p_enabled),
      jsonb_build_object('coach',p_coach,'enabled',p_enabled));
  end if;
  return true;
end;
$$;

create function private.shared_coach_teams(p_start timestamptz,p_end timestamptz)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare
  manager boolean := private.can_manage_coach_sharing();
  grants jsonb;
  teams jsonb;
begin
  if not private.coach_sharing_eligible(auth.uid(),false) and manager is not true then raise insufficient_privilege; end if;
  if p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end)
    or p_end<=p_start or p_end-p_start>interval '91 days' then raise invalid_parameter_value; end if;
  if manager then
    select jsonb_agg(jsonb_build_object('coach_id',g.coach_id,'staff_id',g.staff_id,
      'coach',c.display_name,'staff',s.display_name) order by c.display_name,s.display_name)
      into grants from private.coach_team_shares g
      join public.staff_access c on c.user_id=g.coach_id join public.staff_access s on s.user_id=g.staff_id;
  end if;
  -- Return names and appointment times only. Never return IDs, notes, meeting
  -- URLs, contact details or membership records from a delegated calendar.
  select jsonb_agg(jsonb_build_object('coach',s.display_name,
    'roster', (select jsonb_agg(concat_ws(' ',c.first_name,c.last_name) order by c.last_name,c.first_name)
      from public.contacts c where c.record_kind='crm' and exists (
        select from public.client_coach_assignments a join public.client_memberships m on m.id=a.membership_id
        where a.contact_id=c.id and a.coach_user_id=g.coach_id and a.status='active' and m.status='active')),
    'appointments',(select jsonb_agg(jsonb_build_object(
        'name',concat_ws(' ',c.first_name,c.last_name),'type',a.kind,'start',a.start_time,'end',a.end_time)
        order by a.start_time) from (
      select x.contact_id,'coaching_session' as kind,x.scheduled_start as start_time,x.scheduled_end as end_time
        from public.coaching_sessions x where x.coach_user_id=g.coach_id and x.status='scheduled'
          and x.scheduled_start>=p_start and x.scheduled_start<p_end
      union all
      select j.contact_id,j.appointment_type,j.scheduled_start,j.scheduled_end from public.journey_appointments j
        where j.assigned_to=g.coach_id and j.status='scheduled' and j.scheduled_start>=p_start and j.scheduled_start<p_end
          and not exists(select from public.coaching_sessions x where x.appointment_id=j.id and x.status='scheduled')
    ) a join public.contacts c on c.id=a.contact_id and c.record_kind='crm')
  ) order by s.display_name) into teams
  from private.coach_team_shares g join public.staff_access s on s.user_id=g.coach_id
    where g.staff_id=auth.uid() and private.coach_sharing_eligible(auth.uid(),false)
      and private.coach_sharing_eligible(g.coach_id,true);
  return jsonb_build_object('manager',coalesce(manager,false),'grants',coalesce(grants,'[]'),'teams',coalesce(teams,'[]'));
end;
$$;

-- Only the active primary client can be switched here. Keep the existing
-- assignment, conversation and journey synchronization triggers in charge.
create function private.switch_primary_coach(p_contact uuid,p_membership uuid,p_previous uuid,p_coach uuid)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor uuid := auth.uid();
  capacity jsonb;
begin
  if private.can_manage_coach_sharing() is not true
    or private.staff_can_access_contact(actor,p_contact) is not true
    or not private.coach_sharing_eligible(p_coach,true)
  then raise insufficient_privilege; end if;
  perform from public.client_memberships m join public.client_access a on a.membership_id=m.id
    where m.id=p_membership and m.primary_contact_id=p_contact and a.contact_id=p_contact
      and a.status='active' and m.status='active' and m.assigned_coach_id is not distinct from p_previous
      and m.assigned_coach_id is distinct from p_coach for update of m,a;
  if not found then raise exception 'Reopen this client to see the current coach.' using errcode='PT409'; end if;
  perform from public.staff_capacity_settings where user_id=p_coach for update;
  if found then
    capacity := private.schedule_capacity(p_coach,statement_timestamp(),p_contact,null);
    if (capacity->'reasons') ?| array['Not accepting new clients','Client limit reached'] then
      raise exception 'This coach has no room for a new client.';
    end if;
  end if;
  update public.client_memberships set assigned_coach_id=p_coach,updated_at=clock_timestamp() where id=p_membership;
  insert into public.contact_activity(contact_id,actor_user_id,activity_type,title,metadata)
    values(p_contact,actor,'primary_coach_assigned','Primary coach updated',
      jsonb_build_object('membership_id',p_membership,'previous_coach',p_previous,'coach_user_id',p_coach));
  return p_coach;
end;
$$;

-- Direct client writes must not bypass the ownership, stale-data and audit
-- checks above. Internal lifecycle and assignment functions run as their
-- established definer and still synchronize the same rows.
create function private.require_primary_coach_command()
returns trigger language plpgsql security invoker set search_path=pg_catalog as $$
begin
  if current_user in ('anon','authenticated') and old.assigned_coach_id is distinct from new.assigned_coach_id
  then raise insufficient_privilege; end if;
  return new;
end;
$$;
revoke all on function private.require_primary_coach_command() from public,anon,authenticated,service_role;
create trigger require_primary_coach_command before update of assigned_coach_id on public.client_memberships
  for each row execute function private.require_primary_coach_command();

create function public.edit_calendar_appointment(
  p_type text,p_id uuid,p_version timestamptz,p_start timestamptz,p_end timestamptz,
  p_zone text,p_format text,p_location_url text
) returns uuid language sql security invoker set search_path=pg_catalog as $$
  select private.edit_calendar_appointment(p_type,p_id,p_version,p_start,p_end,p_zone,p_format,p_location_url)
$$;
create function public.set_coach_team_share(p_coach uuid,p_staff uuid,p_enabled boolean)
returns boolean language sql security invoker set search_path=pg_catalog as $$
  select private.set_coach_team_share(p_coach,p_staff,p_enabled)
$$;
create function public.shared_coach_teams(p_start timestamptz,p_end timestamptz)
returns jsonb language sql stable security invoker set search_path=pg_catalog as $$
  select private.shared_coach_teams(p_start,p_end)
$$;
create function public.switch_primary_coach(p_contact uuid,p_membership uuid,p_previous uuid,p_coach uuid)
returns uuid language sql security invoker set search_path=pg_catalog as $$
  select private.switch_primary_coach(p_contact,p_membership,p_previous,p_coach)
$$;
revoke all on function
  private.edit_calendar_appointment(text,uuid,timestamptz,timestamptz,timestamptz,text,text,text),
  public.edit_calendar_appointment(text,uuid,timestamptz,timestamptz,timestamptz,text,text,text),
  private.set_coach_team_share(uuid,uuid,boolean),public.set_coach_team_share(uuid,uuid,boolean),
  private.shared_coach_teams(timestamptz,timestamptz),public.shared_coach_teams(timestamptz,timestamptz),
  private.switch_primary_coach(uuid,uuid,uuid,uuid),public.switch_primary_coach(uuid,uuid,uuid,uuid)
from public,anon,authenticated,service_role;
grant execute on function
  private.edit_calendar_appointment(text,uuid,timestamptz,timestamptz,timestamptz,text,text,text),
  public.edit_calendar_appointment(text,uuid,timestamptz,timestamptz,timestamptz,text,text,text),
  private.set_coach_team_share(uuid,uuid,boolean),public.set_coach_team_share(uuid,uuid,boolean),
  private.shared_coach_teams(timestamptz,timestamptz),public.shared_coach_teams(timestamptz,timestamptz),
  private.switch_primary_coach(uuid,uuid,uuid,uuid),public.switch_primary_coach(uuid,uuid,uuid,uuid)
to authenticated;
notify pgrst,'reload schema';
commit;
