-- Staff assignments already capture names at save time. Project only those
-- receipts for a single visible staff assignment, never the underlying audit.
begin;

create function public.staff_get_affiliate_assignment_history(p_contact_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_office_assignment_staff();
  -- Same scope, privacy holds and current manual receipt as the staff list.
  -- Do not disclose whether an unavailable or out-of-scope contact exists.
  if private.office_staff_assignment(p_contact_id) is null then
    raise exception 'This assignment is no longer available.' using errcode='P0002';
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'action', a.action,
      'assigned_by_name', nullif(btrim(a.new_value->>'assigned_by_name'),''),
      'previous_advocate_name', case when a.action='affiliate_lead_reassigned' then
        coalesce(nullif(btrim(a.new_value->>'previous_advocate_name'),''),
                 nullif(btrim(a.previous_value->>'advocate_name'),'')) end,
      'advocate_name', nullif(btrim(a.new_value->>'advocate_name'),''),
      'assigned_at', a.created_at
    ) order by a.created_at desc,a.id desc),'[]'::jsonb)
    from public.staff_access_audit a
    where a.action in ('affiliate_lead_assigned','affiliate_lead_reassigned')
      and a.new_value->>'contact_id'=p_contact_id::text
      and a.new_value->>'affiliate_user_id'=a.staff_user_id::text
      and a.new_value->>'assigned_by'=a.actor_user_id::text
  );
end;
$$;

revoke all on function public.staff_get_affiliate_assignment_history(uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.staff_get_affiliate_assignment_history(uuid) to authenticated;

commit;
