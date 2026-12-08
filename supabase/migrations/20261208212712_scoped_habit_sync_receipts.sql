BEGIN;

-- The public RPC owns receipt insertion through the existing private helpers.
-- Keep receipt writes and the private helpers inaccessible to direct member calls.
CREATE OR REPLACE FUNCTION public.sync_my_habit_checkin(
  p_idempotency_key text,
  p_habit_id uuid,
  p_checkin_date date,
  p_value numeric,
  p_note text DEFAULT NULL,
  p_device_id uuid DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_contact_id uuid;
  v_hash text;
  v_existing jsonb;
  v_id uuid;
  v_response jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Active member access is required' USING ERRCODE = '42501';
  END IF;
  IF coalesce(length(trim(p_idempotency_key)), 0) < 8 THEN
    RAISE EXCEPTION 'A valid idempotency key is required' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_user_id::text || ':' || p_idempotency_key, 0));

  SELECT habit.contact_id INTO v_contact_id
  FROM public.client_habits AS habit
  WHERE habit.id = p_habit_id AND habit.status = 'active'
    AND private.habit_member_access(habit.contact_id);

  IF v_contact_id IS NULL THEN
    RAISE EXCEPTION 'Habit is not available to the current member' USING ERRCODE = '42501';
  END IF;
  IF p_device_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.member_devices AS device
    WHERE device.id = p_device_id AND device.user_id = v_user_id AND device.revoked_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Device is not available to the current member' USING ERRCODE = '42501';
  END IF;

  v_hash := md5(concat_ws('|', p_habit_id::text, p_checkin_date::text, p_value::text, coalesce(p_note, '')));
  v_existing := private.existing_mutation_response(p_idempotency_key, 'habit_checkin', v_hash);
  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  INSERT INTO public.habit_checkins (habit_id, contact_id, checkin_date, value, note, source, created_by)
  VALUES (p_habit_id, v_contact_id, p_checkin_date, p_value, nullif(trim(p_note), ''), 'member', v_user_id)
  ON CONFLICT (habit_id, contact_id, checkin_date) DO UPDATE
    SET value = excluded.value, note = excluded.note, source = 'member', created_by = v_user_id
  RETURNING id INTO v_id;

  v_response := jsonb_build_object(
    'status', 'ok', 'mutation_type', 'habit_checkin', 'record_id', v_id,
    'contact_id', v_contact_id, 'checkin_date', p_checkin_date
  );
  INSERT INTO public.member_mutation_receipts (
    user_id, contact_id, device_id, idempotency_key, mutation_type, request_hash, response_payload
  ) VALUES (v_user_id, v_contact_id, p_device_id, p_idempotency_key, 'habit_checkin', v_hash, v_response);

  PERFORM private.touch_member_device(p_device_id);
  RETURN v_response;
END;
$$;

COMMIT;
