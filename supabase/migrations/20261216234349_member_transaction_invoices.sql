begin;

-- A recurring enrollment keeps one request and a separate ledger for each
-- installment. Derive a read-only invoice for each confirmed sale. A failed
-- attempt, an authorization or a future due date cannot produce an invoice.
create function private.request_transaction_invoices(r private.payment_requests)
returns table (cycle integer, invoice jsonb)
language sql stable set search_path='' set timezone='UTC' as $$
  select i.number, jsonb_build_object(
    'cycle',i.number, 'description',r.description, 'currency',r.currency,
    'total_cents',sum(l.amount_cents) filter (where l.purpose='sale'),
    'ledger_paid_cents',sum(l.signed_amount_cents),
    'paid_at',max(l.occurred_at) filter (where l.purpose='sale'),
    'status',case
      when bool_or(l.purpose='void') then 'voided'
      when sum(l.signed_amount_cents)=0 then 'refunded'
      when bool_or(l.purpose='refund') then 'partially_refunded'
      else 'paid' end
  )
  from private.payment_installments i
  join private.nmi_payment_ledger l on l.installment_id=i.id and l.payment_request_id=i.request_id
  where i.request_id=r.id and l.contact_id=r.contact_id and l.currency=r.currency
    and l.provider_mode=r.provider_mode and l.status='succeeded' and l.purpose in ('sale','refund','void')
  group by i.number
  having bool_or(l.purpose='sale');
$$;

-- The staff command already includes the first installment as the request's
-- invoice. Keep its actions and scope unchanged, and list later cycles once.
alter function private.rva_billing_invoice_snapshot(private.payment_invoices,private.payment_requests)
  rename to initial_billing_invoice_snapshot;

create function private.rva_billing_invoice_snapshot(v private.payment_invoices,r private.payment_requests)
returns jsonb language plpgsql stable set search_path='' as $$
declare
  result jsonb := private.initial_billing_invoice_snapshot(v,r);
  renewals jsonb;
begin
  if v.id is null and r.product in ('program_plan','custom') then
    select jsonb_agg(invoice order by cycle desc) into renewals
    from private.request_transaction_invoices(r) where cycle>1;
    if renewals is not null then
      result := result || jsonb_build_object('renewal_invoices',renewals);
    end if;
  end if;
  return result;
end;
$$;

-- The legacy bootstrap reads public.billing_invoices. The managed path
-- stores its receipts privately. A member never needs the staff snapshot,
-- payment capabilities, payer details or a second checkout link.
create function private.my_transaction_invoices()
returns jsonb language sql stable security definer set search_path='' set timezone='UTC' as $$
  with own as materialized (
    select ca.contact_id from public.client_access ca
    where ca.user_id=(select auth.uid()) and ca.status='active' and not ca.needs_onboarding_claim
      and (select private.full_member_access())
  ), issued as materialized (
    select private.initial_billing_invoice_snapshot(i,r) as entry
    from own join private.payment_invoices i using(contact_id)
    left join private.payment_requests r on r.id=i.payment_request_id and r.contact_id=i.contact_id
    where (i.payment_request_id is null or r.id is not null)
      and (i.sent_at is not null or i.paid_at is not null or exists (
        select 1 from private.payment_invoice_external_payments p where p.invoice_id=i.id
      ))
  ), rows as (
    select jsonb_build_object(
      'description',entry->'description', 'currency',entry->'currency',
      'total_cents',entry->'total_cents', 'ledger_paid_cents',entry->'ledger_paid_cents',
      'paid_at',coalesce(entry->>'paid_at',entry#>>'{payments,0,received_at}'),
      'status',entry->'status',
      'line_items',(select jsonb_agg(jsonb_build_object(
          'description',item->'description','amount_cents',item->'amount_cents') order by position)
        from jsonb_array_elements(entry->'line_items') with ordinality as lines(item,position))
    ) as invoice
    from issued where jsonb_array_length(entry->'payments')>0
    union all
    select t.invoice from own join private.payment_requests r using(contact_id)
    cross join lateral private.request_transaction_invoices(r) t
    where r.product in ('program_plan','custom')
      and not exists (select 1 from private.payment_invoices i where i.payment_request_id=r.id)
  )
  select coalesce(jsonb_agg(invoice order by (invoice->>'paid_at')::timestamptz desc),'[]'::jsonb) from rows;
$$;

create function public.my_transaction_invoices()
returns jsonb language sql stable security invoker set search_path='' as $$
  select private.my_transaction_invoices();
$$;

revoke all on function private.request_transaction_invoices(private.payment_requests),
  private.rva_billing_invoice_snapshot(private.payment_invoices,private.payment_requests),
  private.my_transaction_invoices(),public.my_transaction_invoices()
  from public,anon,authenticated,service_role;
grant execute on function private.my_transaction_invoices(),public.my_transaction_invoices() to authenticated;
notify pgrst,'reload schema';
commit;
