-- Managed TEST only, PR 396. Keep the initial assignment RPC first-write-only.
-- An explicit transfer needs the previous advocate and the exact version shown.
begin;

-- Limit this action to CRM leads previously assigned through the owner action.
-- Neither an Office-created contact nor a tracked conversion is transferable here.
create function private.is_manual_advocate_lead(p_contact_id uuid, p_current uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (
    select 1 from public.contacts c
    join private.affiliate_lead_owners o on o.contact_id=c.id
    where c.id=p_contact_id and c.record_kind='crm'
      and c.lifecycle_stage in ('lead','assessment_lead','webinar_lead')
      and o.affiliate_user_id=p_current and o.source_surface='manual'
      and o.first_conversion_id is null
      and not exists (select from private.affiliate_conversions v where v.contact_id=c.id)
      and exists (select from private.affiliate_manual_assignment_history h
        where h.contact_id=c.id and h.affiliate_user_id=p_current)
  );
$$;
revoke all on function private.is_manual_advocate_lead(uuid,uuid) from public,anon,authenticated,service_role;

-- Preserve the existing read permissions and the public label. Only an approved
-- owner receives the information needed to confirm a handoff.
create or replace function public.staff_affiliate_contact_assignment(p_contact_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  approved boolean;
begin
  if actor is null or private.staff_can_access_contact(actor,p_contact_id) is not true
  then raise exception 'affiliate_assignment_denied' using errcode='42501'; end if;
  if not exists (select from public.contacts c where c.id=p_contact_id and c.record_kind='crm')
  then raise exception 'crm_contact_required' using errcode='P0002'; end if;
  approved := private.can_assign_affiliate_contact(actor);

  return jsonb_build_object(
    'owner', (
      select jsonb_build_object('label',coalesce(r.display_name,r.referral_code),
        'source_surface',o.source_surface,'assigned_at',o.acquired_at)
        || case when approved and private.is_manual_advocate_lead(o.contact_id,o.affiliate_user_id)
          then jsonb_build_object('id',o.affiliate_user_id,'revision',o.revision,'can_reassign',true)
          else '{}'::jsonb end
      from private.affiliate_lead_owners o
      join private.affiliate_memberships m on m.user_id=o.affiliate_user_id
      join public.referral_profiles r on r.id=m.referral_profile_id
      where o.contact_id=p_contact_id
    ),
    'eligible_affiliates', case when approved then (
      select coalesce(jsonb_agg(jsonb_build_object('id',m.user_id,'label',coalesce(r.display_name,r.referral_code))
        order by coalesce(r.display_name,r.referral_code),m.user_id),'[]'::jsonb)
      from private.affiliate_memberships m join public.referral_profiles r on r.id=m.referral_profile_id
      where private.affiliate_referral_authority(m.user_id)
    ) else null end
  );
end;
$$;
revoke all on function public.staff_affiliate_contact_assignment(uuid) from public,anon,service_role;
grant execute on function public.staff_affiliate_contact_assignment(uuid) to authenticated;

create function private.staff_reassign_affiliate_contact(
  p_contact_id uuid, p_expected_affiliate_user_id uuid, p_expected_revision bigint, p_affiliate_user_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  previous private.affiliate_lead_owners;
  saved_at timestamptz;
begin
  if actor is null or private.can_assign_affiliate_contact(actor) is not true
    or private.staff_can_access_contact(actor,p_contact_id) is not true
  then raise exception 'affiliate_assignment_denied' using errcode='42501'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('affiliate-owner:'||p_contact_id::text,0));
  select o.* into previous from private.affiliate_lead_owners o
    join public.contacts c on c.id=o.contact_id
    where o.contact_id=p_contact_id for update of o,c;
  if not found or previous.affiliate_user_id is distinct from p_expected_affiliate_user_id
    or previous.revision is distinct from p_expected_revision
  then raise exception 'advocate_assignment_changed' using errcode='40001'; end if;

  if private.can_assign_affiliate_contact(actor) is not true
     or private.staff_can_access_contact(actor,p_contact_id) is not true
     or private.is_manual_advocate_lead(p_contact_id,previous.affiliate_user_id) is not true
  then raise exception 'affiliate_assignment_denied' using errcode='42501'; end if;
  if p_affiliate_user_id is null or p_affiliate_user_id=previous.affiliate_user_id
     or private.affiliate_referral_authority(p_affiliate_user_id) is not true
  then raise exception 'different_active_affiliate_required' using errcode='22023'; end if;

  -- Keep the earlier history and referral attribution. No CRM reassignment,
  -- note or task transfer, appointment edit, or outbound message.
  saved_at := clock_timestamp();
  update private.affiliate_lead_owners set affiliate_user_id=p_affiliate_user_id,
    acquired_at=saved_at,revision=previous.revision+1
    where contact_id=p_contact_id;
  insert into private.affiliate_manual_assignment_history(contact_id,affiliate_user_id,assigned_by,assigned_at)
    values(p_contact_id,p_affiliate_user_id,actor,saved_at);
  return jsonb_build_object('contact_id',p_contact_id,'previous_affiliate_user_id',previous.affiliate_user_id,
    'affiliate_user_id',p_affiliate_user_id,'changed',true,'revision',previous.revision+1,'assigned_at',saved_at);
end;
$$;

create function public.staff_reassign_affiliate_contact(
  p_contact_id uuid, p_expected_affiliate_user_id uuid, p_expected_revision bigint, p_affiliate_user_id uuid
) returns jsonb language sql security invoker set search_path = '' as $$
  select private.staff_reassign_affiliate_contact(p_contact_id,p_expected_affiliate_user_id,
    p_expected_revision,p_affiliate_user_id);
$$;
revoke all on function private.staff_reassign_affiliate_contact(uuid,uuid,bigint,uuid) from public,anon,service_role;
revoke all on function public.staff_reassign_affiliate_contact(uuid,uuid,bigint,uuid) from public,anon,service_role;
grant execute on function private.staff_reassign_affiliate_contact(uuid,uuid,bigint,uuid) to authenticated;
grant execute on function public.staff_reassign_affiliate_contact(uuid,uuid,bigint,uuid) to authenticated;
commit;
