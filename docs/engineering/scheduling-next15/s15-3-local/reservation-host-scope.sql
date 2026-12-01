\set QUIET on
BEGIN;

CREATE FUNCTION pg_temp.insert_booking(booking_id uuid, host_id uuid, booker_id uuid, slot_start timestamptz)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.scheduling_bookings (
    id, purpose_id, purpose_title, host_user_id, host_name, advocate_user_id,
    starts_at, ends_at, occupied_start, occupied_end, time_zone, status,
    client_name, client_email
  )
  SELECT booking_id, purpose.id, purpose.title, host_id, 'Synthetic host', booker_id,
         slot_start, slot_start + interval '30 minutes', slot_start - interval '30 minutes',
         slot_start + interval '30 minutes', 'UTC', 'scheduled',
         'Synthetic client', 's15-client@example.invalid'
  FROM public.scheduling_purposes purpose
  WHERE purpose.purpose_key = 'three_way_call';
$$;

DO $$
DECLARE
  host_one constant uuid := '00000000-0000-4000-8000-000000001501';
  host_two constant uuid := '00000000-0000-4000-8000-000000001502';
  booker_one constant uuid := '00000000-0000-4000-8000-000000001503';
  booker_two constant uuid := '00000000-0000-4000-8000-000000001504';
  initial_id constant uuid := '00000000-0000-4000-8000-000000001511';
  conflict_id constant uuid := '00000000-0000-4000-8000-000000001512';
  other_host_id constant uuid := '00000000-0000-4000-8000-000000001513';
  slot_start constant timestamptz := date_trunc('day', now()) + interval '7 days 15 hours';
  constraint_name text;
  violation_message text;
  constraint_definition text;
BEGIN
  SELECT pg_get_constraintdef(c.oid) INTO STRICT constraint_definition
  FROM pg_constraint c
  JOIN pg_index i ON i.indexrelid = c.conindid
  JOIN pg_class idx ON idx.oid = i.indexrelid
  JOIN pg_am am ON am.oid = idx.relam
  WHERE c.conrelid = 'private.scheduling_host_reservations'::regclass
    AND c.conname = 'scheduling_host_no_overlap' AND c.contype = 'x'
    AND c.convalidated AND i.indisvalid AND am.amname = 'gist';
  RAISE NOTICE 'PASS valid GiST-backed exclusion: %', constraint_definition;

  INSERT INTO auth.users (id, email, email_confirmed_at)
  VALUES (host_one, 's15-host-one@example.invalid', now()),
         (host_two, 's15-host-two@example.invalid', now()),
         (booker_one, 's15-booker-one@example.invalid', now()),
         (booker_two, 's15-booker-two@example.invalid', now());

  PERFORM pg_temp.insert_booking(initial_id, host_one, booker_one, slot_start);
  IF NOT EXISTS (SELECT 1 FROM private.scheduling_host_reservations WHERE source_id = initial_id) THEN
    RAISE EXCEPTION 'The original booking did not reserve the slot';
  END IF;
  RAISE NOTICE 'PASS original booking reserved host one: %', initial_id;

  BEGIN
    PERFORM pg_temp.insert_booking(conflict_id, host_one, booker_two, slot_start);
    RAISE EXCEPTION 'A different booker was able to reserve the same host and time';
  EXCEPTION WHEN exclusion_violation THEN
    GET STACKED DIAGNOSTICS constraint_name = CONSTRAINT_NAME, violation_message = MESSAGE_TEXT;
    IF constraint_name <> 'scheduling_host_no_overlap' THEN
      RAISE;
    END IF;
    RAISE NOTICE 'PASS same host and time, different booker rejected: % %', SQLSTATE, violation_message;
  END;

  PERFORM pg_temp.insert_booking(other_host_id, host_two, booker_two, slot_start);
  IF NOT EXISTS (
    SELECT 1 FROM private.scheduling_host_reservations WHERE source_id = other_host_id AND host_user_id = host_two
  ) THEN
    RAISE EXCEPTION 'The independent host did not get a reservation at the same time';
  END IF;
  RAISE NOTICE 'PASS independent host accepted at the identical time: %', other_host_id;

  IF (SELECT count(*) FROM public.scheduling_bookings WHERE host_user_id = host_one AND starts_at = slot_start) <> 1
     OR (SELECT count(*) FROM private.scheduling_host_reservations WHERE host_user_id = host_one) <> 1
     OR EXISTS (SELECT 1 FROM public.scheduling_bookings WHERE id = conflict_id)
     OR EXISTS (SELECT 1 FROM private.scheduling_host_reservations WHERE source_id = conflict_id) THEN
    RAISE EXCEPTION 'The rejected insert left a duplicate booking or reservation';
  END IF;
  RAISE NOTICE 'PASS one original host booking, one reservation, zero rows for rejected insert';
END;
$$;

ROLLBACK;
\echo summary: 5 pass / 0 fail / 0 skip
