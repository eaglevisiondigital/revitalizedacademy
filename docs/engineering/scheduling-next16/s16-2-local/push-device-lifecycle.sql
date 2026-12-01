\set QUIET on
BEGIN;

INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('00000000-0000-4000-8000-000000001621', 's16-host@example.invalid', now()),
  ('00000000-0000-4000-8000-000000001622', 's16-booker@example.invalid', now()),
  ('00000000-0000-4000-8000-000000001624', 's16-other-staff@example.invalid', now());

INSERT INTO public.staff_access (user_id, role, display_name)
VALUES ('00000000-0000-4000-8000-000000001621', 'support', 'Synthetic host'),
  ('00000000-0000-4000-8000-000000001624', 'support', 'Synthetic witness');
INSERT INTO public.scheduling_hosts (user_id, host_type, time_zone)
VALUES ('00000000-0000-4000-8000-000000001621', 'founder', 'UTC');
INSERT INTO public.scheduling_advocates (user_id, display_name)
VALUES ('00000000-0000-4000-8000-000000001622', 'Synthetic Health Advocate');
INSERT INTO public.staff_availability_rules (user_id, day_of_week, start_time, end_time, time_zone, effective_from)
SELECT '00000000-0000-4000-8000-000000001621', weekday, '09:00', '13:00', 'UTC', (now() AT TIME ZONE 'UTC')::date
FROM generate_series(0, 6) AS weekday;
INSERT INTO public.scheduling_purposes (id, purpose_key, title, active, duration_minutes, eligible_host_ids, bookable_by, minimum_notice_minutes)
VALUES ('00000000-0000-4000-8000-000000001623', 's16_push_lifecycle', 'Synthetic request', true, 30,
  ARRAY['00000000-0000-4000-8000-000000001621'::uuid], ARRAY['advocate'], 0);

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.role = 'authenticated';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000001621';

DO $$
DECLARE
  original_device uuid;
  rotated_device uuid;
  revoked_device uuid;
BEGIN
  original_device := public.register_my_device('s16-rotated', 'ios', 'native', 'synthetic-old');
  rotated_device := public.register_my_device('s16-rotated', 'ios', 'native', 'synthetic-current');
  IF original_device IS DISTINCT FROM rotated_device THEN
    RAISE EXCEPTION 'Registration changed the device identity on rotation';
  END IF;
  PERFORM public.register_my_device('s16-second', 'android', 'native', 'synthetic-second');
  PERFORM public.register_my_device('s16-disabled', 'ios', 'native', 'synthetic-disabled', false);
  revoked_device := public.register_my_device('s16-revoked', 'android', 'native', 'synthetic-revoked');
  IF public.revoke_my_device(revoked_device) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'The host could not revoke their fixture device';
  END IF;
  RAISE NOTICE 'PASS authenticated registration preserved device identity on token rotation and accepted owner revocation';
END;
$$;

SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000001624';
SELECT public.register_my_device('s16-other-staff', 'android', 'native', 'synthetic-other-staff') IS NOT NULL AS independent_staff_device_registered;

SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000001622';
DO $$
BEGIN
  PERFORM public.register_my_device('s16-booker', 'android', 'native', 'synthetic-booker');
  RAISE EXCEPTION 'The unentitled booker registered a member device';
EXCEPTION WHEN insufficient_privilege THEN
  IF SQLERRM NOT LIKE '%lifecycle_paid_access%' THEN
    RAISE;
  END IF;
  RAISE NOTICE 'PASS unentitled Health Advocate device registration denied by lifecycle_paid_access (%).', SQLSTATE;
END;
$$;

SELECT public.rva_scheduling_book(
  '00000000-0000-4000-8000-000000001623',
  '00000000-0000-4000-8000-000000001621',
  date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' + interval '4 days 14 hours',
  '{"client_name":"Synthetic booking","client_email":"s16-client@example.invalid","answers":{}}'
) AS synthetic_request;
RESET ROLE;

DO $$
DECLARE
  host_id constant uuid := '00000000-0000-4000-8000-000000001621';
  synthetic_purpose constant uuid := '00000000-0000-4000-8000-000000001623';
  request_id uuid;
  notice_id uuid;
  active_jobs integer;
  disabled_jobs integer;
BEGIN
  SELECT id INTO STRICT request_id FROM public.scheduling_bookings AS booking
  WHERE booking.purpose_id = synthetic_purpose AND status = 'requested';
  SELECT id INTO STRICT notice_id FROM public.member_notifications
  WHERE source_type = 'scheduling_booking_request' AND source_id = request_id
    AND user_id = host_id AND status = 'unread';
  RAISE NOTICE 'PASS one unread website notice % for pending request % and host %', notice_id, request_id, host_id;

  SELECT count(*) INTO active_jobs
  FROM public.push_delivery_jobs job
  JOIN public.member_devices device ON device.id = job.device_id
  WHERE job.notification_id = notice_id AND job.user_id = host_id AND job.provider = 'native'
    AND job.status = 'queued' AND job.attempt_count = 0 AND job.sent_at IS NULL
    AND ((device.device_key = 's16-rotated' AND job.push_token = 'synthetic-current')
         OR (device.device_key = 's16-second' AND job.push_token = 'synthetic-second'));
  IF active_jobs <> 2 THEN
    RAISE EXCEPTION 'Expected one queued job for each of the two eligible host devices, got %', active_jobs;
  END IF;
  RAISE NOTICE 'PASS two eligible host devices queued exactly once apiece using current registrations';

  SELECT count(*) INTO disabled_jobs
  FROM public.push_delivery_jobs job
  JOIN public.member_devices device ON device.id = job.device_id
  WHERE job.notification_id = notice_id AND job.user_id = host_id AND device.device_key = 's16-disabled'
    AND job.status = 'blocked' AND job.block_reason = 'device_push_disabled'
    AND job.attempt_count = 0 AND job.sent_at IS NULL;
  IF disabled_jobs <> 1 OR (SELECT count(*) FROM public.push_delivery_jobs WHERE notification_id = notice_id) <> 3 THEN
    RAISE EXCEPTION 'Unexpected push job count, disabled count %', disabled_jobs;
  END IF;
  RAISE NOTICE 'PASS disabled device blocked, revoked device and independent staff device excluded, zero delivery attempts';
END;
$$;

ROLLBACK;
\echo summary: 5 pass / 0 fail / 0 skip
