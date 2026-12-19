-- Disposable TEST contract. The simulated event below checks only the database
-- projection and must never be reported as merchant or signed-webhook evidence.
begin;
do $proof$
declare
  actor uuid := gen_random_uuid();
  payer uuid := gen_random_uuid();
  recipient text := payer::text||'@example.invalid';
  checkout jsonb := jsonb_build_object('token_hash',replace(gen_random_uuid()::text,'-','')||repeat('a',32),
    'provider_mode','sandbox','consent_version','payments-v1');
  input jsonb := checkout||jsonb_build_object('actor_id',actor,'contact_id',payer,'nonce',gen_random_uuid(),
    'sandbox_recipients',jsonb_build_array(recipient));
  receipt jsonb;
  attempt jsonb;
  notice jsonb;
begin
  if has_function_privilege('anon','public.billing_test_usd_link(jsonb)','execute')
      or has_function_privilege('authenticated','public.billing_test_usd_link(jsonb)','execute')
      or has_function_privilege('authenticated','private.billing_test_usd_link(jsonb)','execute')
      or has_table_privilege('service_role','private.billing_test_usd_fixture','insert')
      or has_table_privilege('authenticated','private.billing_test_usd_fixture','select')
      or exists(select from private.billing_test_usd_fixture)
    then raise exception 'Expected an empty, private, unapproved TEST fixture'; end if;
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data)
    values(actor,actor::text||'@example.invalid',now(),'{"first_name":"Synthetic","last_name":"Finance"}','{}');
  insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope)
    values(actor,'financial','active','complete','assigned');
  insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
    select actor,key,true,actor from unnest(array['crm.view','finance.view','finance.manage']) key;
  insert into public.contacts(id,first_name,last_name,email,country,state,assigned_to,first_source,record_kind)
    values(payer,'Synthetic','US TEST',recipient,'US','NY',actor,'rva-350-usd-test','crm');
  insert into private.billing_test_usd_fixture(contact_id,payer_email,amount_cents) values(payer,recipient,525);
  begin
    perform public.billing_test_usd_link(input);
    raise exception 'Inactive fixture permitted';
  exception when insufficient_privilege then null; end;
  update private.billing_test_usd_fixture set active=true where contact_id=payer;
  update public.contacts set assigned_to=null where id=payer;
  begin
    perform public.billing_test_usd_link(input);
    raise exception 'Unassigned contact permitted';
  exception when insufficient_privilege then null; end;
  update public.contacts set assigned_to=actor where id=payer;
  set local role service_role;
  begin
    perform public.billing_test_usd_link(input||'{"sandbox_recipients":[]}'::jsonb);
    raise exception 'Unapproved recipient permitted';
  exception when insufficient_privilege then null; end;
  receipt:=public.billing_test_usd_link(input);
  if receipt is distinct from '{"provider_mode":"sandbox","amount_cents":525,"currency":"USD"}'::jsonb
    then raise exception 'Wrong amount or currency'; end if;
  begin
    perform public.billing_test_usd_link(input||jsonb_build_object('nonce',gen_random_uuid()));
    raise exception 'Duplicate request created';
  exception when raise_exception then if sqlerrm<>'payment_processing' then raise; end if; end;
  reset role;
  update auth.users set banned_until=now()+interval '1 day' where id=actor;
  begin
    perform public.nmi_checkout_command('claim',checkout);
    raise exception 'Banned issuer permitted';
  exception when insufficient_privilege then null; end;
  update auth.users set banned_until=null where id=actor;
  update public.contacts set country='CA' where id=payer;
  begin
    perform public.nmi_checkout_command('claim',checkout);
    raise exception 'Changed market permitted';
  exception when insufficient_privilege then null; end;
  update public.contacts set country='US' where id=payer;
  set local role service_role;
  attempt:=public.nmi_checkout_command('claim',checkout)->'attempt';
  if attempt->>'currency' is distinct from 'USD' or attempt->>'amount_cents' is distinct from '525'
    then raise exception 'Incorrect attempt'; end if;
  notice:=jsonb_build_object('provider_mode','sandbox','operation','sale','status','paid','currency','USD',
    'amount_cents',525,'provider_transaction_id','80001234','reference',attempt->>'reference','event_id',gen_random_uuid());
  if public.nmi_payment_command('webhook',notice)->'matched' is distinct from 'true'::jsonb
    then raise exception 'Unmatched event'; end if;
  reset role;
  if not exists(select from private.nmi_payment_ledger l join private.nmi_webhook_inbox w on w.attempt_id=l.attempt_id
        where l.attempt_id=(attempt->>'id')::uuid and l.merchant_route='US_NMI' and l.signed_amount_cents=525
          and w.event_id=notice->>'event_id' and l.currency='USD' and w.currency='USD')
    then raise exception 'Missing USD ledger match'; end if;
end;
$proof$;
rollback;
