begin;

-- Keep the plan catalog and the subscription's accepted billing terms independent.
alter table public.billing_plans alter column currency set default 'CAD';
create function private.guard_staff_billing_plan() returns trigger
language plpgsql set search_path='' as $$
begin
  if tg_op='UPDATE' and (old.amount_cents,old.currency,old.billing_interval,old.interval_count)
     is not distinct from (new.amount_cents,new.currency,new.billing_interval,new.interval_count) then
    return new;
  end if;
  if new.currency<>'CAD' or new.amount_cents not between 1 and 2000000000
    or not ((new.billing_interval='monthly' and new.interval_count=1)
      or (new.billing_interval='custom' and new.interval_count between 2 and 120))
  then raise exception 'Use a positive CAD amount and a billing interval in months'; end if;
  return new;
end;
$$;
create trigger guard_staff_billing_plan before insert or update on public.billing_plans
  for each row execute function private.guard_staff_billing_plan();

create table private.nmi_billing_schedules (
  subscription_id uuid primary key references public.membership_subscriptions(id),
  payer_email text not null,
  plan_name text not null,
  billing_interval text not null check (billing_interval in ('monthly','custom')),
  interval_months integer not null check (interval_months between 1 and 120),
  amount_cents integer not null check (amount_cents>0),
  grace_days integer not null check (grace_days>=0),
  token_hash text unique check (token_hash ~ '^[a-f0-9]{64}$'),
  token_expires_at timestamptz,
  consent_at timestamptz,
  cycle integer not null default 1 check (cycle>0),
  billing_anchor timestamptz,
  anchor_cycle integer,
  period_due_at timestamptz,
  current_attempt_id uuid unique references private.nmi_payment_attempts(id),
  vault_id text check (vault_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  initial_transaction_id text check (initial_transaction_id ~ '^[0-9]{1,40}$'),
  failure_category text,
  check ((vault_id is null)=(initial_transaction_id is null)),
  check ((billing_anchor is null)=(anchor_cycle is null)),
  check ((token_hash is null)=(token_expires_at is null))
);
alter table private.nmi_billing_schedules enable row level security;
revoke all on private.nmi_billing_schedules from public,anon,authenticated,service_role;

create table private.nmi_billing_history (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references private.nmi_billing_schedules(subscription_id),
  cycle integer not null,
  action text not null,
  occurred_at timestamptz not null default now(),
  recorded_by uuid references auth.users(id) on delete set null,
  amount_cents integer,
  note text,
  attempt_id uuid references private.nmi_payment_attempts(id)
);
create unique index nmi_billing_one_external_per_cycle on private.nmi_billing_history(subscription_id,cycle)
  where action='external_payment';
create unique index nmi_billing_one_history_event_per_attempt on private.nmi_billing_history(attempt_id,action)
  where attempt_id is not null;
alter table private.nmi_billing_history enable row level security;
revoke all on private.nmi_billing_history from public,anon,authenticated,service_role;

create or replace view public.my_billing_summary with (security_invoker=false, security_barrier=true) as
  select s.id subscription_id,coalesce(n.plan_name,p.name) billing_plan_name,
    coalesce(n.billing_interval,p.billing_interval) billing_interval,
    coalesce(n.interval_months,p.interval_count) interval_count,coalesce(n.amount_cents,p.amount_cents) amount_cents,
    case when n.subscription_id is not null then 'CAD' else p.currency end currency,
    case when n.subscription_id is null then p.commitment_months end commitment_months,
    s.status,s.started_at,s.next_charge_at,s.commitment_ends_at,s.grace_period_ends_at,s.failed_payment_count,
    s.last_payment_at,s.cancel_at_period_end
  from public.client_access ca
  join public.membership_subscriptions s on s.contact_id=ca.contact_id
  left join public.billing_plans p on p.id=s.billing_plan_id
  left join private.nmi_billing_schedules n on n.subscription_id=s.id
  where ca.user_id=(select auth.uid());

create or replace view public.my_payment_history with (security_invoker=false, security_barrier=true) as
  select be.id event_id,be.event_type,null::text provider,be.amount_cents,be.currency,be.status,be.occurred_at
  from public.client_access ca join public.billing_events be on be.contact_id=ca.contact_id
  where ca.user_id=(select auth.uid()) and be.event_type in ('payment_succeeded','payment_failed','refund','manual_adjustment')
  union all
  select h.id,case when h.action='external_payment' then 'payment_succeeded' else h.action end,null::text,
    h.amount_cents,'CAD',case h.action when 'payment_failed' then 'failed' when 'refund' then 'refunded' else 'paid' end,h.occurred_at
  from public.client_access ca
  join public.membership_subscriptions s on s.contact_id=ca.contact_id
  join private.nmi_billing_history h on h.subscription_id=s.id
  where ca.user_id=(select auth.uid()) and h.action in ('external_payment','payment_succeeded','payment_failed','refund')
  order by occurred_at desc;

-- The existing NMI webhook and ledger also handle these attempts. Coaching and enrollment retain their own foreign keys.
alter table private.nmi_payment_attempts
  add column billing_subscription_id uuid references private.nmi_billing_schedules(subscription_id),
  drop constraint nmi_payment_attempts_check1,
  drop constraint nmi_payment_attempts_check2,
  drop constraint nmi_payment_attempts_check5,
  add constraint nmi_attempt_cycle_owner check (
    (membership_cycle is null)=(membership_id is null and billing_subscription_id is null)),
  add constraint nmi_attempt_one_owner check (num_nonnulls(payment_request_id,membership_id,billing_subscription_id)=1),
  add constraint nmi_attempt_membership_purpose check (
    purpose not in ('membership_start','membership_renewal') or membership_id is not null or billing_subscription_id is not null),
  add constraint nmi_attempt_billing_preview check (
    billing_subscription_id is null or (provider_mode='sandbox' and currency='CAD'
      and purpose in ('membership_start','membership_renewal','refund')));
create unique index nmi_active_billing_subscription_attempt
  on private.nmi_payment_attempts(billing_subscription_id,membership_cycle)
  where billing_subscription_id is not null and original_attempt_id is null and status in ('processing','review','succeeded');
create index nmi_billing_subscription_payment_history
  on private.nmi_payment_attempts(billing_subscription_id,original_attempt_id)
  where billing_subscription_id is not null;

-- Keep refunds in the original subscription's ledger while retaining the shared reversal claim and its lock.
create function private.link_nmi_billing_refund() returns trigger
language plpgsql set search_path='' as $$
begin
  select a.billing_subscription_id into new.billing_subscription_id
  from private.nmi_payment_attempts a where a.id=new.original_attempt_id;
  return new;
end;
$$;
create trigger link_nmi_billing_refund before insert on private.nmi_payment_attempts
  for each row when (new.original_attempt_id is not null) execute function private.link_nmi_billing_refund();

create function private.billing_subscription_payments(p_subscription uuid)
returns jsonb language sql stable set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'attempt_id',a.id,'amount_cents',a.amount_cents,'occurred_at',a.occurred_at,
    'can_refund',not reversals.blocks_refund,'refunds',reversals.history
  ) order by a.occurred_at desc,a.id desc),'[]'::jsonb)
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

create function public.staff_billing_subscription_list(p_contact uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if not private.staff_has_permission(actor,'finance.manage') then
    raise exception 'Financial management permission required' using errcode='42501';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(dto) order by dto.next_charge_at nulls last,dto.subscription_id),'[]'::jsonb)
    from (
      select s.id subscription_id,s.membership_id,s.contact_id,trim(concat_ws(' ',c.first_name,c.last_name)) client_name,
        c.email,m.program_code,pc.name program_name,s.billing_plan_id,
        coalesce(n.plan_name,p.name) billing_plan_name,coalesce(n.billing_interval,p.billing_interval) billing_interval,
        coalesce(n.interval_months,p.interval_count) interval_count,coalesce(n.amount_cents,p.amount_cents) amount_cents,
        case when n.subscription_id is not null then 'CAD' else p.currency end currency,
        s.status,s.started_at,s.next_charge_at,s.commitment_ends_at,s.failed_payment_count,s.last_failure_at,
        n.failure_category,s.last_payment_at,s.last_payment_amount_cents,n.subscription_id is not null managed,
        case when p_contact is not null and n.subscription_id is not null
          then private.billing_subscription_payments(n.subscription_id) else '[]'::jsonb end payments,
        n.current_attempt_id is null and n.vault_id is not null and s.status='past_due' can_retry,
        n.current_attempt_id is null and n.vault_id is null and s.status in ('pending','past_due') can_link,
        n.current_attempt_id is null and (s.status='cancelled' or
          (s.status='pending' and n.consent_at is null and n.billing_anchor is null)) and n.subscription_id is not null can_assign,
        n.current_attempt_id is null and (n.period_due_at is null or n.period_due_at<=now()) and
          s.status in ('active','past_due','pending') and n.subscription_id is not null can_external,
        n.current_attempt_id is null and n.vault_id is not null and s.status in ('active','past_due') can_pause,
        n.current_attempt_id is null and n.vault_id is not null and s.status='paused' can_resume,
        coalesce(a.status,'idle')<>'processing' and s.status not in ('completed','cancelled')
          and n.subscription_id is not null can_cancel
      from public.membership_subscriptions s
      join public.contacts c on c.id=s.contact_id
      join public.client_memberships m on m.id=s.membership_id
      left join public.program_catalog pc on pc.program_code=m.program_code
      left join public.billing_plans p on p.id=s.billing_plan_id
      left join private.nmi_billing_schedules n on n.subscription_id=s.id
      left join private.nmi_payment_attempts a on a.id=n.current_attempt_id
      where (p_contact is null or s.contact_id=p_contact)
        and private.staff_action_allowed(actor,'finance.manage',s.contact_id)
    ) dto
  );
end;
$$;

create function private.billing_enrollment_has_autopay(p_membership uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.client_memberships m
    join private.payment_requests r on r.activation_id=m.activation_id and r.contact_id=m.primary_contact_id
    where m.id=p_membership and r.product='program_plan' and r.plan='monthly'
      and r.merchant_route='CA_NMI' and r.provider_mode='sandbox'
      and r.status not in ('voided','refunded','expired','cancelled')
      and coalesce(r.recurring_state,'')<>'cancelled'
      and (r.expires_at is null or r.expires_at>now() or r.recurring_state in ('active','subscription_processing','attention'))
  );
$$;

-- Serialize creation with plan assignment so the same enrollment cannot acquire two renewal schedules.
create function private.guard_enrollment_renewal_overlap() returns trigger
language plpgsql security definer set search_path='' as $$
declare target_membership uuid;
begin
  select id into target_membership from public.client_memberships
    where activation_id=new.activation_id and primary_contact_id=new.contact_id
    order by created_at desc,id desc limit 1 for update;
  if exists (
    select 1 from public.membership_subscriptions s
    join private.nmi_billing_schedules n on n.subscription_id=s.id
    where s.membership_id=target_membership and s.status not in ('completed','cancelled')
  ) then raise exception 'billing_enrollment_autopay_exists'; end if;
  return new;
end;
$$;
create trigger guard_enrollment_renewal_overlap before insert on private.payment_requests
  for each row when (new.product='program_plan' and new.plan='monthly' and new.provider_mode='sandbox'
    and new.merchant_route='CA_NMI') execute function private.guard_enrollment_renewal_overlap();

create function private.billing_subscription_summary(s public.membership_subscriptions,n private.nmi_billing_schedules)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('subscription_id',s.id,'status',s.status,'billing_plan_name',n.plan_name,
    'amount_cents',n.amount_cents,'currency','CAD','interval_count',n.interval_months,
    'next_charge_at',s.next_charge_at,'started_at',s.started_at,'failure_category',n.failure_category,
    'payment_in_progress',n.current_attempt_id is not null,
    'can_pay',n.current_attempt_id is null and n.vault_id is null and s.status in ('pending','past_due')
      and (n.period_due_at is null or n.period_due_at<=now()));
$$;

create function private.billing_subscription_paid(
  s public.membership_subscriptions,n private.nmi_billing_schedules,p_paid_at timestamptz
)
returns void language plpgsql security definer set search_path='' as $$
declare anchor timestamptz:=coalesce(n.billing_anchor,p_paid_at);
  anchor_index integer:=coalesce(n.anchor_cycle,n.cycle);
  next_due timestamptz;
begin
  next_due:=anchor + make_interval(months => (n.cycle-anchor_index+1)*n.interval_months);
  if next_due<=greatest(now(),p_paid_at) then
    anchor:=greatest(now(),p_paid_at);
    anchor_index:=n.cycle;
    next_due:=anchor + make_interval(months => n.interval_months);
  end if;
  update private.nmi_billing_schedules set cycle=n.cycle+1,billing_anchor=anchor,
    anchor_cycle=anchor_index,period_due_at=next_due,current_attempt_id=null,failure_category=null
    where subscription_id=s.id;
  update public.membership_subscriptions set
    status=case when n.vault_id is null then 'pending' else 'active' end,
    last_payment_at=p_paid_at,last_payment_amount_cents=n.amount_cents,
    started_at=coalesce(started_at,p_paid_at),
    current_period_start=coalesce(n.period_due_at,p_paid_at),current_period_end=next_due,
    next_charge_at=case when n.vault_id is not null then next_due end,
    failed_payment_count=0,grace_period_ends_at=null,updated_at=now()
    where id=s.id;
end;
$$;

create function private.nmi_billing_outcome() returns trigger
language plpgsql security definer set search_path='' as $$
declare n private.nmi_billing_schedules;
  s public.membership_subscriptions;
  category text;
begin
  if new.original_attempt_id is not null then
    if new.status='succeeded' then
      insert into private.nmi_billing_history(subscription_id,cycle,action,occurred_at,amount_cents,attempt_id)
        values(new.billing_subscription_id,new.membership_cycle,'refund',new.occurred_at,new.amount_cents,new.id)
        on conflict do nothing;
    end if;
    return new;
  end if;
  select * into strict n from private.nmi_billing_schedules where subscription_id=new.billing_subscription_id for update;
  if n.current_attempt_id is distinct from new.id or n.cycle<>new.membership_cycle then return new; end if;
  select * into strict s from public.membership_subscriptions where id=n.subscription_id for update;
  if new.status='succeeded' then
    insert into private.nmi_billing_history(subscription_id,cycle,action,occurred_at,amount_cents,attempt_id)
      values(s.id,n.cycle,'payment_succeeded',new.occurred_at,new.amount_cents,new.id) on conflict do nothing;
  end if;
  if s.status='cancelled' then
    if new.status in ('succeeded','failed') then
      update private.nmi_billing_schedules set current_attempt_id=null where subscription_id=s.id;
    end if;
    return new;
  end if;
  if new.status='succeeded' and (n.vault_id is not null or new.vault_id is not null) then
    update private.nmi_billing_schedules set
      vault_id=coalesce(new.vault_id,n.vault_id),
      initial_transaction_id=case when new.vault_id is not null then new.provider_transaction_id else n.initial_transaction_id end
      where subscription_id=s.id returning * into n;
    perform private.billing_subscription_paid(s,n,new.occurred_at);
    return new;
  end if;
  category:=case
    when new.status='succeeded' then 'payment_method_pending_verification'
    when new.status='review' then 'payment_under_review'
    when new.failure_code in ('nmi_261','nmi_262','nmi_263') then 'payment_method_unavailable'
    when new.failure_code='nmi_202' then 'insufficient_funds'
    else 'payment_declined' end;
  update private.nmi_billing_schedules set failure_category=category,
    current_attempt_id=case when new.status='failed' then null else new.id end where subscription_id=s.id;
  update public.membership_subscriptions set status='past_due',next_charge_at=null,last_failure_at=now(),
    failed_payment_count=failed_payment_count+case when new.status='failed' then 1 else 0 end,
    grace_period_ends_at=coalesce(grace_period_ends_at,now()+make_interval(days=>n.grace_days)),updated_at=now()
    where id=s.id;
  if new.status='failed' then
    insert into private.nmi_billing_history(subscription_id,cycle,action,occurred_at,note,attempt_id)
      values(s.id,n.cycle,'payment_failed',new.occurred_at,category,new.id);
  end if;
  return new;
end;
$$;
create trigger nmi_billing_outcome after update of status,vault_id on private.nmi_payment_attempts
  for each row when (new.billing_subscription_id is not null
    and (old.status is distinct from new.status or old.vault_id is distinct from new.vault_id))
  execute function private.nmi_billing_outcome();

create function public.nmi_billing_subscription_command(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=(p_data->>'actor_id')::uuid;
  target_id uuid:=(p_data->>'subscription_id')::uuid;
  c public.contacts;
  m public.client_memberships;
  p public.billing_plans;
  s public.membership_subscriptions;
  n private.nmi_billing_schedules;
  a private.nmi_payment_attempts;
  province text;
  audit_action text;
  receipt_at timestamptz;
  method_note text;
  consent_cents integer;
begin
  if p_data->>'provider_mode' is distinct from 'sandbox'
    or not exists(select 1 from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
    or jsonb_typeof(p_data->'sandbox_recipients') is distinct from 'array'
  then raise exception 'payments_unavailable'; end if;

  if p_action like 'staff_%' and not private.staff_has_permission(actor,'finance.manage') then
    raise exception 'Financial management permission required' using errcode='42501';
  end if;

  if p_action in ('staff_refund_context','staff_refund_claim') then
    select a0.* into a
    from private.nmi_payment_attempts a0
    join private.nmi_billing_schedules schedule on schedule.subscription_id=a0.billing_subscription_id
    where a0.id=(p_data->>'attempt_id')::uuid and a0.billing_subscription_id=target_id
      and a0.contact_id=(p_data->>'contact_id')::uuid and a0.status='succeeded' and a0.original_attempt_id is null
      and (p_data->'sandbox_recipients') ? schedule.payer_email
      and private.staff_action_allowed(actor,'finance.manage',a0.contact_id);
    if a.id is null then raise exception 'reversal_not_available' using errcode='42501'; end if;
    return public.nmi_payment_command(
      case p_action when 'staff_refund_context' then 'reversal_context' else 'reversal_claim' end,
      jsonb_build_object('actor_id',actor,'attempt_id',a.id,'purpose','refund','provider_mode','sandbox',
        'reason',p_data->'reason')
    );
  end if;

  if p_action='review_stale' then
    for a in select * from private.nmi_payment_attempts where billing_subscription_id is not null
      and status='processing' and created_at<now()-interval '2 minutes'
      order by created_at,id limit 10 for update skip locked
    loop
      perform private.nmi_apply_outcome(a,jsonb_build_object('provider_mode','sandbox',
        'currency','CAD','amount_cents',a.amount_cents,'status','review'));
    end loop;
    return null;
  end if;

  if p_action='staff_assign' then
    select * into m from public.client_memberships where id=(p_data->>'membership_id')::uuid for update;
    if m.id is null or not private.staff_action_allowed(actor,'finance.manage',m.primary_contact_id) then
      raise exception 'Financial management permission required' using errcode='42501';
    end if;
    if m.status in ('cancelled','completed') then raise exception 'billing_subscription_unavailable'; end if;
    select * into p from public.billing_plans where id=(p_data->>'billing_plan_id')::uuid for share;
    if not found or not p.active or p.currency<>'CAD' or p.amount_cents not between 1 and 2000000000
      or not ((p.billing_interval='monthly' and p.interval_count=1)
        or (p.billing_interval='custom' and p.interval_count between 2 and 120))
      or (p.program_code is not null and p.program_code<>m.program_code)
    then raise exception 'billing_plan_unavailable'; end if;
    if private.billing_enrollment_has_autopay(m.id) then raise exception 'billing_enrollment_autopay_exists'; end if;

    select * into strict c from public.contacts where id=m.primary_contact_id for share;
    province:=private.coaching_province(c.state);
    if private.normalized_contact_market(c.country) is distinct from 'CA' or coalesce(province,'QC')='QC'
      or c.email is null or not ((p_data->'sandbox_recipients') ? lower(c.email))
    then raise exception 'billing_subscription_unavailable'; end if;
    if p_data->>'token_hash' is null then raise exception 'invalid_request'; end if;

    select * into s from public.membership_subscriptions where membership_id=m.id;
    if found then
      select * into n from private.nmi_billing_schedules where subscription_id=s.id for update;
      select * into strict s from public.membership_subscriptions where id=s.id for update;
      if n.subscription_id is null or n.current_attempt_id is not null or n.vault_id is not null
        or s.status not in ('pending','cancelled')
        or (s.status='pending' and (n.consent_at is not null or n.billing_anchor is not null))
      then raise exception 'billing_subscription_unavailable'; end if;
      update public.membership_subscriptions set billing_plan_id=p.id,status='pending',started_at=null,
        current_period_start=null,current_period_end=null,next_charge_at=null,commitment_ends_at=m.commitment_ends_at,cancelled_at=null,
        failed_payment_count=0,last_failure_at=null,grace_period_ends_at=null,
        last_payment_at=null,last_payment_amount_cents=null,updated_at=now()
        where id=s.id returning * into s;
      update private.nmi_billing_schedules set payer_email=lower(c.email),plan_name=p.name,
        billing_interval=p.billing_interval,interval_months=p.interval_count,amount_cents=p.amount_cents,grace_days=p.grace_days,
        token_hash=p_data->>'token_hash',token_expires_at=now()+interval '14 days',consent_at=null,billing_anchor=null,
        anchor_cycle=null,period_due_at=null,cycle=cycle+case when n.consent_at is null then 0 else 1 end,
        failure_category=null where subscription_id=s.id returning * into n;
    else
      insert into public.membership_subscriptions(membership_id,contact_id,billing_plan_id,created_by,commitment_ends_at)
        values(m.id,c.id,p.id,actor,m.commitment_ends_at) returning * into s;
      insert into private.nmi_billing_schedules(subscription_id,payer_email,plan_name,billing_interval,interval_months,
        amount_cents,grace_days,token_hash,token_expires_at)
        values(s.id,lower(c.email),p.name,p.billing_interval,p.interval_count,p.amount_cents,p.grace_days,
          p_data->>'token_hash',now()+interval '14 days') returning * into n;
    end if;
    insert into private.nmi_billing_history(subscription_id,cycle,action,recorded_by,amount_cents,note)
      values(s.id,n.cycle,'plan_assigned',actor,n.amount_cents,p.name);
    return private.billing_subscription_summary(s,n);
  end if;

  if p_action='due_claim' then
    select schedule.* into n from private.nmi_billing_schedules schedule
      join public.membership_subscriptions ms on ms.id=schedule.subscription_id
      where ms.status='active' and schedule.vault_id is not null and schedule.current_attempt_id is null
        and schedule.period_due_at<=now() and (p_data->'sandbox_recipients') ? schedule.payer_email
      order by schedule.period_due_at,schedule.subscription_id limit 1 for update of schedule skip locked;
    if not found then return null; end if;
  elsif p_action like 'staff_%' then
    select * into n from private.nmi_billing_schedules where subscription_id=target_id for update;
  else
    select * into n from private.nmi_billing_schedules
      where token_hash=p_data->>'token_hash' and token_expires_at>now() for update;
  end if;
  if n.subscription_id is null then raise exception 'link_unavailable'; end if;

  select * into strict s from public.membership_subscriptions where id=n.subscription_id for update;
  if p_action like 'staff_%' and not private.staff_action_allowed(actor,'finance.manage',s.contact_id) then
    raise exception 'Financial management permission required' using errcode='42501';
  end if;
  if not ((p_data->'sandbox_recipients') ? n.payer_email) then raise exception 'link_unavailable'; end if;
  if p_action='summary' then return private.billing_subscription_summary(s,n); end if;
  if n.current_attempt_id is not null then
    select * into strict a from private.nmi_payment_attempts where id=n.current_attempt_id;
    if p_action<>'staff_cancel' or a.status='processing' then raise exception 'payment_processing'; end if;
  end if;

  if p_action='staff_link' then
    if n.vault_id is not null or s.status not in ('pending','past_due') or p_data->>'token_hash' is null then
      raise exception 'billing_subscription_unavailable';
    end if;
    update private.nmi_billing_schedules set token_hash=p_data->>'token_hash',token_expires_at=now()+interval '14 days'
      where subscription_id=s.id returning * into n;
    return private.billing_subscription_summary(s,n);
  end if;

  if p_action='staff_external' then
    if s.status not in ('active','past_due','pending') or n.period_due_at>now() then
      raise exception 'billing_subscription_not_due';
    end if;
    receipt_at:=(p_data->>'received_at')::timestamptz;
    method_note:=trim(p_data->>'method_note');
    if (p_data->>'amount_cents')::integer is distinct from n.amount_cents or receipt_at is null or receipt_at>now()
      or coalesce(length(method_note),0) not between 2 and 240
    then raise exception 'billing_external_amount_invalid'; end if;
    insert into private.nmi_billing_history(subscription_id,cycle,action,occurred_at,recorded_by,amount_cents,note)
      values(s.id,n.cycle,'external_payment',receipt_at,actor,n.amount_cents,method_note);
    perform private.billing_subscription_paid(s,n,receipt_at);
    select * into strict s from public.membership_subscriptions where id=n.subscription_id;
    select * into strict n from private.nmi_billing_schedules where subscription_id=s.id;
    return private.billing_subscription_summary(s,n);
  end if;

  if p_action in ('staff_pause','staff_resume','staff_cancel') then
    case p_action
      when 'staff_pause' then
        if s.status not in ('active','past_due') or n.vault_id is null then raise exception 'billing_subscription_unavailable'; end if;
        update public.membership_subscriptions set status='paused',next_charge_at=null,updated_at=now() where id=s.id returning * into s;
        audit_action:='paused';
      when 'staff_resume' then
        if s.status<>'paused' or n.vault_id is null then raise exception 'billing_subscription_unavailable'; end if;
        update public.membership_subscriptions set status='active',next_charge_at=n.period_due_at,updated_at=now() where id=s.id returning * into s;
        audit_action:='resumed';
      when 'staff_cancel' then
        if s.status in ('completed','cancelled') then raise exception 'billing_subscription_unavailable'; end if;
        update private.nmi_billing_schedules set token_hash=null,token_expires_at=null,vault_id=null,
          initial_transaction_id=null,period_due_at=null,current_attempt_id=case when a.status='review' then a.id end
          where subscription_id=s.id returning * into n;
        update public.membership_subscriptions set status='cancelled',cancelled_at=now(),next_charge_at=null,
          updated_at=now() where id=s.id returning * into s;
        audit_action:='cancelled';
    end case;
    insert into private.nmi_billing_history(subscription_id,cycle,action,recorded_by)
      values(s.id,n.cycle,audit_action,actor);
    return private.billing_subscription_summary(s,n);
  end if;

  if p_action not in ('checkout','token_claim','due_claim','staff_charge_due','staff_retry') then
    raise exception 'invalid_request';
  end if;
  if p_action in ('checkout','token_claim') and (n.vault_id is not null or s.status not in ('pending','past_due')
    or n.period_due_at>now()) then raise exception 'nothing_due'; end if;
  if p_action in ('due_claim','staff_charge_due','staff_retry') and (n.vault_id is null
    or n.period_due_at is null or n.period_due_at>now()
    or (p_action='staff_retry' and s.status<>'past_due')
    or (p_action<>'staff_retry' and s.status<>'active'))
  then raise exception 'billing_subscription_not_due'; end if;

  select * into strict c from public.contacts where id=s.contact_id for share;
  select * into strict m from public.client_memberships where id=s.membership_id;
  province:=private.coaching_province(c.state);
  if private.normalized_contact_market(c.country) is distinct from 'CA' or coalesce(province,'QC')='QC'
    or lower(c.email) is distinct from n.payer_email or m.status in ('cancelled','completed')
    or private.billing_enrollment_has_autopay(m.id) then
    if p_action='due_claim' then
      update private.nmi_billing_schedules set failure_category='billing_details_changed' where subscription_id=s.id;
      update public.membership_subscriptions set status='past_due',next_charge_at=null,last_failure_at=now(),updated_at=now() where id=s.id;
      return null;
    end if;
    raise exception 'billing_subscription_unavailable';
  end if;

  if p_action='checkout' then return jsonb_build_object('payer_email',n.payer_email); end if;
  if p_action='token_claim' then
    consent_cents:=(p_data->>'consent_cents')::integer;
    if p_data->'recurring_consent' is distinct from 'true'::jsonb
      or consent_cents is distinct from n.amount_cents
      or (p_data->>'consent_interval_months')::integer is distinct from n.interval_months
    then raise exception 'consent_required'; end if;
    update private.nmi_billing_schedules set consent_at=now() where subscription_id=s.id;
    insert into private.nmi_billing_history(subscription_id,cycle,action,amount_cents,note)
      values(s.id,n.cycle,'recurring_consent',n.amount_cents,
        'billing-subscription-v1, interval months: '||n.interval_months::text);
  end if;
  insert into private.nmi_payment_attempts(contact_id,billing_subscription_id,membership_cycle,purpose,
    provider_mode,currency,amount_cents)
    values(s.contact_id,s.id,n.cycle,case when p_action='token_claim' then 'membership_start' else 'membership_renewal' end,
      'sandbox','CAD',n.amount_cents) returning * into a;
  update private.nmi_billing_schedules set current_attempt_id=a.id where subscription_id=s.id;
  return jsonb_build_object('attempt',to_jsonb(a),'description',n.plan_name,'payer_email',n.payer_email,'region',province,
    'vault_id',n.vault_id,'initial_transaction_id',n.initial_transaction_id);
end;
$$;

revoke all on function private.guard_staff_billing_plan(),private.nmi_billing_outcome(),private.link_nmi_billing_refund(),
  private.billing_subscription_payments(uuid),
  private.billing_enrollment_has_autopay(uuid),private.guard_enrollment_renewal_overlap(),
  private.billing_subscription_summary(public.membership_subscriptions,private.nmi_billing_schedules),
  private.billing_subscription_paid(public.membership_subscriptions,private.nmi_billing_schedules,timestamptz)
  from public,anon,authenticated,service_role;
revoke all on function public.staff_billing_subscription_list(uuid) from public,anon,service_role;
grant execute on function public.staff_billing_subscription_list(uuid) to authenticated;
revoke all on function public.nmi_billing_subscription_command(text,jsonb) from public,anon,authenticated;
grant execute on function public.nmi_billing_subscription_command(text,jsonb) to service_role;

commit;
