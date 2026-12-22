-- Isolated billing TEST preview #350 only. Check the non-default project
-- independently. This RPC reads one sandbox ledger. No live report is changed.
begin;
set local lock_timeout = '4s';
do $guard$
begin
  if private.billing_test_receipt_enabled() is not true
    or not exists(select from supabase_migrations.schema_migrations
      where name='preview_20261221045600_rva_350_simulated_receipt_guard')
    or to_regprocedure('private.billing_test_simulated_receipt(uuid)') is null
    or to_regprocedure('private.active_staff_session()') is null
    or exists(select from pg_proc where pronamespace='public'::regnamespace and proname='owner_billing_report')
    or (select count(*) from pg_constraint where contype='c' and convalidated
      and pg_get_constraintdef(oid) like '%sandbox%' and (conrelid,conname) in (
        ('private.nmi_payment_attempts'::regclass,'preview_attempt_mode'),
        ('private.nmi_payment_ledger'::regclass,'preview_ledger_mode'),
        ('private.nmi_webhook_inbox'::regclass,'preview_webhook_mode')))<>3
  then raise exception 'Isolated TEST billing preview #350 required'; end if;
end;
$guard$;

create function private.owner_test_billing_report(p_from date,p_through date,p_export boolean)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare
  actor uuid := auth.uid();
  report jsonb;
  complete boolean;
begin
  -- The browser sends its Origin to the Data API. This is an extra scope
  -- check for the shared TEST database, never a substitute for staff auth.
  if actor is null or private.billing_test_receipt_enabled() is not true
    or nullif(current_setting('request.headers',true),'')::jsonb->>'origin'
       is distinct from 'https://deploy-preview-350--revitalizedacademy.netlify.app'
    or not exists (
    select from public.staff_access s
    where s.user_id=actor and s.status='active' and s.role='owner' and s.contact_scope='all'
      and private.active_staff_session()
      and private.staff_has_permission(actor,'analytics.view')
      and private.staff_has_permission(actor,'crm.view')
      and private.staff_has_permission(actor,'finance.view')
      and private.staff_has_permission(actor,'finance.manage')
      and (p_export is false or (p_export is true and private.staff_has_permission(actor,'people.export')))
  ) then raise exception 'Owner billing access required' using errcode='42501'; end if;
  if p_from is null or p_through is null or not isfinite(p_from) or not isfinite(p_through)
    or p_from<date '0001-01-01' or p_through>date '9999-12-31'
    or p_from>p_through or p_through-p_from>365
  then raise exception 'Choose up to 366 UTC days' using errcode='22023'; end if;

  -- Verify the projection in both directions. A ledger-first scan alone
  -- cannot see a missing entry or one shifted outside the requested period.
  -- Without an outcome timestamp the attempt cannot be placed in any period.
  if exists (
    select from private.nmi_payment_attempts a
    where a.provider_mode='sandbox' and a.status<>'processing'
      and (a.occurred_at is null or (a.occurred_at>=p_from::timestamptz
        and a.occurred_at<(p_through+1)::timestamptz))
      and not exists (
        select from private.nmi_payment_ledger l
        where l.attempt_id=a.id and l.provider_mode='sandbox'
          and l.occurred_at=a.occurred_at
      )
      and private.billing_test_simulated_receipt(a.id) is not true
      and (a.original_attempt_id is null
        or private.billing_test_simulated_receipt(a.original_attempt_id) is not true)
  ) then raise exception 'Incomplete billing scope' using errcode='42501'; end if;

  -- The ledger owns the amount, operation and timestamp. Each join is to
  -- a unique record. Never sum invoice or receipt rows, holds or webhooks.
  with activity as materialized (
    select l.attempt_id as sort_key,l.contact_id,l.currency,l.status,
      l.occurred_at,l.amount_cents as amount,l.signed_amount_cents as cents,
      case l.purpose when 'refund' then 'Refund' when 'void' then 'Void' else 'Charge' end as event,
      'TEST online payments' as book,
      case when a.billing_subscription_id is not null then 'Managed subscription'
           when i.id is not null then 'Invoice'
           when r.product='program_plan' then 'Program plan'
           when r.product='custom' then 'Custom request'
           else 'Unclassified' end as category,
      -- Use the original paid cycle, including for refunds after a plan change.
      -- Emit fixed labels only. No free-form invoice or referral text is sent.
      case when a.billing_subscription_id is not null then coalesce((
        select case when count(*)=1 then case min(bp.plan_key)
          when 'rva_coaching_monthly' then 'Monthly coaching'
          when 'rva_flex' then 'Monthly Flex'
          when 'rva_3_month' then 'Quarterly'
          when 'rva_6_month' then 'Six months'
          when 'rva_annual' then 'Annual'
          when 'rva_established_annual' then 'Established member annual'
        end end
        from public.billing_plans bp
        where bp.name=paid.description and bp.amount_cents=paid.total_cents and bp.currency=paid.currency
      ),'Managed plan unconfirmed')
      when r.plan_code='holistic_foundations_3_month' then 'Holistic Foundations, three months'
      when nullif(btrim(r.plan_code),'') is not null then 'Other program plan'
      else 'No linked plan' end as plan,
      -- The isolated billing schema predates the optional referral field.
      -- Do not infer a referral from first_source or last_source.
      case when nullif(referral.label,'') is null then 'Unrecorded'
           when referral.label in ('Facebook','Instagram','Google Search','YouTube',
             'LinkedIn','TikTok','Friend / Family','Existing Client','Event / Webinar',
             'Church / Community','Podcast','Email','Sales Rep','Other') then referral.label
           else 'Unclassified' end as source,
      (private.billing_test_simulated_receipt(l.attempt_id)
        or (a.original_attempt_id is not null and private.billing_test_simulated_receipt(a.original_attempt_id))) as simulation,
      (a.id is not null and a.currency=l.currency and a.contact_id=l.contact_id
        and a.payment_request_id is not distinct from l.payment_request_id
        and a.installment_id is not distinct from l.installment_id
        and a.membership_id is not distinct from l.membership_id
        and a.status=l.status and a.purpose=l.purpose and a.amount_cents=l.amount_cents
        and a.provider_transaction_id is not distinct from l.provider_transaction_id
        and a.occurred_at=l.occurred_at and l.currency in ('CAD','USD')
        and l.purpose in ('sale','membership_start','membership_renewal','refund','void')
        and (l.status<>'succeeded' or l.provider_transaction_id is not null)
        and (a.payment_request_id is null or r.id is not null)
        and (l.purpose not in ('refund','void') or original.attempt_id is not null)
        and l.signed_amount_cents=case when l.status<>'succeeded' then 0
          when l.purpose in ('refund','void') then -l.amount_cents else l.amount_cents end
      ) as reconciled
    from private.nmi_payment_ledger l
    left join private.nmi_payment_attempts a on a.id=l.attempt_id and a.provider_mode='sandbox'
    left join private.nmi_payment_ledger original on original.attempt_id=a.original_attempt_id
      and original.provider_mode='sandbox' and original.status='succeeded'
      and original.contact_id=l.contact_id and original.currency=l.currency
      and original.payment_request_id is not distinct from l.payment_request_id
      and original.installment_id is not distinct from l.installment_id
      and original.purpose in ('sale','membership_start','membership_renewal')
      and original.signed_amount_cents=l.amount_cents
    left join private.payment_requests r on r.id=l.payment_request_id and r.contact_id=l.contact_id
      and r.currency=l.currency and r.provider_mode='sandbox'
    left join private.payment_invoices i on i.payment_request_id=r.id and i.contact_id=l.contact_id
    left join private.nmi_billing_history h on h.attempt_id=coalesce(a.original_attempt_id,a.id)
      and h.action='payment_succeeded' and h.subscription_id=a.billing_subscription_id
    left join private.payment_invoices paid on paid.subscription_payment_id=h.id
      and paid.contact_id=l.contact_id and paid.currency=l.currency and paid.total_cents=l.amount_cents
    left join public.contacts c on c.id=l.contact_id
    cross join lateral (select btrim(to_jsonb(c)->>'referral_source') as label) referral
    where l.provider_mode='sandbox' and l.occurred_at>=p_from::timestamptz
      and l.occurred_at<(p_through+1)::timestamptz
  ), entries as materialized (
    select a.*,to_char(a.occurred_at,'YYYY-MM-DD') as day
    from activity a where simulation is false
  ), breakdown as (
    select currency,case when grouping(day)=0 then 'day' when grouping(book)=0 then 'book'
        when grouping(category)=0 then 'category' when grouping(source)=0 then 'source'
        when grouping(plan)=0 then 'plan' else 'total' end as kind,
      coalesce(day,book,category,source,plan,'Period total') as label,
      count(distinct contact_id) as clients,sum(greatest(cents,0)) as incoming,
      -sum(case when event='Refund' then cents else 0 end) as refunds,
      -sum(case when event='Void' then cents else 0 end) as voids,sum(cents) as net
    from entries where status='succeeded'
    group by grouping sets ((currency),(currency,book),(currency,category),(currency,source),(currency,plan),(currency,day))
  )
  select jsonb_build_object(
    'test_only',true,
    'rows',coalesce((select jsonb_agg(to_jsonb(b) order by b.currency,b.kind,b.label) from breakdown b),'[]'::jsonb),
    'ledger',coalesce((select jsonb_agg(jsonb_build_object(
      'at',to_char(occurred_at,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'book',book,'category',category,
      'event',event,'status',status,'currency',currency,'amount',amount,'net',cents,'plan',plan,'source',source
    ) order by occurred_at,sort_key) from entries),'[]'::jsonb),
    'excluded_simulations',(select count(*) from activity where simulation),
    'under_review',(select count(*) from entries where status='review'),
    'failed_charges',(select count(*) from entries where status='failed' and event='Charge'),
    'failed_reversals',(select count(*) from entries where status='failed' and event in ('Refund','Void'))
  ), not exists (
    select from activity a where private.staff_can_access_contact(actor,a.contact_id) is not true
      or a.simulation is null or (not a.simulation and a.reconciled is not true)
  ) into report,complete;
  if complete is not true then raise exception 'Incomplete billing scope' using errcode='42501'; end if;
  return report;
end;
$$;

create function public.owner_billing_report(p_from date,p_through date,p_export boolean default false)
returns jsonb language sql stable security invoker set search_path='' as $$
  select private.owner_test_billing_report(p_from,p_through,p_export);
$$;
revoke all on function private.owner_test_billing_report(date,date,boolean),public.owner_billing_report(date,date,boolean)
  from public,anon,authenticated,service_role;
grant execute on function private.owner_test_billing_report(date,date,boolean),public.owner_billing_report(date,date,boolean)
  to authenticated;
commit;
