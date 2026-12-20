-- Disposable, empty PostgreSQL database only. Run from the repository root with
-- psql -X -v ON_ERROR_STOP=1 -f tests/advocate-calendar-hold.sql
create schema supabase_migrations;
create table supabase_migrations.schema_migrations(version text, name text);
insert into supabase_migrations.schema_migrations
  values('20261220193548','pr396_temporary_test_calendar_and_maple_access');

create table public.journey_appointments (
  journey_id uuid, journey_step_id uuid, appointment_type text, provider text,
  created_by uuid, assigned_to uuid, scheduled_start timestamptz, created_at timestamptz,
  constraint calendar_hold_origin check (
    journey_id is not null or (
      created_by is not null and created_by in
        ('68141214-0000-4000-8000-000000000001','68141214-0000-4000-8000-000000000002')
      and provider is not distinct from 'team_calendar' and journey_step_id is null
      and appointment_type in ('consultation','application_interview') and scheduled_start is not null
    )
  )
);
insert into public.journey_appointments(journey_id) values(gen_random_uuid());
insert into public.journey_appointments(appointment_type,provider,created_by,scheduled_start)
  values('application_interview','team_calendar','68141214-0000-4000-8000-000000000001',now()),
        ('consultation','team_calendar','68141214-0000-4000-8000-000000000002',now());

\ir ../supabase/environment-migrations/advocate-preview/20261220221331_pr396_test_consultation_creator.sql

do $test$
declare
  good public.journey_appointments;
  bad public.journey_appointments;
  variant text;
begin
  good.appointment_type := 'consultation';
  good.provider := 'team_calendar';
  good.created_by := '6f125790-3628-45e3-a712-26c92b769867';
  good.assigned_to := '6e6838e0-29f7-4473-9f4f-ee009b918636';
  good.scheduled_start := '2026-12-21 15:00:00+00';
  good.created_at := '2026-12-20 22:10:00+00';
  insert into public.journey_appointments select good.*;
  if (select count(*) from public.journey_appointments) <> 4 then raise exception 'Lost a booking'; end if;
  foreach variant in array array['creator','missing creator','staff','missing staff','expiry','missing time',
    'interview','missing type','step','provider','missing start'] loop
    bad := good;
    case variant
      when 'creator' then bad.created_by := gen_random_uuid();
      when 'missing creator' then bad.created_by := null;
      when 'staff' then bad.assigned_to := gen_random_uuid();
      when 'missing staff' then bad.assigned_to := null;
      when 'expiry' then bad.created_at := '2026-12-22 06:00:00+00';
      when 'missing time' then bad.created_at := null;
      when 'interview' then bad.appointment_type := 'application_interview';
      when 'missing type' then bad.appointment_type := null;
      when 'step' then bad.journey_step_id := gen_random_uuid();
      when 'provider' then bad.provider := null;
      when 'missing start' then bad.scheduled_start := null;
    end case;
    begin
      insert into public.journey_appointments select bad.*;
      raise exception 'Unexpected calendar access for %',variant;
    exception when check_violation then null; end;
  end loop;
end;
$test$;
