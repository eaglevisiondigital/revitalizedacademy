begin;

-- Return a declined or expired request's booker to the same host and purpose.
-- The booking page resolves both identifiers through the signed-in catalog.
create or replace function private.scheduling_notify_request(booking public.scheduling_bookings,p_event text)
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
        and s.status = 'active' and s.onboarding_status = 'complete')
        then format('/portal/?open=1&purpose=%s&host=%s#calendar',booking.purpose_id,booking.host_user_id)
      else format('/portal/scheduling.html?open=1&purpose=%s&host=%s',booking.purpose_id,booking.host_user_id) end,
    'scheduling_booking_request',booking.id
  on conflict (user_id,notification_type,source_type,source_id) where source_id is not null do nothing
$$;

commit;
