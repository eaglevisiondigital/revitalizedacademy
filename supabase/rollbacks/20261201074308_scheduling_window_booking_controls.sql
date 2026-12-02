begin;

-- Do not erase founder settings during a downgrade. Export or migrate the
-- configured windows before using this rollback.
do $$
begin
  if exists (
    select 1 from public.staff_availability_rules
    where max_bookings is not null or buffer_before_minutes is not null or buffer_after_minutes is not null
       or minimum_notice_minutes is not null or booking_horizon_days is not null
  ) or exists (
    select 1 from public.staff_availability_exceptions
    where time_zone is not null or max_bookings is not null or buffer_before_minutes is not null
       or buffer_after_minutes is not null or minimum_notice_minutes is not null or booking_horizon_days is not null
  ) then
    raise exception 'SCHEDULING_WINDOW_ROLLBACK_CONFIGURED_WINDOWS';
  end if;
end;
$$;

create or replace function private.scheduling_conflicts(host_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with upcoming as (
    select j.id,j.scheduled_start,j.scheduled_end,j.appointment_type,
      coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Unnamed client') person_name,r.occupied,false request_outside_open
    from private.scheduling_host_reservations r
      join public.journey_appointments j on r.source = 'journey_appointments' and r.source_id = j.id
      join public.contacts c on j.contact_id = c.id
    where r.host_user_id = host_id and j.scheduled_start >= statement_timestamp()
    union all
    select k.id,k.scheduled_start,k.scheduled_end,'coaching_session',
      coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Unnamed client'),r.occupied,false
    from private.scheduling_host_reservations r
      join public.coaching_sessions k on r.source = 'coaching_sessions' and r.source_id = k.id
      join public.contacts c on k.contact_id = c.id
    where r.host_user_id = host_id and k.scheduled_start >= statement_timestamp()
    union all
    select b.id,b.starts_at,b.ends_at,b.purpose_title,b.client_name,
      case when b.request_expires_at is not null then r.occupied
        else tstzrange(coalesce(b.open_window_start,lower(r.occupied)),upper(r.occupied),'[)') end,
      b.request_expires_at is not null
    from private.scheduling_host_reservations r
      join public.scheduling_bookings b on r.source = 'scheduling_bookings' and r.source_id = b.id
    where r.host_user_id = host_id and b.starts_at >= statement_timestamp()
  )
  select coalesce(jsonb_agg(to_jsonb(u) - 'occupied' - 'request_outside_open' order by u.scheduled_start,u.id),'[]')
  from upcoming u where case when u.request_outside_open
    then private.scheduling_is_explicitly_closed(host_id,u.occupied)
    else not (private.scheduling_open_windows(host_id,lower(u.occupied),upper(u.occupied)) @> u.occupied) end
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
  open_windows tstzmultirange;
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
  if p_starts_at < statement_timestamp() + make_interval(mins => purpose.minimum_notice_minutes) then
    raise exception 'MINIMUM_NOTICE' using errcode = '22023';
  end if;
  select * into host from private.scheduling_hosts_for(purpose,p_host_user_id) h;
  if p_host_user_id is null or not found then
    raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
  end if;
  if not private.scheduling_booker_is_eligible(purpose,host.user_id,host.host_type) then
    raise exception 'BOOKER_INELIGIBLE' using errcode = '42501';
  end if;
  booking_end := p_starts_at + make_interval(mins => purpose.duration_minutes);
  configured_start := p_starts_at - make_interval(mins => purpose.buffer_before_minutes);
  busy_start := p_starts_at - make_interval(mins => greatest(purpose.duration_minutes,purpose.buffer_before_minutes));
  busy_end := booking_end + make_interval(mins => purpose.buffer_after_minutes);
  if booking_end > statement_timestamp() + make_interval(days => purpose.booking_horizon_days)
     or busy_start < clock_timestamp()
     or private.scheduling_is_explicitly_closed(host.user_id,tstzrange(busy_start,busy_end,'[)')) then
    raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
  end if;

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

  if exists (
    select 1 from private.scheduling_host_reservations r
    where r.host_user_id = host.user_id and r.occupied && tstzrange(busy_start,busy_end,'[)')
  ) or not private.scheduling_under_daily_limit(purpose,host.user_id,p_starts_at,host.time_zone) then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
  end if;
  open_windows := private.scheduling_open_windows(host.user_id,configured_start,busy_end);
  if not exists (
    select 1 from unnest(open_windows) w(opened)
    where w.opened @> tstzrange(configured_start,busy_end,'[)')
      and mod(extract(epoch from (configured_start - lower(w.opened))),900) = 0
  ) then
    request_window := private.scheduling_request_timeout();
    current_time_at := clock_timestamp();
    expires_at := current_time_at + make_interval(mins => request_window);
    if request_window is null or busy_start < expires_at
      or date_bin(interval '15 minutes',p_starts_at,'1970-01-01 UTC'::timestamptz) <> p_starts_at
      or open_windows && tstzrange(p_starts_at,busy_end,'[)')
      or not (private.scheduling_open_windows(host.user_id,current_time_at,
        current_time_at + make_interval(days => purpose.booking_horizon_days))
        && tstzrange(current_time_at,current_time_at + make_interval(days => purpose.booking_horizon_days),'[)')) then
      raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
    end if;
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
    host.time_zone,client_display_name,client_address,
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

create or replace function private.scheduling_slots_for_actor(
  purpose public.scheduling_purposes,range_start timestamptz,range_end timestamptz,
  selected_host uuid,preview_advocate boolean
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  before_slot interval := make_interval(mins => purpose.buffer_before_minutes);
  prep interval := make_interval(mins => greatest(purpose.duration_minutes,purpose.buffer_before_minutes));
  after_slot interval := make_interval(mins => purpose.buffer_after_minutes);
  duration interval := make_interval(mins => purpose.duration_minutes);
  earliest timestamptz := greatest(range_start,statement_timestamp() + make_interval(mins => purpose.minimum_notice_minutes));
  horizon timestamptz := statement_timestamp() + make_interval(days => purpose.booking_horizon_days);
  latest timestamptz := least(range_end,horizon);
  request_minutes integer := private.scheduling_request_timeout();
  now_at timestamptz := statement_timestamp();
  first_request timestamptz := greatest(earliest,now_at + make_interval(mins => request_minutes) + prep);
  result jsonb;
begin
  if range_start is null or range_end is null or range_end <= range_start
     or range_end - range_start > interval '62 days' or not isfinite(range_start) or not isfinite(range_end) then
    raise exception 'INVALID_BOOKING_RANGE' using errcode = '22023';
  end if;
  if latest <= earliest then return '[]'::jsonb; end if;

  with eligible_hosts as materialized (
    select h.*,private.scheduling_open_windows(h.user_id,
      case when request_minutes is null then earliest - before_slot else now_at - prep end,
      case when request_minutes is null then latest + after_slot else horizon + after_slot end) as opened
    from private.scheduling_hosts_for(purpose,selected_host) h
    where (preview_advocate and h.host_type = 'founder')
      or (not preview_advocate and private.scheduling_booker_is_eligible(purpose,h.user_id,h.host_type))
  ), candidates as (
    select h.user_id,h.display_name,h.time_zone,slot.at,'instant'::text booking_mode
    from eligible_hosts h cross join lateral unnest(h.opened) w(opened)
    cross join lateral (
      select lower(w.opened) + before_slot as first_slot,upper(w.opened) - duration - after_slot as last_slot
    ) window_limits
    cross join lateral generate_series(
      window_limits.first_slot + greatest(0,ceil(extract(epoch from (earliest - window_limits.first_slot)) / 900)) * interval '15 minutes',
      least(latest - duration,window_limits.last_slot),interval '15 minutes'
    ) slot(at)
    union all
    select h.user_id,h.display_name,h.time_zone,slot.at,'request'::text
    from eligible_hosts h cross join lateral generate_series(
      date_bin(interval '15 minutes',first_request + interval '15 minutes' - interval '1 microsecond','1970-01-01 UTC'::timestamptz),
      latest - duration,interval '15 minutes'
    ) slot(at)
    where request_minutes is not null
      and h.opened && tstzrange(now_at,horizon,'[)')
      and not (h.opened && tstzrange(slot.at,slot.at + duration + after_slot,'[)'))
  )
  select coalesce(jsonb_agg(to_jsonb(slots) order by starts_at,host_name,host_user_id),'[]'::jsonb)
  into result
  from (
    select c.user_id host_user_id,c.display_name host_name,c.at starts_at,c.at + duration ends_at,c.time_zone,c.booking_mode
    from candidates c
    where c.at - prep >= now_at
      and not private.scheduling_is_explicitly_closed(c.user_id,tstzrange(c.at - prep,c.at + duration + after_slot,'[)'))
      and not exists (
      select 1 from private.scheduling_host_reservations r where r.host_user_id = c.user_id
        and r.occupied && tstzrange(c.at - prep,c.at + duration + after_slot,'[)')
    )
    and private.scheduling_under_daily_limit(purpose,c.user_id,c.at,c.time_zone)
  ) slots;
  return result;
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

  for rule_entry in select * from jsonb_to_recordset(coalesce(change->'rules','[]'::jsonb)) as r(
    id uuid,day_of_week integer,start_time time,end_time time,time_zone text,active boolean,effective_from date,effective_until date
  ) loop
    if not private.scheduling_valid_zone(rule_entry.time_zone) then
      raise exception 'INVALID_TIME_ZONE' using errcode = '22023';
    end if;
    if rule_entry.id is null then
      insert into public.staff_availability_rules(
        user_id,day_of_week,start_time,end_time,time_zone,active,effective_from,effective_until,created_by
      ) values (
        host_id,rule_entry.day_of_week,rule_entry.start_time,rule_entry.end_time,rule_entry.time_zone,
        coalesce(rule_entry.active,true),rule_entry.effective_from,rule_entry.effective_until,private.scheduling_actor()
      );
    else
      update public.staff_availability_rules r
      set day_of_week=rule_entry.day_of_week,start_time=rule_entry.start_time,end_time=rule_entry.end_time,time_zone=rule_entry.time_zone,
          active=coalesce(rule_entry.active,true),effective_from=rule_entry.effective_from,effective_until=rule_entry.effective_until,
          updated_at=clock_timestamp()
      where r.id = rule_entry.id and r.user_id = host_id;
      if not found then raise exception 'AVAILABILITY_RULE_NOT_FOUND' using errcode = '22023'; end if;
    end if;
  end loop;

  for exception_entry in select * from jsonb_to_recordset(coalesce(change->'exceptions','[]'::jsonb)) as e(
    id uuid,starts_at timestamptz,ends_at timestamptz,exception_type text,reason text
  ) loop
    if exception_entry.starts_at is null or exception_entry.ends_at is null
       or not isfinite(exception_entry.starts_at) or not isfinite(exception_entry.ends_at)
       or exception_entry.ends_at - exception_entry.starts_at > interval '366 days'
       or char_length(exception_entry.reason) > 1000 then
      raise exception 'INVALID_AVAILABILITY_EXCEPTION' using errcode = '22023';
    end if;
    if exception_entry.id is null then
      insert into public.staff_availability_exceptions(user_id,starts_at,ends_at,exception_type,reason,created_by)
      values (host_id,exception_entry.starts_at,exception_entry.ends_at,exception_entry.exception_type,
              nullif(btrim(exception_entry.reason),''),private.scheduling_actor());
    else
      update public.staff_availability_exceptions e
      set starts_at=exception_entry.starts_at,ends_at=exception_entry.ends_at,exception_type=exception_entry.exception_type,
          reason=nullif(btrim(exception_entry.reason),'')
      where e.id = exception_entry.id and e.user_id = host_id;
      if not found then raise exception 'AVAILABILITY_EXCEPTION_NOT_FOUND' using errcode = '22023'; end if;
    end if;
  end loop;
end;
$$;

drop function private.scheduling_slot_windows(public.scheduling_purposes,uuid,timestamptz,timestamptz);
drop function private.scheduling_window_under_capacity(uuid,tstzrange,integer,timestamptz);
drop function private.scheduling_open_window_options(uuid,timestamptz,timestamptz);

alter table public.staff_availability_exceptions
  drop constraint staff_availability_closure_has_no_booking_controls,
  drop column time_zone,
  drop column max_bookings,
  drop column buffer_before_minutes,
  drop column buffer_after_minutes,
  drop column minimum_notice_minutes,
  drop column booking_horizon_days;

alter table public.staff_availability_rules
  drop column max_bookings,
  drop column buffer_before_minutes,
  drop column buffer_after_minutes,
  drop column minimum_notice_minutes,
  drop column booking_horizon_days;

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
    select e.*,host.time_zone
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
      local_day at time zone time_zone,(local_day + interval '1 day') at time zone time_zone,'[)'
    )),'{}'::tstzmultirange) removed
    from exceptions cross join lateral generate_series(
      (starts_at at time zone time_zone)::date::timestamp,
      ((ends_at - interval '1 microsecond') at time zone time_zone)::date::timestamp,
      interval '1 day'
    ) d(local_day)
    where exception_type = 'override'
  )
  select ((weekly.opened - overridden_days.removed) + corrections.added) - corrections.closed
  from weekly cross join corrections cross join overridden_days
$$;

commit;
