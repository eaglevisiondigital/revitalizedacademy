-- Restore the read needed by the existing profile drawer on the isolated preview.
-- The existing active-session and contact-scope RLS policies still apply.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c WHERE c.oid = 'public.contact_tags'::regclass AND c.relrowsecurity
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policy p WHERE p.polrelid = 'public.contact_tags'::regclass
      AND p.polname = 'contact_tags_staff_select' AND p.polcmd = 'r'
      AND pg_get_expr(p.polqual, p.polrelid) LIKE '%private.staff_can_access_contact%'
  ) THEN
    RAISE EXCEPTION 'Scoped contact-tag RLS is required for the preview read grant';
  END IF;
END;
$$;

GRANT SELECT ON public.contact_tags TO authenticated;
