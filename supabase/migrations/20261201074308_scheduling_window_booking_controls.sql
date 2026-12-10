begin;

alter table public.staff_availability_rules
  add column max_bookings integer check (max_bookings between 1 and 288),
  add column buffer_before_minutes integer check (buffer_before_minutes between 0 and 480),
  add column buffer_after_minutes integer check (buffer_after_minutes between 0 and 480),
  add column minimum_notice_minutes integer check (minimum_notice_minutes between 0 and 129600),
  add column booking_horizon_days integer check (booking_horizon_days between 1 and 366);

alter table public.staff_availability_exceptions
  add column time_zone text check (private.scheduling_valid_zone(time_zone) or time_zone is null),
  add column max_bookings integer check (max_bookings between 1 and 288),
  add column buffer_before_minutes integer check (buffer_before_minutes between 0 and 480),
  add column buffer_after_minutes integer check (buffer_after_minutes between 0 and 480),
  add column minimum_notice_minutes integer check (minimum_notice_minutes between 0 and 129600),
  add column booking_horizon_days integer check (booking_horizon_days between 1 and 366),
  add constraint staff_availability_closure_has_no_booking_controls
    check (exception_type <> 'unavailable' or
      (max_bookings,buffer_before_minutes,buffer_after_minutes,minimum_notice_minutes,booking_horizon_days) is null);

-- Retain each configured window's zone, limits and original occurrence for capacity.
-- Unconfigured spans keep the established merged availability behavior.
create function private.scheduling_open_window_options(
  host_id uuid, lower_at timestamptz, upper_at timestamptz
) returns table (
  opened tstzrange, occurrence tstzrange, time_zone text,
  max_bookings integer, buffer_before_minutes integer, buffer_after_minutes integer,
  minimum_notice_minutes integer, booking_horizon_days integer, priority integer, window_id uuid
) language sql stable set search_path = '' as $$
  with host as (
    select h.time_zone from private.scheduling_rostered_hosts(host_id) h
    where host_id is not null
  ), source_exceptions as materialized (
    select e.*, coalesce(e.time_zone,h.time_zone) as effective_zone
    from public.staff_availability_exceptions e cross join host h
    where e.user_id = host_id
      and e.starts_at < upper_at + interval '1 day' and e.ends_at > lower_at - interval '1 day'
  ), exception_ranges as (
    select
      coalesce(range_agg(tstzrange(e.starts_at,e.ends_at,'[)')) filter (
        where e.exception_type = 'unavailable'
      ),'{}'::tstzmultirange) closed,
      coalesce(range_agg(tstzrange(e.starts_at,e.ends_at,'[)')) filter (
        where e.exception_type in ('available','override') and (
          e.time_zone is not null or e.max_bookings is not null or e.buffer_before_minutes is not null
          or e.buffer_after_minutes is not null or e.minimum_notice_minutes is not null
          or e.booking_horizon_days is not null)
      ),'{}'::tstzmultirange) configured
    from source_exceptions e
  ), override_days as (
    select coalesce(range_agg(tstzrange(
      d.local_day at time zone e.effective_zone,
      (d.local_day + interval '1 day') at time zone e.effective_zone,'[)'
    )),'{}'::tstzmultirange) removed
    from source_exceptions e cross join lateral generate_series(
      (e.starts_at at time zone e.effective_zone)::date::timestamp,
      ((e.ends_at - interval '1 microsecond') at time zone e.effective_zone)::date::timestamp,
      interval '1 day'
    ) d(local_day)
    where e.exception_type = 'override'
  ), customized as materialized (
    select part.opened,w.occurrence,r.time_zone,r.max_bookings,r.buffer_before_minutes,
      r.buffer_after_minutes,r.minimum_notice_minutes,r.booking_horizon_days,1 priority,r.id window_id
    from public.staff_availability_rules r cross join host
    cross join exception_ranges x cross join override_days o
    cross join lateral generate_series(
      (lower_at at time zone r.time_zone)::date::timestamp,
      (upper_at at time zone r.time_zone)::date::timestamp,
      interval '1 day'
    ) d(local_day)
    cross join lateral unnest(private.scheduling_wall_window(
      d.local_day::date,r.start_time,r.end_time,r.time_zone
    )) w(occurrence)
    cross join lateral unnest(tstzmultirange(w.occurrence) - o.removed - x.closed - x.configured) part(opened)
    where r.user_id = host_id and r.active
      and extract(dow from d.local_day) = r.day_of_week
      and (r.effective_from is null or d.local_day::date >= r.effective_from)
      and (r.effective_until is null or d.local_day::date <= r.effective_until)
      and (r.time_zone <> host.time_zone
        or r.max_bookings is not null or r.buffer_before_minutes is not null or r.buffer_after_minutes is not null
        or r.minimum_notice_minutes is not null or r.booking_horizon_days is not null)
    union all
    select part.opened,w.occurrence,e.effective_zone,e.max_bookings,e.buffer_before_minutes,
      e.buffer_after_minutes,e.minimum_notice_minutes,e.booking_horizon_days,0,e.id
    from source_exceptions e cross join exception_ranges x
    cross join lateral (select tstzrange(e.starts_at,e.ends_at,'[)') occurrence) w
    cross join lateral unnest(tstzmultirange(w.occurrence) - x.closed) part(opened)
    where e.exception_type in ('available','override') and (
      e.time_zone is not null or e.max_bookings is not null or e.buffer_before_minutes is not null
      or e.buffer_after_minutes is not null or e.minimum_notice_minutes is not null
      or e.booking_horizon_days is not null)
  )
  select c.* from customized c
  union all
  select legacy.opened,legacy.opened,host.time_zone,null,null,null,null,null,2,null
  from host
  cross join lateral unnest(
    private.scheduling_open_windows(host_id,lower_at,upper_at)
    - coalesce((select range_agg(c.opened) from customized c),'{}'::tstzmultirange)
  ) legacy(opened)
$$;

create function private.scheduling_window_under_capacity(
  host_id uuid, occurrence tstzrange, max_bookings integer, existing_start timestamptz default null
) returns boolean language sql stable set search_path = '' as $$
  select max_bookings is null or (
    select count(distinct r.logical_booking) < max_bookings
    from private.scheduling_host_reservations r
    left join public.scheduling_bookings b on r.source = 'scheduling_bookings' and r.source_id = b.id
    where r.host_user_id = host_id
      and r.occupied && occurrence
      and coalesce(b.starts_at,lower(r.occupied)) <@ occurrence
      and (existing_start is null or coalesce(b.starts_at,lower(r.occupied)) < existing_start)
  )
$$;

-- Both the listing and the reservation use the same minute-grid and buffer rules.
create function private.scheduling_slot_windows(
  purpose public.scheduling_purposes, host_id uuid, lower_at timestamptz, upper_at timestamptz
) returns table (
  opened tstzrange, occurrence tstzrange, time_zone text, max_bookings integer,
  configured_before interval, occupied_before interval, occupied_after interval,
  minimum_notice interval, booking_horizon interval, priority integer, window_id uuid
) language sql stable set search_path = '' as $$
  select w.opened,w.occurrence,w.time_zone,w.max_bookings,
    make_interval(mins => coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes)),
    make_interval(mins => greatest(purpose.duration_minutes,
      coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes))),
    make_interval(mins => coalesce(w.buffer_after_minutes,purpose.buffer_after_minutes)),
    make_interval(mins => coalesce(w.minimum_notice_minutes,purpose.minimum_notice_minutes)),
    make_interval(days => coalesce(w.booking_horizon_days,purpose.booking_horizon_days)),
    w.priority,w.window_id
  from private.scheduling_open_window_options(host_id,lower_at,upper_at) w
$$;

revoke all on function
  private.scheduling_open_window_options(uuid,timestamptz,timestamptz),
  private.scheduling_window_under_capacity(uuid,tstzrange,integer,timestamptz),
  private.scheduling_slot_windows(public.scheduling_purposes,uuid,timestamptz,timestamptz)
from public,anon,authenticated;

create or replace function private.scheduling_slots_for_actor(
  purpose public.scheduling_purposes,range_start timestamptz,range_end timestamptz,
  selected_host uuid,preview_advocate boolean
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  prep interval := make_interval(mins => greatest(purpose.duration_minutes,purpose.buffer_before_minutes));
  after_slot interval := make_interval(mins => purpose.buffer_after_minutes);
  duration interval := make_interval(mins => purpose.duration_minutes);
  now_at timestamptz := statement_timestamp();
  request_minutes integer := private.scheduling_request_timeout();
  request_horizon timestamptz := now_at + make_interval(days => purpose.booking_horizon_days);
  earliest_request timestamptz := greatest(range_start,
    now_at + make_interval(mins => purpose.minimum_notice_minutes),
    now_at + make_interval(mins => request_minutes) + prep);
  result jsonb;
begin
  if range_start is null or range_end is null or range_end <= range_start
     or range_end - range_start > interval '62 days' or not isfinite(range_start) or not isfinite(range_end) then
    raise exception 'INVALID_BOOKING_RANGE' using errcode = '22023';
  end if;
  if range_start >= now_at + interval '366 days' then return '[]'::jsonb; end if;

  with eligible_hosts as materialized (
    select h.*
    from private.scheduling_hosts_for(purpose,selected_host) h
    where (preview_advocate and h.host_type = 'founder')
      or (not preview_advocate and private.scheduling_booker_is_eligible(purpose,h.user_id,h.host_type))
  ), instant_candidates as (
    select h.user_id,h.display_name,w.time_zone,h.time_zone host_zone,slot.at,
      w.priority,w.window_id,w.occurrence,w.max_bookings,
      tstzrange(slot.at - w.occupied_before,slot.at + duration + w.occupied_after,'[)') occupied
    from eligible_hosts h
    cross join lateral private.scheduling_slot_windows(purpose,h.user_id,range_start - interval '1 day',
      least(range_end,now_at + interval '366 days') + interval '1 day') w
    cross join lateral (
      select lower(w.opened) + w.configured_before as first_slot,
        greatest(range_start,now_at + w.minimum_notice,now_at + w.occupied_before) as earliest
    ) limits
    cross join lateral generate_series(
      limits.first_slot + greatest(0,ceil(extract(epoch from (limits.earliest - limits.first_slot)) / 900)) * interval '15 minutes',
      least(range_end,now_at + w.booking_horizon,upper(w.opened) - w.occupied_after) - duration,
      interval '15 minutes'
    ) slot(at)
  ), instant_slots as (
    select distinct on (c.user_id,c.at)
      c.user_id host_user_id,c.display_name host_name,c.at starts_at,c.at + duration ends_at,c.time_zone,'instant'::text booking_mode
    from instant_candidates c
    where not private.scheduling_is_explicitly_closed(c.user_id,c.occupied)
      and not exists (
        select 1 from private.scheduling_host_reservations r where r.host_user_id = c.user_id and r.occupied && c.occupied
      )
      and private.scheduling_under_daily_limit(purpose,c.user_id,c.at,c.host_zone)
      and private.scheduling_window_under_capacity(c.user_id,c.occurrence,c.max_bookings)
    order by c.user_id,c.at,c.priority,lower(c.occurrence),upper(c.occurrence),c.window_id
  ), request_hosts as materialized (
    select h.*,private.scheduling_open_windows(h.user_id,now_at - prep,request_horizon + after_slot) opened
    from eligible_hosts h
    where request_minutes is not null and earliest_request < least(range_end,request_horizon)
  ), request_slots as (
    select h.user_id host_user_id,h.display_name host_name,slot.at starts_at,slot.at + duration ends_at,h.time_zone,'request'::text booking_mode
    from request_hosts h
    cross join lateral generate_series(
      date_bin(interval '15 minutes',earliest_request + interval '15 minutes' - interval '1 microsecond','1970-01-01 UTC'::timestamptz),
      least(range_end,request_horizon) - duration,interval '15 minutes'
    ) slot(at)
    cross join lateral (select tstzrange(slot.at - prep,slot.at + duration + after_slot,'[)') occupied) span
    where h.opened && tstzrange(now_at,request_horizon,'[)')
      and not (h.opened && tstzrange(slot.at,slot.at + duration + after_slot,'[)'))
      and not private.scheduling_is_explicitly_closed(h.user_id,span.occupied)
      and not exists (
        select 1 from private.scheduling_host_reservations r where r.host_user_id = h.user_id and r.occupied && span.occupied
      )
      and private.scheduling_under_daily_limit(purpose,h.user_id,slot.at,h.time_zone)
  )
  select coalesce(jsonb_agg(to_jsonb(slots) order by starts_at,host_name,host_user_id),'[]'::jsonb)
  into result
  from (select * from instant_slots union all select * from request_slots) slots;
  return result;
end;
$$;

create or replace function private.scheduling_open_windows(host_id uuid, lower_at timestamptz, upper_at timestamptz)
returns tstzmultirange language sql stable security definer set search_path = '' as $$
  with host as (
    select h.time_zone from private.scheduling_rostered_hosts(host_id) h
    where host_id is not null
  ), weekly as (
    select coalesce(range_agg(open_interval),'{}'::tstzmultirange) opened
    from public.staff_availability_rules r cross join host
    cross join lateral generate_series(
      (lower_at at time zone r.time_zone)::date::timestamp,
      (upper_at at time zone r.time_zone)::date::timestamp,
      interval '1 day'
    ) d(local_day)
    cross join lateral unnest(private.scheduling_wall_window(
      d.local_day::date,r.start_time,r.end_time,r.time_zone
    )) windows(open_interval)
    where r.user_id = host_id and r.active
      and extract(dow from d.local_day) = r.day_of_week
      and (r.effective_from is null or d.local_day::date >= r.effective_from)
      and (r.effective_until is null or d.local_day::date <= r.effective_until)
  ), exceptions as (
    select e.*,coalesce(e.time_zone,host.time_zone) effective_zone
    from public.staff_availability_exceptions e cross join host
    where e.user_id = host_id
      and e.starts_at < upper_at + interval '1 day' and e.ends_at > lower_at - interval '1 day'
  ), corrections as (
    select
      coalesce(range_agg(tstzrange(starts_at,ends_at,'[)')) filter (
        where exception_type in ('available','override')
      ),'{}'::tstzmultirange) added,
      coalesce(range_agg(tstzrange(starts_at,ends_at,'[)')) filter (
        where exception_type = 'unavailable'
      ),'{}'::tstzmultirange) closed
    from exceptions
  ), overridden_days as (
    select coalesce(range_agg(tstzrange(
      local_day at time zone effective_zone,(local_day + interval '1 day') at time zone effective_zone,'[)'
    )),'{}'::tstzmultirange) removed
    from exceptions cross join lateral generate_series(
      (starts_at at time zone effective_zone)::date::timestamp,
      ((ends_at - interval '1 microsecond') at time zone effective_zone)::date::timestamp,
      interval '1 day'
    ) d(local_day)
    where exception_type = 'override'
  )
  select ((weekly.opened - overridden_days.removed) + corrections.added) - corrections.closed
  from weekly cross join corrections cross join overridden_days
$$;


create or replace function private.scheduling_booking(
  p_purpose_id uuid, p_host_user_id uuid, p_starts_at timestamptz, p_details jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.scheduling_actor();
  purpose public.scheduling_purposes;
  host record;
  booking public.scheduling_bookings;
  client_display_name text := btrim(coalesce(p_details->>'client_name',''));
  client_address text := lower(btrim(coalesce(p_details->>'client_email','')));
  booking_notes text := nullif(btrim(p_details->>'notes'),'');
  booking_answers jsonb := coalesce(p_details->'answers','{}');
  client_user uuid;
  booking_end timestamptz;
  busy_start timestamptz;
  busy_end timestamptz;
  configured_start timestamptz;
  window_slot record;
  booking_time_zone text;
  request_window integer;
  expires_at timestamptz;
  current_time_at timestamptz;
  constraint_name text;
begin
  -- Lock the purpose, then the host, in the same order as configuration changes.
  perform pg_advisory_xact_lock_shared(127941,hashtext(p_purpose_id::text));
  perform pg_advisory_xact_lock(127942,hashtext(p_host_user_id::text));

  select * into purpose from public.scheduling_purposes p
  where p.id = p_purpose_id and p.active and (private.scheduling_can_book_purpose(p.bookable_by) or
    (private.scheduling_is_founder() and exists (select 1
      from private.scheduling_hosts_for(p,p_host_user_id) h where h.host_type = 'coach')));
  if actor is null or not found then
    raise exception 'PURPOSE_UNAVAILABLE' using errcode = '42501';
  end if;
  if p_starts_at is null or not isfinite(p_starts_at) then
    raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
  end if;
  select * into host from private.scheduling_hosts_for(purpose,p_host_user_id) h;
  if p_host_user_id is null or not found then
    raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
  end if;
  if not private.scheduling_booker_is_eligible(purpose,host.user_id,host.host_type) then
    raise exception 'BOOKER_INELIGIBLE' using errcode = '42501';
  end if;
  booking_end := p_starts_at + make_interval(mins => purpose.duration_minutes);

  if jsonb_typeof(p_details) is distinct from 'object' or char_length(client_display_name) not between 1 and 160
     or char_length(client_address) > 254 or client_address !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
     or char_length(booking_notes) > 4000 or jsonb_typeof(booking_answers) is distinct from 'object'
     or exists (
       select 1 from jsonb_array_elements(purpose.preparation_questions) q
       where coalesce((q->>'required')::boolean,false)
         and nullif(btrim(booking_answers->>(q->>'key')),'') is null
     )
     or exists (
       select 1 from jsonb_each(booking_answers) a(key,value)
       where jsonb_typeof(a.value) <> 'string' or char_length(a.value#>>'{}') > 2000
         or not exists (select 1 from jsonb_array_elements(purpose.preparation_questions) q where q->>'key' = a.key)
     ) then
    raise exception 'INVALID_DETAILS' using errcode = '22023';
  end if;

  current_time_at := clock_timestamp();
  booking_time_zone := host.time_zone;
  select w.time_zone, span.configured_start, lower(span.occupied) busy_start, upper(span.occupied) busy_end,
    p_starts_at >= statement_timestamp() + w.minimum_notice notice_ok,
    booking_end <= statement_timestamp() + w.booking_horizon
      and lower(span.occupied) >= current_time_at
      and not private.scheduling_is_explicitly_closed(host.user_id,span.occupied) time_ok,
    private.scheduling_window_under_capacity(host.user_id,w.occurrence,w.max_bookings)
      and not exists (
        select 1 from private.scheduling_host_reservations r
        where r.host_user_id = host.user_id and r.occupied && span.occupied
      ) capacity_ok
  into window_slot
  from private.scheduling_slot_windows(purpose,host.user_id,p_starts_at - interval '1 day',
    booking_end + interval '1 day') w
  cross join lateral (
    select p_starts_at - w.configured_before configured_start,
      tstzrange(p_starts_at - w.occupied_before,booking_end + w.occupied_after,'[)') occupied
  ) span
  where w.opened @> tstzrange(span.configured_start,upper(span.occupied),'[)')
    and mod(extract(epoch from (span.configured_start - lower(w.opened))),900) = 0
  order by notice_ok desc,time_ok desc,capacity_ok desc,w.priority,lower(w.occurrence),upper(w.occurrence),w.window_id
  limit 1;

  if found then
    if not window_slot.notice_ok then
      raise exception 'MINIMUM_NOTICE' using errcode = '22023';
    end if;
    if not window_slot.time_ok then
      raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
    end if;
    if not window_slot.capacity_ok then
      raise exception 'SLOT_TAKEN' using errcode = '23P01';
    end if;
    configured_start := window_slot.configured_start;
    busy_start := window_slot.busy_start;
    busy_end := window_slot.busy_end;
    booking_time_zone := window_slot.time_zone;
  else
    request_window := private.scheduling_request_timeout();
    expires_at := current_time_at + make_interval(mins => request_window);
    configured_start := p_starts_at - make_interval(mins => purpose.buffer_before_minutes);
    busy_start := p_starts_at - make_interval(mins => greatest(purpose.duration_minutes,purpose.buffer_before_minutes));
    busy_end := booking_end + make_interval(mins => purpose.buffer_after_minutes);
    if p_starts_at < statement_timestamp() + make_interval(mins => purpose.minimum_notice_minutes) then
      raise exception 'MINIMUM_NOTICE' using errcode = '22023';
    end if;
    if booking_end > statement_timestamp() + make_interval(days => purpose.booking_horizon_days)
       or busy_start < current_time_at
       or private.scheduling_is_explicitly_closed(host.user_id,tstzrange(busy_start,busy_end,'[)')) then
      raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
    end if;
    if exists (
      select 1 from private.scheduling_host_reservations r
      where r.host_user_id = host.user_id and r.occupied && tstzrange(busy_start,busy_end,'[)')
    ) then
      raise exception 'SLOT_TAKEN' using errcode = '23P01';
    end if;
    if request_window is null or busy_start < expires_at
      or date_bin(interval '15 minutes',p_starts_at,'1970-01-01 UTC'::timestamptz) <> p_starts_at
      or private.scheduling_open_windows(host.user_id,p_starts_at,busy_end) && tstzrange(p_starts_at,busy_end,'[)')
      or not (private.scheduling_open_windows(host.user_id,current_time_at,
        current_time_at + make_interval(days => purpose.booking_horizon_days))
        && tstzrange(current_time_at,current_time_at + make_interval(days => purpose.booking_horizon_days),'[)')) then
      raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
    end if;
  end if;

  if not private.scheduling_under_daily_limit(purpose,host.user_id,p_starts_at,host.time_zone) then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
  end if;

  -- Link only an active account matched to the verified signed-in client or to the booker's verified referral.
  select ca.user_id into client_user
  from public.referral_profiles rp
  join public.referrals ref on ref.referrer_contact_id = rp.contact_id
  join public.contacts c on c.id = ref.referred_contact_id
  join public.client_access ca on ca.contact_id = c.id
  join auth.users u on u.id = ca.user_id
  where rp.user_id = actor and rp.status = 'active' and ca.status = 'active' and lower(c.email) = client_address
    and lower(u.email) = client_address and u.email_confirmed_at is not null
  order by ca.user_id limit 1;
  if client_user is null and private.scheduling_can_book_purpose(array['client']) then
    select ca.user_id into client_user
    from public.client_access ca join auth.users u on u.id = ca.user_id
    where ca.user_id = actor and ca.status = 'active' and u.email_confirmed_at is not null
      and lower(u.email) = client_address;
  end if;

  insert into public.scheduling_bookings(
    purpose_id,purpose_title,host_user_id,host_name,advocate_user_id,starts_at,ends_at,occupied_start,occupied_end,
    time_zone,client_name,client_email,location,meeting_url,notes,answers,status,open_window_start,request_expires_at
  ) values (
    purpose.id,purpose.title,host.user_id,host.display_name,actor,p_starts_at,booking_end,busy_start,busy_end,
    booking_time_zone,client_display_name,client_address,
    case when expires_at is null then purpose.location end,case when expires_at is null then purpose.meeting_url end,
    booking_notes,booking_answers,case when expires_at is null then 'scheduled' else 'requested' end,
    configured_start,expires_at
  ) returning * into booking;

  if expires_at is null then
    perform private.scheduling_confirm_booking(booking,client_user,purpose.required_participants,
      purpose.follow_up_tasks,purpose.reminders);
  else
    insert into private.scheduling_request_payloads(booking_id,client_user_id,required_participants,
      follow_up_tasks,reminders,location,meeting_url)
    values (booking.id,client_user,purpose.required_participants,purpose.follow_up_tasks,purpose.reminders,
      purpose.location,purpose.meeting_url);
    perform private.scheduling_notify_request(booking,'scheduling_booking_request');
  end if;

  return jsonb_build_object(
    'id',booking.id,'host_user_id',booking.host_user_id,'host_name',booking.host_name,
    'starts_at',booking.starts_at,'ends_at',booking.ends_at,'status',booking.status,
    'location',booking.location,'meeting_url',booking.meeting_url,'request_expires_at',booking.request_expires_at
  );
exception when exclusion_violation then
  get stacked diagnostics constraint_name = CONSTRAINT_NAME;
  if constraint_name = 'scheduling_host_no_overlap' then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
  end if;
  raise;
end;
$$;

create or replace function private.scheduling_set_availability(host_id uuid, change jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  rule_entry record;
  exception_entry record;
begin
  if not private.scheduling_can_edit_host(host_id) then
    raise exception 'SCHEDULING_CONFIGURATION_FORBIDDEN' using errcode = '42501';
  end if;
  if coalesce(jsonb_array_length(change->'rules'),0) + coalesce(jsonb_array_length(change->'exceptions'),0)
     + coalesce(jsonb_array_length(change->'delete_rule_ids'),0) + coalesce(jsonb_array_length(change->'delete_exception_ids'),0) > 150 then
    raise exception 'INVALID_AVAILABILITY_CHANGE' using errcode = '22023';
  end if;

  delete from public.staff_availability_rules r
  where r.user_id = host_id and r.id in (
    select value::uuid from jsonb_array_elements_text(coalesce(change->'delete_rule_ids','[]'::jsonb))
  );
  delete from public.staff_availability_exceptions e
  where e.user_id = host_id and e.id in (
    select value::uuid from jsonb_array_elements_text(coalesce(change->'delete_exception_ids','[]'::jsonb))
  );

  for rule_entry in select item.raw,r.*
    from jsonb_array_elements(coalesce(change->'rules','[]'::jsonb)) item(raw)
    cross join lateral jsonb_to_record(item.raw) as r(
      id uuid,day_of_week integer,start_time time,end_time time,time_zone text,active boolean,effective_from date,effective_until date,
      max_bookings integer,buffer_before_minutes integer,buffer_after_minutes integer,minimum_notice_minutes integer,booking_horizon_days integer
    ) loop
    if not private.scheduling_valid_zone(rule_entry.time_zone) then
      raise exception 'INVALID_TIME_ZONE' using errcode = '22023';
    end if;
    if rule_entry.id is null then
      insert into public.staff_availability_rules(
        user_id,day_of_week,start_time,end_time,time_zone,active,effective_from,effective_until,created_by,
        max_bookings,buffer_before_minutes,buffer_after_minutes,minimum_notice_minutes,booking_horizon_days
      ) values (
        host_id,rule_entry.day_of_week,rule_entry.start_time,rule_entry.end_time,rule_entry.time_zone,
        coalesce(rule_entry.active,true),rule_entry.effective_from,rule_entry.effective_until,private.scheduling_actor(),
        rule_entry.max_bookings,rule_entry.buffer_before_minutes,rule_entry.buffer_after_minutes,
        rule_entry.minimum_notice_minutes,rule_entry.booking_horizon_days
      );
    else
      update public.staff_availability_rules r
      set day_of_week=rule_entry.day_of_week,start_time=rule_entry.start_time,end_time=rule_entry.end_time,time_zone=rule_entry.time_zone,
          active=coalesce(rule_entry.active,true),effective_from=rule_entry.effective_from,effective_until=rule_entry.effective_until,
          max_bookings=case when rule_entry.raw ? 'max_bookings'
            then rule_entry.max_bookings else r.max_bookings end,
          buffer_before_minutes=case when rule_entry.raw ? 'buffer_before_minutes'
            then rule_entry.buffer_before_minutes else r.buffer_before_minutes end,
          buffer_after_minutes=case when rule_entry.raw ? 'buffer_after_minutes'
            then rule_entry.buffer_after_minutes else r.buffer_after_minutes end,
          minimum_notice_minutes=case when rule_entry.raw ? 'minimum_notice_minutes'
            then rule_entry.minimum_notice_minutes else r.minimum_notice_minutes end,
          booking_horizon_days=case when rule_entry.raw ? 'booking_horizon_days'
            then rule_entry.booking_horizon_days else r.booking_horizon_days end,
          updated_at=clock_timestamp()
      where r.id = rule_entry.id and r.user_id = host_id;
      if not found then raise exception 'AVAILABILITY_RULE_NOT_FOUND' using errcode = '22023'; end if;
    end if;
  end loop;

  for exception_entry in select item.raw,e.*
    from jsonb_array_elements(coalesce(change->'exceptions','[]'::jsonb)) item(raw)
    cross join lateral jsonb_to_record(item.raw) as e(
      id uuid,starts_at timestamptz,ends_at timestamptz,exception_type text,reason text,time_zone text,
      max_bookings integer,buffer_before_minutes integer,buffer_after_minutes integer,minimum_notice_minutes integer,booking_horizon_days integer
    ) loop
    if exception_entry.starts_at is null or exception_entry.ends_at is null
       or not isfinite(exception_entry.starts_at) or not isfinite(exception_entry.ends_at)
       or exception_entry.ends_at - exception_entry.starts_at > interval '366 days'
       or char_length(exception_entry.reason) > 1000
       or (exception_entry.time_zone is not null and not private.scheduling_valid_zone(exception_entry.time_zone)) then
      raise exception 'INVALID_AVAILABILITY_EXCEPTION' using errcode = '22023';
    end if;
    if exception_entry.id is null then
      insert into public.staff_availability_exceptions(
        user_id,starts_at,ends_at,exception_type,reason,created_by,time_zone,
        max_bookings,buffer_before_minutes,buffer_after_minutes,minimum_notice_minutes,booking_horizon_days
      ) values (
        host_id,exception_entry.starts_at,exception_entry.ends_at,exception_entry.exception_type,
        nullif(btrim(exception_entry.reason),''),private.scheduling_actor(),exception_entry.time_zone,
        case when exception_entry.exception_type <> 'unavailable' then exception_entry.max_bookings end,
        case when exception_entry.exception_type <> 'unavailable' then exception_entry.buffer_before_minutes end,
        case when exception_entry.exception_type <> 'unavailable' then exception_entry.buffer_after_minutes end,
        case when exception_entry.exception_type <> 'unavailable' then exception_entry.minimum_notice_minutes end,
        case when exception_entry.exception_type <> 'unavailable' then exception_entry.booking_horizon_days end
      );
    else
      update public.staff_availability_exceptions e
      set starts_at=exception_entry.starts_at,ends_at=exception_entry.ends_at,exception_type=exception_entry.exception_type,
          reason=nullif(btrim(exception_entry.reason),''),
          time_zone=case when exception_entry.raw ? 'time_zone' then exception_entry.time_zone else e.time_zone end,
          max_bookings=case when exception_entry.exception_type = 'unavailable' then null
            when exception_entry.raw ? 'max_bookings' then exception_entry.max_bookings else e.max_bookings end,
          buffer_before_minutes=case when exception_entry.exception_type = 'unavailable' then null
            when exception_entry.raw ? 'buffer_before_minutes' then exception_entry.buffer_before_minutes else e.buffer_before_minutes end,
          buffer_after_minutes=case when exception_entry.exception_type = 'unavailable' then null
            when exception_entry.raw ? 'buffer_after_minutes' then exception_entry.buffer_after_minutes else e.buffer_after_minutes end,
          minimum_notice_minutes=case when exception_entry.exception_type = 'unavailable' then null
            when exception_entry.raw ? 'minimum_notice_minutes' then exception_entry.minimum_notice_minutes else e.minimum_notice_minutes end,
          booking_horizon_days=case when exception_entry.exception_type = 'unavailable' then null
            when exception_entry.raw ? 'booking_horizon_days' then exception_entry.booking_horizon_days else e.booking_horizon_days end
      where e.id = exception_entry.id and e.user_id = host_id;
      if not found then raise exception 'AVAILABILITY_EXCEPTION_NOT_FOUND' using errcode = '22023'; end if;
    end if;
  end loop;
end;
$$;

-- Preserve the existing time/status of every already-booked meeting. The configuration
-- edit collects newly affected names before it asks the founder to confirm.
create or replace function private.scheduling_conflicts(host_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with upcoming as (
    select j.id,j.scheduled_start,j.scheduled_end,j.appointment_type,
      coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Unnamed client') person_name,
      r.occupied,'journey_appointments'::text source,null::uuid purpose_id,null::timestamptz created_at
    from private.scheduling_host_reservations r
      join public.journey_appointments j on r.source = 'journey_appointments' and r.source_id = j.id
      join public.contacts c on j.contact_id = c.id
    where r.host_user_id = host_id and j.scheduled_start >= statement_timestamp()
    union all
    select k.id,k.scheduled_start,k.scheduled_end,'coaching_session',
      coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Unnamed client'),
      r.occupied,'coaching_sessions',null,null
    from private.scheduling_host_reservations r
      join public.coaching_sessions k on r.source = 'coaching_sessions' and r.source_id = k.id
      join public.contacts c on k.contact_id = c.id
    where r.host_user_id = host_id and k.scheduled_start >= statement_timestamp()
    union all
    select b.id,b.starts_at,b.ends_at,b.purpose_title,b.client_name,r.occupied,
      case when b.request_expires_at is not null then 'request' else 'scheduling_bookings' end,
      b.purpose_id,b.created_at
    from private.scheduling_host_reservations r
      join public.scheduling_bookings b on r.source = 'scheduling_bookings' and r.source_id = b.id
    where r.host_user_id = host_id and b.starts_at >= statement_timestamp()
  )
  select coalesce(jsonb_agg(to_jsonb(u) - 'occupied' - 'source' - 'purpose_id' - 'created_at'
    order by u.scheduled_start,u.id),'[]')
  from upcoming u
  where case u.source
    when 'request' then private.scheduling_is_explicitly_closed(host_id,u.occupied)
    when 'scheduling_bookings' then not exists (
      select 1
      from public.scheduling_purposes p
      cross join lateral private.scheduling_slot_windows(p,host_id,u.scheduled_start - interval '1 day',
        u.scheduled_end + interval '1 day') w
      cross join lateral (select tstzrange(u.scheduled_start - w.occupied_before,
        u.scheduled_end + w.occupied_after,'[)') occupied) span
      where p.id = u.purpose_id
        and w.opened @> tstzrange(u.scheduled_start - w.configured_before,upper(span.occupied),'[)')
        and not private.scheduling_is_explicitly_closed(host_id,span.occupied)
        and w.minimum_notice <= u.scheduled_start - u.created_at
        and u.scheduled_end <= u.created_at + w.booking_horizon
        and private.scheduling_window_under_capacity(host_id,w.occurrence,w.max_bookings,u.scheduled_start)
        and not exists (
          select 1 from private.scheduling_host_reservations r where r.host_user_id = host_id
            and not (r.source = 'scheduling_bookings' and r.source_id = u.id)
            and r.occupied && span.occupied
        )
    )
    else not (private.scheduling_open_windows(host_id,lower(u.occupied),upper(u.occupied)) @> u.occupied)
  end
$$;

commit;
