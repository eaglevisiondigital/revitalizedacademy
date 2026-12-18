-- TEST only, after hhl_class_groups. The older synthetic walkthrough has a
-- separate limited schedule for two unpaid accounts. Preserve its fixture and
-- keep every group-linked class out of that alternate read path.
BEGIN;
ALTER FUNCTION public.hhl_test_member_events() SET SCHEMA private;
ALTER FUNCTION private.hhl_test_member_events() RENAME TO hhl_test_before_groups;
REVOKE ALL ON FUNCTION private.hhl_test_before_groups() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.hhl_test_member_events()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce(jsonb_agg(item ORDER BY ordinal),'[]')
  FROM jsonb_array_elements(private.hhl_test_before_groups()) WITH ORDINALITY AS events(item,ordinal)
  WHERE item->>'kind'<>'class' OR EXISTS (
    SELECT FROM private.hhl_group_classes c WHERE c.id=(item->>'id')::uuid AND c.group_id IS NULL
  )
$$;
CREATE FUNCTION public.hhl_test_member_events()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.hhl_test_member_events()
$$;
REVOKE ALL ON FUNCTION private.hhl_test_member_events(),public.hhl_test_member_events()
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.hhl_test_member_events(),public.hhl_test_member_events() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
