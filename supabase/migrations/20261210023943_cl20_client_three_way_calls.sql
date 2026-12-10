begin;

alter table public.scheduling_bookings
  add column host_selected_advocate_user_id uuid references auth.users(id) on delete set null;

alter table private.scheduling_request_payloads
  add column member_three_way boolean not null default false,
  add column advocate_participant_user_id uuid references auth.users(id) on delete set null,
  add column advocate_selected_by_host boolean not null default false;

update public.scheduling_purposes
set bookable_by = array_append(bookable_by,'client')
where purpose_key = 'three_way_call' and not ('client' = any(bookable_by));

create function private.scheduling_member_identity(p_actor uuid)
returns table (contact_id uuid, member_name text, member_email text)
language sql stable set search_path = '' as $$
  select c.id,coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Member'),u.email
  from auth.users u
  join public.client_access ca on ca.user_id = u.id
  join public.client_memberships cm on cm.id = ca.membership_id
  join public.journey_enrollment_activations a on a.id = cm.activation_id
  join public.contacts c on c.id = ca.contact_id
  where u.id = p_actor and u.email_confirmed_at is not null and ca.status = 'active'
    and not ca.needs_onboarding_claim and cm.status = 'active' and a.access_status = 'active'
    and private.enrollment_gates_complete(a)
  order by ca.contact_id
  limit 1
$$;

create function private.scheduling_member_three_way(p_purpose public.scheduling_purposes)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_purpose.purpose_key = 'three_way_call'
    and p_purpose.active and 'client' = any(p_purpose.bookable_by)
    and p_purpose.required_participants @> array['advocate','client','host'],false)
$$;

create function private.scheduling_member_three_way_host(
  p_host uuid, p_host_type text, p_member uuid
)
returns boolean language sql stable set search_path = '' as $$
  select private.scheduling_booker_is_enabled(p_host,p_member) and (
    p_host_type = 'founder'
    or (p_host_type = 'coach' and exists (
      select 1 from private.scheduling_coach_bookers(p_host) b where b.user_id = p_member
    ))
  )
$$;

create function private.scheduling_member_primary_coach(p_contact_id uuid)
returns uuid language sql stable set search_path = '' as $$
  select a.coach_user_id
  from public.client_coach_assignments a
  join public.staff_access s on s.user_id = a.coach_user_id
  where a.contact_id = p_contact_id and a.role = 'primary' and a.status = 'active' and a.ended_at is null
    and s.status = 'active' and s.onboarding_status = 'complete'
$$;

create function private.scheduling_request_advocate_eligible(p_advocate uuid,p_host uuid,p_member uuid)
returns boolean language sql stable set search_path = '' as $$
  select p_advocate not in (p_host,p_member)
    and exists (
      select 1 from private.project_task_advocates(p_host,true) a where a.user_id = p_advocate
    )
$$;


create function private.scheduling_member_hosts(
  p_purpose public.scheduling_purposes,p_member uuid,p_host uuid
)
returns table (user_id uuid,display_name text,host_type text,time_zone text)
language sql stable set search_path = '' as $$
  select h.*
  from private.scheduling_hosts_for(p_purpose,p_host) h
  cross join private.scheduling_member_identity(p_member) m
  where p_purpose.active and 'client' = any(p_purpose.bookable_by)
    and case when private.scheduling_member_three_way(p_purpose) then
      private.scheduling_member_three_way_host(h.user_id,h.host_type,p_member)
      and h.user_id is distinct from private.scheduling_member_primary_coach(m.contact_id)
    else not ('advocate' = any(p_purpose.required_participants))
      and h.host_type = 'coach' and private.scheduling_booker_is_eligible(p_purpose,h.user_id,h.host_type)
    end
$$;


create function private.scheduling_slot_choices(
  purpose public.scheduling_purposes,range_start timestamptz,range_end timestamptz,
  selected_host uuid,preview_advocate boolean,member_three_way boolean,member_participant uuid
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
      or (not preview_advocate and case when member_three_way then
        private.scheduling_member_three_way_host(h.user_id,h.host_type,private.scheduling_actor())
          and h.user_id is distinct from member_participant
        else private.scheduling_booker_is_eligible(purpose,h.user_id,h.host_type) end)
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
      c.user_id host_user_id,c.display_name host_name,c.at starts_at,c.at + duration ends_at,c.time_zone,
      case when member_three_way and member_participant is null then 'request' else 'instant' end booking_mode
    from instant_candidates c
    where (not member_three_way or member_participant is not null
      or (request_minutes is not null and lower(c.occupied) >= now_at + make_interval(mins => request_minutes)))
      and not private.scheduling_is_explicitly_closed(c.user_id,c.occupied)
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


create or replace function private.scheduling_slots_for_actor(
  purpose public.scheduling_purposes,range_start timestamptz,range_end timestamptz,
  selected_host uuid,preview_advocate boolean
)
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.scheduling_slot_choices(purpose,range_start,range_end,selected_host,preview_advocate,false,null)
$$;


create function private.scheduling_confirm_with_advocate(
  booking public.scheduling_bookings,client_user uuid,required_participants text[],follow_up_tasks jsonb,reminders jsonb,advocate_participant uuid
)
returns void language plpgsql set search_path = '' as $$
begin
  insert into public.scheduling_booking_participants(booking_id,participant_role,user_id,display_name,email)
  values (booking.id,'host',booking.host_user_id,booking.host_name,null),
         (booking.id,'client',client_user,booking.client_name,booking.client_email);
  if 'advocate' = any(required_participants) then
    insert into public.scheduling_booking_participants(booking_id,participant_role,user_id,display_name)
    values (booking.id,'advocate',advocate_participant,coalesce(
      (select a.display_name from public.scheduling_advocates a where a.user_id = advocate_participant),
      (select s.display_name from public.staff_access s where s.user_id = advocate_participant),
      'Health Advocate'
    ));
  end if;

  insert into public.scheduling_booking_tasks(booking_id,assigned_to,title,due_at,instructions)
  select booking.id,
         case when task->>'assignee_role' = 'host' then booking.host_user_id else advocate_participant end,
         task->>'title',booking.ends_at + make_interval(mins => (task->>'due_offset_minutes')::int),
         nullif(task->>'instructions','')
  from jsonb_array_elements(follow_up_tasks) task;

  insert into public.member_notifications(user_id,notification_type,title,body,link_url,source_type,source_id)
  select recipient,'scheduling_booking_confirmed',booking.purpose_title || ' confirmed',
         'Your call is scheduled for ' || to_char(booking.starts_at at time zone booking.time_zone,'Mon FMDD, YYYY at FMHH12:MI AM')
         || ' (' || booking.time_zone || ').',
         case
           when recipient = booking.host_user_id then '/portal/#calendar'
           when recipient = client_user and client_user = booking.advocate_user_id
             and advocate_participant <> client_user then '/portal/scheduling.html'
           when recipient in (booking.advocate_user_id,advocate_participant) then '/portal/scheduling.html'
           else '/member/'
         end,
         'scheduling_booking',booking.id
  from (select distinct recipient from unnest(array[booking.advocate_user_id,booking.host_user_id,client_user,advocate_participant]) recipient
        where recipient is not null) confirmed;

  insert into private.scheduling_reminders(booking_id,user_id,due_at)
  select distinct booking.id,recipient,booking.starts_at - make_interval(mins => (reminder->>'minutes_before')::int)
  from jsonb_array_elements(reminders) reminder
  cross join unnest(array[booking.advocate_user_id,booking.host_user_id,client_user,advocate_participant]) recipient
  where recipient is not null and booking.starts_at - make_interval(mins => (reminder->>'minutes_before')::int) > statement_timestamp();

end;
$$;


create or replace function private.scheduling_confirm_booking(
  booking public.scheduling_bookings,client_user uuid,required_participants text[],follow_up_tasks jsonb,reminders jsonb
)
returns void language sql set search_path = '' as $$
  select private.scheduling_confirm_with_advocate(booking,client_user,required_participants,follow_up_tasks,reminders,
    booking.advocate_user_id)
$$;


create function private.scheduling_create_booking(
  p_purpose_id uuid, p_host_user_id uuid, p_starts_at timestamptz, p_details jsonb,
  member_three_way boolean, member_participant uuid, selected_by_host boolean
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
  if actor is null or not found or (member_three_way and not private.scheduling_member_three_way(purpose))
     or (not member_three_way and private.scheduling_member_three_way(purpose)
       and not private.scheduling_can_book_as(purpose.bookable_by)) then
    raise exception 'PURPOSE_UNAVAILABLE' using errcode = '42501';
  end if;
  if p_starts_at is null or not isfinite(p_starts_at) then
    raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
  end if;
  select * into host from private.scheduling_hosts_for(purpose,p_host_user_id) h;
  if p_host_user_id is null or not found then
    raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
  end if;
  if not coalesce(case when member_three_way then
    private.scheduling_member_three_way_host(host.user_id,host.host_type,actor)
      and host.user_id is distinct from member_participant
    else private.scheduling_booker_is_eligible(purpose,host.user_id,host.host_type) end,false) then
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
    if member_three_way and member_participant is null then
      request_window := private.scheduling_request_timeout();
      expires_at := current_time_at + make_interval(mins => request_window);
      if request_window is null or busy_start < expires_at then
        raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
      end if;
    end if;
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
    time_zone,client_name,client_email,location,meeting_url,notes,answers,status,open_window_start,request_expires_at,
    host_selected_advocate_user_id
  ) values (
    purpose.id,purpose.title,host.user_id,host.display_name,actor,p_starts_at,booking_end,busy_start,busy_end,
    booking_time_zone,client_display_name,client_address,
    case when expires_at is null then purpose.location end,case when expires_at is null then purpose.meeting_url end,
    booking_notes,booking_answers,case when expires_at is null then 'scheduled' else 'requested' end,
    configured_start,expires_at,case when member_three_way and selected_by_host then member_participant end
  ) returning * into booking;

  if expires_at is null then
    perform private.scheduling_confirm_with_advocate(booking,client_user,purpose.required_participants,
      purpose.follow_up_tasks,purpose.reminders,case when member_three_way then member_participant else actor end);
  else
    insert into private.scheduling_request_payloads(booking_id,client_user_id,required_participants,
      follow_up_tasks,reminders,location,meeting_url,member_three_way,advocate_participant_user_id,advocate_selected_by_host)
    values (booking.id,client_user,purpose.required_participants,purpose.follow_up_tasks,purpose.reminders,
      purpose.location,purpose.meeting_url,member_three_way,member_participant,selected_by_host);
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


create or replace function private.scheduling_booking(
  p_purpose_id uuid,p_host_user_id uuid,p_starts_at timestamptz,p_details jsonb
)
returns jsonb language sql security definer set search_path = '' as $$
  select private.scheduling_create_booking(p_purpose_id,p_host_user_id,p_starts_at,p_details,false,null,false)
$$;


create function private.scheduling_decide_booking_request(
  p_request_id uuid,p_approve boolean,p_advocate_user_id uuid
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.scheduling_actor();
  booking public.scheduling_bookings;
  payload private.scheduling_request_payloads;
  host_type text;
  purpose public.scheduling_purposes;
  participant uuid;
  member record;
  selected_by_host boolean := false;
begin
  if p_approve is null or not private.scheduling_active_host(actor) then
    raise exception 'SCHEDULING_HOST_REQUIRED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(127942,hashtext(actor::text));
  if not private.scheduling_active_host(actor) then
    raise exception 'SCHEDULING_HOST_REQUIRED' using errcode = '42501';
  end if;
  select b.* into booking from public.scheduling_bookings b
  where b.id = p_request_id and b.host_user_id = actor and b.request_expires_at is not null
  for update;
  if not found then raise exception 'REQUEST_UNAVAILABLE' using errcode = '42501'; end if;
  if booking.status <> 'requested' then
    return jsonb_build_object('id',booking.id,'status',booking.status);
  end if;

  if booking.request_expires_at <= clock_timestamp() then
    perform private.scheduling_decline_request(booking.id,true);
    return jsonb_build_object('id',booking.id,'status','auto_declined');
  end if;
  if not p_approve then
    perform private.scheduling_decline_request(booking.id,false);
    return jsonb_build_object('id',booking.id,'status','declined');
  end if;

  select * into strict payload from private.scheduling_request_payloads p where p.booking_id = booking.id;
  select h.host_type into host_type from public.scheduling_hosts h where h.user_id = actor;
  if payload.member_three_way then
    select * into purpose from public.scheduling_purposes p where p.id = booking.purpose_id;
    select * into member from private.scheduling_member_identity(booking.advocate_user_id);
    if not found or not private.scheduling_member_three_way(purpose)
       or not coalesce(private.scheduling_member_three_way_host(actor,host_type,booking.advocate_user_id),false) then
      raise exception 'BOOKER_INELIGIBLE' using errcode = '42501';
    end if;
    participant := private.scheduling_member_primary_coach(member.contact_id);
    if participant is null and payload.advocate_selected_by_host and coalesce(
      private.scheduling_request_advocate_eligible(payload.advocate_participant_user_id,actor,booking.advocate_user_id),
      false
    ) then
      participant := payload.advocate_participant_user_id;
      selected_by_host := true;
    end if;
    if participant in (actor,booking.advocate_user_id) then
      raise exception 'ADVOCATE_UNAVAILABLE' using errcode = '42501';
    end if;
    if participant is null then
      if p_advocate_user_id is null then
        raise exception 'ADVOCATE_REQUIRED' using errcode = '22023';
      end if;
      if not coalesce(private.scheduling_request_advocate_eligible(p_advocate_user_id,actor,booking.advocate_user_id),false) then
        raise exception 'ADVOCATE_UNAVAILABLE' using errcode = '42501';
      end if;
      participant := p_advocate_user_id;
      selected_by_host := true;
    elsif p_advocate_user_id is not null then
      raise exception 'ADVOCATE_ALREADY_ASSIGNED' using errcode = '22023';
    end if;
  elsif p_advocate_user_id is not null then
    raise exception 'ADVOCATE_SELECTION_NOT_REQUIRED' using errcode = '22023';
  elsif not (host_type = 'coach' and exists (
    select 1 from public.scheduling_hosts h where h.user_id = booking.advocate_user_id
      and h.host_type = 'founder' and private.scheduling_active_host(h.user_id)
  )) and (not private.scheduling_booker_is_enabled(actor,booking.advocate_user_id)
    or (host_type = 'coach' and not exists (
      select 1 from private.scheduling_coach_bookers(actor) b where b.user_id = booking.advocate_user_id
    ))) then
    raise exception 'BOOKER_INELIGIBLE' using errcode = '42501';
  end if;
  if private.scheduling_is_explicitly_closed(actor,tstzrange(booking.occupied_start,booking.occupied_end,'[)'))
     or exists (
       select 1 from private.scheduling_host_reservations r where r.host_user_id = actor
         and r.occupied && tstzrange(booking.occupied_start,booking.occupied_end,'[)')
         and (r.source,r.source_id) <> ('scheduling_bookings',booking.id)
     ) then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
  end if;

  if booking.request_expires_at <= clock_timestamp() or booking.occupied_start < clock_timestamp() then
    perform private.scheduling_decline_request(booking.id,true);
    return jsonb_build_object('id',booking.id,'status','auto_declined');
  end if;
  update public.scheduling_bookings b set status = 'scheduled',updated_at = clock_timestamp(),
    location = payload.location,meeting_url = payload.meeting_url,
    host_selected_advocate_user_id = case when selected_by_host then participant end
  where b.id = booking.id returning b.* into booking;
  perform private.scheduling_confirm_with_advocate(booking,payload.client_user_id,payload.required_participants,
    payload.follow_up_tasks,payload.reminders,coalesce(participant,booking.advocate_user_id));
  delete from private.scheduling_request_payloads where booking_id = booking.id;
  return jsonb_build_object('id',booking.id,'status',booking.status);
end;
$$;


create or replace function private.scheduling_decide_request(p_request_id uuid,p_approve boolean)
returns jsonb language sql security definer set search_path = '' as $$
  select private.scheduling_decide_booking_request(p_request_id,p_approve,null)
$$;


create or replace function private.scheduling_list_requests()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := private.scheduling_actor();
begin
  if actor is null then raise exception 'SCHEDULING_SIGN_IN_REQUIRED' using errcode = '42501'; end if;
  return (
    select coalesce(jsonb_agg(requests.item order by requests.pending desc,requests.starts_at desc),'[]'::jsonb)
    from (
      select b.starts_at,b.status = 'requested' as pending,jsonb_build_object(
        'id',b.id,'purpose_id',b.purpose_id,'purpose_title',b.purpose_title,
        'host_user_id',b.host_user_id,'host_display_name',b.host_name,'advocate_user_id',b.advocate_user_id,
        'requester_display_name',coalesce(a.display_name,s.display_name,'Booker'),
        'starts_at',b.starts_at,'ends_at',b.ends_at,'time_zone',b.time_zone,
        'status',b.status,'request_expires_at',b.request_expires_at,
        'needs_advocate_selection',coalesce(p.member_three_way and b.status = 'requested'
          and b.host_user_id = actor and not exists (
            select 1 from private.scheduling_member_identity(b.advocate_user_id) m
            where private.scheduling_member_primary_coach(m.contact_id) is not null
          ) and not (p.advocate_selected_by_host and coalesce(private.scheduling_request_advocate_eligible(
            p.advocate_participant_user_id,actor,b.advocate_user_id),false)),false),
        'can_decide',b.host_user_id = actor and private.scheduling_active_host(actor)
          and b.status = 'requested' and b.request_expires_at > statement_timestamp()
      ) as item
      from public.scheduling_bookings b
      left join private.scheduling_request_payloads p on p.booking_id = b.id
      left join public.scheduling_advocates a on a.user_id = b.advocate_user_id
      left join public.staff_access s on s.user_id = b.advocate_user_id
      where b.request_expires_at is not null and actor in (b.host_user_id,b.advocate_user_id)
      order by pending desc,b.starts_at desc,b.id
      limit 100
    ) requests
  );
end;
$$;

create function private.scheduling_member_workspace_with_three_way()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := private.scheduling_actor();
begin
  if actor is null or private.full_member_access() is not true then
    raise exception 'MEMBER_SCHEDULING_REQUIRED' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'purposes',(
      select coalesce(jsonb_agg(jsonb_build_object(
        'id',p.id,'purpose_key',p.purpose_key,'title',p.title,'description',p.description,
        'duration_minutes',p.duration_minutes,'required_participants',p.required_participants,
        'location',p.location,'preparation_questions',p.preparation_questions,'hosts',hosts.value
      ) order by p.title,p.id),'[]'::jsonb)
      from public.scheduling_purposes p
      cross join lateral (
        select coalesce(jsonb_agg(to_jsonb(h) order by h.display_name,h.user_id),'[]'::jsonb) value
        from private.scheduling_member_hosts(p,actor,null) h
      ) hosts
      where jsonb_array_length(hosts.value) > 0
    ),
    'appointments',(
      select coalesce(jsonb_agg(jsonb_build_object(
        'id',b.id,'purpose_id',b.purpose_id,'title',b.purpose_title,'host_id',b.host_user_id,
        'host_name',b.host_name,'starts_at',b.starts_at,'ends_at',b.ends_at,'status',b.status,
        'location',case when b.status = 'scheduled' then b.location end,
        'meeting_url',case when b.status = 'scheduled' and b.meeting_url ~ '^https://[^[:space:]]+$'
          then b.meeting_url end,
        'can_manage',b.advocate_user_id = actor and b.starts_at > statement_timestamp()
      ) order by b.starts_at,b.id),'[]'::jsonb)
      from public.scheduling_bookings b
      where b.ends_at > statement_timestamp() and b.status in ('requested','scheduled')
        and (
          exists (select 1 from public.scheduling_booking_participants s
            where s.booking_id = b.id and s.participant_role = 'client' and s.user_id = actor)
          or (b.advocate_user_id = actor and exists (
            select 1 from private.scheduling_request_payloads p
            where p.booking_id = b.id and p.client_user_id = actor
          ))
        )
    )
  );
end;
$$;

-- Advance the existing member RPCs without allowing callers to choose participants.
create function private.scheduling_member_book_with_previous(
  p_purpose_id uuid,p_host_user_id uuid,p_starts_at timestamptz,p_answers jsonb,p_previous_advocate uuid
)
returns jsonb language plpgsql set search_path = '' as $$
declare
  actor uuid := private.scheduling_actor();
  member record;
  purpose public.scheduling_purposes;
  participant uuid;
  selected_by_host boolean := false;
  details jsonb;
begin
  if actor is null or private.full_member_access() is not true then
    raise exception 'MEMBER_SCHEDULING_REQUIRED' using errcode = '42501';
  end if;
  -- Preserve the engine's lock order and read the purpose and eligibility under the locks.
  perform pg_advisory_xact_lock_shared(127941,hashtext(p_purpose_id::text));
  perform pg_advisory_xact_lock(127942,hashtext(p_host_user_id::text));
  select * into purpose from public.scheduling_purposes p where p.id = p_purpose_id;
  if p_host_user_id is null or not found or not exists (
    select 1 from private.scheduling_member_hosts(purpose,actor,p_host_user_id)
  ) then
    raise exception 'PURPOSE_UNAVAILABLE' using errcode = '42501';
  end if;
  select * into member from private.scheduling_member_identity(actor);
  if not found then
    raise exception 'MEMBER_SCHEDULING_REQUIRED' using errcode = '42501';
  end if;
  details := jsonb_build_object('client_name',member.member_name,'client_email',member.member_email,
    'answers',coalesce(p_answers,'{}'::jsonb));
  if not private.scheduling_member_three_way(purpose) then
    return private.scheduling_booking(p_purpose_id,p_host_user_id,p_starts_at,details);
  end if;

  participant := private.scheduling_member_primary_coach(member.contact_id);
  if participant = actor or participant = p_host_user_id then
    raise exception 'ADVOCATE_UNAVAILABLE' using errcode = '42501';
  end if;
  if participant is null
    and private.scheduling_request_advocate_eligible(p_previous_advocate,p_host_user_id,actor) then
    participant := p_previous_advocate;
    selected_by_host := true;
  end if;
  return private.scheduling_create_booking(p_purpose_id,p_host_user_id,p_starts_at,details,true,participant,selected_by_host);
end;
$$;

create or replace function private.scheduling_member_book(
  p_purpose_id uuid,p_host_user_id uuid,p_starts_at timestamptz,p_answers jsonb
)
returns jsonb language sql security definer set search_path = '' as $$
  select private.scheduling_member_book_with_previous(p_purpose_id,p_host_user_id,p_starts_at,p_answers,null)
$$;

create or replace function private.scheduling_member_change(p_booking_id uuid,p_starts_at timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.scheduling_actor();
  booking public.scheduling_bookings;
  replacement jsonb;
begin
  if actor is null or private.full_member_access() is not true then
    raise exception 'MEMBER_SCHEDULING_REQUIRED' using errcode = '42501';
  end if;
  select b.* into booking from public.scheduling_bookings b
  where b.id = p_booking_id and b.advocate_user_id = actor;
  if not found then
    raise exception 'APPOINTMENT_UNAVAILABLE' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock_shared(127941,hashtext(booking.purpose_id::text));
  perform pg_advisory_xact_lock(127942,hashtext(booking.host_user_id::text));
  update public.scheduling_bookings b
  set status = 'cancelled',status_note = case when p_starts_at is null then 'Cancelled by member'
    else 'Rescheduled by member' end,updated_at = clock_timestamp()
  where b.id = booking.id and b.status in ('requested','scheduled') and b.advocate_user_id = actor
    and b.starts_at > clock_timestamp() and (
      exists (select 1 from public.scheduling_booking_participants s
        where s.booking_id = b.id and s.participant_role = 'client' and s.user_id = actor)
      or exists (select 1 from private.scheduling_request_payloads p
        where p.booking_id = b.id and p.client_user_id = actor)
    )
  returning b.* into booking;
  if not found then
    raise exception 'APPOINTMENT_UNAVAILABLE' using errcode = '42501';
  end if;
  delete from private.scheduling_request_payloads where booking_id = booking.id;
  delete from private.scheduling_reminders where booking_id = booking.id and queued_at is null;

  if p_starts_at is not null then
    if p_starts_at = booking.starts_at then
      raise exception 'CHOOSE_ANOTHER_TIME' using errcode = '22023';
    end if;
    replacement := private.scheduling_member_book_with_previous(booking.purpose_id,booking.host_user_id,
      p_starts_at,booking.answers,booking.host_selected_advocate_user_id);
    if replacement->>'status' is distinct from 'scheduled' then
      raise exception 'RESCHEDULE_REQUIRES_OPEN_SLOT' using errcode = '22023';
    end if;
  end if;

  insert into public.member_notifications(user_id,notification_type,title,body,link_url,source_type,source_id)
  select recipient.user_id,'scheduling_booking_cancelled',
    case when p_starts_at is null then 'Appointment cancelled' else 'Appointment rescheduled' end,
    booking.purpose_title || ' · ' || to_char(booking.starts_at at time zone booking.time_zone,'Mon FMDD at FMHH12:MI AM'),
    case when recipient.user_id = booking.host_user_id then '/portal/#calendar' else '/portal/scheduling.html' end,
    'scheduling_booking',booking.id
  from (
    select booking.host_user_id user_id
    union
    select p.user_id from public.scheduling_booking_participants p where p.booking_id = booking.id
      and p.participant_role = 'advocate' and p.user_id is distinct from actor and p.user_id is not null
  ) recipient
  on conflict (user_id,notification_type,source_type,source_id) where source_id is not null do nothing;

  return coalesce(replacement,jsonb_build_object('id',booking.id,'status','cancelled'));
end;
$$;

create function private.scheduling_member_slots(
  p_purpose_id uuid,p_range_start timestamptz,p_range_end timestamptz,p_host_user_id uuid,p_booking_id uuid
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := private.scheduling_actor();
  purpose public.scheduling_purposes;
  member record;
  participant uuid;
  previous_advocate uuid;
begin
  if actor is null or private.full_member_access() is not true then
    raise exception 'MEMBER_SCHEDULING_REQUIRED' using errcode = '42501';
  end if;
  select * into purpose from public.scheduling_purposes p where p.id = p_purpose_id;
  if not found or not exists (select 1 from private.scheduling_member_hosts(purpose,actor,p_host_user_id)) then
    return '[]'::jsonb;
  end if;
  if not private.scheduling_member_three_way(purpose) then
    return private.scheduling_list_slots(p_purpose_id,p_range_start,p_range_end,p_host_user_id);
  end if;

  select * into member from private.scheduling_member_identity(actor);
  participant := private.scheduling_member_primary_coach(member.contact_id);
  if participant is null and p_booking_id is not null then
    select b.host_selected_advocate_user_id into previous_advocate from public.scheduling_bookings b
    where b.id = p_booking_id and b.advocate_user_id = actor and b.purpose_id = p_purpose_id
      and b.host_user_id = p_host_user_id and b.status = 'scheduled' and b.starts_at > statement_timestamp();
    if private.scheduling_request_advocate_eligible(previous_advocate,p_host_user_id,actor) then
      participant := previous_advocate;
    end if;
  end if;
  return private.scheduling_slot_choices(purpose,p_range_start,p_range_end,p_host_user_id,false,true,participant);
end;
$$;

create function private.scheduling_request_advocates(p_request_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := private.scheduling_actor();
  booker uuid;
begin
  select b.advocate_user_id into booker
  from public.scheduling_bookings b join private.scheduling_request_payloads p on p.booking_id = b.id
  where b.id = p_request_id and b.host_user_id = actor and private.scheduling_active_host(actor)
    and b.status = 'requested' and b.request_expires_at > statement_timestamp()
    and p.member_three_way
    and not exists (
      select 1 from private.scheduling_member_identity(b.advocate_user_id) m
      where private.scheduling_member_primary_coach(m.contact_id) is not null
    ) and not (p.advocate_selected_by_host and coalesce(private.scheduling_request_advocate_eligible(
      p.advocate_participant_user_id,actor,b.advocate_user_id),false));
  if not found then
    raise exception 'REQUEST_UNAVAILABLE' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('user_id',a.user_id,'display_name',a.display_name)
      order by a.display_name,a.user_id),'[]'::jsonb)
    from (select d.user_id,min(d.display_name) display_name
      from private.project_task_advocates(actor,true) d
      where d.user_id not in (actor,booker) group by d.user_id) a
  );
end;
$$;

create function private.scheduling_approve_with_advocate(p_request_id uuid,p_advocate_user_id uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select private.scheduling_decide_booking_request(p_request_id,true,p_advocate_user_id)
$$;

create or replace function private.scheduling_access()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('advocate',private.scheduling_is_advocate(),'configure',private.scheduling_can_configure(),
    'book',private.scheduling_can_book_as(array['advocate','founder','admin','coach']) or (
      private.scheduling_can_book_purpose(array['client']) and exists (
        select 1 from public.scheduling_purposes p
        cross join lateral private.scheduling_hosts_for(p,null) h
        where p.active and 'client' = any(p.bookable_by) and h.host_type = 'coach'
          and private.scheduling_booker_is_eligible(p,h.user_id,h.host_type)
      )
    ),
    'client',private.scheduling_actor() is not null and private.full_member_access()
      and exists (select 1 from private.scheduling_member_identity(private.scheduling_actor())),
    'manage_bookers',private.scheduling_active_host(private.scheduling_actor()))
$$;

-- The older member shell still uses the original workspace and slot endpoints.
create function public.rva_scheduling_member_workspace(p_include_three_way boolean)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select case when p_include_three_way then private.scheduling_member_workspace_with_three_way()
    else private.scheduling_member_workspace() end
$$;

create function public.rva_scheduling_member_slots(
  p_purpose_id uuid,p_range_start timestamptz,p_range_end timestamptz,p_host_user_id uuid,p_booking_id uuid default null
)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.scheduling_member_slots(p_purpose_id,p_range_start,p_range_end,p_host_user_id,p_booking_id)
$$;

create function public.rva_scheduling_request_advocates(p_request_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.scheduling_request_advocates(p_request_id)
$$;

create function public.rva_scheduling_decide_request_with_advocate(p_request_id uuid,p_advocate_user_id uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.scheduling_approve_with_advocate(p_request_id,p_advocate_user_id)
$$;

revoke all on function
  private.scheduling_member_identity(uuid),
  private.scheduling_member_three_way(public.scheduling_purposes),
  private.scheduling_member_three_way_host(uuid,text,uuid),
  private.scheduling_member_primary_coach(uuid),
  private.scheduling_request_advocate_eligible(uuid,uuid,uuid),
  private.scheduling_member_hosts(public.scheduling_purposes,uuid,uuid),
  private.scheduling_slot_choices(public.scheduling_purposes,timestamptz,timestamptz,uuid,boolean,boolean,uuid),
  private.scheduling_confirm_with_advocate(public.scheduling_bookings,uuid,text[],jsonb,jsonb,uuid),
  private.scheduling_create_booking(uuid,uuid,timestamptz,jsonb,boolean,uuid,boolean),
  private.scheduling_decide_booking_request(uuid,boolean,uuid),
  private.scheduling_member_book_with_previous(uuid,uuid,timestamptz,jsonb,uuid),
  private.scheduling_member_workspace_with_three_way(),
  public.rva_scheduling_member_workspace(boolean),
  private.scheduling_member_slots(uuid,timestamptz,timestamptz,uuid,uuid),
  public.rva_scheduling_member_slots(uuid,timestamptz,timestamptz,uuid,uuid),
  private.scheduling_request_advocates(uuid),
  public.rva_scheduling_request_advocates(uuid),
  private.scheduling_approve_with_advocate(uuid,uuid),
  public.rva_scheduling_decide_request_with_advocate(uuid,uuid)
from public,anon,authenticated;

grant execute on function
  private.scheduling_member_workspace_with_three_way(),
  public.rva_scheduling_member_workspace(boolean),
  private.scheduling_member_slots(uuid,timestamptz,timestamptz,uuid,uuid),
  public.rva_scheduling_member_slots(uuid,timestamptz,timestamptz,uuid,uuid),
  private.scheduling_request_advocates(uuid),
  public.rva_scheduling_request_advocates(uuid),
  private.scheduling_approve_with_advocate(uuid,uuid),
  public.rva_scheduling_decide_request_with_advocate(uuid,uuid)
to authenticated;

commit;
