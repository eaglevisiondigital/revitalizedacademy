-- Preview #350 alone. One read-only lookup for a verified first-cycle notice.
-- This creates no payment, claim, outbox item, user permission or message.
-- Include the commissioned established annual fixture. Keep the normal
-- 15-minute window and require the same consent, posting and signed sale.
begin;
set local lock_timeout = '4s';
do $guard$
begin
  if private.billing_test_receipt_enabled() is not true
    or not exists (select from public.app_runtime_config where config_key='client_onboarding'
      and active and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
    or not exists (select from private.billing_test_usd_fixture where active)
    or to_regprocedure('private.billing_test_simulated_receipt(uuid)') is null
    or (select count(*) from pg_constraint where contype='c' and convalidated
      and pg_get_constraintdef(oid) like '%sandbox%' and (conrelid,conname) in (
        ('private.nmi_payment_attempts'::regclass,'preview_attempt_mode'),
        ('private.nmi_payment_ledger'::regclass,'preview_ledger_mode'),
        ('private.nmi_webhook_inbox'::regclass,'preview_webhook_mode')))<>3
  then raise exception 'Isolated TEST billing preview required'; end if;
end;
$guard$;

-- Never return a recipient, card reference, gateway transaction or stored credential.
-- The existing server-side payer pin and mailbox mapping still control delivery.
create or replace function public.billing_test_first_receipt(p_event_id text)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce((
    select jsonb_build_object('job',q.id,'cents',i.total_cents,'currency',i.currency,'cycle',h.cycle)
    from private.nmi_webhook_inbox w
    join private.nmi_payment_attempts a on a.id=w.attempt_id
    join private.nmi_payment_ledger l on l.attempt_id=a.id and l.contact_id=a.contact_id
    join private.nmi_billing_history h on h.attempt_id=a.id and h.subscription_id=a.billing_subscription_id
    join private.nmi_billing_schedules n on n.subscription_id=h.subscription_id
    join public.membership_subscriptions s on s.id=n.subscription_id and s.contact_id=a.contact_id
    join public.client_memberships m on m.id=s.membership_id and m.primary_contact_id=s.contact_id
    join private.billing_test_usd_fixture f on f.active and f.contact_id=s.contact_id and f.payer_email=n.payer_email
    join public.contacts c on c.id=f.contact_id and lower(trim(c.email))=n.payer_email
    join private.payment_invoices i on i.subscription_payment_id=h.id and i.contact_id=s.contact_id
    join private.billing_test_subscription_receipts q on q.invoice_id=i.id and q.attempt_id=a.id
    where private.billing_test_receipt_enabled() and w.event_id=p_event_id
      and w.provider_mode='sandbox' and w.currency='CAD' and w.operation='sale' and w.outcome='paid'
      and w.amount_cents=a.amount_cents and w.reference=a.reference
      and w.provider_transaction_id=a.provider_transaction_id and a.provider_mode='sandbox'
      and a.currency='CAD' and a.purpose='membership_start' and a.membership_cycle=1
      and a.original_attempt_id is null and a.status='succeeded' and a.amount_cents=n.amount_cents
      and a.occurred_at between statement_timestamp()-interval '15 minutes' and statement_timestamp()
      and private.billing_test_simulated_receipt(a.id) is false
      and l.purpose=a.purpose and l.status=a.status and l.provider_mode=a.provider_mode
      and l.currency=a.currency and l.signed_amount_cents=a.amount_cents
      and l.provider_transaction_id=a.provider_transaction_id and l.occurred_at=a.occurred_at
      and h.action='payment_succeeded' and h.cycle=1 and h.amount_cents=a.amount_cents
      and h.occurred_at=a.occurred_at and i.paid_at=a.occurred_at and i.voided_at is null
      and i.currency=a.currency and i.total_cents=a.amount_cents and i.payment_request_id is null
      and q.captured_at is not null and q.captured_subject='TEST · Membership payment receipt'
      and q.payer_fingerprint=sha256(convert_to(q.id::text||':'||n.payer_email,'UTF8'))
      and m.metadata->>'purpose'='rva-350-subscription-save' and m.metadata->>'synthetic'='true'
      and m.activation_id is null and (
        (a.amount_cents=9900 and n.interval_months=1 and sha256(convert_to(s.id::text,'UTF8'))=decode('78717462a516c7ca2cf6362b39700eddbc402cabbf875b96762bd8d68cf12826','hex'))
        or (m.metadata->>'run'='rva-350-managed-20261222-'||a.amount_cents::text
            and m.metadata->>'environment'='synthetic'
            and (m.id,s.billing_plan_id,a.amount_cents,n.interval_months) in (
              ('547822db-c601-5b6d-a52b-9e5faae6aa40'::uuid,'a50b3f6b-47af-4d43-a1de-e66cb6791025'::uuid,10000,1),
              ('1bb12fda-f91f-56c4-8b04-19e83ccce92d'::uuid,'0383d0f8-3c53-429b-80c5-56a46e826ec9'::uuid,26700,3),
              ('5c02382f-a26e-584f-b477-805d9786e5ee'::uuid,'c0afc43d-54a3-46eb-bf57-781d9c735433'::uuid,47400,6),
              ('219cce53-0385-53ec-95c9-b9d9a7f9599b'::uuid,'84f1552d-c12b-4e13-9fb2-c3bf5160c3d4'::uuid,82800,12),
              ('8bc6b1b6-6796-430c-b564-bf1c18bda7f5'::uuid,'7763da28-e831-4127-9e7a-5a940df3edd2'::uuid,94800,12)))
      )
      and s.status='active' and s.next_charge_at is not null and n.current_attempt_id is null
      and n.failure_category is null and n.cycle=2 and n.period_due_at=s.next_charge_at
      and s.next_charge_at=n.billing_anchor+make_interval(months=>n.interval_months)
      and n.initial_transaction_id=a.provider_transaction_id and n.vault_id=a.vault_id
      and exists(select from private.nmi_billing_history consent where consent.subscription_id=s.id
        and consent.action='recurring_consent' and consent.cycle=1 and consent.amount_cents=a.amount_cents
        and consent.occurred_at=n.consent_at and consent.note='billing-subscription-v1, interval months: '||n.interval_months::text)
      and not exists(select from private.nmi_payment_attempts rev where rev.original_attempt_id=a.id)
  ),'null'::jsonb);
$$;
revoke all on function public.billing_test_first_receipt(text) from public,anon,authenticated;
grant execute on function public.billing_test_first_receipt(text) to service_role;
notify pgrst,'reload schema';
commit;
