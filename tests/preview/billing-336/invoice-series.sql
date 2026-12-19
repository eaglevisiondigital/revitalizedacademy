-- Run as one transaction on the verified billing TEST branch. Only new
-- synthetic fixtures are exercised. The subtransaction always rolls back.
do $proof$
declare
  actor uuid := gen_random_uuid();
  client uuid := gen_random_uuid();
  other_client uuid := gen_random_uuid();
  args jsonb := jsonb_build_object('actor_id',actor,'provider_mode','sandbox','contact_id',client,
      'nonce',gen_random_uuid(),'interval_months',1,'due_date','2024-01-31',
      'line_items',jsonb_build_array(jsonb_build_object('description','Synthetic TEST series','amount_cents',9900)));
  first_draft jsonb;
  second_draft jsonb;
  third_draft jsonb;
  action_args jsonb;
  listed jsonb;
  no_access boolean;
  succeeded boolean := false;
begin
  if not exists (select from public.app_runtime_config where config_key='deployment_environment' and active
      and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
    or not exists (select from private.payment_configuration where singleton and provider_mode='sandbox' and enabled)
    or not exists (select from pg_constraint where conname='preview_attempt_mode'
        and conrelid='private.nmi_payment_attempts'::regclass and convalidated)
  then raise exception 'Isolated billing TEST branch required'; end if;
  if exists (select from unnest(array['anon','authenticated']) r where
    has_function_privilege(r,'public.test_invoice_series_command(text,jsonb)','execute')
    or has_function_privilege(r,'private.test_invoice_series_command(text,jsonb)','execute')
    or has_table_privilege(r,'private.payment_invoice_series','select,insert,update,delete'))
  then raise exception 'Unexpected series privileges'; end if;
  begin
    insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data)
      values(actor,actor::text||'@example.invalid',now(),'{"first_name":"Synthetic","last_name":"Finance"}','{}');
    insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope)
      values(actor,'owner','active','complete','assigned');
    insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
      select actor,key,true,actor from unnest(array['crm.view','finance.view','finance.manage']) key;
    insert into public.contacts(id,first_name,last_name,email,country,state,assigned_to)
      values(client,'Synthetic','Assigned',client::text||'@example.invalid','CA','ON',actor),
            (other_client,'Synthetic','Unassigned',other_client::text||'@example.invalid','CA','ON',null);

    set local role service_role;
    begin
      perform public.test_invoice_series_command('create',args || jsonb_build_object('contact_id',other_client));
      raise exception 'Unassigned contact accepted';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.test_invoice_series_command('create',args || '{"provider_mode":"live"}');
      raise exception 'Mode mismatch accepted';
    exception when raise_exception then if sqlerrm<>'payments_unavailable' then raise; end if;
    end;
    first_draft := public.test_invoice_series_command('create',args);
    if first_draft->>'status' is distinct from 'draft' or first_draft#>>'{series,cycle}' is distinct from '1'
       or first_draft#>>'{series,next_due_date}' is distinct from '2024-02-29'
       or first_draft->>'total_cents' is distinct from '9900' or first_draft->>'currency' is distinct from 'CAD'
       or first_draft->>'can_send' is distinct from 'true' or first_draft->>'can_edit' is distinct from 'false'
       or first_draft->>'id' is null
       or public.test_invoice_series_command('create',args) is distinct from first_draft
    then raise exception 'First draft or create retry mismatch'; end if;
    begin
      perform public.test_invoice_series_command('create',args || '{"interval_months":3}');
      raise exception 'Changed terms accepted under original nonce';
    exception when raise_exception then if sqlerrm<>'invalid_invoice' then raise; end if;
    end;
    action_args := jsonb_build_object('actor_id',actor,'provider_mode','sandbox','invoice_id',first_draft->>'id');
    begin
      perform public.payment_invoice_command('edit',action_args || args);
      raise exception 'Series invoice terms changed';
    exception when raise_exception then if sqlerrm<>'invoice_locked' then raise; end if;
    end;
    second_draft := public.test_invoice_series_command('generate',action_args);
    if second_draft#>>'{series,cycle}' is distinct from '2' or second_draft->>'due_date' is distinct from '2024-02-29'
       or second_draft->'line_items' is distinct from first_draft->'line_items'
       or public.test_invoice_series_command('generate',action_args) is distinct from second_draft
    then raise exception 'Generation retry mismatch'; end if;
    action_args := action_args || jsonb_build_object('invoice_id',second_draft->>'id');
    reset role;
    update public.contacts set assigned_to=null where id=client;
    set local role service_role;
    no_access := false;
    begin
      perform public.test_invoice_series_command('generate',action_args);
    exception when insufficient_privilege then no_access := true;
    end;
    if not no_access then raise exception 'Lost contact scope ignored'; end if;
    reset role;
    update public.contacts set assigned_to=actor where id=client;
    set local role service_role;
    third_draft := public.test_invoice_series_command('generate',action_args);
    if third_draft->>'due_date' is distinct from '2024-03-31' then raise exception 'Month anchor drifted'; end if;
    action_args := action_args || jsonb_build_object('invoice_id',third_draft->>'id');
    perform public.test_invoice_series_command('stop',action_args);
    begin
      perform public.test_invoice_series_command('generate',action_args);
      raise exception 'Stopped series generated another invoice';
    exception when raise_exception then if sqlerrm<>'invoice_locked' then raise; end if;
    end;
    listed := public.payment_invoice_command('list',jsonb_build_object('actor_id',actor,'contact_id',client));
    reset role;
    if jsonb_array_length(listed) is distinct from 3 or exists (
         select from jsonb_array_elements(listed) row_data
         where row_data#>>'{series,active}' is distinct from 'false'
           or row_data#>>'{series,id}' is distinct from first_draft#>>'{series,id}')
       or exists (select from private.payment_requests where contact_id=client)
       or exists (select from private.payment_invoices where contact_id=client and send_started_at is not null)
    then raise exception 'Unexpected invoice list or collection side effect'; end if;
    raise exception using errcode='Z0351',message='Roll back synthetic series';
  exception when sqlstate 'Z0351' then succeeded := true;
  end;
  if not succeeded or exists(select from auth.users where id=actor)
     or exists(select from private.payment_invoice_series where contact_id=client)
     or exists(select from private.payment_invoices where contact_id=client)
  then raise exception 'Series rollback failed'; end if;
  perform set_config('rva.test_series','passed and rolled back',true);
end;
$proof$;
select current_setting('rva.test_series') as invoice_series;
