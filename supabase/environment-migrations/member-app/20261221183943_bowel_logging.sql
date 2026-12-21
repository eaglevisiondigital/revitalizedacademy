-- Requires the client nutrition diary and scoped coaching helpers.
-- Keep the member's wall clock and diary day intact across viewer time zones.
BEGIN;

CREATE TABLE public.bowel_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  membership_id uuid REFERENCES public.client_memberships(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  log_date date NOT NULL CHECK (log_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
  log_time time NOT NULL CHECK (log_time < TIME '24:00'),
  bristol_type smallint CHECK (bristol_type BETWEEN 1 AND 7),
  note text CHECK (length(note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bowel_entries_day ON public.bowel_entries (contact_id, log_date, log_time DESC);
CREATE INDEX bowel_entries_membership ON public.bowel_entries (membership_id);
CREATE INDEX bowel_entries_author ON public.bowel_entries (created_by);
ALTER TABLE public.bowel_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bowel_entries FROM PUBLIC, anon, authenticated, service_role;

-- A coach without a member diary must still be able to pass the independent
-- assignment policy. Return no subject on denial, including a diary-gate error.
CREATE FUNCTION private.bowel_member()
RETURNS TABLE(contact_id uuid, membership_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access;
BEGIN
  -- Use the same subject as hydration, including approved migrated clients.
  access := private.client_nutrition_membership();
  RETURN QUERY
    SELECT access.contact_id, access.membership_id
    WHERE access.user_id = (SELECT auth.uid()) AND access.status = 'active'
      AND NOT access.needs_onboarding_claim AND access.membership_id IS NOT NULL;
EXCEPTION WHEN insufficient_privilege THEN
  RETURN;
END;
$$;

-- Broad staff scope, CRM ownership and task assignment do not suffice.
-- Preserve the dashboard's consent boundary for known minors.
CREATE FUNCTION private.bowel_coach(p_contact_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.habit_staff_access(p_contact_id, false, true) IS TRUE
    AND EXISTS (
      SELECT FROM public.client_coach_assignments a
      JOIN public.client_access ca ON ca.contact_id = a.contact_id
      JOIN public.client_memberships m ON m.id = ca.membership_id AND m.primary_contact_id = ca.contact_id
      LEFT JOIN public.journey_enrollment_activations act ON act.id = m.activation_id AND act.contact_id = ca.contact_id
      WHERE a.coach_user_id = (SELECT auth.uid()) AND a.contact_id = p_contact_id
        AND a.status = 'active' AND a.ended_at IS NULL
        AND (a.membership_id IS NULL OR a.membership_id = m.id)
        AND ca.user_id IS NOT NULL AND ca.status = 'active' AND NOT ca.needs_onboarding_claim
        AND m.status = 'active'
        AND CASE WHEN m.activation_id IS NOT NULL
          THEN act.access_status = 'active' AND private.enrollment_gates_complete(act)
          ELSE EXISTS (SELECT FROM public.contact_tags t WHERE t.contact_id = ca.contact_id AND t.tag = 'client')
        END
    )
    AND NOT EXISTS (
      SELECT FROM public.household_members m
      WHERE m.contact_id = p_contact_id AND m.status = 'active'
        AND (m.date_of_birth > (current_date - interval '18 years')::date
          OR (m.date_of_birth IS NULL AND m.relationship_type IN ('child','dependent')))
    );
$$;

-- Mutations are RPC-only. Keep the access boundary restrictive even if a
-- subsequent migration adds a more permissive policy.
CREATE POLICY bowel_read ON public.bowel_entries FOR SELECT TO authenticated USING (true);
CREATE POLICY bowel_scope ON public.bowel_entries AS RESTRICTIVE FOR ALL TO authenticated
  USING (
    (created_by = (SELECT auth.uid()) AND contact_id = (SELECT contact_id FROM private.bowel_member()))
    OR private.bowel_coach(contact_id)
  ) WITH CHECK (false);
CREATE POLICY bowel_no_direct_delete ON public.bowel_entries AS RESTRICTIVE FOR DELETE TO authenticated
  USING (false);
GRANT SELECT ON public.bowel_entries TO authenticated;

-- Both reads go through RLS. Only return notes for the requested day.
CREATE FUNCTION private.bowel_day_items(p_contact_id uuid, p_date date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id, 'log_date', e.log_date, 'log_time', e.log_time,
    'bristol_type', e.bristol_type, 'note', e.note
  ) ORDER BY e.log_time DESC, e.created_at DESC, e.id), '[]'::jsonb)
  FROM public.bowel_entries e
  WHERE e.contact_id = p_contact_id AND e.log_date = p_date;
$$;

CREATE FUNCTION public.get_my_bowel_day(p_date date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  subject uuid := (SELECT contact_id FROM private.bowel_member());
BEGIN
  IF subject IS NULL THEN
    RAISE EXCEPTION 'Member diary required' USING ERRCODE = '42501';
  END IF;
  IF p_date IS NULL OR p_date NOT BETWEEN DATE '0001-01-01' AND DATE '9999-12-31' THEN
    RAISE EXCEPTION 'Diary date required' USING ERRCODE = '22023';
  END IF;
  RETURN (
    SELECT jsonb_build_object(
      'items', private.bowel_day_items(subject, p_date),
      'count_7', count(*) FILTER (WHERE e.log_date >= p_date - 6),
      'count_30', count(*)
    )
    FROM public.bowel_entries e
    WHERE e.contact_id = subject AND e.created_by = (SELECT auth.uid())
      AND e.log_date BETWEEN p_date - 29 AND p_date
  );
END;
$$;

CREATE FUNCTION public.coach_get_bowel_day(p_contact_id uuid, p_date date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF private.bowel_coach(p_contact_id) IS NOT TRUE THEN
    RAISE EXCEPTION 'Assigned coach required' USING ERRCODE = '42501';
  END IF;
  IF p_date IS NULL OR p_date NOT BETWEEN DATE '0001-01-01' AND DATE '9999-12-31' THEN
    RAISE EXCEPTION 'Diary date required' USING ERRCODE = '22023';
  END IF;
  RETURN jsonb_build_object('items', private.bowel_day_items(p_contact_id, p_date));
END;
$$;

CREATE FUNCTION private.save_my_bowel_entry(
  p_id uuid, p_date date, p_time time, p_bristol_type integer, p_note text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  subject record;
  saved uuid;
BEGIN
  SELECT * INTO subject FROM private.bowel_member();
  IF subject.contact_id IS NULL THEN
    RAISE EXCEPTION 'Member diary required' USING ERRCODE = '42501';
  END IF;
  IF p_date IS NULL OR p_date NOT BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
    OR p_time IS NULL OR p_time >= TIME '24:00'
    OR p_bristol_type NOT BETWEEN 1 AND 7 OR length(p_note) > 1000 THEN
    RAISE EXCEPTION 'Invalid diary entry' USING ERRCODE = '22023';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO public.bowel_entries (contact_id, membership_id, created_by, log_date, log_time, bristol_type, note)
    VALUES (subject.contact_id, subject.membership_id, auth.uid(), p_date, p_time, p_bristol_type, nullif(btrim(p_note),''))
    RETURNING id INTO saved;
  ELSE
    UPDATE public.bowel_entries SET log_date = p_date, log_time = p_time,
      bristol_type = p_bristol_type, note = nullif(btrim(p_note),''), updated_at = now()
    WHERE id = p_id AND contact_id = subject.contact_id AND created_by = auth.uid()
    RETURNING id INTO saved;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Entry unavailable' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN saved;
END;
$$;

CREATE FUNCTION private.delete_my_bowel_entry(p_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  subject uuid := (SELECT contact_id FROM private.bowel_member());
BEGIN
  IF subject IS NULL THEN
    RAISE EXCEPTION 'Member diary required' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.bowel_entries WHERE id = p_id AND contact_id = subject AND created_by = auth.uid();
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.save_my_bowel_entry(
  p_id uuid, p_date date, p_time time, p_bristol_type integer DEFAULT NULL, p_note text DEFAULT NULL
) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.save_my_bowel_entry(p_id, p_date, p_time, p_bristol_type, p_note);
$$;
CREATE FUNCTION public.delete_my_bowel_entry(p_id uuid)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.delete_my_bowel_entry(p_id);
$$;

REVOKE ALL ON FUNCTION private.bowel_member(), private.bowel_coach(uuid), private.bowel_day_items(uuid,date),
  private.save_my_bowel_entry(uuid,date,time,integer,text), private.delete_my_bowel_entry(uuid),
  public.get_my_bowel_day(date), public.coach_get_bowel_day(uuid,date),
  public.save_my_bowel_entry(uuid,date,time,integer,text), public.delete_my_bowel_entry(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.bowel_member(), private.bowel_coach(uuid), private.bowel_day_items(uuid,date),
  private.save_my_bowel_entry(uuid,date,time,integer,text), private.delete_my_bowel_entry(uuid),
  public.get_my_bowel_day(date), public.coach_get_bowel_day(uuid,date),
  public.save_my_bowel_entry(uuid,date,time,integer,text), public.delete_my_bowel_entry(uuid)
  TO authenticated;
COMMIT;
