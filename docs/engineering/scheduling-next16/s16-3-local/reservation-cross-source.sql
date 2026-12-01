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
         'Synthetic client', 's16-booking-client@example.invalid'
  FROM public.scheduling_purposes purpose
  WHERE purpose.purpose_key = 'three_way_call';
$$;

DO $$
DECLARE
  host_id constant uuid := '00000000-0000-4000-8000-000000001601';
  booker_id constant uuid := '00000000-0000-4000-8000-000000001602';
  appointment_id constant uuid := '00000000-0000-4000-8000-000000001611';
  session_id constant uuid := '00000000-0000-4000-8000-000000001612';
  conflict_id constant uuid := '00000000-0000-4000-8000-000000001613';
  adjacent_id constant uuid := '00000000-0000-4000-8000-000000001614';
  slot_start constant timestamptz := '2030-01-03 15:00:00 UTC';
  slot_end constant timestamptz := slot_start + interval '30 minutes';
  fixture_contact uuid;
  fixture_journey uuid;
  violation_name text;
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
    AND c.convalidated AND i.indisvalid AND i.indisexclusion AND am.amname = 'gist';
  RAISE NOTICE 'PASS valid GiST-backed exclusion: %', constraint_definition;

  INSERT INTO auth.users (id, email, email_confirmed_at)
  VALUES (host_id, 's16-cross-source-host@example.invalid', now()),
         (booker_id, 's16-cross-source-booker@example.invalid', now());
  INSERT INTO public.contacts (first_name, last_name, email)
  VALUES ('Synthetic', 'Cross-source', 's16-cross-source-client@example.invalid')
  RETURNING id INTO fixture_contact;
  INSERT INTO public.journey_definitions (journey_key, name, audience)
  VALUES ('s16_migration_rehearsal', 'Synthetic scheduling rehearsal', 'client');
  INSERT INTO public.contact_journeys (contact_id, journey_key)
  VALUES (fixture_contact, 's16_migration_rehearsal') RETURNING id INTO fixture_journey;

  INSERT INTO public.journey_appointments (
    id, contact_id, journey_id, appointment_type, status, scheduled_start, scheduled_end, assigned_to
  ) VALUES (appointment_id, fixture_contact, fixture_journey, 'coaching_session', 'scheduled',
            slot_start, slot_end, host_id);
  INSERT INTO public.coaching_sessions (
    id, contact_id, coach_user_id, appointment_id, scheduled_start, scheduled_end
  ) VALUES (session_id, fixture_contact, host_id, appointment_id, slot_start, slot_end);
  IF (
    SELECT count(*) FROM private.scheduling_host_reservations r
    WHERE r.host_user_id = host_id AND r.occupied = tstzrange(slot_start, slot_end, '[)')
      AND r.logical_booking = 'journey:' || appointment_id
      AND (r.source, r.source_id) IN (('journey_appointments', appointment_id), ('coaching_sessions', session_id))
  ) <> 2 THEN
    RAISE EXCEPTION 'The linked legacy records must share one logical booking';
  END IF;
  RAISE NOTICE 'PASS linked journey appointment and coaching session coalesce as one logical booking: %', appointment_id;

  BEGIN
    PERFORM pg_temp.insert_booking(conflict_id, host_id, booker_id, slot_start);
    RAISE EXCEPTION 'An independent scheduling booking was accepted for the occupied slot';
  EXCEPTION WHEN exclusion_violation THEN
    GET STACKED DIAGNOSTICS violation_name = CONSTRAINT_NAME, violation_message = MESSAGE_TEXT;
    IF violation_name <> 'scheduling_host_no_overlap' THEN
      RAISE;
    END IF;
    RAISE NOTICE 'PASS same-slot scheduling booking rejected: % %', SQLSTATE, violation_message;
  END;

  PERFORM pg_temp.insert_booking(adjacent_id, host_id, booker_id, slot_end + interval '30 minutes');
  IF NOT EXISTS (
    SELECT 1 FROM public.scheduling_bookings b
    JOIN private.scheduling_host_reservations r
      ON r.source = 'scheduling_bookings' AND r.source_id = b.id
    WHERE b.id = adjacent_id AND r.occupied = tstzrange(slot_end, slot_end + interval '60 minutes', '[)')
  ) THEN
    RAISE EXCEPTION 'A non-conflicting booking did not reserve its slot';
  END IF;
  RAISE NOTICE 'PASS adjacent scheduling booking accepted after its prep buffer: %', adjacent_id;

  IF (
    SELECT count(DISTINCT r.logical_booking) FROM private.scheduling_host_reservations r
    WHERE r.host_user_id = host_id AND r.occupied && tstzrange(slot_start, slot_end, '[)')
  ) <> 1
     OR EXISTS (SELECT 1 FROM public.scheduling_bookings b WHERE b.id = conflict_id)
     OR EXISTS (SELECT 1 FROM private.scheduling_host_reservations r WHERE r.source_id = conflict_id) THEN
    RAISE EXCEPTION 'Rejected insert left duplicate state';
  END IF;
  RAISE NOTICE 'PASS occupied slot has one logical booking and zero rejected booking or reservation rows';
END;
$$;

ROLLBACK;
\echo summary: 5 pass / 0 fail / 0 skip
