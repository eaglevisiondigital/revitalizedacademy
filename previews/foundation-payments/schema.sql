-- Install only in the disposable Foundation preview database.
do $$
begin
  if current_database() <> 'rva_foundation_preview' then
    raise exception 'A disposable rva_foundation_preview database is required';
  end if;
end;
$$;
create schema foundation_preview;
revoke all on schema foundation_preview from public;
set search_path = foundation_preview, pg_catalog;

create sequence document_number;
create table invoice (
  id uuid primary key default gen_random_uuid(),
  number bigint not null unique default nextval('document_number'),
  receipt_number bigint unique,
  contact_id uuid not null references public.contacts(id),
  reference uuid not null unique,
  source text not null check (source in ('staff', 'synthetic')),
  country text not null,
  region text not null,
  currency text not null,
  amount_cents integer not null check (amount_cents = 8900),
  mid_tag text not null,
  recipient text not null check (recipient ~ '^[a-z0-9._+-]{1,64}@example[.]invalid$'),
  status text not null default 'pending'
    check (status in ('pending', 'failed', 'paid', 'settled', 'voided', 'refunded')),
  transaction_id text,
  created_by uuid,
  paid_by uuid,
  issued_at timestamptz not null default now(),
  paid_at timestamptz,
  check ((country, currency) in (('US', 'USD'), ('CA', 'CAD'))),
  check (region ~ '^[A-Z]{2}$' and (country <> 'CA' or region <> 'QC')),
  check ((source = 'staff' and mid_tag = 'MANUAL' and transaction_id is null)
      or (source = 'synthetic' and mid_tag = 'SYNTHETIC-' || country)),
  unique (mid_tag, transaction_id)
);
create index invoice_contact_number on invoice (contact_id, number desc);
create table event (
  mid_tag text not null,
  event_id text not null,
  payload jsonb not null,
  primary key (mid_tag, event_id)
);
create table delivery (
  invoice_id uuid not null references invoice(id),
  kind text not null check (kind in ('invoice', 'receipt')),
  sent_at timestamptz,
  primary key (invoice_id, kind)
);
alter table invoice enable row level security;
alter table event enable row level security;
alter table delivery enable row level security;

create function issue(p_contact uuid, p_reference uuid, p_source text, p_country text,
  p_region text, p_recipient text, p_actor uuid)
returns foundation_preview.invoice language plpgsql set search_path = '' as $$
declare
  doc foundation_preview.invoice;
  price record;
  market text := upper(trim(p_country));
  region_code text := upper(trim(p_region));
begin
  if not coalesce(
    (market = 'CA' and region_code in ('AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','SK','YT'))
    or (market = 'US' and region_code in (
      'AK','AL','AR','AZ','CA','CO','CT','DC','DE','FL','GA','HI','IA','ID','IL','IN','KS','KY','LA','MA','MD','ME',
      'MI','MN','MO','MS','MT','NC','ND','NE','NH','NJ','NM','NV','NY','OH','OK','OR','PA','RI','SC','SD','TN','TX',
      'UT','VA','VT','WA','WI','WV','WY'
    )), false) then
    raise exception 'country_or_region_unavailable' using errcode = '22023';
  end if;
  -- Serialize retries before allocating a number.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_reference::text, 0));
  select * into doc from foundation_preview.invoice where reference = p_reference for update;
  if not found then
    select currency, amount_cents into price
    from public.program_plan_prices
    where plan_code = 'holistic_foundations_3_month' and market_code = market
      and currency = case market when 'US' then 'USD' else 'CAD' end
      and active and effective_from <= now() and (effective_until is null or effective_until > now());
    if not found or price.amount_cents <> 8900
      or price.currency <> (case market when 'US' then 'USD' else 'CAD' end) then
      raise exception 'preview_price_unavailable' using errcode = '22023';
    end if;
    insert into foundation_preview.invoice(contact_id, reference, source, country, region,
      currency, amount_cents, mid_tag, recipient, created_by)
    values (p_contact, p_reference, p_source, market, region_code, price.currency,
      price.amount_cents, case when p_source = 'staff' then 'MANUAL' else 'SYNTHETIC-' || market end,
      lower(trim(p_recipient)), p_actor)
    returning * into doc;
  elsif (doc.contact_id, doc.source, doc.country, doc.region, doc.recipient)
    is distinct from (p_contact, p_source, market, region_code, lower(trim(p_recipient))) then
    raise exception 'billing_reference_conflict' using errcode = '23505';
  end if;
  return doc;
end;
$$;

create function staff_create(p_contact uuid, p_reference uuid, p_country text, p_region text, p_recipient text)
returns foundation_preview.invoice language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_manage_payment_contact(p_contact, true) then
    raise exception 'finance_access_required' using errcode = '42501';
  end if;
  return foundation_preview.issue(p_contact, p_reference, 'staff', p_country, p_region, p_recipient, auth.uid());
end;
$$;

create function staff_action(p_invoice uuid, p_action text)
returns foundation_preview.invoice language plpgsql security definer set search_path = '' as $$
declare doc foundation_preview.invoice;
begin
  select * into doc from foundation_preview.invoice where id = p_invoice for update;
  if not found or not private.can_manage_payment_contact(doc.contact_id, true) then
    raise exception 'finance_access_required' using errcode = '42501';
  end if;
  if p_action = 'send' then
    insert into foundation_preview.delivery(invoice_id, kind) values (doc.id, 'invoice')
    on conflict do nothing;
  elsif p_action = 'mark-paid' and doc.source = 'staff' then
    if doc.status = 'pending' then
      update foundation_preview.invoice set status = 'paid', paid_at = now(), paid_by = auth.uid(),
        receipt_number = nextval('foundation_preview.document_number') where id = doc.id returning * into doc;
    end if;
    insert into foundation_preview.delivery(invoice_id, kind) values (doc.id, 'receipt')
    on conflict do nothing;
  else
    raise exception 'invalid_staff_action' using errcode = '22023';
  end if;
  return doc;
end;
$$;

create function staff_reconcile(p_contact uuid, p_status text, p_country text, p_currency text,
  p_mid text, p_before bigint)
returns setof foundation_preview.invoice language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_manage_payment_contact(p_contact, false) then
    raise exception 'finance_access_required' using errcode = '42501';
  end if;
  return query select i.* from foundation_preview.invoice i
  where i.contact_id = p_contact
    and (p_status is null or i.status = p_status)
    and (p_country is null or i.country = p_country)
    and (p_currency is null or i.currency = p_currency)
    and (p_mid is null or i.mid_tag = p_mid)
    and (p_before is null or i.number < p_before)
  order by i.number desc limit 100;
end;
$$;

create function synthetic_event(p_contact uuid, p_reference uuid, p_country text, p_region text,
  p_recipient text, p_event text, p_transaction text, p_status text, p_currency text,
  p_amount integer, p_mid text)
returns foundation_preview.invoice language plpgsql set search_path = '' as $$
declare
  doc foundation_preview.invoice;
  body jsonb;
  event_inserted boolean;
  next_status text;
begin
  if not coalesce(p_event ~ '^[A-Za-z0-9_-]{1,100}$'
    and p_transaction ~ '^[A-Za-z0-9_-]{1,100}$'
    and p_status in ('pending', 'failed', 'paid', 'settled', 'voided', 'refunded'), false) then
    raise exception 'invalid_synthetic_event' using errcode = '22023';
  end if;
  doc := foundation_preview.issue(p_contact, p_reference, 'synthetic', p_country, p_region, p_recipient, null);
  if (doc.currency, doc.amount_cents, doc.mid_tag) is distinct from (p_currency, p_amount, p_mid)
    or (doc.transaction_id is not null and doc.transaction_id <> p_transaction) then
    raise exception 'payment_identity_mismatch' using errcode = '22023';
  end if;
  body := jsonb_build_array(doc.id, p_transaction, p_status, p_currency, p_amount);
  insert into foundation_preview.event(mid_tag, event_id, payload) values (p_mid, p_event, body)
    on conflict do nothing returning true into event_inserted;
  if event_inserted is null then
    if body is distinct from (select payload from foundation_preview.event where mid_tag = p_mid and event_id = p_event) then
      raise exception 'event_identity_conflict' using errcode = '23505';
    end if;
    return doc;
  end if;
  next_status := case
    when doc.status in ('voided', 'refunded') then doc.status
    when p_status in ('voided', 'refunded') then p_status
    when doc.status = 'settled' then doc.status
    when p_status = 'settled' then p_status
    when doc.status = 'paid' then doc.status
    when p_status = 'pending' then doc.status
    else p_status
  end;
  update foundation_preview.invoice set status = next_status, transaction_id = p_transaction
    where id = doc.id returning * into doc;
  insert into foundation_preview.delivery(invoice_id, kind) values (doc.id, 'invoice') on conflict do nothing;
  if doc.status in ('paid', 'settled') and doc.receipt_number is null then
    update foundation_preview.invoice set receipt_number = nextval('foundation_preview.document_number'), paid_at = now()
      where id = doc.id returning * into doc;
    insert into foundation_preview.delivery(invoice_id, kind) values (doc.id, 'receipt');
  end if;
  return doc;
end;
$$;

revoke all on all tables in schema foundation_preview from public, anon, authenticated, service_role;
revoke all on all sequences in schema foundation_preview from public, anon, authenticated, service_role;
revoke all on all functions in schema foundation_preview from public, anon, authenticated, service_role;
grant usage on schema foundation_preview to authenticated;
grant execute on function staff_create(uuid, uuid, text, text, text),
  staff_action(uuid, text), staff_reconcile(uuid, text, text, text, text, bigint) to authenticated;
reset search_path;
