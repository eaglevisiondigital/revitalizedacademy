-- Scoped appointment projection and project task board for the staff and advocate workspaces.

begin;

alter table public.scheduling_bookings add column if not exists status_note text;
create index if not exists scheduling_bookings_calendar_idx on public.scheduling_bookings (starts_at, id);

create or replace function private.scheduling_calendar_manage(p_host uuid)
returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select private.scheduling_is_admin() or (
    p_host = private.scheduling_actor() and exists (
      select 1 from public.staff_access s where s.user_id = p_host
        and s.status = 'active' and s.onboarding_status = 'complete'
    )
  )
$$;

create or replace function private.scheduling_calendar(p_from timestamptz, p_until timestamptz)
returns table (
  item_type text, item_id uuid, person_name text, appointment_type text, purpose_title text,
  status text, scheduled_start timestamptz, scheduled_end timestamptz, time_zone text,
  format text, location_url text, staff_user_id uuid, staff_name text, can_manage boolean
)
language plpgsql stable security definer set search_path = pg_catalog
as $$
begin
  if private.scheduling_actor() is null then
    raise exception using errcode = '42501', message = 'Sign in to see appointments.';
  end if;
  if p_from is null or p_until is null or p_until <= p_from or p_until > p_from + interval '91 days' then
    raise exception using errcode = '22023', message = 'Choose a valid calendar date range.';
  end if;
  return query
    select 'scheduling_booking'::text, b.id, b.client_name, b.purpose_id::text, b.purpose_title,
      b.status, b.starts_at, b.ends_at, b.time_zone,
      case when b.meeting_url is not null then 'online' when b.location is not null then 'in_person' end,
      b.meeting_url, b.host_user_id, b.host_name,
      coalesce(private.scheduling_calendar_manage(b.host_user_id), false)
    from public.scheduling_bookings b
    where b.starts_at >= p_from and b.starts_at < p_until and private.scheduling_can_see_booking(b.id)
    order by b.starts_at, b.id;
end;
$$;

create or replace function public.rva_scheduling_calendar(p_from timestamptz, p_until timestamptz)
returns table (
  item_type text, item_id uuid, person_name text, appointment_type text, purpose_title text,
  status text, scheduled_start timestamptz, scheduled_end timestamptz, time_zone text,
  format text, location_url text, staff_user_id uuid, staff_name text, can_manage boolean
)
language sql stable security invoker set search_path = pg_catalog
as $$ select * from private.scheduling_calendar(p_from, p_until) $$;

create or replace function private.scheduling_update_status(
  p_item_id uuid, p_expected_status text, p_status text, p_reason text
) returns uuid
language plpgsql volatile security definer set search_path = pg_catalog
as $$
declare
  updated_id uuid;
begin
  if private.scheduling_actor() is null then
    raise exception using errcode = '42501', message = 'Sign in to update an appointment.';
  end if;
  if p_expected_status is null or p_expected_status not in ('requested','scheduled')
    or p_status is null or p_status not in ('completed','no_show','cancelled')
    or length(p_reason) > 1000 then
    raise exception using errcode = '22023', message = 'Choose a valid appointment status and note.';
  end if;
  update public.scheduling_bookings b
    set status = p_status, status_note = nullif(btrim(p_reason),''), updated_at = now()
    where b.id = p_item_id and b.status = p_expected_status
      and private.scheduling_calendar_manage(b.host_user_id)
    returning b.id into updated_id;
  if updated_id is null then
    raise exception using errcode = '42501', message = 'Appointment changed or is unavailable.';
  end if;
  return updated_id;
end;
$$;

create or replace function public.rva_scheduling_update_status(
  p_item_id uuid, p_expected_status text, p_status text, p_reason text
) returns uuid
language sql volatile security invoker set search_path = pg_catalog
as $$ select private.scheduling_update_status(p_item_id, p_expected_status, p_status, p_reason) $$;

create table if not exists public.project_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 160),
  status text not null default 'todo' check (status in ('todo','in_progress','done')),
  assigned_to uuid references auth.users(id) on delete set null,
  assigned_name text not null,
  due_date date check (due_date is null or isfinite(due_date)),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists project_tasks_assigned_to_idx on public.project_tasks (assigned_to, status);
create index if not exists project_tasks_created_by_idx on public.project_tasks (created_by);

create or replace function private.project_task_actor()
returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select private.scheduling_actor() is not null and (
    private.scheduling_is_advocate() or exists (
      select 1 from public.staff_access s where s.user_id = private.scheduling_actor()
        and s.status = 'active' and s.onboarding_status = 'complete'
    )
  )
$$;

create or replace function private.project_task_manager()
returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select private.scheduling_actor() is not null
    and private.staff_has_permission(private.scheduling_actor(), 'staff.manage')
    and exists (
      select 1 from public.staff_access s where s.user_id = private.scheduling_actor()
        and s.status = 'active' and s.onboarding_status = 'complete'
    )
$$;

alter table public.project_tasks enable row level security;
revoke all on table public.project_tasks from public, anon, authenticated;
grant select on table public.project_tasks to authenticated;
create policy project_tasks_read on public.project_tasks for select to authenticated
  using ((select private.project_task_actor()) and (
    assigned_to = (select private.scheduling_actor()) or created_by = (select private.scheduling_actor())
    or (select private.project_task_manager())
  ));

create or replace function private.project_task_advocates(p_actor uuid, p_manages boolean)
returns table (user_id uuid, display_name text)
language plpgsql stable security invoker set search_path = pg_catalog
as $$
begin
  -- Booking and task assignment use the same Health Advocate authority on managed deployments.
  if to_regprocedure('private.affiliate_require_subject()') is not null then
    if to_regprocedure('private.affiliate_current_authority(uuid)') is null
      or to_regclass('private.affiliate_memberships') is null
      or (not p_manages and private.scheduling_is_advocate() is not true) then
      return;
    end if;
    return query execute $directory$
      select distinct m.user_id, coalesce(nullif(btrim(r.display_name),''),'Health Advocate')
      from private.affiliate_memberships m
      left join public.referral_profiles r
        on r.user_id = m.user_id and r.contact_id = m.contact_id and r.status = 'active'
      where ($2 or m.user_id = $1) and private.affiliate_current_authority(m.user_id)
    $directory$ using p_actor, p_manages;
    return;
  end if;

  return query
    select a.user_id, a.display_name from public.scheduling_advocates a
    where a.active and (p_manages or a.user_id = p_actor);
end;
$$;

create or replace function private.project_task_people()
returns table (user_id uuid, display_name text, is_self boolean)
language sql stable security definer set search_path = pg_catalog
as $$
  with actor as (
    select private.scheduling_actor() as id, private.project_task_manager() as manages
    where private.project_task_actor()
  ), people as (
    select s.user_id, coalesce(nullif(btrim(s.display_name),''),'Staff member') as display_name, 1 as rank
      from public.staff_access s cross join actor
      where s.status = 'active' and s.onboarding_status = 'complete' and (actor.manages or s.user_id = actor.id)
    union all
    select a.user_id, a.display_name, 2
      from actor cross join lateral private.project_task_advocates(actor.id, actor.manages) a
  ), distinct_people as (
    select distinct on (p.user_id) p.user_id, p.display_name from people p order by p.user_id, p.rank, p.display_name
  )
  select p.user_id, p.display_name, p.user_id = private.scheduling_actor()
    from distinct_people p
    order by (p.user_id = private.scheduling_actor()) desc, lower(p.display_name), p.user_id
$$;

create or replace function public.rva_project_task_access()
returns table (user_id uuid, display_name text, is_self boolean)
language sql stable security invoker set search_path = pg_catalog
as $$ select * from private.project_task_people() $$;

create or replace function private.project_task_create(p_title text, p_assigned_to uuid, p_due_date date)
returns uuid
language plpgsql volatile security definer set search_path = pg_catalog
as $$
declare
  assignee_name text;
  new_id uuid;
begin
  if not private.project_task_actor() then
    raise exception using errcode = '42501', message = 'Project tasks are unavailable for this account.';
  end if;
  if p_title is null or length(btrim(p_title)) not between 1 and 160
    or (p_due_date is not null and not isfinite(p_due_date)) then
    raise exception using errcode = '22023', message = 'Enter a task title and a valid due date.';
  end if;
  select p.display_name into assignee_name from private.project_task_people() p where p.user_id = p_assigned_to;
  if assignee_name is null then
    raise exception using errcode = '42501', message = 'Choose an available assignee.';
  end if;
  insert into public.project_tasks (title, assigned_to, assigned_name, due_date, created_by)
    values (btrim(p_title), p_assigned_to, assignee_name, p_due_date, private.scheduling_actor())
    returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.rva_project_task_create(p_title text, p_assigned_to uuid, p_due_date date)
returns uuid
language sql volatile security invoker set search_path = pg_catalog
as $$ select private.project_task_create(p_title, p_assigned_to, p_due_date) $$;

create or replace function private.project_task_move(p_task_id uuid, p_expected_status text, p_status text)
returns uuid
language plpgsql volatile security definer set search_path = pg_catalog
as $$
declare
  updated_id uuid;
begin
  if not private.project_task_actor() then
    raise exception using errcode = '42501', message = 'Project tasks are unavailable for this account.';
  end if;
  if p_status is null or p_status not in ('todo','in_progress','done') then
    raise exception using errcode = '22023', message = 'Choose a valid project task status.';
  end if;
  update public.project_tasks t set status = p_status, updated_at = now()
    where t.id = p_task_id and t.status = p_expected_status
      and (t.assigned_to = private.scheduling_actor() or t.created_by = private.scheduling_actor() or private.project_task_manager())
    returning t.id into updated_id;
  if updated_id is null then
    raise exception using errcode = '42501', message = 'Project task changed or is unavailable.';
  end if;
  return updated_id;
end;
$$;

create or replace function public.rva_project_task_move(p_task_id uuid, p_expected_status text, p_status text)
returns uuid
language sql volatile security invoker set search_path = pg_catalog
as $$ select private.project_task_move(p_task_id, p_expected_status, p_status) $$;

revoke all on function private.scheduling_calendar_manage(uuid), private.scheduling_calendar(timestamptz,timestamptz),
  private.scheduling_update_status(uuid,text,text,text), private.project_task_actor(),
  private.project_task_manager(), private.project_task_advocates(uuid,boolean),
  private.project_task_people(), private.project_task_create(text,uuid,date),
  private.project_task_move(uuid,text,text), public.rva_scheduling_calendar(timestamptz,timestamptz),
  public.rva_scheduling_update_status(uuid,text,text,text), public.rva_project_task_access(),
  public.rva_project_task_create(text,uuid,date), public.rva_project_task_move(uuid,text,text)
  from public, anon, authenticated;
grant execute on function private.scheduling_calendar(timestamptz,timestamptz),
  private.scheduling_update_status(uuid,text,text,text), private.project_task_actor(),
  private.project_task_manager(), private.project_task_people(), private.project_task_create(text,uuid,date),
  private.project_task_move(uuid,text,text), public.rva_scheduling_calendar(timestamptz,timestamptz),
  public.rva_scheduling_update_status(uuid,text,text,text), public.rva_project_task_access(),
  public.rva_project_task_create(text,uuid,date), public.rva_project_task_move(uuid,text,text)
  to authenticated;

commit;
