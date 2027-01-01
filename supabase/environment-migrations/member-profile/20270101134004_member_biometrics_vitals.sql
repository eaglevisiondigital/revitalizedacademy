begin;

-- The intake snapshot is private. Resolve both identifiers from the signed-in
-- member and expose only the three readings used by Biometrics.
create function private.get_my_biometrics_vitals()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  cid uuid;
  mid uuid;
  vitals jsonb;
begin
  if actor is null or public.member_paid_access_allowed() is not true then
    raise insufficient_privilege;
  end if;

  select a.contact_id, a.membership_id into cid, mid
    from public.client_access a
    join public.client_memberships m on m.id = a.membership_id
    where a.user_id = actor and a.status = 'active'
      and a.needs_onboarding_claim is false and m.status = 'active';
  if cid is null or mid is null then
    raise insufficient_privilege;
  end if;

  vitals := private.member_intake_vitals_snapshot(cid, mid);
  return jsonb_build_object(
    'systolic', case when jsonb_typeof(vitals #> '{blood_pressure,systolic}') = 'number'
                     then vitals #> '{blood_pressure,systolic}' end,
    'diastolic', case when jsonb_typeof(vitals #> '{blood_pressure,diastolic}') = 'number'
                      then vitals #> '{blood_pressure,diastolic}' end,
    'resting_pulse', case when jsonb_typeof(vitals #> '{resting_pulse,value}') = 'number'
                          then vitals #> '{resting_pulse,value}' end
  );
end $$;

create function public.get_my_biometrics_vitals()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.get_my_biometrics_vitals()
$$;

revoke all on function private.get_my_biometrics_vitals(), public.get_my_biometrics_vitals()
  from public, anon, authenticated, service_role;
grant execute on function private.get_my_biometrics_vitals(), public.get_my_biometrics_vitals()
  to authenticated;

commit;
