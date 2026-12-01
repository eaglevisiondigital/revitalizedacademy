INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES ('00000000-0000-4000-8000-000000001701', 's17-owner@example.invalid', now()),
       ('00000000-0000-4000-8000-000000001702', 's17-pending-booker@example.invalid', now()),
       ('00000000-0000-4000-8000-000000001703', 's17-instant-booker@example.invalid', now());

CREATE SCHEMA local_s17;

CREATE FUNCTION local_s17.insert_booking(
  booking_id uuid, booker_id uuid, slot_start timestamptz, booking_status text
)
RETURNS uuid LANGUAGE sql AS $$
  INSERT INTO public.scheduling_bookings (
    id, purpose_id, purpose_title, host_user_id, host_name, advocate_user_id,
    starts_at, ends_at, occupied_start, occupied_end, time_zone, status,
    client_name, client_email, request_expires_at
  )
  SELECT booking_id, purpose.id, purpose.title,
         '00000000-0000-4000-8000-000000001701', 'Synthetic host', booker_id,
         slot_start, slot_start + interval '30 minutes',
         slot_start - interval '30 minutes', slot_start + interval '30 minutes',
         'UTC', booking_status, 'Synthetic client', 's17-client@example.invalid',
         CASE WHEN booking_status = 'requested' THEN now() + interval '45 minutes' END
  FROM public.scheduling_purposes purpose
  WHERE purpose.purpose_key = 'three_way_call'
  RETURNING id;
$$;
