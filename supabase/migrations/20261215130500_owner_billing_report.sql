-- An owner can read aggregates, never an extra column of the billing tables.
-- Use UTC dates and a single statement snapshot for all breakdowns.
begin;

create function private.owner_billing_report(p_from date, p_through date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  starts timestamptz;
  ends timestamptz;
  report jsonb;
  scope_ok boolean;
begin
  if actor is null or not exists (
    select 1 from public.staff_access s
    where s.user_id=actor and s.status='active' and s.role='owner' and s.contact_scope='all'
      and private.active_staff_session()
      and private.staff_has_permission(actor,'analytics.view')
      and private.staff_has_permission(actor,'crm.view')
      and private.staff_has_permission(actor,'finance.view')
      and private.staff_has_permission(actor,'finance.manage')
  ) then raise exception 'Owner billing access required' using errcode='42501'; end if;

  if p_from is null or p_through is null or not isfinite(p_from) or not isfinite(p_through)
    or p_from < date '0001-01-01' or p_through > date '9999-12-31'
    or p_from > p_through or p_through - p_from > 365
  then raise exception 'Choose up to 366 UTC days' using errcode='22023'; end if;
  starts := p_from::timestamp at time zone 'UTC';
  ends := (p_through + 1)::timestamp at time zone 'UTC';

  with entries as materialized (
    select l.contact_id, l.currency, l.status, l.purpose, l.signed_amount_cents as cents,
      case when i.id is not null then 'Invoice'
           when r.product='program_plan' then 'Program plan'
           when r.product='coaching' then 'Coaching'
           when r.product='webinar' then 'Webinar'
           when r.product='custom' then 'Custom request'
           when l.membership_id is not null then 'Coaching membership'
           when l.payment_request_id is null then 'Subscription'
           else 'Unclassified' end as channel,
      -- Staff requests also allow free text. Never relay it to Reports.
      case when nullif(btrim(r.referral_source),'') is null then 'Unrecorded'
           when btrim(r.referral_source) in ('Facebook','Instagram','Google Search','YouTube',
             'LinkedIn','TikTok','Friend / Family','Existing Client','Event / Webinar',
             'Church / Community','Podcast','Email','Sales Rep','Other') then btrim(r.referral_source)
           else 'Unclassified' end as source
    from private.nmi_payment_ledger l
    left join private.payment_requests r on r.id=l.payment_request_id and r.contact_id=l.contact_id
      and r.currency=l.currency and r.provider_mode=l.provider_mode
    left join private.payment_invoices i on i.payment_request_id=r.id and i.contact_id=l.contact_id
    where l.provider_mode='live' and l.occurred_at>=starts and l.occurred_at<ends
  ), manual as materialized (
    -- Exclude mirrored processor rows, waivers and corrections. A staff
    -- receipt can subsequently be withdrawn, so report its current status.
    select p.contact_id, p.currency, p.transaction_type, p.amount_cents
    from public.payment_records p
    where p.received_at>=starts and p.received_at<ends
      and p.payment_method not in ('integrated_processor','complimentary_waived')
      and p.payment_request_id is null and p.provider_mode is null
      and p.status='recorded' and p.transaction_type in ('payment','refund') and p.amount_cents>0
  ), breakdown as (
    select currency, case when grouping(channel)=0 then 'channel'
                          when grouping(source)=0 then 'source' else 'total' end as kind,
      coalesce(channel,source,'Online payments') as label,
      sum(greatest(cents,0)) as incoming,
      -sum(case when purpose='refund' then cents else 0 end) as refunds,
      -sum(case when purpose='void' then cents else 0 end) as voids,
      sum(cents) as net
    from entries where status='succeeded'
    group by grouping sets ((currency),(currency,channel),(currency,source))
    union all
    select currency, 'manual', 'Manual receipts',
      sum(case when transaction_type='payment' then amount_cents else 0 end),
      sum(case when transaction_type='refund' then amount_cents else 0 end),
      0, sum(case when transaction_type='payment' then amount_cents else -amount_cents end)
    from manual group by currency
  )
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(to_jsonb(b) order by b.currency,b.kind,b.label) from breakdown b),'[]'::jsonb),
    'under_review', (select count(*) from entries where status='review'),
    'failed_reversals', (select count(*) from entries where status='failed' and purpose in ('refund','void'))
  ), not exists (
    select from (select contact_id from entries union select contact_id from manual) contacts
    where private.staff_can_access_contact(actor,contacts.contact_id) is not true
  ) into report, scope_ok;

  -- A partial global total could be misleading if contact policy changes.
  if scope_ok is not true then raise exception 'Incomplete billing scope' using errcode='42501'; end if;
  return report;
end;
$$;

create function public.owner_billing_report(p_from date, p_through date)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.owner_billing_report(p_from,p_through);
$$;

revoke all on function private.owner_billing_report(date,date), public.owner_billing_report(date,date)
  from public, anon, authenticated, service_role;
grant execute on function private.owner_billing_report(date,date), public.owner_billing_report(date,date)
  to authenticated;
commit;
