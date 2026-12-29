-- Install ONCE inside a transaction on isolated synthetic TEST only, after
-- verifying the project and SET LOCAL recovery26.project_ref = 'nqijwrtgnivvkocwqkmh'.
-- No application data, Auth identities, processor calls, schedules or permits are seeded.
do $guard$
begin
  if current_setting('recovery26.project_ref',true) is distinct from 'nqijwrtgnivvkocwqkmh'
    or (current_setting('app.settings.supabase_url',true) is not null and
        rtrim(current_setting('app.settings.supabase_url',true),'/') <> 'https://nqijwrtgnivvkocwqkmh.supabase.co')
    then raise exception 'wrong_recovery_target'; end if;
end
$guard$;
create schema recovery26;
revoke all on schema recovery26 from public, anon, authenticated, service_role;

create table recovery26.config (
  singleton boolean primary key default true check (singleton),
  project_ref text not null check (project_ref='nqijwrtgnivvkocwqkmh'),
  mode text not null check (mode='sandbox'),
  merchant text not null check (merchant='1376550'),
  processor text not null check (processor='ccprocessora'),
  currency text not null check (currency='CAD'),
  enabled boolean not null default true
);
insert into recovery26.config(project_ref,mode,merchant,processor,currency)
  values (current_setting('recovery26.project_ref'),'sandbox','1376550','ccprocessora','CAD');

-- Real wall time only. The isolated database test substitutes a deterministic
-- clock in its own disposable cluster. No RPC accepts a caller time or speed.
create function recovery26.wall_time() returns timestamptz
language sql volatile set search_path='' as $$select clock_timestamp()$$;

create table recovery26.accounts (
  member uuid primary key,
  plan text not null default 'holistic_foundations_monthly_99' check (plan='holistic_foundations_monthly_99'),
  monthly_cents int not null default 9900 check (monthly_cents=9900),
  currency text not null default 'CAD' check (currency='CAD'),
  first_due timestamptz not null,
  day_seconds int not null check (day_seconds in (86400,60)),
  active boolean not null default true,
  manual_hold boolean not null default false,
  agreement_current boolean not null default true,
  mandate_active boolean not null default true,
  unique (member,monthly_cents,currency)
);
create table recovery26.actors (
  actor uuid primary key,
  member uuid not null references recovery26.accounts(member),
  scope text not null check (scope in ('member','staff')),
  enabled boolean not null default true,
  unique(member,scope),
  check ((actor=member)=(scope='member'))
);
create table recovery26.invoices (
  id uuid primary key default gen_random_uuid(),
  member uuid not null,
  cycle int not null check (cycle>=2),
  due_at timestamptz not null,
  amount_cents int not null default 9900,
  currency text not null default 'CAD',
  foreign key(member,amount_cents,currency) references recovery26.accounts(member,monthly_cents,currency),
  next_day int check (next_day in (0,3,7)) default 0,
  state text not null default 'current' check (state in ('current','grace','past_due','paid')),
  arm_until timestamptz,
  unique (member,cycle), unique(id,member), unique(id,amount_cents,currency)
);
create unique index one_unpaid on recovery26.invoices(member) where state<>'paid';

-- Store a processor reference plus a masked hint only. No Collect.js nonce,
-- PAN, CVV, address, password, or authentication token is accepted.
create table recovery26.replacements (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null,
  member uuid not null,
  foreign key (invoice_id,member) references recovery26.invoices(id,member),
  request_id uuid not null unique,
  base_version int not null check(base_version>=0),
  consent_at timestamptz not null,
  consent_terms text not null default 'recovery26-CAD99-monthly-v1',
  expires_at timestamptz not null,
  status text not null default 'processing' check (status in ('processing','unknown','success','declined')),
  result_digest bytea,
  unique (id,member)
);
create unique index one_replacement on recovery26.replacements(member) where status in ('processing','unknown');
create table recovery26.cards (
  member uuid not null,
  version int not null check(version>0),
  change_id uuid not null unique,
  foreign key (change_id,member) references recovery26.replacements(id,member),
  vault_id text not null unique check (vault_id ~ '^[A-Za-z0-9_-]{1,64}$' and vault_id !~ '^0+$'),
  initial_transaction text not null unique check(initial_transaction ~ '^[0-9]{1,40}$' and initial_transaction !~ '^0+$'),
  last4 text not null check (last4 ~ '^[0-9]{4}$'),
  expires_at date not null check (extract(day from expires_at)=1), -- first day AFTER printed expiry
  primary key(member,version)
);

-- Each permit is short lived and tied to one invoice, mandate version,
-- operation, scheduled slot and exact prior decline (if any).
create table recovery26.permits (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null,
  member uuid not null,
  version int not null,
  foreign key (invoice_id,member) references recovery26.invoices(id,member),
  foreign key (member,version) references recovery26.cards(member,version),
  kind text not null check (kind in ('auto','manual','recover')),
  prior_decline uuid,
  slot int check(slot in (0,3,7)),
  approved_at timestamptz not null,
  expires_at timestamptz not null check(expires_at>approved_at and expires_at<=approved_at+interval '15 minutes'),
  revoked boolean not null default false,
  check (kind<>'auto' or slot is not null),
  check ((kind='auto' and slot=0)=(prior_decline is null)),
  unique(id,invoice_id,member,version)
);
create table recovery26.attempts (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  invoice_id uuid not null,
  member uuid not null,
  version int not null,
  permit_id uuid not null unique,
  foreign key (permit_id,invoice_id,member,version) references recovery26.permits(id,invoice_id,member,version),
  actor uuid references recovery26.actors(actor),
  started_at timestamptz not null,
  finished_at timestamptz,
  status text not null default 'processing' check(status in ('processing','unknown','success','declined')),
  category text check(category in ('soft','hard','stop')),
  code text check(code ~ '^[0-9]{3}$'),
  check (category is distinct from 'soft' or code in ('202','264')),
  check ((status='declined')=(code is not null and category is not null)),
  result_digest bytea,
  reconciled_at timestamptz,
  unique (id,invoice_id)
);
alter table recovery26.permits add foreign key (prior_decline,invoice_id) references recovery26.attempts(id,invoice_id);
create unique index one_collection on recovery26.attempts(invoice_id) where status in ('processing','unknown','success');
create index attempts_by_invoice on recovery26.attempts(invoice_id,seq desc);

-- This is the synthetic positive ledger. Failures are recorded on attempts.
create table recovery26.postings (
  receipt_id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null unique,
  attempt_id uuid not null unique,
  transaction_id text not null unique check(transaction_id ~ '^[0-9]{1,40}$' and transaction_id !~ '^0+$'),
  amount_cents int not null check(amount_cents=9900),
  currency text not null check(currency='CAD'),
  paid_at timestamptz not null,
  foreign key(invoice_id,amount_cents,currency) references recovery26.invoices(id,amount_cents,currency),
  foreign key(attempt_id,invoice_id) references recovery26.attempts(id,invoice_id)
);
create table recovery26.outbox (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null,
  member uuid not null,
  version int not null,
  attempt_id uuid,
  foreign key(invoice_id,member) references recovery26.invoices(id,member),
  foreign key(member,version) references recovery26.cards(member,version),
  foreign key(attempt_id,invoice_id) references recovery26.attempts(id,invoice_id),
  kind text not null check(kind in ('failure','past_due','success','resend','expiry')),
  check ((kind='expiry')=(attempt_id is null)),
  actor uuid references recovery26.actors(actor),
  check ((kind='resend')=(actor is not null)),
  queued_at timestamptz not null,
  status text not null default 'queued' check (status in ('queued','sending','sent','failed','unknown','cancelled')),
  claimed_at timestamptz,
  finished_at timestamptz,
  message_id text unique check(message_id ~ '^[A-Za-z0-9._@<>:+/-]{1,200}$'),
  unique(attempt_id,kind)
);
create unique index one_expiry on recovery26.outbox(member,version) where kind='expiry';
create unique index one_resend on recovery26.outbox(invoice_id) where kind='resend';
create index mail_queue on recovery26.outbox(queued_at,id) where status='queued';

-- These helpers are SQL-operator only. A member, staff session or the RPC
-- caller cannot enrol anyone or grant a permit. Use only separately verified
-- synthetic TEST Auth IDs. Each actor belongs to one scope and one account.
create function recovery26.provision(p_member uuid,p_staff uuid,p_due_at timestamptz,p_accelerated boolean default false)
returns uuid language plpgsql set search_path='' as $$
declare result uuid;
begin
  insert into recovery26.accounts(member,first_due,day_seconds)
    values(p_member,p_due_at,case when p_accelerated then 60 else 86400 end);
  insert into recovery26.actors(actor,member,scope) values(p_member,p_member,'member'),(p_staff,p_member,'staff');
  insert into recovery26.invoices(member,cycle,due_at) values(p_member,2,p_due_at) returning id into result;
  return result;
end
$$;

-- Account row locks serialize card changes, claims and completions. Keep the
-- last decline even after replacement. A pending or ambiguous request locks
-- collection until an operator has independently reconciled it.
create view recovery26.current_cycle as
select m.member,m.active,m.manual_hold,m.agreement_current,m.mandate_active,m.first_due,m.day_seconds,
  i.id as invoice_id,i.cycle,i.state,i.amount_cents,i.currency,i.due_at,i.arm_until,i.next_day,
  i.due_at+make_interval(secs=>i.next_day*m.day_seconds) as next_at,
  m.first_due+make_interval(months=>i.cycle-1) as deadline,
  coalesce(c.version,0) as version,c.last4,c.expires_at,c.vault_id,c.initial_transaction,
  r.consent_at,
  d.id as prior_decline,d.version as declined_version,d.category,d.finished_at as declined_at,
  exists(select from recovery26.attempts a where a.invoice_id=i.id and a.status in ('processing','unknown'))
    or exists(select from recovery26.replacements x where x.member=m.member and x.status in ('processing','unknown'))
    or coalesce(d.category='stop',false) as locked
from recovery26.accounts m
join recovery26.invoices i on i.member=m.member and i.state<>'paid'
left join lateral (select * from recovery26.cards where member=m.member order by version desc limit 1) c on true
left join recovery26.replacements r on r.id=c.change_id and r.status='success'
left join lateral (select * from recovery26.attempts where invoice_id=i.id and status='declined'
  order by seq desc limit 1) d on true;

create function recovery26.permit(p_member uuid,p_kind text,p_prior_decline uuid default null)
returns uuid language plpgsql set search_path='' as $$
declare
  s recovery26.current_cycle;
  result uuid;
  t timestamptz;
begin
  perform from recovery26.accounts where member=p_member for update;
  select * into strict s from recovery26.current_cycle where member=p_member;
  t:=recovery26.wall_time();
  if s.locked or not s.active or not s.mandate_active or not s.agreement_current or s.consent_at is null
     or s.consent_at>t or s.expires_at<=t or s.deadline<=t
     or s.prior_decline is distinct from p_prior_decline or s.declined_at>t
     or (p_kind='auto' and (s.next_day is null or s.next_at>=t+interval '15 minutes'))
     or (p_kind<>'auto' and s.prior_decline is null)
     or (p_kind='manual' and s.state='past_due')
     or (p_kind='recover' and s.version<=s.declined_version)
     or (p_kind in ('manual','auto') and s.prior_decline is not null
         and (s.category<>'soft' or s.version<>s.declined_version))
     then raise exception 'permit_ineligible'; end if;
  update recovery26.permits set revoked=true where invoice_id=s.invoice_id and kind=p_kind and not revoked;
  insert into recovery26.permits(invoice_id,member,version,kind,prior_decline,slot,approved_at,expires_at)
    values(s.invoice_id,p_member,s.version,p_kind,p_prior_decline,s.next_day,t,
      least(t+interval '15 minutes',s.deadline,case when s.arm_until>t then s.arm_until end))
    returning id into result;
  return result;
end
$$;

-- Optional accelerated run. Only the operator can arm this one invoice once.
-- At most three automatic claims plus one staff and one member action in 15 min.
create function recovery26.refresh_armed(p_member uuid) returns void language plpgsql set search_path='' as $$
declare s recovery26.current_cycle;
begin
  select * into strict s from recovery26.current_cycle where member=p_member;
  if s.arm_until is null or s.arm_until<=recovery26.wall_time() or s.locked or s.version=0
      or not s.active or not s.mandate_active or not s.agreement_current or s.expires_at<=recovery26.wall_time()
      or s.deadline<=recovery26.wall_time() then return; end if;
  if s.prior_decline is null then
    perform recovery26.permit(p_member,'auto');
  elsif s.version>s.declined_version then
    if not exists(select from recovery26.attempts a join recovery26.permits p on p.id=a.permit_id
        where a.invoice_id=s.invoice_id and p.kind='recover') then
      perform recovery26.permit(p_member,'recover',s.prior_decline);
    end if;
  elsif s.category='soft' and s.state<>'past_due' then
    if s.next_day is not null and s.next_at<s.arm_until then
      perform recovery26.permit(p_member,'auto',s.prior_decline);
    end if;
    if not exists(select from recovery26.attempts a join recovery26.permits p on p.id=a.permit_id
        where a.invoice_id=s.invoice_id and p.kind='manual') then
      perform recovery26.permit(p_member,'manual',s.prior_decline);
    end if;
  end if;
end
$$;

create function recovery26.arm(p_member uuid) returns timestamptz language plpgsql set search_path='' as $$
declare s recovery26.current_cycle; t timestamptz;
begin
  perform from recovery26.accounts where member=p_member for update;
  select * into strict s from recovery26.current_cycle where member=p_member;
  t:=recovery26.wall_time();
  if s.day_seconds<>60 or s.arm_until is not null or s.locked or s.prior_decline is not null
      or s.due_at+interval '7 minutes'>=t+interval '15 minutes' or s.due_at+interval '3 minutes'<=t
    then raise exception 'arm_ineligible'; end if;
  update recovery26.invoices set arm_until=t+interval '15 minutes' where id=s.invoice_id;
  perform recovery26.refresh_armed(p_member);
  return t+interval '15 minutes';
end
$$;

create view recovery26.eligible as
select p.id as permit_id,p.kind,p.expires_at as permit_expires,p.approved_at,s.*
from recovery26.current_cycle s join recovery26.permits p
  on p.invoice_id=s.invoice_id and p.member=s.member and p.version=s.version
  and p.prior_decline is not distinct from s.prior_decline and p.slot is not distinct from s.next_day
where not p.revoked and s.active and s.agreement_current and s.mandate_active and not s.locked
  and s.consent_at<=p.approved_at and p.approved_at<=recovery26.wall_time()
  and s.expires_at>recovery26.wall_time() and s.deadline>recovery26.wall_time()
  and p.expires_at>recovery26.wall_time() and s.due_at<=recovery26.wall_time()
  and not exists(select from recovery26.attempts a where a.permit_id=p.id)
  and (s.prior_decline is null or (s.declined_at<=p.approved_at and
      ((p.kind='recover' and s.version>s.declined_version and s.category in ('soft','hard')) or
       (p.kind in ('auto','manual') and s.version=s.declined_version and s.category='soft'))))
  and (p.kind<>'manual' or s.state<>'past_due')
  and (p.kind<>'auto' or (s.next_at<=recovery26.wall_time() and
    (s.next_day=7 or s.due_at+make_interval(secs=>(case s.next_day when 0 then 3 else 7 end)*s.day_seconds)>recovery26.wall_time())));

create function recovery26.snapshot(s recovery26.current_cycle,p_role text,p_paid_only boolean)
returns jsonb language plpgsql set search_path='' as $$
declare
  access_allowed boolean:=s.active and not s.manual_hold and s.agreement_current and s.state<>'past_due';
  history jsonb;
  notices jsonb;
begin
  if p_paid_only then
    if p_role<>'member' then raise exception 'forbidden'; end if;
    return jsonb_build_object('paid_access',access_allowed);
  end if;
  select jsonb_agg(h.item order by h.seq desc) into history from (
    select a.seq,jsonb_build_object('id',a.id,'invoice_id',a.invoice_id,'at',coalesce(a.finished_at,a.started_at),
      'status',a.status,'amount_cents',i.amount_cents,'currency',i.currency,'kind',p.kind,
      'receipt_id',l.receipt_id,'last4',c.last4,'due_at',i.due_at) as item
    from recovery26.attempts a join recovery26.invoices i on i.id=a.invoice_id
    join recovery26.cards c on c.member=a.member and c.version=a.version
    join recovery26.permits p on p.id=a.permit_id
    left join recovery26.postings l on l.attempt_id=a.id
    where a.member=s.member order by a.seq desc limit 50
  ) h;
  select jsonb_agg(n.item order by n.queued_at desc) into notices from (
    select o.queued_at,jsonb_build_object('id',o.id,'at',o.queued_at,'status',o.status,'kind',o.kind) as item
      from recovery26.outbox o where o.member=s.member order by o.queued_at desc limit 50
  ) n;
  return jsonb_build_object('role',p_role,'member_label','Synthetic member','accelerated',s.day_seconds=60,
    'state',case when s.locked then 'review' else s.state end,'paid_access',access_allowed,
    'amount_cents',s.amount_cents,'currency',s.currency,'invoice_id',s.invoice_id,'due_at',s.due_at,
    'next_retry_at',case when s.next_day>0 and s.version=s.declined_version and not s.locked then s.next_at end,
    'card',case when s.version>0 then jsonb_build_object('last4',s.last4,'version',s.version,
      'expiry',to_char(s.expires_at-1,'YYYY-MM')) end,
    'prior_decline',s.prior_decline,'history',coalesce(history,'[]'::jsonb),'notices',coalesce(notices,'[]'::jsonb),
    'can_recover',p_role='member' and exists(select from recovery26.eligible e where e.member=s.member and e.kind='recover'),
    'can_retry',p_role='staff' and exists(select from recovery26.eligible e where e.member=s.member and e.kind='manual'),
    'can_resend',p_role='staff' and not s.locked and s.prior_decline is not null
      and not exists(select from recovery26.outbox o where o.invoice_id=s.invoice_id and o.kind='resend'));
end
$$;

-- Operator-only reconciliation uses the same validation and posting logic.
-- No public RPC can pass p_reconcile=true or release an unknown outcome.
create function recovery26.complete(p_action text,d jsonb,p_reconcile boolean default false)
returns jsonb language plpgsql set search_path='' as $$
declare
  ref uuid:=(d->>'id')::uuid;
  result text:=d->>'status';
  digest bytea:=sha256(convert_to(d::text,'UTF8'));
  owner_id uuid;
  s recovery26.current_cycle;
  a recovery26.attempts;
  x recovery26.replacements;
  t timestamptz;
  expiry date;
  next_slot int;
  final_failure boolean;
begin
  if result is null or result not in ('success','declined','unknown') or (p_reconcile and result='unknown')
    then raise exception 'bad_outcome'; end if;
  if p_action='finish' then
    select member into strict owner_id from recovery26.attempts where id=ref;
  elsif p_action='replace_finish' then
    select member into strict owner_id from recovery26.replacements where id=ref;
  else raise exception 'bad_action'; end if;
  perform from recovery26.accounts where member=owner_id for update;
  select * into strict s from recovery26.current_cycle where member=owner_id;
  t:=recovery26.wall_time();
  if p_action='replace_finish' then
    select * into strict x from recovery26.replacements where id=ref for update;
    if x.result_digest=digest then return '{"ok":true,"duplicate":true}'; end if;
    if x.invoice_id<>s.invoice_id or x.base_version<>s.version or
       (x.status<>'processing' and not (p_reconcile and x.status='unknown'))
      then raise exception 'replacement_conflict'; end if;
    if result='success' then
      if d-array['id','status','vault_id','initial_transaction','last4','expiry']<>'{}'
          or jsonb_typeof(d->'last4') is distinct from 'string'
          or coalesce(d->>'expiry','') !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'
        then raise exception 'bad_card'; end if;
      expiry:=((d->>'expiry'||'-01')::date+interval '1 month')::date;
      if expiry<=t or expiry>t+interval '25 years' or d->>'vault_id'=s.vault_id
          or exists(select from recovery26.postings where transaction_id=d->>'initial_transaction')
        then raise exception 'bad_card'; end if;
      insert into recovery26.cards(member,version,change_id,vault_id,initial_transaction,last4,expires_at)
        values(owner_id,s.version+1,ref,d->>'vault_id',d->>'initial_transaction',d->>'last4',expiry);
      update recovery26.permits set revoked=true where invoice_id=s.invoice_id and not revoked;
      update recovery26.outbox set status='cancelled' where member=owner_id and kind='expiry' and status='queued';
    elsif d-array['id','status']<>'{}' then raise exception 'bad_outcome'; end if;
    update recovery26.replacements set status=result,result_digest=digest where id=ref;
    if result='success' then perform recovery26.refresh_armed(owner_id); end if;
    return jsonb_build_object('ok',true,'status',result);
  end if;

  select * into strict a from recovery26.attempts where id=ref for update;
  if a.result_digest=digest then return '{"ok":true,"duplicate":true}'; end if;
  if a.invoice_id<>s.invoice_id or a.version<>s.version or
     (a.status<>'processing' and not (p_reconcile and a.status='unknown'))
    then raise exception 'attempt_conflict'; end if;
  if result='success' then
    if d-array['id','status','transaction_id','query_verified','amount_cents','currency']<>'{}'
        or d->'query_verified' is distinct from 'true'::jsonb
        or d->'amount_cents' is distinct from to_jsonb(s.amount_cents)
        or d->>'currency' is distinct from s.currency
        or exists(select from recovery26.cards where initial_transaction=d->>'transaction_id')
      then raise exception 'payment_mismatch'; end if;
    insert into recovery26.postings(invoice_id,attempt_id,transaction_id,amount_cents,currency,paid_at)
      values(s.invoice_id,ref,d->>'transaction_id',s.amount_cents,s.currency,t);
    update recovery26.invoices set state='paid',next_day=null where id=s.invoice_id;
    -- Keep the original calendar anchor through month ends and late collection.
    insert into recovery26.invoices(member,cycle,due_at) values(owner_id,s.cycle+1,s.deadline);
    update recovery26.outbox set status='cancelled' where invoice_id=s.invoice_id
      and kind in ('failure','past_due','resend') and status='queued';
  elsif result='declined' then
    if d-array['id','status','category','code','amount_cents','currency']<>'{}'
        or coalesce(d->>'category','') not in ('soft','hard','stop')
        or coalesce(d->>'code','') !~ '^[0-9]{3}$'
        or (d->>'category'='soft' and d->>'code' not in ('202','264'))
        or (d->>'category'='hard' and d->>'code' not in
          ('200','201','202','203','204','220','221','222','223','224','225','226','240','260','263','264'))
        or (d?'amount_cents' and d->'amount_cents' is distinct from to_jsonb(s.amount_cents))
        or (d?'currency' and d->>'currency' is distinct from s.currency)
      then raise exception 'invalid_decline'; end if;
    -- An early staff action never shortens grace or moves the original clock.
    final_failure:=s.state='past_due' or a.started_at>=s.due_at+make_interval(secs=>7*s.day_seconds);
    if not final_failure and d->>'category'='soft' then
      next_slot:=case when a.started_at<s.due_at+make_interval(secs=>3*s.day_seconds) then 3 else 7 end;
    end if;
    update recovery26.invoices set state=case when final_failure then 'past_due' else 'grace' end,
      next_day=next_slot where id=s.invoice_id;
  elsif d-array['id','status']<>'{}' then raise exception 'bad_outcome'; end if;

  update recovery26.attempts set status=result,result_digest=digest,finished_at=t,
    code=d->>'code',category=d->>'category',reconciled_at=case when p_reconcile then t end where id=ref;
  if result<>'unknown' then
    insert into recovery26.outbox(invoice_id,member,version,attempt_id,kind,queued_at)
      values(s.invoice_id,owner_id,s.version,ref,case when result='success' then 'success'
        when final_failure then 'past_due' else 'failure' end,t);
    if result='declined' then perform recovery26.refresh_armed(owner_id); end if;
  end if;
  return jsonb_build_object('ok',true,'status',result);
end
$$;

create function public.rva_recovery26(p_action text,p_actor uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  d jsonb:=p_data;
  op text:=d->>'kind';
  t timestamptz;
  who text;
  owner_id uuid;
  ref uuid;
  ttl timestamptz;
  s recovery26.current_cycle;
  e recovery26.eligible;
  o recovery26.outbox;
  i recovery26.invoices;
  c recovery26.cards;
  n int;
begin
  if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>2048
      or not exists(select from recovery26.config where singleton and enabled and mode='sandbox'
        and project_ref='nqijwrtgnivvkocwqkmh' and merchant='1376550' and processor='ccprocessora' and currency='CAD')
    then raise exception 'unavailable'; end if;

  if p_actor is null then
    if p_action in ('finish','replace_finish') then
      return recovery26.complete(p_action,d);
    elsif p_action='screen_expiry' and d='{}' then
      t:=recovery26.wall_time();
      insert into recovery26.outbox(invoice_id,member,version,kind,queued_at)
        select v.invoice_id,v.member,v.version,'expiry',t from recovery26.current_cycle v
          join recovery26.accounts m on m.member=v.member
        where v.active and v.mandate_active and not v.locked and v.expires_at>t and v.expires_at<=t+interval '30 days'
          and not exists(select from recovery26.outbox b where b.member=v.member and b.version=v.version and b.kind='expiry')
        order by v.expires_at,v.member limit 20 for update of m skip locked
        on conflict do nothing;
      get diagnostics n=row_count;
      return jsonb_build_object('queued',n);
    elsif p_action='mail_claim' and d='{}' then
      select b.* into o from recovery26.outbox b join recovery26.accounts m on m.member=b.member
        where b.status='queued' and m.active order by b.queued_at,b.id limit 1 for update of m,b skip locked;
      if not found then return null; end if;
      select * into strict i from recovery26.invoices where id=o.invoice_id;
      select * into strict c from recovery26.cards where member=o.member and version=o.version;
      update recovery26.outbox set status='sending',claimed_at=recovery26.wall_time() where id=o.id;
      return jsonb_build_object('id',o.id,'kind',o.kind,'recipient','test_inbox','invoice_id',o.invoice_id,
        'amount_cents',i.amount_cents,'currency',i.currency,'due_at',i.due_at,'attempt_id',o.attempt_id,
        'receipt_id',(select receipt_id from recovery26.postings where attempt_id=o.attempt_id),
        'next_retry_at',(select v.next_at from recovery26.current_cycle v
          where v.invoice_id=o.invoice_id and v.next_day>0 and v.version=o.version and not v.locked),
        'card',jsonb_build_object('last4',c.last4,'expiry',to_char(c.expires_at-1,'YYYY-MM'),'version',c.version));
    elsif p_action='mail_finish' and d-array['id','status','message_id']='{}'
        and d->>'status' in ('sent','failed','unknown') then
      select * into strict o from recovery26.outbox where id=(d->>'id')::uuid for update;
      if o.status=d->>'status' and o.message_id is not distinct from d->>'message_id'
        then return '{"ok":true,"duplicate":true}'; end if;
      if o.status<>'sending' then raise exception 'mail_conflict'; end if;
      update recovery26.outbox set status=d->>'status',message_id=d->>'message_id',
        finished_at=recovery26.wall_time() where id=o.id;
      return '{"ok":true}';
    elsif (p_action='due' and d='{}') or (p_action='claim' and op='auto'
        and d-array['kind','invoice_id','prior_decline']='{}') then
      select m.member into owner_id from recovery26.accounts m join recovery26.eligible v on v.member=m.member
        where v.kind='auto' and (not d?'invoice_id' or v.invoice_id=(d->>'invoice_id')::uuid)
          and (not d?'prior_decline' or v.prior_decline is not distinct from (d->>'prior_decline')::uuid)
        order by v.next_at,m.member limit 1 for update of m skip locked;
      if not found then return null; end if;
      who:='worker';
      op:='auto';
    else raise exception 'forbidden'; end if;
  else
    select a.member,a.scope into owner_id,who from recovery26.actors a
      join recovery26.accounts m on a.member=m.member where a.actor=p_actor and a.enabled and m.active
      for update of m,a;
    if not found then raise exception 'forbidden'; end if;
  end if;
  select * into strict s from recovery26.current_cycle where member=owner_id;
  t:=recovery26.wall_time();
  if p_action in ('status','paid') and d='{}' then
    return recovery26.snapshot(s,who,p_action='paid');
  elsif p_action='replace_claim' and who='member' and d-array['consent','version','request_id']='{}' then
    if d->'consent' is distinct from 'true'::jsonb or d->'version' is distinct from to_jsonb(s.version)
      or d->>'request_id' is null or s.locked or not s.agreement_current or not s.mandate_active
      or exists(select from recovery26.replacements where request_id=(d->>'request_id')::uuid)
      then raise exception 'card_conflict'; end if;
    ttl:=t+interval '2 minutes';
    insert into recovery26.replacements(invoice_id,member,request_id,base_version,consent_at,expires_at)
      values(s.invoice_id,owner_id,(d->>'request_id')::uuid,s.version,t,ttl) returning id into ref;
    return jsonb_build_object('id',ref,'version',s.version,'expires_at',ttl,'invoice_id',s.invoice_id,
      'merchant','1376550','processor','ccprocessora','currency','CAD','amount_cents',s.amount_cents);
  elsif p_action='resend' and who='staff' and d-array['prior_decline','invoice_id']='{}' then
    if s.locked or s.prior_decline is null or s.prior_decline is distinct from (d->>'prior_decline')::uuid
        or (d?'invoice_id' and s.invoice_id is distinct from (d->>'invoice_id')::uuid)
        or exists(select from recovery26.outbox where invoice_id=s.invoice_id and kind='resend')
      then raise exception 'resend_conflict'; end if;
    insert into recovery26.outbox(invoice_id,member,version,attempt_id,kind,queued_at,actor)
      values(s.invoice_id,owner_id,s.version,s.prior_decline,'resend',t,p_actor) returning id into ref;
    return jsonb_build_object('ok',true,'id',ref);
  elsif p_action in ('claim','due') and (
      (who='worker' and op='auto') or
      (p_action='claim' and ((who='member' and op='recover') or (who='staff' and op='manual'))
        and d-array['kind','invoice_id','prior_decline']='{}' and s.invoice_id=(d->>'invoice_id')::uuid
        and s.prior_decline=(d->>'prior_decline')::uuid)) then
    select * into e from recovery26.eligible v where v.member=owner_id and v.kind=op
      and (not d?'invoice_id' or v.invoice_id=(d->>'invoice_id')::uuid)
      and (not d?'prior_decline' or v.prior_decline is not distinct from (d->>'prior_decline')::uuid);
    if not found then
      if who='worker' then return null; end if;
      raise exception 'not_eligible';
    end if;
    if p_action='due' then return jsonb_build_object('invoice_id',e.invoice_id,'prior_decline',e.prior_decline); end if;
    ttl:=least(e.permit_expires,e.deadline,e.expires_at,t+interval '2 minutes');
    if ttl<=recovery26.wall_time() then raise exception 'permit_expired'; end if;
    insert into recovery26.attempts(member,invoice_id,version,permit_id,actor,started_at)
      values(owner_id,e.invoice_id,e.version,e.permit_id,p_actor,t) returning id into ref;
    update recovery26.permits set revoked=true where invoice_id=e.invoice_id and id<>e.permit_id and not revoked;
    return jsonb_build_object('id',ref,'invoice_id',e.invoice_id,'kind',e.kind,'expires_at',ttl,'due_at',e.due_at,
      'prior_decline',e.prior_decline,'vault_id',e.vault_id,'initial_transaction',e.initial_transaction,
      'version',e.version,'amount_cents',e.amount_cents,'currency',e.currency,'merchant','1376550','processor','ccprocessora');
  end if;
  raise exception 'forbidden';
end
$$;

do $private$
declare rel text;
begin
  for rel in select tablename from pg_catalog.pg_tables where schemaname='recovery26' loop
    execute format('alter table recovery26.%I enable row level security',rel);
  end loop;
end
$private$;
revoke all on all tables in schema recovery26 from public,anon,authenticated,service_role;
revoke all on all sequences in schema recovery26 from public,anon,authenticated,service_role;
revoke all on all functions in schema recovery26 from public,anon,authenticated,service_role;
revoke all on function public.rva_recovery26(text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.rva_recovery26(text,uuid,jsonb) to service_role;
