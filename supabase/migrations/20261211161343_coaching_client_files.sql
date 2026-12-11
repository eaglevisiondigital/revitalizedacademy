-- Depends on private.coaching_member_entitled(uuid). No CRM tags are modified.
CREATE OR REPLACE FUNCTION private.coaching_file_member_entitled(p_contact_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT private.coaching_member_entitled(p_contact_id) AND NOT EXISTS (
    SELECT 1 FROM public.household_members child
    WHERE child.contact_id = p_contact_id AND child.status = 'active'
      AND (child.date_of_birth > (current_date - interval '18 years')::date OR
        (child.date_of_birth IS NULL AND child.relationship_type IN ('child', 'dependent')))
  )
$$;
REVOKE ALL ON FUNCTION private.coaching_file_member_entitled(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.member_can_read_workspace_files(p_contact_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT private.client_migration_access(p_contact_id) OR EXISTS (
    SELECT 1 FROM public.client_access ca
    WHERE ca.contact_id = p_contact_id AND ca.user_id = (SELECT auth.uid())
      AND ca.status = 'active' AND NOT ca.needs_onboarding_claim
      AND private.coaching_file_member_entitled(ca.contact_id)
  )
$$;
REVOKE ALL ON FUNCTION private.member_can_read_workspace_files(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.member_can_read_workspace_files(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.coach_can_share_workspace_file(p_contact_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT private.staff_in_client_file_care_team(p_contact_id)
     AND private.staff_can_access_contact((SELECT auth.uid()), p_contact_id)
     AND private.staff_can_manage_document_category('coaching')
     AND private.coaching_file_member_entitled(p_contact_id)
$$;
REVOKE ALL ON FUNCTION private.coach_can_share_workspace_file(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.coach_can_share_workspace_file(uuid) TO authenticated;

ALTER POLICY client_workspace_document_insert ON public.client_documents
WITH CHECK (
  NOT client_workspace OR (
    private.staff_in_client_file_care_team(contact_id)
    AND private.staff_can_manage_document_category(category)
    AND uploaded_by_user_id = (SELECT auth.uid())
    AND (EXISTS (
      SELECT 1 FROM public.contact_tags tag
      WHERE tag.contact_id = client_documents.contact_id AND tag.tag = 'client'
    ) OR (category = 'coaching' AND private.coach_can_share_workspace_file(contact_id)))
  )
);

ALTER POLICY client_workspace_document_read ON public.client_documents
USING (
  NOT client_workspace OR private.staff_in_client_file_care_team(contact_id)
    OR (member_visible AND status = 'active' AND private.member_can_read_workspace_files(contact_id))
);

CREATE OR REPLACE VIEW public.my_client_files WITH (security_invoker = true) AS
SELECT id, title, description, category, original_filename, storage_path, created_at
FROM public.client_documents
WHERE client_workspace AND member_visible AND status = 'active'
  AND private.member_can_read_workspace_files(contact_id);

CREATE OR REPLACE FUNCTION public.get_my_client_file_access()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT pg_catalog.jsonb_build_object(
    'can_read', count(*) > 0,
    'can_upload', coalesce(bool_or(private.client_migration_access(ca.contact_id)), false)
  )
  FROM public.client_access ca
  WHERE ca.user_id = (SELECT auth.uid()) AND private.member_can_read_workspace_files(ca.contact_id)
$$;
REVOKE ALL ON FUNCTION public.get_my_client_file_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_client_file_access() TO authenticated;
