begin;

alter table public.scheduling_bookings
  add column request_expires_at timestamptz,
  add column open_window_start timestamptz,
  drop constraint scheduling_bookings_status_check,
  add constraint scheduling_bookings_status_check
    check (status in ('requested','scheduled','completed','no_show','cancelled','declined','auto_declined'));
alter table public.scheduling_purposes
  drop constraint scheduling_purposes_bookable_by_check,
  add constraint scheduling_purposes_bookable_by_check check (
    cardinality(bookable_by) > 0 and bookable_by <@ array['advocate','founder','admin','coach','client']::text[]
  );

create index scheduling_bookings_due_requests on public.scheduling_bookings (request_expires_at,id)
  where status = 'requested' and request_expires_at is not null;

create table private.scheduling_booking_policy (
  singleton boolean primary key default true check (singleton),
  request_auto_decline_minutes integer check (request_auto_decline_minutes in (30,45,60))
);
insert into private.scheduling_booking_policy default values;

create table private.scheduling_booker_preferences (
  host_user_id uuid not null references public.scheduling_hosts(user_id) on delete cascade,
  booker_user_id uuid not null references auth.users(id) on delete cascade,
  enabled boolean not null,
  primary key (host_user_id,booker_user_id)
);

create table private.scheduling_request_payloads (
  booking_id uuid primary key references public.scheduling_bookings(id) on delete cascade,
  client_user_id uuid references auth.users(id) on delete set null,
  required_participants text[] not null,
  follow_up_tasks jsonb not null,
  reminders jsonb not null,
  location text,
  meeting_url text
);

alter table private.scheduling_booking_policy enable row level security;
alter table private.scheduling_booker_preferences enable row level security;
alter table private.scheduling_request_payloads enable row level security;
revoke all on private.scheduling_booking_policy, private.scheduling_booker_preferences,
  private.scheduling_request_payloads from public,anon,authenticated;

create function private.scheduling_request_timeout()
returns integer language sql stable set search_path = '' as $$
  select request_auto_decline_minutes from private.scheduling_booking_policy where singleton
$$;

create function private.scheduling_active_host(p_host uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.scheduling_hosts h join public.staff_access s using (user_id)
    where h.user_id = p_host and h.active and s.status = 'active' and s.onboarding_status = 'complete'
  )
$$;

create function private.scheduling_coach_bookers(p_host uuid)
returns table(user_id uuid, display_name text) language sql stable set search_path = '' as $$
  select distinct on (person.user_id) person.user_id, person.display_name
  from public.client_coach_assignments a
  cross join lateral (
    select ca.user_id, nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),'') display_name
    from public.client_access ca join public.contacts c on c.id = ca.contact_id
    where ca.contact_id = a.contact_id and ca.status = 'active'
    union all
    select r.user_id, r.display_name from public.referral_profiles r
    where r.contact_id = a.contact_id and r.status = 'active'
  ) person
  where a.coach_user_id = p_host and a.status = 'active' and person.user_id is not null
  order by person.user_id, person.display_name nulls last
$$;

create function private.scheduling_booker_is_enabled(p_host uuid, p_booker uuid)
returns boolean language sql stable set search_path = '' as $$
  select coalesce((select enabled from private.scheduling_booker_preferences
    where host_user_id = p_host and booker_user_id = p_booker),true)
$$;

create function private.scheduling_can_book_purpose(p_allowed text[])
returns boolean language sql stable set search_path = '' as $$
  select private.scheduling_can_book_as(p_allowed) or (
    'client' = any(p_allowed) and private.scheduling_actor() is not null and private.full_member_access()
  )
$$;

create function private.scheduling_booker_is_eligible(
  p_purpose public.scheduling_purposes,p_host uuid,p_host_type text
)
returns boolean language sql stable set search_path = '' as $$
  select private.scheduling_actor() is not null and (
    (p_host_type = 'coach' and private.scheduling_is_founder())
    or (
      private.scheduling_booker_is_enabled(p_host,private.scheduling_actor())
      and case when p_host_type = 'coach' then
        private.scheduling_can_book_purpose(p_purpose.bookable_by)
          and exists (select 1 from private.scheduling_coach_bookers(p_host) b
            where b.user_id = private.scheduling_actor())
      else private.scheduling_can_book_as(p_purpose.bookable_by) end
    )
  )
$$;

create function private.scheduling_host_bookers(p_host uuid)
returns table(user_id uuid,display_name text) language sql stable set search_path = '' as $$
  select b.user_id,coalesce(b.display_name,'Booker')
  from private.scheduling_coach_bookers(p_host) b
  where exists (select 1 from public.scheduling_hosts h where h.user_id = p_host and h.host_type = 'coach')
    and not exists (select 1 from public.scheduling_hosts h where h.user_id = b.user_id and h.host_type = 'founder' and h.active)
  union
  select a.user_id,a.display_name
  from private.project_task_advocates(p_host,true) a
  where exists (select 1 from public.scheduling_hosts h where h.user_id = p_host and h.host_type = 'founder')
  union
  select s.user_id,coalesce(nullif(btrim(s.display_name),''),'Staff member')
  from public.staff_access s
  where s.user_id <> p_host and s.status = 'active' and s.onboarding_status = 'complete'
    and (s.role in ('owner','admin','coach') or exists (
      select 1 from public.scheduling_hosts h where h.user_id = s.user_id and h.host_type = 'founder' and h.active
    ))
    and exists (select 1 from public.scheduling_hosts h where h.user_id = p_host and h.host_type = 'founder')
$$;

create function private.scheduling_list_bookers()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  host uuid := private.scheduling_actor();
begin
  if not private.scheduling_active_host(host) then
    raise exception 'SCHEDULING_HOST_REQUIRED' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('user_id',b.user_id,'display_name',min_name,
      'enabled',private.scheduling_booker_is_enabled(host,b.user_id)) order by min_name,b.user_id),'[]')
    from (select d.user_id,min(d.display_name) min_name from private.scheduling_host_bookers(host) d group by d.user_id) b
  );
end;
$$;

create function private.scheduling_set_booker(p_booker_user_id uuid,p_enabled boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  host uuid := private.scheduling_actor();
  old_enabled boolean;
  changed record;
begin
  if not private.scheduling_active_host(host) or p_enabled is null then
    raise exception 'SCHEDULING_HOST_REQUIRED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(127942,hashtext(host::text));
  if not exists (select 1 from private.scheduling_host_bookers(host) b where b.user_id = p_booker_user_id) then
    raise exception 'BOOKER_NOT_IN_STRUCTURE' using errcode = '42501';
  end if;
  select enabled into old_enabled from private.scheduling_booker_preferences
  where host_user_id = host and booker_user_id = p_booker_user_id;
  insert into private.scheduling_booker_preferences(host_user_id,booker_user_id,enabled)
  values (host,p_booker_user_id,p_enabled)
  on conflict (host_user_id,booker_user_id) do update set enabled = excluded.enabled
  where private.scheduling_booker_preferences.enabled is distinct from excluded.enabled
  returning host_user_id,booker_user_id,enabled into changed;
  if found then
    insert into public.scheduling_config_audit(actor_user_id,configuration,record_id,operation,previous_value,new_value)
    values (host,'scheduling_booker_preferences',p_booker_user_id,case when old_enabled is null then 'INSERT' else 'UPDATE' end,
      case when old_enabled is not null then to_jsonb(changed) || jsonb_build_object('enabled',old_enabled) end,
      to_jsonb(changed));
  end if;
  return true;
end;
$$;

create or replace function private.scheduling_hosts_for(purpose public.scheduling_purposes,selected_host uuid)
returns table(user_id uuid, display_name text, host_type text, time_zone text)
language sql stable security definer set search_path = '' as $$
  select h.user_id,coalesce(nullif(btrim(s.display_name),''),'Scheduling host'),h.host_type,h.time_zone
  from public.scheduling_hosts h join public.staff_access s using (user_id)
  where h.active and s.status = 'active' and s.onboarding_status = 'complete'
    and (selected_host is null or h.user_id = selected_host)
    and (cardinality(purpose.eligible_host_ids) = 0 or h.user_id = any(purpose.eligible_host_ids))
$$;

create or replace function private.scheduling_under_daily_limit(
  purpose public.scheduling_purposes,host_id uuid,slot_at timestamptz,host_zone text
)
returns boolean language sql stable security definer set search_path = '' as $$
  select purpose.max_bookings_per_host_per_day is null or (
    select count(*) < purpose.max_bookings_per_host_per_day
    from public.scheduling_bookings b
    where b.host_user_id = host_id and b.purpose_id = purpose.id
      and b.status not in ('cancelled','declined','auto_declined')
      and b.starts_at >= ((slot_at at time zone host_zone)::date::timestamp at time zone host_zone)
      and b.starts_at < (((slot_at at time zone host_zone)::date + 1)::timestamp at time zone host_zone)
  )
$$;

create function private.scheduling_is_explicitly_closed(p_host uuid,p_period tstzrange)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.staff_availability_exceptions e where e.user_id = p_host and e.exception_type = 'unavailable'
      and e.starts_at < upper(p_period) and e.ends_at > lower(p_period)
  )
$$;

create function private.scheduling_slots_for_actor(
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

create or replace function private.scheduling_slots(
  purpose public.scheduling_purposes,range_start timestamptz,range_end timestamptz,selected_host uuid
)
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.scheduling_slots_for_actor(purpose,range_start,range_end,selected_host,true)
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
    'manage_bookers',private.scheduling_active_host(private.scheduling_actor()))
$$;

create or replace function private.scheduling_list_purposes()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if private.scheduling_actor() is null then
    raise exception 'SCHEDULING_SIGN_IN_REQUIRED' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',p.id,'purpose_key',p.purpose_key,'title',p.title,'description',p.description,
      'duration_minutes',p.duration_minutes,'required_participants',p.required_participants,
      'location',p.location,'preparation_questions',p.preparation_questions,'hosts',eligibility.hosts
    ) order by p.title),'[]'::jsonb)
    from public.scheduling_purposes p
    cross join lateral (
      select coalesce(jsonb_agg(to_jsonb(h) order by h.display_name,h.user_id),'[]'::jsonb) hosts
      from private.scheduling_hosts_for(p,null) h
      where private.scheduling_booker_is_eligible(p,h.user_id,h.host_type)
    ) eligibility
    where p.active and (private.scheduling_can_book_purpose(p.bookable_by) or eligibility.hosts <> '[]'::jsonb)
  );
end;
$$;

create or replace function private.scheduling_list_slots(
  p_purpose_id uuid,p_range_start timestamptz,p_range_end timestamptz,p_host_user_id uuid
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  purpose public.scheduling_purposes;
begin
  select * into purpose from public.scheduling_purposes p
  where p.id = p_purpose_id and p.active and (private.scheduling_can_book_purpose(p.bookable_by) or exists (
    select 1 from private.scheduling_hosts_for(p,p_host_user_id) h
    where private.scheduling_booker_is_eligible(p,h.user_id,h.host_type)
  ));
  if not found then raise exception 'PURPOSE_UNAVAILABLE' using errcode = '42501'; end if;
  return private.scheduling_slots_for_actor(purpose,p_range_start,p_range_end,p_host_user_id,false);
end;
$$;

create function private.scheduling_confirm_booking(
  booking public.scheduling_bookings,client_user uuid,required_participants text[],follow_up_tasks jsonb,reminders jsonb
)
returns void language plpgsql set search_path = '' as $$
begin
  insert into public.scheduling_booking_participants(booking_id,participant_role,user_id,display_name,email)
  values (booking.id,'host',booking.host_user_id,booking.host_name,null),
         (booking.id,'client',client_user,booking.client_name,booking.client_email);
  if 'advocate' = any(required_participants) then
    insert into public.scheduling_booking_participants(booking_id,participant_role,user_id,display_name)
    values (booking.id,'advocate',booking.advocate_user_id,coalesce(
      (select a.display_name from public.scheduling_advocates a where a.user_id = booking.advocate_user_id),
      (select s.display_name from public.staff_access s where s.user_id = booking.advocate_user_id),
      'Health Advocate'
    ));
  end if;

  insert into public.scheduling_booking_tasks(booking_id,assigned_to,title,due_at,instructions)
  select booking.id,
         case when task->>'assignee_role' = 'host' then booking.host_user_id else booking.advocate_user_id end,
         task->>'title',booking.ends_at + make_interval(mins => (task->>'due_offset_minutes')::int),
         nullif(task->>'instructions','')
  from jsonb_array_elements(follow_up_tasks) task;

  insert into public.member_notifications(user_id,notification_type,title,body,link_url,source_type,source_id)
  select recipient,'scheduling_booking_confirmed',booking.purpose_title || ' confirmed',
         'Your call is scheduled for ' || to_char(booking.starts_at at time zone booking.time_zone,'Mon FMDD, YYYY at FMHH12:MI AM')
         || ' (' || booking.time_zone || ').',
         case
           when recipient = booking.host_user_id then '/portal/#calendar'
           when recipient = booking.advocate_user_id then '/portal/scheduling.html'
           else '/member/'
         end,
         'scheduling_booking',booking.id
  from (select distinct recipient from unnest(array[booking.advocate_user_id,booking.host_user_id,client_user]) recipient
        where recipient is not null) confirmed;

  insert into private.scheduling_reminders(booking_id,user_id,due_at)
  select distinct booking.id,recipient,booking.starts_at - make_interval(mins => (reminder->>'minutes_before')::int)
  from jsonb_array_elements(reminders) reminder
  cross join unnest(array[booking.advocate_user_id,booking.host_user_id,client_user]) recipient
  where recipient is not null and booking.starts_at - make_interval(mins => (reminder->>'minutes_before')::int) > statement_timestamp();

end;
$$;

create function private.scheduling_notify_request(booking public.scheduling_bookings,p_event text)
returns void language sql set search_path = '' as $$
  insert into public.member_notifications(user_id,notification_type,title,body,link_url,source_type,source_id)
  select
    case when p_event = 'scheduling_booking_request' then booking.host_user_id else booking.advocate_user_id end,
    p_event,
    case p_event when 'scheduling_booking_request' then 'New booking request'
      when 'scheduling_booking_declined' then 'Booking request declined'
      else 'Booking request expired' end,
    case when p_event = 'scheduling_booking_request'
      then 'Review your pending ' || booking.purpose_title || ' request.'
      else 'Pick an available time in the host''s open blocks.' end,
    case when p_event = 'scheduling_booking_request' then '/portal/#calendar'
      when exists (select 1 from public.staff_access s where s.user_id = booking.advocate_user_id
        and s.status = 'active' and s.onboarding_status = 'complete') then '/portal/?open=1#calendar'
      else '/portal/scheduling.html?open=1' end,
    'scheduling_booking_request',booking.id
  on conflict (user_id,notification_type,source_type,source_id) where source_id is not null do nothing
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

create function private.scheduling_list_requests()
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
        'can_decide',b.host_user_id = actor and private.scheduling_active_host(actor)
          and b.status = 'requested' and b.request_expires_at > statement_timestamp()
      ) as item
      from public.scheduling_bookings b
      left join public.scheduling_advocates a on a.user_id = b.advocate_user_id
      left join public.staff_access s on s.user_id = b.advocate_user_id
      where b.request_expires_at is not null and actor in (b.host_user_id,b.advocate_user_id)
      order by pending desc,b.starts_at desc,b.id
      limit 100
    ) requests
  );
end;
$$;

-- Releasing the held reservation and writing the booker's notice are one transaction.
create function private.scheduling_decline_request(p_request_id uuid,p_expired boolean)
returns boolean language plpgsql set search_path = '' as $$
declare
  booking public.scheduling_bookings;
begin
  update public.scheduling_bookings b
  set status = case when p_expired then 'auto_declined' else 'declined' end,updated_at = clock_timestamp()
  where b.id = p_request_id and b.status = 'requested' and b.request_expires_at is not null
  returning b.* into booking;
  if not found then return false; end if;
  delete from private.scheduling_request_payloads where booking_id = booking.id;
  perform private.scheduling_notify_request(booking,
    case when p_expired then 'scheduling_booking_auto_declined' else 'scheduling_booking_declined' end);
  return true;
end;
$$;

create function private.scheduling_expire_requests()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  due_id uuid;
  expired_count integer := 0;
begin
  for due_id in
    select b.id from public.scheduling_bookings b
    where b.status = 'requested' and b.request_expires_at <= statement_timestamp()
    order by b.request_expires_at,b.id limit 500 for update skip locked
  loop
    if private.scheduling_decline_request(due_id,true) then expired_count := expired_count + 1; end if;
  end loop;
  return expired_count;
end;
$$;

create function private.scheduling_decide_request(p_request_id uuid,p_approve boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.scheduling_actor();
  booking public.scheduling_bookings;
  payload private.scheduling_request_payloads;
  host_type text;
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

  select h.host_type into host_type from public.scheduling_hosts h where h.user_id = actor;
  if not (host_type = 'coach' and exists (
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

  select * into strict payload from private.scheduling_request_payloads p where p.booking_id = booking.id;
  if booking.request_expires_at <= clock_timestamp() or booking.occupied_start < clock_timestamp() then
    perform private.scheduling_decline_request(booking.id,true);
    return jsonb_build_object('id',booking.id,'status','auto_declined');
  end if;
  update public.scheduling_bookings b set status = 'scheduled',updated_at = clock_timestamp(),
    location = payload.location,meeting_url = payload.meeting_url
  where b.id = booking.id returning b.* into booking;
  perform private.scheduling_confirm_booking(booking,payload.client_user_id,payload.required_participants,
    payload.follow_up_tasks,payload.reminders);
  delete from private.scheduling_request_payloads where booking_id = booking.id;
  return jsonb_build_object('id',booking.id,'status',booking.status);
end;
$$;

create function public.rva_scheduling_list_requests()
returns jsonb language sql stable set search_path = '' as $$
  select private.scheduling_list_requests()
$$;

create function public.rva_scheduling_decide_request(p_request_id uuid,p_approve boolean)
returns jsonb language sql set search_path = '' as $$
  select private.scheduling_decide_request(p_request_id,p_approve)
$$;

create function public.rva_scheduling_list_bookers()
returns jsonb language sql stable set search_path = '' as $$
  select private.scheduling_list_bookers()
$$;

create function public.rva_scheduling_set_booker(p_booker_user_id uuid,p_enabled boolean)
returns boolean language sql set search_path = '' as $$
  select private.scheduling_set_booker(p_booker_user_id,p_enabled)
$$;

-- Existing notification policies allow staff reads. Request notices are recipient-only.
create policy scheduling_request_notifications_recipient on public.member_notifications as restrictive
  for select to authenticated using (
    source_type is distinct from 'scheduling_booking_request' or user_id = (select auth.uid())
  );

-- The baseline queue records a blocked delivery even when a device has no token.
-- This keeps its website notification and the booking request independent of device enrollment.
alter table public.push_delivery_jobs alter column push_token drop not null;
alter table public.push_delivery_jobs add constraint push_delivery_jobs_token_or_blocked
  check (push_token is not null or (status = 'blocked' and block_reason is not null
    and block_reason in ('device_push_disabled','missing_push_token')));

-- Local fixtures can run expiry directly. Poll frequently on managed databases
-- to avoid leaving an overdue request or its reservation visible for another minute.
do $schedule$
begin
  if to_regclass('cron.job') is not null then
    perform cron.schedule('rva-d10-expire-booking-requests','5 seconds','select private.scheduling_expire_requests()');
  end if;
end;
$schedule$;

create or replace function private.scheduling_calendar(p_from timestamptz, p_until timestamptz)
returns table (
  item_type text, item_id uuid, person_name text, appointment_type text, purpose_title text,
  status text, scheduled_start timestamptz, scheduled_end timestamptz, time_zone text,
  format text, location_url text, staff_user_id uuid, staff_name text, can_manage boolean
)
language plpgsql stable security definer set search_path = pg_catalog
as $$
begin
  if private.scheduling_actor() is null then
    raise exception using errcode = '42501', message = 'Sign in to see appointments.';
  end if;
  if p_from is null or p_until is null or p_until <= p_from or p_until > p_from + interval '91 days' then
    raise exception using errcode = '22023', message = 'Choose a valid calendar date range.';
  end if;
  return query
    select 'scheduling_booking'::text, b.id, b.client_name, b.purpose_id::text, b.purpose_title,
      b.status, b.starts_at, b.ends_at, b.time_zone,
      case when b.meeting_url is not null then 'online' when b.location is not null then 'in_person' end,
      b.meeting_url, b.host_user_id, b.host_name,
      coalesce(private.scheduling_calendar_manage(b.host_user_id), false)
    from public.scheduling_bookings b
    where b.starts_at >= p_from and b.starts_at < p_until and private.scheduling_can_see_booking(b.id)
      and (b.request_expires_at is null or b.status not in ('requested','declined','auto_declined'))
    order by b.starts_at, b.id;
end;
$$;

create or replace function private.scheduling_update_status(
  p_item_id uuid, p_expected_status text, p_status text, p_reason text
) returns uuid
language plpgsql volatile security definer set search_path = pg_catalog
as $$
declare
  updated_id uuid;
begin
  if private.scheduling_actor() is null then
    raise exception using errcode = '42501', message = 'Sign in to update an appointment.';
  end if;
  if p_expected_status is null or p_expected_status not in ('requested','scheduled')
    or p_status is null or p_status not in ('completed','no_show','cancelled')
    or length(p_reason) > 1000 then
    raise exception using errcode = '22023', message = 'Choose a valid appointment status and note.';
  end if;
  update public.scheduling_bookings b
    set status = p_status, status_note = nullif(btrim(p_reason),''), updated_at = now()
    where b.id = p_item_id and b.status = p_expected_status
      and (b.request_expires_at is null or b.status = 'scheduled')
      and private.scheduling_calendar_manage(b.host_user_id)
    returning b.id into updated_id;
  if updated_id is null then
    raise exception using errcode = '42501', message = 'Appointment changed or is unavailable.';
  end if;
  return updated_id;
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

-- Internal helpers are not API entry points. Invoke the authorized private routines through the public invoker RPCs.
revoke all on function private.scheduling_request_timeout(),private.scheduling_active_host(uuid),
  private.scheduling_coach_bookers(uuid),private.scheduling_booker_is_enabled(uuid,uuid),
  private.scheduling_can_book_purpose(text[]),
  private.scheduling_booker_is_eligible(public.scheduling_purposes,uuid,text),private.scheduling_host_bookers(uuid),
  private.scheduling_is_explicitly_closed(uuid,tstzrange),
  private.scheduling_slots_for_actor(public.scheduling_purposes,timestamptz,timestamptz,uuid,boolean),
  private.scheduling_confirm_booking(public.scheduling_bookings,uuid,text[],jsonb,jsonb),
  private.scheduling_notify_request(public.scheduling_bookings,text),private.scheduling_decline_request(uuid,boolean),
  private.scheduling_expire_requests()
  from public,anon,authenticated;

grant execute on function private.scheduling_expire_requests() to service_role;

revoke all on function private.scheduling_list_requests(),private.scheduling_decide_request(uuid,boolean),
  private.scheduling_list_bookers(),private.scheduling_set_booker(uuid,boolean),
  public.rva_scheduling_list_requests(),public.rva_scheduling_decide_request(uuid,boolean),
  public.rva_scheduling_list_bookers(),public.rva_scheduling_set_booker(uuid,boolean) from public,anon,authenticated;

grant execute on function private.scheduling_list_requests(),private.scheduling_decide_request(uuid,boolean),
  private.scheduling_list_bookers(),private.scheduling_set_booker(uuid,boolean),
  public.rva_scheduling_list_requests(),public.rva_scheduling_decide_request(uuid,boolean),
  public.rva_scheduling_list_bookers(),public.rva_scheduling_set_booker(uuid,boolean) to authenticated;

commit;
