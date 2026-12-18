-- An order can be placed before the buyer has a member account. Nothing here
-- creates a contact, a subscription, an enrollment, or a stored card method.
begin;

create table private.gift_card_orders (
  id uuid primary key default gen_random_uuid(),
  reference text generated always as ('gift-' || id::text) stored unique,
  token_hash text unique not null check (token_hash ~ '^[a-f0-9]{64}$'),
  amount_cents integer not null check (amount_cents between 1000 and 100000),
  currency text not null check (currency in ('USD','CAD')),
  purchaser_name text not null check (length(btrim(purchaser_name)) between 1 and 120),
  purchaser_email text not null check (length(purchaser_email) between 3 and 254),
  recipient_name text not null check (length(btrim(recipient_name)) between 1 and 120),
  recipient_email text not null check (length(recipient_email) between 3 and 254),
  recipient_message text check (length(recipient_message) <= 500),
  created_at timestamptz not null default now(),
  consent_at timestamptz,
  status text not null default 'new' check (status in ('new','pending','review','failed','issued')),
  transaction_id text check (transaction_id ~ '^[0-9]{1,40}$' and transaction_id !~ '^0+$'),
  paid_event_id text unique,
  card_id uuid unique references private.gift_cards(id),
  mail_lease uuid,
  mail_claimed_at timestamptz,
  delivered boolean not null default false,
  receipted boolean not null default false,
  unique(currency, transaction_id),
  check ((status = 'new') = (consent_at is null)),
  check ((status = 'issued') = (card_id is not null)),
  check ((status = 'issued') = (paid_event_id is not null)),
  check (status <> 'issued' or transaction_id is not null)
);
alter table private.gift_card_orders enable row level security;
revoke all on private.gift_card_orders from public, anon, authenticated, service_role;

-- Only the server invokes this RPC. A claimed order owns one NMI sale, even
-- across simultaneous complete requests and a timeout after submission.
create function public.gift_card_purchase_command(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  purchase private.gift_card_orders;
  notice private.nmi_webhook_inbox;
  outcome text := p_data->>'status';
  tx text := p_data->>'provider_transaction_id';
  card jsonb;
  delivery_done boolean;
  changed_code boolean;
begin
  if not exists (select 1 from private.payment_configuration where singleton and enabled and provider_mode='sandbox') then
    raise exception 'payments_unavailable';
  end if;

  if p_action = 'begin' then
    insert into private.gift_card_orders(token_hash, amount_cents, currency, purchaser_name, purchaser_email,
      recipient_name, recipient_email, recipient_message)
    values (p_data->>'token_hash', (p_data->>'amount_cents')::int, p_data->>'currency',
      p_data->>'purchaser_name', p_data->>'purchaser_email', p_data->>'recipient_name',
      p_data->>'recipient_email', p_data->>'recipient_message');
    return '{}'::jsonb;
  end if;

  if p_action in ('context','claim','status') then
    select * into purchase from private.gift_card_orders where token_hash=p_data->>'token_hash' for update;
    -- This lifetime applies to the checkout link only. Cards never expire.
    if purchase.id is null or purchase.created_at < now() - interval '2 hours' then raise exception 'link_unavailable'; end if;
    if p_action = 'status' or purchase.status <> 'new' then
      return jsonb_build_object('status', purchase.status);
    end if;
    if p_action = 'context' then
      return jsonb_build_object('status',purchase.status,'currency',purchase.currency,
        'purchaser_email',purchase.purchaser_email,'recipient_email',purchase.recipient_email);
    end if;
    if p_data->>'consent_version' is distinct from 'payments-v1' then raise exception 'consent_required'; end if;
    update private.gift_card_orders set status='pending',consent_at=now() where id=purchase.id;
    return jsonb_build_object('attempt',jsonb_build_object('reference',purchase.reference,'provider_mode','sandbox',
      'amount_cents',purchase.amount_cents,'currency',purchase.currency));
  end if;

  select * into purchase from private.gift_card_orders where reference=p_data->>'reference' for update;
  if purchase.id is null or purchase.status = 'new' then raise exception 'transaction_mismatch'; end if;
  if p_action = 'mail' then
    update private.gift_card_orders set delivered=delivered or coalesce((p_data->>'delivered')::boolean,false),
      receipted=receipted or coalesce((p_data->>'receipted')::boolean,false), mail_lease=null
    where id=purchase.id and mail_lease=(p_data->>'mail_lease')::uuid and status='issued'
    returning * into strict purchase;
    return jsonb_build_object('complete',purchase.delivered and purchase.receipted);
  end if;

  if p_action is null or p_action not in ('outcome','webhook') or p_data->>'provider_mode' is distinct from 'sandbox'
    or (p_data->>'amount_cents')::int is distinct from purchase.amount_cents
    or p_data->>'currency' is distinct from purchase.currency
    or outcome is null or outcome not in ('paid','failed','review')
    or (outcome='paid' and tx is null)
    or (tx is not null and purchase.transaction_id is not null and tx<>purchase.transaction_id)
    or (outcome='paid' and purchase.status='failed') or (outcome='failed' and purchase.status='issued')
  then raise exception 'transaction_mismatch'; end if;

  if p_action='webhook' then
    if p_data->>'operation' is distinct from 'sale' or coalesce(p_data->>'event_id','') !~ '^[a-zA-Z0-9_-]{1,100}$'
    then raise exception 'invalid_webhook'; end if;
    -- Share the payment inbox's uniqueness boundary and reject an event ID
    -- already assigned to a different sale, reference, amount or outcome.
    insert into private.nmi_webhook_inbox(provider_mode,event_id,operation,outcome,provider_transaction_id,
      failure_code,reference,amount_cents,currency)
    values ('sandbox',p_data->>'event_id','sale',outcome,tx,p_data->>'failure_code',
      purchase.reference,purchase.amount_cents,purchase.currency)
    on conflict do nothing;
    select * into strict notice from private.nmi_webhook_inbox
      where provider_mode='sandbox' and event_id=p_data->>'event_id' for update;
    if notice.attempt_id is not null or notice.operation <> 'sale' or notice.reference is distinct from purchase.reference
      or notice.provider_transaction_id is distinct from tx or notice.outcome<>outcome
      or notice.amount_cents<>purchase.amount_cents or notice.currency<>purchase.currency
    then raise exception 'invalid_webhook'; end if;
  end if;

  -- A gateway response alone can record a transaction but can never issue
  -- value. A webhook may legitimately arrive before the gateway response.
  if p_action='outcome' or outcome <> 'paid' then
    update private.gift_card_orders set transaction_id=coalesce(transaction_id,tx),
      status=case when status in ('issued','failed') then status when outcome='paid' then 'pending' else outcome end
    where id=purchase.id returning * into purchase;
    return jsonb_build_object('status',purchase.status);
  end if;

  if purchase.card_id is null then
    card := private.gift_card_issue('purchase', jsonb_build_object(
      'order_id',purchase.id,'code_hash',p_data->>'code_hash','code_last4',p_data->>'code_last4',
      'amount_cents',purchase.amount_cents,'currency',purchase.currency,
      'purchaser_name',purchase.purchaser_name,'purchaser_email',purchase.purchaser_email,
      'recipient_name',purchase.recipient_name,'recipient_email',purchase.recipient_email,
      'recipient_message',purchase.recipient_message))->'card';
    update private.gift_card_orders set status='issued', transaction_id=tx, paid_event_id=p_data->>'event_id',
      card_id=(card->>'id')::uuid where id=purchase.id returning * into purchase;
  end if;

  -- Mail is outside the database transaction. Replay can finish either half
  -- independently. Never send the original code after a staff rotation or void.
  select private.gift_card_summary(g), purchase.delivered or g.status<>'active',
    g.code_hash is distinct from p_data->>'code_hash'
    into strict card, delivery_done, changed_code from private.gift_cards g where g.id=purchase.card_id;
  if changed_code and not delivery_done then
    -- Key rotation must not silently suppress or send an invalid credential.
    if not exists (select from private.gift_card_audit where gift_card_id=purchase.card_id and action='resend')
    then raise exception 'gift_delivery_unavailable'; end if;
    delivery_done:=true;
  end if;
  if delivery_done and purchase.receipted then return jsonb_build_object('status','issued'); end if;
  if purchase.mail_lease is not null and purchase.mail_claimed_at > now() - interval '1 minute' then
    -- The original dispatcher may have crashed. Do not acknowledge a replay
    -- until we know both messages were accepted or superseded by staff.
    raise exception 'gift_delivery_pending';
  end if;
  update private.gift_card_orders set mail_lease=gen_random_uuid(),mail_claimed_at=now()
    where id=purchase.id returning * into purchase;
  return jsonb_build_object('status','issued','mail_lease',purchase.mail_lease,'delivery_done',delivery_done,
    'receipt_done',purchase.receipted,'card',card);
end;
$$;
revoke all on function public.gift_card_purchase_command(text,jsonb) from public,anon,authenticated;
grant execute on function public.gift_card_purchase_command(text,jsonb) to service_role;

commit;
