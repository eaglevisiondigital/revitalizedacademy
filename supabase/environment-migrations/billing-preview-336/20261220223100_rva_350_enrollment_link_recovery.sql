-- Only the independently verified #350 billing TEST project nqijwrtgnivvkocwqkmh.
-- The existing server authenticates the Financial actor and generates the link.
-- This migration neither issues a link nor changes an enrollment.
begin;
set local lock_timeout = '4s';
do $guard$
begin
  if current_setting('app.settings.project_ref',true) <> 'nqijwrtgnivvkocwqkmh'
    or not exists (select from public.app_runtime_config where config_key='deployment_environment'
      and active and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
    or not exists (select from public.app_runtime_config where config_key='client_onboarding'
      and active and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
    or not exists (select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
    or not exists (select from supabase_migrations.schema_migrations
      where name='preview_20261214184259_rva_336_staging_billing_bridge')
    or not exists (select from private.billing_test_usd_fixture where active)
    or (select count(*) from pg_constraint where contype='c' and convalidated
        and pg_get_constraintdef(oid) like '%provider_mode%sandbox%' and (conrelid,conname) in (
          ('private.nmi_payment_attempts'::regclass,'preview_attempt_mode'),
          ('private.nmi_payment_ledger'::regclass,'preview_ledger_mode'),
          ('private.nmi_webhook_inbox'::regclass,'preview_webhook_mode'))) <> 3
    or exists (select from pg_proc where pronamespace='public'::regnamespace
        and proname='staff_recover_enrollment_payment_link')
  then raise exception 'Expected isolated #350 billing TEST without link recovery'; end if;
end;
$guard$;

-- Never store a link, a usable token hash or payer details in the audit.
-- A second digest of each retired hash prevents an old link from being revived.
create table private.billing_test_link_recoveries (
  request_id uuid not null references private.payment_requests(id),
  actor_id uuid not null references auth.users(id),
  recovered_at timestamptz not null default clock_timestamp(),
  retired_digest bytea not null check (octet_length(retired_digest)=32),
  primary key (request_id, recovered_at),
  unique (retired_digest)
);
alter table private.billing_test_link_recoveries enable row level security;
revoke all on private.billing_test_link_recoveries from public,anon,authenticated,service_role;

create function private.recover_billing_test_enrollment_link(
  p_request_id uuid, p_actor uuid, p_token_hash text, p_mode text
) returns void language plpgsql security definer set search_path='' as $$
declare
  req private.payment_requests;
begin
  if p_request_id is null or p_actor is null or p_mode is distinct from 'sandbox'
    or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$'
    or current_setting('app.settings.project_ref',true) <> 'nqijwrtgnivvkocwqkmh'
    or not exists (select from public.app_runtime_config where config_key='deployment_environment'
      and active and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
    or not exists (select from public.app_runtime_config where config_key='client_onboarding'
      and active and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
    or not exists (select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
  then raise exception 'enrollment_link_recovery_unavailable' using errcode='42501'; end if;

  -- The fixture identifies the approved Ontario payer. Only the CAD enrollment
  -- is eligible, never the separate one-off requests for the same contact.
  -- Lock the same request and installment that checkout claims, failing on contention.
  select r.* into req
  from private.payment_requests r
  join private.payment_installments i on i.request_id=r.id and i.number=1
  join private.billing_test_usd_fixture f on f.contact_id=r.contact_id and f.active and f.payer_email=r.payer_email
  join public.contacts c on c.id=r.contact_id and c.assigned_to=p_actor and lower(trim(c.email))=f.payer_email
  join public.staff_access s on s.user_id=p_actor and s.role='financial' and s.status='active' and s.contact_scope='assigned'
  join auth.users u on u.id=s.user_id and u.email_confirmed_at is not null and lower(trim(u.email))<>f.payer_email
  join public.journey_enrollment_activations a on a.id=r.activation_id and a.contact_id=c.id
  join public.client_memberships m on m.activation_id=a.id and m.primary_contact_id=c.id
  join public.client_access ca on ca.membership_id=m.id and ca.contact_id=c.id
  join public.program_plan_prices price on price.id=r.plan_price_id and price.plan_code=r.plan_code
  join public.payment_merchant_routes route on route.route_key=r.merchant_route
  where r.id=p_request_id and private.nmi_initial_prepayment_available(r)
    and r.initial_billing_months=1 and r.market_code='CA' and r.status='pending'
    and r.recurring_state='not_started' and r.consent_at is null and r.consent_version is null
    and r.customer_profile_id is null and r.payment_profile_id is null and r.subscription_id is null
    and r.subscription_starts_at is null and r.next_subscription_due_at is null
    and (r.expires_at is null or r.expires_at>clock_timestamp()) and r.token_hash<>p_token_hash
    and i.status='pending' and i.amount_cents=r.total_cents and i.paid_at is null and i.failed_at is null
    and c.country='CA' and c.state='ON' and c.record_kind='crm'
    and c.first_source='rva-payments-correction-20261218' and a.metadata->>'source'=c.first_source
    and u.deleted_at is null and not u.is_anonymous and (u.banned_until is null or u.banned_until<=now())
    and private.staff_has_permission(p_actor,'finance.view')
    and private.staff_action_allowed(p_actor,'finance.manage',r.contact_id)
    and a.payment_status='pending' and a.paid_at is null and a.plan_code=r.plan_code
    and a.plan_price_id=r.plan_price_id and a.currency=r.currency and a.market_code=r.market_code
    and a.merchant_route=r.merchant_route and a.amount_cents=r.total_cents
    and m.status not in ('cancelled','completed') and ca.status not in ('inactive','suspended','payment_suspended')
    and private.nmi_enrollment_payer(r,ca.user_id)
    and price.currency=r.currency and price.amount_cents=r.total_cents and price.merchant_route=r.merchant_route
    and price.active and price.checkout_state='sandbox_ready' and route.provider_code='nmi'
    and route.configuration_state='sandbox_ready' and not route.payment_enabled
  for update of r,i nowait
  for share of f,c,s,a,m,ca,price,route nowait;

  -- Recheck dependent rows after taking the locks. No retries of a failed or
  -- consented payment may go through the unauthenticated initial link path.
  if not found or exists (select from private.payment_installments where request_id=req.id and number<>1)
    or exists (select from private.nmi_payment_attempts where payment_request_id=req.id)
    or exists (select from private.nmi_payment_ledger where payment_request_id=req.id)
    or exists (select from private.nmi_enrollment_billing where payment_request_id=req.id)
    or exists (select from public.payment_records where activation_id=req.activation_id or payment_request_id=req.id)
    or exists (select from private.external_enrollment_deposits where activation_id=req.activation_id)
    or exists (select from private.payment_requests where activation_id=req.activation_id and id<>req.id)
    or exists (select from private.billing_test_link_recoveries
      where retired_digest=sha256(convert_to(p_token_hash,'UTF8'))
        or (request_id=req.id and recovered_at>=statement_timestamp()-interval '30 seconds'))
  then raise exception 'enrollment_link_recovery_unavailable' using errcode='42501'; end if;

  update private.payment_requests set token_hash=p_token_hash
    where id=req.id and token_hash=req.token_hash and (expires_at is null or expires_at>clock_timestamp());
  if not found then raise exception 'enrollment_link_recovery_unavailable' using errcode='42501'; end if;
  insert into private.billing_test_link_recoveries(request_id,actor_id,retired_digest)
    values(req.id,p_actor,sha256(convert_to(req.token_hash,'UTF8')));
exception when lock_not_available or unique_violation then
  raise exception 'enrollment_link_recovery_unavailable' using errcode='42501';
end;
$$;

-- Match the deployed staff-create RPC. The server alone holds the raw token.
create function public.staff_recover_enrollment_payment_link(
  p_request_id uuid, p_actor uuid, p_token_hash text, p_mode text
) returns void language sql security invoker set search_path='' as $$
  select private.recover_billing_test_enrollment_link(p_request_id,p_actor,p_token_hash,p_mode);
$$;
revoke all on function public.staff_recover_enrollment_payment_link(uuid,uuid,text,text),
  private.recover_billing_test_enrollment_link(uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.staff_recover_enrollment_payment_link(uuid,uuid,text,text),
  private.recover_billing_test_enrollment_link(uuid,uuid,text,text) to service_role;
notify pgrst,'reload schema';
commit;
