-- Forward-only after hhl_class_access. No grants, offers or payment records are seeded.
BEGIN;
ALTER TABLE private.hhl_class_types
  ADD COLUMN purchase_required boolean NOT NULL DEFAULT false,
  ADD COLUMN sales_summary text CHECK (length(sales_summary) <= 1200),
  ADD COLUMN approved_buy_path text CHECK (length(approved_buy_path) <= 256 AND
    approved_buy_path ~ '^/[a-zA-Z0-9_-]+(/[a-zA-Z0-9_-]+)*(\.html)?/?$');

-- Issuance, revocation and approved destinations are owner-controlled inputs.
-- An existing registration, another household member, or a course is not proof.
CREATE TABLE private.hhl_class_entitlements (
  class_type_id uuid NOT NULL REFERENCES private.hhl_class_types(id),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  granted_at timestamptz NOT NULL DEFAULT now() CHECK (isfinite(granted_at)),
  expires_at timestamptz CHECK (isfinite(expires_at) AND expires_at > granted_at),
  revoked_at timestamptz,
  PRIMARY KEY (class_type_id,user_id)
);
ALTER TABLE private.hhl_class_entitlements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.hhl_class_entitlements FROM PUBLIC,anon,authenticated,service_role;

-- Keep the existing staff transaction and revision check. A manager may
-- require a purchase, but cannot provide a sales link or issue entitlements.
CREATE OR REPLACE FUNCTION private.hhl_event_operations(p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; type_id uuid; rules jsonb;
BEGIN
  result := private.hhl_operations_recurrence(p_action,p_data);
  IF p_action='overview' AND private.hhl_staff_allowed(true) IS TRUE THEN
    RETURN result || jsonb_build_object('class_purchase_supported',true,'class_types',(
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id',t.id,'name',t.name,'registration',t.registration,'visibility',t.visibility,
        'revision',t.revision,'purchase_required',t.purchase_required,
        'sales_ready',t.approved_buy_path IS NOT NULL
      ) ORDER BY lower(name)),'[]')
      FROM private.hhl_class_types t
    ));
  END IF;
  IF p_action='class-save' AND p_data ? 'class_type_id' THEN
    IF private.hhl_staff_allowed(true) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
    type_id := nullif(p_data->>'class_type_id','')::uuid;
    rules := p_data->'type_rules';
    IF rules ? 'purchase_required' AND jsonb_typeof(rules->'purchase_required') <> 'boolean' THEN
      RAISE EXCEPTION 'invalid_purchase_setting' USING errcode='22023';
    END IF;
    IF rules IS NOT NULL AND type_id IS NULL THEN
      INSERT INTO private.hhl_class_types(name,visibility,registration,changed_by,purchase_required)
        VALUES(trim(rules->>'name'),rules->>'visibility',rules->>'registration',auth.uid(),
          coalesce((rules->>'purchase_required')::boolean,false))
        RETURNING id INTO type_id;
    ELSIF rules IS NOT NULL THEN
      UPDATE private.hhl_class_types
        SET visibility=rules->>'visibility', registration=rules->>'registration',
          purchase_required=coalesce((rules->>'purchase_required')::boolean,purchase_required),
          revision=revision+1,changed_at=now(),changed_by=auth.uid()
        WHERE id=type_id AND revision=(rules->>'revision')::int;
      IF NOT FOUND THEN RAISE EXCEPTION 'class_type_conflict' USING errcode='40001'; END IF;
    END IF;
    UPDATE private.hhl_group_classes SET class_type_id=type_id WHERE id=(result->>'id')::uuid;
  END IF;
  RETURN result;
END $$;

-- Keep the F2 audience checks ahead of this projection. Both registration and
-- the on-demand Zoom read already consult private.my_member_events(). Revoke
-- access to the old projection so it cannot reveal protected descriptions.
ALTER FUNCTION private.my_member_events() RENAME TO hhl_audience_schedule;
REVOKE ALL ON FUNCTION private.hhl_audience_schedule() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.my_member_events()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce(jsonb_agg(
    CASE
      WHEN t.purchase_required IS NOT TRUE THEN item
      WHEN item->'can_join' IS DISTINCT FROM 'true'::jsonb THEN
        (item - 'description') || jsonb_build_object('can_join',false,'has_zoom',false)
      WHEN e.user_id IS NOT NULL THEN item
      WHEN (item->>'starts_at')::timestamptz<=now() THEN
        (item - 'description') || jsonb_build_object('can_join',false,'has_zoom',false)
      ELSE (item - 'description') || jsonb_build_object(
        'can_join',false,'has_zoom',false,'purchase_required',true,
        'sales_summary',t.sales_summary,'buy_path',t.approved_buy_path
      )
    END ORDER BY ordinal
  ),'[]'::jsonb)
  FROM jsonb_array_elements(private.hhl_audience_schedule()) WITH ORDINALITY AS events(item,ordinal)
  LEFT JOIN private.hhl_group_classes c ON item->>'kind'='class' AND c.id=(item->>'id')::uuid
  LEFT JOIN private.hhl_class_types t ON t.id=c.class_type_id
  LEFT JOIN private.hhl_class_entitlements e ON e.class_type_id=t.id AND e.user_id=auth.uid()
    AND e.granted_at<=now() AND e.revoked_at IS NULL
    AND (e.expires_at IS NULL OR e.expires_at>greatest(now(),(item->>'starts_at')::timestamptz))
$$;
REVOKE ALL ON FUNCTION private.my_member_events() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.my_member_events() TO authenticated;
COMMIT;
