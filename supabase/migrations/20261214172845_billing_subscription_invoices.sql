begin;

-- The outcome and the invoice must commit together, including when a webhook
-- resolves an uncertain sale. A subscription invoice is a receipt for one paid
-- cycle. It can never become an independently payable checkout.
alter table private.payment_invoices
  add column subscription_payment_id uuid unique references private.nmi_billing_history(id),
  alter column created_by drop not null,
  add constraint invoice_origin_required check (created_by is not null or subscription_payment_id is not null),
  add constraint subscription_invoice_paid check (
    subscription_payment_id is null or (
      paid_at is not null and payment_request_id is null and send_started_at is null
      and voided_at is null and currency='CAD' and country='CA'
    )
  );

create function private.issue_subscription_invoice()
returns trigger language plpgsql set search_path='' set timezone='UTC' as $$
declare
  client_id uuid;
  description text;
  due date;
begin
  select s.contact_id, left(coalesce(nullif(trim(n.plan_name), ''), 'Membership payment'), 500),
    coalesce(n.period_due_at, new.occurred_at)::date
  into strict client_id, description, due
  from private.nmi_billing_schedules n
  join public.membership_subscriptions s on s.id=n.subscription_id
  where n.subscription_id=new.subscription_id and n.cycle=new.cycle and n.amount_cents=new.amount_cents;

  -- Automatic payments have no staff author. The assignment and consent
  -- remain separate history events. A manual payment retains its recorder.
  insert into private.payment_invoices(subscription_payment_id, contact_id, created_by, nonce,
    description, total_cents, country, currency, line_items, due_date, paid_at, paid_by)
  values(new.id, client_id, new.recorded_by, gen_random_uuid(), description, new.amount_cents, 'CA', 'CAD',
    jsonb_build_array(jsonb_build_object('description',description,'amount_cents',new.amount_cents)),
    due, new.occurred_at, new.recorded_by);
  return new;
end;
$$;

create trigger issue_subscription_invoice after insert on private.nmi_billing_history
for each row when (new.action in ('payment_succeeded','external_payment'))
execute function private.issue_subscription_invoice();

-- Both the global and contact invoice commands use this projection after
-- checking finance.manage and contact scope. Link reversals to the exact
-- original attempt, even if the subscription is cancelled or changes plans.
alter function private.rva_billing_invoice_snapshot(private.payment_invoices, private.payment_requests)
  rename to non_subscription_invoice_snapshot;

create function private.rva_billing_invoice_snapshot(v private.payment_invoices, r private.payment_requests)
returns jsonb language plpgsql stable set search_path='' set timezone='UTC' as $$
declare
  invoice jsonb := private.non_subscription_invoice_snapshot(v,r);
  payment private.nmi_billing_history;
  reversals jsonb;
  refunded boolean;
begin
  if v.subscription_payment_id is null then return invoice; end if;
  select * into strict payment from private.nmi_billing_history where id=v.subscription_payment_id;
  select coalesce(bool_or(a.status='succeeded'),false),
    coalesce(jsonb_agg(jsonb_build_object(
      'purpose',a.purpose,'status',a.status,'issued_by',a.reversal_actor_id,
      'issued_by_name',a.reversal_actor_name,'issued_at',a.created_at,
      'amount_cents',a.amount_cents,'currency',a.currency,'reason',a.reversal_reason,
      'reason_category',a.reversal_reason_category
    ) order by a.created_at desc,a.id desc),'[]'::jsonb)
  into refunded, reversals
  from private.nmi_payment_attempts a
  where a.original_attempt_id=payment.attempt_id and a.billing_subscription_id=payment.subscription_id;

  return invoice || jsonb_build_object(
    'kind','subscription','status',case when refunded then 'refunded' else 'paid' end,
    'paid_at',v.paid_at,'ledger_paid_cents',case when refunded then 0 else payment.amount_cents end,
    'payments',jsonb_build_array(jsonb_build_object(
      'amount_cents',payment.amount_cents,'received_at',payment.occurred_at,'status','recorded',
      'method',case when payment.action='external_payment' then 'external' else 'card' end,
      'method_note',payment.note
    )),
    'reversals',reversals,'can_edit',false,'can_send',false,'can_checkout',false,'can_external',false,'can_void',false
  );
end;
$$;

-- Keep manual payments visible in the plan's own history. They have no
-- card attempt and cannot be selected for a refund.
alter function private.billing_subscription_payments(uuid) rename to billing_subscription_card_payments;
create function private.billing_subscription_payments(p_subscription uuid)
returns jsonb language sql stable set search_path='' as $$
  select coalesce(jsonb_agg(entry order by (entry->>'occurred_at')::timestamptz desc),'[]'::jsonb)
  from (
    select value as entry from jsonb_array_elements(private.billing_subscription_card_payments(p_subscription))
    union all
    select jsonb_build_object('method','external','method_note',h.note,'amount_cents',h.amount_cents,
      'occurred_at',h.occurred_at,'can_refund',false)
    from private.nmi_billing_history h where h.subscription_id=p_subscription and h.action='external_payment'
  ) payments;
$$;

create or replace view public.my_payment_history with (security_invoker=false, security_barrier=true) as
  select be.id event_id,be.event_type,null::text provider,be.amount_cents,be.currency,be.status,be.occurred_at,
    null::text as description
  from public.client_access ca join public.billing_events be on be.contact_id=ca.contact_id
  where ca.user_id=(select auth.uid()) and be.event_type in ('payment_succeeded','payment_failed','refund','manual_adjustment')
  union all
  select h.id,h.action,null::text,
    h.amount_cents,'CAD',case h.action when 'payment_failed' then 'failed' when 'refund' then 'refunded' else 'paid' end,h.occurred_at,receipt.description
  from public.client_access ca
  join public.membership_subscriptions s on s.contact_id=ca.contact_id
  join private.nmi_billing_history h on h.subscription_id=s.id
  left join private.payment_invoices receipt on receipt.subscription_payment_id=h.id
  where ca.user_id=(select auth.uid()) and h.action in ('external_payment','payment_succeeded','payment_failed','refund')
  union all
  -- Standalone invoices have no membership. Only the client on this invoice
  -- can see its payment, description and reversal. Keep staff notes private.
  select l.attempt_id,case when l.purpose='sale' then 'payment_succeeded' else l.purpose end,null::text,
    l.amount_cents,l.currency,case l.purpose when 'sale' then 'paid' when 'void' then 'voided' else 'refunded' end,
    l.occurred_at,i.description
  from public.client_access ca
  join private.payment_invoices i on i.contact_id=ca.contact_id
  join private.nmi_payment_ledger l on l.payment_request_id=i.payment_request_id and l.contact_id=ca.contact_id
  where ca.user_id=(select auth.uid()) and ca.status='active' and l.provider_mode='sandbox'
    and l.status='succeeded' and l.purpose in ('sale','refund','void')
  union all
  select e.id,'external_payment',null::text,e.amount_cents,i.currency,'recorded',e.received_date::timestamp at time zone 'UTC',i.description
  from public.client_access ca
  join private.payment_invoices i on i.contact_id=ca.contact_id
  join private.payment_invoice_external_payments e on e.invoice_id=i.id
  where ca.user_id=(select auth.uid()) and ca.status='active'
  order by occurred_at desc;

revoke all on function private.issue_subscription_invoice(), private.billing_subscription_payments(uuid),
  private.rva_billing_invoice_snapshot(private.payment_invoices,private.payment_requests)
  from public,anon,authenticated,service_role;

commit;
