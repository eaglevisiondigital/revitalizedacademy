-- Apply after hhl_class_groups. A member meeting follows the same group,
-- eligibility and registration checks as a class. Team meetings stay separate.
BEGIN;
DO $$
BEGIN
  IF to_regprocedure('private.hhl_group_operation(text,jsonb)') IS NULL
    OR to_regprocedure('private.hhl_operations_before_groups(text,jsonb)') IS NULL
    OR to_regprocedure('private.my_registered_events()') IS NULL THEN
    RAISE EXCEPTION 'Reconcile the HHL class group and registration migrations first';
  END IF;
END $$;

ALTER TABLE public.community_spaces ADD COLUMN group_type text
  CHECK (group_type IS NULL OR (is_class_group AND length(group_type) BETWEEN 1 AND 60
    AND group_type=btrim(group_type) AND group_type !~ '[[:cntrl:]]'));
ALTER TABLE private.hhl_class_types ADD COLUMN kind text NOT NULL DEFAULT 'class'
  CHECK (kind IN ('class','meeting'));

-- Keep the existing writer, including the contact scope and revision checks.
-- Only a new definition can set its kind. Older clients omit both new fields.
CREATE OR REPLACE FUNCTION private.hhl_event_operations(p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  result jsonb;
  target uuid;
  label text;
  rules jsonb := p_data->'type_rules';
BEGIN
  IF p_action='group-create' THEN
    result := private.hhl_group_operation(p_action,p_data);
    IF p_data ? 'group_type' THEN
      label := btrim(p_data->>'group_type');
      IF jsonb_typeof(p_data->'group_type') IS DISTINCT FROM 'string'
        OR length(label) NOT BETWEEN 1 AND 60 OR label ~ '[[:cntrl:]]' THEN
        RAISE invalid_parameter_value;
      END IF;
      UPDATE public.community_spaces SET group_type=label
        WHERE id=(result->>'id')::uuid AND is_class_group;
    END IF;
    RETURN result || jsonb_build_object('group_type',label);
  END IF;
  IF p_action IN ('group-roster','group-add','group-remove') THEN
    RETURN private.hhl_group_operation(p_action,p_data);
  END IF;

  result := private.hhl_operations_before_groups(p_action,p_data);
  IF p_action='overview' AND private.hhl_staff_allowed(true) IS TRUE THEN
    RETURN result || jsonb_build_object('group_programming',true,'groups',(
      SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,
        'group_type',s.group_type) ORDER BY lower(s.name)),'[]')
      FROM public.community_spaces s WHERE s.is_class_group AND s.status='active'
    ));
  END IF;
  IF p_action='class-save' THEN
    IF private.hhl_staff_allowed(true) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
    IF rules ? 'kind' THEN
      -- The type writer inserts a new row only for an explicit empty type id.
      IF p_data->'class_type_id' IS DISTINCT FROM '""'::jsonb
        OR jsonb_typeof(rules->'kind') IS DISTINCT FROM 'string'
        OR rules->>'kind' NOT IN ('class','meeting') THEN
        RAISE invalid_parameter_value;
      END IF;
      UPDATE private.hhl_class_types t SET kind=rules->>'kind'
        FROM private.hhl_group_classes c
        WHERE c.id=(result->>'id')::uuid AND c.class_type_id=t.id;
      IF NOT FOUND THEN RAISE invalid_parameter_value; END IF;
    END IF;
    IF p_data ? 'group_id' THEN
      IF jsonb_typeof(p_data->'group_id') IS DISTINCT FROM 'string' THEN RAISE invalid_parameter_value; END IF;
      target := nullif(p_data->>'group_id','')::uuid;
      IF target IS NOT NULL AND NOT EXISTS (SELECT FROM public.community_spaces s
        WHERE s.id=target AND s.is_class_group AND s.status='active') THEN
        RAISE invalid_parameter_value;
      END IF;
      UPDATE private.hhl_group_classes SET group_id=target WHERE id=(result->>'id')::uuid;
      IF NOT FOUND THEN RAISE invalid_parameter_value; END IF;
    END IF;
  END IF;
  RETURN result;
END $$;

-- Label only events the current member already sees. Preserve the class key
-- used by registration and older readers. Never send the roster or type name.
CREATE OR REPLACE FUNCTION private.my_registered_events()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce(jsonb_agg(
    CASE WHEN item->>'kind'='class' THEN item || jsonb_build_object('registered',r.user_id IS NOT NULL)
      || CASE WHEN t.kind='meeting' THEN '{"member_meeting":true}'::jsonb ELSE '{}'::jsonb END
      ELSE item END ORDER BY ordinal
  ),'[]'::jsonb)
  FROM jsonb_array_elements(private.my_member_events()) WITH ORDINALITY AS events(item,ordinal)
  LEFT JOIN private.hhl_class_registrations r ON r.user_id=auth.uid()
    AND r.class_id=(item->>'id')::uuid AND r.starts_at=(item->>'starts_at')::timestamptz
  LEFT JOIN private.hhl_group_classes c ON item->>'kind'='class' AND c.id=(item->>'id')::uuid
  LEFT JOIN private.hhl_class_types t ON t.id=c.class_type_id
$$;
REVOKE ALL ON FUNCTION private.hhl_event_operations(text,jsonb), private.my_registered_events()
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.hhl_event_operations(text,jsonb), private.my_registered_events() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
