-- Rollback only. Load fixtures.sql, the annual TEST catalog and migration first.
-- Only synthetic drafts change. No signed document, payment or external send changes.
create function pg_temp.prove_staff_signature_evidence() returns jsonb language plpgsql as $proof$
declare
  f jsonb; actor uuid; member uuid; actor_email text;
  original jsonb; accepted jsonb; original_activation jsonb; a uuid; agreement uuid;
  paper_contact uuid; paper_activation uuid; paper_agreement uuid; paper_state jsonb;
  payload jsonb; invalid jsonb; v_reason constant text:='TEST prior signature verified';
  receipt uuid; v_nonce uuid:=gen_random_uuid(); role_name text;
begin
  if (select provider_mode from private.payment_configuration where singleton) is distinct from 'sandbox'
    then raise exception 'Synthetic sandbox required'; end if;
  foreach role_name in array array['anon','authenticated','service_role'] loop
    if has_table_privilege(role_name,'private.staff_signature_evidence','select,insert,update,delete')
      or has_function_privilege(role_name,'private.record_staff_signature(uuid,uuid,jsonb,text,uuid)','execute')
      or has_function_privilege(role_name,'private.staff_signature_satisfied(uuid)','execute')
      then raise exception 'Client role has direct staff evidence privilege'; end if;
  end loop;
  f:=pg_temp.signed_enrollment('total_wellness_12_annual','CA',true);
  actor:=(f->>'staff_id')::uuid;
  member:=(f->>'member_id')::uuid;
  a:=(f->>'activation_id')::uuid;
  agreement:=(f->>'agreement_id')::uuid;
  select email into strict actor_email from auth.users where users.id=actor and email like '%@example.invalid';
  select to_jsonb(g),to_jsonb(s) into strict original,accepted from public.client_agreements g
    join public.agreement_acceptances s on s.client_agreement_id=g.id and s.id=(f->>'accepted_id')::uuid
    where g.id=agreement and g.activation_id=a and g.status='signed' and g.template_version like '%-CAD-R2';
  select to_jsonb(x) into strict original_activation from public.journey_enrollment_activations x where x.id=a;
  if not exists(select from public.client_agreements g where g.id=(f->>'withdrawn_id')::uuid and g.status='not_sent')
    or private.staff_signature_satisfied(a) is not true
    or private.staff_signature_satisfied(gen_random_uuid()) is not false
    then raise exception 'Current signed R2 and withdrawn draft not correctly distinguished'; end if;
  payload:=jsonb_build_object('signer_name',' TEST Adult ','signed_at',now()-interval '2 days',
    'method',' POA ','reference',' TEST record 1 ','agreement_id',agreement);
  perform pg_temp.as_test_user(member,f->>'email');
  begin
    perform private.record_staff_signature(a,member,payload,v_reason,gen_random_uuid());
    raise exception 'Nonstaff allowed to record evidence';
  exception when insufficient_privilege then null; end;
  begin
    perform private.record_staff_signature(a,actor,payload,v_reason,gen_random_uuid());
    raise exception 'Forged actor allowed';
  exception when insufficient_privilege then null; end;
  perform pg_temp.as_test_user(actor,actor_email);
  foreach invalid in array array[
    payload-'reference',payload||'{"method":"  "}',payload||'{"signer_name":42}',payload||'{"signed_at":"yesterday"}',
    payload||jsonb_build_object('signed_at',now()+interval '2 days'),payload||'{"agreement_id":"bad"}',
    payload||'{"status":"signed"}'] loop
    begin
      perform private.record_staff_signature(a,actor,invalid,v_reason,gen_random_uuid());
      raise exception 'Malformed evidence accepted';
    exception when invalid_parameter_value then null; end;
  end loop;
  receipt:=private.record_staff_signature(a,actor,payload,v_reason,v_nonce);
  if not exists(select from private.staff_signature_evidence x where x.id=receipt and x.activation_id=a
      and x.actor_id=actor and x.agreement_id=agreement and x.signer_name='TEST Adult'
      and x.signed_at=now()-interval '2 days' and x.method='POA' and x.reference='TEST record 1'
      and x.nonce=v_nonce and x.reason=v_reason and x.agreement_hash=original->>'rendered_content_hash')
    or (select to_jsonb(g) from public.client_agreements g where g.id=agreement) is distinct from original
    or (select to_jsonb(s) from public.agreement_acceptances s where s.id=(f->>'accepted_id')::uuid) is distinct from accepted
    or (select to_jsonb(x) from public.journey_enrollment_activations x where x.id=a) is distinct from original_activation
    then raise exception 'Signed evidence missing or original changed'; end if;
  begin
    perform private.record_staff_signature(a,actor,payload,v_reason,v_nonce);
    raise exception 'Duplicate evidence stored';
  exception when unique_violation then null; end;

  insert into public.contacts(first_name,last_name,email,country,record_kind)
    values('TEST','Paper',gen_random_uuid()||'@example.invalid','CA','crm') returning contacts.id into paper_contact;
  paper_state:=public.save_production_client_plan_intent(paper_contact,'total_wellness_12_annual');
  paper_activation:=(paper_state->>'activation_id')::uuid;
  select g.id into strict paper_agreement from public.client_agreements g where g.activation_id=paper_activation
    and g.contact_id=paper_contact and g.status='not_sent' and g.rendered_content_hash is null;
  if private.staff_signature_satisfied(paper_activation) then raise exception 'Unsigned enrollment accepted'; end if;
  begin
    perform private.record_staff_signature(paper_activation,actor,payload,v_reason,gen_random_uuid());
    raise exception 'Agreement from another enrollment accepted';
  exception when invalid_parameter_value then null; end;
  payload:=payload||'{"agreement_id":null,"method":"Paper"}';
  perform private.record_staff_signature(paper_activation,actor,payload,v_reason,gen_random_uuid());
  if private.staff_signature_satisfied(paper_activation) is not true
    or exists(select from public.agreement_acceptances s where s.client_agreement_id=paper_agreement)
    or not exists(select from public.journey_enrollment_activations x where x.id=paper_activation
      and x.agreement_status='not_sent' and x.access_status='pending' and x.payment_status='pending')
    then raise exception 'External-only evidence changed portal or payment state'; end if;

  -- A paper-only observation may not be silently transferred to newly
  -- rendered terms. A matching observation for that draft is also versioned.
  update public.client_agreements set rendered_content_text='TEST unsigned revision',
    rendered_content_hash=encode(sha256(convert_to('TEST unsigned revision','UTF8')),'hex')
    where client_agreements.id=paper_agreement;
  if private.staff_signature_satisfied(paper_activation) then raise exception 'Paper-only evidence reused for a rendered draft'; end if;
  payload:=payload||jsonb_build_object('agreement_id',paper_agreement);
  perform private.record_staff_signature(paper_activation,actor,payload,v_reason,gen_random_uuid());
  if private.staff_signature_satisfied(paper_activation) is not true then raise exception 'Linked prior signature ignored'; end if;
  update public.client_agreements set rendered_content_text='TEST revised unsigned terms',
    rendered_content_hash=encode(sha256(convert_to('TEST revised unsigned terms','UTF8')),'hex')
    where client_agreements.id=paper_agreement;
  if private.staff_signature_satisfied(paper_activation) then raise exception 'Old document hash still qualifies'; end if;

  -- Change only an unsigned synthetic draft to exercise two independent slots.
  update public.client_agreements set required_client_signatures=2 where client_agreements.id=paper_agreement;
  perform private.record_staff_signature(paper_activation,actor,payload,v_reason,gen_random_uuid());
  perform private.record_staff_signature(paper_activation,actor,payload,v_reason,gen_random_uuid());
  if private.staff_signature_satisfied(paper_activation) then raise exception 'Two-signer obligation defeated'; end if;
  update public.client_agreements set required_client_signatures=1 where client_agreements.id=paper_agreement;
  update public.household_members set date_of_birth=current_date-interval '15 years' where contact_id=paper_contact;
  if not found or private.staff_signature_satisfied(paper_activation) then raise exception 'Minor admitted'; end if;
  update public.household_members set date_of_birth=null,guardian_contact_id=(f->>'contact_id')::uuid where contact_id=paper_contact;
  if private.staff_signature_satisfied(paper_activation) then raise exception 'Guardian requirement ignored'; end if;
  perform pg_temp.as_test_user(null,null);
  return jsonb_build_object('signed_r2_with_prior_draft',true,'original_unchanged',true,
    'paper_only',true,'poa',true,'stale_evidence_rejected',true,'two_signer_protected',true,'guardian_protected',true,
    'wrong_actor_denied',true,'client_roles_denied',true,'payment_gate_unchanged',true);
end $proof$;
select pg_temp.prove_staff_signature_evidence();
