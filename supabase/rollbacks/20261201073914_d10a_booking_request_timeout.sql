begin;

drop trigger scheduling_stamp_request_deadline on public.scheduling_bookings;
drop function private.scheduling_stamp_request_deadline();

alter table private.scheduling_booking_policy
  drop constraint scheduling_booking_policy_d10a_timeout,
  alter column request_auto_decline_minutes drop not null,
  alter column request_auto_decline_minutes drop default;

update private.scheduling_booking_policy
set request_auto_decline_minutes = request_auto_decline_minutes_before_d10a
where singleton;

alter table private.scheduling_booking_policy
  drop column request_auto_decline_minutes_before_d10a;

commit;
