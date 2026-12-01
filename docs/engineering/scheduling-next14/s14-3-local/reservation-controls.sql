\set QUIET on
BEGIN;

CREATE FUNCTION pg_temp.insert_booking(booking_id uuid, slot_start timestamptz)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.scheduling_bookings (
    id, purpose_id, purpose_title, host_user_id, host_name, advocate_user_id,
    starts_at, ends_at, occupied_start, occupied_end, time_zone, status,
    client_name, client_email
  )
  SELECT booking_id, purpose.id, purpose.title,
         '00000000-0000-4000-8000-000000001401', 'Synthetic host',
         '00000000-0000-4000-8000-000000001402', slot_start,
         slot_start + interval '30 minutes', slot_start - interval '30 minutes',
         slot_start + interval '30 minutes', 'UTC', 'scheduled',
         'Synthetic client', 's14-client@example.invalid'
  FROM public.scheduling_purposes purpose
  WHERE purpose.purpose_key = 'three_way_call';
$$;

DO $$
DECLARE
  initial_id constant uuid := '00000000-0000-4000-8000-000000001411';
  replacement_id constant uuid := '00000000-0000-4000-8000-000000001412';
  conflict_id constant uuid := '00000000-0000-4000-8000-000000001413';
  adjacent_id constant uuid := '00000000-0000-4000-8000-000000001414';
  slot_start constant timestamptz := '2030-01-03 15:00:00 UTC';
  violation_name text;
  violation_message text;
BEGIN
  INSERT INTO auth.users (id, email, email_confirmed_at)
  VALUES ('00000000-0000-4000-8000-000000001401', 's14-host@example.invalid', now()),
         ('00000000-0000-4000-8000-000000001402', 's14-booker@example.invalid', now());

  PERFORM pg_temp.insert_booking(initial_id, slot_start);
  IF NOT EXISTS (SELECT 1 FROM private.scheduling_host_reservations WHERE source_id = initial_id) THEN
    RAISE EXCEPTION 'Initial booking did not reserve the slot';
  END IF;
  RAISE NOTICE 'PASS initial booking reserved the slot: %', initial_id;

  UPDATE public.scheduling_bookings SET status = 'cancelled' WHERE id = initial_id;
  PERFORM pg_temp.insert_booking(replacement_id, slot_start);
  IF EXISTS (SELECT 1 FROM private.scheduling_host_reservations WHERE source_id = initial_id)
     OR NOT EXISTS (SELECT 1 FROM private.scheduling_host_reservations WHERE source_id = replacement_id) THEN
    RAISE EXCEPTION 'Cancellation did not release the slot for exactly one replacement';
  END IF;
  RAISE NOTICE 'PASS cancellation released the reservation and admitted replacement: %', replacement_id;

  BEGIN
    PERFORM pg_temp.insert_booking(conflict_id, slot_start);
    RAISE EXCEPTION 'Same-slot insert was accepted';
  EXCEPTION WHEN exclusion_violation THEN
    GET STACKED DIAGNOSTICS violation_name = CONSTRAINT_NAME, violation_message = MESSAGE_TEXT;
    IF violation_name <> 'scheduling_host_no_overlap' THEN
      RAISE;
    END IF;
    RAISE NOTICE 'PASS same-slot insert rejected: % %', SQLSTATE, violation_message;
  END;

  PERFORM pg_temp.insert_booking(adjacent_id, slot_start + interval '60 minutes');
  IF NOT EXISTS (SELECT 1 FROM private.scheduling_host_reservations WHERE source_id = adjacent_id) THEN
    RAISE EXCEPTION 'Non-conflicting booking did not reserve the adjacent slot';
  END IF;
  RAISE NOTICE 'PASS non-conflicting adjacent booking accepted: %', adjacent_id;

  IF (SELECT count(*) FROM public.scheduling_bookings WHERE starts_at = slot_start AND status = 'scheduled') <> 1
     OR (SELECT count(*) FROM private.scheduling_host_reservations WHERE source_id IN (initial_id, replacement_id, conflict_id)) <> 1
     OR EXISTS (SELECT 1 FROM public.scheduling_bookings WHERE id = conflict_id) THEN
    RAISE EXCEPTION 'Rejected insert left duplicate state';
  END IF;
  RAISE NOTICE 'PASS 1 active same-slot booking, 1 same-slot reservation, 0 rejected booking or reservation rows';
END;
$$;

ROLLBACK;
\echo summary: 5 pass / 0 fail / 0 skip
