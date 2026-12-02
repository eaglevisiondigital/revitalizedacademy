begin;

-- Scheduling capability remains an explicit assignment to active, onboarded staff.
alter table public.scheduling_hosts
  add column require_booker_approval boolean not null default false,
  drop constraint scheduling_hosts_host_type_check,
  add constraint scheduling_hosts_host_type_check check (host_type in ('founder','coach','team')),
  add constraint scheduling_team_hosts_require_approval check (host_type <> 'team' or require_booker_approval);

create or replace function private.scheduling_booker_is_enabled(p_host uuid, p_booker uuid)
returns boolean language sql stable set search_path = '' as $$
  select coalesce(b.enabled,not h.require_booker_approval)
    and (h.host_type <> 'team' or exists (
      select 1 from private.scheduling_host_bookers(p_host) roster where roster.user_id = p_booker
    ))
  from public.scheduling_hosts h
  left join private.scheduling_booker_preferences b
    on b.host_user_id = h.user_id and b.booker_user_id = p_booker
  where h.user_id = p_host
$$;

create or replace function private.scheduling_host_bookers(p_host uuid)
returns table(user_id uuid,display_name text) language sql stable set search_path = '' as $$
  select b.user_id,coalesce(b.display_name,'Booker')
  from private.scheduling_coach_bookers(p_host) b
  where exists (select 1 from public.scheduling_hosts h where h.user_id = p_host and h.host_type = 'coach')
    and not exists (select 1 from public.scheduling_hosts h where h.user_id = b.user_id and h.host_type = 'founder' and h.active)
  union
  select a.user_id,a.display_name
  from private.project_task_advocates(p_host,true) a
  where exists (select 1 from public.scheduling_hosts h where h.user_id = p_host and h.host_type = 'founder')
  union
  select s.user_id,coalesce(nullif(btrim(s.display_name),''),'Staff member')
  from public.staff_access s
  where s.user_id <> p_host and s.status = 'active' and s.onboarding_status = 'complete'
    and (s.role in ('owner','admin','coach') or exists (
      select 1 from public.scheduling_hosts h where h.user_id = s.user_id and h.host_type = 'founder' and h.active
    ))
    and exists (select 1 from public.scheduling_hosts h where h.user_id = p_host and h.host_type = 'founder')
  union
  select b.booker_user_id,coalesce(nullif(btrim(s.display_name),''),a.display_name,'Staff member')
  from public.scheduling_hosts h
  join private.scheduling_booker_preferences b on b.host_user_id = h.user_id
  left join public.staff_access s on s.user_id = b.booker_user_id and s.status = 'active' and s.onboarding_status = 'complete'
  left join private.project_task_advocates(p_host,true) a on a.user_id = b.booker_user_id
  where h.user_id = p_host and h.host_type = 'team' and b.booker_user_id <> p_host
    and (s.user_id is not null or a.user_id is not null)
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

commit;
