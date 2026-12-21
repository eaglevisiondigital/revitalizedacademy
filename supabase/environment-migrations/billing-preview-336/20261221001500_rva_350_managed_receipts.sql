-- Apply only on the independently verified non-default TEST project for #350.
-- A managed invoice is already paid. Keep it non-payable and never create a
-- payment request or enqueue anything in the external email delivery outbox.
begin;
set local lock_timeout = '4s';
do $guard$
begin
  if (current_setting('app.settings.project_ref',true) is not null
      and current_setting('app.settings.project_ref',true)<>'nqijwrtgnivvkocwqkmh')
    or not exists(select from public.app_runtime_config where config_key='deployment_environment'
      and active and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
    or not exists(select from public.app_runtime_config where config_key='client_onboarding' and active
      and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
    or not exists(select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
    or not exists(select from supabase_migrations.schema_migrations
      where name='preview_20261220223200_rva_350_active_plan_change')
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

create table private.billing_test_subscription_receipts (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null unique references private.payment_invoices(id),
  attempt_id uuid not null unique references private.nmi_payment_attempts(id),
  payer_fingerprint bytea not null check (octet_length(payer_fingerprint)=32),
  created_at timestamptz not null default clock_timestamp(),
  claim uuid,
  claimed_at timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 5),
  captured_at timestamptz,
  captured_subject text,
  captured_text text,
  check (claim is null or claimed_at is not null),
  check (captured_at is null or (claim is null and claimed_at is not null)),
  check ((captured_at is null)=(captured_subject is null) and (captured_at is null)=(captured_text is null))
);
alter table private.billing_test_subscription_receipts enable row level security;
revoke all on private.billing_test_subscription_receipts from public,anon,authenticated,service_role;
create index billing_test_pending_receipts on private.billing_test_subscription_receipts(created_at,id)
  where captured_at is null and attempts<5;

create function private.billing_test_receipt_enabled()
returns boolean language sql stable set search_path='' as $$
  select (current_setting('app.settings.project_ref',true) is null
          or current_setting('app.settings.project_ref',true)='nqijwrtgnivvkocwqkmh')
    and exists(select from public.app_runtime_config where config_key='deployment_environment'
      and active and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
    and exists(select from public.app_runtime_config where config_key='client_onboarding' and active
      and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
    and exists(select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
$$;
revoke all on function private.billing_test_receipt_enabled() from public,anon,authenticated,service_role;

-- Called inside issue_subscription_invoice. The ledger projection is another
-- AFTER trigger on the attempt, so check the ledger at claim time. Only a
-- newly issued invoice for this schedule's actual card attempt can queue.
create function private.queue_billing_test_subscription_receipt()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  job uuid := gen_random_uuid();
begin
  if not private.billing_test_receipt_enabled() then return new; end if;
  insert into private.billing_test_subscription_receipts(id,invoice_id,attempt_id,payer_fingerprint)
  select job,new.id,a.id,sha256(convert_to(job::text||':'||n.payer_email,'UTF8'))
    from private.nmi_billing_history h
    join private.nmi_payment_attempts a on a.id=h.attempt_id and a.billing_subscription_id=h.subscription_id
    join private.nmi_billing_schedules n on n.subscription_id=h.subscription_id and n.current_attempt_id=a.id
    join public.membership_subscriptions s on s.id=h.subscription_id and s.contact_id=a.contact_id
    join public.contacts c on c.id=s.contact_id and lower(c.email)=n.payer_email
   where h.id=new.subscription_payment_id and h.action='payment_succeeded'
     and a.status='succeeded' and a.provider_mode='sandbox' and a.currency='CAD'
     and a.purpose in ('membership_start','membership_renewal') and a.original_attempt_id is null
     and a.contact_id=new.contact_id and a.membership_cycle=h.cycle and n.cycle=h.cycle
     and a.amount_cents=new.total_cents and h.amount_cents=new.total_cents and n.amount_cents=new.total_cents
     and h.occurred_at=new.paid_at and a.occurred_at=new.paid_at
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function private.queue_billing_test_subscription_receipt() from public,anon,authenticated,service_role;
create trigger queue_billing_test_subscription_receipt after insert on private.payment_invoices
  for each row when (new.subscription_payment_id is not null and new.paid_at is not null
    and new.payment_request_id is null and new.currency='CAD' and new.country='CA')
  execute function private.queue_billing_test_subscription_receipt();

-- Re-evaluate at both claim and acknowledgement. A later cycle may have
-- different terms, so use the paid invoice snapshot. Never redirect pending
-- receipts to a new email, even when both addresses are allowed in TEST.
create view private.eligible_billing_test_subscription_receipts with (security_invoker=true) as
  select q.id,n.payer_email,i.description,i.total_cents as amount_cents,h.cycle,
    case when h.cycle=1 then 'TEST · Membership payment receipt'
         else 'TEST · Membership renewal receipt' end as expected_subject,
    'ReVitalized Academy' || chr(10) || 'TEST receipt · No live funds were collected.' || chr(10) || chr(10)
      || 'Membership payment · Cycle ' || h.cycle::text || chr(10) || 'Payment received: '
      || (i.total_cents/100)::text || '.' || lpad((i.total_cents%100)::text,2,'0') || ' CAD' as expected_text
  from private.billing_test_subscription_receipts q
  join private.payment_invoices i on i.id=q.invoice_id
  join private.nmi_billing_history h on h.id=i.subscription_payment_id and h.attempt_id=q.attempt_id
  join private.nmi_billing_schedules n on n.subscription_id=h.subscription_id
  join public.membership_subscriptions s on s.id=h.subscription_id and s.contact_id=i.contact_id
  join public.contacts c on c.id=s.contact_id and lower(c.email)=n.payer_email
  join private.nmi_payment_attempts a on a.id=h.attempt_id and a.billing_subscription_id=h.subscription_id
  join private.nmi_payment_ledger l on l.attempt_id=a.id and l.contact_id=a.contact_id
  where q.captured_at is null
    and q.payer_fingerprint=sha256(convert_to(q.id::text||':'||n.payer_email,'UTF8'))
    and i.payment_request_id is null and i.currency='CAD' and i.country='CA' and i.voided_at is null
    and h.action='payment_succeeded' and h.occurred_at=i.paid_at and h.amount_cents=i.total_cents
    and a.status='succeeded' and a.provider_mode='sandbox' and a.currency='CAD'
    and a.purpose in ('membership_start','membership_renewal') and a.original_attempt_id is null
    and a.contact_id=i.contact_id and a.membership_cycle=h.cycle and a.amount_cents=i.total_cents
    and a.occurred_at=i.paid_at and l.provider_transaction_id=a.provider_transaction_id
    and l.status='succeeded' and l.signed_amount_cents=i.total_cents and l.purpose=a.purpose
    and l.provider_mode='sandbox' and l.currency='CAD'
    and not exists(select from private.nmi_payment_attempts r
      where r.original_attempt_id=a.id and r.status in ('processing','review','succeeded'))
    and not exists(select from private.nmi_webhook_inbox w
      where w.provider_mode='sandbox' and w.currency='CAD' and w.operation in ('void','refund')
        and w.outcome<>'failed' and (w.reference=a.reference or w.provider_transaction_id=a.provider_transaction_id));
revoke all on private.eligible_billing_test_subscription_receipts from public,anon,authenticated,service_role;

-- Only the preview server supplies the sandbox allowlist. No browser-supplied
-- contact, invoice, monetary value, address or approval enters this command.
create function public.billing_test_subscription_receipt(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  result jsonb;
  stamp timestamptz := clock_timestamp();
begin
  if p_data->>'provider_mode' is distinct from 'sandbox' or not private.billing_test_receipt_enabled()
    then raise exception 'payments_unavailable'; end if;
  if p_action='webhook_kind' then
    -- Classify a verified, matched event using its persisted attempt, never
    -- a caller's claim about the receipt type or payment status.
    if p_data-array['provider_mode','event_id']<>'{}'::jsonb
      or jsonb_typeof(p_data->'event_id') is distinct from 'string'
      or p_data->>'event_id' !~ '^[A-Za-z0-9_-]{1,100}$'
      then raise exception 'invalid_request'; end if;
    select jsonb_build_object('kind',case
        when a.billing_subscription_id is not null and a.purpose in ('membership_start','membership_renewal')
          then 'managed'
        when a.purpose='sale' and exists(select from private.payment_invoices i where i.payment_request_id=a.payment_request_id)
          then 'invoice'
        else 'none' end)
      into result from private.nmi_webhook_inbox w
      join private.nmi_payment_attempts a on a.id=w.attempt_id
      where w.event_id=p_data->>'event_id' and w.provider_mode='sandbox'
        and w.operation='sale' and w.outcome='paid' and w.currency='CAD'
        and a.status='succeeded' and a.original_attempt_id is null
        and a.currency=w.currency and a.provider_mode=w.provider_mode
        and a.amount_cents=w.amount_cents and a.provider_transaction_id=w.provider_transaction_id;
    return coalesce(result,'{"kind":"none"}'::jsonb);
  elsif p_action='claim' then
    if p_data-array['provider_mode','recipients']<>'{}'::jsonb
      or jsonb_typeof(p_data->'recipients') is distinct from 'array'
      then raise exception 'invalid_request'; end if;
    if exists(select from jsonb_array_elements(p_data->'recipients') r(value)
      where jsonb_typeof(r.value)<>'string' or (r.value#>>'{}')<>lower(r.value#>>'{}')
        or (r.value#>>'{}') !~ '^[^@[:space:]*]+@[^@[:space:]*]+$')
      then raise exception 'invalid_request'; end if;
    with picked as (
      select q.id,e.payer_email,e.description,e.amount_cents,e.cycle
      from private.billing_test_subscription_receipts q
      join private.eligible_billing_test_subscription_receipts e on e.id=q.id
      where q.captured_at is null and q.created_at>stamp-interval '23 hours'
        and q.attempts<5 and (q.claimed_at is null or q.claimed_at<=stamp-interval '5 minutes')
        and (p_data->'recipients') ? e.payer_email
      order by q.created_at,q.id limit 1 for update of q skip locked
    )
    update private.billing_test_subscription_receipts q
      set claim=gen_random_uuid(),claimed_at=stamp,attempts=q.attempts+1
      from picked p where q.id=p.id
      returning jsonb_build_object('id',q.id,'claim',q.claim,'amount_cents',p.amount_cents,
        'payer_email',p.payer_email,'description',p.description,'cycle',p.cycle,'currency','CAD') into result;
    return coalesce(result,'null'::jsonb);
  elsif p_action='done' then
    if jsonb_typeof(p_data->'captured') is distinct from 'boolean'
      or jsonb_typeof(p_data->'id') is distinct from 'string'
      or jsonb_typeof(p_data->'claim') is distinct from 'string'
      then raise exception 'invalid_request'; end if;
    if p_data->'captured'='true'::jsonb then
      if p_data-array['provider_mode','id','claim','captured','subject','text']<>'{}'::jsonb
        or jsonb_typeof(p_data->'subject') is distinct from 'string'
        or jsonb_typeof(p_data->'text') is distinct from 'string'
        then raise exception 'invalid_request'; end if;
    elsif p_data-array['provider_mode','id','claim','captured']<>'{}'::jsonb then
      raise exception 'invalid_request';
    end if;
    -- Failure releases this lease, retaining claimed_at for the retry delay.
    -- A stale callback can neither complete nor release another worker's job.
    -- Accept only an exact copy of the expected envelope contents. Persist
    -- the canonical projection, never arbitrary text or recipient details.
    update private.billing_test_subscription_receipts q
      set captured_at=case when p_data->'captured'='true'::jsonb then stamp end,claim=null,
          captured_subject=case when p_data->'captured'='true'::jsonb then e.expected_subject end,
          captured_text=case when p_data->'captured'='true'::jsonb then e.expected_text end
      from private.eligible_billing_test_subscription_receipts e
      where q.id=(p_data->>'id')::uuid and q.claim=(p_data->>'claim')::uuid
        and q.captured_at is null and q.claimed_at>stamp-interval '5 minutes'
        and q.created_at>stamp-interval '23 hours' and e.id=q.id
        and (p_data->'captured'='false'::jsonb or
          (p_data->'subject'=to_jsonb(e.expected_subject) and p_data->'text'=to_jsonb(e.expected_text)));
    return jsonb_build_object('accepted',found);
  end if;
  raise exception 'invalid_request';
exception when invalid_text_representation then raise exception 'invalid_request';
end;
$$;
revoke all on function public.billing_test_subscription_receipt(text,jsonb) from public,anon,authenticated;
grant execute on function public.billing_test_subscription_receipt(text,jsonb) to service_role;
commit;
