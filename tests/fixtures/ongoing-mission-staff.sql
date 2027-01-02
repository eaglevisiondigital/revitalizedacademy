-- Local test only. This fixture follows member-days.sql and member_local_days.
-- Supply an active membership without the separate enrollment system. The
-- real staff permissions and assignment scope still run under the coach role.
create or replace function private.health_mission_staff_membership(uuid, boolean)
returns uuid language sql stable security definer set search_path='' as $$
  select ca.membership_id
    from public.client_access ca join public.client_memberships m on m.id=ca.membership_id
    join public.client_coach_assignments a on a.contact_id=ca.contact_id
    where ca.contact_id=$1 and ca.status='active' and not ca.needs_onboarding_claim
      and m.status='active' and a.coach_user_id=auth.uid()
      and (a.membership_id is null or a.membership_id=ca.membership_id)
      and a.status='active' and a.ended_at is null
      and private.habit_staff_access($1,$2,false);
$$;

-- Staff reader and invoker contracts from the member app.
CREATE OR REPLACE FUNCTION private.get_client_health_mission(p_contact_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  membership_id uuid;
  can_manage boolean;
  can_view_completion boolean;
BEGIN
  membership_id := private.health_mission_staff_membership(p_contact_id, false);
  IF membership_id IS NULL THEN
    RAISE EXCEPTION 'Health Mission is outside the current staff scope' USING ERRCODE = '42501';
  END IF;
  can_manage := private.health_mission_staff_membership(p_contact_id, true) IS NOT NULL;
  can_view_completion := private.habit_staff_access(p_contact_id, false, true);
  RETURN coalesce(private.health_mission_snapshot(p_contact_id, membership_id, can_manage, can_view_completion),
    jsonb_build_object('can_manage', can_manage, 'can_edit_start', can_manage,
      'can_view_completion', can_view_completion, 'milestones', '[]'::jsonb));
END;
$function$;
CREATE OR REPLACE FUNCTION public.get_client_health_mission(p_contact_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$ SELECT private.get_client_health_mission(p_contact_id); $function$;
CREATE OR REPLACE FUNCTION public.set_client_health_mission(p_contact_id uuid, p_starts_on date, p_milestones jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$ SELECT private.set_client_health_mission(p_contact_id, p_starts_on, p_milestones); $function$;
revoke all on function private.get_client_health_mission(uuid), private.set_client_health_mission(uuid,date,jsonb),
  public.get_client_health_mission(uuid), public.set_client_health_mission(uuid,date,jsonb) from public,anon,service_role;
grant usage on schema private to authenticated;
grant execute on function private.get_client_health_mission(uuid), private.set_client_health_mission(uuid,date,jsonb),
  public.get_client_health_mission(uuid), public.set_client_health_mission(uuid,date,jsonb) to authenticated;
