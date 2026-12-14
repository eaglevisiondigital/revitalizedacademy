BEGIN;

-- Existing permission matrix, role inheritance and individual overrides all
-- read this catalog. Editing a program is separate from assigning benefits.
INSERT INTO public.staff_permission_catalog
  (permission_key, label, category, description, sensitive, sort_order)
VALUES ('programs.manage', 'Manage Programs', 'Programs',
        'Edit program names, descriptions, inclusions, catalog prices, billing options, duration, type and status.', true, 125);

INSERT INTO public.staff_role_permission_defaults (role, permission_key, allowed)
SELECT role, 'programs.manage', role = 'owner'
FROM (VALUES ('owner'), ('admin'), ('coach'), ('financial'), ('support')) AS staff(role);

-- Keep catalog reads subject to the existing RLS policies. All browser writes
-- must go through the permission check and typed field list below.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON public.program_catalog
  FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.staff_update_program(
  p_program_code text, p_expected_updated_at timestamptz, p_name text,
  p_program_type text, p_active boolean, p_commitment_months integer, p_duration_days integer,
  p_weekly_cents integer, p_monthly_cents integer, p_one_time_cents integer,
  p_description text DEFAULT NULL, p_inclusions text[] DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  actor_role text;
  original public.program_catalog%ROWTYPE;
  saved public.program_catalog%ROWTYPE;
BEGIN
  -- An individual allow override must never reactivate a suspended account.
  SELECT role INTO actor_role FROM public.staff_access
  WHERE user_id = auth.uid() AND status = 'active' AND onboarding_status IN ('complete', 'waived');
  IF NOT FOUND OR private.staff_has_permission(auth.uid(), 'programs.manage') IS NOT TRUE
     OR NOT EXISTS (SELECT FROM public.staff_permission_catalog WHERE permission_key = 'programs.manage' AND active)
  THEN
    RAISE EXCEPTION 'Manage Programs permission required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO original FROM public.program_catalog WHERE program_code = p_program_code FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Program not found.' USING ERRCODE = 'P0002';
  END IF;
  IF original.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION 'This program changed. Reload it before saving.' USING ERRCODE = '40001';
  END IF;

  IF p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 1 AND 160 OR p_name ~ '[[:cntrl:]]'
     OR p_program_type IS NULL OR p_program_type NOT IN ('membership', 'coaching', 'cohort')
     OR p_active IS NULL THEN
    RAISE EXCEPTION 'Check the program name, type and status.' USING ERRCODE = '22023';
  END IF;
  IF p_commitment_months <= 0 OR p_duration_days <= 0
     OR (p_duration_days IS NOT NULL AND p_commitment_months IS NOT NULL
         AND (original.default_commitment_months IS NULL OR original.metadata->>'duration_days' IS NULL)) THEN
    RAISE EXCEPTION 'Enter a positive duration in days or months, or leave it blank.' USING ERRCODE = '22023';
  END IF;
  IF least(p_weekly_cents, p_monthly_cents, p_one_time_cents) < 0
     OR (p_one_time_cents IS NOT NULL AND coalesce(p_weekly_cents, p_monthly_cents) IS NOT NULL) THEN
    RAISE EXCEPTION 'Use nonnegative recurring prices, a one-time price or coach pricing.' USING ERRCODE = '22023';
  END IF;

  IF length(p_description) > 4000 OR translate(p_description, E'\r\n\t', '') ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Enter a description of up to 4,000 characters.' USING ERRCODE = '22023';
  END IF;
  IF cardinality(p_inclusions) > 50 OR array_ndims(p_inclusions) > 1 OR EXISTS (
    SELECT FROM unnest(p_inclusions) AS items(item)
    WHERE item IS NULL OR length(btrim(item)) = 0 OR length(item) > 300 OR item ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Enter up to 50 inclusions, each on one line with 1 to 300 characters.' USING ERRCODE = '22023';
  END IF;

  -- Omitted copy fields preserve prior text. Empty text and an empty list
  -- explicitly clear the copy without restoring legacy descriptions.
  -- Replace only editable keys. In particular, preserve family limits and
  -- currency metadata. Existing contracts and market-specific rates are separate.
  UPDATE public.program_catalog SET
    name = btrim(p_name), program_type = p_program_type, active = p_active,
    default_commitment_months = p_commitment_months,
    metadata = (metadata - 'duration_days') || jsonb_strip_nulls(jsonb_build_object(
      'duration_days', p_duration_days, 'description', p_description, 'inclusions', p_inclusions)),
    pricing = (pricing - ARRAY['weekly_cents','monthly_cents','one_time_cents'])
              || jsonb_strip_nulls(jsonb_build_object(
                'weekly_cents', p_weekly_cents, 'monthly_cents', p_monthly_cents, 'one_time_cents', p_one_time_cents)),
    updated_at = clock_timestamp()
  WHERE program_code = original.program_code RETURNING * INTO saved;

  INSERT INTO public.manual_override_audit
    (entity_type, action, permission_key, actor_user_id, actor_role, previous_value, new_value, reason)
  VALUES ('program_catalog', 'program_updated', 'programs.manage', auth.uid(), actor_role,
          to_jsonb(original), to_jsonb(saved), 'Edited in the staff program catalog');
  RETURN to_jsonb(saved);
END;
$$;

CREATE FUNCTION public.staff_update_program(
  p_program_code text, p_expected_updated_at timestamptz, p_name text,
  p_program_type text, p_active boolean, p_commitment_months integer, p_duration_days integer,
  p_weekly_cents integer, p_monthly_cents integer, p_one_time_cents integer,
  p_description text DEFAULT NULL, p_inclusions text[] DEFAULT NULL
) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$
  SELECT private.staff_update_program(
    p_program_code, p_expected_updated_at, p_name, p_program_type, p_active,
    p_commitment_months, p_duration_days, p_weekly_cents, p_monthly_cents, p_one_time_cents,
    p_description, p_inclusions);
$$;

REVOKE ALL ON FUNCTION
  private.staff_update_program(text,timestamptz,text,text,boolean,integer,integer,integer,integer,integer,text,text[]),
  public.staff_update_program(text,timestamptz,text,text,boolean,integer,integer,integer,integer,integer,text,text[])
FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION
  private.staff_update_program(text,timestamptz,text,text,boolean,integer,integer,integer,integer,integer,text,text[]),
  public.staff_update_program(text,timestamptz,text,text,boolean,integer,integer,integer,integer,integer,text,text[])
TO authenticated;

-- These two read surfaces expose only authored text. Never return the full
-- metadata object, payment settings, program prices or an enrollment record.
CREATE FUNCTION private.program_package_copy(p_code text, p_metadata jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  description text;
  inclusions jsonb;
BEGIN
  IF jsonb_typeof(p_metadata->'description') = 'string' AND length(p_metadata->>'description') <= 4000 THEN
    description := p_metadata->>'description';
  END IF;
  -- Legacy metadata may contain structured objects. Do not expose those.
  IF jsonb_typeof(p_metadata->'inclusions') = 'array' THEN
    IF jsonb_array_length(p_metadata->'inclusions') <= 50 AND NOT EXISTS (
      SELECT FROM jsonb_array_elements(p_metadata->'inclusions') AS items(item)
      WHERE jsonb_typeof(item) <> 'string' OR length(item #>> '{}') NOT BETWEEN 1 AND 300
    ) THEN
      inclusions := p_metadata->'inclusions';
    END IF;
  END IF;
  IF description IS NULL AND inclusions IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('program_code', p_code, 'description', description, 'inclusions', inclusions);
END;
$$;
REVOKE ALL ON FUNCTION private.program_package_copy(text,jsonb) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.public_program_packages()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT coalesce(jsonb_agg_strict(private.program_package_copy(program_code, metadata) ORDER BY program_code), '[]'::jsonb)
  FROM public.program_catalog
  WHERE active AND program_code IN ('holistic-foundations', 'vitality-accelerator', 'total-wellness-6', 'total-wellness-12');
$$;
CREATE FUNCTION public.public_program_packages()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$ SELECT private.public_program_packages(); $$;
REVOKE ALL ON FUNCTION private.public_program_packages(), public.public_program_packages() FROM PUBLIC, service_role;
GRANT EXECUTE ON FUNCTION private.public_program_packages(), public.public_program_packages() TO anon, authenticated;

-- A claimed client may have been assigned an internal program. Its copy is
-- available only through that client's own enrollment, never by caller ID input.
CREATE FUNCTION private.my_program_packages()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT coalesce(jsonb_agg_strict(private.program_package_copy(p.program_code, p.metadata) ORDER BY p.program_code), '[]'::jsonb)
  FROM public.program_catalog p
  WHERE EXISTS (
    SELECT FROM public.client_access ca
    JOIN public.journey_enrollment_activations a ON a.contact_id = ca.contact_id
    WHERE ca.user_id = (SELECT auth.uid()) AND NOT ca.needs_onboarding_claim
      AND ca.status IN ('invited', 'onboarding', 'ready', 'active')
      AND a.access_status <> 'suspended' AND a.program_code = p.program_code
  );
$$;
CREATE FUNCTION public.my_program_packages()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$ SELECT private.my_program_packages(); $$;
REVOKE ALL ON FUNCTION private.my_program_packages(), public.my_program_packages() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION private.my_program_packages(), public.my_program_packages() TO authenticated;

COMMIT;
