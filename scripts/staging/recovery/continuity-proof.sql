-- Rollback-only TEST proof of claim selection, not a card processor or inbox test.
-- This requires an empty private review, with no running worker or other fixtures.
begin;
set local lock_timeout='1s';
set local statement_timeout='10s';
set local idle_in_transaction_session_timeout='15s';
set local timezone='UTC';
do $proof$
declare
  member_id uuid;
  staff_id uuid;
  inv uuid;
  c jsonb;
  req jsonb;
  outcome jsonb;
  sec text;
  tx text;
  previous uuid;
  rejected boolean;
  scenario text;
  v int;
begin
  if not exists(select from recovery26.config where project_ref='nqijwrtgnivvkocwqkmh'
      and merchant='1376550' and processor='ccprocessora' and mode='sandbox' and currency='CAD'
      and enabled) or exists(select from recovery26.accounts) or exists(select from recovery26.clock)
      or exists(select from cron.job where jobname='rva-recovery456')
    then raise exception 'review_not_empty_or_wrong_project'; end if;

  foreach scenario in array array['automatic','staff'] loop
    member_id:=gen_random_uuid();
    staff_id:=gen_random_uuid();
    inv:=recovery26.provision(member_id,staff_id,clock_timestamp(),true);
    perform recovery26.arm(member_id);
    for v in 1..(case when scenario='automatic' then 2 else 1 end) loop
      sec:='fiction-'||gen_random_uuid()::text;
      tx:='98'||floor(random()*1000000000000000)::bigint::text;
      c:=public.rva_recovery26('replace_claim',member_id,
        jsonb_build_object('version',v-1,'consent',true,'request_id',gen_random_uuid()));
      perform public.rva_recovery26('replace_finish',null,jsonb_build_object(
        'id',c->>'id','status','success','vault_id',sec,'initial_transaction',tx,
        'last4',case v when 1 then '0101' else '0202' end,
        'expiry',to_char(case when scenario='automatic' and v=1 then current_date
            else current_date+interval '2 years' end,'YYYY-MM')));
      if scenario='automatic' and v=1 then
        -- An expiry at the end of this month is eligible inside the 30-day window.
        if date_trunc('month',clock_timestamp())+interval '1 month'<=clock_timestamp()+interval '30 days' then
          if public.rva_recovery26('screen_expiry',null,'{}')->>'queued' is distinct from '1'
             then raise exception 'expiry'; end if;
          if public.rva_recovery26('screen_expiry',null,'{}')->>'queued' is distinct from '0'
             then raise exception 'expiry_replay'; end if;
        end if;
      end if;
    end loop;
    if exists(select from recovery26.attempts where invoice_id=inv)
       or exists(select from recovery26.outbox where invoice_id=inv and kind='expiry' and status<>'cancelled')
       then raise exception 'swap_side_effect'; end if;
    req:=jsonb_build_object('kind','auto','invoice_id',inv);
    c:=public.rva_recovery26('claim',null,req);
    if c->>'vault_id' is distinct from sec or c->>'initial_transaction' is distinct from tx
       or c->>'version' is distinct from (case when scenario='automatic' then '2' else '1' end)
       or public.rva_recovery26('claim',null,req) is not null
      then raise exception 'wrong_version_or_replay'; end if;

    if scenario='staff' then
      previous:=(c->>'id')::uuid;
      perform public.rva_recovery26('finish',null,jsonb_build_object(
        'id',previous,'status','declined','category','soft','code','202'));
      if public.rva_recovery26('status',staff_id,'{}')->>'can_retry' is distinct from 'true'
        then raise exception 'missing_staff_retry'; end if;
      perform public.rva_recovery26('resend',staff_id,jsonb_build_object('prior_decline',previous));
      req:=jsonb_build_object('kind','manual','invoice_id',inv,'prior_decline',previous);
      rejected:=false;
      begin
        perform public.rva_recovery26('claim',staff_id,req||jsonb_build_object('prior_decline',gen_random_uuid()));
      exception when raise_exception then
        if sqlerrm not in ('forbidden','not_eligible') then raise; end if;
        rejected:=true;
      end;
      if not rejected then raise exception 'stale_decline_accepted'; end if;
      c:=public.rva_recovery26('claim',staff_id,req);
      if c->>'prior_decline' is distinct from previous::text or c->>'kind' is distinct from 'manual'
         or c->>'vault_id' is distinct from sec or c->>'initial_transaction' is distinct from tx
        then raise exception 'wrong_manual_claim'; end if;
    end if;
    outcome:=jsonb_build_object('id',c->>'id','status','success','query_verified',true,
      'transaction_id','97'||floor(random()*1000000000000000)::bigint::text,'amount_cents',9900,'currency','CAD');
    perform public.rva_recovery26('finish',null,outcome);
    if public.rva_recovery26('finish',null,outcome)->>'duplicate' is distinct from 'true'
       or public.rva_recovery26('status',member_id,'{}')->>'state' is distinct from 'current'
       or public.rva_recovery26('paid',member_id,'{}')->>'paid_access' is distinct from 'true'
       or exists(select from recovery26.eligible where member=member_id)
       or (select count(*) from recovery26.postings where invoice_id=inv)<>1
       or (select count(*) from recovery26.outbox where invoice_id=inv and kind='success' and status='queued')<>1
      then raise exception 'continuity_failed'; end if;
  end loop;
end
$proof$;
select now() as at,'rolled-back SQL simulation' as evidence,
  (select count(*) from recovery26.attempts where version=2) as replacement_claims,
  (select count(*) from recovery26.outbox where kind='expiry' and status='cancelled') as stale_expiry_cancelled,
  (select count(*) from recovery26.permits p join recovery26.attempts a on a.permit_id=p.id
    where p.kind='manual' and p.prior_decline is not null) as bound_manual_retries,
  (select count(*) from recovery26.outbox where kind='resend') as staff_resends,
  (select count(*) from recovery26.postings where amount_cents=9900 and currency='CAD') as postings,
  (select count(*) from recovery26.outbox where kind='success') as queued_receipts,
  (select count(*) from recovery26.current_cycle where cycle=3) as next_cycles;
rollback;
