begin;

create table public.standard_habits (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 220),
  frequency text not null check (frequency in ('daily', 'weekly')),
  target_per_period numeric not null check (target_per_period between 0.1 and 100000),
  unit text check (char_length(unit) <= 60),
  instructions text not null check (char_length(btrim(instructions)) between 1 and 3000),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create unique index standard_habits_title_key on public.standard_habits (lower(btrim(title)));
alter table public.standard_habits enable row level security;
revoke all on public.standard_habits from public, anon, authenticated;
grant select, insert on public.standard_habits to authenticated;
create policy standard_habits_staff_read on public.standard_habits for select to authenticated
using ((select private.active_staff_session()) and (select private.staff_has_permission(auth.uid(), 'coaching.view')));
create policy standard_habits_staff_create on public.standard_habits for insert to authenticated
with check (
  created_by = (select auth.uid()) and (select private.active_staff_session())
  and (select private.staff_has_permission(auth.uid(), 'coaching.manage'))
);

alter table public.client_habits add column standard_habit_id uuid references public.standard_habits(id);
create unique index client_habits_active_standard_key
  on public.client_habits (contact_id, standard_habit_id) where status = 'active' and standard_habit_id is not null;

alter policy client_habits_coach_assignment_provenance on public.client_habits with check (
  (standard_habit_id is null and metadata->>'assignment_source' is distinct from 'coach')
  or (created_by = (select auth.uid()) and private.habit_staff_access(contact_id, true, false))
);

create function public.assign_standard_habit(p_contact_id uuid, p_membership_id uuid, p_standard_habit_id uuid)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare
  habit public.standard_habits;
  assigned_id uuid;
begin
  if not private.habit_staff_access(p_contact_id, true, false)
     or p_membership_id is null
     or not private.habit_membership_matches(p_contact_id, p_membership_id) then
    raise exception 'Habit assignment is outside the current coaching scope' using errcode = '42501';
  end if;

  select * into habit from public.standard_habits where id = p_standard_habit_id;
  if not found then
    raise exception 'Choose an available standard habit' using errcode = '22023';
  end if;

  insert into public.client_habits (
    contact_id, membership_id, title, frequency, target_per_period, unit,
    standard_habit_id, created_by, metadata
  ) values (
    p_contact_id, p_membership_id, habit.title, habit.frequency, habit.target_per_period, habit.unit,
    habit.id, auth.uid(), jsonb_build_object('assignment_source', 'coach', 'instructions', habit.instructions)
  )
  on conflict (contact_id, standard_habit_id) where status = 'active' and standard_habit_id is not null do nothing
  returning id into assigned_id;

  if assigned_id is null then
    select id into assigned_id from public.client_habits
    where contact_id = p_contact_id and standard_habit_id = p_standard_habit_id and status = 'active';
  end if;
  return assigned_id;
end;
$$;

create function public.get_my_scheduled_habit_details(p_date date)
returns table (id uuid, title text, unit text, target_per_period numeric,
  value numeric, frequency text, coach_assigned boolean, instructions text)
language sql stable security definer set search_path = ''
as $$
  select scheduled.*, habit.metadata->>'instructions'
  from public.get_my_scheduled_habits(p_date) scheduled
  join public.client_habits habit using (id)
  order by scheduled.title, scheduled.id;
$$;

revoke all on function public.assign_standard_habit(uuid, uuid, uuid),
  public.get_my_scheduled_habit_details(date) from public, anon;
grant execute on function public.assign_standard_habit(uuid, uuid, uuid),
  public.get_my_scheduled_habit_details(date) to authenticated;

commit;
