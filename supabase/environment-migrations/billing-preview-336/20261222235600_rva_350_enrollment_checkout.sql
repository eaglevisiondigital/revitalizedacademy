-- Isolated #350 billing preview only. Empty by design. No payment links, grants
-- to members, agreement edits, fixtures or payment authorizations are seeded.
begin;
set local lock_timeout = '4s';
do $guard$
begin
  if private.billing_test_receipt_enabled() is not true
    or not exists (select from public.app_runtime_config where config_key='client_onboarding'
      and active and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
    or not exists (select from private.billing_test_usd_fixture where active)
    or (select count(*) from pg_constraint where contype='c' and convalidated
        and pg_get_constraintdef(oid) like '%provider_mode%sandbox%' and (conrelid,conname) in (
          ('private.nmi_payment_attempts'::regclass,'preview_attempt_mode'),
          ('private.nmi_payment_ledger'::regclass,'preview_ledger_mode'),
          ('private.nmi_webhook_inbox'::regclass,'preview_webhook_mode'))) <> 3
  then raise exception 'Expected isolated #350 billing TEST'; end if;
end;
$guard$;

-- One new, signed synthetic obligation for each approved option at most.
-- Provisioning is a separate operator action. No application role can write.
create table private.billing_test_enrollment_permits (
  payment_option text primary key check (payment_option in ('monthly','prepaid')),
  request_id uuid not null unique references private.payment_requests(id),
  activation_id uuid not null unique references public.journey_enrollment_activations(id),
  payer_id uuid not null references auth.users(id),
  agreement_id uuid not null unique references public.client_agreements(id),
  agreement_hash text not null check (btrim(agreement_hash)<>''),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  claimed_at timestamptz,
  check (expires_at > created_at and expires_at <= created_at + interval '24 hours')
);
alter table private.billing_test_enrollment_permits enable row level security;
revoke all on private.billing_test_enrollment_permits from public,anon,authenticated,service_role;

create function private.billing_test_enrollment_checkout(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  req private.payment_requests;
  installment uuid;
  selected text := p_data->>'enrollment_payment_option';
  expected integer := case selected when 'monthly' then 9900 when 'prepaid' then 26700 end;
  checkout jsonb;
begin
  if private.billing_test_receipt_enabled() is not true
    or not exists (select from public.app_runtime_config where config_key='client_onboarding'
      and active and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
    or not exists (select from private.billing_test_usd_fixture where active)
    or p_action is null or p_action not in ('context','claim') or expected is null
    or p_data->'enrollment_initial_cents' is distinct from to_jsonb(expected)
    or p_data->'enrollment_monthly_cents' is distinct from '9900'::jsonb
    or p_data->>'provider_mode' is distinct from 'sandbox'
    or p_data->'recurring_consent' is distinct from 'true'::jsonb
    or p_data->>'consent_version' is distinct from 'payments-v1' or p_data ? 'invoice_amount_cents'
  then raise exception 'payments_unavailable' using errcode='42501'; end if;

  select r.* into req from private.billing_test_enrollment_permits pin
  join private.payment_requests r on r.id=pin.request_id and r.activation_id=pin.activation_id
  join private.payment_installments i on i.request_id=r.id and i.number=1
  join private.billing_test_usd_fixture f on f.active and f.contact_id=r.contact_id and f.payer_email=r.payer_email
  join public.journey_enrollment_activations a on a.id=r.activation_id and a.contact_id=r.contact_id
  join public.client_memberships m on m.activation_id=a.id and m.primary_contact_id=r.contact_id
  join public.client_access ca on ca.membership_id=m.id and ca.contact_id=r.contact_id and ca.user_id=pin.payer_id
  join auth.users u on u.id=pin.payer_id and lower(trim(u.email))=lower(r.payer_email)
  join public.client_agreements g on g.id=pin.agreement_id and g.activation_id=a.id
    and g.contact_id=r.contact_id and g.membership_id=m.id
  join public.agreement_acceptances sig on sig.client_agreement_id=g.id
    and sig.contact_id=g.contact_id and sig.signed_by_user_id=pin.payer_id
  where pin.payment_option=selected and pin.claimed_at is null and pin.expires_at>clock_timestamp()
    and pin.payer_id=(p_data->>'actor_id')::uuid and lower(p_data->>'actor_email')=lower(r.payer_email)
    and u.email_confirmed_at is not null and not u.is_anonymous and u.deleted_at is null
    and (u.banned_until is null or u.banned_until<=now()) and private.nmi_enrollment_payer(r,u.id)
    and r.token_hash=p_data->>'token_hash' and private.nmi_initial_prepayment_available(r)
    and r.post_commitment_behavior='continues_month_to_month' and r.market_code='CA'
    and r.total_cents=9900 and r.minimum_commitment_months=3
    and r.currency='CAD' and r.merchant_route='CA_NMI' and r.provider_mode='sandbox'
    and r.plan_code='holistic_foundations_3_month' and r.product='program_plan' and r.plan='monthly'
    and r.initial_billing_months=1 and r.status='pending' and r.recurring_state='not_started'
    and r.consent_at is null and r.consent_version is null and r.subscription_id is null
    and r.customer_profile_id is null and r.payment_profile_id is null
    and r.subscription_starts_at is null and r.next_subscription_due_at is null
    and (r.expires_at is null or r.expires_at>clock_timestamp())
    and i.status='pending' and i.amount_cents=9900 and i.due_at<=now() and i.paid_at is null and i.failed_at is null
    and a.payment_status='pending' and a.paid_at is null and a.plan_code=r.plan_code
    and a.plan_price_id=r.plan_price_id and a.amount_cents=r.total_cents and a.currency=r.currency
    and a.market_code=r.market_code and a.merchant_route=r.merchant_route and a.agreement_status='signed'
    and m.status not in ('cancelled','completed') and ca.status not in ('inactive','suspended','payment_suspended')
    and not ca.needs_onboarding_claim and g.status='signed' and g.signed_at is not null
    and coalesce(g.rendered_content_hash,g.content_hash)=pin.agreement_hash
    and sig.signer_role='primary_client' and sig.accepted_terms and sig.content_hash=pin.agreement_hash
    and g.required_client_signatures=1
  for update of pin,r,i nowait for share of f,a,m,ca,u,g,sig nowait;

  if not found or exists (select from private.payment_installments where request_id=req.id and number<>1)
    or exists (select from private.payment_attempts t join private.payment_installments i on i.id=t.installment_id
      where i.request_id=req.id)
    or exists (select from private.nmi_payment_attempts where payment_request_id=req.id)
    or exists (select from private.nmi_payment_ledger where payment_request_id=req.id)
    or exists (select from private.nmi_enrollment_billing where payment_request_id=req.id)
    or exists (select from public.payment_records where activation_id=req.activation_id or payment_request_id=req.id)
    or exists (select from private.external_enrollment_deposits where activation_id=req.activation_id)
    or exists (select from private.payment_requests where activation_id=req.activation_id and id<>req.id)
  then
    if p_action='context' then return jsonb_build_object('qualified',false); end if;
    raise exception 'payments_unavailable' using errcode='42501';
  end if;
  if p_action='context' then return jsonb_build_object('qualified',true); end if;

  -- Consume and take the standard application claim in the same transaction.
  -- A lost response, decline or review cannot make the original link payable again.
  update private.billing_test_enrollment_permits set claimed_at=clock_timestamp()
    where request_id=req.id and claimed_at is null and expires_at>clock_timestamp();
  if not found then raise exception 'payments_unavailable' using errcode='42501'; end if;
  select id into strict installment from private.payment_installments where request_id=req.id and number=1;
  checkout:=public.nmi_checkout_command('claim',p_data);
  if checkout->>'enrollment_payment_option' is distinct from selected
    or checkout->>'country' is distinct from 'CA' or checkout->>'currency' is distinct from 'CAD'
    or lower(checkout->>'payer_email') is distinct from lower(req.payer_email)
    or checkout#>>'{attempt,payment_request_id}' is distinct from req.id::text
    or checkout#>>'{attempt,installment_id}' is distinct from installment::text
    or checkout#>>'{attempt,status}' is distinct from 'processing'
    or checkout#>>'{attempt,provider_mode}' is distinct from 'sandbox'
    or checkout#>>'{attempt,purpose}' is distinct from 'sale'
    or checkout#>>'{attempt,currency}' is distinct from 'CAD'
    or checkout#>>'{attempt,amount_cents}' is distinct from expected::text
    or checkout#>>'{attempt,original_attempt_id}' is not null
  then raise exception 'payments_unavailable' using errcode='42501'; end if;
  return checkout;
end;
$$;

create function public.billing_test_enrollment_checkout(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select private.billing_test_enrollment_checkout(p_action,p_data);
$$;
revoke all on function public.billing_test_enrollment_checkout(text,jsonb),
  private.billing_test_enrollment_checkout(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.billing_test_enrollment_checkout(text,jsonb),
  private.billing_test_enrollment_checkout(text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
