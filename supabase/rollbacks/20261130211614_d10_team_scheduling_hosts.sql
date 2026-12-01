begin;

lock table public.scheduling_hosts in access exclusive mode;
do $$
begin
  if exists (select 1 from public.scheduling_hosts where host_type = 'team' or require_booker_approval) then
    raise exception 'D10_TEAM_ROLLBACK_CONFIGURED_HOSTS: Retire team host capabilities and review opt-in booker policies before rollback.';
  end if;
end;
$$;

create or replace function private.scheduling_booker_is_enabled(p_host uuid, p_booker uuid)
returns boolean language sql stable set search_path = '' as $$
  select coalesce((select enabled from private.scheduling_booker_preferences
    where host_user_id = p_host and booker_user_id = p_booker),true)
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
$$;

create or replace function private.scheduling_hosts_for(purpose public.scheduling_purposes,selected_host uuid)
returns table(user_id uuid, display_name text, host_type text, time_zone text)
language sql stable security definer set search_path = '' as $$
  select h.user_id,coalesce(nullif(btrim(s.display_name),''),'Scheduling host'),h.host_type,h.time_zone
  from public.scheduling_hosts h join public.staff_access s using (user_id)
  where h.active and s.status = 'active' and s.onboarding_status = 'complete'
    and (selected_host is null or h.user_id = selected_host)
    and (cardinality(purpose.eligible_host_ids) = 0 or h.user_id = any(purpose.eligible_host_ids))
$$;

alter table public.scheduling_hosts
  drop constraint scheduling_team_hosts_require_approval,
  drop constraint scheduling_hosts_host_type_check,
  add constraint scheduling_hosts_host_type_check check (host_type in ('founder','coach')),
  drop column require_booker_approval;

commit;
