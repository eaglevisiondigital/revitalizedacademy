begin;

lock table public.scheduling_hosts in access exclusive mode;
do $$
begin
  if exists (select 1 from public.scheduling_hosts where identity_kind = 'advocate') then
    raise exception 'D10_ADVOCATE_TEAM_ROLLBACK_CONFIGURED_HOSTS: Review and retire scheduling-only team host assignments before rollback.';
  end if;
end;
$$;

drop trigger scheduling_route_advocate_host_notice on public.member_notifications;
drop function private.scheduling_route_advocate_host_notice();

create or replace function private.scheduling_active_host(p_host uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.scheduling_hosts h join public.staff_access s using (user_id)
    where h.user_id = p_host and h.active and s.status = 'active' and s.onboarding_status = 'complete'
  )
$$;

create or replace function private.scheduling_open_windows(host_id uuid, lower_at timestamptz, upper_at timestamptz)
returns tstzmultirange language sql stable security definer set search_path = '' as $$
  with host as (
    select h.time_zone from public.scheduling_hosts h join public.staff_access s using (user_id)
    where h.user_id = host_id and h.active and s.status = 'active' and s.onboarding_status = 'complete'
  ), weekly as (
    select coalesce(range_agg(open_interval),'{}'::tstzmultirange) opened
    from public.staff_availability_rules r cross join host
    cross join lateral generate_series(
      (lower_at at time zone r.time_zone)::date::timestamp,
      (upper_at at time zone r.time_zone)::date::timestamp,
      interval '1 day'
    ) d(local_day)
    cross join lateral unnest(private.scheduling_wall_window(
      d.local_day::date,r.start_time,r.end_time,r.time_zone
    )) windows(open_interval)
    where r.user_id = host_id and r.active
      and extract(dow from d.local_day) = r.day_of_week
      and (r.effective_from is null or d.local_day::date >= r.effective_from)
      and (r.effective_until is null or d.local_day::date <= r.effective_until)
  ), exceptions as (
    select e.*,host.time_zone
    from public.staff_availability_exceptions e cross join host
    where e.user_id = host_id
      and e.starts_at < upper_at + interval '1 day' and e.ends_at > lower_at - interval '1 day'
  ), corrections as (
    select
      coalesce(range_agg(tstzrange(starts_at,ends_at,'[)')) filter (
        where exception_type in ('available','override')
      ),'{}'::tstzmultirange) added,
      coalesce(range_agg(tstzrange(starts_at,ends_at,'[)')) filter (
        where exception_type = 'unavailable'
      ),'{}'::tstzmultirange) closed
    from exceptions
  ), overridden_days as (
    select coalesce(range_agg(tstzrange(
      local_day at time zone time_zone,(local_day + interval '1 day') at time zone time_zone,'[)'
    )),'{}'::tstzmultirange) removed
    from exceptions cross join lateral generate_series(
      (starts_at at time zone time_zone)::date::timestamp,
      ((ends_at - interval '1 microsecond') at time zone time_zone)::date::timestamp,
      interval '1 day'
    ) d(local_day)
    where exception_type = 'override'
  )
  select ((weekly.opened - overridden_days.removed) + corrections.added) - corrections.closed
  from weekly cross join corrections cross join overridden_days
$$;

create or replace function private.scheduling_hosts_for(purpose public.scheduling_purposes,selected_host uuid)
returns table(user_id uuid, display_name text, host_type text, time_zone text)
language sql stable security definer set search_path = '' as $$
  select h.user_id,coalesce(nullif(btrim(s.display_name),''),'Scheduling host'),h.host_type,h.time_zone
  from public.scheduling_hosts h join public.staff_access s using (user_id)
  where h.active and s.status = 'active' and s.onboarding_status = 'complete'
    and (selected_host is null or h.user_id = selected_host)
    and case when cardinality(purpose.eligible_host_ids) = 0 then h.host_type = 'founder'
      else h.user_id = any(purpose.eligible_host_ids) end
$$;

create or replace function private.scheduling_get_config()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.scheduling_can_configure() then
    raise exception 'SCHEDULING_CONFIGURATION_FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'hosts',(
      select coalesce(jsonb_agg(jsonb_build_object(
        'user_id',h.user_id,'display_name',s.display_name,'host_type',h.host_type,'time_zone',h.time_zone,
        'can_edit',private.scheduling_can_edit_host(h.user_id)
      ) order by s.display_name,h.user_id),'[]')
      from public.scheduling_hosts h join public.staff_access s using (user_id)
      where h.active and s.status = 'active' and s.onboarding_status = 'complete'
    ),
    'purposes',(select coalesce(jsonb_agg(to_jsonb(p) order by p.title),'[]') from public.scheduling_purposes p),
    'rules',(
      select coalesce(jsonb_agg(to_jsonb(r) order by r.user_id,r.day_of_week,r.start_time),'[]')
      from public.staff_availability_rules r where private.scheduling_can_edit_host(r.user_id)
    ),
    'exceptions',(
      select coalesce(jsonb_agg(to_jsonb(e) order by e.user_id,e.starts_at),'[]')
      from public.staff_availability_exceptions e where private.scheduling_can_edit_host(e.user_id)
    )
  );
end;
$$;

drop function private.scheduling_rostered_hosts(uuid);

alter table public.scheduling_hosts
  drop constraint scheduling_hosts_staff_identity_id_fkey,
  drop constraint scheduling_hosts_identity_kind_check,
  drop constraint scheduling_hosts_user_id_fkey,
  drop column staff_identity_id,
  drop column identity_kind,
  add constraint scheduling_hosts_user_id_fkey
    foreign key (user_id) references public.staff_access(user_id) on delete cascade;

commit;
