create table private.payment_invoices (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.contacts(id),
  created_by uuid not null references auth.users(id),
  nonce uuid not null,
  description text not null check (length(description) between 1 and 500),
  total_cents integer not null check (total_cents between 1 and 2000000000),
  country text not null,
  currency text not null,
  created_at timestamptz not null default now(),
  payment_request_id uuid unique references private.payment_requests(id),
  send_started_at timestamptz,
  send_claim_id uuid,
  send_claimed_at timestamptz,
  sent_at timestamptz,
  reconciled_entry_id uuid,
  reconciled_at timestamptz,
  reconciled_by uuid references auth.users(id),
  paid_at timestamptz,
  paid_by uuid references auth.users(id),
  unique (created_by, nonce),
  check ((country = 'CA' and currency = 'CAD') or (country = 'US' and currency = 'USD'))
);
create index payment_invoices_contact_created on private.payment_invoices(contact_id, created_at desc);
alter table private.payment_invoices enable row level security;
revoke all on private.payment_invoices from public, anon, authenticated;

create function private.payment_invoice_ledger(r private.payment_requests)
returns table (net_cents bigint, entry_id uuid, attempt_id uuid)
language sql stable set search_path = '' as $$
  with entries as (
    select l.attempt_id as id, l.attempt_id, l.signed_amount_cents as amount_cents
    from private.nmi_payment_ledger l
    where r.merchant_route in ('CA_NMI', 'US_NMI')
      and l.payment_request_id = r.id and l.contact_id = r.contact_id
      and l.currency = r.currency and l.provider_mode = r.provider_mode
      and exists (
        select 1 from private.payment_installments i
        where i.id = l.installment_id and i.request_id = r.id and i.number = 1
      )
    union all
    select p.id, null::uuid,
      case when p.transaction_type = 'payment' then p.amount_cents else -p.amount_cents end
    from public.payment_records p
    where r.merchant_route = 'CA_AUTHORIZE_NET'
      and p.status = 'recorded' and p.transaction_type in ('payment', 'refund', 'reversal')
      and p.payment_request_id = r.id and p.contact_id = r.contact_id
      and p.currency = r.currency and p.provider_mode = r.provider_mode
      and p.merchant_route = r.merchant_route
      and exists (
        select 1 from private.payment_installments i
        where i.id = p.installment_id and i.request_id = r.id and i.number = 1
      )
  )
  select coalesce(sum(amount_cents), 0),
    case when count(*) filter (where amount_cents > 0) = 1
      then (array_agg(id) filter (where amount_cents = r.total_cents))[1] end,
    case when count(*) filter (where amount_cents > 0) = 1
      then (array_agg(attempt_id) filter (where amount_cents = r.total_cents))[1] end
  from entries;
$$;

create function private.payment_invoice_snapshot(v private.payment_invoices)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', v.id, 'description', v.description, 'created_at', v.created_at,
    'currency', v.currency, 'total_cents', v.total_cents, 'provider_mode', r.provider_mode,
    'merchant_route', r.merchant_route, 'sent_at', v.sent_at,
    'reconciled_at', v.reconciled_at, 'paid_at', v.paid_at, 'ledger_paid_cents', l.net_cents,
    'provider_status', r.status, 'reversal_status', reversal.status,
    'attempt_id', case when l.net_cents = v.total_cents and r.status in ('paid', 'settled')
      and (reversal.status is null or reversal.status = 'failed') then l.attempt_id end,
    'status', case
      when v.payment_request_id is null then 'draft'
      when r.status in ('refunded', 'voided') and l.net_cents = 0 then r.status
      when l.net_cents = v.total_cents and l.entry_id is not null and r.status in ('paid', 'settled') then
        case
          when v.reconciled_entry_id is distinct from l.entry_id then 'payment_received'
          when v.paid_at is not null then 'paid'
          else 'reconciled'
        end
      when l.net_cents <> 0 or r.status = 'review' then 'payment_review'
      when r.status = 'failed' then 'payment_failed'
      when v.sent_at is not null then 'sent'
      else 'sending'
    end
  )
  from (select 1) s
  left join private.payment_requests r on r.id = v.payment_request_id
  cross join lateral private.payment_invoice_ledger(r) l
  left join lateral (
    select a.status from private.nmi_payment_attempts a
    where a.original_attempt_id = l.attempt_id
    order by a.created_at desc, a.id desc limit 1
  ) reversal on true;
$$;

-- Only a server-verified staff identity may reach this command. Finance permission and contact scope
-- are evaluated again for every action, including delivery completion and paid-state changes.
create function public.payment_invoice_command(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v private.payment_invoices;
  r private.payment_requests;
  c public.contacts;
  actor uuid := (p_data->>'actor_id')::uuid;
  contact uuid;
  market text;
  invoice_description text := trim(p_data->>'description');
  invoice_total integer;
  request_id uuid;
  selected_gateway text := p_data->>'gateway';
  mode text := p_data->>'provider_mode';
  route text;
  email text;
  ledger record;
  result jsonb;
begin
  if p_action in ('list', 'create') then
    contact := (p_data->>'contact_id')::uuid;
  else
    select * into v from private.payment_invoices where id = (p_data->>'invoice_id')::uuid for update;
    contact := v.contact_id;
  end if;

  if contact is null or not exists (
    select 1 from public.staff_access s where s.user_id = actor and s.status = 'active'
      and (s.role <> 'coach' or s.onboarding_status = 'complete')
      and private.staff_action_allowed(actor, case when p_action = 'list' then 'finance.view' else 'finance.manage' end, contact)
  ) then
    raise exception 'invoice_not_available' using errcode = '42501';
  end if;

  if p_action = 'list' then
    select coalesce(jsonb_agg(private.payment_invoice_snapshot(i) order by i.created_at desc), '[]'::jsonb)
      into result from private.payment_invoices i where i.contact_id = contact;
    return result;
  end if;
  if p_action = 'create' then
    select private.normalized_contact_market(country) into market from public.contacts where id = contact;
    if market is null or market not in ('CA', 'US') then raise exception 'invoice_market_unavailable'; end if;
    invoice_total := (p_data->>'total_cents')::integer;
    if invoice_total is null or invoice_total not between 1 and 2000000000
      or coalesce(length(invoice_description), 0) not between 1 and 500 then
      raise exception 'invalid_invoice';
    end if;

    insert into private.payment_invoices(contact_id, created_by, nonce, description, total_cents, country, currency)
    values(contact, actor, (p_data->>'nonce')::uuid, invoice_description, invoice_total,
      market, case when market = 'CA' then 'CAD' else 'USD' end)
    on conflict (created_by, nonce) do nothing
    returning * into v;
    if v.id is null then
      select * into strict v from private.payment_invoices where created_by = actor and nonce = (p_data->>'nonce')::uuid;
      if (v.contact_id, v.description, v.total_cents) is distinct from (contact, invoice_description, invoice_total) then
        raise exception 'invalid_invoice';
      end if;
    end if;
    return private.payment_invoice_snapshot(v);
  end if;

  if v.payment_request_id is not null then
    select * into strict r from private.payment_requests where id = v.payment_request_id for update;
  end if;

  if p_action in ('delivery_context', 'claim_send') then
    if v.sent_at is not null then return jsonb_build_object('invoice', private.payment_invoice_snapshot(v)); end if;
    select * into strict c from public.contacts where id = v.contact_id;
    if private.normalized_contact_market(c.country) is distinct from v.country then
      raise exception 'invoice_market_unavailable';
    end if;
    email := coalesce(r.payer_email, lower(trim(c.email)));
    if email is null or length(email) > 254 or email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
      raise exception 'invoice_not_available';
    end if;
    if p_action = 'delivery_context' then
      return jsonb_build_object('payer_email', email, 'currency', v.currency, 'gateway', case
        when r.merchant_route in ('CA_NMI', 'US_NMI') then 'nmi'
        when r.merchant_route = 'CA_AUTHORIZE_NET' then 'authorize_net'
      end);
    end if;

    if v.send_claimed_at > now() - interval '30 seconds' then raise exception 'invoice_delivery_in_progress'; end if;
    if v.send_started_at < now() - interval '23 hours' then raise exception 'invoice_delivery_review'; end if;
    if email is distinct from p_data->>'payer_email' or mode is null or mode not in ('sandbox', 'live')
        or not coalesce(p_data->>'token_hash' ~ '^[a-f0-9]{64}$', false) then
      raise exception 'invoice_not_available';
    end if;
    route := case
      when selected_gateway = 'nmi' then v.country || '_NMI'
      when selected_gateway = 'authorize_net' and v.country = 'CA' then 'CA_AUTHORIZE_NET'
    end;
    if route is null then raise exception 'invoice_market_unavailable'; end if;

    if r.id is null then
      insert into private.payment_requests(contact_id, token_hash, nonce, product, description,
        payer_name, payer_email, country, currency, merchant_route, provider_mode, plan, total_cents, created_by)
      values(v.contact_id, p_data->>'token_hash', gen_random_uuid(), 'custom', v.description,
        concat_ws(' ', c.first_name, c.last_name), email, v.country, v.currency, route, mode,
        'one_time', v.total_cents, v.created_by)
      returning id into request_id;
      insert into private.payment_installments(request_id, number, amount_cents, due_at)
      values(request_id, 1, v.total_cents, now());
    elsif (r.token_hash, r.provider_mode, r.merchant_route)
        is distinct from (p_data->>'token_hash', mode, route) then
      raise exception 'invoice_delivery_review';
    end if;

    update private.payment_invoices set payment_request_id = coalesce(request_id, r.id),
      send_started_at = coalesce(send_started_at, now()), send_claim_id = gen_random_uuid(), send_claimed_at = now()
      where id = v.id returning * into v;
    return jsonb_build_object('claim_id', v.send_claim_id, 'description', v.description,
      'payer_email', email, 'total_cents', v.total_cents, 'currency', v.currency);
  end if;

  if p_action in ('sent', 'release_send') then
    if v.sent_at is not null then return private.payment_invoice_snapshot(v); end if;
    if v.send_claim_id is null or v.send_claim_id is distinct from (p_data->>'claim_id')::uuid then
      raise exception 'invoice_delivery_in_progress';
    end if;
    update private.payment_invoices set send_claim_id = null, send_claimed_at = null,
      sent_at = case when p_action = 'sent' then now() else sent_at end
      where id = v.id returning * into v;
    return private.payment_invoice_snapshot(v);
  end if;

  if p_action in ('reconcile', 'mark_paid') then
    if v.sent_at is null then raise exception 'invoice_not_sent'; end if;
    select * into ledger from private.payment_invoice_ledger(r);
    if ledger.entry_id is null or ledger.net_cents <> v.total_cents or r.status not in ('paid', 'settled') then
      raise exception 'invoice_ledger_unmatched';
    end if;
    if p_action = 'reconcile' and v.reconciled_entry_id is distinct from ledger.entry_id then
      update private.payment_invoices set reconciled_entry_id = ledger.entry_id, reconciled_at = now(), reconciled_by = actor,
        paid_at = null, paid_by = null where id = v.id returning * into v;
    elsif p_action = 'mark_paid' and v.reconciled_entry_id is distinct from ledger.entry_id then
      raise exception 'invoice_reconcile_required';
    elsif p_action = 'mark_paid' and v.paid_at is null then
      update private.payment_invoices set paid_at = now(), paid_by = actor where id = v.id returning * into v;
    end if;
    return private.payment_invoice_snapshot(v);
  end if;

  raise exception 'invalid_invoice';
end;
$$;

revoke all on function private.payment_invoice_ledger(private.payment_requests),
  private.payment_invoice_snapshot(private.payment_invoices) from public, anon, authenticated;
revoke all on function public.payment_invoice_command(text, jsonb) from public, anon, authenticated;
grant execute on function public.payment_invoice_command(text, jsonb) to service_role;

-- The staff invoice view owns the status and actions for invoice-backed requests.
create or replace function public.staff_list_payment_requests(p_contact uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_manage_payment_contact(p_contact, false) then raise exception 'Not authorized'; end if;
  return coalesce((
    select jsonb_agg(private.payment_request_summary(r.id) || jsonb_build_object(
      'id', r.id, 'created_at', r.created_at, 'sales_rep', r.sales_rep,
      'referral_source', r.referral_source, 'campaign_source', r.campaign_source
    ) order by r.created_at desc)
    from private.payment_requests r where r.contact_id = p_contact
      and not exists (select 1 from private.payment_invoices i where i.payment_request_id = r.id)
  ), '[]'::jsonb);
end;
$$;
