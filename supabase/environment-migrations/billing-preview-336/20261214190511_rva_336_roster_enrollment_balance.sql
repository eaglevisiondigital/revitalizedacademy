-- Run after the three 202612141728xx migrations, on the isolated branch only.
-- Keep the 172838 role checks, contact scope, due dates and refund precedence.
-- Do not replace the beta helper shared by agreement and access triggers.
begin;
set local lock_timeout = '4s';
do $scope$
begin
  if coalesce(current_setting('app.settings.project_ref',true) <> 'nqijwrtgnivvkocwqkmh',false)
     or not exists (select 1 from public.app_runtime_config where config_key='deployment_environment'
       and active and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
     or to_regprocedure('private.require_beta_enrollment_owner(uuid)') is null
     or to_regprocedure('public.staff_billing_members_by_plan()') is null
     or not exists (select 1 from private.payment_configuration where singleton and provider_mode='sandbox')
     or not exists (select 1 from pg_constraint where conrelid='private.nmi_payment_attempts'::regclass
       and conname='preview_attempt_mode') then
    raise exception 'Expected the bridged billing preview for PR 336';
  end if;
end $scope$;

create or replace function public.staff_billing_members_by_plan()
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare actor uuid := auth.uid();
begin
  if not private.staff_has_permission(actor,'finance.manage') then
    raise exception 'Financial management permission required' using errcode='42501';
  end if;

  return (
    select coalesce(jsonb_agg(to_jsonb(member) order by member.client_name, member.membership_id),'[]'::jsonb)
    from (
      select m.id membership_id, c.id contact_id, trim(concat_ws(' ',c.first_name,c.last_name)) client_name, c.email,
        m.program_code, pc.name program_name,
        coalesce(m.plan_code,m.metadata#>>'{enrollment_plan,plan_code}') enrollment_plan_code,
        coalesce(m.metadata#>>'{enrollment_plan,display_name}',pp.display_name) enrollment_plan_name,
        s.billing_plan_id, coalesce(n.plan_name,bp.name) billing_plan_name,
        case
          -- A receipt can fund a period before the member sets up automatic
          -- charges. Conversely, a refund does not cancel future renewals.
          when s.id is not null then case
            when s.status='past_due' or (s.status<>'paused' and coalesce(n.period_due_at,s.next_charge_at)<now())
              then 'past_due'
            when adjustment.action='refund' or s.last_payment_at is null
              or (s.status='paused' and s.current_period_end<=now()) then 'unpaid'
            else 'current' end
          when d.activation_id is not null then case
            when private.external_enrollment_paid(d) < d.deposit_cents + coalesce((
              select sum((item->>'amount_cents')::integer)
              from jsonb_array_elements((d.terms->'deposit_schedule') || (d.terms->'schedule')) item
              where (item->>'due_date')::date < current_date
            ),0) then 'past_due'
            when private.external_enrollment_paid(d) >= d.threshold_cents then 'current'
            else 'unpaid' end
          when r.id is null then 'no_billing_set'
          when r.status in ('refunded','voided') then 'unpaid'
          when r.recurring_state='cancelled' and due.number>1 then 'no_billing_set'
          when r.status='past_due' or due.number is not null then 'past_due'
          -- Beta membership access uses the pre-existing manual payment gate.
          -- Only the finance roster should use the verified first NMI installment.
          when exists (
            select from private.enrollment_initial_payment_balance(a) b
            where b.required_cents>0 and b.net_cents=b.required_cents
          ) then 'current'
          else 'unpaid'
        end billing_state,
        case
          when adjustment.action='refund' then 'refunded'
          when s.status='paused' then 'paused'
          when n.current_attempt_id is not null then 'processing'
          when s.id is not null and s.last_payment_at is null then 'awaiting_payment'
          when adjustment.action='external_payment' then 'external'
          when s.id is not null then 'subscription'
          when d.activation_id is not null then 'external_schedule'
          when r.status in ('refunded','voided') then r.status
          when r.recurring_state='cancelled' then 'cancelled'
          when r.id is not null then 'enrollment'
        end billing_detail
      from public.client_memberships m
      join public.contacts c on c.id=m.primary_contact_id
      left join public.program_catalog pc on pc.program_code=m.program_code
      left join public.program_product_plans pp on pp.plan_code=m.plan_code
      left join public.membership_subscriptions s on s.membership_id=m.id and s.contact_id=c.id
        and s.status not in ('completed','cancelled')
        and (s.billing_plan_id is not null or s.last_payment_at is not null or s.status<>'pending')
      left join public.billing_plans bp on bp.id=s.billing_plan_id
      left join private.nmi_billing_schedules n on n.subscription_id=s.id
      left join lateral (
        select h.action from private.nmi_billing_history h
        where s.last_payment_at is not null and h.subscription_id=s.id and h.cycle=n.cycle-1
          and h.action in ('refund','external_payment')
        order by h.action desc limit 1
      ) adjustment on true
      left join public.journey_enrollment_activations a on a.id=m.activation_id and a.contact_id=c.id and s.id is null
      left join private.external_enrollment_deposits d on d.activation_id=a.id and d.contact_id=c.id
        and d.currency=a.currency and d.total_cents=private.enrollment_fixed_total(a)
      left join lateral (
        select pr.id,pr.status,pr.recurring_state from private.payment_requests pr
        where pr.activation_id=a.id and pr.contact_id=c.id and pr.product='program_plan'
          and pr.plan_price_id=a.plan_price_id and pr.plan_code=a.plan_code
          and pr.currency=a.currency and pr.total_cents=a.amount_cents and pr.provider_mode='sandbox'
        order by pr.created_at desc,pr.id desc limit 1
      ) r on true
      -- Initial invoices are due by date. A renewal is scheduled for a
      -- specific time and cannot be current on the strength of the first sale.
      left join lateral (
        select i.number from private.payment_installments i where i.request_id=r.id
          and i.status not in ('paid','settled','refunded','voided')
          and (i.status='past_due' or i.due_at::date<current_date or (i.number>1 and i.due_at<now()))
        order by i.number limit 1
      ) due on true
      where m.status not in ('cancelled','completed')
        and private.staff_action_allowed(actor,'finance.manage',c.id)
    ) member
  );
end;
$$;

revoke all on function public.staff_billing_members_by_plan() from public, anon, service_role;
grant execute on function public.staff_billing_members_by_plan() to authenticated;

commit;
