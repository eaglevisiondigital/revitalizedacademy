begin;

create policy client_habits_coach_assignment_provenance
on public.client_habits as restrictive for insert to authenticated
with check (
  metadata->>'assignment_source' is distinct from 'coach'
  or (created_by = (select auth.uid()) and private.habit_staff_access(contact_id, true, false))
);

-- Existing column grants restrict authenticated updates to status and updated_at.

create function public.get_my_scheduled_habits(p_date date)
returns table (id uuid, title text, unit text, target_per_period numeric,
  value numeric, frequency text, coach_assigned boolean)
language sql stable security definer set search_path = ''
as $$
  select habit.id, habit.title, habit.unit, habit.target_per_period,
    checkin.value, habit.frequency,
    coalesce(habit.metadata->>'assignment_source' = 'coach', false)
  from public.client_habits habit
  left join public.habit_checkins checkin on checkin.habit_id = habit.id
    and checkin.contact_id = habit.contact_id and checkin.checkin_date = p_date
  where private.client_migration_access(habit.contact_id)
    and habit.status = 'active'
    and habit.starts_on <= p_date
    and (habit.ends_on is null or habit.ends_on >= p_date)
    and (habit.frequency = 'daily' or
      (habit.frequency = 'weekly' and (p_date - habit.starts_on) % 7 = 0))
  order by habit.title, habit.id;
$$;

create or replace function public.check_in_my_client_migration_habit(p_habit_id uuid, p_date date)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if p_date is null or p_date not between current_date - 1 and current_date + 1 then
    raise exception 'Choose today for your habit check-in' using errcode = '22023';
  end if;

  insert into public.habit_checkins (habit_id, contact_id, checkin_date, value, source, created_by)
  select habit.id, habit.contact_id, p_date, habit.target_per_period, 'member', auth.uid()
  from public.client_habits habit
  where habit.id = p_habit_id
    and private.client_migration_access(habit.contact_id)
    and habit.status = 'active'
    and habit.starts_on <= p_date
    and (habit.ends_on is null or habit.ends_on >= p_date)
    and (habit.frequency = 'daily' or
      (habit.frequency = 'weekly' and (p_date - habit.starts_on) % 7 = 0))
  on conflict (habit_id, contact_id, checkin_date) do nothing;
end;
$$;

create function public.create_my_personal_habit(
  p_title text, p_frequency text, p_target numeric, p_date date
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  access_row record;
  habit_id uuid;
begin
  if p_title is null or length(btrim(p_title)) not between 1 and 220
      or p_frequency is null or p_frequency not in ('daily', 'weekly')
      or p_target is null or p_target not between 0.1 and 100000
      or p_date is null or p_date not between current_date - 1 and current_date + 1 then
    raise exception 'Enter a title, schedule and target for your habit' using errcode = '22023';
  end if;

  select access.contact_id, access.membership_id into access_row
  from public.client_access access
  join public.client_memberships membership on membership.id = access.membership_id
    and membership.primary_contact_id = access.contact_id and membership.status = 'active'
  where access.user_id = (select auth.uid()) and access.status = 'active'
    and not access.needs_onboarding_claim
    and private.client_migration_access(access.contact_id)
  order by access.contact_id, access.membership_id limit 1;

  if not found then
    raise exception 'Personal habits are unavailable' using errcode = '42501';
  end if;

  insert into public.client_habits
    (contact_id, membership_id, title, frequency, target_per_period, starts_on, created_by)
  values (access_row.contact_id, access_row.membership_id, btrim(p_title),
    p_frequency, p_target, p_date, auth.uid())
  returning id into habit_id;
  return habit_id;
end;
$$;

revoke all on function public.get_my_scheduled_habits(date),
  public.create_my_personal_habit(text, text, numeric, date) from public, anon;
grant execute on function public.get_my_scheduled_habits(date),
  public.create_my_personal_habit(text, text, numeric, date) to authenticated;

commit;
