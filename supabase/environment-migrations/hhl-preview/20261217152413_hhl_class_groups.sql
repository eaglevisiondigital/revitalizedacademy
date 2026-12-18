-- Forward only. Install after the HHL schedule, registration, recurrence and
-- class access migrations. All existing classes and community spaces retain
-- their audiences. The HHL TEST fixture has its own additional adapter.
BEGIN;
-- Installing over a pre-recurrence schedule would let a later recurrence
-- migration replace the group guard. Reject that ordering up front.
DO $$
BEGIN
  IF to_regclass('private.hhl_class_types') IS NULL
    OR to_regprocedure('private.register_my_group_class(uuid,timestamptz)') IS NULL
    OR to_regprocedure('private.my_class_zoom(uuid,timestamptz)') IS NULL
    OR to_regprocedure('private.hhl_schedule_before_access()') IS NULL THEN
    RAISE EXCEPTION 'Install and reconcile HHL class registration, recurrence and access first';
  END IF;
END $$;

-- Use the existing Community identity and membership model. Class-only spaces
-- have no discussion feed. The ordinary Community staff and self-update
-- policies must never expose this roster or grant access to a class.
ALTER TABLE public.community_spaces ADD COLUMN is_class_group boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX hhl_group_name ON public.community_spaces (lower(name)) WHERE is_class_group;
ALTER TABLE private.hhl_group_classes ADD COLUMN group_id uuid REFERENCES public.community_spaces(id);
CREATE INDEX hhl_group_class_group ON private.hhl_group_classes (group_id) WHERE group_id IS NOT NULL;
REVOKE TRUNCATE, TRIGGER, REFERENCES ON public.community_spaces, public.community_memberships
  FROM PUBLIC, anon, authenticated;

CREATE POLICY hhl_class_space_private ON public.community_spaces AS RESTRICTIVE FOR ALL
  TO anon,authenticated USING (NOT is_class_group) WITH CHECK (NOT is_class_group);

-- Reading community_spaces in the membership policy directly would recurse
-- through the normal space visibility policy. Only expose the boolean.
CREATE FUNCTION private.hhl_ordinary_space(p_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT auth.uid() IS NOT NULL AND NOT EXISTS (
    SELECT FROM public.community_spaces s WHERE s.id=p_id AND s.is_class_group
  )
$$;
REVOKE ALL ON FUNCTION private.hhl_ordinary_space(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.hhl_ordinary_space(uuid) TO authenticated;
CREATE POLICY hhl_class_roster_private ON public.community_memberships AS RESTRICTIVE FOR ALL
  TO authenticated USING (private.hhl_ordinary_space(space_id)) WITH CHECK (private.hhl_ordinary_space(space_id));
CREATE POLICY hhl_class_roster_no_anon ON public.community_memberships AS RESTRICTIVE FOR ALL
  TO anon USING (false) WITH CHECK (false);

-- Called only inside the existing HHL manager boundary. The contact scope
-- applies independently to searches, the current roster and every mutation.
CREATE FUNCTION private.hhl_group_operation(p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
  target uuid;
  person uuid;
  account uuid;
  label text;
  search_term text;
  result jsonb;
BEGIN
  IF auth.uid() IS NULL OR private.hhl_staff_allowed(false) IS NOT TRUE
     OR private.hhl_staff_allowed(true) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  IF p_action='group-create' THEN
    label := btrim(p_data->>'name');
    IF jsonb_typeof(p_data->'name') IS DISTINCT FROM 'string'
       OR length(label) NOT BETWEEN 1 AND 80 OR label ~ '[[:cntrl:]]' THEN
      RAISE invalid_parameter_value;
    END IF;
    target := gen_random_uuid();
    INSERT INTO public.community_spaces(id,space_key,name,space_type,posting_mode,created_by,is_class_group)
      VALUES (target,'class:'||target,label,'community','staff_only',auth.uid(),true);
    RETURN jsonb_build_object('id',target,'name',label);
  END IF;

  target := (p_data->>'group_id')::uuid;
  PERFORM FROM public.community_spaces s
    WHERE s.id=target AND s.is_class_group AND s.status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE invalid_parameter_value; END IF;

  IF p_action='group-roster' THEN
    search_term := lower(btrim(coalesce(p_data->>'query','')));
    IF length(search_term)>80 THEN RAISE invalid_parameter_value; END IF;
    WITH roster AS MATERIALIZED (
      -- Keep suspended members removable. A replacement account never inherits
      -- the old account's access, even when the contact is the same.
      SELECT m.contact_id,coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Member') AS name
      FROM public.community_memberships m JOIN public.contacts c ON c.id=m.contact_id
      WHERE m.space_id=target AND m.status='active' AND private.hhl_staff_allowed(true,c.id)
    ), candidates AS (
      SELECT a.contact_id,coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Member') AS name
      FROM public.client_access a JOIN public.contacts c ON c.id=a.contact_id
      WHERE a.status='active' AND a.user_id IS NOT NULL AND a.needs_onboarding_claim IS FALSE
        AND (strpos(lower(concat_ws(' ',c.first_name,c.last_name)),search_term)>0
             OR strpos(a.contact_id::text,search_term)>0)
        AND private.hhl_staff_allowed(true,c.id)
        AND NOT EXISTS (SELECT FROM roster r WHERE r.contact_id=c.id)
      ORDER BY name,a.contact_id LIMIT 25
    )
    SELECT jsonb_build_object(
      'members',coalesce((SELECT jsonb_agg(r ORDER BY name,contact_id) FROM roster r),'[]'),
      'candidates',coalesce((SELECT jsonb_agg(c ORDER BY name,contact_id) FROM candidates c),'[]')
    ) INTO result;
    RETURN result;
  END IF;

  person := (p_data->>'contact_id')::uuid;
  IF person IS NULL OR private.hhl_staff_allowed(true,person) IS NOT TRUE THEN
    RAISE insufficient_privilege;
  END IF;
  IF p_action='group-add' THEN
    SELECT a.user_id INTO account FROM public.client_access a
    WHERE a.contact_id=person AND a.status='active' AND a.user_id IS NOT NULL
      AND a.needs_onboarding_claim IS FALSE FOR SHARE;
    IF NOT FOUND THEN RAISE invalid_parameter_value; END IF;
    IF EXISTS (SELECT FROM public.community_memberships
               WHERE space_id=target AND contact_id=person AND user_id<>account AND status='active') THEN
      RAISE EXCEPTION 'group_account_changed' USING errcode='40001';
    END IF;
    INSERT INTO public.community_memberships AS m(space_id,user_id,contact_id)
      VALUES (target,account,person)
      ON CONFLICT (space_id,user_id) DO UPDATE
        SET status='active',contact_id=excluded.contact_id,joined_at=now(),left_at=NULL
        WHERE m.status<>'active' OR m.contact_id IS DISTINCT FROM excluded.contact_id;
  ELSIF p_action='group-remove' THEN
    UPDATE public.community_memberships SET status='removed',left_at=now()
      WHERE space_id=target AND contact_id=person AND status='active';
  ELSE
    RAISE invalid_parameter_value;
  END IF;
  RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION private.hhl_group_operation(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;

-- The existing versioned class-save is still the only class writer. An
-- omitted group_id preserves the restriction for older staff clients.
ALTER FUNCTION private.hhl_event_operations(text,jsonb) RENAME TO hhl_operations_before_groups;
REVOKE ALL ON FUNCTION private.hhl_operations_before_groups(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.hhl_event_operations(p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; target uuid;
BEGIN
  IF p_action IN ('group-create','group-roster','group-add','group-remove') THEN
    RETURN private.hhl_group_operation(p_action,p_data);
  END IF;
  result := private.hhl_operations_before_groups(p_action,p_data);
  IF p_action='overview' AND private.hhl_staff_allowed(true) IS TRUE THEN
    RETURN result || jsonb_build_object('groups',(
      SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) ORDER BY lower(s.name)),'[]')
      FROM public.community_spaces s WHERE s.is_class_group AND s.status='active'
    ));
  END IF;
  IF p_action='class-save' AND p_data ? 'group_id' THEN
    IF private.hhl_staff_allowed(true) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
    IF jsonb_typeof(p_data->'group_id') IS DISTINCT FROM 'string' THEN RAISE invalid_parameter_value; END IF;
    target := nullif(p_data->>'group_id','')::uuid;
    IF target IS NOT NULL AND NOT EXISTS (SELECT FROM public.community_spaces s
      WHERE s.id=target AND s.is_class_group AND s.status='active') THEN
      RAISE invalid_parameter_value;
    END IF;
    UPDATE private.hhl_group_classes SET group_id=target WHERE id=(result->>'id')::uuid;
    IF NOT FOUND THEN RAISE invalid_parameter_value; END IF;
  END IF;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION private.hhl_event_operations(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.hhl_event_operations(text,jsonb) TO authenticated;

-- Retain paid access, publication, recurrence, child/guardian and class type
-- rules. Schedule, direct registration and registered Zoom URL resolution all
-- call this projection, so removal immediately closes even a prior registration.
ALTER FUNCTION private.my_member_events() RENAME TO hhl_schedule_before_groups;
REVOKE ALL ON FUNCTION private.hhl_schedule_before_groups() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.my_member_events()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  WITH allowed AS MATERIALIZED (
    SELECT s.id FROM public.community_spaces s
    JOIN public.community_memberships m ON m.space_id=s.id AND m.status='active'
    JOIN public.client_access a ON a.user_id=m.user_id AND a.contact_id=m.contact_id
    WHERE m.user_id=auth.uid() AND s.is_class_group AND s.status='active'
      AND a.status='active' AND a.needs_onboarding_claim IS FALSE
  )
  SELECT coalesce(jsonb_agg(item ORDER BY ordinal),'[]')
  FROM jsonb_array_elements(private.hhl_schedule_before_groups()) WITH ORDINALITY AS events(item,ordinal)
  WHERE item->>'kind'<>'class' OR EXISTS (
    SELECT FROM private.hhl_group_classes c WHERE c.id=(item->>'id')::uuid
      AND (c.group_id IS NULL OR c.group_id IN (SELECT id FROM allowed))
  )
$$;
REVOKE ALL ON FUNCTION private.my_member_events() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.my_member_events() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
