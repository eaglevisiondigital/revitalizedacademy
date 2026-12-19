-- TEST database contract check only. No card, provider call or hosted evidence.
do $proof$
declare
  actor uuid := gen_random_uuid();
  payer uuid := gen_random_uuid();
  other_person uuid := gen_random_uuid();
  email text := payer::text||'@example.invalid';
  base jsonb := jsonb_build_object('actor_id',actor,'contact_id',payer,'provider_mode','sandbox',
    'nonce',gen_random_uuid(),'sandbox_recipients',jsonb_build_array(email,other_person::text||'@example.invalid'));
  result jsonb;
  event_data jsonb;
  target jsonb;
  done boolean := false;
begin
  if has_function_privilege('anon','public.billing_test_hold_command(text,jsonb)','execute')
      or has_function_privilege('authenticated','public.billing_test_hold_command(text,jsonb)','execute')
      or has_function_privilege('authenticated','private.billing_test_hold_command(text,jsonb)','execute')
      or has_table_privilege('authenticated','private.billing_test_holds','select')
      or has_table_privilege('service_role','private.billing_test_hold_events','insert')
      or not exists(select from public.app_runtime_config where config_key='deployment_environment'
        and active and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
  then raise exception 'Unsafe preview test environment'; end if;
  begin
    insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data)
      values(actor,actor::text||'@example.invalid',now(),'{"first_name":"Synthetic","last_name":"Finance"}','{}');
    insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope)
      values(actor,'owner','active','complete','assigned');
    insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
      select actor,key,true,actor from unnest(array['crm.view','finance.view','finance.manage']) key;
    insert into public.contacts(id,first_name,last_name,email,country,state,assigned_to)
      values(payer,'Synthetic','Assigned',email,'CA','ON',actor),
            (other_person,'Synthetic','Unassigned',other_person::text||'@example.invalid','CA','ON',null);
    set local role service_role;
    begin
      perform public.billing_test_hold_command('place',base||jsonb_build_object('contact_id',other_person));
      raise exception 'Scope bypass';
    exception when insufficient_privilege then null; end;
    begin
      perform public.billing_test_hold_command('place',base||'{"sandbox_recipients":[]}'::jsonb);
      raise exception 'Allowlist bypass';
    exception when insufficient_privilege then null; end;
    result := public.billing_test_hold_command('place',base);
    target := base||jsonb_build_object('hold_id',result->>'hold_id');
    if result->>'status' is distinct from 'placing' then raise exception 'Hold not claimed'; end if;
    begin
      perform public.billing_test_hold_command('place',base||jsonb_build_object('nonce',gen_random_uuid()));
      raise exception 'Second outstanding hold';
    exception when unique_violation then null; end;
    event_data := target||jsonb_build_object('event_id',gen_random_uuid(),'operation','auth','status','success',
      'currency','CAD','amount_cents',100,'transaction_id','123456789');
    perform public.billing_test_hold_command('event',event_data);
    perform public.billing_test_hold_command('event',event_data);
    result := public.billing_test_hold_command('record',target||
      '{"operation":"auth","status":"held","transaction_id":"123456789"}'::jsonb);
    if result->>'status' is distinct from 'held' or result->>'auth_event' is distinct from 'true'
      or result->>'can_release' is distinct from 'true' or result ? 'transaction_id'
    then raise exception 'Hold state mismatch'; end if;
    begin
      perform public.billing_test_hold_command('release',target||jsonb_build_object('contact_id',other_person));
      raise exception 'Cross-contact release';
    exception when insufficient_privilege then null; end;
    reset role;
    update public.contacts set assigned_to=actor where id=other_person;
    set local role service_role;
    begin
      perform public.billing_test_hold_command('release',target||jsonb_build_object('contact_id',other_person));
      raise exception 'Wrong scoped contact';
    exception when raise_exception then
      if sqlerrm <> 'reversal_not_available' then raise; end if;
    end;
    result := public.billing_test_hold_command('release',target);
    if result->>'transaction_id' is distinct from '123456789' then raise exception 'Wrong release target'; end if;
    begin
      perform public.billing_test_hold_command('release',target);
      raise exception 'Repeated release';
    exception when raise_exception then
      if sqlerrm <> 'reversal_not_available' then raise; end if;
    end;
    result := public.billing_test_hold_command('record',target||
      '{"operation":"void","status":"released","transaction_id":"123456789"}'::jsonb);
    perform public.billing_test_hold_command('event',event_data||jsonb_build_object('event_id',gen_random_uuid(),'operation','void'));
    result := public.billing_test_hold_command('status',base);
    if result->>'status' is distinct from 'released' or result->>'void_event' is distinct from 'true'
      or result->>'can_release' is distinct from 'false' or result ? 'transaction_id'
    then raise exception 'Release state mismatch'; end if;
    begin
      perform public.billing_test_hold_command('place',base);
      raise exception 'Nonce replay';
    exception when unique_violation then null; end;
    reset role;
    if exists(select from private.nmi_payment_attempts where contact_id=payer)
      or exists(select from private.payment_invoices where contact_id=payer)
      or (select count(*) from private.billing_test_hold_events where hold_id=(target->>'hold_id')::uuid)<>2
    then raise exception 'Hold isolation or event dedupe failed'; end if;
    done:=true;
    raise exception using errcode='Z0350',message='Roll back fixture';
  exception when sqlstate 'Z0350' then null;
  end;
  if not done or exists(select from auth.users where id=actor)
     or exists(select from private.billing_test_holds where contact_id=payer)
  then raise exception 'Hold proof did not roll back'; end if;
end;
$proof$;
select true as hold_contract_rolled_back;
