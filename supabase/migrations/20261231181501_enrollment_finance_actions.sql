-- Deliberate, contact-scoped adjustments. Append a revision instead of
-- rewriting a signed snapshot, processor ledger, or earlier payment schedule.
begin;
create table private.enrollment_finance_actions (
  seq bigint generated always as identity primary key,
  nonce uuid not null unique,
  activation_id uuid not null references public.journey_enrollment_activations(id),
  contact_id uuid not null references public.contacts(id),
  actor uuid not null references auth.users(id),
  created_at timestamptz not null default clock_timestamp(),
  action text not null check (action in ('receipt','credit','plan','terms','signature')),
  reason text not null check (length(btrim(reason)) between 1 and 1000),
  payload jsonb not null check (jsonb_typeof(payload)='object'),
  prior jsonb not null,
  evidence_id uuid references private.staff_signature_evidence(id),
  currency text not null,
  delta_cents bigint not null,
  check ((action='signature')=(evidence_id is not null)),
  check ((action in ('credit','receipt'))=(delta_cents<>0))
);
create index enrollment_finance_history on private.enrollment_finance_actions(activation_id,seq desc);
create unique index enrollment_receipt_once on private.enrollment_finance_actions
  (lower(btrim(payload->>'provider')),lower(btrim(payload->>'reference'))) where action='receipt';
alter table private.enrollment_finance_actions enable row level security;
revoke all on private.enrollment_finance_actions from public,anon,authenticated,service_role;

-- References cannot be reused through the dedicated signing receipt form.
-- Serialize both entry points on the same normalized provider and reference.
create function private.claim_finance_reference() returns trigger
language plpgsql security definer set search_path='' as $$
declare provider_key text; reference_key text;
begin
  if tg_table_name='intensive_terminal_receipts' then
    provider_key:=lower(btrim(new.provider)); reference_key:=lower(btrim(new.reference));
  else
    provider_key:=lower(btrim(new.payload->>'provider')); reference_key:=lower(btrim(new.payload->>'reference'));
  end if;
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(provider_key,reference_key)::text,48));
  if exists(select from private.intensive_terminal_receipts where lower(provider)=provider_key and lower(reference)=reference_key)
   or exists(select from private.enrollment_finance_actions where action='receipt'
       and lower(btrim(payload->>'provider'))=provider_key and lower(btrim(payload->>'reference'))=reference_key)
   then raise exception 'terminal_reference_already_recorded' using errcode='23505'; end if;
  return new;
end $$;
create trigger finance_reference before insert on private.enrollment_finance_actions for each row
 when (new.action='receipt') execute function private.claim_finance_reference();
create trigger finance_reference before insert on private.intensive_terminal_receipts for each row
 execute function private.claim_finance_reference();

create function private.require_enrollment_finance(p_contact uuid) returns void
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not exists(select from public.staff_access s where s.user_id=auth.uid()
    and s.status='active' and s.onboarding_status='complete' and s.role in ('owner','admin')
    and private.staff_has_permission(s.user_id,'finance.manage')
    and private.staff_can_access_contact(s.user_id,p_contact)
    and private.staff_action_allowed(s.user_id,'finance.manage',p_contact))
    then raise exception 'Finance owner or administrator and contact access required' using errcode='42501'; end if;
end $$;

-- Recompute credit from settled processor entries plus the signed, immutable
-- adjustment journal. An adjustment is never a provider charge or refund.
create function private.enrollment_finance_projection(a public.journey_enrollment_activations)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  revised jsonb; contract bigint; native bigint; net bigint; manual bigint; code text; ccy text;
  due bigint; version bigint; plan jsonb; installment jsonb; remaining bigint; applied bigint;
  outstanding jsonb:='[]'; baseline bigint; offsite jsonb;
begin
  select payload into revised from private.enrollment_finance_actions where activation_id=a.id and action='terms'
    order by seq desc limit 1;
  select payload->'schedule',seq into plan,version from private.enrollment_finance_actions
    where activation_id=a.id and action in ('plan','terms') order by seq desc limit 1;
  select coalesce(sum(delta_cents),0) into manual from private.enrollment_finance_actions where activation_id=a.id;
  if to_regprocedure('private.external_enrollment_terms(public.journey_enrollment_activations)') is not null then
    execute 'select private.external_enrollment_terms($1)' into offsite using a;
  end if;
  code:=coalesce(revised->>'program_code',a.program_code);
  ccy:=coalesce(nullif(a.currency,''),case a.market_code when 'US' then 'USD' when 'CA' then 'CAD' when 'GB' then 'GBP' end,
    (select currency from private.enrollment_finance_actions where activation_id=a.id order by seq limit 1));
  contract:=coalesce((revised->>'total_cents')::bigint,(offsite->>'total_cents')::bigint,
      nullif(a.minimum_contract_amount_cents,0),a.amount_cents,0);
  native:=coalesce((offsite->>'paid_cents')::bigint,private.enrollment_initial_net_paid(a),0);
  if native=0 and a.payment_status='paid' and private.enrollment_payment_satisfied(a) then
    native:=coalesce(a.amount_cents,0);
  end if;
  net:=native+manual;
  due:=case when 'total-wellness-12' in (a.program_code,code) then least(1000000,contract)
    when revised is not null then contract
    else coalesce((offsite->>'threshold_cents')::bigint,a.amount_cents,contract) end;
  if plan is not null then
    select (prior->>'credited_cents')::bigint into baseline from private.enrollment_finance_actions where seq=version;
    applied:=greatest(net-baseline,0);
    for installment in select value from jsonb_array_elements(plan) loop
      remaining:=(installment->>'amount_cents')::bigint;
      if remaining>applied then
        outstanding:=outstanding||jsonb_build_array(installment||jsonb_build_object('amount_cents',remaining-applied));
      end if;
      applied:=greatest(applied-remaining,0);
    end loop;
  end if;
  return jsonb_build_object('activation_id',a.id,'program_code',code,
    'program_name',coalesce((select name from public.program_catalog where program_code=code),a.program_name),
    'currency',ccy,'total_cents',contract,'credited_cents',net,'balance_cents',contract-net,
    'native_cents',native,'credit_adjustments_cents',manual,'schedule',outstanding,'initial_due_cents',due,
    'signing_credit_cents',case when 'total-wellness-12' in (a.program_code,code) then least(greatest(net,0),1000000) else 0 end,
    'signing_payment_state',case when net>=contract and contract>0 then 'paid' when net>0 then 'partially_paid' end,
    'payment_satisfied',case when (contract<=0 or due<=0) then private.enrollment_payment_satisfied(a)
      else net>=due end,
    'access_status',a.access_status,'agreement_status',case when private.staff_signature_satisfied(a.id)
      then 'signed' else a.agreement_status end);
end $$;

-- Keep automated eligibility and family controls intact. Staff evidence and
-- credits affect only the specific adult enrollment with a recorded action.
alter function private.enrollment_gates_complete(public.journey_enrollment_activations) rename to gates_before_finance;
create function private.enrollment_gates_complete(a public.journey_enrollment_activations)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare snapshot jsonb; family boolean;
begin
  if not exists(select from private.enrollment_finance_actions where activation_id=a.id and contact_id=a.contact_id)
    then return private.gates_before_finance(a); end if;
  if to_regclass('private.family_members') is not null then
    execute 'select exists(select from private.family_members where contact_id=$1)' into family using a.contact_id;
    if family then return private.gates_before_finance(a); end if;
  end if;
  -- A still-unclaimed account can become ready. Never activate a different
  -- identity on the strength of an otherwise valid staff entry.
  if not exists(select from public.client_access ca
      join public.client_memberships m on m.id=ca.membership_id and m.primary_contact_id=ca.contact_id
      where m.activation_id=a.id and ca.contact_id=a.contact_id and (ca.needs_onboarding_claim or
        exists(select from public.profiles p join auth.users u on u.id=p.user_id
          where p.contact_id=ca.contact_id and p.user_id=ca.user_id and u.email_confirmed_at is not null)))
    then return false; end if;
  snapshot:=private.enrollment_finance_projection(a);
  return coalesce((snapshot->>'payment_satisfied')::boolean,false)
    and (private.staff_signature_satisfied(a.id) or private.gates_before_finance(a));
end $$;

create function private.enrollment_finance_context(p_contact_id uuid,p_activation_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform private.require_enrollment_finance(p_contact_id);
  select jsonb_build_object('enrollments',coalesce(jsonb_agg(
    private.enrollment_finance_projection(a)||jsonb_build_object(
     'agreements',coalesce((select jsonb_agg(jsonb_build_object('agreement_id',g.id,'name',t.name,
       'status',g.status,'version',g.template_version) order by g.created_at desc,g.id)
       from public.client_agreements g join public.agreement_templates t on t.id=g.agreement_template_id
       where g.activation_id=a.id and g.contact_id=p_contact_id),'[]'),
     'history',coalesce((select jsonb_agg(jsonb_build_object('action',e.action,'reason',e.reason,
       'actor',e.actor,'actor_name',s.display_name,'created_at',e.created_at,'amount_cents',e.delta_cents,
       'details',e.payload,'evidence_id',e.evidence_id) order by e.seq desc)
       from private.enrollment_finance_actions e left join public.staff_access s on s.user_id=e.actor
       where e.activation_id=a.id and e.contact_id=p_contact_id),'[]'))
     order by a.created_at desc,a.id desc),'[]'),
     'programs',coalesce((select jsonb_agg(jsonb_build_object('program_code',p.program_code,'name',p.name)
      order by p.name,p.program_code) from public.program_catalog p where p.active),'[]'))
    into result from public.journey_enrollment_activations a where a.contact_id=p_contact_id
     and (p_activation_id is null or a.id=p_activation_id);
  return result;
end $$;

create function private.record_enrollment_finance_action(p_contact_id uuid,p_activation_id uuid,p_action text,
  p_reason text,p_payload jsonb,p_nonce uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a public.journey_enrollment_activations; actor_id uuid:=auth.uid();
  retry private.enrollment_finance_actions; snapshot jsonb; ccy text; amount bigint:=0;
  fx numeric; item jsonb; prior_day date; outstanding bigint; schedule_sum bigint:=0;
  evidence uuid; revision bigint; target text; contract bigint; collected date;
begin
  perform private.require_enrollment_finance(p_contact_id);
  p_reason:=btrim(p_reason);
  if p_nonce is null or p_action is null or p_action not in ('receipt','credit','plan','terms','signature')
    or coalesce(length(p_reason),0) not between 1 and 1000 or p_reason !~ '[^[:space:]]'
    or jsonb_typeof(p_payload) is distinct from 'object' or pg_column_size(p_payload)>65536
    then raise exception 'Select an action and give the reason for this enrollment change.' using errcode='22023'; end if;
  perform 1 from public.contacts where id=p_contact_id for update;
  select * into a from public.journey_enrollment_activations where id=p_activation_id and contact_id=p_contact_id for update;
  if not found then raise exception 'Enrollment not available for this contact' using errcode='42501'; end if;
  select * into retry from private.enrollment_finance_actions where nonce=p_nonce;
  if found then
    if (retry.actor,retry.activation_id,retry.action,retry.payload,retry.reason)
        is distinct from (actor_id,a.id,p_action,p_payload,p_reason)
      then raise exception 'Action reference already used' using errcode='23505'; end if;
    return private.enrollment_finance_context(p_contact_id);
  end if;
  select count(*) into revision from private.enrollment_finance_actions where activation_id=a.id;
  if p_payload?'expected_revision' and (p_payload->>'expected_revision')::bigint is distinct from revision
    then raise exception 'Enrollment changed. Review the updated balance.' using errcode='40001'; end if;
  snapshot:=private.enrollment_finance_projection(a);
  ccy:=coalesce(snapshot->>'currency',p_payload->>'enrollment_currency');
  if p_payload?'enrollment_currency' and p_payload->>'enrollment_currency' is distinct from ccy then
    raise exception 'The original enrollment currency cannot be changed' using errcode='22023'; end if;
  contract:=(snapshot->>'total_cents')::bigint;
  if ccy is null or ccy not in ('CAD','USD','GBP') then
    raise exception 'Enrollment currency needs review' using errcode='22023'; end if;
  if p_action='receipt' then
    if p_payload->>'method' is null or p_payload->>'method' not in ('terminal','cash','check','square','other')
       or coalesce(length(btrim(p_payload->>'reference')),0) not between 1 and 120
       or coalesce(length(btrim(p_payload->>'provider')),0) not between 1 and 80
       or (p_payload->>'provider')||(p_payload->>'reference') ~ '[[:cntrl:]]'
       or p_payload->>'currency' is null or p_payload->>'currency' not in ('CAD','USD','GBP')
       or coalesce(p_payload->>'collected_on','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or coalesce(p_payload->>'amount_cents','') !~ '^[1-9][0-9]{0,9}$'
       or coalesce(p_payload->>'fx_rate','') !~ '^[0-9]{1,4}([.][0-9]{1,6})?$'
       then raise exception 'Enter the payment method, reference, provider, date, currency, amount and rate' using errcode='22023'; end if;
    collected:=(p_payload->>'collected_on')::date;
    fx:=(p_payload->>'fx_rate')::numeric;
    if collected>(clock_timestamp() at time zone 'America/Toronto')::date or fx<=0 or fx>2000
       or (p_payload->>'currency'=ccy and fx<>1) then
      raise exception 'Check the receipt date and conversion rate' using errcode='22023'; end if;
    amount:=round((p_payload->>'amount_cents')::numeric/fx);
    if amount not between 1 and 2000000000 then raise exception 'Check the receipt amount' using errcode='22023'; end if;
  elsif p_action='credit' then
    if coalesce(p_payload->>'amount_cents','') !~ '^-?[1-9][0-9]{0,9}$'
      then raise exception 'Enter a nonzero credit adjustment' using errcode='22023'; end if;
    amount:=(p_payload->>'amount_cents')::bigint;
    if abs(amount)>2000000000 or amount+(snapshot->>'credited_cents')::bigint<0
      then raise exception 'Credit adjustment exceeds the amount recorded' using errcode='22023'; end if;
  elsif p_action in ('terms','plan') then
    if p_action='terms' then
      target:=p_payload->>'program_code';
      if coalesce(p_payload->>'total_cents','') !~ '^[1-9][0-9]{0,9}$'
        or not exists(select from public.program_catalog where program_code=target and (active or program_code=a.program_code))
        then raise exception 'Choose a program and its revised price' using errcode='22023'; end if;
      contract:=(p_payload->>'total_cents')::bigint;
    end if;
    outstanding:=greatest(0,contract-(snapshot->>'credited_cents')::bigint);
    if contract not between 1 and 2000000000 or jsonb_typeof(p_payload->'schedule') is distinct from 'array'
      or jsonb_array_length(p_payload->'schedule')>120
      then raise exception 'Check the price and installment count' using errcode='22023'; end if;
    for item in select value from jsonb_array_elements(p_payload->'schedule') loop
      if coalesce(item->>'amount_cents','') !~ '^[1-9][0-9]{0,9}$'
        or coalesce(item->>'due_on','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (item->>'due_on')::date<prior_day
        then raise exception 'Enter positive amounts and ordered installment dates' using errcode='22023'; end if;
      schedule_sum:=schedule_sum+(item->>'amount_cents')::bigint;
      prior_day:=(item->>'due_on')::date;
    end loop;
    if schedule_sum<>outstanding then raise exception 'The payment schedule must total the outstanding amount'
       using errcode='22023'; end if;
  else
    evidence:=private.record_staff_signature(a.id,actor_id,p_payload-'expected_revision'-'enrollment_currency',p_reason,p_nonce);
  end if;
  insert into private.enrollment_finance_actions(activation_id,contact_id,actor,nonce,action,reason,payload,prior,
    evidence_id,currency,delta_cents)
    values(a.id,p_contact_id,actor_id,p_nonce,p_action,p_reason,p_payload,snapshot,evidence,ccy,amount);
  if p_action='terms' then
    -- Apply the service program and revised price to the membership. Keep the original
    -- activation terms and its contract frozen for financial and legal reconciliation.
    update public.client_memberships set program_code=target,amount_cents=contract,
      plan_code=case when program_code=target then plan_code end,
      plan_price_id=case when program_code=target then plan_price_id end,updated_at=clock_timestamp()
      where activation_id=a.id and primary_contact_id=a.contact_id;
  end if;
  perform private.refresh_client_lifecycle(a.id);
  return private.enrollment_finance_context(p_contact_id);
end $$;

create function public.enrollment_finance_context(p_contact_id uuid,p_activation_id uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
 select private.enrollment_finance_context(p_contact_id,p_activation_id)
$$;
create function public.record_enrollment_finance_action(p_contact_id uuid,p_activation_id uuid,p_action text,
  p_reason text,p_payload jsonb,p_nonce uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select private.record_enrollment_finance_action(p_contact_id,p_activation_id,p_action,p_reason,p_payload,p_nonce)
$$;

-- Stale automated signing requests cannot collect again after an owner has
-- recorded funds or changed the obligation. Never turn a staff credit into a sale.
alter function private.intensive_binding(public.journey_enrollment_activations) rename to binding_before_finance;
create function private.intensive_binding(a public.journey_enrollment_activations)
returns public.client_agreements language plpgsql security definer set search_path='' as $$
begin
  if exists(select from private.enrollment_finance_actions where activation_id=a.id and action in ('plan','terms'))
    or (select coalesce(sum(delta_cents),0) from private.enrollment_finance_actions where activation_id=a.id)<>0
    then raise exception 'plan_not_available'; end if;
  return private.binding_before_finance(a);
end $$;

alter function private.production_client_enrollment_state(uuid) rename to state_before_finance;
revoke all on function private.state_before_finance(uuid) from public,anon,authenticated,service_role;
create function private.production_client_enrollment_state(p_contact_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare old_state jsonb; snapshot jsonb; a public.journey_enrollment_activations;
begin
  old_state:=private.state_before_finance(p_contact_id);
  if not exists(select from private.enrollment_finance_actions where activation_id=(old_state->>'activation_id')::uuid
     and contact_id=p_contact_id) then return old_state; end if;
  select * into strict a from public.journey_enrollment_activations where id=(old_state->>'activation_id')::uuid
    and contact_id=p_contact_id;
  snapshot:=private.enrollment_finance_projection(a);
  return old_state||snapshot||jsonb_build_object('amount_cents',snapshot->'total_cents',
    'staff_finance_review',exists(select from private.enrollment_finance_actions
        where activation_id=a.id and action in ('credit','receipt','terms','plan')),
    'terms_locked',true,'signed_terms',jsonb_build_object(
      'program_code',a.program_code,'amount_cents',a.amount_cents,'agreement_status',a.agreement_status));
end $$;
revoke all on function private.claim_finance_reference(),private.require_enrollment_finance(uuid),
 private.enrollment_finance_projection(public.journey_enrollment_activations),
 private.gates_before_finance(public.journey_enrollment_activations),
 private.enrollment_gates_complete(public.journey_enrollment_activations),
 private.binding_before_finance(public.journey_enrollment_activations),
 private.intensive_binding(public.journey_enrollment_activations)
 from public,anon,authenticated,service_role;
revoke all on function private.production_client_enrollment_state(uuid),
 private.enrollment_finance_context(uuid,uuid),public.enrollment_finance_context(uuid,uuid),
 private.record_enrollment_finance_action(uuid,uuid,text,text,jsonb,uuid),
 public.record_enrollment_finance_action(uuid,uuid,text,text,jsonb,uuid)
 from public,anon,service_role;
grant execute on function private.production_client_enrollment_state(uuid),
 private.enrollment_finance_context(uuid,uuid),public.enrollment_finance_context(uuid,uuid),
 private.record_enrollment_finance_action(uuid,uuid,text,text,jsonb,uuid),
 public.record_enrollment_finance_action(uuid,uuid,text,text,jsonb,uuid) to authenticated;

-- An old product link can still carry the original total after the owner
-- records a receipt or revises terms. Serialize checkout with finance writes.
-- Leave provider outcome and refund ingestion independent of this check.
alter function public.nmi_checkout_command(text,jsonb) rename to checkout_before_finance;
alter function public.checkout_before_finance(text,jsonb) set schema private;
revoke all on function private.checkout_before_finance(text,jsonb) from public,anon,authenticated,service_role;
create function public.nmi_checkout_command(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare activation uuid;
begin
  if p_action in ('context','claim') then
    select a.id into activation from private.payment_requests q
      join public.journey_enrollment_activations a on a.id=q.activation_id
      where q.token_hash=p_data->>'token_hash' for update of a;
    if activation is not null and exists(
      select from private.enrollment_finance_actions where activation_id=activation
      group by activation_id having bool_or(action in ('plan','terms')) or sum(delta_cents)<>0
    ) then raise exception 'plan_not_available'; end if;
  end if;
  return private.checkout_before_finance(p_action,p_data);
end $$;
revoke all on function public.nmi_checkout_command(text,jsonb) from public,anon,authenticated;
grant execute on function public.nmi_checkout_command(text,jsonb) to service_role;
commit;
