-- Offline review only. Forward overlay for the existing #456 schema and clock.
-- No role, exercise, permission, account, schedule or approval is populated.
begin;
do $$
begin
  if current_setting('recovery26.project_ref',true) is distinct from 'nqijwrtgnivvkocwqkmh'
    or nullif(rtrim(current_setting('app.settings.supabase_url',true),'/'),'')
        is distinct from 'https://nqijwrtgnivvkocwqkmh.supabase.co'
    or not exists(select from recovery26.config where enabled and mode='sandbox' and merchant='1376550'
       and processor='ccprocessora' and project_ref='nqijwrtgnivvkocwqkmh' and currency='CAD')
    or exists(select from recovery26.accounts) or exists(select from recovery26.clock)
    or exists(select from cron.job where jobname='rva-recovery456')
  then raise exception 'review_target_not_empty_or_unverified'; end if;
end $$;

-- A service caller must not be able to skip the new boundary. Keep the old
-- command as an internal implementation detail for the original row locks.
revoke execute on function public.rva_recovery26(text,uuid,jsonb),
  public.rva_recovery26_tick(text,text) from public,anon,authenticated,service_role;

create table recovery26.exercises (
  id uuid primary key,
  deploy text not null unique check (deploy ~ '^[0-9a-f]{24}$'),
  head text not null check (head ~ '^[0-9a-f]{40}$'),
  starts_at timestamptz not null,
  expires_at timestamptz not null check(expires_at>starts_at and isfinite(expires_at) and isfinite(starts_at)),
  enabled boolean not null default false,
  stopped_at timestamptz,
  identity_attested boolean not null default false,
  callback_isolated boolean not null default false,
  identity_until timestamptz,
  identity_request uuid unique,
  identity_stage text check(identity_stage in ('test_mode_status','profile','verified')),
  verified_at timestamptz
);
create unique index one_exercise on recovery26.exercises(enabled) where enabled and stopped_at is null;

-- Only the operator can register two new invoice fixtures. No command here
-- provisions an Auth identity. Only one fixture can be active at a time.
create table recovery26.cases (
  exercise_id uuid references recovery26.exercises,
  label text not null check(label in ('A','B')),
  member uuid not null unique,
  invoice_id uuid not null unique,
  enabled boolean not null default false,
  payment_consent_at timestamptz,
  decline_fixture_confirmed boolean not null default false,
  clock_until timestamptz,
  clock_started_at timestamptz,
  dispatches integer not null default 0 check(dispatches between 0 and 30),
  primary key(exercise_id,label),
  unique(exercise_id,invoice_id),
  foreign key(invoice_id,member) references recovery26.invoices(id,member)
);
create unique index one_case on recovery26.cases(exercise_id) where enabled;

-- Explicit preparation permission is operator-only. No Auth creation, staff
-- changes or grants from the application. Case A has no financial seat.
create table recovery26.preparations(
  exercise_id uuid not null references recovery26.exercises,
  label text not null check(label in ('A','B')),
  member uuid not null unique,
  financial uuid unique,
  due_at timestamptz not null check(isfinite(due_at)),
  expires_at timestamptz not null check(isfinite(expires_at)),
  enabled boolean not null default false,
  consumed_at timestamptz,
  primary key(exercise_id,label),
  check((label='B')=(financial is not null) and financial is distinct from member)
);
alter table recovery26.preparations enable row level security;
alter function recovery26.provision(uuid,uuid,timestamptz,boolean) rename to provision_legacy;
create function recovery26.prepare_case(ref uuid,k text) returns void language plpgsql set search_path='' as $$
declare e recovery26.exercises; a recovery26.preparations; t timestamptz; invoice uuid;
begin
  select * into strict e from recovery26.exercises where id=ref for update;
  select * into strict a from recovery26.preparations where exercise_id=ref and label=k for update;
  t:=clock_timestamp();
  if not e.enabled or e.stopped_at is not null or not e.identity_attested
    or e.identity_stage is distinct from 'verified' or e.verified_at is null or e.verified_at>t
    or e.starts_at>t or e.expires_at<a.expires_at or a.expires_at<=t or not a.enabled
    or a.consumed_at is not null or exists(select from recovery26.cases where enabled)
    or not exists(select from recovery26.config where enabled)
    then raise exception 'preparation_held'; end if;
  update recovery26.preparations set consumed_at=t where exercise_id=ref and label=k;
  insert into recovery26.accounts(member,first_due,day_seconds) values(a.member,a.due_at,60);
  insert into recovery26.actors values(a.member,a.member,'member',true);
  if a.financial is not null then insert into recovery26.actors values(a.financial,a.member,'staff',true); end if;
  insert into recovery26.invoices(member,cycle,due_at) values(a.member,2,a.due_at) returning id into invoice;
  insert into recovery26.cases(exercise_id,label,member,invoice_id) values(ref,k,a.member,invoice);
end $$;

-- Operator-approved slots, never created by the application or timer. The
-- primary key makes changing a request UUID insufficient to get another try.
create table recovery26.slots (
  exercise_id uuid not null,
  invoice_id uuid not null,
  slot text not null check(slot in ('fields0','fields1','replace0','replace1','day0','day3','day7',
    'retry','recover','resend','mail_day0','mail_retry','mail_day3','mail_terminal','mail_resend','mail_success')),
  foreign key(exercise_id,invoice_id) references recovery26.cases(exercise_id,invoice_id),
  primary key(invoice_id,slot),
  actor uuid references recovery26.actors(actor),
  version integer not null check(version in (0,1,2)),
  prior_decline uuid,
  foreign key(prior_decline,invoice_id) references recovery26.attempts(id,invoice_id),
  job_id uuid unique references recovery26.outbox(id),
  expires_at timestamptz not null check(isfinite(expires_at)),
  revoked boolean not null default false,
  request_id uuid unique,
  claim_id uuid unique,
  claimed_at timestamptz,
  claim_until timestamptz,
  stage text,
  transaction_id text unique check(transaction_id ~ '^[1-9][0-9]{0,39}$'),
  vault_lookup text,
  check ((slot like 'mail\_%')=(job_id is not null))
);

-- Raw provider payloads and field tokens are never stored. Both arrivals
-- are bound to the same single-use claim. A lone arrival cannot post.
create table recovery26.sale_evidence (
  claim_id uuid primary key references recovery26.slots(claim_id),
  event_id text unique,
  event_transaction text unique,
  event_status text,
  event_code text,
  signed_at timestamptz,
  query_result jsonb,
  posted_at timestamptz,
  frozen boolean not null default false
);
create table recovery26.tick_requests(
  request_id uuid primary key,
  invoice_id uuid not null references recovery26.cases(invoice_id),
  expires_at timestamptz not null,
  selected boolean not null default false,
  claimed boolean not null default false
);
alter table recovery26.exercises enable row level security;
alter table recovery26.cases enable row level security;
alter table recovery26.slots enable row level security;
alter table recovery26.sale_evidence enable row level security;
alter table recovery26.tick_requests enable row level security;

-- Operator-only emergency stop. History and uncertain claims are retained.
create function recovery26.stop_exercise(ref uuid) returns void language plpgsql set search_path='' as $$
declare build text;
begin
  update recovery26.exercises set stopped_at=clock_timestamp(),enabled=false where id=ref and stopped_at is null
    returning deploy into build;
  if not found then return; end if;
  update recovery26.preparations set enabled=false where exercise_id=ref;
  update recovery26.slots set revoked=true where exercise_id=ref;
  update recovery26.permits set revoked=true where invoice_id in
    (select invoice_id from recovery26.cases where exercise_id=ref);
  update recovery26.clock set ticket=null,ticket_expires=null,expires_at=clock_timestamp() where deploy=build;
  update recovery26.cases set enabled=false,clock_until=null where exercise_id=ref;
  if exists(select from cron.job where jobname='rva-recovery456' and command='select recovery26.dispatch()') then
    perform cron.unschedule('rva-recovery456');
  end if;
end $$;

-- Replace the operator clock's outer boundary while retaining its 30 dispatch,
-- 25 second ticket and one-arming limits. No clock is installed or started.
alter table recovery26.clock add column invoice_id uuid references recovery26.cases(invoice_id);
alter function recovery26.dispatch() rename to dispatch_private;
alter function recovery26.start_clock(text) rename to start_clock_private;
create function recovery26.clock_allowed(build text) returns boolean language sql volatile set search_path='' as $$
  select exists(select from recovery26.exercises e join recovery26.cases c on c.exercise_id=e.id
    join recovery26.current_cycle s on s.invoice_id=c.invoice_id
    where e.enabled and c.enabled and e.stopped_at is null and e.deploy=build and e.identity_attested
      and e.verified_at is not null and e.callback_isolated and e.starts_at<=clock_timestamp()
      and e.expires_at>clock_timestamp() and s.arm_until<=e.expires_at and s.arm_until<=c.clock_until
      and s.arm_until>clock_timestamp() and c.clock_until>clock_timestamp()
      and c.payment_consent_at<=clock_timestamp() and s.day_seconds=60 and not s.manual_hold
      and s.active and s.agreement_current and s.mandate_active
      and (s.prior_decline is null or (c.label='B' and s.category='soft'))
      and not exists(select from recovery26.attempts a where a.invoice_id=c.invoice_id and a.status='unknown')
      and (c.label='A' or c.decline_fixture_confirmed))
$$;
create function recovery26.start_clock(p_deploy text) returns void language plpgsql set search_path='' as $$
begin
  perform from recovery26.exercises where deploy=p_deploy for update;
  if not recovery26.clock_allowed(p_deploy) then raise exception 'clock_held'; end if;
  -- A second case cannot take an active clock or rearm the first.
  if exists(select from recovery26.clock where expires_at>clock_timestamp()) then raise exception 'active_clock'; end if;
  update recovery26.cases c set clock_started_at=clock_timestamp() from recovery26.exercises e
    where c.exercise_id=e.id and c.enabled and e.deploy=p_deploy and c.clock_started_at is null;
  if not found then raise exception 'clock_spent'; end if;
  delete from recovery26.clock where expires_at<=clock_timestamp();
  perform recovery26.start_clock_private(p_deploy);
  update recovery26.clock k set invoice_id=c.invoice_id from recovery26.cases c
    join recovery26.exercises e on c.exercise_id=e.id where c.enabled and k.deploy=e.deploy;
  if not found then raise exception 'clock_held'; end if;
end $$;
create function recovery26.dispatch() returns void language plpgsql set search_path='' as $$
declare build text;
begin
  select deploy into build from recovery26.exercises where enabled and stopped_at is null for update;
  if not recovery26.clock_allowed(build) or not exists(select from recovery26.clock k join recovery26.cases c
      on k.invoice_id=c.invoice_id where k.deploy=build and c.enabled) then
    if exists(select from cron.job where jobname='rva-recovery456' and command='select recovery26.dispatch()') then
      perform cron.unschedule('rva-recovery456');
    end if;
    return;
  end if;
  perform recovery26.dispatch_private();
  update recovery26.cases c set dispatches=k.ticks from recovery26.clock k where k.invoice_id=c.invoice_id;
end $$;

-- Query and signed callback may arrive in either order. The parent exercise,
-- account and slot are already locked by the dispatcher.
create function recovery26.join_sale(g recovery26.slots,d jsonb,is_event boolean)
returns jsonb language plpgsql set search_path='' as $$
declare
  ev recovery26.sale_evidence;
  proof jsonb;
  tx text:=d->>'transaction_id';
  result jsonb;
  t timestamptz:=clock_timestamp();
begin
  select * into strict ev from recovery26.sale_evidence where claim_id=g.claim_id for update;
  if ev.frozen or ev.posted_at is not null or g.claim_id is distinct from (d->>'id')::uuid
    or g.stage not in ('sale','transaction') or g.stage is null
    or not exists(select from recovery26.attempts where id=g.claim_id and status='processing'
       and invoice_id=g.invoice_id and version=g.version)
    then raise exception 'closed_attempt'; end if;
  if not is_event and d->>'status'='unknown' then
    update recovery26.sale_evidence set frozen=true where claim_id=g.claim_id;
    perform recovery26.complete('finish',jsonb_build_object('id',g.claim_id,'status','unknown'));
    return '{"ok":false}';
  end if;
  if tx is null or tx !~ '^[1-9][0-9]{0,39}$' or d->>'status' is null
    or d->>'status' not in ('success','declined') or d->'amount_cents' is distinct from '9900'::jsonb
    or d->>'currency' is distinct from 'CAD'
    or exists(select from recovery26.cards where initial_transaction=tx)
    or exists(select from recovery26.slots x where x.transaction_id=tx and x.claim_id<>g.claim_id)
    then raise exception 'invalid_sale'; end if;

  if is_event then
    if ev.event_id is not null or coalesce(d->>'event_id','') !~ '^[a-zA-Z0-9_-]{1,100}$'
      or d->>'merchant' is distinct from '1376550' or d->>'processor' is distinct from 'ccprocessora'
      or d->>'signed_at' is null or (d->>'signed_at')::timestamptz<date_trunc('second',g.claimed_at)
      or (d->>'signed_at')::timestamptz not between t-interval '5 minutes' and t
      or coalesce(d->>'code','') !~ '^[0-9]{3}$'
      or (d->>'code'='100')<>(d->>'status'='success')
      then raise exception 'invalid_event'; end if;
    update recovery26.sale_evidence set event_id=d->>'event_id',event_transaction=tx,
      event_status=d->>'status',event_code=d->>'code',signed_at=(d->>'signed_at')::timestamptz
      where claim_id=g.claim_id returning * into ev;
  else
    if ev.query_result is not null or g.stage is distinct from 'transaction' or g.transaction_id is distinct from tx
       or d->'query_verified' is distinct from 'true'::jsonb or d->'linked' is distinct from 'true'::jsonb
       or d-array['id','status','transaction_id','linked','query_verified','amount_cents','currency','category','code']<>'{}'
       or (d->>'status'='success' and (d?'code' or d?'category'))
       or (d->>'status'='declined' and (d->>'category' is null or d->>'code' is null))
       then raise exception 'invalid_readback'; end if;
    update recovery26.sale_evidence set query_result=d where claim_id=g.claim_id returning * into ev;
  end if;
  proof:=ev.query_result;
  if ev.event_id is null or proof is null then
    return jsonb_build_object('ok',is_event,'pending',true);
  end if;
  if ev.event_transaction is distinct from proof->>'transaction_id'
    or ev.event_status is distinct from proof->>'status'
    or ev.event_code is distinct from coalesce(proof->>'code','100')
    or ev.event_transaction is distinct from g.transaction_id then
    update recovery26.sale_evidence set frozen=true where claim_id=g.claim_id;
    perform recovery26.complete('finish',jsonb_build_object('id',g.claim_id,'status','unknown'));
    return '{"ok":false}';
  end if;
  if proof->>'status'='declined' then
    proof:=proof-array['transaction_id','linked','query_verified'];
  else
    proof:=proof-'linked';
  end if;
  result:=recovery26.complete('finish',proof);
  update recovery26.sale_evidence set posted_at=t where claim_id=g.claim_id;
  update recovery26.slots set stage='finished' where claim_id=g.claim_id;
  return result;
end $$;

-- Only a single pair of identity reads can be reserved for phase B. The
-- transaction-specific preflights below have their own independent budgets.
create function recovery26.identity_step(e recovery26.exercises,rid uuid,act text,d jsonb)
returns jsonb language plpgsql set search_path='' as $$
begin
  if e.identity_until is null or e.identity_until<=clock_timestamp() or e.identity_until>e.expires_at
    or e.verified_at is not null then raise exception 'identity_held'; end if;
  if act='identity' and e.identity_request is null and e.identity_stage is null and d='{}' then
    update recovery26.exercises set identity_request=rid where id=e.id;
  elsif e.identity_request is distinct from rid then raise exception 'identity_request';
  elsif act='authorize' and d=jsonb_build_object('id',null,'lookup',null,'step',
    case when e.identity_stage is null then 'test_mode_status'
         when e.identity_stage='test_mode_status' then 'profile' end)
    and d->>'step' is not null then
    update recovery26.exercises set identity_stage=d->>'step' where id=e.id;
  elsif act='identity_finish' and e.identity_stage='profile' and d='{}' then
    update recovery26.exercises set identity_stage='verified',verified_at=clock_timestamp() where id=e.id;
  else raise exception 'identity_order'; end if;
  return 'true';
end $$;

-- A permit from the original fixture is necessary but insufficient. Only the
-- named case, stage and invoice may reserve an additional operator-issued slot.
create function recovery26.reserve(c recovery26.cases,s recovery26.current_cycle,
  op text,rid uuid,act text,who uuid,d jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare
  k text;
  g recovery26.slots;
  result jsonb;
  t timestamptz;
begin
  if s.locked then raise exception 'already_locked'; end if;
  if (op='fields' and act='fields' and d='{}') or (op='replace' and act='replace_claim') then
    if s.version not in (0,1) or
       (c.label='A' and (s.prior_decline is not null or s.state<>'current')) or
       (c.label='B' and ((s.version=0 and s.state<>'current') or
         (s.version=1 and (s.state<>'past_due' or s.category is distinct from 'soft'))))
       then raise exception 'wrong_card_stage'; end if;
    k:=op||s.version::text;
    if op='replace' and not exists(select from recovery26.slots f where f.invoice_id=c.invoice_id
        and f.actor=who and f.slot='fields'||s.version::text and f.stage='fields' and not f.revoked
        and f.prior_decline is not distinct from s.prior_decline and f.claim_until>clock_timestamp())
      then raise exception 'fields_not_released'; end if;
  elsif op='resend' and act='resend' and c.label='B' and s.prior_decline is not null
        and s.version=1 and s.declined_version=s.version
        and d=jsonb_build_object('prior_decline',s.prior_decline) then
    k:='resend';
  elsif act='claim' and op in ('tick','retry','recover') then
    if d is distinct from jsonb_build_object('invoice_id',c.invoice_id,'prior_decline',s.prior_decline,
      'kind',case op when 'tick' then 'auto' when 'retry' then 'manual' else 'recover' end)
      then raise exception 'wrong_sale'; end if;
    k:=case when op='tick' then 'day'||s.next_day::text else op end;
    if k is null or (c.label='A' and (k<>'day0' or s.version<>2))
      or (c.label='B' and s.version<>(case when k='recover' then 2 else 1 end))
      or ((k='day0')<>(s.prior_decline is null))
      or (k='retry' and (s.state<>'grace' or s.next_day is distinct from 3
          or clock_timestamp()>=s.next_at))
      or (k='recover' and s.state<>'past_due')
      then raise exception 'wrong_sale_stage'; end if;
    if op='tick' then
      update recovery26.tick_requests set claimed=true where request_id=rid
        and invoice_id=c.invoice_id and selected and not claimed and expires_at>clock_timestamp();
      if not found then raise exception 'tick_spent'; end if;
    end if;
  else raise exception 'no_such_slot'; end if;

  select * into strict g from recovery26.slots where invoice_id=c.invoice_id and slot=k for update;
  t:=clock_timestamp();
  if not exists(select from recovery26.exercises e where e.id=c.exercise_id and e.expires_at>=g.expires_at)
    or g.actor is distinct from who or g.request_id is not null or g.claimed_at is not null
    or g.stage is not null or g.revoked or g.expires_at<=t or g.version<>s.version
    or g.prior_decline is distinct from s.prior_decline then raise exception 'slot_unavailable'; end if;
  if op='fields' then result:='true';
  else
    result:=public.rva_recovery26(act,who,d);
    if result is null or result->>'id' is null or (op<>'resend' and
       (result->>'invoice_id' is distinct from c.invoice_id::text or result->'version' is distinct from to_jsonb(g.version)))
       then raise exception 'claim_failed'; end if;
  end if;
  update recovery26.slots set request_id=rid,claimed_at=t,
    claim_id=case when op not in ('resend','fields') then (result->>'id')::uuid end,
    claim_until=least(t+interval '2 minutes',g.expires_at,(result->>'expires_at')::timestamptz),
    stage=case when op='resend' then 'finished' else 'claimed' end
    where invoice_id=c.invoice_id and slot=k returning * into g;
  if act='claim' then insert into recovery26.sale_evidence(claim_id) values(g.claim_id); end if;
  if act in ('claim','replace_claim') then
    result:=result||jsonb_build_object('expires_at',g.claim_until);
  end if;
  return result;
end $$;

-- Each outbound action must advance the same request exactly once. A denied
-- response, interrupted request or abandoned step never returns a slot.
create function recovery26.advance(g recovery26.slots,d jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare
  step text:=d->>'step';
  ref text:=d->>'lookup';
  validation boolean:=g.slot in ('replace0','replace1');
  widget boolean:=g.slot in ('fields0','fields1');
begin
  if step is null or d is distinct from jsonb_build_object('step',step,'id',g.claim_id,'lookup',ref)
    then raise exception 'wrong_reference'; end if;
  if g.stage='claimed' and step='test_mode_status' and ref is null
    or g.stage='test_mode_status' and step='profile' and ref is null
    or g.stage='profile' and ref is null and step=(case when widget then 'fields'
      when validation then 'validate' else 'sale' end)
    then null;
  elsif g.stage in ('validate','sale') and step='transaction' and ref ~ '^[1-9][0-9]{0,39}$'
    and not exists(select from recovery26.cards where initial_transaction=ref)
    and not exists(select from recovery26.sale_evidence where event_transaction=ref and claim_id<>g.claim_id) then
    g.transaction_id:=ref;
  elsif validation and g.stage='transaction' and step='vault' and ref ~ '^[A-Za-z0-9_-]{1,64}$'
    and ref !~ '^0+$' and not exists(select from recovery26.cards where vault_id=ref) then
    g.vault_lookup:=ref;
  else raise exception 'step_held'; end if;
  update recovery26.slots set stage=step,transaction_id=g.transaction_id,vault_lookup=g.vault_lookup
    where request_id=g.request_id;
  return 'true';
end $$;

create function recovery26.finish_card(g recovery26.slots,d jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare result jsonb;
begin
  if g.claim_id is null or g.claim_id::text is distinct from d->>'id'
    or g.stage is null or g.stage='finished' then raise exception 'invalid_card_claim'; end if;
  if d->>'status'='success' then
    if g.stage not in ('transaction','vault') or g.transaction_id is null
       or g.transaction_id is distinct from d->>'initial_transaction'
       or (g.stage='vault' and g.vault_lookup is distinct from d->>'vault_id')
       or d->'linked' is distinct from 'true'::jsonb or d->'query_verified' is distinct from 'true'::jsonb
       or coalesce(d->>'brand','') not in ('Visa','Mastercard','American Express','Discover','JCB','Diners Club')
       then raise exception 'unverified_replacement'; end if;
    d:=d-array['linked','query_verified','brand'];
  elsif d->>'status'='declined' and g.stage<>'transaction' then raise exception 'unverified_decline';
  end if;
  result:=recovery26.complete('replace_finish',d);
  update recovery26.slots set stage='finished' where claim_id=g.claim_id;
  return result;
end $$;

-- G1 delivery is independent of queue creation. The caller locks the active
-- exercise and case. Only a single fresh, explicitly selected job is eligible.
-- No scan for the oldest queued notice, retries or releases of expiry notices.
create function recovery26.mail_step(e recovery26.exercises,c recovery26.cases,rid uuid,act text,d jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare
  g recovery26.slots;
  o recovery26.outbox;
  i recovery26.invoices;
  s recovery26.current_cycle;
  origin_slot text;
  receipt uuid;
  scope jsonb;
  t timestamptz;
begin
  if rid is null or jsonb_typeof(d) is distinct from 'object' then raise exception 'bad_mail_request'; end if;
  perform from recovery26.accounts where member=c.member for update;
  select * into strict i from recovery26.invoices where id=c.invoice_id and member=c.member for update;
  -- No caller-supplied job selection. A second open permission is ambiguous.
  select p.* into strict g from recovery26.slots p
    where p.exercise_id=e.id and p.invoice_id=i.id and p.job_id is not null
      and not p.revoked and p.expires_at>clock_timestamp()
      and (case when act='mail_select' then p.request_id is null else p.request_id=rid end)
    for update;
  select * into strict o from recovery26.outbox where id=g.job_id and invoice_id=i.id
    and member=c.member and version=g.version and attempt_id is not null for update;
  t:=clock_timestamp();
  if (e.enabled and e.stopped_at is null and c.enabled and c.exercise_id=e.id
      and e.starts_at<=t and t<g.expires_at and g.expires_at<=e.expires_at
      and g.claim_id is null and g.transaction_id is null and g.vault_lookup is null
      and g.actor is null and o.finished_at is null and o.message_id is null
      and o.queued_at between e.starts_at and t
      and (case when act='mail_select' then
        g.stage is null and g.claimed_at is null and g.claim_until is null
      else g.claimed_at between o.queued_at and t and g.claim_until>t end)) is not true
    then raise exception 'mail_held'; end if;

  -- Record an acknowledgement only against the one consumed release. Never
  -- requeue if the result is ambiguous or the response is lost.
  if act='mail_finish' then
    if (g.stage='mail_sending' and o.status='sending' and o.claimed_at>=g.claimed_at and d->>'id'=o.id::text and
       ((d->>'status'='sent' and d-array['id','status','message_id']='{}'
         and jsonb_typeof(d->'message_id')='string' and d->>'message_id' ~ '^[A-Za-z0-9_-]{8,100}$')
        or (d->>'status' in ('failed','unknown') and d-array['id','status']='{}'))) is not true
      then raise exception 'mail_conflict'; end if;
    update recovery26.outbox set status=d->>'status',message_id=d->>'message_id',finished_at=t where id=o.id;
    update recovery26.slots set stage='mail_'||(d->>'status') where job_id=o.id;
    return '{"ok":true}';
  end if;
  if exists(select from recovery26.slots x where x.exercise_id=e.id and x.job_id<>o.id
      and x.request_id is not null and x.stage is distinct from 'mail_sent')
    then raise exception 'mail_unresolved'; end if;

  -- Revalidate the exact event and signed transaction on every step, including
  -- immediately before transport. Only a reconciled decline or posting counts.
  select src.slot into strict origin_slot from recovery26.slots src
    join recovery26.sale_evidence ev on ev.claim_id=src.claim_id
    join recovery26.attempts a on a.id=src.claim_id and a.invoice_id=src.invoice_id
    where src.exercise_id=e.id and src.invoice_id=i.id and src.version=o.version
      and src.claim_id=o.attempt_id and src.stage='finished' and a.member=c.member
      and a.version=o.version and a.started_at>=e.starts_at and a.finished_at<=o.queued_at
      and not ev.frozen and ev.posted_at is not null and ev.signed_at is not null and ev.event_id is not null
      and src.transaction_id=ev.event_transaction and ev.event_transaction=ev.query_result->>'transaction_id'
      and ev.query_result->>'id'=o.attempt_id::text and ev.query_result->'amount_cents'='9900'::jsonb
      and ev.query_result->>'currency'='CAD'
      and ev.query_result->'linked'='true'::jsonb and ev.query_result->'query_verified'='true'::jsonb
      and ev.event_status=ev.query_result->>'status' and ev.event_status=a.status
      and ((o.kind='success' and a.status='success' and ev.event_code='100') or
        (o.kind<>'success' and a.status='declined' and a.category='soft' and ev.event_code=a.code));
  select * into strict s from recovery26.current_cycle where member=c.member;
  if (s.active and not s.manual_hold and not s.locked and s.version=o.version
        and i.amount_cents=9900 and i.currency='CAD' and i.due_at<=t) is not true
    then raise exception 'mail_stale'; end if;
  if o.kind='success' then
    if (g.slot='mail_success' and g.prior_decline is null and o.version=2
        and i.state='paid' and s.cycle=i.cycle+1 and
        ((c.label='A' and origin_slot='day0') or (c.label='B' and origin_slot='recover'))) is not true
      then raise exception 'invalid_receipt'; end if;
    select l.receipt_id into strict receipt from recovery26.postings l
      join recovery26.sale_evidence ev on ev.claim_id=l.attempt_id and ev.event_transaction=l.transaction_id
      where l.invoice_id=i.id and l.attempt_id=o.attempt_id and l.amount_cents=9900 and l.currency='CAD';
  else
    if (c.label='B' and o.version=1 and i.id=s.invoice_id and s.prior_decline=o.attempt_id
        and g.prior_decline=o.attempt_id and s.state in ('grace','past_due')
        and (s.next_at is null or s.next_at>t)
        and (o.queued_at at time zone 'UTC')::date=(t at time zone 'UTC')::date
        and not exists(select from recovery26.postings where invoice_id=i.id)
        and ((o.kind='failure' and s.state='grace' and origin_slot in ('day0','day3','retry')
               and g.slot='mail_'||origin_slot)
          or (o.kind='past_due' and s.state='past_due' and origin_slot='day7' and g.slot='mail_terminal')
          or (o.kind='resend' and g.slot='mail_resend' and exists(
            select from recovery26.slots r join recovery26.actors a on a.actor=r.actor
              where r.exercise_id=e.id and r.invoice_id=i.id and r.slot='resend' and r.stage='finished'
                and r.version=o.version and r.prior_decline=o.attempt_id and r.actor=o.actor
                and a.scope='staff' and a.member=c.member and a.enabled)))) is not true
      then raise exception 'invalid_notice'; end if;
  end if;

  scope:=jsonb_build_object('exercise_id',e.id,'invoice_id',i.id,'attempt_id',o.attempt_id,
    'job_id',o.id,'kind',o.kind);
  if act='mail_authorize' and d=(scope||'{"step":"mail_send"}'::jsonb)
      and g.stage='mail_claimed' and o.status='sending' and o.claimed_at>=g.claimed_at then
    update recovery26.slots set stage='mail_sending' where job_id=o.id;
    return 'true';
  end if;
  if o.status<>'queued' or o.claimed_at is not null then raise exception 'mail_conflict'; end if;
  if act='mail_select' and d=scope then
    update recovery26.slots set request_id=rid,stage='mail_selected',claimed_at=t,
      claim_until=least(g.expires_at,t+interval '2 minutes') where job_id=o.id;
    return scope;
  elsif act='mail_authorize' and d=(scope||'{"step":"mail_claim"}'::jsonb) and g.stage='mail_selected' then
    update recovery26.slots set stage='mail_ready' where job_id=o.id;
    return 'true';
  elsif act='mail_claim' and d=scope and g.stage='mail_ready' then
    update recovery26.slots set stage='mail_claimed' where job_id=o.id;
    update recovery26.outbox set status='sending',claimed_at=t where id=o.id;
    return (scope-'job_id')||jsonb_build_object('id',o.id,'status','sending','recipient','test_inbox',
      'amount_cents',i.amount_cents,'currency',i.currency,'due_at',i.due_at,'receipt_id',receipt,
      'next_retry_at',case when o.kind<>'success' and s.next_day>0 then s.next_at end);
  end if;
  raise exception 'mail_conflict';
end $$;


create function public.rva_recovery456(p_scope jsonb,p_action text,p_actor uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  op text:=p_scope->>'op';
  rid uuid:=(p_scope->>'request_id')::uuid;
  e recovery26.exercises;
  c recovery26.cases;
  s recovery26.current_cycle;
  g recovery26.slots;
  role_name text;
  t timestamptz;
  finished boolean:=p_action in ('finish','replace_finish','webhook');
  machine boolean:=op in ('identity','tick','webhook','deliver');
  billing boolean:=op in ('tick','recover','retry','webhook');
begin
  if op is null or op not in ('identity','login','status','paid','programs','workouts','habits',
      'nutrition','progress','fields','replace','tick','retry','resend','recover','deliver','webhook')
    or p_action is null or rid is null or jsonb_typeof(p_data) is distinct from 'object'
    or octet_length(p_data::text)>2048 or (p_actor is null)<>(machine or finished)
    then raise exception 'forbidden'; end if;
  select * into strict e from recovery26.exercises where id=(p_scope->>'exercise_id')::uuid for update;
  t:=clock_timestamp();
  if p_scope is distinct from jsonb_build_object('exercise_id',e.id,'deploy',e.deploy,'head',e.head,
      'request_id',rid,'op',op) or not e.enabled or e.stopped_at is not null or not e.identity_attested
    or t<e.starts_at or t>=e.expires_at
    or not exists(select from recovery26.config where singleton and enabled and mode='sandbox'
        and project_ref='nqijwrtgnivvkocwqkmh' and merchant='1376550' and processor='ccprocessora' and currency='CAD')
    then raise exception 'exercise_held'; end if;
  if op='identity' then return recovery26.identity_step(e,rid,p_action,p_data); end if;
  if e.identity_stage is distinct from 'verified' or e.verified_at is null
    or e.verified_at not between e.starts_at and t or (billing and not e.callback_isolated)
    then raise exception 'identity_held'; end if;

  select * into strict c from recovery26.cases where exercise_id=e.id and enabled for update;
  perform from recovery26.accounts where member=c.member and active for update;
  if not found then raise exception 'inactive'; end if;
  if p_actor is not null then
    select scope into strict role_name from recovery26.actors
      where member=c.member and actor=p_actor and enabled for update;
    if (op in ('retry','resend') and role_name<>'staff') or
       (op not in ('login','status','retry','resend') and role_name<>'member')
       then raise exception 'wrong_actor'; end if;
  end if;
  t:=clock_timestamp();
  if e.expires_at<=t or (c.label='B' and not c.decline_fixture_confirmed)
    then raise exception 'case_held'; end if;
  if op='login' and p_action='login_check' and p_data='{}' then return 'true'; end if;
  if p_action='status' and not machine and p_data='{}'
    or p_action='paid' and op in ('paid','programs','workouts','habits','nutrition','progress') and p_data='{}'
    then return public.rva_recovery26(p_action,p_actor,p_data); end if;
  if op='deliver' then return recovery26.mail_step(e,c,rid,p_action,p_data); end if;
  select * into strict s from recovery26.current_cycle where invoice_id=c.invoice_id and member=c.member;
  if s.manual_hold or not s.agreement_current or not s.mandate_active or s.amount_cents<>9900
    or s.currency<>'CAD' or s.cycle<>2 or s.day_seconds<>60
    then raise exception 'account_held'; end if;

  if op='tick' and p_action in ('tick','due','claim') then
    if not recovery26.clock_allowed(e.deploy) or not exists(select from recovery26.clock
        where deploy=e.deploy and invoice_id=c.invoice_id and expires_at>t)
      then raise exception 'clock_held'; end if;
    if p_action='tick' and p_data-array['token']='{}' then
      if not public.rva_recovery26_tick(p_data->>'token',e.deploy) then raise exception 'ticket_invalid'; end if;
      insert into recovery26.tick_requests(request_id,invoice_id,expires_at)
        values(rid,c.invoice_id,least(t+interval '25 seconds',c.clock_until,s.arm_until));
      return 'true';
    elsif p_action='due' and p_data='{}' then
      update recovery26.tick_requests set selected=true where request_id=rid and invoice_id=c.invoice_id
        and not selected and not claimed and expires_at>clock_timestamp();
      if not found then raise exception 'ticket_invalid'; end if;
      if exists(select from recovery26.eligible v join recovery26.slots a on v.invoice_id=a.invoice_id
          where v.kind='auto' and v.invoice_id=c.invoice_id and a.slot='day'||v.next_day::text
            and a.request_id is null and not a.revoked and a.expires_at>t)
        then return jsonb_build_object('invoice_id',s.invoice_id,'prior_decline',s.prior_decline,'slot',s.next_day);
      end if;
      return null;
    end if;
  end if;

  if s.prior_decline is not null and (c.label<>'B' or s.category is distinct from 'soft'
    or not exists(select from recovery26.attempts a join recovery26.sale_evidence ev on a.id=ev.claim_id
      where a.id=s.prior_decline and a.invoice_id=c.invoice_id and a.code in ('202','264')
        and ev.posted_at is not null and ev.signed_at is not null and not ev.frozen))
    then raise exception 'prior_decline_held'; end if;
  if billing and (c.payment_consent_at is null or c.payment_consent_at not between e.starts_at and t
    or s.consent_at is null or s.consent_at not between e.starts_at and t
    or s.due_at>t or s.deadline<=t or s.expires_at<=t or not exists(
      select from recovery26.cards card join recovery26.slots a on a.claim_id=card.change_id
        where card.member=c.member and card.version=s.version and a.invoice_id=c.invoice_id
          and a.stage='finished' and a.slot='replace'||(s.version-1)::text and a.version=s.version-1
          and a.transaction_id=card.initial_transaction and card.vault_id=s.vault_id and not a.revoked))
    then raise exception 'unverified_method'; end if;

  if p_action in ('fields','claim','replace_claim','resend') then
    return recovery26.reserve(c,s,op,rid,p_action,p_actor,p_data);
  end if;
  if op='webhook' and p_action='webhook' then
    select * into strict g from recovery26.slots where claim_id=(p_data->>'id')::uuid
      and invoice_id=c.invoice_id for update;
  elsif op in ('fields','replace','tick','retry','recover') and
        (p_action='authorize' or (p_action='finish' and billing) or (p_action='replace_finish' and op='replace')) then
    select * into strict g from recovery26.slots where request_id=rid and invoice_id=c.invoice_id for update;
  else raise exception 'forbidden'; end if;
  t:=clock_timestamp();
  if g.revoked or g.expires_at<=t or e.expires_at<=t or g.claim_until is null or g.claim_until<=t
    or g.prior_decline is distinct from s.prior_decline or g.version<>s.version
    or (not finished and g.actor is distinct from p_actor)
    or (g.actor is not null and not exists(select from recovery26.actors where actor=g.actor and member=c.member and enabled))
    or not (case op when 'webhook' then g.slot in ('day0','day3','day7','retry','recover')
        when 'tick' then g.slot in ('day0','day3','day7')
        when 'fields' then g.slot in ('fields0','fields1')
        when 'replace' then g.slot in ('replace0','replace1')
        else g.slot=op end)
    then raise exception 'expired_or_mismatched_claim'; end if;
  if billing and not exists(select from recovery26.attempts a join recovery26.permits p on a.permit_id=p.id
     where a.id=g.claim_id and a.status='processing' and a.version=s.version and a.invoice_id=c.invoice_id
       and not p.revoked and p.expires_at>t and p.prior_decline is not distinct from s.prior_decline
       and p.slot is not distinct from s.next_day and p.approved_at>=s.consent_at and p.approved_at<=t)
    then raise exception 'expired_permit'; end if;
  if p_action='authorize' then
    if op='tick' and (not recovery26.clock_allowed(e.deploy) or not exists(select from recovery26.tick_requests
         where request_id=rid and claimed and invoice_id=c.invoice_id and expires_at>t))
      then raise exception 'expired_worker'; end if;
    if op='replace' and not exists(select from recovery26.replacements where id=g.claim_id and status='processing'
        and member=c.member and base_version=s.version and invoice_id=c.invoice_id and expires_at>t)
      then raise exception 'expired_replacement'; end if;
    return recovery26.advance(g,p_data);
  elsif p_action='replace_finish' then return recovery26.finish_card(g,p_data);
  else return recovery26.join_sale(g,p_data,p_action='webhook'); end if;
end $$;

revoke all on all tables in schema recovery26 from public,anon,authenticated,service_role;
revoke all on all functions in schema recovery26 from public,anon,authenticated,service_role;
revoke all on function public.rva_recovery456(jsonb,text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.rva_recovery456(jsonb,text,uuid,jsonb) to service_role;
commit;
