begin;

-- Existing active client accounts may use the migration workspace when staff has
-- applied the client tag. The paid enrollment gate continues to govern paid flows.
create function private.client_migration_access(p_contact_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.client_access access
    join public.client_memberships membership on membership.id = access.membership_id
      and membership.primary_contact_id = access.contact_id and membership.status = 'active'
    join public.contact_tags tag on tag.contact_id = access.contact_id and tag.tag = 'client'
    where access.contact_id = p_contact_id
      and access.user_id = (select auth.uid())
      and access.status = 'active'
      and not access.needs_onboarding_claim
  );
$$;

create function public.get_my_client_migration_access()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object('contact_id', access.contact_id, 'first_name', contact.first_name)
  from public.client_access access
  join public.contacts contact on contact.id = access.contact_id
  where access.user_id = (select auth.uid())
    and private.client_migration_access(access.contact_id);
$$;

create function public.get_my_client_migration_habits(p_date date)
returns table (id uuid, title text, unit text, target_per_period numeric, value numeric)
language sql stable security definer
set search_path = ''
as $$
  select habit.id, habit.title, habit.unit, habit.target_per_period, checkin.value
  from public.client_habits habit
  left join public.habit_checkins checkin on checkin.habit_id = habit.id
    and checkin.contact_id = habit.contact_id and checkin.checkin_date = p_date
  where private.client_migration_access(habit.contact_id)
    and habit.status = 'active'
    and habit.frequency = 'daily'
    and (habit.starts_on is null or habit.starts_on <= p_date)
    and (habit.ends_on is null or habit.ends_on >= p_date)
  order by habit.title, habit.id;
$$;

create function public.check_in_my_client_migration_habit(p_habit_id uuid, p_date date)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  -- A one-day tolerance handles client-local dates around UTC midnight.
  if p_date is null or p_date not between current_date - 1 and current_date + 1 then
    raise exception 'Choose today for your habit check-in' using errcode = '22023';
  end if;

  insert into public.habit_checkins (habit_id, contact_id, checkin_date, value, source, created_by)
  select habit.id, habit.contact_id, p_date, coalesce(habit.target_per_period, 1), 'member', auth.uid()
  from public.client_habits habit
  where habit.id = p_habit_id
    and private.client_migration_access(habit.contact_id)
    and habit.status = 'active'
    and habit.frequency = 'daily'
    and (habit.starts_on is null or habit.starts_on <= p_date)
    and (habit.ends_on is null or habit.ends_on >= p_date)
  on conflict (habit_id, contact_id, checkin_date) do nothing;
end;
$$;

revoke all on function private.client_migration_access(uuid), public.get_my_client_migration_access(),
  public.get_my_client_migration_habits(date), public.check_in_my_client_migration_habit(uuid, date) from public, anon;
grant execute on function private.client_migration_access(uuid), public.get_my_client_migration_access(),
  public.get_my_client_migration_habits(date), public.check_in_my_client_migration_habit(uuid, date) to authenticated;

commit;
