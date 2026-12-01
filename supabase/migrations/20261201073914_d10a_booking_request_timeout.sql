begin;

alter table private.scheduling_booking_policy
  add column request_auto_decline_minutes_before_d10a integer;

update private.scheduling_booking_policy
set request_auto_decline_minutes_before_d10a = request_auto_decline_minutes,
    request_auto_decline_minutes = 45
where singleton;

insert into private.scheduling_booking_policy (singleton, request_auto_decline_minutes)
values (true, 45)
on conflict (singleton) do nothing;

alter table private.scheduling_booking_policy
  alter column request_auto_decline_minutes set default 45,
  alter column request_auto_decline_minutes set not null,
  add constraint scheduling_booking_policy_d10a_timeout
    check (request_auto_decline_minutes = 45);

commit;
