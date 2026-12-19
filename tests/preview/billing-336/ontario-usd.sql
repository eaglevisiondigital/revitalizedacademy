-- Local disposable database only, after both TEST migrations, with the isolated
-- synthetic Ontario fixture. No gateway call or signed evidence.
begin;
do $proof$
declare
  f private.billing_test_usd_fixture;
  actor uuid:=gen_random_uuid();
  data jsonb;
  receipt jsonb;
  attempt jsonb;
  notice jsonb;
  preflight jsonb;
  reversal jsonb;
  test_case text;
  original text;
begin
  if current_setting('rva.disposable_test',true) is distinct from 'yes' then
    raise exception 'Local disposable harness only'; end if;
  select * into strict f from private.billing_test_usd_fixture where active;
  if has_function_privilege('authenticated','public.nmi_payment_command(text,jsonb)','execute')
    or has_function_privilege('anon','private.billing_test_original_nmi_command(text,jsonb)','execute')
    or has_function_privilege('service_role','private.billing_test_original_nmi_command(text,jsonb)','execute')
    then raise exception 'Unexpected access'; end if;
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data)
    values(actor,actor::text||'@example.invalid',now(),'{"first_name":"Synthetic","last_name":"Finance"}','{}');
  insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope)
    values(actor,'financial','active','complete','assigned');
  insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
    select actor,key,true,actor from unnest(array['crm.view','finance.view','finance.manage']) key;
  data:=jsonb_build_object('actor_id',actor,'contact_id',f.contact_id,'provider_mode','sandbox',
    'sandbox_recipients',jsonb_build_array(f.payer_email),'test_case','refund');
  begin
    perform public.billing_test_usd_link(data);
    raise exception 'Unassigned permitted';
  exception when insufficient_privilege then null; end;
  update public.contacts set assigned_to=actor where id=f.contact_id;
  begin
    perform public.billing_test_usd_link(data||'{"test_case":"retry"}');
    raise exception 'Extra case permitted';
  exception when insufficient_privilege then null; end;
  foreach test_case in array array['refund','void'] loop
    data:=data||jsonb_build_object('nonce',gen_random_uuid(),'test_case',test_case,
      'token_hash',replace(gen_random_uuid()::text,'-','')||repeat('a',32),'consent_version','payments-v1');
    set local role service_role;
    receipt:=public.billing_test_usd_link(data);
    if receipt<>jsonb_build_object('test_case',test_case,'amount_cents',8900,'provider_mode','sandbox','currency','USD')
      then raise exception 'Expected scheduled USD amount'; end if;
    reset role;
    update public.contacts set state='QC' where id=f.contact_id;
    begin
      perform public.nmi_checkout_command('claim',data-'actor_id');
      raise exception 'Changed province permitted';
    exception when insufficient_privilege then null; end;
    update public.contacts set state='ON' where id=f.contact_id;
    set local role service_role;
    attempt:=public.nmi_checkout_command('claim',data-'actor_id');
    if attempt->>'country' is distinct from 'CA' or attempt->>'currency' is distinct from 'USD'
      or attempt->>'product' is distinct from 'custom' then raise exception 'Wrong country, terms or product'; end if;
    attempt:=attempt->'attempt';
    original:=case test_case when 'refund' then '40001' else '40002' end;
    notice:=jsonb_build_object('provider_mode','sandbox','operation','sale','status','paid','currency','USD',
      'amount_cents',8900,'provider_transaction_id',original,'reference',attempt->>'reference','event_id',gen_random_uuid());
    if public.nmi_payment_command('webhook',notice)->'matched' is distinct from 'true'::jsonb
      then raise exception 'Unmatched original'; end if;
    reset role;
    update private.payment_requests set expires_at=now()-interval '1 day' where id=(attempt->>'payment_request_id')::uuid;
    set local role service_role;
    begin
      perform public.billing_test_usd_link(data||jsonb_build_object('nonce',gen_random_uuid()));
      raise exception 'Duplicate sale permitted';
    exception when raise_exception then if sqlerrm<>'payment_processing' then raise; end if; end;
    reversal:=jsonb_build_object('actor_id',actor,'attempt_id',attempt->>'id','purpose',test_case,
      'provider_mode','sandbox','reason','Offline contract');
    begin
      perform public.nmi_payment_command('reversal_context',reversal||jsonb_build_object('purpose',
        case test_case when 'refund' then 'void' else 'refund' end));
      raise exception 'Reversal crossed cases';
    exception when insufficient_privilege then null; end;
    preflight:=public.nmi_payment_command('reversal_context',reversal);
    if preflight->>'order_id' is distinct from attempt->>'reference' or preflight->>'transaction_id' is distinct from original
      or preflight->>'amount_cents' is distinct from '8900' then raise exception 'Original mismatch'; end if;
    begin
      perform public.nmi_payment_command('reversal_claim',reversal);
      raise exception 'Missing preflight permitted';
    exception when insufficient_privilege then null; end;
    receipt:=public.nmi_payment_command('reversal_claim',reversal||jsonb_build_object('preview',jsonb_build_object(
      'order_id',preflight->>'order_id','transaction_id',original,'operation',test_case)));
    if receipt->>'original_transaction_id' is distinct from original then raise exception 'Unlinked reversal'; end if;
    notice:=notice||jsonb_build_object('operation',test_case,'reference',receipt->>'reference',
      'status',case test_case when 'refund' then 'refunded' else 'voided' end,'event_id',gen_random_uuid(),
      'provider_transaction_id',case test_case when 'refund' then '40003' else original end);
    if public.nmi_payment_command('webhook',notice)->'matched' is distinct from 'true'::jsonb
      then raise exception 'Reversal mismatch'; end if;
    reset role;
  end loop;
  if (select count(*) from private.nmi_payment_ledger where currency='USD' and contact_id=f.contact_id)<>4
    or (select sum(signed_amount_cents) from private.nmi_payment_ledger where currency='USD' and contact_id=f.contact_id)<>0
    or exists(select from private.payment_requests where currency='USD' and (activation_id is not null or country<>'CA'))
    or exists(select from public.journey_enrollment_activations where contact_id=f.contact_id and currency<>'CAD')
    then raise exception 'Unexpected ledger balance or enrollment change'; end if;
end;
$proof$;
rollback;
