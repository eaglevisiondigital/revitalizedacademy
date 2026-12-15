-- No additional table grants. The named member list and the anonymized
-- ledger are requested separately. Only the latter supports CSV.
begin;

create function private.require_owner_billing_access(p_export boolean)
returns uuid language plpgsql stable security invoker set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null or not exists (
    select 1 from public.staff_access s
    where s.user_id=actor and s.status='active' and s.role='owner' and s.contact_scope='all'
      and private.active_staff_session()
      and private.staff_has_permission(actor,'analytics.view')
      and private.staff_has_permission(actor,'crm.view')
      and private.staff_has_permission(actor,'finance.view')
      and private.staff_has_permission(actor,'finance.manage')
      and (p_export is false or private.staff_has_permission(actor,'people.export'))
  ) then raise exception 'Owner billing access required' using errcode='42501'; end if;
  return actor;
end;
$$;
revoke all on function private.require_owner_billing_access(boolean) from public,anon,authenticated,service_role;

create function private.owner_billing_report(p_from date, p_through date, p_export boolean)
returns jsonb language plpgsql stable security definer set search_path = '' set timezone = 'UTC' as $$
declare
  actor uuid := private.require_owner_billing_access(p_export);
  starts timestamptz;
  ends timestamptz;
  report jsonb;
  scope_ok boolean;
begin
  if p_from is null or p_through is null or not isfinite(p_from) or not isfinite(p_through)
    or p_from < date '0001-01-01' or p_through > date '9999-12-31'
    or p_from > p_through or p_through - p_from > 365
  then raise exception 'Choose up to 366 UTC days' using errcode='22023'; end if;
  starts := p_from::timestamp at time zone 'UTC';
  ends := (p_through + 1)::timestamp at time zone 'UTC';

  with activity as (
    select l.attempt_id as sort_key, l.contact_id, l.currency, l.status,
      case l.purpose when 'refund' then 'Refund' when 'void' then 'Void' else 'Charge' end as event,
      l.occurred_at, l.amount_cents as amount, l.signed_amount_cents as cents,
      'Online payments' as book,
      case when i.id is not null then 'Invoice'
           when r.product='program_plan' then 'Program plan'
           when r.product='coaching' then 'Coaching'
           when r.product='webinar' then 'Webinar'
           when r.product='custom' then 'Custom request'
           when l.membership_id is not null then 'Coaching membership'
           when l.payment_request_id is null then 'Subscription'
           else 'Unclassified' end as category,
      coalesce(pp.display_name,case when l.membership_id is not null then 'Coaching membership'
                                    else 'No linked plan' end) as plan
    from private.nmi_payment_ledger l
    left join private.payment_requests r on r.id=l.payment_request_id and r.contact_id=l.contact_id
      and r.currency=l.currency and r.provider_mode=l.provider_mode
    left join private.payment_invoices i on i.payment_request_id=r.id and i.contact_id=l.contact_id
    left join public.program_product_plans pp on pp.plan_code=r.plan_code
    where l.provider_mode='live' and l.occurred_at>=starts and l.occurred_at<ends
    union all
    -- Keep withdrawn manual rows visible with zero contribution. Never add
    -- mirrored processor records or turn waivers/adjustments into receipts.
    select p.id, p.contact_id, p.currency, p.status,
      case p.transaction_type when 'payment' then 'Receipt' when 'refund' then 'Refund' else 'Reversal' end,
      p.received_at, p.amount_cents,
      case when p.status<>'recorded' then 0 when p.transaction_type='payment' then p.amount_cents else -p.amount_cents end,
      'Manual receipts', 'Manual receipt', coalesce(pp.display_name,'No linked plan')
    from public.payment_records p
    left join public.journey_enrollment_activations a on a.id=p.activation_id and a.contact_id=p.contact_id
    left join public.program_product_plans pp on pp.plan_code=a.plan_code
    where p.received_at>=starts and p.received_at<ends
      and p.payment_method not in ('integrated_processor','complimentary_waived')
      and p.payment_request_id is null and p.provider_mode is null
      and p.transaction_type in ('payment','refund','reversal') and p.amount_cents>0
  ), entries as materialized (
    select a.*, to_char(a.occurred_at,'YYYY-MM-DD') as day,
      case when nullif(btrim(c.referral_source),'') is null then 'Unrecorded'
           when btrim(c.referral_source) in ('Facebook','Instagram','Google Search','YouTube',
             'LinkedIn','TikTok','Friend / Family','Existing Client','Event / Webinar',
             'Church / Community','Podcast','Email','Sales Rep','Other') then btrim(c.referral_source)
           else 'Unclassified' end as source
    from activity a left join public.contacts c on c.id=a.contact_id
  ), breakdown as (
    select currency, case when grouping(day)=0 then 'day' when grouping(book)=0 then 'book'
                          when grouping(category)=0 then 'category'
                          when grouping(source)=0 then 'source' when grouping(plan)=0 then 'plan'
                          else 'total' end as kind,
      case when grouping(day)=0 then day||' · '||book
           else coalesce(book,category,source,plan,'Period total') end as label,
      count(distinct contact_id) as clients,
      sum(greatest(cents,0)) as incoming,
      -sum(case when event='Refund' then cents else 0 end) as refunds,
      -sum(case when event in ('Void','Reversal') then cents else 0 end) as voids,
      sum(cents) as net
    from entries where status in ('succeeded','recorded')
    group by grouping sets ((currency),(currency,book),(currency,category),(currency,source),(currency,plan),(currency,day,book))
  )
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(to_jsonb(b) order by b.currency,b.kind,b.label) from breakdown b),'[]'::jsonb),
    'ledger', coalesce((select jsonb_agg(jsonb_build_object(
      'at',to_char(occurred_at,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), 'book',book, 'category',category,
      'event',event, 'status',status, 'currency',currency, 'amount',amount, 'net',cents, 'plan',plan, 'source',source
    ) order by occurred_at,sort_key) from entries),'[]'::jsonb),
    'under_review', (select count(*) from entries where status='review'),
    'failed_reversals', (select count(*) from entries where status='failed' and event in ('Refund','Void'))
  ), not exists (
    select from (select distinct contact_id from entries) contacts
    where private.staff_can_access_contact(actor,contacts.contact_id) is not true
  ) into report, scope_ok;

  -- Fail closed if a future contact policy would produce a partial global total.
  if scope_ok is not true then raise exception 'Incomplete billing scope' using errcode='42501'; end if;
  return report;
end;
$$;

create function private.owner_billing_roster()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := private.require_owner_billing_access(false);
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'name',coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Unnamed member'),
      'program',pc.name, 'plan',pp.display_name, 'membership',m.status, 'payment',a.payment_status,
      'subscriptions',coalesce((
        select jsonb_agg(jsonb_build_object('name',bp.name,'status',s.status) order by s.created_at desc,s.id)
        from public.membership_subscriptions s left join public.billing_plans bp on bp.id=s.billing_plan_id
        where s.membership_id=m.id and s.contact_id=m.primary_contact_id
      ),'[]'::jsonb)
    ) order by pc.name,pp.display_name,c.last_name,c.first_name,m.id),'[]'::jsonb)
    from public.client_memberships m
    join public.contacts c on c.id=m.primary_contact_id
    left join public.program_catalog pc on pc.program_code=m.program_code
    left join public.program_product_plans pp on pp.plan_code=m.plan_code
    left join public.journey_enrollment_activations a on a.id=m.activation_id and a.contact_id=c.id
    where m.status in ('active','paused','pending') and private.staff_can_access_contact(actor,c.id)
  );
end;
$$;

create function public.owner_billing_report(p_from date, p_through date, p_export boolean default false)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.owner_billing_report(p_from,p_through,p_export);
$$;
create function public.owner_billing_roster()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.owner_billing_roster();
$$;

revoke all on function private.owner_billing_report(date,date,boolean),public.owner_billing_report(date,date,boolean),
  private.owner_billing_roster(),public.owner_billing_roster() from public,anon,authenticated,service_role;
grant execute on function private.owner_billing_report(date,date,boolean),public.owner_billing_report(date,date,boolean),
  private.owner_billing_roster(),public.owner_billing_roster() to authenticated;
commit;
