-- One member's observations, separate from shared calendars, metrics and diaries.
BEGIN;

CREATE TABLE private.member_cycle_days (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  day date NOT NULL CHECK (day BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
  period boolean NOT NULL,
  ovulation boolean NOT NULL,
  PRIMARY KEY (user_id, contact_id, day),
  CHECK (period OR ovulation)
);
CREATE INDEX member_cycle_contact ON private.member_cycle_days(contact_id);

-- RPC only. Even an unrelated future table grant or permissive policy must
-- not put these observations in a coach, household or generic export query.
ALTER TABLE private.member_cycle_days ENABLE ROW LEVEL SECURITY;
CREATE POLICY member_cycle_no_direct_access ON private.member_cycle_days
  AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
REVOKE ALL ON private.member_cycle_days FROM PUBLIC, anon, authenticated, service_role;

-- The expected contact prevents a stale page from writing after an account
-- switch. Only the signed-in member's own active enrollment row can qualify.
CREATE FUNCTION private.my_cycle_available(p_expected_contact_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT FROM public.client_access ca
    JOIN public.profiles p ON p.user_id = ca.user_id AND p.contact_id = ca.contact_id
    JOIN public.client_memberships m ON m.id = ca.membership_id AND m.household_id = ca.household_id
    JOIN public.household_members hm ON hm.contact_id = ca.contact_id AND hm.household_id = m.household_id
    WHERE ca.user_id = (SELECT auth.uid()) AND ca.contact_id = p_expected_contact_id
      AND ca.status = 'active' AND NOT ca.needs_onboarding_claim AND m.status = 'active'
      AND hm.status = 'active' AND hm.sex = 'female'
      AND (SELECT public.member_paid_access_allowed()) IS TRUE
  );
$$;

CREATE FUNCTION private.get_my_cycle_month(p_expected_contact_id uuid, p_month date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.my_cycle_available(p_expected_contact_id) THEN
    RAISE EXCEPTION 'Member access required' USING ERRCODE = '42501';
  END IF;
  IF p_month IS NULL OR p_month NOT BETWEEN DATE '0001-01-01' AND DATE '9999-12-01'
      OR extract(day FROM p_month) <> 1 THEN
    RAISE EXCEPTION 'First day of the month required' USING ERRCODE = '22023';
  END IF;
  RETURN (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'day', d.day, 'period', d.period, 'ovulation', d.ovulation
    ) ORDER BY d.day), '[]'::jsonb)
    FROM private.member_cycle_days d
    WHERE d.user_id = (SELECT auth.uid()) AND d.contact_id = p_expected_contact_id
      AND d.day >= p_month AND d.day < (p_month + interval '1 month')::date
  );
END;
$$;

-- Repeating the same save is safe. Clearing both markers removes the row.
CREATE FUNCTION private.set_my_cycle_day(
  p_expected_contact_id uuid, p_day date, p_period boolean, p_ovulation boolean
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.my_cycle_available(p_expected_contact_id) THEN
    RAISE EXCEPTION 'Member access required' USING ERRCODE = '42501';
  END IF;
  IF p_day IS NULL OR p_day NOT BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
      OR p_period IS NULL OR p_ovulation IS NULL THEN
    RAISE EXCEPTION 'Invalid day or observations' USING ERRCODE = '22023';
  END IF;
  IF p_period OR p_ovulation THEN
    INSERT INTO private.member_cycle_days(user_id, contact_id, day, period, ovulation)
    VALUES (auth.uid(), p_expected_contact_id, p_day, p_period, p_ovulation)
    ON CONFLICT (user_id, contact_id, day) DO UPDATE
      SET period = excluded.period, ovulation = excluded.ovulation;
  ELSE
    DELETE FROM private.member_cycle_days
    WHERE user_id = (SELECT auth.uid()) AND contact_id = p_expected_contact_id AND day = p_day;
  END IF;
  RETURN true;
END;
$$;

CREATE FUNCTION public.my_cycle_available(p_expected_contact_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.my_cycle_available(p_expected_contact_id);
$$;
CREATE FUNCTION public.get_my_cycle_month(p_expected_contact_id uuid, p_month date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.get_my_cycle_month(p_expected_contact_id, p_month);
$$;
CREATE FUNCTION public.set_my_cycle_day(
  p_expected_contact_id uuid, p_day date, p_period boolean, p_ovulation boolean
) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.set_my_cycle_day(p_expected_contact_id, p_day, p_period, p_ovulation);
$$;

REVOKE ALL ON FUNCTION private.my_cycle_available(uuid), public.my_cycle_available(uuid),
  private.get_my_cycle_month(uuid,date), public.get_my_cycle_month(uuid,date),
  private.set_my_cycle_day(uuid,date,boolean,boolean), public.set_my_cycle_day(uuid,date,boolean,boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.my_cycle_available(uuid), public.my_cycle_available(uuid),
  private.get_my_cycle_month(uuid,date), public.get_my_cycle_month(uuid,date),
  private.set_my_cycle_day(uuid,date,boolean,boolean), public.set_my_cycle_day(uuid,date,boolean,boolean)
  TO authenticated;
COMMIT;
