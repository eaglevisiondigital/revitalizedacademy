-- Synthetic event review. No enrollment, collection settings, real contacts,
-- schedules, email or callbacks. Requires a verified isolated TEST target.
do $$ begin
 if current_setting('event26.project_ref',true) is distinct from 'nqijwrtgnivvkocwqkmh'
   or not exists(select from recovery26.config where project_ref='nqijwrtgnivvkocwqkmh'
      and mode='sandbox' and merchant='1376550' and processor='ccprocessora' and currency='CAD')
   then raise exception 'wrong_event_project'; end if;
end $$;
create schema event26;
revoke all on schema event26 from public,anon,authenticated,service_role;
-- Only the test operator can assign a previously accepted synthetic invoice.
-- A QR encodes only its term, never a sign-in, order, member or payment permit.
create table event26.orders (
 id uuid primary key default gen_random_uuid(), member uuid not null unique,
 plan text not null check(plan in ('1','3','6','12')),
 amount_cents int not null check(amount_cents=case plan when '1' then 9900 when '3' then 26700
   when '6' then 47400 when '12' then 82800 end),
 currency text not null default 'CAD' check(currency='CAD'),
 agreement_ref uuid not null unique, accepted_at timestamptz not null, active boolean not null default false,
 authorized_at timestamptz not null, expires_at timestamptz not null,
 check(accepted_at<=authorized_at and expires_at>authorized_at and expires_at<=authorized_at+interval '15 minutes'),
 use_existing boolean not null default false,
 unique(id,amount_cents,currency)
);
create table event26.actions (
 id uuid primary key default gen_random_uuid(), invoice_id uuid not null references event26.orders,
 kind text not null check(kind in ('save','pay')), version int not null check(version>=0),
 consent_at timestamptz not null, expires_at timestamptz not null,
 state text not null default 'processing' check(state in ('processing','review','declined','paid','saved')),
 check(state not in ('paid','saved') or state=case kind when 'pay' then 'paid' else 'saved' end),
 finished_at timestamptz, unique(id,invoice_id)
);
create unique index one_event_payment on event26.actions(invoice_id) where kind='pay';
create unique index one_event_save on event26.actions(invoice_id) where kind='save';
create table event26.methods (
 invoice_id uuid primary key, change_id uuid not null unique,
 foreign key(change_id,invoice_id) references event26.actions(id,invoice_id),
 version int not null check(version>0), last4 text not null check(last4~'^[0-9]{4}$'),
 expiry date not null, vault_id text not null unique check(vault_id~'^[A-Za-z0-9_-]{1,64}$' and vault_id!~'^0+$'),
 initial_transaction text not null unique check(initial_transaction~'^[1-9][0-9]{0,39}$')
);
create table event26.postings (
 invoice_id uuid primary key, action_id uuid not null unique, receipt_id uuid not null unique default gen_random_uuid(),
 transaction_id text not null unique check(transaction_id~'^[1-9][0-9]{0,39}$'), amount_cents int not null,
 currency text not null, paid_at timestamptz not null,
 foreign key(action_id,invoice_id) references event26.actions(id,invoice_id),
 foreign key(invoice_id,amount_cents,currency) references event26.orders(id,amount_cents,currency)
);
alter table event26.orders enable row level security;
alter table event26.actions enable row level security;
alter table event26.methods enable row level security;
alter table event26.postings enable row level security;
revoke all on all tables in schema event26 from public,anon,authenticated,service_role;

create function public.rva_event26(p_action text,p_actor uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare o event26.orders; a event26.actions; card event26.methods; prior recovery26.current_cycle;
  v int; t timestamptz; d jsonb:=p_data; result text; expires date; proof uuid;
begin
  if p_actor is null or jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>1024
     or not exists(select from recovery26.config where enabled and mode='sandbox' and merchant='1376550'
        and project_ref='nqijwrtgnivvkocwqkmh' and processor='ccprocessora' and currency='CAD')
    then raise exception 'event_unavailable'; end if;
  select * into strict o from event26.orders where member=p_actor for update;
  t:=clock_timestamp();
  if p_action='finish' then
    select * into strict a from event26.actions where id=(d->>'id')::uuid and invoice_id=o.id for update;
    if a.state<>'processing' then raise exception 'spent'; end if;
    result:=d->>'state';
    if result='saved' and a.kind='save' then
      if d-array['id','state','expiry','last4','initial_transaction','vault_id']<>'{}'
          or coalesce(d->>'expiry','')!~'^20[0-9]{2}-(0[1-9]|1[0-2])$'
          or exists(select from recovery26.cards where vault_id=d->>'vault_id' or initial_transaction=d->>'initial_transaction')
          or exists(select from event26.postings where transaction_id=d->>'initial_transaction')
        then raise exception 'invalid_method'; end if;
      expires:=((d->>'expiry'||'-01')::date+interval '1 month')::date;
      if expires<=t or expires>t+interval '25 years' then raise exception 'expired'; end if;
      insert into event26.methods values(o.id,a.id,a.version+1,d->>'last4',expires,d->>'vault_id',d->>'initial_transaction');
    elsif result='paid' and a.kind='pay' then
      if d-array['id','state','query_verified','transaction_id','amount_cents','currency']<>'{}'
        or d->'query_verified' is distinct from 'true'::jsonb or d->'amount_cents' is distinct from to_jsonb(o.amount_cents)
        or d->>'currency' is distinct from 'CAD'
        or exists(select from recovery26.cards where initial_transaction=d->>'transaction_id')
        or exists(select from recovery26.postings where transaction_id=d->>'transaction_id')
        or exists(select from event26.methods where initial_transaction=d->>'transaction_id')
        then raise exception 'invalid_payment'; end if;
      insert into event26.postings(invoice_id,action_id,transaction_id,amount_cents,currency,paid_at)
        values(o.id,a.id,d->>'transaction_id',o.amount_cents,o.currency,t);
    elsif result is null or result not in ('review','declined') or d-array['id','state']<>'{}'
      then raise exception 'invalid_result'; end if;
    update event26.actions set state=result,finished_at=t where id=a.id;
    return jsonb_build_object('ok',true);
  end if;
  if not o.active or o.authorized_at>t then raise exception 'inactive'; end if;
  if o.use_existing then
    perform from recovery26.accounts where member=p_actor for update;
    select * into strict prior from recovery26.current_cycle c where c.member=p_actor and c.active and not c.manual_hold
      and c.agreement_current and c.mandate_active and not c.locked and c.state='current'
      and c.due_at>clock_timestamp() and c.consent_at<=clock_timestamp() and exists(
        select from recovery26.actors where actor=p_actor and member=p_actor and enabled and scope='member');
  end if;
  select * into card from event26.methods where invoice_id=o.id;
  if not found and o.use_existing then
    card.version:=prior.version; card.vault_id:=prior.vault_id; card.initial_transaction:=prior.initial_transaction;
    card.expiry:=prior.expires_at; card.last4:=prior.last4;
  end if;
  v:=coalesce(card.version,0);
  select * into a from event26.actions where invoice_id=o.id and state<>'saved';
  result:=coalesce(a.state,'open');
  t:=clock_timestamp();
  if p_action='summary' and d='{}' then
    if result='open' and o.expires_at<=t then raise exception 'expired'; end if;
    select receipt_id into proof from event26.postings where invoice_id=o.id;
    return jsonb_build_object('plan',o.plan,'invoice_id',o.id,'amount_cents',o.amount_cents,'currency',o.currency,
     'agreement_ok',true,'can_save',card.change_id is null and result='open','receipt_id',proof,'state',result,'card',case when v>0 then
       jsonb_build_object('last4',card.last4,'version',v,'expiry',to_char(card.expiry-1,'YYYY-MM')) end);
  end if;
  if result<>'open' or o.expires_at<=t or d->'version' is distinct from to_jsonb(v)
      or d->>'invoice_id' is distinct from o.id::text or d->>'plan' is distinct from o.plan
      or d->'confirm' is distinct from 'true'::jsonb or d-array['invoice_id','plan','version','confirm']<>'{}'
      or p_action is null or p_action not in ('pay','save')
      or (p_action='pay' and (v=0 or card.expiry<=t))
    then raise exception 'not_eligible'; end if;
  insert into event26.actions(invoice_id,kind,version,consent_at,expires_at)
    values(o.id,p_action,v,t,least(t+interval '2 minutes',o.expires_at,case when p_action='pay' then card.expiry::timestamptz end)) returning * into a;
  return jsonb_build_object('id',a.id,'kind',a.kind,'invoice_id',o.id,'version',v,'plan',o.plan,
    'amount_cents',o.amount_cents,'currency','CAD','expires_at',a.expires_at,
    'merchant','1376550','processor','ccprocessora','vault_id',case when p_action='pay' then card.vault_id end,
    'initial_transaction',case when p_action='pay' then card.initial_transaction end);
end $$;
revoke all on function public.rva_event26(text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.rva_event26(text,uuid,jsonb) to service_role;
