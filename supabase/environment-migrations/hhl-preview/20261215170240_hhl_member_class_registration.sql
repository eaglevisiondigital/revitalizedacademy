-- Forward only, after 20261214173518_hhl_guest_sessions.sql. Group classes have
-- their own member roster. Health & Hope Live continues using guest registration.
BEGIN;

CREATE TABLE private.hhl_class_registrations (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES private.hhl_group_classes(id) ON DELETE CASCADE,
  starts_at timestamptz NOT NULL,
  registered_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, class_id, starts_at)
);
CREATE INDEX hhl_class_registrations_by_date ON private.hhl_class_registrations (class_id, starts_at);
ALTER TABLE private.hhl_class_registrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.hhl_class_registrations FROM PUBLIC, anon, authenticated, service_role;

-- Derive the caller and occurrence from the same authorized projection used by
-- Events. A recurring series id on its own cannot identify a class date.
CREATE FUNCTION private.register_my_group_class(p_class_id uuid, p_starts_at timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR private.full_member_access() IS NOT TRUE THEN
    RAISE insufficient_privilege;
  END IF;
  PERFORM 1 FROM private.hhl_group_classes WHERE id=p_class_id AND status='published' FOR SHARE;
  IF NOT FOUND OR p_starts_at <= clock_timestamp() OR NOT EXISTS (
    SELECT FROM jsonb_array_elements(private.my_member_events()) AS events(item)
    WHERE item->>'kind'='class' AND (item->>'id')::uuid=p_class_id
      AND (item->>'starts_at')::timestamptz=p_starts_at
      AND (NOT (item ? 'can_join') OR item->'can_join'='true'::jsonb)
  ) THEN
    RAISE EXCEPTION 'class_registration_unavailable' USING ERRCODE='22023';
  END IF;
  INSERT INTO private.hhl_class_registrations(user_id,class_id,starts_at)
    VALUES (actor,p_class_id,p_starts_at) ON CONFLICT DO NOTHING;
  RETURN true;
END $$;

CREATE FUNCTION public.register_my_group_class(p_class_id uuid, p_starts_at timestamptz)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.register_my_group_class(p_class_id,p_starts_at)
$$;

CREATE FUNCTION private.my_registered_events()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce(jsonb_agg(
    CASE WHEN item->>'kind'='class' THEN item || jsonb_build_object('registered',r.user_id IS NOT NULL)
         ELSE item END ORDER BY ordinal
  ), '[]'::jsonb)
  FROM jsonb_array_elements(private.my_member_events()) WITH ORDINALITY AS events(item,ordinal)
  LEFT JOIN private.hhl_class_registrations r ON r.user_id=auth.uid()
    AND r.class_id=(item->>'id')::uuid AND r.starts_at=(item->>'starts_at')::timestamptz
$$;

CREATE OR REPLACE FUNCTION public.my_member_events()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.my_registered_events()
$$;
REVOKE ALL ON FUNCTION private.my_registered_events(), public.my_member_events(),
  private.register_my_group_class(uuid,timestamptz), public.register_my_group_class(uuid,timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.my_registered_events(), public.my_member_events(),
  private.register_my_group_class(uuid,timestamptz), public.register_my_group_class(uuid,timestamptz)
  TO authenticated;
COMMIT;
