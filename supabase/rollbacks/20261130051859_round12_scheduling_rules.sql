-- Run after reverting the scheduling frontend and the dependent Round 12 calendar migration.
-- The archive is administrator-only and may contain private booking notes and contact details.
begin;

lock table public.journey_appointments, public.coaching_sessions,
  public.staff_availability_rules, public.staff_availability_exceptions,
  public.scheduling_hosts, public.scheduling_advocates, public.scheduling_purposes,
  public.scheduling_bookings, public.scheduling_booking_participants, public.scheduling_booking_tasks,
  public.scheduling_config_audit, private.scheduling_reminders in access exclusive mode;

create table if not exists private.scheduling_rollback_archive (
  archive_id uuid not null,
  archived_at timestamptz not null default transaction_timestamp(),
  source text not null,
  record jsonb not null
);
alter table private.scheduling_rollback_archive enable row level security;
revoke all on private.scheduling_rollback_archive from public, anon, authenticated;

do $archive$
declare
  batch uuid := gen_random_uuid();
  source_name text;
begin
  foreach source_name in array array[
    'public.staff_availability_rules','public.staff_availability_exceptions',
    'public.scheduling_hosts','public.scheduling_advocates','public.scheduling_purposes',
    'public.scheduling_bookings','public.scheduling_booking_participants','public.scheduling_booking_tasks',
    'public.scheduling_config_audit','private.scheduling_reminders'
  ] loop
    execute 'insert into private.scheduling_rollback_archive(archive_id,source,record)'
      || ' select $1,$2,to_jsonb(r) from ' || source_name || ' r'
    using batch,source_name;
  end loop;

  insert into private.scheduling_rollback_archive(archive_id,source,record)
  select batch,'public.member_notifications',to_jsonb(n)
  from public.member_notifications n
  where n.source_type in ('scheduling_booking','scheduling_booking_reminder');

  insert into private.scheduling_rollback_archive(archive_id,source,record)
  select batch,'public.notification_delivery_jobs',to_jsonb(d)
  from public.notification_delivery_jobs d join public.member_notifications n on n.id = d.notification_id
  where n.source_type in ('scheduling_booking','scheduling_booking_reminder');

  insert into private.scheduling_rollback_archive(archive_id,source,record)
  select batch,'public.push_delivery_jobs',to_jsonb(d) - 'push_token'
  from public.push_delivery_jobs d join public.member_notifications n on n.id = d.notification_id
  where n.source_type in ('scheduling_booking','scheduling_booking_reminder');
end;
$archive$;

drop trigger scheduling_reserve_journey on public.journey_appointments;
drop trigger scheduling_reserve_coaching on public.coaching_sessions;
drop trigger scheduling_reserve_booking on public.scheduling_bookings;
drop trigger scheduling_rules_audit on public.staff_availability_rules;
drop trigger scheduling_exceptions_audit on public.staff_availability_exceptions;
drop trigger scheduling_purposes_audit on public.scheduling_purposes;
drop trigger scheduling_hosts_audit on public.scheduling_hosts;
drop trigger scheduling_host_zone on public.scheduling_hosts;
drop trigger scheduling_advocates_audit on public.scheduling_advocates;

-- Reverse only the audited Round 12 edits to the pre-existing availability tables.
-- Existing legacy rows with no audit history are untouched.
with first_events as (
  select distinct on (record_id) record_id from public.scheduling_config_audit
  where configuration = 'staff_availability_rules' order by record_id,occurred_at,id
)
delete from public.staff_availability_rules r where r.id in (select record_id from first_events);

with first_events as (
  select distinct on (record_id) previous_value from public.scheduling_config_audit
  where configuration = 'staff_availability_rules' order by record_id,occurred_at,id
)
insert into public.staff_availability_rules
select restored.*
from first_events e cross join lateral jsonb_populate_record(null::public.staff_availability_rules,e.previous_value) restored
join auth.users u on u.id = restored.user_id
where e.previous_value is not null;

with first_events as (
  select distinct on (record_id) record_id from public.scheduling_config_audit
  where configuration = 'staff_availability_exceptions' order by record_id,occurred_at,id
)
delete from public.staff_availability_exceptions e where e.id in (select record_id from first_events);

with first_events as (
  select distinct on (record_id) previous_value from public.scheduling_config_audit
  where configuration = 'staff_availability_exceptions' order by record_id,occurred_at,id
)
insert into public.staff_availability_exceptions
select restored.*
from first_events e cross join lateral jsonb_populate_record(null::public.staff_availability_exceptions,e.previous_value) restored
join auth.users u on u.id = restored.user_id
where e.previous_value is not null;

-- This removes only the release's notifications and their queued delivery jobs.
delete from public.member_notifications where source_type in ('scheduling_booking','scheduling_booking_reminder');

drop function public.rva_scheduling_save_config(jsonb,boolean);
drop function public.rva_scheduling_preview_config(jsonb,timestamptz,timestamptz);
drop function public.rva_scheduling_get_config();
drop function public.rva_scheduling_complete_follow_up(uuid);
drop function public.rva_scheduling_book(uuid,uuid,timestamptz,jsonb);
drop function public.rva_scheduling_list_slots(uuid,timestamptz,timestamptz,uuid);
drop function public.rva_scheduling_list_purposes();
drop function public.rva_scheduling_access();

do $unschedule$
begin
  if to_regclass('cron.job') is not null then
    if exists (
      select 1 from cron.job where jobname = 'rva-round12-scheduling-reminders'
        and command = 'select private.scheduling_queue_due_reminders()'
    ) then
      perform cron.unschedule('rva-round12-scheduling-reminders');
    end if;
  end if;
end;
$unschedule$;

drop function private.queue_upcoming_appointment_reminders();
alter function private.scheduling_legacy_appointment_reminders() rename to queue_upcoming_appointment_reminders;
drop function private.scheduling_queue_due_reminders();
drop function private.scheduling_change(jsonb,boolean,boolean,timestamptz,timestamptz);
drop function private.scheduling_set_availability(uuid,jsonb);
drop function private.scheduling_set_purpose(jsonb);
drop function private.scheduling_conflicts(uuid);
drop function private.scheduling_get_config();
drop function private.scheduling_can_edit_host(uuid);
drop function private.scheduling_complete_follow_up(uuid);
drop function private.scheduling_booking(uuid,uuid,timestamptz,jsonb);
drop function private.scheduling_list_slots(uuid,timestamptz,timestamptz,uuid);
drop function private.scheduling_list_purposes();
drop function private.scheduling_access();
drop function private.scheduling_slots(public.scheduling_purposes,timestamptz,timestamptz,uuid);
drop function private.scheduling_under_daily_limit(public.scheduling_purposes,uuid,timestamptz,text);
drop function private.scheduling_hosts_for(public.scheduling_purposes,uuid);
drop function private.scheduling_open_windows(uuid,timestamptz,timestamptz);
drop function private.scheduling_wall_window(date,time,time,text);
drop function private.scheduling_sync_reservation();
drop function private.scheduling_record_audit();
drop function private.scheduling_check_host_zone();
drop function private.scheduling_valid_zone(text);

drop policy scheduling_rules_staff_only on public.staff_availability_rules;
drop policy scheduling_exceptions_staff_only on public.staff_availability_exceptions;

drop table private.scheduling_reminders, private.scheduling_host_reservations;
drop table public.scheduling_booking_tasks, public.scheduling_booking_participants, public.scheduling_bookings;
drop table public.scheduling_purposes, public.scheduling_hosts, public.scheduling_advocates, public.scheduling_config_audit;
drop function private.scheduling_can_see_booking(uuid);
drop function private.scheduling_can_book_as(text[]);
drop function private.scheduling_is_advocate();
drop function private.scheduling_can_configure();
drop function private.scheduling_is_founder();
drop function private.scheduling_is_admin();
drop function private.scheduling_actor();

alter table public.staff_availability_rules
  drop constraint staff_availability_effective_dates,
  drop column effective_from,
  drop column effective_until;

alter table public.staff_availability_exceptions
  drop constraint staff_availability_exceptions_exception_type_check,
  add constraint staff_availability_exceptions_exception_type_check
    check (exception_type in ('unavailable','available'));

grant insert, update, delete on public.staff_availability_rules, public.staff_availability_exceptions to authenticated;

-- Preserve the extension, which can be used by other database capabilities.
-- Preserve the removal of authenticated TRUNCATE, which bypasses row-level security.
commit;
