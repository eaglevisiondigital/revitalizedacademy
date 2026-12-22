-- Manual install only. Not installed by builds. Isolated #350 TEST only.
-- The caller supplies server-reviewed cycle coordinates, never card references.
begin;
set local lock_timeout = '4s';
do $guard$
begin
  if private.billing_test_receipt_enabled() is not true
    or not exists (select from public.app_runtime_config where config_key='client_onboarding'
      and active and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
    or not exists (select from supabase_migrations.schema_migrations
      where name='preview_20261221045600_rva_350_simulated_receipt_guard')
    or (select count(*) from pg_constraint where contype='c' and convalidated
      and pg_get_constraintdef(oid) like '%sandbox%' and (conrelid,conname) in (
        ('private.nmi_payment_attempts'::regclass,'preview_attempt_mode'),
        ('private.nmi_payment_ledger'::regclass,'preview_ledger_mode'),
        ('private.nmi_webhook_inbox'::regclass,'preview_webhook_mode')))<>3
  then raise exception 'Isolated TEST billing preview #350 required'; end if;
end;
$guard$;

create function public.billing_test_claim_renewal(
  p_action text,p_data jsonb,p_subscription uuid,p_initial uuid,p_cycle integer,
  p_amount integer,p_previous uuid,p_expires timestamptz
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  n private.nmi_billing_schedules;
  result jsonb;
  retry boolean := p_action='staff_retry';
  worker boolean := p_action='due_claim';
begin
  if private.billing_test_receipt_enabled() is not true or p_action is null
      or p_action not in ('due_claim','staff_charge_due','staff_retry')
      or p_subscription is null or p_initial is null or coalesce(p_cycle,0)<2 or coalesce(p_amount,0)<1
      or p_expires is null or p_expires<=clock_timestamp()
      or retry is distinct from (p_previous is not null)
      or jsonb_typeof(p_data) is distinct from 'object' or p_data->>'provider_mode' is distinct from 'sandbox'
      or (p_data-array['provider_mode','sandbox_recipients']-case
        when worker then array[]::text[]
        when retry then array['actor_id','subscription_id']
        else array['actor_id','subscription_id','expected_change_id','expected_amount_cents'] end)<>'{}'::jsonb
      or (not worker and (p_data->>'subscription_id' is distinct from p_subscription::text
          or p_data->>'actor_id' is null))
  then raise exception 'billing_subscription_unavailable'; end if;

  select * into n from private.nmi_billing_schedules where subscription_id=p_subscription for update;
  if not found or n.cycle<>p_cycle or n.current_attempt_id is not null
      or n.period_due_at is null or n.period_due_at>now()
  then
    if worker then return null; end if;
    raise exception 'billing_subscription_not_due';
  end if;
  if n.consent_at is null or n.billing_anchor is null or n.vault_id is null or n.initial_transaction_id is null
      or p_data->'sandbox_recipients' is distinct from jsonb_build_array(n.payer_email)
      or private.billing_test_simulated_receipt(p_initial) is not false
      or not exists(
        select from public.membership_subscriptions s
        join private.nmi_payment_attempts a on a.billing_subscription_id=s.id and a.contact_id=s.contact_id
        join private.nmi_payment_ledger l on l.attempt_id=a.id and l.provider_mode=a.provider_mode
          and l.status='succeeded' and l.purpose=a.purpose and l.currency=a.currency
          and l.signed_amount_cents=a.amount_cents and l.provider_transaction_id=a.provider_transaction_id
        join private.nmi_webhook_inbox w on w.attempt_id=a.id and w.provider_mode=a.provider_mode
          and w.provider_transaction_id=a.provider_transaction_id and w.reference=a.reference
          and w.operation='sale' and w.outcome='paid' and w.currency=a.currency and w.amount_cents=a.amount_cents
        where s.id=p_subscription and s.status=case when retry then 'past_due' else 'active' end
          and s.cancelled_at is null and not s.cancel_at_period_end
          and a.id=p_initial and a.purpose='membership_start' and a.status='succeeded' and a.original_attempt_id is null
          and a.membership_cycle<n.cycle and a.provider_mode='sandbox' and a.currency='CAD'
          and a.vault_id=n.vault_id and a.provider_transaction_id=n.initial_transaction_id
          and not exists(select from private.nmi_payment_attempts r where r.original_attempt_id=a.id
            and r.status<>'failed'))
  then raise exception 'billing_subscription_unavailable'; end if;

  -- A fresh charge requires zero attempts in this cycle. Exactly one prior
  -- failed renewal is required for a single explicit retry. Even a second
  -- decline cannot reopen that authority.
  if (select count(*) from private.nmi_payment_attempts a
      where a.billing_subscription_id=p_subscription and a.membership_cycle=p_cycle)
      <>(case when retry then 1 else 0 end)
    or (retry and not exists(select from private.nmi_payment_attempts a where a.id=p_previous
      and a.billing_subscription_id=p_subscription and a.membership_cycle=p_cycle
      and a.status='failed' and a.purpose='membership_renewal' and a.original_attempt_id is null
      and a.provider_mode='sandbox' and a.currency='CAD' and a.amount_cents=p_amount))
  then raise exception 'billing_subscription_not_due'; end if;

  -- Keep the original permission, eligibility, consent, quote and lock rules.
  -- If the worker selected an earlier schedule, roll back its claim atomically.
  result:=public.nmi_billing_subscription_command(p_action,p_data);
  if p_expires<=clock_timestamp() or (result->'attempt' @> jsonb_build_object(
        'billing_subscription_id',p_subscription,'membership_cycle',p_cycle,'purpose','membership_renewal',
        'status','processing','provider_mode','sandbox','currency','CAD','amount_cents',p_amount)) is not true
     or result->>'payer_email' is distinct from n.payer_email or result->>'vault_id' is distinct from n.vault_id
     or result->>'initial_transaction_id' is distinct from n.initial_transaction_id
  then raise exception 'billing_subscription_not_due'; end if;
  return result;
end;
$$;
revoke all on function public.billing_test_claim_renewal(text,jsonb,uuid,uuid,integer,integer,uuid,timestamptz)
  from public,anon,authenticated;
grant execute on function public.billing_test_claim_renewal(text,jsonb,uuid,uuid,integer,integer,uuid,timestamptz)
  to service_role;
commit;
