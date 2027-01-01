-- A scoped exception to the normal order, never a payment or signature.
-- Keep the journal append-only. Separate the live grant so a later refund
-- cannot revive an exception that already ended with normal enrollment.
begin;

alter table private.enrollment_finance_actions drop constraint enrollment_finance_actions_action_check,
  add constraint enrollment_finance_actions_action_check
  check(action in ('receipt','credit','terms','plan','signature','access'));
create table private.enrollment_early_access (
  issued_seq bigint primary key references private.enrollment_finance_actions(seq),
  activation_id uuid not null references public.journey_enrollment_activations(id),
  membership_id uuid not null references public.client_memberships(id),
  user_id uuid not null references auth.users(id),
  ended_at timestamptz,
  revoked_seq bigint unique references private.enrollment_finance_actions(seq),
  check (revoked_seq is null or ended_at is not null)
);
create unique index one_open_enrollment_grant on private.enrollment_early_access(activation_id) where ended_at is null;
alter table private.enrollment_early_access enable row level security;
revoke all on private.enrollment_early_access from public,anon,authenticated,service_role;

-- Access may precede both gates only for the same already verified and
-- claimed adult. Never waive family, secondary signer or account controls.
create function private.early_access_member(a public.journey_enrollment_activations)
returns uuid language plpgsql stable security definer set search_path='' as $$
declare family boolean; member uuid;
begin
  if private.enrollment_identity_issue(a) is not null or
     private.production_client_agreement_publication_released() is not true or
     exists(select from public.household_members h where h.contact_id=a.contact_id and
       (h.relationship_type in ('child','dependent') or h.guardian_contact_id is not null)) or
     exists(select from public.client_agreements g where g.activation_id=a.id and
       (g.required_client_signatures<>1 or g.status='declined' or nullif(trim(g.merge_values->>'secondary_client_name'),'') is not null)) or
     exists(select from private.agreement_signer_invitations i where i.activation_id=a.id and i.revoked_at is null)
     then return null; end if;
  if to_regclass('private.family_members') is not null then
    execute 'select exists(select from private.family_members where contact_id=$1)' into family using a.contact_id;
    if family then return null; end if;
  end if;
  select ca.user_id into member from public.client_access ca
    join public.client_memberships m on m.id=ca.membership_id and m.primary_contact_id=ca.contact_id
    join public.profiles p on p.user_id=ca.user_id and p.contact_id=ca.contact_id
    where m.activation_id=a.id and ca.contact_id=a.contact_id and not ca.needs_onboarding_claim
      and ca.status in ('invited','onboarding','active','ready','payment_suspended')
      and (m.status in ('pending','active') or (ca.status='payment_suspended' and m.status='paused'))
      and not exists(select from public.staff_access s where s.user_id=ca.user_id);
  return member;
end $$;

create function private.has_early_access(a public.journey_enrollment_activations)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from private.enrollment_early_access g
    join public.client_access ca on ca.membership_id=g.membership_id and ca.user_id=g.user_id
    where g.activation_id=a.id and g.ended_at is null and ca.contact_id=a.contact_id
      and private.early_access_member(a)=g.user_id)
$$;

alter function private.enrollment_gates_complete(public.journey_enrollment_activations) rename to ordinary_enrollment_gates;
create function private.enrollment_gates_complete(a public.journey_enrollment_activations)
returns boolean language sql stable security definer set search_path='' as $$
  select private.ordinary_enrollment_gates(a) or private.has_early_access(a)
$$;

alter function private.refresh_client_lifecycle(uuid) rename to project_client_lifecycle;
create function private.refresh_client_lifecycle(p_activation uuid)
returns void language plpgsql security definer set search_path='' as $$
declare a public.journey_enrollment_activations;
begin
  select * into a from public.journey_enrollment_activations where id=p_activation for update;
  if not found then return; end if;
  if exists(select from private.enrollment_early_access where activation_id=a.id and ended_at is null)
     and (private.ordinary_enrollment_gates(a) or not private.has_early_access(a)) then
    update private.enrollment_early_access set ended_at=clock_timestamp() where activation_id=a.id and ended_at is null;
  end if;
  perform private.project_client_lifecycle(a.id);
end $$;

alter function private.enrollment_finance_projection(public.journey_enrollment_activations) rename to finance_before_early_access;
create function private.enrollment_finance_projection(a public.journey_enrollment_activations)
returns jsonb language sql stable security definer set search_path='' as $$
  select private.finance_before_early_access(a)||jsonb_build_object(
    'early_access',private.has_early_access(a),
    'can_adjust_access',private.staff_action_allowed(auth.uid(),'membership.access_override',a.contact_id))
$$;

alter function private.record_enrollment_finance_action(uuid,uuid,text,text,jsonb,uuid) rename to record_before_early_access;
revoke all on function private.record_before_early_access(uuid,uuid,text,text,jsonb,uuid) from public,anon,authenticated,service_role;
create function private.record_enrollment_finance_action(p_contact_id uuid,p_activation_id uuid,p_action text,
  p_reason text,p_payload jsonb,p_nonce uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a public.journey_enrollment_activations; retry private.enrollment_finance_actions;
  member uuid; membership uuid; event_seq bigint; granting boolean; existing boolean;
begin
  if p_action is distinct from 'access' then
    return private.record_before_early_access(p_contact_id,p_activation_id,p_action,p_reason,p_payload,p_nonce);
  end if;
  perform private.require_enrollment_finance(p_contact_id);
  if private.staff_action_allowed(auth.uid(),'membership.access_override',p_contact_id) is not true then
    raise exception 'Membership access override permission required' using errcode='42501'; end if;
  p_reason:=btrim(p_reason);
  if p_nonce is null or coalesce(length(p_reason),0) not between 1 and 1000 or p_reason !~ '[^[:space:]]'
    or jsonb_typeof(p_payload) is distinct from 'object' or pg_column_size(p_payload)>4096
    or p_payload-array['grant','expected_revision']::text[]<>'{}'::jsonb
    or jsonb_typeof(p_payload->'grant') is distinct from 'boolean'
    or coalesce(p_payload->>'expected_revision','') !~ '^[0-9]{1,12}$'
    then raise exception 'Choose grant or revoke and give a reason.' using errcode='22023'; end if;
  perform 1 from public.contacts where id=p_contact_id for update;
  select * into a from public.journey_enrollment_activations where id=p_activation_id and contact_id=p_contact_id for update;
  if not found then raise exception 'Enrollment not available for this contact' using errcode='42501'; end if;
  select * into retry from private.enrollment_finance_actions where nonce=p_nonce;
  if found then
    if (retry.actor,retry.activation_id,retry.action,retry.payload,retry.reason)
      is distinct from (auth.uid(),a.id,p_action,p_payload,p_reason)
      then raise exception 'Action reference already used' using errcode='23505'; end if;
    return private.enrollment_finance_context(p_contact_id);
  end if;
  granting:=(p_payload->>'grant')::boolean;
  existing:=exists(select from private.enrollment_early_access where activation_id=a.id and ended_at is null);
  if granting=existing or (p_payload->>'expected_revision')::bigint<>(select count(*) from private.enrollment_finance_actions
       where activation_id=a.id) then raise exception 'Enrollment changed. Review access.' using errcode='40001'; end if;
  if granting then
    select membership_id into membership from public.client_access where contact_id=a.contact_id for update;
    member:=private.early_access_member(a);
    if member is null or a.currency is null then
      raise exception 'Check the verified account, active membership, currency and required signers before granting early access.'
        using errcode='22023'; end if;
    if private.ordinary_enrollment_gates(a) then raise exception 'Enrollment already meets the normal requirements.'
      using errcode='22023'; end if;
  end if;
  insert into private.enrollment_finance_actions(activation_id,contact_id,actor,nonce,action,reason,payload,prior,currency,delta_cents)
    values(a.id,a.contact_id,auth.uid(),p_nonce,p_action,p_reason,p_payload,private.enrollment_finance_projection(a),a.currency,0)
    returning seq into event_seq;
  if granting then
    insert into private.enrollment_early_access(issued_seq,activation_id,membership_id,user_id)
      values(event_seq,a.id,membership,member);
  else
    update private.enrollment_early_access set ended_at=clock_timestamp(),revoked_seq=event_seq
      where activation_id=a.id and ended_at is null;
  end if;
  perform private.refresh_client_lifecycle(a.id);
  if granting and not exists(select from public.client_access ca join public.client_memberships m on m.id=ca.membership_id
       where ca.contact_id=a.contact_id and ca.user_id=member and m.activation_id=a.id
         and ca.status='active' and m.status='active' and not ca.needs_onboarding_claim)
    then raise exception 'Access did not activate. Review account restrictions.' using errcode='22023'; end if;
  return private.enrollment_finance_context(p_contact_id);
end $$;
revoke all on function private.early_access_member(public.journey_enrollment_activations),
 private.has_early_access(public.journey_enrollment_activations),
 private.ordinary_enrollment_gates(public.journey_enrollment_activations),
 private.enrollment_gates_complete(public.journey_enrollment_activations),
 private.project_client_lifecycle(uuid),private.refresh_client_lifecycle(uuid),
 private.finance_before_early_access(public.journey_enrollment_activations),
 private.enrollment_finance_projection(public.journey_enrollment_activations),
 private.record_enrollment_finance_action(uuid,uuid,text,text,jsonb,uuid)
 from public,anon,authenticated,service_role;
grant execute on function private.record_enrollment_finance_action(uuid,uuid,text,text,jsonb,uuid) to authenticated;

-- Do not represent the exception as completion in the member card. Keep
-- the actual payment button and agreement review available in either order.
alter function private.enrollment_payment_summary(public.journey_enrollment_activations) rename to summary_before_early_access;
create function private.enrollment_payment_summary(a public.journey_enrollment_activations)
returns jsonb language sql stable strict security definer set search_path='' as $$
  select private.summary_before_early_access(a)||
    case when private.has_early_access(a) then '{"early_access":true,"requirements_complete":false}'::jsonb else '{}'::jsonb end
$$;
revoke all on function private.enrollment_payment_summary(public.journey_enrollment_activations),
 private.summary_before_early_access(public.journey_enrollment_activations) from public,anon,authenticated,service_role;

-- Preserve every contract and amount check while allowing the active member
-- who is still waiting for the first signing payment to use their invoice.
-- Reject drift instead of overwriting a newer binding.
do $patch$
declare
  body text:=pg_get_functiondef('private.binding_before_finance(public.journey_enrollment_activations)'::regprocedure);
  old_state text:=$before$a.access_status IS DISTINCT FROM 'pending'$before$;
  old_account text:=$before$m.status='pending'
      AND access.status IN ('invited','onboarding')$before$;
begin
  if array_length(string_to_array(body,old_state),1)<>2 or array_length(string_to_array(body,old_account),1)<>2 then
    raise exception 'Review Intensive invoice binding before enabling early access'; end if;
  body:=replace(body,old_state,$after$(a.access_status IS DISTINCT FROM 'pending' AND NOT private.has_early_access(a))$after$);
  execute replace(body,old_account,$after$((m.status='pending' AND access.status IN ('invited','onboarding'))
        OR (m.status='active' AND access.status='active' AND private.has_early_access(a)))$after$);
end $patch$;

commit;
