begin;

-- The legacy staff command created requests routed outside the established gateway.
revoke execute on function public.staff_create_payment_request(uuid,jsonb,text,uuid)
  from public, anon, authenticated, service_role;

-- Preserve the legacy helper signature while requiring Manage Financial for reads too.
create or replace function private.can_manage_payment_contact(p_contact uuid, p_write boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.staff_action_allowed((select auth.uid()), 'finance.manage', p_contact);
$$;

-- The public portal never reads or writes gateway references directly.
revoke all on public.membership_subscriptions, public.billing_events, public.billing_invoices
  from public, anon, authenticated;
revoke all on public.admin_billing_overview, public.admin_contact_next_step
  from public, anon, authenticated;
revoke execute on function public.create_membership_subscription(uuid,uuid,text,text,text,text,timestamptz,timestamptz)
  from public, anon, authenticated;

drop policy if exists billing_plans_staff_read on public.billing_plans;
create policy billing_plans_staff_read on public.billing_plans for select to authenticated
  using (private.staff_has_permission((select auth.uid()), 'finance.manage'));

-- Keep the existing member views self-scoped after closing the raw table grants.
alter view public.my_billing_summary set (security_invoker = false, security_barrier = true);
create or replace view public.my_payment_history with (security_invoker = false, security_barrier = true) as
  select be.id as event_id, be.event_type, null::text as provider, be.amount_cents,
    be.currency, be.status, be.occurred_at
  from public.client_access ca
  join public.billing_events be on be.contact_id = ca.contact_id
  where ca.user_id = (select auth.uid())
    and be.event_type in ('payment_succeeded','payment_failed','refund','manual_adjustment')
  order by be.occurred_at desc;

-- Table reads cover the ordinary client record. Financial terms use the scoped RPC.
revoke select on public.client_memberships from public, anon, authenticated;
grant select (id, household_id, primary_contact_id, activation_id, program_code, status,
  commitment_months, starts_at, commitment_ends_at, ends_at, assigned_coach_id, created_by,
  created_at, updated_at, plan_code) on public.client_memberships to authenticated;
alter view public.my_member_dashboard set (security_invoker = false, security_barrier = true);
alter view public.my_membership_overview set (security_invoker = false, security_barrier = true);

revoke select on public.journey_enrollment_activations from public, anon, authenticated;
revoke insert, update on public.journey_enrollment_activations from public, anon, authenticated;
grant select (id, contact_id, journey_id, journey_step_id, program_code, program_name, plan_code,
  commitment_months, payment_status, agreement_status, agreement_signed_at, access_status,
  created_by, created_at, updated_at, agreement_completion_method, access_completion_method)
  on public.journey_enrollment_activations to authenticated;
grant update (agreement_status, access_status, payment_status) on public.journey_enrollment_activations
  to authenticated;
drop policy if exists journey_enrollment_activations_staff_read on public.journey_enrollment_activations;
create policy journey_enrollment_activations_staff_read on public.journey_enrollment_activations
  for select to authenticated using (private.staff_can_access_contact((select auth.uid()), contact_id));

-- Preserve the historical staff rollup while requiring the billing permission on its output.
do $$
declare definition text := rtrim(pg_get_viewdef('public.admin_enrollment_readiness'::regclass), E'\n ;');
begin
  execute format(
    'create or replace view public.admin_enrollment_readiness with (security_invoker=false, security_barrier=true) as
     select readiness.* from (%s) readiness
     where private.staff_has_permission((select auth.uid()), %L)
       and private.staff_can_access_contact((select auth.uid()), readiness.contact_id)',
    definition, 'finance.manage');
end;
$$;

drop policy if exists payment_records_staff_read on public.payment_records;
create policy payment_records_staff_read on public.payment_records for select to authenticated
  using (private.staff_action_allowed((select auth.uid()), 'finance.manage', contact_id));
revoke select on public.payment_records from public, anon, authenticated;
grant select (id, contact_id, journey_id, activation_id, transaction_type, status, amount_cents, currency,
  payment_method, reference_number, received_at, recorded_by, notes, created_at, reversed_at,
  reversed_by, reversal_reason) on public.payment_records to authenticated;

create or replace function public.staff_list_payment_requests(p_contact uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_manage_payment_contact(p_contact, true) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg((private.payment_request_summary(r.id) - array['merchant_route','plan_price_id'])
      || jsonb_build_object('id', r.id, 'created_at', r.created_at, 'sales_rep', r.sales_rep,
        'referral_source', r.referral_source, 'campaign_source', r.campaign_source)
      order by r.created_at desc)
    from private.payment_requests r where r.contact_id = p_contact
      and not exists (select 1 from private.payment_invoices i where i.payment_request_id = r.id)
  ), '[]'::jsonb);
end;
$$;

create function public.staff_membership_billing_summary(p_membership_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('billing_choice', m.billing_choice, 'amount_cents', m.amount_cents, 'currency', m.currency)
  from public.client_memberships m
  where m.id = p_membership_id and private.can_manage_payment_contact(m.primary_contact_id, true);
$$;

create function public.staff_enrollment_billing_summary(p_journey_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'program_code', a.program_code, 'program_name', a.program_name,
    'billing_choice', a.billing_choice, 'commitment_months', a.commitment_months, 'amount_cents', a.amount_cents,
    'currency', a.currency, 'payment_status', a.payment_status, 'agreement_status', a.agreement_status,
    'access_status', a.access_status, 'payment_url', a.payment_url, 'agreement_url', a.agreement_url,
    'payment_reference', a.payment_reference)
  from public.journey_enrollment_activations a
  where a.journey_id = p_journey_id and private.can_manage_payment_contact(a.contact_id, true)
  order by a.created_at desc, a.id desc limit 1;
$$;

revoke all on function public.staff_membership_billing_summary(uuid), public.staff_enrollment_billing_summary(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.staff_membership_billing_summary(uuid), public.staff_enrollment_billing_summary(uuid)
  to authenticated;

-- The Function matches the verified caller to its server-only David account binding first.
create function public.billing_provider_owner_is_active(p_actor uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff_access
    where user_id = p_actor and role = 'owner' and status = 'active'
  );
$$;
revoke all on function public.billing_provider_owner_is_active(uuid) from public, anon, authenticated, service_role;
grant execute on function public.billing_provider_owner_is_active(uuid) to service_role;

commit;
