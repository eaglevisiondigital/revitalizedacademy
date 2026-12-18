-- Isolated TEST ledger. Only server functions may touch the private tables.
-- All amounts use integer cents. Codes are normalized and hashed before the RPC.
begin;

create table private.gift_cards (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique check (code_hash ~ '^[a-f0-9]{64}$'),
  code_last4 text not null check (code_last4 ~ '^[A-Z0-9]{4}$'),
  initial_amount_cents integer not null check (initial_amount_cents between 1000 and 100000),
  balance_cents integer not null check (balance_cents between 0 and initial_amount_cents),
  currency text not null check (currency in ('CAD','USD')),
  status text not null default 'active' check (status in ('active','fully_redeemed','voided')),
  purchaser_name text check (length(purchaser_name) between 1 and 120),
  purchaser_email text check (length(purchaser_email) between 3 and 254),
  recipient_name text not null check (length(recipient_name) between 1 and 120),
  recipient_email text not null check (length(recipient_email) between 3 and 254),
  recipient_message text check (length(recipient_message) <= 500),
  source text not null check (source in ('purchase','manual')),
  order_id uuid unique,
  created_by text not null,
  request_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (created_by, request_id),
  check ((balance_cents > 0) = (status = 'active')),
  check ((source = 'purchase' and order_id is not null and request_id is null
            and purchaser_name is not null and purchaser_email is not null)
      or (source = 'manual' and order_id is null))
);
create index gift_cards_created on private.gift_cards (created_at desc,id);
create index gift_cards_status on private.gift_cards (status,created_at desc,id);
create index gift_cards_last4 on private.gift_cards (code_last4);

create table private.gift_card_ledger (
  id uuid primary key default gen_random_uuid(),
  gift_card_id uuid not null references private.gift_cards(id),
  entry_type text not null check (entry_type in ('issue_purchase','issue_manual','redeem','void','adjust')),
  amount_cents integer not null check (amount_cents <> 0),
  balance_after_cents integer not null check (balance_after_cents between 0 and 100000),
  reference_type text check (reference_type in ('order','enrollment','invoice')),
  reference_id uuid,
  actor text not null check (length(actor) between 1 and 128),
  note text check (length(note) between 1 and 500),
  created_at timestamptz not null default clock_timestamp(),
  check ((reference_type is null) = (reference_id is null)),
  check (entry_type not in ('issue_manual','void','adjust') or note is not null),
  check (entry_type = 'adjust' or
    (entry_type in ('issue_manual','issue_purchase') and amount_cents > 0 and amount_cents = balance_after_cents) or
    (entry_type = 'void' and amount_cents < 0 and balance_after_cents = 0) or
    (entry_type = 'redeem' and amount_cents < 0 and reference_id is not null and reference_type in ('enrollment','invoice')))
);
create index gift_card_history on private.gift_card_ledger (gift_card_id,created_at,id);
create unique index gift_card_one_issue on private.gift_card_ledger (gift_card_id)
  where entry_type in ('issue_purchase','issue_manual');

-- A pending split payment reserves the card, without spending it. A definite
-- decline releases the reservation. Never time out an uncertain payment.
-- Keep the completed installment key to make confirmations idempotent.
create table private.gift_card_holds (
  payment_key uuid primary key,
  gift_card_id uuid not null references private.gift_cards(id),
  reference_type text not null check (reference_type in ('invoice','enrollment')),
  reference_id uuid not null,
  amount_cents integer not null check (amount_cents between 1 and 100000),
  actor text not null check (length(actor) between 1 and 128),
  created_at timestamptz not null default clock_timestamp(),
  settled_at timestamptz,
  balance_after_cents integer check (balance_after_cents between 0 and 100000),
  check ((settled_at is null) = (balance_after_cents is null))
);
create unique index gift_card_one_hold on private.gift_card_holds (gift_card_id) where settled_at is null;
create index gift_card_holds_card on private.gift_card_holds (gift_card_id);

-- Read actions are audited too. Search strings and bearer material stay out of this table.
create table private.gift_card_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  action text not null check (action in ('authorize','list','detail','issue','resend','void')),
  gift_card_id uuid references private.gift_cards(id),
  created_at timestamptz not null default clock_timestamp()
);
create index gift_card_audit_card on private.gift_card_audit (gift_card_id,created_at);

alter table private.gift_cards enable row level security;
alter table private.gift_card_ledger enable row level security;
alter table private.gift_card_holds enable row level security;
alter table private.gift_card_audit enable row level security;
revoke all on private.gift_cards, private.gift_card_ledger, private.gift_card_holds, private.gift_card_audit
  from public, anon, authenticated, service_role;

create function private.gift_card_summary(c private.gift_cards) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'code_last4', c.code_last4, 'currency', c.currency, 'status', c.status,
    'initial_amount_cents', c.initial_amount_cents, 'balance_cents', c.balance_cents,
    'purchaser_name', c.purchaser_name, 'purchaser_email', c.purchaser_email,
    'recipient_name', c.recipient_name, 'recipient_email', c.recipient_email,
    'recipient_message', c.recipient_message, 'source', c.source, 'created_by', c.created_by,
    'created_at', c.created_at, 'updated_at', c.updated_at)
$$;

-- The only purchase caller is the verified TEST webhook. Its order key is
-- unique even when two deliveries race. No service-role RPC accepts "purchase".
create function private.gift_card_issue(p_source text, p_data jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  c private.gift_cards;
  purchase boolean := p_source = 'purchase';
  actor text := case when purchase then 'system/webhook' else (p_data->>'actor_id')::uuid::text end;
  reason text := case when not purchase then nullif(btrim(p_data->>'reason'),'') end;
  order_key uuid := case when purchase then (p_data->>'order_id')::uuid end;
  request_key uuid := case when not purchase then (p_data->>'request_id')::uuid end;
  amount integer := (p_data->>'amount_cents')::integer;
begin
  if p_source = 'manual' and (reason is null or reason !~ '[^[:space:]]') then raise exception 'gift_card_reason_required'; end if;
  if actor is null or (purchase and order_key is null) or amount is null or amount not between 1000 and 100000
      or length(reason) > 500 then raise exception 'invalid_request'; end if;
  insert into private.gift_cards (
    code_hash,code_last4,initial_amount_cents,balance_cents,currency,purchaser_name,purchaser_email,
    recipient_name,recipient_email,recipient_message,source,order_id,created_by,request_id
  ) values (
    p_data->>'code_hash',p_data->>'code_last4',amount,amount,p_data->>'currency',
    nullif(btrim(p_data->>'purchaser_name'),''),nullif(btrim(p_data->>'purchaser_email'),''),
    btrim(p_data->>'recipient_name'),btrim(p_data->>'recipient_email'),
    nullif(btrim(p_data->>'recipient_message'),''),p_source,order_key,actor,request_key
  ) on conflict do nothing returning * into c;
  if not found then
    if purchase then
      select * into c from private.gift_cards where order_id = order_key;
      if found then return jsonb_build_object('card',private.gift_card_summary(c),'issued',false); end if;
    elsif exists (select from private.gift_cards where created_by = actor and request_id = request_key) then
      raise exception 'gift_card_duplicate_issue';
    end if;
    raise exception 'invalid_request';
  end if;
  insert into private.gift_card_ledger (
    gift_card_id,entry_type,amount_cents,balance_after_cents,reference_type,reference_id,actor,note
  ) values (
    c.id,'issue_' || p_source,amount,amount,case when purchase then 'order' end,order_key,actor,reason
  );
  return jsonb_build_object('card',private.gift_card_summary(c),'issued',true);
end;
$$;

create function private.gift_card_quote(p_code_hash text, p_currency text, p_due integer)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  c private.gift_cards;
  applied integer;
begin
  if p_due is null or p_due <= 0 then raise exception 'invalid_request'; end if;
  select * into c from private.gift_cards where code_hash = p_code_hash;
  if not found or c.status <> 'active' or c.balance_cents <= 0 then raise exception 'gift_card_invalid'; end if;
  if c.currency is distinct from p_currency then raise exception 'gift_card_currency'; end if;
  if exists (select from private.gift_card_holds where gift_card_id = c.id and settled_at is null)
    then raise exception 'gift_card_in_use'; end if;
  applied := least(c.balance_cents,p_due);
  return jsonb_build_object('applied_cents',applied,'balance_after_cents',c.balance_cents-applied);
end;
$$;

create function private.gift_card_hold(
  p_code_hash text, p_currency text, p_due integer, p_reference_type text,
  p_reference_id uuid, p_actor text, p_installment_id uuid default null
) returns jsonb language plpgsql set search_path = '' as $$
declare
  card_id uuid;
  quote jsonb;
begin
  -- Fail a second simultaneous submission even if the first leaves a balance.
  select id into card_id from private.gift_cards where code_hash = p_code_hash for update nowait;
  if not found then raise exception 'gift_card_invalid'; end if;
  quote := private.gift_card_quote(p_code_hash,p_currency,p_due);
  insert into private.gift_card_holds (payment_key,gift_card_id,reference_type,reference_id,amount_cents,actor)
    values (coalesce(p_installment_id,p_reference_id),card_id,p_reference_type,p_reference_id,
            (quote->>'applied_cents')::integer,p_actor)
    on conflict (payment_key) do nothing;
  if not found then raise exception 'gift_card_already_applied'; end if;
  return quote;
exception when lock_not_available then raise exception 'gift_card_in_use';
end;
$$;

create function private.gift_card_settle(
  p_reference_type text, p_reference_id uuid, p_confirm boolean, p_installment_id uuid default null
) returns jsonb language plpgsql set search_path = '' as $$
declare h private.gift_card_holds;
begin
  select * into h from private.gift_card_holds where payment_key = coalesce(p_installment_id,p_reference_id) for update;
  if not found then return null; end if;
  if h.reference_type is distinct from p_reference_type or h.reference_id is distinct from p_reference_id
      or p_confirm is null then raise exception 'invalid_request'; end if;
  if h.settled_at is null then
    if not p_confirm then
      delete from private.gift_card_holds where payment_key = h.payment_key;
      return null;
    end if;
    update private.gift_cards set balance_cents = balance_cents - h.amount_cents,
        status = case when balance_cents = h.amount_cents then 'fully_redeemed' else 'active' end,
        updated_at = clock_timestamp()
      where id = h.gift_card_id and status = 'active' and balance_cents >= h.amount_cents
      returning balance_cents into h.balance_after_cents;
    if not found then raise exception 'gift_card_invalid'; end if;
    insert into private.gift_card_ledger (
      gift_card_id,entry_type,amount_cents,balance_after_cents,reference_type,reference_id,actor
    ) values (
      h.gift_card_id,'redeem',-h.amount_cents,h.balance_after_cents,h.reference_type,h.reference_id,h.actor
    );
    update private.gift_card_holds set settled_at = clock_timestamp(), balance_after_cents = h.balance_after_cents
      where payment_key = h.payment_key;
  end if;
  return jsonb_build_object('applied_cents',h.amount_cents,'balance_after_cents',h.balance_after_cents);
end;
$$;

-- The Netlify function resolves actor_id from the verified access token.
-- The service-only command rechecks current staff status and both finance
-- permissions for every staff operation, including listing and viewing.
create function public.gift_card_command(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid;
  c private.gift_cards;
  result jsonb;
  search_term text;
  selected_status text;
  row_offset integer;
  row_limit integer;
  reason text;
  void_amount integer;
begin
  if not exists (select from private.payment_configuration where singleton and enabled and provider_mode = 'sandbox')
    then raise exception 'payments_unavailable'; end if;
  if p_action = 'balance' then
    select jsonb_build_object('balance_cents',g.balance_cents,'currency',g.currency,'status',g.status)
      into result from private.gift_cards g where g.code_hash = p_data->>'code_hash';
    if not found then raise exception 'gift_card_invalid'; end if;
    return result;
  end if;
  actor := (p_data->>'actor_id')::uuid;
  perform 1 from public.staff_access s
    where s.user_id = actor and s.status = 'active' and s.role in ('owner','admin','financial')
      and s.contact_scope = 'all' and s.onboarding_status in ('complete','waived')
      and private.staff_has_permission(actor,'finance.view')
      and private.staff_has_permission(actor,'finance.manage')
    for share;
  if not found then raise exception 'gift_card_forbidden' using errcode = '42501'; end if;

  if p_action = 'authorize' then
    result := jsonb_build_object('authorized',true);
  elsif p_action = 'list' then
    search_term := lower(btrim(coalesce(p_data->>'search','')));
    selected_status := nullif(nullif(p_data->>'status',''),'all');
    row_offset := coalesce((p_data->>'offset')::integer,0);
    row_limit := coalesce((p_data->>'limit')::integer,50);
    if row_offset < 0 or row_limit not between 1 and 50 or length(search_term) > 254
        or selected_status not in ('active','fully_redeemed','voided') then raise exception 'invalid_request'; end if;
    with matches as (
      select g as card from private.gift_cards g
      where (selected_status is null or g.status = selected_status)
        and (search_term = '' or g.code_last4 = upper(search_term)
          or strpos(lower(concat_ws(' ',g.purchaser_name,g.purchaser_email,g.recipient_name,g.recipient_email)),search_term) > 0)
    ), page as (
      select card from matches order by (card).created_at desc,(card).id limit row_limit offset row_offset
    )
    select jsonb_build_object('total',(select count(*) from matches),
      'cards',coalesce(jsonb_agg(private.gift_card_summary(card) order by (card).created_at desc,(card).id),'[]'::jsonb))
      into result from page;
  elsif p_action = 'issue' then
    result := private.gift_card_issue('manual',p_data);
    c.id := (result->'card'->>'id')::uuid;
  elsif p_action = 'detail' then
    select * into c from private.gift_cards where id = (p_data->>'id')::uuid for share;
    if not found then raise exception 'gift_card_invalid'; end if;
    select jsonb_build_object('card',private.gift_card_summary(c),
      'ledger',coalesce(jsonb_agg(to_jsonb(l) order by l.created_at,l.id),'[]'::jsonb))
      into result from private.gift_card_ledger l where l.gift_card_id = c.id;
  elsif p_action in ('void','resend') then
    select * into c from private.gift_cards where id = (p_data->>'id')::uuid for update;
    if not found then raise exception 'gift_card_invalid'; end if;
    -- Compare the exact version returned by gift_card_summary after taking the row lock.
    -- Two resends from the same view must never rotate the credential twice.
    if p_action = 'resend' and p_data->'expected_updated_at' is distinct from to_jsonb(c.updated_at)
      then raise exception 'gift_card_changed'; end if;
    if c.status <> 'active' then raise exception 'gift_card_invalid'; end if;
    if exists (select from private.gift_card_holds where gift_card_id = c.id and settled_at is null)
      then raise exception 'gift_card_in_use'; end if;
    if p_action = 'void' then
      reason := nullif(btrim(p_data->>'reason'),'');
      if reason is null or reason !~ '[^[:space:]]' then raise exception 'gift_card_reason_required'; end if;
      if length(reason) > 500 then raise exception 'invalid_request'; end if;
      void_amount := c.balance_cents;
      update private.gift_cards set balance_cents = 0, status = 'voided', updated_at = clock_timestamp()
        where id = c.id returning * into c;
      insert into private.gift_card_ledger (gift_card_id,entry_type,amount_cents,balance_after_cents,actor,note)
        values (c.id,'void',-void_amount,0,actor::text,reason);
    else
      -- Reissue the bearer secret without changing the balance or reconstructing the old code.
      if c.code_hash = p_data->>'code_hash' then raise exception 'invalid_request'; end if;
      update private.gift_cards set code_hash = p_data->>'code_hash', code_last4 = p_data->>'code_last4',
        updated_at = greatest(clock_timestamp(), c.updated_at + interval '1 microsecond')
        where id = c.id returning * into c;
    end if;
    result := jsonb_build_object('card',private.gift_card_summary(c));
  else
    raise exception 'invalid_request';
  end if;
  insert into private.gift_card_audit(actor_id,action,gift_card_id) values (actor,p_action,c.id);
  return result;
end;
$$;

revoke all on function private.gift_card_summary(private.gift_cards),
  private.gift_card_issue(text,jsonb), private.gift_card_quote(text,text,integer),
  private.gift_card_hold(text,text,integer,text,uuid,text,uuid),
  private.gift_card_settle(text,uuid,boolean,uuid), public.gift_card_command(text,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.gift_card_command(text,jsonb) to service_role;
commit;
