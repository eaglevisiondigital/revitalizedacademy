-- Empty review only. Synthetic gateway outcomes, no Auth, gateway, email or schedule.
begin;
set local lock_timeout='1s';
set local statement_timeout='12s';
set local timezone='UTC';
do $test$
declare
 m uuid; invoice uuid; f uuid; c jsonb; d jsonb; s jsonb; outcome jsonb; price int;
 term text; use_card boolean; vault text; initial text; v int; t timestamptz;
begin
 if exists(select from event26.orders) or exists(select from recovery26.accounts)
   or exists(select from recovery26.clock) or not exists(select from recovery26.config
     where project_ref='nqijwrtgnivvkocwqkmh' and merchant='1376550' and mode='sandbox' and enabled)
   then raise exception 'not_empty_or_wrong_target'; end if;
 foreach term in array array['1','3','6','12'] loop
  price:=case term when '1' then 9900 when '3' then 26700 when '6' then 47400 else 82800 end;
  foreach use_card in array array[false,true] loop
    t:=clock_timestamp(); m:=gen_random_uuid(); f:=gen_random_uuid();
    insert into event26.orders(member,plan,amount_cents,agreement_ref,accepted_at,active,authorized_at,expires_at,use_existing)
      values(m,term,price,gen_random_uuid(),t,true,t,t+interval '10 min',use_card) returning id into invoice;
    if use_card then
      perform recovery26.provision(m,f,t+interval '10 days',false);
      -- The operator never arms this membership or starts a renewal. Model an
      -- initial method and its later replacement through the #456 command.
      for v in 1..2 loop
        c:=public.rva_recovery26('replace_claim',m,jsonb_build_object('version',v-1,'consent',true,'request_id',gen_random_uuid()));
        vault:='fixture-'||gen_random_uuid()::text;
        initial:='91'||floor(random()*1e15)::bigint::text;
        perform public.rva_recovery26('replace_finish',null,jsonb_build_object('id',c->>'id','status','success',
          'vault_id',vault,'initial_transaction',initial,'last4','0123','expiry',to_char(t+interval '1 year','YYYY-MM')));
      end loop;
    end if;
    s:=public.rva_event26('summary',m,'{}');
    if s->>'state' is distinct from 'open' or s->>'plan' is distinct from term
       or (s->>'amount_cents')::int is distinct from price or s::text~'(initial_transaction|vault_id)'
       then raise exception 'bad_summary'; end if;
    d:=jsonb_build_object('invoice_id',invoice,'plan',term,'confirm',true,'version',case when use_card then 2 else 0 end);
    if not use_card then
      c:=public.rva_event26('save',m,d);
      vault:='fixture-'||gen_random_uuid()::text; initial:='92'||floor(random()*1e15)::bigint::text;
      perform public.rva_event26('finish',m,jsonb_build_object('id',c->>'id','state','saved','vault_id',vault,
        'initial_transaction',initial,'last4','4567','expiry',to_char(t+interval '1 year','YYYY-MM')));
      d:=d||'{"version":1}'::jsonb;
      if public.rva_event26('summary',m,'{}')->>'can_save' is distinct from 'false' then raise exception 'save_replay'; end if;
    end if;
    begin
      perform public.rva_event26('pay',m,d||'{"version":0}'::jsonb);
      raise exception 'stale_version';
    exception when raise_exception then if sqlerrm<>'not_eligible' then raise; end if; end;
    begin
      perform public.rva_event26('pay',m,d||jsonb_build_object('amount_cents',8900));
      raise exception 'price_injection';
    exception when raise_exception then if sqlerrm<>'not_eligible' then raise; end if; end;
    c:=public.rva_event26('pay',m,d);
    if c->>'vault_id' is distinct from vault or c->>'initial_transaction' is distinct from initial
       or (c->>'amount_cents')::int is distinct from price then raise exception 'bad_selection'; end if;
    begin
      perform public.rva_event26('pay',m,d);
      raise exception 'replayed_pay';
    exception when raise_exception then if sqlerrm<>'not_eligible' then raise; end if; end;
    outcome:=jsonb_build_object('id',c->>'id','state','paid','query_verified',true,
        'amount_cents',price,'currency','CAD','transaction_id','93'||floor(random()*1e15)::bigint::text);
    begin
      perform public.rva_event26('finish',m,outcome||'{"query_verified":false}'::jsonb);
      raise exception 'paid_unverified';
    exception when raise_exception then if sqlerrm<>'invalid_payment' then raise; end if; end;
    perform public.rva_event26('finish',m,outcome);
    s:=public.rva_event26('summary',m,'{}');
    if s->>'state' is distinct from 'paid' or s->>'receipt_id' is null or s::text~'(initial_transaction|vault_id)'
      then raise exception 'bad_settlement'; end if;
    begin
      perform public.rva_event26('finish',m,outcome);
      raise exception 'second_receipt';
    exception when raise_exception then if sqlerrm<>'spent' then raise; end if; end;
  end loop;
 end loop;
 if exists(select from recovery26.attempts) or exists(select from recovery26.permits)
   or (select count(*) from event26.postings)<>8 then raise exception 'test_effect'; end if;
end $test$;
select now() as checked_at, 'rollback simulation' as evidence, o.plan,o.amount_cents,o.currency,
  count(*) filter(where o.use_existing and a.version=2) as saved_v2,
  count(*) filter(where not o.use_existing and a.version=1) as new_v1,
  count(p.receipt_id) as unique_receipts, count(distinct p.invoice_id) as posted_invoices
 from event26.orders o join event26.actions a on a.invoice_id=o.id and a.kind='pay' and a.state='paid'
 join event26.postings p on p.action_id=a.id group by o.plan,o.amount_cents,o.currency order by o.amount_cents;
rollback;
