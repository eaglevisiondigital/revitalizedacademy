-- Staff can correct their own observations of prior signatures. The original
-- evidence stays in the append-only journal. No portal acceptance is edited.
begin;

alter table private.enrollment_finance_actions drop constraint enrollment_finance_actions_action_check,
  add constraint enrollment_finance_actions_action_check
  check(action in ('receipt','credit','terms','plan','signature','access','withdraw_signature'));
create unique index one_withdrawal_per_staff_signature on private.enrollment_finance_actions
  ((payload->>'evidence_id')) where action='withdraw_signature';

-- Keep #480's agreement, terms, signer and guardian checks exactly as they
-- are. Only omit staff observations that were explicitly withdrawn.
do $patch$
declare
  body text:=pg_get_functiondef('private.staff_signature_satisfied(uuid)'::regprocedure);
  predicate text:='e.enrollment_terms=terms';
begin
  if array_length(string_to_array(body,predicate),1)<>2 then
    raise exception 'Review signature evidence matching before upgrading'; end if;
  execute replace(body,predicate,predicate||$filter$
        and not exists(select from private.enrollment_finance_actions w
          where w.activation_id=a.id and w.contact_id=a.contact_id and w.action='withdraw_signature'
            and w.payload->>'evidence_id'=e.id::text)$filter$);
end $patch$;

alter function private.record_enrollment_finance_action(uuid,uuid,text,text,jsonb,uuid) rename to record_before_signature_withdrawal;
revoke all on function private.record_before_signature_withdrawal(uuid,uuid,text,text,jsonb,uuid)
  from public,anon,authenticated,service_role;
create function private.record_enrollment_finance_action(p_contact_id uuid,p_activation_id uuid,p_action text,
  p_reason text,p_payload jsonb,p_nonce uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a public.journey_enrollment_activations; retry private.enrollment_finance_actions;
  original private.enrollment_finance_actions;
begin
  if p_action is distinct from 'withdraw_signature' then
    return private.record_before_signature_withdrawal(p_contact_id,p_activation_id,p_action,p_reason,p_payload,p_nonce);
  end if;
  perform private.require_enrollment_finance(p_contact_id);
  perform private.require_production_delivery_actor(auth.uid(),p_contact_id);
  p_reason:=btrim(p_reason);
  if p_nonce is null or coalesce(length(p_reason),0) not between 1 and 1000 or p_reason !~ '[^[:space:]]'
    or jsonb_typeof(p_payload) is distinct from 'object' or pg_column_size(p_payload)>4096
    or p_payload-array['evidence_id','expected_revision']::text[]<>'{}'::jsonb
    or jsonb_typeof(p_payload->'evidence_id') is distinct from 'string'
    or coalesce(p_payload->>'expected_revision','') !~ '^[0-9]{1,12}$' then
    raise exception 'Choose a recorded signature and give the reason for withdrawing it.' using errcode='22023';
  end if;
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
  if (p_payload->>'expected_revision')::bigint<>(select count(*) from private.enrollment_finance_actions
      where activation_id=a.id) then raise exception 'Enrollment changed. Review the history.' using errcode='40001'; end if;
  select * into original from private.enrollment_finance_actions
    where activation_id=a.id and contact_id=p_contact_id and action='signature'
      and evidence_id::text=p_payload->>'evidence_id';
  if not found or exists(select from private.enrollment_finance_actions
      where action='withdraw_signature' and payload->>'evidence_id'=original.evidence_id::text)
    then raise exception 'Choose current evidence for this enrollment.' using errcode='22023'; end if;
  insert into private.enrollment_finance_actions(activation_id,contact_id,actor,nonce,action,reason,payload,prior,currency,delta_cents)
    values(a.id,a.contact_id,auth.uid(),p_nonce,p_action,p_reason,p_payload,private.enrollment_finance_projection(a),original.currency,0);
  perform private.refresh_client_lifecycle(a.id);
  return private.enrollment_finance_context(p_contact_id);
end $$;
revoke all on function private.record_enrollment_finance_action(uuid,uuid,text,text,jsonb,uuid)
  from public,anon,authenticated,service_role;
grant execute on function private.record_enrollment_finance_action(uuid,uuid,text,text,jsonb,uuid) to authenticated;
commit;
