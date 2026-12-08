-- Preserve the existing member REST view contracts and enforce the matching
-- subscription, membership and contact relationship for each financial record.
begin;

create or replace view public.my_billing_summary with (security_invoker = true) as
select s.id as subscription_id,
  coalesce(p.name, catalog.name) as billing_plan_name,
  m.billing_choice as billing_interval,
  coalesce(p.interval_count, 1) as interval_count,
  m.amount_cents,
  m.currency,
  m.commitment_months,
  s.status,
  s.started_at,
  s.next_charge_at,
  s.commitment_ends_at,
  s.grace_period_ends_at,
  s.failed_payment_count,
  s.last_payment_at,
  s.cancel_at_period_end
from public.client_access ca
join public.membership_subscriptions s
  on s.contact_id = ca.contact_id and s.membership_id = ca.membership_id
join public.client_memberships m
  on m.id = s.membership_id and m.primary_contact_id = ca.contact_id
left join public.program_catalog catalog on catalog.program_code = m.program_code
left join public.billing_plans p
  on p.id = s.billing_plan_id and p.program_code is not distinct from m.program_code
  and p.billing_interval = m.billing_choice and p.amount_cents = m.amount_cents
  and p.currency = m.currency
where ca.user_id = (select auth.uid()) and not ca.needs_onboarding_claim;

create or replace view public.my_invoices with (security_invoker = true) as
select i.id as invoice_id,
  i.invoice_number,
  i.status,
  i.amount_due_cents,
  i.amount_paid_cents,
  i.currency,
  i.due_at,
  i.paid_at,
  i.hosted_invoice_url,
  i.created_at
from public.client_access ca
join public.billing_invoices i on i.contact_id = ca.contact_id
join public.membership_subscriptions s
  on s.id = i.subscription_id and s.contact_id = i.contact_id and s.membership_id = i.membership_id
where ca.user_id = (select auth.uid()) and not ca.needs_onboarding_claim
order by i.created_at desc, i.id desc;

create or replace view public.my_payment_history with (security_invoker = true) as
select e.id as event_id, e.event_type, e.provider, e.amount_cents, e.currency, e.status, e.occurred_at
from public.client_access ca
join public.billing_events e on e.contact_id = ca.contact_id
join public.membership_subscriptions s
  on s.id = e.subscription_id and s.contact_id = e.contact_id and s.membership_id = e.membership_id
where ca.user_id = (select auth.uid()) and not ca.needs_onboarding_claim
  and e.event_type in ('payment_succeeded', 'payment_failed', 'refund', 'manual_adjustment')
order by e.occurred_at desc, e.id desc;

create or replace function private.member_billing_snapshot()
returns jsonb
language sql stable security definer set search_path = '' as $$
  with own_access as (
    select ca.contact_id, ca.membership_id,
      coalesce(private.coaching_province(c.state) = 'QC', false) as in_quebec
    from public.client_access ca
    join public.contacts c on c.id = ca.contact_id
    where ca.user_id = (select auth.uid())
      and not ca.needs_onboarding_claim
      and ca.status in ('ready', 'invited', 'onboarding', 'active', 'payment_suspended')
  ), coaching as (
    select m.currency, m.vault_id is not null as has_payment_method
    from private.coaching_memberships m
    join own_access ca on ca.contact_id = m.contact_id
    where m.provider_mode = 'live' and m.status <> 'cancelled'
  ), assigned_plan as (
    select coalesce(p.name, catalog.name) as name,
      m.billing_choice as interval,
      coalesce(p.interval_count, 1) as interval_count,
      m.amount_cents,
      m.currency,
      s.status as subscription_status
    from own_access ca
    join public.client_memberships m
      on m.id = ca.membership_id and m.primary_contact_id = ca.contact_id
    join public.program_catalog catalog on catalog.program_code = m.program_code
    left join public.membership_subscriptions s
      on s.membership_id = m.id and s.contact_id = ca.contact_id
        and s.status not in ('cancelled', 'completed')
    -- The enrolled terms are fixed on the membership. A reusable billing plan may have
    -- been edited or may be a legacy default with different terms.
    left join public.billing_plans p
      on p.id = s.billing_plan_id
      and p.program_code is not distinct from m.program_code
      and p.billing_interval = m.billing_choice and p.amount_cents = m.amount_cents
      and p.currency = m.currency
    where m.status not in ('cancelled', 'completed')
  ), nmi_payments as (
    select l.attempt_id as id, l.occurred_at, l.currency,
      case when l.status = 'succeeded' and l.purpose in ('refund', 'void') then l.signed_amount_cents
        else l.amount_cents end as amount_cents,
      case
        when l.status = 'review' then 'Under review'
        when l.status = 'failed' then 'Failed'
        when l.purpose = 'refund' then 'Refunded'
        when l.purpose = 'void' then 'Voided'
        else 'Paid'
      end as status,
      'nmi' as provider, l.provider_transaction_id,
      case when l.status in ('failed', 'review') then l.status
        when l.purpose in ('refund', 'void') then l.purpose else 'payment' end as kind
    from private.nmi_payment_ledger l
    join own_access ca on ca.contact_id = l.contact_id
    where l.provider_mode = 'live'
  ), ledger as (
    select p.id, p.received_at as occurred_at, p.currency,
      case when p.transaction_type in ('refund', 'reversal') then -p.amount_cents else p.amount_cents end as amount_cents,
      case
        when p.status = 'voided' then 'Voided'
        when p.provider_status = 'refunded' or (p.status = 'recorded' and p.transaction_type = 'refund') then 'Refunded'
        when p.status = 'reversed' or p.transaction_type = 'reversal' then 'Reversed'
        when p.transaction_type = 'adjustment' then 'Adjustment'
        when p.provider_status = 'settled' then 'Settled'
        when p.provider_status = 'paid' then 'Paid'
        else 'Recorded'
      end as status,
      lower(p.provider) as provider, p.provider_transaction_id, p.transaction_type as kind
    from public.payment_records p
    join own_access ca on ca.contact_id = p.contact_id
    where (p.provider_mode = 'live' or p.provider_mode is null) and p.transaction_type <> 'waiver'
      and not exists (
        select 1 from nmi_payments n
        where (lower(p.provider) = n.provider or p.merchant_route in ('CA_NMI', 'US_NMI'))
          and p.provider_transaction_id = n.provider_transaction_id and p.currency = n.currency
          and p.transaction_type = n.kind
      )
    union all
    select * from nmi_payments
  ), legacy as (
    -- Retain payment-related events used by the original member history.
    select e.id, e.occurred_at, e.currency, e.provider_payment_id, lower(e.provider) as provider,
      case when e.event_type = 'refund' then -abs(e.amount_cents::bigint) else e.amount_cents end as amount_cents,
      case
        when e.event_type = 'payment_failed' then 'Failed'
        when e.event_type = 'refund' then 'Refunded'
        when e.event_type = 'manual_adjustment' then 'Adjustment'
        else 'Paid'
      end as status,
      case e.event_type
        when 'payment_failed' then 'failed'
        when 'refund' then 'refund'
        when 'manual_adjustment' then 'adjustment'
        else 'payment'
      end as kind
    from public.billing_events e
    join own_access ca on ca.contact_id = e.contact_id
    join public.membership_subscriptions s
      on s.id = e.subscription_id and s.contact_id = ca.contact_id and s.membership_id = e.membership_id
    where e.event_type in ('payment_succeeded', 'payment_failed', 'refund', 'manual_adjustment')
  ), payments as (
    select id, occurred_at, currency, amount_cents, status from ledger
    union all
    select e.id, e.occurred_at, e.currency, e.amount_cents, e.status from legacy e
    where not exists (
      select 1 from ledger l
      where e.provider = l.provider and e.provider_payment_id = l.provider_transaction_id
        and e.currency = l.currency and e.kind = l.kind
    )
  )
  select jsonb_build_object(
    'plan', coalesce(
      (select jsonb_build_object(
        'name', name,
        'billing_interval', interval,
        'interval_count', interval_count,
        'amount_cents', case when currency = 'CAD' and ca.in_quebec then null else amount_cents end,
        'currency', currency,
        'subscription_status', subscription_status,
        'price_currency', case
          when interval = 'monthly' and interval_count = 1 and amount_cents = 8900
            and (currency = 'USD' or (currency = 'CAD' and not ca.in_quebec))
            then currency end
      ) from assigned_plan),
      (select jsonb_build_object(
        'name', 'Monthly Coaching Membership',
        'billing_interval', 'monthly',
        'interval_count', 1,
        'amount_cents', case when currency = 'USD' or (currency = 'CAD' and not ca.in_quebec) then 8900 end,
        'currency', currency,
        'price_currency', case when currency = 'USD' or (currency = 'CAD' and not ca.in_quebec) then currency end
      ) from coaching)
    ),
    'payment_method_present', coalesce((select has_payment_method from coaching), false) or exists (
      select 1 from private.payment_requests r
      where r.contact_id = ca.contact_id and r.provider_mode = 'live'
        and r.status not in ('voided', 'refunded')
        and r.recurring_state in ('profile_ready', 'subscription_processing', 'active', 'attention')
        and nullif(r.payment_profile_id, '') is not null
    ),
    'invoices', coalesce((
      select jsonb_agg(to_jsonb(i) order by i.created_at desc, i.invoice_id desc)
      from public.my_invoices i
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'occurred_at', occurred_at, 'amount_cents', amount_cents, 'currency', currency, 'status', status
      ) order by occurred_at desc, id desc)
      from payments
    ), '[]'::jsonb)
  )
  from own_access ca;
$$;

commit;
