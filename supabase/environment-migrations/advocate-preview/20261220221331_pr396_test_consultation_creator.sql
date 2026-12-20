-- PR 396, managed TEST only. Keep the existing rule and the booking permissions.
-- Use the row's creation time so a saved appointment remains valid after expiry.
begin;
set local lock_timeout = '3s';

do $$
begin
  if not exists (
    select from supabase_migrations.schema_migrations
    where version = '20261220193548'
      and name = 'pr396_temporary_test_calendar_and_maple_access'
  ) then
    raise exception 'Expected the PR 396 TEST calendar migration';
  end if;
end;
$$;

alter table public.journey_appointments
  add constraint calendar_hold_origin_396 check (
    journey_id is not null or (
      provider is not distinct from 'team_calendar'
      and journey_step_id is null
      and appointment_type in ('consultation','application_interview')
      and scheduled_start is not null
      and created_by is not null
      and (
        created_by in (
          '68141214-0000-4000-8000-000000000001',
          '68141214-0000-4000-8000-000000000002'
        )
        or (
          created_by = '6f125790-3628-45e3-a712-26c92b769867'
          and assigned_to is not distinct from '6e6838e0-29f7-4473-9f4f-ee009b918636'
          and appointment_type is not distinct from 'consultation'
          and created_at is not null
          and created_at < timestamptz '2026-12-22 06:00:00+00'
        )
      )
    )
  );

alter table public.journey_appointments drop constraint calendar_hold_origin;
alter table public.journey_appointments rename constraint calendar_hold_origin_396 to calendar_hold_origin;
commit;
