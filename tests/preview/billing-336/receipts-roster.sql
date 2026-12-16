-- Execute this entire batch as one transaction. The caught exception rolls back
-- the fixture and all RPC writes before the final aggregate is returned.
do $rva_round6$
declare
  actor uuid := gen_random_uuid();
  client uuid := gen_random_uuid();
  unassigned uuid := gen_random_uuid();
  journey uuid := gen_random_uuid();
  activation uuid := gen_random_uuid();
  receipt_a uuid := gen_random_uuid();
  receipt_b uuid := gen_random_uuid();
  code text := 'test6-' || replace(client::text, '-', '');
  plan text := 'catalog:' || code || ':one_time';
  terms jsonb := jsonb_build_object('enrollment_plan', jsonb_build_object(
    'catalog_only',true,'plan_code',plan,'program_code',code,'currency','CAD',
    'display_name','Synthetic installment test','billing_cadence','one_time','catalog_cents',3000));
  pos int;
  state jsonb;
  roster jsonb;
  states text[] := '{}';
  verified boolean := false;
begin
  begin
    if not exists(select 1 from public.app_runtime_config where config_key='deployment_environment'
         and active and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
       or not exists(select 1 from private.payment_configuration where singleton and provider_mode='sandbox')
       or exists(select 1 from public.contacts where id in (client,unassigned,actor)
         or lower(email) in (client::text||'@example.invalid',unassigned::text||'@example.invalid',actor::text||'@example.invalid'))
       or exists(select 1 from auth.users where id=actor or lower(email)=actor::text||'@example.invalid')
       then raise exception 'Fresh synthetic preview fixtures required'; end if;
    insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data)
      values(actor, actor::text||'@example.invalid', now(), '{"first_name":"Synthetic","last_name":"Finance"}','{}');
    insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope)
      values(actor,'owner','active','complete','assigned');
    insert into public.staff_permission_catalog(permission_key,label,category)
      values ('crm.view','View contacts','CRM'),('finance.manage','Manage billing','Finance')
      on conflict (permission_key) do nothing;
    insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
      values(actor,'crm.view',true,actor),(actor,'finance.manage',true,actor);
    insert into public.contacts(id,first_name,last_name,email,country,state,assigned_to)
      values(client,'Synthetic','Assigned',client::text||'@example.invalid','CA','ON',actor),
            (unassigned,'Synthetic','Unassigned',unassigned::text||'@example.invalid','CA','ON',null);
    insert into public.program_catalog(program_code,name,program_type,default_commitment_months,pricing)
      values(code,'Synthetic billing test','membership',3,'{"one_time_cents":3000,"currency":"CAD"}');
    insert into public.journey_definitions(journey_key,name,audience)
      values(code,'Synthetic enrollment test','client');
    insert into public.contact_journeys(id,contact_id,journey_key)
      values(journey,client,code);
    insert into public.journey_enrollment_activations(id,contact_id,journey_id,program_code,program_name,
      market_code,billing_choice,amount_cents,currency,commitment_months,created_by,metadata)
      values(activation,client,journey,code,'Synthetic billing test','CA','one_time',3000,'CAD',3,actor,terms);
    -- Provisioning creates a pending membership. Apply the same immutable
    -- catalog metadata that enrollment would set, only on this new fixture.
    update public.client_memberships set metadata=metadata||terms,market_code='CA'
      where primary_contact_id=client and activation_id=activation and status='pending';
    if not found then raise exception 'Pending membership missing'; end if;
    insert into public.client_memberships(primary_contact_id,program_code,currency,status)
      values(unassigned,code,'CAD','pending');

    perform set_config('request.jwt.claim.sub',actor::text,true);
    perform set_config('request.jwt.claim.role','authenticated',true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
    set local role authenticated;
    if current_user <> 'authenticated' or auth.uid() is distinct from actor then
      raise exception 'Synthetic identity required';
    end if;
    -- Only the first of two deposit installments is overdue. Future dues
    -- do not count as money received, and a receipt retry must be idempotent.
    for pos in 0..3 loop
      if pos=1 then
        state:=public.record_external_enrollment_deposit(
          client,activation,plan,500,'monthly',2,current_date+30,1000,'weekly',2,current_date-1,3000);
      elsif pos=2 then
        state:=public.record_external_enrollment_receipt(client,activation,250,receipt_a);
        if public.record_external_enrollment_receipt(client,activation,250,receipt_a)->'external_payment'
          is distinct from state->'external_payment' then raise exception 'Receipt retry changed paid amount'; end if;
      elsif pos=3 then
        state:=public.record_external_enrollment_receipt(client,activation,250,receipt_b);
      end if;
      if pos>0 and ((state#>>'{external_payment,paid_cents}')::int is distinct from 250+250*pos
        or (state#>>'{external_payment,threshold_met}')::boolean is distinct from (pos=3)) then
        raise exception 'External enrollment amount or threshold mismatch';
      end if;
      roster:=public.staff_billing_members_by_plan();
      if jsonb_array_length(roster) is distinct from 1 or roster#>>'{0,contact_id}' is distinct from client::text
        or roster#>>'{0,enrollment_plan_code}' is distinct from plan
        or (pos>0 and roster#>>'{0,billing_detail}' is distinct from 'external_schedule')
        or roster::text ~* '"(provider|gateway|vault_id|transaction_id|token_hash)"' then
        raise exception 'Plan visibility, financial scope or projection mismatch';
      end if;
      states:=array_append(states,roster#>>'{0,billing_state}');
    end loop;
    reset role;
    if states is distinct from array['no_billing_set','past_due','unpaid','current'] then
      raise exception 'Incorrect billing states';
    end if;
    if state->>'payment_status' is distinct from 'paid' or (select count(*) from private.external_enrollment_deposits
        where activation_id=activation and recorded_by=actor and deposit_cents=500)<>1
      or (select count(*) from private.external_enrollment_receipts
        where activation_id=activation and recorded_by=actor and amount_cents=250)<>2
      or (select count(*) from public.contact_activity where contact_id=client and actor_user_id=actor
        and activity_type in ('external_enrollment_deposit','external_enrollment_receipt'))<>3
      or not exists (select from public.journey_enrollment_activations where id=activation
        and payment_completion_method is null and payment_status='pending'
        and agreement_status='not_sent' and access_status='pending' and provider_payment_id is null)
      or not exists (select from public.client_access where contact_id=client and status='onboarding')
      then raise exception 'External audit trail or unsigned access gate mismatch'; end if;
    if exists(select from private.payment_requests where contact_id=client)
      or exists(select from private.nmi_payment_attempts where contact_id=client)
      or exists(select from public.payment_records where contact_id=client)
      or exists(select from public.client_agreements where contact_id=client)
      or exists(select from public.notification_delivery_jobs where contact_id=client)
      then raise exception 'Unexpected payment, agreement or delivery'; end if;
    verified:=true;
    raise exception using errcode='P6006', message='Roll back all synthetic rows';
  exception when sqlstate 'P6006' then
    if not verified then raise; end if;
  end;
  if exists(select from auth.users where id=actor)
    or exists(select from public.staff_access where user_id=actor)
    or exists(select from public.contacts where id in (client,unassigned) or email=actor::text||'@example.invalid')
    or exists(select from public.program_catalog where program_code=code)
    or exists(select from public.journey_enrollment_activations where id=activation)
    or exists(select from private.external_enrollment_deposits where activation_id=activation)
    or exists(select from private.external_enrollment_receipts where activation_id=activation)
    or exists(select from public.contact_activity where contact_id=client)
    then raise exception 'Fixture rollback failed'; end if;
  perform set_config('rva.round6_result', jsonb_build_object(
    'external_deposits',1,'receipts',2,'receipt_retry_deduplicated',true,'audit_events',3,
    'states',states,'scope_verified',true,'gateway_attempts',0,'deliveries',0,'access_granted',false,
    'rollback_verified',true)::text,true);
end
$rva_round6$;
select current_setting('rva.round6_result')::jsonb as smoke;
