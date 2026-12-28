-- Install after #412. Keep scheduler and general CRM privileges unchanged.
BEGIN;

-- Staff managers keep their existing HHL contact scope. Coaches need active
-- coaching permissions and an assignment for each client on a roster.
CREATE FUNCTION private.hhl_group_access(p_contact uuid DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT auth.uid() IS NOT NULL AND (
    (private.hhl_staff_allowed(false) IS TRUE AND private.hhl_staff_allowed(true,p_contact) IS TRUE)
    OR (
      private.active_staff_session() IS TRUE
      AND private.staff_has_permission(auth.uid(),'coaching.manage') IS TRUE
      AND EXISTS (SELECT FROM public.staff_access
                  WHERE user_id=auth.uid() AND role='coach' AND status='active'
                    AND onboarding_status IN ('complete','waived'))
      AND (p_contact IS NULL OR private.habit_staff_access(p_contact,true,false) IS TRUE)
    )
  )
$$;
REVOKE ALL ON FUNCTION private.hhl_group_access(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- The list deliberately omits session data, team meetings and contact records.
CREATE FUNCTION private.my_managed_groups()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF private.hhl_group_access() IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  RETURN (
    SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'group_type',group_type)
      ORDER BY lower(name)), '[]'::jsonb)
    FROM public.community_spaces WHERE is_class_group AND status='active'
      AND (created_by=auth.uid() OR private.hhl_staff_allowed(true) IS TRUE)
  );
END $$;
CREATE FUNCTION public.my_managed_groups()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.my_managed_groups()
$$;
REVOKE ALL ON FUNCTION private.my_managed_groups(), public.my_managed_groups()
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.my_managed_groups(), public.my_managed_groups() TO authenticated;

-- Keep #412's shared writer. Check group ownership before reading a roster,
-- and apply the same scoped predicate to search, membership and writes.
CREATE OR REPLACE FUNCTION private.hhl_group_operation(p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
  target uuid;
  person uuid;
  account uuid;
  label text;
  search_term text;
  result jsonb;
BEGIN
  IF private.hhl_group_access() IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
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
    WHERE s.id=target AND s.is_class_group AND s.status='active'
      AND (s.created_by=auth.uid() OR private.hhl_staff_allowed(true) IS TRUE) FOR UPDATE;
  IF NOT FOUND THEN RAISE invalid_parameter_value; END IF;

  IF p_action='group-roster' THEN
    search_term := lower(btrim(coalesce(p_data->>'query','')));
    IF length(search_term)>80 THEN RAISE invalid_parameter_value; END IF;
    WITH roster AS MATERIALIZED (
      -- Keep suspended members removable. A replacement account never inherits
      -- the old account's access, even when the contact is the same.
      SELECT m.contact_id,coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Member') AS name
      FROM public.community_memberships m JOIN public.contacts c ON c.id=m.contact_id
      WHERE m.space_id=target AND m.status='active' AND private.hhl_group_access(c.id)
    ), candidates AS (
      SELECT a.contact_id,coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Member') AS name
      FROM public.client_access a JOIN public.contacts c ON c.id=a.contact_id
      WHERE a.status='active' AND a.user_id IS NOT NULL AND a.needs_onboarding_claim IS FALSE
        AND (strpos(lower(concat_ws(' ',c.first_name,c.last_name)),search_term)>0
             OR strpos(a.contact_id::text,search_term)>0)
        AND private.hhl_group_access(c.id)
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
  IF person IS NULL OR private.hhl_group_access(person) IS NOT TRUE THEN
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

NOTIFY pgrst,'reload schema';
COMMIT;
