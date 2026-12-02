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

-- Stamp the request at insertion so transaction start time and validation
-- latency cannot change the length of the approval window.
create function private.scheduling_stamp_request_deadline()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.created_at := clock_timestamp();
  new.updated_at := new.created_at;
  new.request_expires_at := new.created_at + make_interval(mins => private.scheduling_request_timeout());
  if new.occupied_start < new.request_expires_at then
    raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function private.scheduling_stamp_request_deadline() from public,anon,authenticated;

create trigger scheduling_stamp_request_deadline before insert on public.scheduling_bookings
for each row when (new.status = 'requested' and new.request_expires_at is not null)
execute function private.scheduling_stamp_request_deadline();

commit;
