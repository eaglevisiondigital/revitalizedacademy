-- Read-only billing for the exact claimed client, including restricted enrollment access.
-- Financial tables and provider identifiers stay behind their existing grants.
begin;

create function private.member_billing_snapshot()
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
      coalesce(p.billing_interval, m.billing_choice) as interval,
      coalesce(p.interval_count, 1) as interval_count,
      coalesce(p.amount_cents, m.amount_cents) as amount_cents,
      coalesce(p.currency, m.currency) as currency
    from own_access ca
    join public.client_memberships m
      on m.id = ca.membership_id and m.primary_contact_id = ca.contact_id
    join public.program_catalog catalog on catalog.program_code = m.program_code
    left join public.membership_subscriptions s
      on s.membership_id = m.id and s.contact_id = ca.contact_id
        and s.status not in ('cancelled', 'completed')
    left join public.billing_plans p on p.id = s.billing_plan_id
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
      (select jsonb_build_object('name', name, 'price_currency', case
        when interval = 'monthly' and interval_count = 1 and amount_cents = 8900
          and (currency = 'USD' or (currency = 'CAD' and not ca.in_quebec))
          then currency end) from assigned_plan),
      (select jsonb_build_object('name', 'Monthly Coaching Membership', 'price_currency', case
        when currency = 'USD' or (currency = 'CAD' and not ca.in_quebec) then currency end) from coaching)
    ),
    'payment_method_present', coalesce((select has_payment_method from coaching), false) or exists (
      select 1 from private.payment_requests r
      where r.contact_id = ca.contact_id and r.provider_mode = 'live'
        and r.status not in ('voided', 'refunded')
        and r.recurring_state in ('profile_ready', 'subscription_processing', 'active', 'attention')
        and nullif(r.payment_profile_id, '') is not null
    ),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'occurred_at', occurred_at, 'amount_cents', amount_cents, 'currency', currency, 'status', status
      ) order by occurred_at desc, id desc)
      from payments
    ), '[]'::jsonb)
  )
  from own_access ca;
$$;

create function public.get_my_member_billing()
returns jsonb
language sql stable security invoker set search_path = '' as $$
  select private.member_billing_snapshot();
$$;

revoke all on function private.member_billing_snapshot(), public.get_my_member_billing()
  from public, anon, authenticated, service_role;
grant execute on function private.member_billing_snapshot(), public.get_my_member_billing() to authenticated;

commit;
