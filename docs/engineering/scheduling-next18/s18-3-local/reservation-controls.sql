BEGIN;

INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES ('00000000-0000-4000-8000-000000001801', 's18-host-one@example.invalid', now()),
       ('00000000-0000-4000-8000-000000001802', 's18-host-two@example.invalid', now()),
       ('00000000-0000-4000-8000-000000001803', 's18-booker@example.invalid', now());

CREATE FUNCTION pg_temp.insert_booking(
  booking_id uuid, host_id uuid, slot_start timestamptz, booking_status text
)
RETURNS uuid LANGUAGE sql AS $$
  INSERT INTO public.scheduling_bookings (
    id, purpose_id, purpose_title, host_user_id, host_name, advocate_user_id,
    starts_at, ends_at, occupied_start, occupied_end, time_zone, status,
    client_name, client_email, request_expires_at
  )
  SELECT booking_id, purpose.id, purpose.title,
         host_id, 'Synthetic host', '00000000-0000-4000-8000-000000001803',
         slot_start, slot_start + interval '30 minutes',
         slot_start - interval '30 minutes', slot_start + interval '30 minutes',
         'UTC', booking_status, 'Synthetic client', 's18-client@example.invalid',
         CASE WHEN booking_status = 'requested' THEN now() + interval '45 minutes' END
  FROM public.scheduling_purposes purpose
  WHERE purpose.purpose_key = 'three_way_call'
  RETURNING id;
$$;

DO $$
DECLARE
  first_host constant uuid := '00000000-0000-4000-8000-000000001801';
  other_host constant uuid := '00000000-0000-4000-8000-000000001802';
  pending constant uuid := '00000000-0000-4000-8000-000000001811';
  conflict constant uuid := '00000000-0000-4000-8000-000000001812';
  independent constant uuid := '00000000-0000-4000-8000-000000001813';
  adjacent constant uuid := '00000000-0000-4000-8000-000000001814';
  slot_start constant timestamptz := '2030-01-03 15:00:00 UTC';
  index_definition text;
  rejected_constraint text;
  rejection_state text;
  pending_rows bigint;
  host_slot_reservations bigint;
  rejected_booking_rows bigint;
  rejected_reservation_rows bigint;
  independent_rows bigint;
  adjacent_rows bigint;
BEGIN
  SELECT pg_get_constraintdef(c.oid) INTO STRICT index_definition
  FROM pg_constraint c
  JOIN pg_index i ON i.indexrelid = c.conindid
  JOIN pg_class relation ON relation.oid = i.indexrelid
  JOIN pg_am ON pg_am.oid = relation.relam
  WHERE c.conrelid = 'private.scheduling_host_reservations'::regclass
    AND c.conname = 'scheduling_host_no_overlap' AND c.contype = 'x'
    AND c.convalidated AND i.indisvalid AND i.indisexclusion AND pg_am.amname = 'gist';
  RAISE NOTICE 'PASS validated GiST exclusion %', index_definition;

  IF pg_temp.insert_booking(pending, first_host, slot_start, 'requested') IS DISTINCT FROM pending THEN
    RAISE EXCEPTION 'Could not insert the controlled pending request';
  END IF;
  BEGIN
    PERFORM pg_temp.insert_booking(conflict, first_host, slot_start, 'scheduled');
    RAISE EXCEPTION 'Same-host same-slot attempt was not rejected';
  EXCEPTION WHEN exclusion_violation THEN
    GET STACKED DIAGNOSTICS rejected_constraint = CONSTRAINT_NAME, rejection_state = RETURNED_SQLSTATE;
    IF rejected_constraint IS DISTINCT FROM 'scheduling_host_no_overlap' THEN
      RAISE;
    END IF;
    RAISE NOTICE 'PASS same-host same-slot insert rejected by % with SQLSTATE %', rejected_constraint, rejection_state;
  END;

  IF pg_temp.insert_booking(independent, other_host, slot_start, 'scheduled') IS DISTINCT FROM independent THEN
    RAISE EXCEPTION 'Different host same-slot control was not inserted';
  END IF;
  RAISE NOTICE 'PASS different host at the exact instant was accepted (%)', independent;
  IF pg_temp.insert_booking(adjacent, first_host, slot_start + interval '60 minutes', 'scheduled') IS DISTINCT FROM adjacent THEN
    RAISE EXCEPTION 'Adjacent same-host control was not inserted';
  END IF;
  RAISE NOTICE 'PASS same host at the occupied range boundary was accepted (%)', adjacent;

  SELECT
    (SELECT count(*) FROM public.scheduling_bookings WHERE id = pending AND status = 'requested'),
    (SELECT count(*) FROM private.scheduling_host_reservations
      WHERE host_user_id = first_host
        AND occupied && tstzrange(slot_start - interval '30 minutes',
                                  slot_start + interval '30 minutes', '[)')),
    (SELECT count(*) FROM public.scheduling_bookings WHERE id = conflict),
    (SELECT count(*) FROM private.scheduling_host_reservations WHERE source_id = conflict),
    (SELECT count(*) FROM private.scheduling_host_reservations WHERE source_id = independent),
    (SELECT count(*) FROM private.scheduling_host_reservations WHERE source_id = adjacent)
  INTO pending_rows, host_slot_reservations, rejected_booking_rows, rejected_reservation_rows,
       independent_rows, adjacent_rows;
  IF row(pending_rows, host_slot_reservations, rejected_booking_rows, rejected_reservation_rows,
         independent_rows, adjacent_rows) IS DISTINCT FROM row(1::bigint, 1::bigint, 0::bigint, 0::bigint,
                                                            1::bigint, 1::bigint) THEN
    RAISE EXCEPTION 'Unexpected booking/reservation controls: %|%|%|%|%|%',
      pending_rows, host_slot_reservations, rejected_booking_rows, rejected_reservation_rows,
      independent_rows, adjacent_rows;
  END IF;
  RAISE NOTICE 'PASS pending|same-host slot reservations|rejected bookings|rejected reservations|other host reservations|adjacent reservations = %|%|%|%|%|%',
    pending_rows, host_slot_reservations, rejected_booking_rows, rejected_reservation_rows,
    independent_rows, adjacent_rows;
END $$;

ROLLBACK;
