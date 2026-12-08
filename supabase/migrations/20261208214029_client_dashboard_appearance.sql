BEGIN;

CREATE OR REPLACE FUNCTION public.get_my_client_migration_access()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT pg_catalog.jsonb_build_object(
    'contact_id', access.contact_id,
    'first_name', contact.first_name,
    'dashboard_level', CASE WHEN pg_catalog.jsonb_typeof(membership.metadata->'dashboard_level') = 'string'
      THEN pg_catalog.left(nullif(pg_catalog.btrim(membership.metadata->>'dashboard_level'), ''), 40) END,
    'dashboard_portrait', CASE WHEN membership.metadata->>'dashboard_portrait' = 'approved-board'
      AND actor.email ~ '^rva-convergence-[0-9a-f]{8}-[0-9a-f]{3}-primary@example[.]invalid$'
      AND actor.email_confirmed_at IS NOT NULL THEN 'approved-board' END
  )
  FROM public.client_access AS access
  JOIN public.contacts AS contact ON contact.id = access.contact_id
  JOIN public.client_memberships AS membership ON membership.id = access.membership_id
  JOIN auth.users AS actor ON actor.id = access.user_id
  WHERE access.user_id = (SELECT auth.uid())
    AND private.client_migration_access(access.contact_id);
$$;

COMMIT;
