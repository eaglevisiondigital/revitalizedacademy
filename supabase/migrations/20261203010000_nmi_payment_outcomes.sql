-- NMI attempts hold the provider operation lock. A single trigger projects outcomes to the ledger.
create table private.nmi_payment_attempts (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default gen_random_uuid()::text,
  contact_id uuid not null references public.contacts(id),
  payment_request_id uuid references private.payment_requests(id),
  installment_id uuid references private.payment_installments(id),
  membership_id uuid,
  membership_cycle integer check (membership_cycle > 0),
  purpose text not null check (purpose in ('sale','membership_start','membership_renewal','refund','void')),
  provider_mode text not null check (provider_mode in ('sandbox','live')),
  currency text not null check (currency in ('CAD','USD')),
  amount_cents integer not null check (amount_cents > 0),
  original_attempt_id uuid references private.nmi_payment_attempts(id),
  status text not null default 'processing' check (status in ('processing','review','failed','succeeded')),
  provider_transaction_id text check (provider_transaction_id ~ '^[0-9]{1,40}$'),
  vault_id text check (vault_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  failure_code text check (failure_code ~ '^nmi_[234][0-9]{2}$'),
  occurred_at timestamptz,
  created_at timestamptz not null default now(),
  check ((payment_request_id is null) = (installment_id is null)),
  check ((membership_id is null) = (membership_cycle is null)),
  check ((payment_request_id is null) <> (membership_id is null)),
  check ((original_attempt_id is not null) = (purpose in ('refund','void'))),
  check (purpose <> 'sale' or payment_request_id is not null),
  check (purpose not in ('membership_start','membership_renewal') or membership_id is not null),
  check (status <> 'succeeded' or provider_transaction_id is not null)
);
create unique index nmi_active_installment_attempt on private.nmi_payment_attempts(installment_id)
  where purpose='sale' and status in ('processing','review','succeeded');
create unique index nmi_active_membership_attempt on private.nmi_payment_attempts(membership_id,membership_cycle)
  where purpose in ('membership_start','membership_renewal') and status in ('processing','review','succeeded');
create unique index nmi_active_reversal_attempt on private.nmi_payment_attempts(original_attempt_id)
  where original_attempt_id is not null and status in ('processing','review','succeeded');
create unique index nmi_provider_operation on private.nmi_payment_attempts(
  provider_mode,currency,provider_transaction_id,(case when original_attempt_id is null then 'sale' else purpose end)
) where provider_transaction_id is not null and status='succeeded';
create index nmi_stale_attempts on private.nmi_payment_attempts(provider_mode,created_at) where status='processing';

create table private.nmi_payment_ledger (
  attempt_id uuid primary key references private.nmi_payment_attempts(id),
  contact_id uuid not null references public.contacts(id),
  payment_request_id uuid references private.payment_requests(id),
  installment_id uuid references private.payment_installments(id),
  membership_id uuid,
  provider_mode text not null,
  currency text not null,
  merchant_route text generated always as (case currency when 'CAD' then 'CA_NMI' else 'US_NMI' end) stored,
  amount_cents integer not null,
  purpose text not null,
  status text not null check (status in ('review','failed','succeeded')),
  signed_amount_cents integer generated always as (
    case when status<>'succeeded' then 0 when purpose in ('refund','void') then -amount_cents else amount_cents end
  ) stored,
  provider_transaction_id text,
  failure_code text,
  occurred_at timestamptz not null
);
create index nmi_payment_ledger_request on private.nmi_payment_ledger(payment_request_id);

create table private.nmi_webhook_inbox (
  provider_mode text not null,
  event_id text not null,
  operation text not null,
  outcome text not null,
  provider_transaction_id text,
  failure_code text,
  reference text,
  amount_cents integer not null,
  currency text not null,
  attempt_id uuid references private.nmi_payment_attempts(id),
  created_at timestamptz not null default now(),
  primary key(provider_mode,event_id)
);

alter table private.nmi_payment_attempts enable row level security;
alter table private.nmi_payment_ledger enable row level security;
alter table private.nmi_webhook_inbox enable row level security;
revoke all on private.nmi_payment_attempts,private.nmi_payment_ledger,private.nmi_webhook_inbox from public,anon,authenticated,service_role;

create function private.nmi_claim_attempt(
  p_contact uuid,p_request uuid,p_installment uuid,p_membership uuid,p_purpose text,p_provider_mode text,p_currency text,
  p_amount_cents int,p_original uuid default null,p_membership_cycle int default null
) returns private.nmi_payment_attempts language plpgsql security definer set search_path='' as $$
declare attempt private.nmi_payment_attempts;
begin
  if p_request is not null and not exists (
    select 1 from private.payment_requests r join private.payment_installments i on i.request_id=r.id
    where r.id=p_request and i.id=p_installment and r.contact_id=p_contact and r.provider_mode=p_provider_mode
      and r.currency=p_currency and i.amount_cents=p_amount_cents
      and r.merchant_route=case p_currency when 'CAD' then 'CA_NMI' when 'USD' then 'US_NMI' end
  ) then raise exception 'transaction_mismatch'; end if;

  insert into private.nmi_payment_attempts(contact_id,payment_request_id,installment_id,membership_id,membership_cycle,purpose,
    provider_mode,currency,amount_cents,original_attempt_id)
  values(p_contact,p_request,p_installment,p_membership,p_membership_cycle,p_purpose,p_provider_mode,p_currency,p_amount_cents,p_original)
  on conflict do nothing returning * into attempt;
  if attempt.id is null then raise exception 'payment_processing'; end if;
  return attempt;
end;
$$;

create function private.nmi_project_payment_outcome() returns trigger
language plpgsql security definer set search_path='' as $$
declare installment_status text;
begin
  if new.status='processing' then return new; end if;

  insert into private.nmi_payment_ledger(attempt_id,contact_id,payment_request_id,installment_id,membership_id,provider_mode,
    currency,amount_cents,purpose,status,provider_transaction_id,failure_code,occurred_at)
  values(new.id,new.contact_id,new.payment_request_id,new.installment_id,new.membership_id,new.provider_mode,
    new.currency,new.amount_cents,new.purpose,new.status,new.provider_transaction_id,new.failure_code,new.occurred_at)
  on conflict(attempt_id) do update set status=excluded.status,provider_transaction_id=excluded.provider_transaction_id,
    failure_code=excluded.failure_code,occurred_at=excluded.occurred_at;

  if new.installment_id is null or old.status=new.status or (new.original_attempt_id is not null and new.status<>'succeeded') then
    return new;
  end if;

  installment_status := case
    when new.status<>'succeeded' then new.status
    when new.purpose='refund' then 'refunded'
    when new.purpose='void' then 'voided'
    else 'paid'
  end;
  perform 1 from private.payment_requests where id=new.payment_request_id for update;
  update private.payment_installments set status=installment_status,
    paid_at=case when installment_status='paid' then new.occurred_at else paid_at end,
    failed_at=case when installment_status='failed' then new.occurred_at else failed_at end
  where id=new.installment_id;
  update private.payment_requests set status=case
    when installment_status='paid' and exists (
      select 1 from private.payment_installments i where i.request_id=new.payment_request_id and i.status not in ('paid','settled')
    ) then 'pending' else installment_status end
  where id=new.payment_request_id;

  return new;
end;
$$;
create trigger nmi_project_payment_outcome after insert or update of status,provider_transaction_id,failure_code on private.nmi_payment_attempts
for each row execute function private.nmi_project_payment_outcome();

create function private.nmi_apply_outcome(p_attempt private.nmi_payment_attempts,p_data jsonb)
returns private.nmi_payment_attempts language plpgsql security definer set search_path='' as $$
declare updated_attempt private.nmi_payment_attempts; requested_state text:=p_data->>'status'; new_status text;
  transaction_id text:=p_data->>'provider_transaction_id'; vault text:=p_data->>'vault_id';
  decline_code text:=p_data->>'failure_code';
begin
  if p_attempt.id is null or p_attempt.provider_mode is distinct from p_data->>'provider_mode'
    or p_attempt.currency is distinct from p_data->>'currency' or p_attempt.amount_cents is distinct from (p_data->>'amount_cents')::int
    or requested_state is null or requested_state not in ('paid','refunded','voided','failed','review')
    or (requested_state='paid' and p_attempt.original_attempt_id is not null)
    or (requested_state='refunded' and p_attempt.purpose<>'refund')
    or (requested_state='voided' and p_attempt.purpose<>'void')
    or (requested_state in ('paid','refunded','voided') and transaction_id is null)
    or (decline_code is not null and (requested_state<>'failed' or decline_code !~ '^nmi_[234][0-9]{2}$'))
    or (p_attempt.provider_transaction_id is not null and transaction_id is not null and p_attempt.provider_transaction_id<>transaction_id)
    or (vault is not null and (p_attempt.purpose not in ('membership_start','membership_renewal') or requested_state<>'paid'
      or (p_attempt.vault_id is not null and p_attempt.vault_id<>vault)))
  then raise exception 'transaction_mismatch'; end if;

  new_status:=case when requested_state in ('failed','review') then requested_state else 'succeeded' end;
  if p_attempt.status in ('failed','succeeded') then
    if new_status='review' then return p_attempt; end if;
    if new_status<>p_attempt.status then raise exception 'outcome_requires_review'; end if;
  end if;

  update private.nmi_payment_attempts set status=new_status,
    provider_transaction_id=case when new_status='review' then provider_transaction_id else coalesce(transaction_id,provider_transaction_id) end,
    vault_id=coalesce(vault,vault_id),failure_code=coalesce(failure_code,decline_code),
    occurred_at=case when status=new_status then coalesce(occurred_at,now()) else now() end
  where id=p_attempt.id returning * into updated_attempt;
  return updated_attempt;
end;
$$;

create function public.nmi_payment_command(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare attempt private.nmi_payment_attempts; original private.nmi_payment_attempts; notice private.nmi_webhook_inbox;
  mode text:=p_data->>'provider_mode'; operation text:=p_data->>'operation'; email text; reviewed int:=0;
  actor_id uuid:=(p_data->>'actor_id')::uuid;
begin
  if p_action='outcome' then
    select * into attempt from private.nmi_payment_attempts where reference=p_data->>'reference' for update;
    return to_jsonb(private.nmi_apply_outcome(attempt,p_data));
  end if;

  if p_action='review_stale' then
    if mode is null or mode not in ('sandbox','live') then raise exception 'invalid_action'; end if;
    for attempt in select * from private.nmi_payment_attempts a where a.provider_mode=mode and a.status='processing'
      and a.created_at<now()-interval '2 minutes' order by a.created_at,a.id limit 10 for update skip locked
    loop
      perform private.nmi_apply_outcome(attempt,jsonb_build_object('provider_mode',attempt.provider_mode,
        'currency',attempt.currency,'amount_cents',attempt.amount_cents,'status','review'));
      reviewed:=reviewed+1;
    end loop;
    return jsonb_build_object('reviewed',reviewed);
  end if;

  if p_action in ('reversal_context','reversal_claim') then
    select * into original from private.nmi_payment_attempts where id=(p_data->>'attempt_id')::uuid
      and provider_mode=mode and status='succeeded' and original_attempt_id is null for update;
    if original.id is null or not exists (
      select 1 from public.staff_access s where s.user_id=actor_id and s.status='active'
        and (s.role<>'coach' or s.onboarding_status='complete')
        and private.staff_action_allowed(actor_id,'finance.manage',original.contact_id)
    )
      then raise exception 'reversal_not_available' using errcode='42501'; end if;
    if p_data->>'purpose' is null or p_data->>'purpose' not in ('refund','void') then raise exception 'invalid_action'; end if;
    if exists(select 1 from private.nmi_payment_attempts where original_attempt_id=original.id and status<>'failed')
      then raise exception 'payment_processing'; end if;
    if p_action='reversal_context' then
      select coalesce(r.payer_email,c.email) into email from public.contacts c
        left join private.payment_requests r on r.id=original.payment_request_id where c.id=original.contact_id;
      return jsonb_build_object('payer_email',email,'currency',original.currency);
    end if;
    attempt:=private.nmi_claim_attempt(original.contact_id,original.payment_request_id,original.installment_id,original.membership_id,
      p_data->>'purpose',original.provider_mode,original.currency,original.amount_cents,original.id,original.membership_cycle);
    return to_jsonb(attempt)||jsonb_build_object('original_transaction_id',original.provider_transaction_id);
  end if;

  if p_action='webhook' then
    if mode is null or mode not in ('sandbox','live') or operation is null or operation not in ('sale','refund','void')
      or p_data->>'event_id' is null or p_data->>'event_id' !~ '^[A-Za-z0-9_-]{1,100}$'
      or p_data->>'status' is null or p_data->>'status' not in ('paid','refunded','voided','failed','review')
      or (p_data->>'provider_transaction_id' is null and (p_data->>'reference' is null or p_data->>'status' not in ('failed','review')))
      or p_data->>'provider_transaction_id' !~ '^[0-9]{1,40}$'
      or p_data->>'currency' is null or p_data->>'currency' not in ('CAD','USD')
      or (p_data->>'amount_cents')::int is null or (p_data->>'amount_cents')::int<=0
    then raise exception 'invalid_webhook'; end if;
    insert into private.nmi_webhook_inbox(provider_mode,event_id,operation,outcome,provider_transaction_id,failure_code,reference,amount_cents,currency)
    values(mode,p_data->>'event_id',operation,p_data->>'status',p_data->>'provider_transaction_id',p_data->>'failure_code',p_data->>'reference',
      (p_data->>'amount_cents')::int,p_data->>'currency') on conflict do nothing;
    select * into strict notice from private.nmi_webhook_inbox where provider_mode=mode and event_id=p_data->>'event_id' for update;
    if notice.attempt_id is not null then return jsonb_build_object('matched',true); end if;

    select * into attempt from private.nmi_payment_attempts a where a.reference=notice.reference and a.provider_mode=mode
      and (case when a.original_attempt_id is null then 'sale' else a.purpose end)=notice.operation for update;
    if attempt.id is null then
      select * into attempt from private.nmi_payment_attempts a where a.provider_mode=mode and a.currency=notice.currency
        and a.provider_transaction_id=notice.provider_transaction_id and a.status='succeeded'
        and (case when a.original_attempt_id is null then 'sale' else a.purpose end)=notice.operation for update;
    end if;
    if attempt.id is null and notice.operation in ('void','refund') then
      select * into original from private.nmi_payment_attempts a where a.provider_mode=mode and a.currency=notice.currency
        and a.original_attempt_id is null and a.status='succeeded'
        and (a.reference=notice.reference or (notice.operation='void' and a.provider_transaction_id=notice.provider_transaction_id));
      if original.id is not null then
        select * into attempt from private.nmi_payment_attempts a where a.original_attempt_id=original.id
          and a.purpose=notice.operation and a.status in ('processing','review') for update;
      end if;
    end if;
    if attempt.id is null then return jsonb_build_object('matched',false); end if;

    attempt:=private.nmi_apply_outcome(attempt,jsonb_build_object('provider_mode',notice.provider_mode,'currency',notice.currency,
      'amount_cents',notice.amount_cents,'status',notice.outcome,'provider_transaction_id',notice.provider_transaction_id,
      'failure_code',notice.failure_code));
    update private.nmi_webhook_inbox set attempt_id=attempt.id where provider_mode=mode and event_id=notice.event_id;
    return jsonb_build_object('matched',true);
  end if;
  raise exception 'invalid_action';
end;
$$;

revoke all on function private.nmi_claim_attempt(uuid,uuid,uuid,uuid,text,text,text,int,uuid,int),
  private.nmi_project_payment_outcome(),private.nmi_apply_outcome(private.nmi_payment_attempts,jsonb) from public,anon,authenticated,service_role;
revoke all on function public.nmi_payment_command(text,jsonb) from public,anon,authenticated;
grant execute on function public.nmi_payment_command(text,jsonb) to service_role;

create or replace function private.payment_request_summary(p_request uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('description',r.description,'payer_name',r.payer_name,'product',r.product,'plan_code',r.plan_code,'plan_price_id',r.plan_price_id,
 'market_code',r.market_code,'merchant_route',r.merchant_route,'minimum_commitment_months',r.minimum_commitment_months,'coverage_months',r.coverage_months,
 'minimum_contract_amount_cents',r.minimum_contract_amount_cents,'post_commitment_behavior',r.post_commitment_behavior,'currency',r.currency,'provider_mode',r.provider_mode,
 'plan',r.plan,'status',r.status,'contract_total_cents',case when r.plan<>'monthly' then r.total_cents end,
 'monthly_amount_cents',case when r.plan='monthly' then r.total_cents end,'recurring_state',r.recurring_state,
 'paid_cents',coalesce((select sum(p.amount_cents) from public.payment_records p where p.payment_request_id=r.id and p.status='recorded' and p.transaction_type='payment'),0)
  +coalesce((select sum(p.signed_amount_cents) from private.nmi_payment_ledger p where p.payment_request_id=r.id),0),
 'scheduled_cents',case when r.plan='monthly' and r.recurring_state='active' then r.total_cents else coalesce((select sum(i.amount_cents) from private.payment_installments i where i.request_id=r.id and i.status in ('pending','past_due','failed')),0) end,
 'next_due_at',coalesce((select min(i.due_at) from private.payment_installments i where i.request_id=r.id and i.status in ('pending','past_due','failed')),r.next_subscription_due_at),
 'schedule',coalesce((select jsonb_agg(jsonb_build_object('number',i.number,'amount_cents',i.amount_cents,'due_at',i.due_at,'status',i.status,'paid_at',i.paid_at,'failed_at',i.failed_at) order by i.number) from private.payment_installments i where i.request_id=r.id),'[]'::jsonb),
 'event_date_label',case when r.product='webinar' then c.webinar_event_date_label end,
 'checkout_disclosure',case when r.product='webinar' then c.webinar_checkout_disclosure end,
 'terms_url',c.terms_url,'refund_url',c.refund_url)
 from private.payment_requests r cross join private.payment_configuration c where r.id=p_request;
$$;
