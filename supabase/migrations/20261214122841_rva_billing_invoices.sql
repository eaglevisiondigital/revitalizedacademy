begin;

alter table private.payment_invoices
  add column line_items jsonb,
  add column due_date date,
  add column client_note text check (length(client_note) <= 1000),
  add column voided_at timestamptz,
  add column voided_by uuid references auth.users(id),
  add column void_reason text check (length(void_reason) between 1 and 1000);

-- External receipts against these invoices do not change enrollment-payment records.
create table private.payment_invoice_external_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references private.payment_invoices(id),
  nonce uuid not null,
  amount_cents integer not null check (amount_cents > 0),
  received_date date not null,
  method_note text not null check (length(method_note) between 1 and 250),
  recorded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (invoice_id, nonce)
);
alter table private.payment_invoice_external_payments enable row level security;
revoke all on private.payment_invoice_external_payments from public, anon, authenticated, service_role;

create function private.rva_billing_invoice_lines(p_lines jsonb)
returns integer language plpgsql immutable set search_path = '' as $$
declare
  line jsonb;
  total bigint := 0;
  amount bigint;
begin
  if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'invalid_invoice'; end if;
  if jsonb_array_length(p_lines) not between 1 and 30 then raise exception 'invalid_invoice'; end if;
  for line in select value from jsonb_array_elements(p_lines) loop
    if jsonb_typeof(line) is distinct from 'object' or jsonb_typeof(line->'description') is distinct from 'string'
      or length(trim(line->>'description')) not between 1 and 500
      or jsonb_typeof(line->'amount_cents') is distinct from 'number'
      or line->>'amount_cents' !~ '^[1-9][0-9]{0,9}$' then
      raise exception 'invalid_invoice';
    end if;
    amount := (line->>'amount_cents')::bigint;
    total := total + amount;
  end loop;
  if total not between 1 and 2000000000 then raise exception 'invalid_invoice'; end if;
  return total::integer;
end;
$$;

create function private.rva_billing_invoice_snapshot(v private.payment_invoices, r private.payment_requests)
returns jsonb language sql stable set search_path = '' set timezone = 'UTC' as $$
  with info as (
    select c.id as contact_id, trim(concat_ws(' ', c.first_name, c.last_name)) as client_name,
      sum_paid.total, recorded.payments, e.first_due, e.first_paid, e.first_status, e.first_amount,
      coalesce(v.total_cents, case when r.product = 'program_plan' then e.first_amount end, r.total_cents) as total_cents,
      coalesce(v.due_date, e.first_due::date) as due_date,
      v.id is not null and v.currency = 'CAD' and (r.id is null or r.merchant_route = 'CA_NMI' and r.provider_mode = 'sandbox') as can_adjust,
      r.id is not null and coalesce(e.first_status in ('processing', 'authorized', 'review'), false) as payment_pending,
      v.sent_at as sent_at
    from public.contacts c
    left join private.payment_installments e0 on e0.request_id = r.id and e0.number = 1
    cross join lateral (select e0.due_at first_due, e0.paid_at first_paid, e0.status first_status, e0.amount_cents first_amount) e
    cross join lateral (
      select greatest(0, coalesce(sum(pay.amount_cents), 0)) total
      from (
        select n.signed_amount_cents::bigint amount_cents from private.nmi_payment_ledger n
        where n.payment_request_id = r.id and n.installment_id = e0.id
        union all
        select case when p.transaction_type = 'payment' then p.amount_cents else -p.amount_cents end
        from public.payment_records p where p.status = 'recorded' and p.transaction_type in ('payment', 'refund', 'reversal')
          and p.payment_request_id = r.id and p.installment_id = e0.id and r.merchant_route not in ('CA_NMI', 'US_NMI')
        union all
        select p.amount_cents from private.payment_invoice_external_payments p where p.invoice_id = v.id
      ) pay
    ) sum_paid
    cross join lateral (
      select coalesce(jsonb_agg(jsonb_build_object('amount_cents', a.amount_cents, 'received_at', a.received_at,
        'method', a.method, 'method_note', a.method_note, 'status', a.status) order by a.received_at desc), '[]'::jsonb) payments
      from (
        select p.amount_cents, p.received_date::timestamptz as received_at, 'external' as method, p.method_note, 'recorded' as status
        from private.payment_invoice_external_payments p where p.invoice_id = v.id
        union all
        select n.signed_amount_cents, n.occurred_at, 'card', null, 'recorded'
        from private.nmi_payment_ledger n where n.payment_request_id = r.id and n.installment_id = e0.id
          and n.purpose = 'sale' and n.status = 'succeeded'
      ) a
    ) recorded
    where c.id = coalesce(v.contact_id, r.contact_id)
  ), state as (
    select info.*, case
      when v.voided_at is not null or total = 0 and first_status = 'voided' then 'voided'
      when total = 0 and first_status = 'refunded' then 'refunded'
      when total >= total_cents then 'paid'
      when payment_pending then 'payment_review'
      when total > 0 then 'partially_paid'
      when (sent_at is not null or v.id is null) and due_date < current_date then 'overdue'
      when first_status = 'failed' then 'payment_failed'
      when sent_at is not null then 'sent'
      when v.id is null then 'awaiting_payment'
      when r.id is not null then 'sending'
      else 'draft'
    end as status
    from info
  )
  select jsonb_build_object(
    'id', coalesce(v.id, r.id), 'contact_id', contact_id, 'client_name', client_name,
    'kind', case when v.id is null then case when r.product = 'program_plan' then 'enrollment' else 'direct' end
      when v.line_items is null then 'legacy' else 'generic' end,
    'description', coalesce(v.description, r.description), 'currency', coalesce(v.currency, r.currency),
    'total_cents', total_cents, 'ledger_paid_cents', total, 'created_at', coalesce(v.created_at, r.created_at),
    'line_items', coalesce(v.line_items, jsonb_build_array(jsonb_build_object('description', coalesce(v.description, r.description), 'amount_cents', total_cents))),
    'due_date', due_date, 'note', v.client_note, 'recipient', case when sent_at is not null then r.payer_email end,
    'sent_at', sent_at, 'paid_at', case when status = 'paid' then coalesce(v.paid_at, first_paid) end,
    'voided_at', v.voided_at, 'voided_by', v.voided_by, 'voided_by_name',
    (select nullif(trim(s.display_name), '') from public.staff_access s where s.user_id = v.voided_by), 'void_reason', v.void_reason,
    'status', status, 'payments', payments,
    'can_edit', can_adjust and r.id is null and status = 'draft',
    'can_send', can_adjust and sent_at is null and status in ('draft', 'sending', 'partially_paid'),
    'can_external', can_adjust and not payment_pending and total < total_cents
      and status not in ('refunded', 'voided') and coalesce(first_status not in ('refunded', 'voided'), true)
      and (v.send_started_at is null or v.sent_at is not null),
    'can_void', can_adjust and not payment_pending
      and status in ('draft', 'sent', 'overdue', 'partially_paid', 'payment_failed')
      and (r.id is null or v.sent_at is not null),
    'attempt_id', private.invoice_reversal_attempt_id(r.id),
    'can_reverse_void', coalesce(first_status = 'paid', false),
    'reversals', private.invoice_reversal_history(r.id)
  ) from state;
$$;

create function private.rva_billing_invoice_payment_state(p_request uuid, p_cents integer)
returns void language plpgsql set search_path = '' as $$
begin
  if p_request is null then return; end if;
  if p_cents > 0 then
    update private.payment_installments set amount_cents = p_cents, status = 'pending'
      where request_id = p_request and number = 1;
    update private.payment_requests set status = 'pending' where id = p_request;
  else
    update private.payment_installments set status = 'paid', paid_at = now()
      where request_id = p_request and number = 1;
    update private.payment_requests set status = 'paid' where id = p_request;
  end if;
end;
$$;

create or replace function public.payment_invoice_command(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  v private.payment_invoices;
  r private.payment_requests;
  c public.contacts;
  payment_record private.payment_invoice_external_payments;
  actor uuid := (p_data->>'actor_id')::uuid;
  contact uuid := (p_data->>'contact_id')::uuid;
  requested_status text := nullif(p_data->>'status', '');
  invoice_lines jsonb;
  invoice_total integer;
  invoice_description text;
  invoice_due date;
  invoice_note text;
  action_nonce uuid;
  amount integer;
  payment_date date;
  method_note text;
  job_email text;
  ledger record;
  result jsonb;
  page_limit integer := least(100, greatest(1, coalesce((p_data->>'limit')::integer, 50)));
  page_offset integer := greatest(0, coalesce((p_data->>'offset')::integer, 0));
begin
  -- The existing token summary checks the optional member identity before requesting these details.
  if p_action = 'public_details' then
    select * into r from private.payment_requests where token_hash = p_data->>'token_hash';
    if r.merchant_route is distinct from 'CA_NMI' or r.provider_mode is distinct from 'sandbox' then return 'null'::jsonb; end if;
    select * into v from private.payment_invoices where payment_request_id = r.id;
    if v.id is null then return 'null'::jsonb; end if;
    if r.expires_at <= now() or v.sent_at is null then raise exception 'link_unavailable'; end if;
    return jsonb_build_object('line_items', coalesce(v.line_items, jsonb_build_array(
      jsonb_build_object('description', v.description, 'amount_cents', v.total_cents))), 'due_date', v.due_date, 'note', v.client_note,
      'external_paid_cents', (select coalesce(sum(amount_cents), 0)
        from private.payment_invoice_external_payments where invoice_id = v.id));
  end if;

  if p_action = 'receipt_claim' then
    with picked as (
      select o.id from private.payment_receipt_outbox o join private.payment_requests pr on pr.id = o.request_id
      where o.provider_mode = 'sandbox' and pr.merchant_route = 'CA_NMI'
        and exists (select 1 from private.payment_invoices i where i.payment_request_id = pr.id)
        and lower(pr.payer_email) in (select jsonb_array_elements_text(p_data->'recipients'))
        and o.sent_at is null and o.cancelled_at is null and o.created_at > now() - interval '23 hours'
        and (o.claimed_at is null or o.claimed_at < now() - interval '5 minutes') and o.attempts < 5
      order by o.created_at, o.id limit 1 for update of o skip locked
    ), claimed as (
      update private.payment_receipt_outbox o set claimed_at = clock_timestamp(), attempts = o.attempts + 1
      from picked where o.id = picked.id returning o.*
    )
    select jsonb_build_object('id', cl.id, 'claim', cl.claimed_at, 'amount_cents', cl.amount_cents,
      'payer_email', pr.payer_email, 'description', pr.description)
    into result from claimed cl join private.payment_requests pr on pr.id = cl.request_id;
    return coalesce(result, 'null'::jsonb);
  end if;

  if p_action = 'receipt_done' then
    update private.payment_receipt_outbox o set
      sent_at = case when p_data->'delivered' = 'true'::jsonb then now() end,
      error_code = case when p_data->'delivered' is distinct from 'true'::jsonb then 'receipt_delivery_pending' end
    where id = (p_data->>'id')::uuid and claimed_at = (p_data->>'claim')::timestamptz
      and provider_mode = 'sandbox' and sent_at is null and cancelled_at is null
      and exists (select 1 from private.payment_invoices where payment_request_id = o.request_id);
    return '{}'::jsonb;
  end if;

  if not exists (
    select 1 from public.staff_access s where s.user_id = actor and s.status = 'active'
      and (s.role <> 'coach' or s.onboarding_status = 'complete')
      and private.staff_has_permission(actor, 'finance.manage')
  ) then raise exception 'invoice_not_available' using errcode = '42501'; end if;

  if p_action in ('list', 'global_list') then
    if p_action = 'list' and (contact is null or not private.staff_action_allowed(actor, 'finance.manage', contact)) then
      raise exception 'invoice_not_available' using errcode = '42501';
    end if;
    if requested_status is not null and requested_status not in ('draft', 'sending', 'sent', 'paid', 'partially_paid',
      'overdue', 'voided', 'refunded', 'awaiting_payment', 'payment_review', 'payment_failed') then raise exception 'invalid_invoice'; end if;
    with candidates as (
      select i, pr, i.id as id, i.created_at from private.payment_invoices i
      left join private.payment_requests pr on pr.id = i.payment_request_id
      where (contact is null or i.contact_id = contact) and private.staff_action_allowed(actor, 'finance.manage', i.contact_id)
      union all
      select null::private.payment_invoices, pr, pr.id, pr.created_at from private.payment_requests pr
      where pr.product in ('program_plan', 'custom') and (contact is null or pr.contact_id = contact)
        and private.staff_action_allowed(actor, 'finance.manage', pr.contact_id)
        and not exists (select 1 from private.payment_invoices i where i.payment_request_id = pr.id)
    ), filtered as (
      select private.rva_billing_invoice_snapshot(candidates.i, candidates.pr) as invoice, created_at, id
      from candidates
      where requested_status is null
        or private.rva_billing_invoice_snapshot(candidates.i, candidates.pr)->>'status' = requested_status
      order by created_at desc, id desc
      offset case when p_action = 'global_list' then page_offset else 0 end
      limit case when p_action = 'global_list' then page_limit + 1 else null end
    ), numbered as (
      select *, row_number() over (order by created_at desc, id desc) as position from filtered
    )
    select case when p_action = 'list' then coalesce(jsonb_agg(invoice order by position), '[]'::jsonb)
      else jsonb_build_object('invoices', coalesce(jsonb_agg(invoice order by position) filter (where position <= page_limit), '[]'::jsonb),
        'has_more', count(*) > page_limit) end
    into result from numbered;
    return result;
  end if;

  if p_action = 'create' then
    select * into c from public.contacts where id = contact;
  else
    select * into v from private.payment_invoices where id = (p_data->>'invoice_id')::uuid for update;
    select * into c from public.contacts where id = v.contact_id;
  end if;
  if c.id is null or not private.staff_action_allowed(actor, 'finance.manage', c.id) then
    raise exception 'invoice_not_available' using errcode = '42501';
  end if;
  if v.payment_request_id is not null then
    select * into strict r from private.payment_requests where id = v.payment_request_id for update;
  end if;

  if p_action in ('create', 'edit') then
    invoice_lines := p_data->'line_items';
    invoice_total := private.rva_billing_invoice_lines(invoice_lines);
    invoice_description := trim(invoice_lines->0->>'description');
    invoice_due := (p_data->>'due_date')::date;
    invoice_note := nullif(trim(p_data->>'note'), '');
    if invoice_due is null or coalesce(length(invoice_note), 0) > 1000 then raise exception 'invalid_invoice'; end if;
    if p_action = 'create' then
      if private.normalized_contact_market(c.country) is distinct from 'CA' then raise exception 'invoice_market_unavailable'; end if;
      action_nonce := (p_data->>'nonce')::uuid;
      insert into private.payment_invoices(contact_id, created_by, nonce, description, total_cents, country, currency,
        line_items, due_date, client_note)
      values(c.id, actor, action_nonce, invoice_description, invoice_total, 'CA', 'CAD', invoice_lines, invoice_due, invoice_note)
      on conflict (created_by, nonce) do nothing returning * into v;
      if v.id is null then
        select * into strict v from private.payment_invoices where created_by = actor and nonce = action_nonce;
        if (v.contact_id, v.line_items, v.due_date, v.client_note) is distinct from (c.id, invoice_lines, invoice_due, invoice_note) then
          raise exception 'invalid_invoice';
        end if;
      end if;
    else
      result := private.rva_billing_invoice_snapshot(v, r);
      if result->'can_edit' is distinct from 'true'::jsonb then raise exception 'invoice_locked'; end if;
      update private.payment_invoices set description = invoice_description, total_cents = invoice_total,
        line_items = invoice_lines, due_date = invoice_due, client_note = invoice_note where id = v.id returning * into v;
    end if;
    if v.payment_request_id is not null then
      select * into strict r from private.payment_requests where id = v.payment_request_id;
    end if;
    return private.rva_billing_invoice_snapshot(v, r);
  end if;

  if p_action in ('delivery_context', 'claim_send') then
    if v.sent_at is not null then return jsonb_build_object('invoice', private.rva_billing_invoice_snapshot(v, r)); end if;
    result := private.rva_billing_invoice_snapshot(v, r);
    if result->'can_send' is distinct from 'true'::jsonb then raise exception 'invoice_locked'; end if;
    if private.normalized_contact_market(c.country) is distinct from 'CA' then raise exception 'invoice_market_unavailable'; end if;
    job_email := lower(trim(c.email));
    if job_email is null or length(job_email) > 254 or job_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
      raise exception 'invoice_not_available';
    end if;
    if p_action = 'delivery_context' then return jsonb_build_object('payer_email', job_email); end if;
    if v.send_claimed_at > now() - interval '30 seconds' then raise exception 'invoice_delivery_in_progress'; end if;
    if v.send_started_at < now() - interval '23 hours' then raise exception 'invoice_delivery_review'; end if;
    if job_email is distinct from p_data->>'payer_email' or p_data->>'provider_mode' is distinct from 'sandbox'
      or not coalesce(p_data->>'token_hash' ~ '^[a-f0-9]{64}$', false) then raise exception 'invoice_not_available'; end if;
    if r.id is null then
      insert into private.payment_requests(contact_id, token_hash, nonce, product, description, payer_name, payer_email,
        country, currency, merchant_route, provider_mode, plan, total_cents, created_by)
      values(c.id, p_data->>'token_hash', gen_random_uuid(), 'custom', v.description, result->>'client_name',
        job_email, 'CA', 'CAD', 'CA_NMI', 'sandbox', 'one_time', v.total_cents, v.created_by) returning * into r;
      insert into private.payment_installments(request_id, number, amount_cents, due_at)
      values(r.id, 1, v.total_cents - (result->>'ledger_paid_cents')::integer, now());
    elsif (r.token_hash, r.provider_mode, r.merchant_route, r.payer_email)
      is distinct from (p_data->>'token_hash', 'sandbox', 'CA_NMI', job_email) then raise exception 'invoice_delivery_review'; end if;
    update private.payment_invoices set payment_request_id = r.id, send_started_at = coalesce(send_started_at, now()),
      send_claim_id = gen_random_uuid(), send_claimed_at = now() where id = v.id returning * into v;
    return jsonb_build_object('claim_id', v.send_claim_id, 'payer_email', r.payer_email,
      'line_items', result->'line_items', 'due_date', v.due_date, 'note', v.client_note,
      'amount_due_cents', v.total_cents - (result->>'ledger_paid_cents')::integer, 'currency', v.currency);
  end if;

  if p_action in ('sent', 'release_send') then
    if v.sent_at is not null then return private.rva_billing_invoice_snapshot(v, r); end if;
    if v.send_claim_id is null or v.send_claim_id is distinct from (p_data->>'claim_id')::uuid then
      raise exception 'invoice_delivery_in_progress';
    end if;
    update private.payment_invoices set send_claim_id = null, send_claimed_at = null,
      sent_at = case when p_action = 'sent' then now() else sent_at end
      where id = v.id returning * into v;
    return private.rva_billing_invoice_snapshot(v, r);
  end if;

  if p_action = 'external' then
    action_nonce := (p_data->>'nonce')::uuid;
    amount := (p_data->>'amount_cents')::integer;
    payment_date := (p_data->>'received_date')::date;
    method_note := trim(p_data->>'method_note');
    if action_nonce is null or amount is null or amount < 1 or payment_date is null or payment_date > current_date
      or coalesce(length(method_note), 0) not between 1 and 250 then raise exception 'invalid_invoice'; end if;
    select * into payment_record from private.payment_invoice_external_payments where invoice_id = v.id and nonce = action_nonce;
    if payment_record.id is not null then
      if (payment_record.amount_cents, payment_record.received_date, payment_record.method_note)
        is distinct from (amount, payment_date, method_note) then raise exception 'invalid_invoice'; end if;
      return private.rva_billing_invoice_snapshot(v, r);
    end if;
    result := private.rva_billing_invoice_snapshot(v, r);
    if result->'can_external' is distinct from 'true'::jsonb then raise exception 'invoice_locked'; end if;
    invoice_total := v.total_cents - (result->>'ledger_paid_cents')::integer;
    if amount > invoice_total then raise exception 'invoice_amount_changed'; end if;
    insert into private.payment_invoice_external_payments(invoice_id, nonce, amount_cents, received_date, method_note, recorded_by)
    values(v.id, action_nonce, amount, payment_date, method_note, actor);
    perform private.rva_billing_invoice_payment_state(r.id, invoice_total - amount);
    if amount = invoice_total then
      update private.payment_invoices set paid_at = now(), paid_by = actor where id = v.id returning * into v;
    end if;
    return private.rva_billing_invoice_snapshot(v, r);
  end if;

  if p_action = 'void' then
    method_note := trim(p_data->>'reason');
    if coalesce(length(method_note), 0) not between 1 and 1000 then raise exception 'invalid_invoice'; end if;
    result := private.rva_billing_invoice_snapshot(v, r);
    if v.voided_at is not null then return result; end if;
    if result->'can_void' is distinct from 'true'::jsonb then raise exception 'invoice_locked'; end if;
    update private.payment_installments set status = 'voided' where request_id = r.id and number = 1;
    update private.payment_requests set status = 'voided' where id = r.id;
    update private.payment_invoices set voided_at = now(), voided_by = actor, void_reason = method_note where id = v.id returning * into v;
    return private.rva_billing_invoice_snapshot(v, r);
  end if;

  -- Retain historical reconciliation actions for cached staff clients.
  if p_action in ('reconcile', 'mark_paid') then
    if v.sent_at is null then raise exception 'invoice_not_sent'; end if;
    select * into ledger from private.payment_invoice_ledger(r);
    if ledger.entry_id is null or ledger.net_cents <> v.total_cents or r.status not in ('paid', 'settled') then
      raise exception 'invoice_ledger_unmatched';
    end if;
    if p_action = 'reconcile' and v.reconciled_entry_id is distinct from ledger.entry_id then
      update private.payment_invoices set reconciled_entry_id = ledger.entry_id, reconciled_at = now(), reconciled_by = actor
        where id = v.id returning * into v;
    elsif p_action = 'mark_paid' and v.reconciled_entry_id is distinct from ledger.entry_id then
      raise exception 'invoice_reconcile_required';
    elsif p_action = 'mark_paid' and v.paid_at is null then
      update private.payment_invoices set paid_at = now(), paid_by = actor where id = v.id returning * into v;
    end if;
    return private.rva_billing_invoice_snapshot(v, r);
  end if;

  raise exception 'invalid_invoice';
end;
$$;

-- Reuse the enrollment checkout contract. For invoices, hold the same request lock used by
-- external payment and void before checking the customer's quoted remaining balance.
alter function public.nmi_checkout_command(text,jsonb) rename to rva_billing_nmi_checkout_core;
alter function public.rva_billing_nmi_checkout_core(text,jsonb) set schema private;
revoke all on function private.rva_billing_nmi_checkout_core(text,jsonb) from public, anon, authenticated, service_role;

create function public.nmi_checkout_command(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r private.payment_requests;
  v private.payment_invoices;
  amount integer;
  checkout jsonb;
begin
  select * into r from private.payment_requests where token_hash = p_data->>'token_hash' and product = 'custom' for update;
  select * into v from private.payment_invoices where payment_request_id = r.id;
  if v.id is null then return private.rva_billing_nmi_checkout_core(p_action, p_data); end if;
  if v.sent_at is null or v.voided_at is not null or r.merchant_route is distinct from 'CA_NMI'
    or r.provider_mode is distinct from 'sandbox' then raise exception 'link_unavailable'; end if;
  select amount_cents into amount from private.payment_installments where request_id = r.id and number = 1;
  if amount is distinct from (p_data->>'invoice_amount_cents')::integer then raise exception 'invoice_amount_changed'; end if;
  checkout := private.rva_billing_nmi_checkout_core(p_action, p_data);
  return checkout || jsonb_build_object('invoice_expected_amount', amount);
end;
$$;
revoke all on function public.nmi_checkout_command(text,jsonb) from public, anon, authenticated;
grant execute on function public.nmi_checkout_command(text,jsonb) to service_role;

create function private.rva_billing_invoice_receipt() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.provider_mode <> 'sandbox' or new.status <> 'succeeded'
    or not exists (select 1 from private.payment_invoices where payment_request_id = new.payment_request_id) then return new; end if;
  if new.purpose = 'sale' then
    insert into private.payment_receipt_outbox(request_id, transaction_id, amount_cents, provider_mode)
    values(new.payment_request_id, new.provider_transaction_id, new.amount_cents, new.provider_mode)
    on conflict(request_id, transaction_id) do nothing;
  elsif new.purpose in ('refund', 'void') then
    update private.payment_receipt_outbox o set cancelled_at = now() from private.nmi_payment_attempts original
      where original.id = new.original_attempt_id and o.request_id = new.payment_request_id
        and o.transaction_id = original.provider_transaction_id and o.sent_at is null;
  end if;
  return new;
end;
$$;
create trigger rva_billing_invoice_receipt after update of status on private.nmi_payment_attempts
for each row when (old.status is distinct from new.status) execute function private.rva_billing_invoice_receipt();

revoke all on function private.rva_billing_invoice_snapshot(private.payment_invoices, private.payment_requests),
  private.rva_billing_invoice_lines(jsonb), private.rva_billing_invoice_payment_state(uuid,integer), private.rva_billing_invoice_receipt()
  from public, anon, authenticated, service_role;
revoke all on function public.payment_invoice_command(text, jsonb) from public, anon, authenticated;
grant execute on function public.payment_invoice_command(text, jsonb) to service_role;

commit;
