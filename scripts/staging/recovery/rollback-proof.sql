-- Manual SQL assertion only. Run as one transaction on the pinned TEST project.
-- Uses synthetic inserts rolled back within this transaction, no Auth or gateway.
-- Shifts only these new fixtures' date anchors. No shared clock, trigger or role changes.
begin;
set local lock_timeout='1s';
set local statement_timeout='10s';
set local idle_in_transaction_session_timeout='15s';
set local timezone='UTC';
do $proof$
declare
  m uuid:=gen_random_uuid();
  f uuid:=gen_random_uuid();
  inv uuid;
  t timestamptz;
  req jsonb;
  c jsonb;
  s jsonb;
  result jsonb;
  previous uuid;
  elapsed int;
  prefix text:='98'||floor(random()*1000000000000000)::bigint::text;
begin
  if not exists(select from recovery26.config where project_ref='nqijwrtgnivvkocwqkmh'
    and merchant='1376550' and processor='ccprocessora' and mode='sandbox' and currency='CAD'
    and enabled) then raise exception 'wrong_project'; end if;
  inv:=recovery26.provision(m,f,clock_timestamp(),true);
  perform recovery26.arm(m);
  c:=public.rva_recovery26('replace_claim',m,jsonb_build_object('version',0,'consent',true,'request_id',gen_random_uuid()));
  perform public.rva_recovery26('replace_finish',null,jsonb_build_object(
    'id',c->>'id','status','success','vault_id','synthetic-'||gen_random_uuid()::text,
    'initial_transaction',prefix||'1','last4','0101','expiry',to_char(current_date+interval '2 years','YYYY-MM')));
  foreach elapsed in array array[0,3,7] loop
    -- No clock override. Advance only this uncommitted invoice and its anchor.
    t:=clock_timestamp()-make_interval(mins=>elapsed,secs=>1);
    update recovery26.accounts set first_due=t where member=m;
    update recovery26.invoices set due_at=t where id=inv;
    req:=jsonb_build_object('kind','auto','invoice_id',inv,'prior_decline',previous);
    c:=public.rva_recovery26('claim',null,req);
    if c is null or c->>'amount_cents' is distinct from '9900' or c->>'currency' is distinct from 'CAD'
      or public.rva_recovery26('claim',null,req) is not null then raise exception 'bad_claim_%',elapsed; end if;
    previous:=(c->>'id')::uuid;
    result:=jsonb_build_object('id',previous,'status','declined','category','soft','code','202');
    perform public.rva_recovery26('finish',null,result);
    if (public.rva_recovery26('finish',null,result)->>'duplicate') is distinct from 'true' then
      raise exception 'replay'; end if;
    s:=public.rva_recovery26('status',m,'{}');
    if s->>'state' is distinct from (case when elapsed=7 then 'past_due' else 'grace' end)
        or (s->>'paid_access')::boolean is distinct from (elapsed<7)
        or (public.rva_recovery26('status',f,'{}')->>'can_retry')::boolean is distinct from (elapsed<7)
        or (s->>'next_retry_at')::timestamptz is distinct from
          (case elapsed when 0 then t+interval '3 minutes' when 3 then t+interval '7 minutes' end)
        or public.rva_recovery26('claim',null,jsonb_build_object('kind','auto','invoice_id',inv)) is not null
      then raise exception 'bad_transition_%',elapsed; end if;
  end loop;
  perform public.rva_recovery26('resend',f,jsonb_build_object('prior_decline',previous));
  c:=public.rva_recovery26('replace_claim',m,jsonb_build_object('version',1,'consent',true,'request_id',gen_random_uuid()));
  perform public.rva_recovery26('replace_finish',null,jsonb_build_object(
    'id',c->>'id','status','success','vault_id','synthetic-'||gen_random_uuid()::text,
    'initial_transaction',prefix||'2','last4','0202','expiry',to_char(current_date+interval '3 years','YYYY-MM')));
  s:=public.rva_recovery26('status',m,'{}');
  if s->>'paid_access' is distinct from 'false' or s->>'can_recover' is distinct from 'true'
    then raise exception 'card_alone_cannot_restore'; end if;
  c:=public.rva_recovery26('claim',m,jsonb_build_object('kind','recover','invoice_id',inv,'prior_decline',previous));
  result:=jsonb_build_object('id',c->>'id','status','success','query_verified',true,
    'transaction_id',prefix||'3','amount_cents',9900,'currency','CAD');
  perform public.rva_recovery26('finish',null,result);
  if public.rva_recovery26('finish',null,result)->>'duplicate' is distinct from 'true' then
    raise exception 'recovery_replay'; end if;
  s:=public.rva_recovery26('status',m,'{}');
  if s->>'paid_access' is distinct from 'true' or s->>'state' is distinct from 'current'
      or s#>>'{history,0,receipt_id}' is null or jsonb_array_length(s->'history')<>4
      or (select count(*) from recovery26.postings where invoice_id=inv)<>1
      or (select count(*) from recovery26.outbox where invoice_id=inv)<>5
      or (select count(*) from recovery26.attempts where invoice_id=inv and status='declined')<>3
    then raise exception 'recovery_or_deduplication'; end if;
end
$proof$;
select 'SQL simulation only' as evidence, array[0,3,7] as verified_days, 3 as verified_declines,
  1 as verified_postings, 5 as verified_notifications, true as verified_restoration,
  0 as processor_calls, 0 as emails_sent;
rollback;
