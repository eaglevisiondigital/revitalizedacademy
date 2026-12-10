CREATE OR REPLACE FUNCTION public.get_my_staff_access()
 RETURNS TABLE(role text, display_name text, status text, onboarding_status text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
  select sa.role, sa.display_name, sa.status, sa.onboarding_status
  from public.staff_access sa
  where sa.user_id = (select auth.uid())
  limit 1;
$function$

revoke all on function public.get_my_staff_access() from public, anon;
grant execute on function public.get_my_staff_access() to authenticated;
