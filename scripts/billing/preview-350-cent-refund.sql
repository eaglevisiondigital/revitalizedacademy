-- Manual, isolated #350 TEST only. Not a production migration.
-- A fresh, signed server command must verify a successful matching settlement
-- in Query first. SQL cannot authenticate a provider response. The server
-- supplies the two settlement findings, never a browser or client field.
begin;
set local search_path='';
set local lock_timeout='4s';
do $scope$
begin
  if private.billing_test_receipt_enabled() is not true or current_database()<>'postgres'
    or not exists(select from public.app_runtime_config where config_key='client_onboarding'
       and active and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
    or not exists(select from supabase_migrations.schema_migrations
       where name='preview_20261221045600_rva_350_simulated_receipt_guard')
    or not exists(select from cron.job where jobname='rva-350-managed-due' and not active)
    or exists(select from cron.job where jobname='rva-350-managed-due' and active)
    or (select count(*) from pg_constraint where contype='c' and convalidated
      and pg_get_constraintdef(oid) like '%sandbox%' and (conrelid,conname) in (
        ('private.nmi_payment_attempts'::regclass,'preview_attempt_mode'),
        ('private.nmi_payment_ledger'::regclass,'preview_ledger_mode'),
        ('private.nmi_webhook_inbox'::regclass,'preview_webhook_mode')))<>3
  then raise exception 'Isolated TEST billing preview #350 required'; end if;
end;
$scope$;

-- Same six fingerprints as test-reversal-350.mts, excluding the voided invoice.
-- Use the gateway adapter's compact JSON key order for byte-exact comparison.
create function private.ca350_refund_snapshot(a private.nmi_payment_attempts)
returns text language sql immutable strict set search_path='' as $$
  select '{"attemptId":"'||a.id||'","order":"'||a.reference||'","amountCents":'||a.amount_cents
    ||',"transactionId":"'||a.provider_transaction_id||'","subscriptionId":"'||a.billing_subscription_id||'"}'
$$;
create function private.ca350_pinned_original(a private.nmi_payment_attempts)
returns boolean language sql immutable strict set search_path='' as $$
  select encode(sha256(convert_to(private.ca350_refund_snapshot(a),'UTF8')),'hex') in (
    '3b5067cee9b141b9651c8bbbeacdef84cc41017f4fc9ee5842020107e8dd15d1',
    '8e245b2c23fe9c415320f96c9365ec70ee5dc02a644b584802c5dffc36c5de77',
    'f9287327dd0a200149de201d63e73203d0796dac5a5a3bd72cb97acffa86a91f',
    'db0b0ef2c954051fe76a9b5a2e824164ede12e9407fe896636acc6093622193a',
    '62cae57e2aef9d0625b040701da63784bbaec11b73090e2425691a063d36ded5',
    '91e9e451933baf3488630f57b9f188f848b9f302a25af6b54077584a2d54a9bf')
$$;
revoke all on function private.ca350_refund_snapshot(private.nmi_payment_attempts),
  private.ca350_pinned_original(private.nmi_payment_attempts) from public,anon,authenticated,service_role;

-- The singleton remains consumed even after a decline, review, or process exit.
-- Its deferred FK and the corresponding processing attempt commit together.
create table private.ca350_cent_claim (
  singleton boolean primary key default true check(singleton),
  original_id uuid not null unique references private.nmi_payment_attempts(id),
  refund_id uuid not null unique references private.nmi_payment_attempts(id) deferrable initially deferred,
  actor_id uuid not null references auth.users(id),
  claimed_at timestamptz not null default clock_timestamp(),
  check (original_id<>refund_id)
);
alter table private.ca350_cent_claim enable row level security;
revoke all on private.ca350_cent_claim from public,anon,authenticated,service_role;

-- Enforce the singleton even against an ordinary full-amount reversal claim.
-- This trigger does not rewrite the amount of any existing command.
create function private.ca350_guard_refund()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  original private.nmi_payment_attempts;
begin
  select * into original from private.nmi_payment_attempts where id=new.original_attempt_id;
  if private.ca350_pinned_original(original) is true and (
    new.purpose='refund' and new.status='processing' and new.amount_cents=1
    and new.currency='CAD' and new.provider_mode='sandbox'
    and new.contact_id=original.contact_id and new.membership_cycle=original.membership_cycle
    and new.billing_subscription_id is not distinct from original.billing_subscription_id
    and new.provider_transaction_id is null and new.vault_id is null
    and exists(select from private.ca350_cent_claim c where c.original_id=original.id
      and c.refund_id=new.id and c.actor_id=new.reversal_actor_id)) is not true
  then raise exception 'reversal_not_available' using errcode='42501'; end if;
  return new;
end;
$$;
revoke all on function private.ca350_guard_refund() from public,anon,authenticated,service_role;
-- Sort after link_nmi_billing_refund, which attaches the subscription.
create trigger preview_350_guard_refund before insert on private.nmi_payment_attempts
  for each row when (new.original_attempt_id is not null) execute function private.ca350_guard_refund();

do $verify$
begin
  if (select count(*) from private.nmi_payment_attempts a where private.ca350_pinned_original(a))<>6
    or exists(select from private.nmi_payment_attempts a
      join private.nmi_payment_attempts child on child.original_attempt_id=a.id
      where private.ca350_pinned_original(a))
  then raise exception 'Check all six TEST originals and prior reversal attempts before installation'; end if;
end;
$verify$;

-- Only the protected TEST endpoint holds service credentials. Its Financial
-- actor must also pass the normal subscription and contact checks here.
create function public.preview_350_cent_refund(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a private.nmi_payment_attempts;
  child private.nmi_payment_attempts;
  actor uuid:=(p_data->>'actor_id')::uuid;
  staff_name text;
  context jsonb;
  payer text;
  refund_id uuid;
  net integer;
begin
  if private.billing_test_receipt_enabled() is not true
    or not exists(select from cron.job where jobname='rva-350-managed-due' and not active)
    or exists(select from cron.job where jobname='rva-350-managed-due' and active)
    or p_action is null or p_action not in ('context','claim','receipt')
    or jsonb_typeof(p_data) is distinct from 'object'
    or (p_data-array['actor_id','contact_id','subscription_id','attempt_id','provider_mode','purpose',
       'currency','amount_cents','sandbox_recipients','sale','reason']
       -case when p_action='claim' then array['condition','settleAction'] else array[]::text[] end)<>'{}'::jsonb
    or (p_data @> '{"provider_mode":"sandbox","purpose":"refund","currency":"CAD","amount_cents":1}') is not true
    or (p_action='claim' and (p_data @> '{"condition":"complete","settleAction":true}') is not true)
    or encode(sha256(convert_to(actor::text,'UTF8')),'hex')
       is distinct from '595c105b0553b6bc6951f0b19012fc020448f548ad0b52a86c30a0ee5fd45f65'
    or private.staff_has_permission(actor,'finance.manage') is not true
  then raise exception 'reversal_not_available' using errcode='42501'; end if;

  select nullif(btrim(s.display_name),'') into staff_name
    from public.staff_access s where s.user_id=actor and s.status='active' and s.role='financial'
      and s.onboarding_status='complete';
  if not found then raise exception 'reversal_not_available' using errcode='42501'; end if;

  select * into a from private.nmi_payment_attempts t where t.id=(p_data->>'attempt_id')::uuid
    and t.provider_mode='sandbox' and t.currency='CAD' and t.status='succeeded'
    and t.purpose='membership_start' and t.original_attempt_id is null and t.membership_cycle=1
    and t.amount_cents>1 and t.provider_transaction_id is not null
    and t.contact_id::text=p_data->>'contact_id' and t.billing_subscription_id::text=p_data->>'subscription_id'
    and encode(sha256(convert_to(t.contact_id::text,'UTF8')),'hex')
      ='f3915f7ed62297ebd5c86648278d97c623173d4f4c01a7d2b5e83f8224502ffe'
    and private.ca350_pinned_original(t) and private.ca350_refund_snapshot(t)=p_data->>'sale'
    and private.billing_test_simulated_receipt(t.id) is false
    and private.staff_action_allowed(actor,'finance.manage',t.contact_id);
  if not found then raise exception 'reversal_not_available' using errcode='42501'; end if;

  select n.payer_email into payer from public.membership_subscriptions s
    join private.nmi_billing_schedules n on n.subscription_id=s.id
    join public.contacts c on c.id=s.contact_id and lower(c.email)=n.payer_email
    where s.id=a.billing_subscription_id and s.contact_id=a.contact_id and s.created_by=actor
      and n.initial_transaction_id=a.provider_transaction_id and n.vault_id=a.vault_id
      and encode(sha256(convert_to(n.payer_email,'UTF8')),'hex')
        ='71cf57f8d6ea88433e75e0bc677de92ca8e312b3130fcf559737bd9e19e0e7c0';
  if not found or p_data->'sandbox_recipients' is distinct from jsonb_build_array(payer)
    or not exists(select from private.nmi_payment_ledger l where l.attempt_id=a.id
      and l.provider_transaction_id=a.provider_transaction_id and l.contact_id=a.contact_id
      and l.provider_mode='sandbox' and l.purpose=a.purpose and l.status='succeeded'
      and l.currency='CAD' and l.signed_amount_cents=a.amount_cents and l.amount_cents=a.amount_cents)
    or not exists(select from private.nmi_billing_history h
      join private.payment_invoices i on i.subscription_payment_id=h.id
      where h.attempt_id=a.id and h.subscription_id=a.billing_subscription_id and h.action='payment_succeeded'
        and h.amount_cents=a.amount_cents and h.cycle=a.membership_cycle and i.contact_id=a.contact_id
        and i.total_cents=a.amount_cents and i.paid_at=a.occurred_at and i.currency='CAD' and i.voided_at is null)
    or (select count(*) from private.nmi_webhook_inbox w where w.attempt_id=a.id
      and w.provider_mode='sandbox' and w.operation='sale' and w.outcome='paid'
      and w.provider_transaction_id=a.provider_transaction_id and w.reference=a.reference
      and w.currency='CAD' and w.amount_cents=a.amount_cents)<>1
  then raise exception 'reversal_not_available' using errcode='42501'; end if;

  if p_action='receipt' then
    -- No issue on an outcome alone. A matched #350 HMAC-verified event and
    -- the exact posted refund row are independent requirements. The endpoint
    -- must still read back the same refund through Query before sending.
    select r.* into child from private.ca350_cent_claim c
      join private.nmi_payment_attempts r on r.id=c.refund_id and r.original_attempt_id=c.original_id
      where c.original_id=a.id and c.actor_id=actor and r.reversal_actor_id=actor
        and r.contact_id=a.contact_id and r.billing_subscription_id=a.billing_subscription_id
        and r.membership_cycle=a.membership_cycle and r.provider_mode='sandbox' and r.currency='CAD'
        and r.purpose='refund' and r.status='succeeded' and r.amount_cents=1
        and r.provider_transaction_id<>a.provider_transaction_id;
    if not found or (select count(*) from private.nmi_payment_attempts r where r.original_attempt_id=a.id)<>1
      or not exists(select from private.nmi_billing_history h where h.attempt_id=child.id
        and h.subscription_id=a.billing_subscription_id and h.cycle=a.membership_cycle
        and h.action='refund' and h.amount_cents=1 and h.occurred_at=child.occurred_at)
      or (select count(*) from private.nmi_webhook_inbox w where w.attempt_id=child.id)<>1
      or not exists(select from private.nmi_webhook_inbox w where w.attempt_id=child.id
        and w.provider_mode='sandbox' and w.operation='refund' and w.outcome='refunded'
        and w.provider_transaction_id=child.provider_transaction_id and w.currency='CAD'
        and w.amount_cents=1 and (w.reference is null or w.reference in (a.reference,child.reference)))
    then raise exception 'reversal_not_available' using errcode='42501'; end if;
    select original.signed_amount_cents+refund.signed_amount_cents into net
      from private.nmi_payment_ledger original join private.nmi_payment_ledger refund
        on refund.attempt_id=child.id and refund.contact_id=original.contact_id
      where original.attempt_id=a.id and refund.provider_mode='sandbox' and refund.currency='CAD'
        and refund.status='succeeded' and refund.purpose='refund' and refund.signed_amount_cents=-1
        and refund.provider_transaction_id=child.provider_transaction_id;
    if net is distinct from a.amount_cents-1 then raise exception 'reversal_not_available' using errcode='42501'; end if;
    return jsonb_build_object('job',child.id,'reversalTransactionId',child.provider_transaction_id,
      'original',a.id,'net',net,'postings',1,'matches',1,'status',child.status,'amountCents',1,'operation','refund');
  end if;

  if exists(select from private.ca350_cent_claim)
    or exists(select from private.nmi_payment_attempts o join private.nmi_payment_attempts r on r.original_attempt_id=o.id
      where private.ca350_pinned_original(o))
  then raise exception 'reversal_not_available' using errcode='42501'; end if;
  -- Ordinary Financial permission, staff scope, original lock and simulation checks.
  context:=public.nmi_billing_subscription_command('staff_refund_context',p_data);
  if context->>'payer_email' is distinct from payer or context->>'currency' is distinct from 'CAD'
  then raise exception 'reversal_not_available' using errcode='42501'; end if;
  if p_action='context' then return context||jsonb_build_object('amount_cents',a.amount_cents); end if;

  refund_id:=gen_random_uuid();
  insert into private.ca350_cent_claim(original_id,refund_id,actor_id) values(a.id,refund_id,actor)
    on conflict do nothing;
  if not found then raise exception 'reversal_not_available' using errcode='42501'; end if;
  insert into private.nmi_payment_attempts(id,contact_id,billing_subscription_id,membership_cycle,
    purpose,provider_mode,currency,amount_cents,original_attempt_id,reversal_actor_id,reversal_actor_name,reversal_reason)
    values(refund_id,a.contact_id,a.billing_subscription_id,a.membership_cycle,
      'refund','sandbox','CAD',1,a.id,actor,staff_name,'TEST #350. One approved CAD cent on the settled managed original.')
    returning * into child;
  return to_jsonb(child)||jsonb_build_object('original_transaction_id',a.provider_transaction_id);
end;
$$;
revoke all on function public.preview_350_cent_refund(text,jsonb) from public,anon,authenticated;
grant execute on function public.preview_350_cent_refund(text,jsonb) to service_role;

-- Change only the two calculation sites on the known TEST invoice reader.
-- Refuse schema drift. Keep the existing role restrictions and simulation
-- guard intact. A successful partial credit does not reopen the invoice.
do $projection$
declare
  invoice_oid oid:='private.initial_billing_invoice_snapshot(private.payment_invoices,private.payment_requests)'::regprocedure;
  report_oid oid:=to_regprocedure('private.owner_test_billing_report(date,date,boolean)');
  definition text;
begin
  if (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc where oid=invoice_oid)
      is distinct from '19b9dfcad4a436450ed5ec13addccf4009339b78a904ef6000198a56ee827f09'
  then raise exception 'Unexpected TEST invoice reader'; end if;
  definition:=pg_get_functiondef(invoice_oid);
  definition:=replace(definition,'refunded boolean;', 'refunded boolean;
  partial_cent boolean;');
  definition:=replace(definition,'  return invoice || jsonb_build_object(', $fragment$
  partial_cent:=refunded and exists(
    select from private.ca350_cent_claim c
    join private.nmi_payment_attempts refund on refund.id=c.refund_id and refund.original_attempt_id=c.original_id
    join private.nmi_payment_ledger l on l.attempt_id=refund.id and l.status='succeeded'
      and l.provider_mode='sandbox' and l.currency='CAD' and l.signed_amount_cents=-1
      and l.purpose='refund' and l.provider_transaction_id=refund.provider_transaction_id
    where c.original_id=payment.attempt_id and refund.status='succeeded' and refund.amount_cents=1
      and refund.billing_subscription_id=payment.subscription_id and refund.membership_cycle=payment.cycle);
  return invoice || jsonb_build_object($fragment$);
  definition:=replace(definition,$before$case when refunded then 'refunded' else 'paid' end$before$,
    $after$case when partial_cent then 'partially_refunded' when refunded then 'refunded' else 'paid' end$after$);
  definition:=replace(definition,'case when refunded then 0 else payment.amount_cents end',
    'case when partial_cent then payment.amount_cents-1 when refunded then 0 else payment.amount_cents end');
  execute definition;
  if (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc where oid=invoice_oid)
      is distinct from '1869ca2434a70b90f872d0c2eefe607a1201d492d05261adbbdf7bf5cb4427ef'
  then raise exception 'Incomplete TEST invoice projection'; end if;

  -- Do not provision any report or grant owner access. If the optional TEST
  -- reader exists, reconcile this child to its original paid invoice price.
  if report_oid is not null then
    if (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc where oid=report_oid)
        is distinct from '1d637d4970826aa9d7bc17641599c61ce5f175a2e32a038140139409139ad2a0'
    then raise exception 'Unexpected TEST owner report'; end if;
    definition:=pg_get_functiondef(report_oid);
    definition:=replace(definition,'and original.signed_amount_cents=l.amount_cents',$fragment$
      and (original.signed_amount_cents=l.amount_cents or (
        l.purpose='refund' and l.amount_cents=1 and original.signed_amount_cents>1
        and exists(select from private.ca350_cent_claim claim
          where claim.original_id=original.attempt_id and claim.refund_id=l.attempt_id)))$fragment$);
    definition:=replace(definition,'and paid.total_cents=l.amount_cents',
      'and paid.total_cents=coalesce(original.signed_amount_cents,l.amount_cents)');
    execute definition;
    if (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc where oid=report_oid)
        is distinct from '8b57ed8c6f981daf76dcc58414e1995036b2e3df0ebf898d2a1f067f8627e6a5'
    then raise exception 'Incomplete TEST owner projection'; end if;
  end if;
end;
$projection$;
commit;
