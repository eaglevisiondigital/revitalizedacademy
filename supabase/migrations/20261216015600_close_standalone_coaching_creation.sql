-- All new coaching assignments use Manage Billing. Keep historical amounts,
-- links and the existing payer/worker lifecycle intact. The isolated billing
-- bridge has never installed the standalone coaching system.
do $migration$
begin
  if to_regclass('private.coaching_memberships') is null then return; end if;

  alter function public.staff_coaching_membership(text,uuid,jsonb) set schema private;
  revoke all on function private.staff_coaching_membership(text,uuid,jsonb)
    from public, anon, authenticated, service_role;

  create function public.staff_coaching_membership(p_action text, p_contact uuid, p_data jsonb)
  returns jsonb language plpgsql security definer set search_path='' as $staff$
  begin
    if p_action is null or p_action not in ('list','link','cancel') then
      raise exception 'Use Manage Billing for new coaching subscriptions' using errcode='42501';
    end if;
    -- The original function checks the authenticated actor, finance permission,
    -- contact scope, mode and membership before returning or changing a row.
    return private.staff_coaching_membership(p_action,p_contact,p_data);
  end;
  $staff$;

  revoke all on function public.staff_coaching_membership(text,uuid,jsonb)
    from public, anon, authenticated, service_role;
  grant execute on function public.staff_coaching_membership(text,uuid,jsonb) to authenticated;
end;
$migration$;
