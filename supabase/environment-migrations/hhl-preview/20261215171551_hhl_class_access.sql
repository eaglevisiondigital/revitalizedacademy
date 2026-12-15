-- Forward only, after hhl_class_recurrence. Existing classes retain member access.
BEGIN;
CREATE TABLE private.hhl_class_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80 AND name !~ '[[:cntrl:]]'),
  visibility text NOT NULL CHECK (visibility IN ('members','kids')),
  registration text NOT NULL CHECK (registration IN ('members','kids','closed')),
  revision integer NOT NULL DEFAULT 1,
  changed_by uuid NOT NULL REFERENCES auth.users(id),
  changed_at timestamptz NOT NULL DEFAULT now(),
  CHECK (visibility <> 'kids' OR registration <> 'members')
);
CREATE UNIQUE INDEX hhl_unique_type ON private.hhl_class_types (lower(name));
ALTER TABLE private.hhl_class_types ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.hhl_class_types FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE private.hhl_group_classes ADD COLUMN class_type_id uuid REFERENCES private.hhl_class_types(id);
CREATE INDEX hhl_class_type_idx ON private.hhl_group_classes (class_type_id);

-- A single staff transaction saves the class and its type. Changes to shared
-- rules require an explicit edit plus the revision the manager actually saw.
ALTER FUNCTION private.hhl_event_operations(text,jsonb) RENAME TO hhl_operations_recurrence;
REVOKE ALL ON FUNCTION private.hhl_operations_recurrence(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.hhl_event_operations(p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; type_id uuid; rules jsonb;
BEGIN
  result := private.hhl_operations_recurrence(p_action,p_data);
  IF p_action='overview' AND private.hhl_staff_allowed(true) IS TRUE THEN
    RETURN result || jsonb_build_object('class_types',(
      SELECT coalesce(jsonb_agg(to_jsonb(t)-'changed_at'-'changed_by' ORDER BY lower(name)),'[]')
      FROM private.hhl_class_types t
    ));
  END IF;
  IF p_action='class-save' AND p_data ? 'class_type_id' THEN
    IF private.hhl_staff_allowed(true) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
    type_id := nullif(p_data->>'class_type_id','')::uuid;
    rules := p_data->'type_rules';
    IF rules IS NOT NULL AND type_id IS NULL THEN
      INSERT INTO private.hhl_class_types(name,visibility,registration,changed_by)
        VALUES(trim(rules->>'name'),rules->>'visibility',rules->>'registration',auth.uid())
        RETURNING id INTO type_id;
    ELSIF rules IS NOT NULL THEN
      UPDATE private.hhl_class_types
        SET visibility=rules->>'visibility', registration=rules->>'registration',
          revision=revision+1,changed_at=now(),changed_by=auth.uid()
        WHERE id=type_id AND revision=(rules->>'revision')::int;
      IF NOT FOUND THEN RAISE EXCEPTION 'class_type_conflict' USING errcode='40001'; END IF;
    END IF;
    UPDATE private.hhl_group_classes SET class_type_id=type_id WHERE id=(result->>'id')::uuid;
  END IF;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION private.hhl_event_operations(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.hhl_event_operations(text,jsonb) TO authenticated;

-- Called only by the paid-member schedule. An active child or dependent must
-- be under 12 today and on the Eastern date of this particular occurrence.
-- An adult needs an explicit guardian link, even if they own the household.
CREATE FUNCTION private.hhl_kids_eligible(p_day date)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE today date := (now() AT TIME ZONE 'America/New_York')::date;
BEGIN
  IF p_day IS NULL OR NOT isfinite(p_day) THEN RETURN false; END IF;
  RETURN EXISTS (
    SELECT 1
    FROM public.client_access ca
    JOIN public.households h ON h.id=ca.household_id AND h.status='active'
    JOIN public.household_members viewer ON viewer.household_id=h.id
      AND viewer.contact_id=ca.contact_id AND viewer.status='active'
    JOIN public.household_members kid ON kid.household_id=h.id AND kid.status='active'
      AND kid.relationship_type IN ('child','dependent')
    WHERE ca.user_id=auth.uid() AND ca.status='active' AND ca.needs_onboarding_claim IS FALSE
      AND kid.date_of_birth <= least(today,p_day)
      AND kid.date_of_birth > greatest(today,p_day) - interval '12 years'
      AND (viewer.contact_id=kid.contact_id OR (
        viewer.contact_id=kid.guardian_contact_id
        AND viewer.relationship_type IN ('self','husband','wife')
        AND (viewer.date_of_birth IS NULL OR
          (isfinite(viewer.date_of_birth) AND viewer.date_of_birth <= today - interval '18 years'))
      ))
  );
END $$;
REVOKE ALL ON FUNCTION private.hhl_kids_eligible(date) FROM PUBLIC, anon, authenticated, service_role;

-- Remove direct access to the unfiltered helper. The registered-event wrapper,
-- registration write and on-demand Zoom read all use this guarded projection.
ALTER FUNCTION private.my_member_events() RENAME TO hhl_schedule_before_access;
REVOKE ALL ON FUNCTION private.hhl_schedule_before_access() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.my_member_events()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  WITH schedule AS (
    SELECT item,ordinal, c.class_type_id, t.visibility, t.registration,
      (item->>'starts_at')::timestamptz AT TIME ZONE 'America/New_York' AS local_time
    FROM jsonb_array_elements(private.hhl_schedule_before_access()) WITH ORDINALITY AS events(item,ordinal)
    LEFT JOIN private.hhl_group_classes c ON item->>'kind'='class' AND c.id=(item->>'id')::uuid
    LEFT JOIN private.hhl_class_types t ON c.class_type_id=t.id
  ), checked AS MATERIALIZED (
    SELECT *, CASE WHEN visibility='kids' OR registration='kids'
      THEN private.hhl_kids_eligible(local_time::date) IS TRUE ELSE false END AS eligible
    FROM schedule
  )
  SELECT coalesce(jsonb_agg(
    CASE WHEN class_type_id IS NULL THEN item
      ELSE item || jsonb_build_object('can_join',registration='members' OR (registration='kids' AND eligible))
    END ORDER BY ordinal),'[]'::jsonb)
  FROM checked
  WHERE class_type_id IS NULL OR visibility='members' OR (visibility='kids' AND eligible)
$$;
REVOKE ALL ON FUNCTION private.my_member_events() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.my_member_events() TO authenticated;
COMMIT;
