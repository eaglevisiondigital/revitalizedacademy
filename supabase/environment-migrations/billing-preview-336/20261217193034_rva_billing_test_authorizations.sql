-- Only the non-default #336/#350 TEST branch. A hold never flows through
-- the sale ledger, invoice projection, enrollment or entitlement triggers.
begin;
do $guard$
begin
  if not exists (select from public.app_runtime_config where config_key='deployment_environment'
      and active and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
     or not exists (select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
     or not exists (select from pg_constraint where conname='preview_attempt_mode'
       and conrelid='private.nmi_payment_attempts'::regclass and convalidated)
     or to_regprocedure('public.my_transaction_invoices()') is null
  then raise exception 'Isolated billing review required'; end if;
end;
$guard$;

create table private.billing_test_holds (
  id uuid primary key default gen_random_uuid(),
  nonce uuid not null unique,
  contact_id uuid not null references public.contacts(id),
  actor_id uuid not null,
  amount_cents integer not null default 100 check(amount_cents=100),
  currency text not null default 'CAD' check(currency='CAD'),
  provider_mode text not null default 'sandbox' check(provider_mode='sandbox'),
  status text not null default 'placing' check(status in
    ('placing','held','declined','hold_review','releasing','released','release_review')),
  auth_transaction_id text unique check(auth_transaction_id ~ '^[0-9]{1,40}$' and auth_transaction_id ~ '[1-9]'),
  created_at timestamptz not null default clock_timestamp(),
  auth_recorded_at timestamptz,
  release_claimed_at timestamptz,
  release_recorded_at timestamptz,
  check(status in ('placing','declined','hold_review') or auth_transaction_id is not null),
  check(status <> 'released' or release_recorded_at is not null)
);
create unique index billing_one_open_test_hold on private.billing_test_holds(contact_id)
  where status not in ('released','declined');
create index billing_test_hold_history on private.billing_test_holds(contact_id,created_at desc);

-- Only verified, successful events. They may beat the synchronous response.
-- They corroborate, but never authorize, a transition or another submission.
create table private.billing_test_hold_events (
  event_id text primary key check(event_id ~ '^[A-Za-z0-9_-]{1,100}$'),
  hold_id uuid not null references private.billing_test_holds(id),
  operation text not null check(operation in ('auth','void')),
  transaction_id text not null check(transaction_id ~ '^[0-9]{1,40}$' and transaction_id ~ '[1-9]'),
  received_at timestamptz not null default clock_timestamp()
);
create index billing_test_hold_events_hold on private.billing_test_hold_events(hold_id);
alter table private.billing_test_holds enable row level security;
alter table private.billing_test_hold_events enable row level security;
revoke all on private.billing_test_holds,private.billing_test_hold_events from public,anon,authenticated,service_role;

create function private.billing_test_hold_command(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := (p_data->>'actor_id')::uuid;
  person uuid := (p_data->>'contact_id')::uuid;
  target uuid := (p_data->>'hold_id')::uuid;
  tx text := p_data->>'transaction_id';
  op text := p_data->>'operation';
  outcome text := p_data->>'status';
  h private.billing_test_holds;
begin
  if p_data->>'provider_mode' is distinct from 'sandbox'
    or not exists(select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
    or not exists(select from public.app_runtime_config where config_key='deployment_environment'
      and active and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
  then raise exception 'payments_unavailable'; end if;

  if p_action='event' then
    if p_data->>'currency' is distinct from 'CAD' or p_data->'amount_cents' is distinct from '100'::jsonb
      or outcome is distinct from 'success' or op is null or op not in ('auth','void')
    then raise exception 'invalid_webhook'; end if;
    select * into h from private.billing_test_holds where
      (id=target or (target is null and auth_transaction_id=tx))
      and (auth_transaction_id is null or auth_transaction_id=tx)
      and (op='auth' or release_claimed_at is not null) for update;
    if not found then return jsonb_build_object('matched',false); end if;
    insert into private.billing_test_hold_events(event_id,hold_id,operation,transaction_id)
      values(p_data->>'event_id',h.id,op,tx) on conflict(event_id) do nothing;
    if not exists(select from private.billing_test_hold_events e where e.event_id=p_data->>'event_id'
      and e.hold_id=h.id and e.operation=op and e.transaction_id=tx)
    then raise exception 'invalid_webhook'; end if;
    return jsonb_build_object('matched',true);
  end if;

  if actor is null or person is null
     or private.staff_has_permission(actor,'finance.view') is not true
     or private.staff_action_allowed(actor,'finance.manage',person) is not true
     or jsonb_typeof(p_data->'sandbox_recipients') is distinct from 'array'
     or not exists(select from public.contacts c where c.id=person
       and (p_data->'sandbox_recipients') ? lower(trim(c.email)))
  then raise exception 'request_not_available' using errcode='42501'; end if;

  if p_action='place' then
    -- Unique nonce prevents replay, including after release. The partial
    -- index serializes two tabs with different nonces for the same payer.
    insert into private.billing_test_holds(nonce,actor_id,contact_id)
      values((p_data->>'nonce')::uuid,actor,person) returning * into h;
  elsif p_action='release' then
    update private.billing_test_holds set status='releasing',release_claimed_at=clock_timestamp()
      where id=target and actor_id=actor and contact_id=person and status='held'
        and release_claimed_at is null and created_at>now()-interval '24 hours'
      returning * into h;
    if not found then raise exception 'reversal_not_available'; end if;
  elsif p_action='record' then
    -- On a timeout or ambiguous response the operation stays locked for review.
    update private.billing_test_holds set status=outcome,
      auth_transaction_id=case when op='auth' then tx else auth_transaction_id end,
      auth_recorded_at=case when op='auth' then clock_timestamp() else auth_recorded_at end,
      release_recorded_at=case when op='void' then clock_timestamp() end
      where id=target and actor_id=actor and contact_id=person and (
        (op='auth' and status='placing' and outcome in ('held','declined','hold_review'))
        or (op='void' and status='releasing' and tx=auth_transaction_id and outcome in ('released','release_review')))
      returning * into h;
    if not found then raise exception 'invalid_request'; end if;
  elsif p_action='status' then
    select * into h from private.billing_test_holds where contact_id=person
      order by (status not in ('released','declined')) desc, created_at desc limit 1;
  else raise exception 'invalid_request'; end if;

  return jsonb_build_object('provider_mode','sandbox','hold_id',h.id,'status',coalesce(h.status,'none'),
    'amount_cents',100,'currency','CAD',
    'can_release',coalesce(h.status='held' and h.actor_id=actor and h.created_at>now()-interval '24 hours',false),
    'auth_event',exists(select from private.billing_test_hold_events e where e.hold_id=h.id and e.operation='auth'
        and e.transaction_id=h.auth_transaction_id and h.status not in ('placing','declined','hold_review')),
    'void_event',exists(select from private.billing_test_hold_events e where e.hold_id=h.id and e.operation='void'
        and e.transaction_id=h.auth_transaction_id and h.status='released'))
    || case when p_action='release' then jsonb_build_object('transaction_id',h.auth_transaction_id) else '{}'::jsonb end;
end;
$$;
revoke all on function private.billing_test_hold_command(text,jsonb) from public,anon,authenticated;
grant execute on function private.billing_test_hold_command(text,jsonb) to service_role;
create function public.billing_test_hold_command(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select private.billing_test_hold_command(p_action,p_data);
$$;
revoke all on function public.billing_test_hold_command(text,jsonb) from public,anon,authenticated;
grant execute on function public.billing_test_hold_command(text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
