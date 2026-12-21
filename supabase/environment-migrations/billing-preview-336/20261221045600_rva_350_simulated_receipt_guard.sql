-- Dedicated #350 TEST database only. No history changes. Keep the simulated
-- receipt readable without treating the local ledger as proof of a card sale.
begin;
set local lock_timeout = '4s';
do $guard$
begin
  if private.billing_test_receipt_enabled() is not true
    or not exists(select from supabase_migrations.schema_migrations
      where name='preview_20261221001500_rva_350_managed_receipts')
    or (select count(*) from pg_constraint where contype='c' and convalidated
      and pg_get_constraintdef(oid) like '%sandbox%' and (conrelid,conname) in (
        ('private.nmi_payment_attempts'::regclass,'preview_attempt_mode'),
        ('private.nmi_payment_ledger'::regclass,'preview_ledger_mode'),
        ('private.nmi_webhook_inbox'::regclass,'preview_webhook_mode')))<>3
    or not exists(select from pg_constraint where conrelid='private.payment_invoices'::regclass
      and conname='subscription_invoice_paid' and convalidated)
  then raise exception 'Isolated TEST billing preview #350 required'; end if;
end;
$guard$;

-- These markers are reserved for receipt simulations. An ordinary sandbox
-- purchase can share the same payer, price or plan and can also have a receipt.
create function private.billing_test_simulated_receipt(p_attempt uuid)
returns boolean language sql stable strict set search_path='' as $$
  select exists(
    select from private.nmi_payment_attempts a
    left join public.membership_subscriptions s on s.id=a.billing_subscription_id
    left join public.client_memberships m on m.id=s.membership_id
    where a.id=p_attempt and (a.reference like 'test-receipt-%'
      or s.metadata->>'purpose'='rva-350-worker-capture'
      or m.metadata->>'purpose'='rva-350-worker-capture')
  );
$$;
revoke all on function private.billing_test_simulated_receipt(uuid) from public,anon,authenticated,service_role;

-- The staff subscription path delegates to this same service-only command.
-- Guard both stages independently, before even the USD settlement preflight.
create or replace function private.billing_test_nmi_command(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  original private.nmi_payment_attempts;
  r private.payment_requests;
  checked jsonb;
  result jsonb;
begin
  if p_action in ('reversal_context','reversal_claim') then
    select * into original from private.nmi_payment_attempts
      where id=(p_data->>'attempt_id')::uuid for update;
    if private.billing_test_simulated_receipt(original.id) then
      raise exception 'reversal_not_available' using errcode='42501';
    end if;
    if original.currency='USD' then
      select * into strict r from private.payment_requests where id=original.payment_request_id;
      if original.provider_mode<>'sandbox' or original.status<>'succeeded' or original.purpose<>'sale'
         or original.amount_cents<>8900 or original.provider_transaction_id is null
         or p_data->>'provider_mode' is distinct from 'sandbox'
         or r.internal_reference is distinct from 'rva-350-usd-'||(p_data->>'purpose')
         or r.created_by is distinct from (p_data->>'actor_id')::uuid
         or (private.billing_test_usd_terms(r.created_by,r.contact_id)).payer_email is distinct from r.payer_email
         or not exists(select from private.nmi_payment_ledger l where l.attempt_id=original.id
           and l.status='succeeded' and l.currency='USD' and l.signed_amount_cents=original.amount_cents
           and l.provider_transaction_id=original.provider_transaction_id)
        then raise exception 'reversal_not_available' using errcode='42501'; end if;
      checked:=jsonb_build_object('transaction_id',original.provider_transaction_id,
        'order_id',original.reference,'operation',p_data->>'purpose');
      if p_action='reversal_claim' and p_data->'preview' is distinct from checked
        then raise exception 'reversal_not_available' using errcode='42501'; end if;
    end if;
  end if;
  result:=private.billing_test_original_nmi_command(p_action,p_data);
  if p_action='reversal_context' and checked is not null then
    return result||checked||jsonb_build_object('amount_cents',original.amount_cents,'test_case',p_data->>'purpose');
  end if;
  return result;
end;
$$;

-- Project the same rule into both plan history and the paid invoice.
create or replace function private.billing_subscription_card_payments(p_subscription uuid)
returns jsonb language sql stable set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'attempt_id',a.id,'amount_cents',a.amount_cents,'occurred_at',a.occurred_at,
    'can_refund',not reversals.blocks_refund,'refunds',reversals.history
  ) || case when private.billing_test_simulated_receipt(a.id)
    then jsonb_build_object('method','simulation','can_refund',false)
    else '{}'::jsonb end order by a.occurred_at desc,a.id desc),'[]'::jsonb)
  from private.nmi_payment_attempts a
  cross join lateral (
    select coalesce(bool_or(r.status in ('processing','review','succeeded')),false) blocks_refund,
      coalesce(jsonb_agg(jsonb_build_object(
        'status',r.status,'amount_cents',r.amount_cents,'issued_by_name',r.reversal_actor_name,
        'issued_at',r.created_at,'reason',r.reversal_reason,'reason_category',r.reversal_reason_category
      ) order by r.created_at desc,r.id desc),'[]'::jsonb) history
    from private.nmi_payment_attempts r where r.billing_subscription_id=a.billing_subscription_id and r.original_attempt_id=a.id
  ) reversals
  where a.billing_subscription_id=p_subscription and a.original_attempt_id is null and a.status='succeeded';
$$;

create or replace function private.initial_billing_invoice_snapshot(v private.payment_invoices, r private.payment_requests)
returns jsonb language plpgsql stable set search_path='' set timezone='UTC' as $$
declare
  invoice jsonb := private.non_subscription_invoice_snapshot(v,r);
  payment private.nmi_billing_history;
  reversals jsonb;
  refunded boolean;
  simulated boolean;
begin
  if v.subscription_payment_id is null then return invoice; end if;
  select * into strict payment from private.nmi_billing_history where id=v.subscription_payment_id;
  simulated := private.billing_test_simulated_receipt(payment.attempt_id);
  select coalesce(bool_or(a.status='succeeded'),false),
    coalesce(jsonb_agg(jsonb_build_object(
      'purpose',a.purpose,'status',a.status,'issued_by',a.reversal_actor_id,
      'issued_by_name',a.reversal_actor_name,'issued_at',a.created_at,
      'amount_cents',a.amount_cents,'currency',a.currency,'reason',a.reversal_reason,
      'reason_category',a.reversal_reason_category
    ) order by a.created_at desc,a.id desc),'[]'::jsonb)
  into refunded, reversals
  from private.nmi_payment_attempts a
  where a.original_attempt_id=payment.attempt_id and a.billing_subscription_id=payment.subscription_id;

  return invoice || jsonb_build_object(
    'kind','subscription','status',case when refunded then 'refunded' else 'paid' end,
    'paid_at',v.paid_at,'ledger_paid_cents',case when refunded then 0 else payment.amount_cents end,
    'payments',jsonb_build_array(jsonb_build_object(
      'amount_cents',payment.amount_cents,'received_at',payment.occurred_at,'status','recorded',
      'method',case when simulated then 'simulation' when payment.action='external_payment' then 'external' else 'card' end,
      'method_note',payment.note
    )),
    'reversals',reversals,'can_edit',false,'can_send',false,'can_checkout',false,'can_external',false,'can_void',false
  ) || case when simulated then jsonb_build_object('can_refund',false,'can_reverse_void',false)
    else '{}'::jsonb end;
end;
$$;

commit;
