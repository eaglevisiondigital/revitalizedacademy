-- Only on the isolated, non-default TEST branch. This verifies the actual
-- installed functions without persisting fixtures or calling an external service.
do $test$
declare
  run_id uuid := gen_random_uuid();
  code_digest text := encode(sha256(convert_to(run_id::text, 'UTF8')), 'hex');
  actor_id uuid := gen_random_uuid();
  item uuid;
  enrollment uuid := gen_random_uuid();
  invoice uuid := gen_random_uuid();
  payload jsonb;
  state jsonb;
  tender text;
  n integer;
begin
  if not exists (select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
    then raise exception 'Requires TEST billing'; end if;
  if (select count(*) from pg_class c join pg_namespace ns on ns.oid=c.relnamespace
      where ns.nspname='private' and c.relname in ('gift_cards','gift_card_ledger','gift_card_holds',
        'gift_card_orders','gift_card_payments','gift_card_audit') and c.relrowsecurity
        and not exists (select from unnest(array['anon','authenticated','service_role']) as roles(role_name)
          where has_table_privilege(role_name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))) <> 6
    then raise exception 'Unexpected direct table access'; end if;
  if (select count(*) from pg_proc p where p.pronamespace='public'::regnamespace
      and p.proname in ('gift_card_command','gift_card_purchase_command','gift_card_checkout_command')
      and has_function_privilege('service_role',p.oid,'EXECUTE')
      and not has_function_privilege('anon',p.oid,'EXECUTE')
      and not has_function_privilege('authenticated',p.oid,'EXECUTE')) <> 3
    then raise exception 'Unexpected RPC access'; end if;
  begin
    perform public.gift_card_command('list',jsonb_build_object('actor_id',actor_id));
    raise exception 'Nonstaff actor accepted';
  exception when insufficient_privilege then
    if sqlerrm <> 'gift_card_forbidden' then raise; end if;
  end;

  -- No account, purchase, provider event or real payment. Exercise internal
  -- manual fixtures and roll back the entire block, even on success.
  begin
    foreach tender in array array['CAD','USD'] loop
      payload := jsonb_build_object('actor_id',actor_id,'request_id',gen_random_uuid(),
        'recipient_name','Synthetic','recipient_email','fixture@example.invalid',
        'reason','TEST rollback','amount_cents',10000,'currency',tender,
        'code_hash',code_digest,'code_last4','ABCD');
      item := (private.gift_card_issue('manual',payload)#>>'{card,id}')::uuid;
      state := public.gift_card_command('balance',payload);
      if state is distinct from jsonb_build_object('balance_cents',10000,'currency',tender,'status','active')
        then raise exception 'Unexpected public balance'; end if;
      begin
        perform private.gift_card_hold(code_digest,case tender when 'CAD' then 'USD' else 'CAD' end,
          8900,'enrollment',enrollment,'member');
        raise exception 'Wrong currency accepted';
      exception when raise_exception then
        if sqlerrm <> 'gift_card_currency' then raise; end if;
      end;
      perform private.gift_card_hold(code_digest,tender,8900,'enrollment',enrollment,'member');
      perform private.gift_card_settle('enrollment',enrollment,true);
      if public.gift_card_command('balance',payload)->>'balance_cents' is distinct from '1100'
        then raise exception 'Incorrect carry-forward'; end if;
      perform private.gift_card_hold(code_digest,tender,3000,'invoice',invoice,'member');
      perform private.gift_card_settle('invoice',invoice,true);
      perform private.gift_card_settle('invoice',invoice,true);
      state := public.gift_card_command('balance',payload);
      select count(*) into n from private.gift_card_ledger where gift_card_id=item;
      if n <> 3 or state is distinct from jsonb_build_object('balance_cents',0,'currency',tender,'status','fully_redeemed')
        then raise exception 'Unexpected settlement or replay'; end if;
      code_digest := encode(sha256(convert_to(gen_random_uuid()::text, 'UTF8')), 'hex');
      enrollment := gen_random_uuid();
      invoice := gen_random_uuid();
    end loop;
    raise sqlstate 'Z4030' using message='Rollback TEST fixtures';
  exception when sqlstate 'Z4030' then null;
  end;
  if exists (select from private.gift_cards where created_by=actor_id::text)
    then raise exception 'Rollback check failed'; end if;
end;
$test$;
select 'passed' as test_result, 'CAD, USD' as currencies, 'rolled back' as fixtures;
