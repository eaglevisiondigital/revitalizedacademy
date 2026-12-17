-- TEST only. This branch's old owner walkthrough has a fixed two-person
-- roster. Keep it intact and include the dedicated synthetic plan for its
-- review owner. No change to paid access, progress, or any user permissions.
BEGIN;
DO $$
BEGIN
  IF to_regprocedure('public.hhl_test_member_events()') IS NULL OR
     position('68141214-0000-4000-8000-000000000001' IN
       pg_get_functiondef('private.habit_assignment_targets()'::regprocedure))=0 OR
     NOT EXISTS (SELECT FROM public.program_product_plans WHERE plan_code='hpg-dec17-review'
       AND program_code='hpg-dec17-preview' AND metadata->>'synthetic'='true') THEN
    RAISE EXCEPTION 'Expected the isolated TEST review fixtures';
  END IF;
END $$;
ALTER FUNCTION private.habit_assignment_targets() RENAME TO habit_targets_before_hpg_test;
REVOKE ALL ON FUNCTION private.habit_targets_before_hpg_test() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.habit_assignment_targets()
RETURNS TABLE(contact_id uuid,member_name text,program_code text,program_name text,
  plan_code text,plan_name text,phase_id uuid,phase_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT * FROM private.habit_targets_before_hpg_test()
  UNION ALL
  SELECT a.contact_id,coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'TEST member'),
    m.program_code,program.name,m.plan_code,p.display_name,NULL::uuid,NULL::text
  FROM public.client_access a JOIN public.contacts c ON c.id=a.contact_id
  JOIN public.client_memberships m ON m.id=a.membership_id AND m.status='active'
  JOIN public.program_product_plans p ON p.plan_code=m.plan_code AND p.program_code=m.program_code
  JOIN public.program_catalog program ON program.program_code=p.program_code
  JOIN auth.users u ON u.id=a.user_id AND u.email LIKE 'rva-dec-plan-%@example.invalid'
  WHERE a.status='active' AND p.plan_code='hpg-dec17-review' AND m.program_code='hpg-dec17-preview'
    AND m.metadata->>'synthetic'='true' AND p.metadata->>'synthetic'='true'
    AND auth.uid()='68141214-0000-4000-8000-000000000001' AND private.can_manage_plan_habits()
    AND private.habit_staff_access(c.id,true,false)
  ORDER BY 2,1
$$;
REVOKE ALL ON FUNCTION private.habit_assignment_targets() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.habit_assignment_targets() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
