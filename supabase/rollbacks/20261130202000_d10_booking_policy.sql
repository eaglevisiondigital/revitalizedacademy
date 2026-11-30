-- Revert the D10 frontend before running this rollback. The Round 12 scheduler remains installed.
-- Resolve outstanding D10 requests or purpose role changes through the scheduler before retrying a blocked rollback.
begin;

lock table public.scheduling_purposes, public.scheduling_bookings, private.scheduling_request_payloads,
  private.scheduling_booking_policy, private.scheduling_booker_preferences,
  public.member_notifications, public.notification_delivery_jobs, public.push_delivery_jobs
  in access exclusive mode;

do $guard$
begin
  if exists (select 1 from private.scheduling_request_payloads)
     or exists (select 1 from public.scheduling_bookings
       where status = 'requested' and request_expires_at is not null) then
    raise exception 'D10_ROLLBACK_PENDING_REQUESTS: Resolve outstanding D10 requests before rollback.';
  end if;
  if exists (select 1 from public.scheduling_purposes where 'client' = any(bookable_by)) then
    raise exception 'D10_ROLLBACK_CLIENT_PURPOSES: Review call purposes that allow clients to book before rollback.';
  end if;
end;
$guard$;

do $unschedule$
begin
  if to_regclass('cron.job') is not null then
    if exists (
      select 1 from cron.job where jobname = 'rva-d10-expire-booking-requests'
        and command = 'select private.scheduling_expire_requests()'
    ) then
      perform cron.unschedule('rva-d10-expire-booking-requests');
    end if;
  end if;
end;
$unschedule$;

-- The private archive retains D10 history and configuration. Push tokens are excluded.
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
begin
  insert into private.scheduling_rollback_archive(archive_id,source,record)
  select batch,'d10:booking_policy',to_jsonb(p) from private.scheduling_booking_policy p
  union all
  select batch,'d10:booker_preferences',to_jsonb(p) from private.scheduling_booker_preferences p
  union all
  select batch,'d10:terminal_request',to_jsonb(b) from public.scheduling_bookings b
  where b.status in ('declined','auto_declined')
  union all
  select batch,'d10:kept_booking_metadata',jsonb_build_object('id',b.id,
    'request_expires_at',b.request_expires_at,'open_window_start',b.open_window_start)
  from public.scheduling_bookings b where b.status not in ('declined','auto_declined')
    and (b.request_expires_at is not null or b.open_window_start is not null)
  union all
  select batch,'d10:request_notification',to_jsonb(n) from public.member_notifications n
  where n.source_type = 'scheduling_booking_request'
  union all
  select batch,'d10:request_delivery_job',to_jsonb(d) from public.notification_delivery_jobs d
  join public.member_notifications n on n.id = d.notification_id
  where n.source_type = 'scheduling_booking_request'
  union all
  select batch,'d10:request_or_tokenless_push_job',to_jsonb(d) - 'push_token'
  from public.push_delivery_jobs d join public.member_notifications n on n.id = d.notification_id
  where n.source_type = 'scheduling_booking_request' or d.push_token is null;
end;
$archive$;

-- Round 12 has no terminal request statuses. Archived requests are removed from the live scheduler.
-- Confirmed bookings, reservations, calendar entries, participants, and follow-up tasks remain.
delete from public.member_notifications where source_type = 'scheduling_booking_request';
delete from public.scheduling_bookings where status in ('declined','auto_declined');
delete from public.push_delivery_jobs where push_token is null;

drop policy scheduling_request_notifications_recipient on public.member_notifications;
alter table public.push_delivery_jobs
  drop constraint push_delivery_jobs_token_or_blocked,
  alter column push_token set not null;

-- Restore the prior function bodies and preserve their existing grants.

create or replace function private.scheduling_hosts_for(purpose public.scheduling_purposes, selected_host uuid)
returns table(user_id uuid, display_name text, host_type text, time_zone text)
language sql stable security definer set search_path = '' as $$
  select h.user_id,coalesce(nullif(btrim(s.display_name),''),'Scheduling host'),h.host_type,h.time_zone
  from public.scheduling_hosts h join public.staff_access s using (user_id)
  where h.active and s.status = 'active' and s.onboarding_status = 'complete'
    and (selected_host is null or h.user_id = selected_host)
    and case when cardinality(purpose.eligible_host_ids) = 0 then h.host_type = 'founder'
             else h.user_id = any(purpose.eligible_host_ids) end
$$;

create or replace function private.scheduling_under_daily_limit(
  purpose public.scheduling_purposes, host_id uuid, slot_at timestamptz, host_zone text
)
returns boolean language sql stable security definer set search_path = '' as $$
  select purpose.max_bookings_per_host_per_day is null or (
    select count(*) < purpose.max_bookings_per_host_per_day
    from public.scheduling_bookings b
    where b.host_user_id = host_id and b.purpose_id = purpose.id and b.status <> 'cancelled'
      and b.starts_at >= ((slot_at at time zone host_zone)::date::timestamp at time zone host_zone)
      and b.starts_at < (((slot_at at time zone host_zone)::date + 1)::timestamp at time zone host_zone)
  )
$$;

create or replace function private.scheduling_slots(
  purpose public.scheduling_purposes, range_start timestamptz, range_end timestamptz, selected_host uuid
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  before_slot interval := make_interval(mins => purpose.buffer_before_minutes);
  after_slot interval := make_interval(mins => purpose.buffer_after_minutes);
  duration interval := make_interval(mins => purpose.duration_minutes);
  earliest timestamptz := greatest(range_start,statement_timestamp() + make_interval(mins => purpose.minimum_notice_minutes));
  latest timestamptz := least(range_end,statement_timestamp() + make_interval(days => purpose.booking_horizon_days));
  result jsonb;
begin
  if range_start is null or range_end is null or range_end <= range_start
     or range_end - range_start > interval '62 days' or not isfinite(range_start) or not isfinite(range_end) then
    raise exception 'INVALID_BOOKING_RANGE' using errcode = '22023';
  end if;
  if latest <= earliest then
    return '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(to_jsonb(slots) order by starts_at,host_name,host_user_id),'[]'::jsonb)
  into result
  from (
    select h.user_id host_user_id,h.display_name host_name,slot.at starts_at,slot.at + duration ends_at,h.time_zone
    from private.scheduling_hosts_for(purpose,selected_host) h
    cross join lateral unnest(private.scheduling_open_windows(h.user_id,earliest - before_slot,latest + after_slot)) w(opened)
    cross join lateral (
      select lower(w.opened) + before_slot as first_slot,upper(w.opened) - duration - after_slot as last_slot
    ) window_limits
    cross join lateral generate_series(
      window_limits.first_slot + greatest(0,ceil(extract(epoch from (earliest - window_limits.first_slot)) / 900)) * interval '15 minutes',
      least(latest - duration,window_limits.last_slot),
      interval '15 minutes'
    ) slot(at)
    where not exists (
      select 1 from private.scheduling_host_reservations r where r.host_user_id = h.user_id
        and r.occupied && tstzrange(slot.at - before_slot,slot.at + duration + after_slot,'[)')
    )
    and private.scheduling_under_daily_limit(purpose,h.user_id,slot.at,h.time_zone)
  ) slots;
  return result;
end;
$$;

create or replace function private.scheduling_access()
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('advocate',private.scheduling_is_advocate(),'configure',private.scheduling_can_configure())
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
      'location',p.location,'preparation_questions',p.preparation_questions,
      'hosts',(select coalesce(jsonb_agg(to_jsonb(h) order by h.display_name,h.user_id),'[]'::jsonb)
               from private.scheduling_hosts_for(p,null) h)
    ) order by p.title),'[]'::jsonb)
    from public.scheduling_purposes p where p.active and private.scheduling_can_book_as(p.bookable_by)
  );
end;
$$;

create or replace function private.scheduling_list_slots(
  p_purpose_id uuid, p_range_start timestamptz, p_range_end timestamptz, p_host_user_id uuid
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  purpose public.scheduling_purposes;
begin
  select * into purpose from public.scheduling_purposes p
  where p.id = p_purpose_id and p.active and private.scheduling_can_book_as(p.bookable_by);
  if not found then
    raise exception 'PURPOSE_UNAVAILABLE' using errcode = '42501';
  end if;
  return private.scheduling_slots(purpose,p_range_start,p_range_end,p_host_user_id);
end;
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
  constraint_name text;
begin
  -- Lock the purpose, then the host, in the same order as configuration changes.
  perform pg_advisory_xact_lock_shared(127941,hashtext(p_purpose_id::text));
  perform pg_advisory_xact_lock(127942,hashtext(p_host_user_id::text));

  select * into purpose from public.scheduling_purposes p
  where p.id = p_purpose_id and p.active and private.scheduling_can_book_as(p.bookable_by);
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
  booking_end := p_starts_at + make_interval(mins => purpose.duration_minutes);
  busy_start := p_starts_at - make_interval(mins => purpose.buffer_before_minutes);
  busy_end := booking_end + make_interval(mins => purpose.buffer_after_minutes);
  if booking_end > statement_timestamp() + make_interval(days => purpose.booking_horizon_days) then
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
  if not exists (
    select 1
    from unnest(private.scheduling_open_windows(host.user_id,busy_start,busy_end)) w(opened)
    where w.opened @> tstzrange(busy_start,busy_end,'[)')
      and mod(extract(epoch from (busy_start - lower(w.opened))),900) = 0
  ) then
    raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
  end if;

  -- A client account is linked only when the signed-in booker already owns a verified referral.
  select ca.user_id into client_user
  from public.referral_profiles rp
  join public.referrals ref on ref.referrer_contact_id = rp.contact_id
  join public.contacts c on c.id = ref.referred_contact_id
  join public.client_access ca on ca.contact_id = c.id
  join auth.users u on u.id = ca.user_id
  where rp.user_id = actor and rp.status = 'active' and ca.status = 'active' and lower(c.email) = client_address
    and lower(u.email) = client_address and u.email_confirmed_at is not null
  order by ca.user_id limit 1;

  insert into public.scheduling_bookings(
    purpose_id,purpose_title,host_user_id,host_name,advocate_user_id,starts_at,ends_at,occupied_start,occupied_end,
    time_zone,client_name,client_email,location,meeting_url,notes,answers
  ) values (
    purpose.id,purpose.title,host.user_id,host.display_name,actor,p_starts_at,booking_end,busy_start,busy_end,
    host.time_zone,client_display_name,client_address,purpose.location,purpose.meeting_url,booking_notes,booking_answers
  ) returning * into booking;

  insert into public.scheduling_booking_participants(booking_id,participant_role,user_id,display_name,email)
  values (booking.id,'host',host.user_id,host.display_name,null),
         (booking.id,'client',client_user,client_display_name,client_address);
  if 'advocate' = any(purpose.required_participants) then
    insert into public.scheduling_booking_participants(booking_id,participant_role,user_id,display_name)
    values (booking.id,'advocate',actor,coalesce(
      (select a.display_name from public.scheduling_advocates a where a.user_id = actor),
      (select s.display_name from public.staff_access s where s.user_id = actor),
      'Health Advocate'
    ));
  end if;

  insert into public.scheduling_booking_tasks(booking_id,assigned_to,title,due_at,instructions)
  select booking.id,
         case when task->>'assignee_role' = 'host' then host.user_id else actor end,
         task->>'title',booking.ends_at + make_interval(mins => (task->>'due_offset_minutes')::int),
         nullif(task->>'instructions','')
  from jsonb_array_elements(purpose.follow_up_tasks) task;

  insert into public.member_notifications(user_id,notification_type,title,body,link_url,source_type,source_id)
  select recipient,'scheduling_booking_confirmed',purpose.title || ' confirmed',
         'Your call is scheduled for ' || to_char(booking.starts_at at time zone booking.time_zone,'Mon FMDD, YYYY at FMHH12:MI AM')
         || ' (' || booking.time_zone || ').',
         case
           when recipient = host.user_id then '/portal/#calendar'
           when recipient = actor then '/portal/scheduling.html'
           else '/member/'
         end,
         'scheduling_booking',booking.id
  from (select distinct recipient from unnest(array[actor,host.user_id,client_user]) recipient
        where recipient is not null) confirmed;

  insert into private.scheduling_reminders(booking_id,user_id,due_at)
  select distinct booking.id,recipient,booking.starts_at - make_interval(mins => (reminder->>'minutes_before')::int)
  from jsonb_array_elements(purpose.reminders) reminder
  cross join unnest(array[actor,host.user_id,client_user]) recipient
  where recipient is not null and booking.starts_at - make_interval(mins => (reminder->>'minutes_before')::int) > statement_timestamp();

  return jsonb_build_object(
    'id',booking.id,'host_user_id',booking.host_user_id,'host_name',booking.host_name,
    'starts_at',booking.starts_at,'ends_at',booking.ends_at,'status',booking.status,
    'location',booking.location,'meeting_url',booking.meeting_url
  );
exception when exclusion_violation then
  get stacked diagnostics constraint_name = CONSTRAINT_NAME;
  if constraint_name = 'scheduling_host_no_overlap' then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
  end if;
  raise;
end;
$$;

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
      coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Unnamed client') person_name,r.occupied
    from private.scheduling_host_reservations r
      join public.journey_appointments j on r.source = 'journey_appointments' and r.source_id = j.id
      join public.contacts c on j.contact_id = c.id
    where r.host_user_id = host_id and j.scheduled_start >= statement_timestamp()
    union all
    select k.id,k.scheduled_start,k.scheduled_end,'coaching_session',
      coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Unnamed client'),r.occupied
    from private.scheduling_host_reservations r
      join public.coaching_sessions k on r.source = 'coaching_sessions' and r.source_id = k.id
      join public.contacts c on k.contact_id = c.id
    where r.host_user_id = host_id and k.scheduled_start >= statement_timestamp()
    union all
    select b.id,b.starts_at,b.ends_at,b.purpose_title,b.client_name,r.occupied
    from private.scheduling_host_reservations r
      join public.scheduling_bookings b on r.source = 'scheduling_bookings' and r.source_id = b.id
    where r.host_user_id = host_id and b.starts_at >= statement_timestamp()
  )
  select coalesce(jsonb_agg(to_jsonb(u) - 'occupied' order by u.scheduled_start,u.id),'[]')
  from upcoming u where not (private.scheduling_open_windows(host_id,lower(u.occupied),upper(u.occupied)) @> u.occupied)
$$;


drop function public.rva_scheduling_list_requests();
drop function public.rva_scheduling_decide_request(uuid,boolean);
drop function public.rva_scheduling_list_bookers();
drop function public.rva_scheduling_set_booker(uuid,boolean);

drop function private.scheduling_list_requests();
drop function private.scheduling_decide_request(uuid,boolean);
drop function private.scheduling_expire_requests();
drop function private.scheduling_decline_request(uuid,boolean);
drop function private.scheduling_list_bookers();
drop function private.scheduling_set_booker(uuid,boolean);
drop function private.scheduling_confirm_booking(public.scheduling_bookings,uuid,text[],jsonb,jsonb);
drop function private.scheduling_notify_request(public.scheduling_bookings,text);
drop function private.scheduling_slots_for_actor(public.scheduling_purposes,timestamptz,timestamptz,uuid,boolean);
drop function private.scheduling_is_explicitly_closed(uuid,tstzrange);
drop function private.scheduling_booker_is_eligible(public.scheduling_purposes,uuid,text);
drop function private.scheduling_can_book_purpose(text[]);
drop function private.scheduling_host_bookers(uuid);
drop function private.scheduling_coach_bookers(uuid);
drop function private.scheduling_booker_is_enabled(uuid,uuid);
drop function private.scheduling_active_host(uuid);
drop function private.scheduling_request_timeout();

drop table private.scheduling_request_payloads;
drop table private.scheduling_booker_preferences;
drop table private.scheduling_booking_policy;
drop index public.scheduling_bookings_due_requests;
alter table public.scheduling_bookings
  drop constraint scheduling_bookings_status_check,
  add constraint scheduling_bookings_status_check
    check (status in ('requested','scheduled','completed','no_show','cancelled')),
  drop column request_expires_at,
  drop column open_window_start;

alter table public.scheduling_purposes
  drop constraint scheduling_purposes_bookable_by_check,
  add constraint scheduling_purposes_bookable_by_check check (
    cardinality(bookable_by) > 0 and bookable_by <@ array['advocate','founder','admin','coach']::text[]
  );

commit;
