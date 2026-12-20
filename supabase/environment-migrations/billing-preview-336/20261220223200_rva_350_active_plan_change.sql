-- Only the externally verified, non-default billing TEST branch for review #350.
-- Change terms at renewal. Neither proposing nor accepting a change claims a charge.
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
      where name='preview_20261214184259_rva_336_staging_billing_bridge')
    or (select count(*) from pg_constraint where connamespace='private'::regnamespace and convalidated
      and conname in ('preview_attempt_mode','preview_ledger_mode','preview_webhook_mode'))<>3
    or to_regprocedure('private.check_coaching_renewal(uuid,uuid)') is null
    or to_regprocedure('private.nmi_billing_subscription_command(text,jsonb)') is null
  then raise exception 'Isolated TEST billing preview #350 required'; end if;
end;
$guard$;

create table private.nmi_billing_plan_changes (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references private.nmi_billing_schedules(subscription_id),
  cycle integer not null check (cycle>0),
  current_plan_id uuid not null references public.billing_plans(id),
  current_amount_cents integer not null,
  current_interval_count integer not null,
  billing_plan_id uuid not null references public.billing_plans(id),
  billing_plan_name text not null,
  amount_cents integer not null,
  interval_count integer not null,
  grace_days integer not null check (grace_days>=0),
  effective_at timestamptz not null,
  requested_by uuid not null references auth.users(id),
  requested_at timestamptz not null default now(),
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  token_expires_at timestamptz not null,
  status text not null default 'proposed' check (status in ('proposed','scheduled','cancelled','applied')),
  consent_at timestamptz,
  consent_by uuid references auth.users(id),
  check ((consent_by is null)=(consent_at is null) and consent_by is distinct from requested_by),
  cancelled_at timestamptz,
  cancelled_by uuid references auth.users(id),
  applied_at timestamptz,
  check ((current_amount_cents,current_interval_count,amount_cents,interval_count)
    in ((9900,1,26700,3),(26700,3,9900,1))),
  check (current_plan_id<>billing_plan_id),
  check ((status='applied')=(applied_at is not null)),
  check ((status='cancelled')=(cancelled_at is not null)),
  check (status='cancelled' or (status='proposed')=(consent_at is null))
);
alter table private.nmi_billing_plan_changes enable row level security;
revoke all on private.nmi_billing_plan_changes from public,anon,authenticated,service_role;
create unique index nmi_billing_one_open_change on private.nmi_billing_plan_changes(subscription_id)
  where status in ('proposed','scheduled');

-- Reserve an approved monthly switch under the existing per-contact advisory
-- lock. New assignments and competing switches use the same check.
alter function private.check_coaching_renewal(uuid,uuid) rename to check_coaching_before_changes;
create function private.check_coaching_renewal(p_contact uuid,p_membership uuid)
returns void language plpgsql set search_path='' as $$
begin
  perform private.check_coaching_before_changes(p_contact,p_membership);
  if exists (
    select from private.nmi_billing_plan_changes q
    join public.membership_subscriptions s on s.id=q.subscription_id
    where s.contact_id=p_contact and s.membership_id is distinct from p_membership
      and q.status='scheduled' and q.interval_count=1
  ) then raise exception 'billing_enrollment_autopay_exists'; end if;
end;
$$;
revoke all on function private.check_coaching_renewal(uuid,uuid) from public,anon,authenticated,service_role;

-- Resolve only an approved pair from the server catalog. A signed enrollment,
-- standalone coaching account or pending setup cannot enter this change path.
create function private.billing_change_target(s public.membership_subscriptions,n private.nmi_billing_schedules)
returns public.billing_plans language sql stable set search_path='' as $$
  select target.*
  from public.client_memberships m
  join public.contacts c on c.id=m.primary_contact_id
  join public.billing_plans old_plan on old_plan.id=s.billing_plan_id
  join public.billing_plans target on target.plan_key=case old_plan.plan_key
    when 'rva_coaching_monthly' then 'rva_3_month' when 'rva_3_month' then 'rva_coaching_monthly' end
  where m.id=s.membership_id and m.primary_contact_id=s.contact_id and m.activation_id is null
    and m.currency='CAD' and m.status not in ('completed','cancelled')
    and lower(c.email)=n.payer_email and private.normalized_contact_market(c.country)='CA'
    and coalesce(private.coaching_province(c.state),'QC')<>'QC'
    and s.status='active' and s.cancelled_at is null and not s.cancel_at_period_end
    and s.ended_at is null and s.current_period_end=n.period_due_at and s.next_charge_at=n.period_due_at
    and (s.commitment_ends_at is null or s.commitment_ends_at<=n.period_due_at)
    and (m.commitment_ends_at is null or m.commitment_ends_at<=n.period_due_at)
    and n.subscription_id=s.id and n.current_attempt_id is null and n.consent_at is not null
    and n.vault_id is not null and n.initial_transaction_id is not null and n.billing_anchor is not null
    and not private.billing_enrollment_has_autopay(m.id)
    and old_plan.currency='CAD' and old_plan.active and target.currency='CAD' and target.active
    and old_plan.program_code is null and target.program_code is null
    and old_plan.commitment_months=old_plan.interval_count and target.commitment_months=target.interval_count
    and (old_plan.amount_cents,old_plan.interval_count,old_plan.billing_interval)
      =(n.amount_cents,n.interval_months,n.billing_interval)
    and (old_plan.plan_key,n.amount_cents,n.interval_months,n.billing_interval,
          target.amount_cents,target.interval_count,target.billing_interval)
      in (('rva_coaching_monthly',9900,1,'monthly',26700,3,'custom'),
          ('rva_3_month',26700,3,'custom',9900,1,'monthly'))
$$;

-- Explicit projections keep the link hash, staff, payer, and vault private.
create function private.billing_change_quote(q private.nmi_billing_plan_changes)
returns jsonb language sql stable strict set search_path='' set timezone='UTC' as $$
  select jsonb_build_object('change_id',q.id,'status',q.status,
    'billing_plan_name',q.billing_plan_name,'amount_cents',q.amount_cents,'interval_count',q.interval_count,
    'currency','CAD','effective_at',q.effective_at,'current_amount_cents',q.current_amount_cents,
    'current_interval_count',q.current_interval_count)
$$;

alter function public.staff_billing_subscription_list(uuid) set schema private;
revoke all on function private.staff_billing_subscription_list(uuid) from public,anon,authenticated,service_role;
create function public.staff_billing_subscription_list(p_contact uuid default null)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(item || jsonb_build_object(
    'can_change_plan',coalesce(n.period_due_at>now() and q.status is distinct from 'scheduled'
      and private.staff_has_permission(auth.uid(),'finance.view')
      and (private.billing_change_target(s,n)).id is not null,false),
    'plan_change',private.billing_change_quote(q)) order by position),'[]'::jsonb)
  from jsonb_array_elements(private.staff_billing_subscription_list(p_contact))
       with ordinality as scoped(item,position)
  join public.membership_subscriptions s on s.id=(item->>'subscription_id')::uuid
  left join private.nmi_billing_schedules n on n.subscription_id=s.id
  left join private.nmi_billing_plan_changes q on q.subscription_id=s.id
    and (q.status='scheduled' or (q.status='proposed' and q.token_expires_at>now()))
$$;
revoke all on function public.staff_billing_subscription_list(uuid) from public,anon,service_role;
grant execute on function public.staff_billing_subscription_list(uuid) to authenticated;

-- Only service_role can submit verified staff identities and the server's
-- sandbox allowlist. A proposal uses its own short-lived, single-purpose
-- capability. The original setup link cannot authorize a price change.
create function private.billing_plan_change_command(p_action text,p_data jsonb)
returns jsonb language plpgsql set search_path='' set timezone='UTC' as $$
declare
  actor uuid := (p_data->>'actor_id')::uuid;
  staff boolean := p_action in ('staff_change_plan','staff_cancel_change');
  sub_id uuid;
  n private.nmi_billing_schedules;
  s public.membership_subscriptions;
  q private.nmi_billing_plan_changes;
  target public.billing_plans;
begin
  if p_data->>'provider_mode' is distinct from 'sandbox'
     or jsonb_typeof(p_data->'sandbox_recipients') is distinct from 'array'
     or not exists(select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
     or not exists(select from public.app_runtime_config where config_key='client_onboarding' and active
       and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
  then raise exception 'payments_unavailable'; end if;
  if (p_data-array['provider_mode','sandbox_recipients']-case p_action
    when 'staff_change_plan' then array['actor_id','subscription_id','billing_plan_id','token_hash']
    when 'staff_cancel_change' then array['actor_id','subscription_id','change_id']
    when 'change_summary' then array['token_hash']
    when 'confirm_change' then array['actor_id','actor_email','token_hash','change_id','effective_at','recurring_consent','consent_cents','consent_interval_months']
    else array[]::text[] end)<>'{}'::jsonb then raise exception 'invalid_request'; end if;

  if staff then
    sub_id:=(p_data->>'subscription_id')::uuid;
    if private.staff_has_permission(actor,'finance.view') is not true
      or not exists(select from public.membership_subscriptions ms where ms.id=sub_id
        and private.staff_action_allowed(actor,'finance.manage',ms.contact_id))
    then raise exception 'Financial management permission required' using errcode='42501'; end if;
  else
    select subscription_id into sub_id from private.nmi_billing_plan_changes
      where token_hash=p_data->>'token_hash' and status in ('proposed','scheduled') and token_expires_at>now();
    if not found then raise exception 'link_unavailable'; end if;
  end if;

  -- Lock in the same order as the renewal worker, then recheck the exact quote.
  select * into n from private.nmi_billing_schedules where subscription_id=sub_id for update;
  select * into s from public.membership_subscriptions where id=sub_id for update;
  if n.subscription_id is null or s.id is null or not ((p_data->'sandbox_recipients') ? n.payer_email)
    then raise exception 'billing_subscription_unavailable'; end if;
  if staff and private.staff_action_allowed(actor,'finance.manage',s.contact_id) is not true
    then raise exception 'Financial management permission required' using errcode='42501'; end if;
  select * into q from private.nmi_billing_plan_changes
    where subscription_id=sub_id and status in ('proposed','scheduled') for update;
  if not staff and (q.id is null or q.token_hash is distinct from p_data->>'token_hash' or q.token_expires_at<=now())
    then raise exception 'link_unavailable'; end if;

  if p_action='staff_cancel_change' then
    if q.status is distinct from 'proposed' or q.id is distinct from (p_data->>'change_id')::uuid
      then raise exception 'billing_subscription_unavailable'; end if;
    update private.nmi_billing_plan_changes set status='cancelled',cancelled_at=now(),cancelled_by=actor
      where id=q.id returning * into q;
    return private.billing_change_quote(q);
  end if;

  perform from public.client_memberships where id=s.membership_id for share;
  perform from public.contacts where id=s.contact_id for share;
  perform from public.billing_plans where plan_key in ('rva_coaching_monthly','rva_3_month') order by id for share;
  target:=private.billing_change_target(s,n);
  if target.id is null or n.period_due_at<=now() then raise exception 'billing_subscription_unavailable'; end if;

  if p_action='staff_change_plan' then
    if q.status='scheduled' then raise exception 'billing_subscription_unavailable'; end if;
    if target.id is distinct from (p_data->>'billing_plan_id')::uuid then raise exception 'billing_plan_unavailable'; end if;
    if (p_data->>'token_hash') is null or p_data->>'token_hash' !~ '^[a-f0-9]{64}$'
      or exists(select from private.nmi_billing_schedules where token_hash=p_data->>'token_hash')
      then raise exception 'invalid_request'; end if;
    if target.plan_key='rva_coaching_monthly' then perform private.check_coaching_renewal(s.contact_id,s.membership_id); end if;
    update private.nmi_billing_plan_changes set status='cancelled',cancelled_at=now(),cancelled_by=actor
      where id=q.id;
    insert into private.nmi_billing_plan_changes(subscription_id,cycle,current_plan_id,current_amount_cents,
      current_interval_count,billing_plan_id,billing_plan_name,amount_cents,interval_count,grace_days,
      effective_at,requested_by,token_hash,token_expires_at)
    values(s.id,n.cycle,s.billing_plan_id,n.amount_cents,n.interval_months,target.id,target.name,
      target.amount_cents,target.interval_count,target.grace_days,n.period_due_at,actor,p_data->>'token_hash',
      least(now()+interval '14 days',n.period_due_at)) returning * into q;
    return private.billing_change_quote(q);
  end if;

  if (q.cycle,q.current_plan_id,q.current_amount_cents,q.current_interval_count,q.effective_at,
      q.billing_plan_id,q.billing_plan_name,q.amount_cents,q.interval_count,q.grace_days)
    is distinct from (n.cycle,s.billing_plan_id,n.amount_cents,n.interval_months,n.period_due_at,
      target.id,target.name,target.amount_cents,target.interval_count,target.grace_days)
  then raise exception 'link_unavailable'; end if;
  if p_action='change_summary' then return private.billing_change_quote(q); end if;
  -- Staff know the review URL. Its possession is never authority to change
  -- a stored mandate. The service supplies the verified session identity.
  if actor is null or actor=q.requested_by or (q.consent_by is not null and actor<>q.consent_by)
    or lower(trim(p_data->>'actor_email')) is distinct from n.payer_email
    or exists(select from public.staff_access where user_id=actor and status='active')
    or not exists (
      select from public.client_access ca join auth.users u on u.id=ca.user_id
      where ca.user_id=actor and ca.contact_id=s.contact_id and ca.membership_id=s.membership_id
        and ca.status='active' and not ca.needs_onboarding_claim
        and u.email_confirmed_at is not null and lower(trim(u.email))=n.payer_email
        and u.deleted_at is null and not u.is_anonymous and (u.banned_until is null or u.banned_until<=now())
      for share of ca
    )
  then raise exception 'verified_sign_in_required' using errcode='42501'; end if;
  if p_action<>'confirm_change' or p_data->'recurring_consent' is distinct from 'true'::jsonb
    or p_data->'consent_cents' is distinct from to_jsonb(q.amount_cents)
    or p_data->'consent_interval_months' is distinct from to_jsonb(q.interval_count)
    or p_data->>'change_id' is distinct from q.id::text
    or (p_data->>'effective_at')::timestamptz is distinct from q.effective_at
  then raise exception 'consent_required'; end if;
  if q.status='proposed' then
    if target.plan_key='rva_coaching_monthly' then perform private.check_coaching_renewal(s.contact_id,s.membership_id); end if;
    update private.nmi_billing_plan_changes set status='scheduled',consent_at=now(),consent_by=actor where id=q.id returning * into q;
  end if;
  return private.billing_change_quote(q);
end;
$$;

-- Both worker and staff claims arrive here after the core command locks the
-- same schedule and subscription, checks the due time, and validates the payer.
-- Apply inside that claim, before INSERT ... RETURNING supplies the sale amount.
-- A rolled-back or duplicate claim cannot leave a half-applied plan change.
create function private.apply_billing_change_at_renewal()
returns trigger language plpgsql set search_path='' set timezone='UTC' as $$
declare
  n private.nmi_billing_schedules;
  s public.membership_subscriptions;
  q private.nmi_billing_plan_changes;
  target public.billing_plans;
begin
  select * into q from private.nmi_billing_plan_changes
    where subscription_id=new.billing_subscription_id and status in ('proposed','scheduled') for update;
  if not found then return new; end if;
  if q.status='proposed' then
    -- No new mandate. The existing price and cadence continue unchanged.
    update private.nmi_billing_plan_changes set status='cancelled',cancelled_at=now() where id=q.id;
    return new;
  end if;
  select * into strict n from private.nmi_billing_schedules where subscription_id=q.subscription_id for update;
  select * into strict s from public.membership_subscriptions where id=q.subscription_id for update;
  perform from public.client_memberships where id=s.membership_id for share;
  perform from public.billing_plans where plan_key in ('rva_coaching_monthly','rva_3_month') order by id for share;
  target:=private.billing_change_target(s,n);
  if q.consent_at is null or q.consent_by is null
    or (new.provider_mode,new.currency,new.status) is distinct from ('sandbox'::text,'CAD'::text,'processing'::text)
    or (new.contact_id,new.membership_cycle,new.amount_cents) is distinct from (s.contact_id,n.cycle,n.amount_cents)
  then raise exception 'billing_subscription_unavailable'; end if;
  if target.id is null or q.effective_at>now()
    or (q.cycle,q.current_plan_id,q.current_amount_cents,q.current_interval_count,q.effective_at,
      q.billing_plan_id,q.billing_plan_name,q.amount_cents,q.interval_count,q.grace_days)
      is distinct from (n.cycle,s.billing_plan_id,n.amount_cents,n.interval_months,n.period_due_at,
        target.id,target.name,target.amount_cents,target.interval_count,target.grace_days)
  then raise exception using errcode='Z0355',message='billing_subscription_unavailable',detail=q.id::text; end if;
  if target.plan_key='rva_coaching_monthly' then perform private.check_coaching_renewal(s.contact_id,s.membership_id); end if;

  -- Re-anchor at the paid-through boundary for the new interval. Never
  -- rewrite the current period, the original transaction, or stored card.
  update private.nmi_billing_schedules set plan_name=q.billing_plan_name,amount_cents=q.amount_cents,
    billing_interval=target.billing_interval,interval_months=q.interval_count,grace_days=q.grace_days,
    billing_anchor=q.effective_at,anchor_cycle=q.cycle,consent_at=q.consent_at where subscription_id=s.id;
  update public.membership_subscriptions set billing_plan_id=q.billing_plan_id,updated_at=now() where id=s.id;
  update private.nmi_billing_plan_changes set status='applied',applied_at=now() where id=q.id;
  insert into private.nmi_billing_history(subscription_id,cycle,action,amount_cents,note,recorded_by)
    values(s.id,q.cycle,'plan_changed',q.amount_cents,q.billing_plan_name,q.consent_by);
  new.amount_cents:=q.amount_cents;
  return new;
end;
$$;
create trigger apply_billing_change_at_renewal before insert on private.nmi_payment_attempts
  for each row when (new.billing_subscription_id is not null and new.purpose='membership_renewal')
  execute function private.apply_billing_change_at_renewal();

-- Keep all existing setup, enrollment, charge, pause, refund and cancellation
-- checks in the original entry point. No client can invoke the bypass directly.
alter function public.nmi_billing_subscription_command(text,jsonb) rename to billing_before_plan_changes;
alter function public.billing_before_plan_changes(text,jsonb) set schema private;
revoke all on function private.billing_before_plan_changes(text,jsonb),
  private.billing_change_target(public.membership_subscriptions,private.nmi_billing_schedules),
  private.billing_change_quote(private.nmi_billing_plan_changes),private.billing_plan_change_command(text,jsonb),
  private.apply_billing_change_at_renewal() from public,anon,authenticated,service_role;

create function public.nmi_billing_subscription_command(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  result jsonb;
  sub_id uuid;
  q private.nmi_billing_plan_changes;
  charged_plan text;
  stale_id text;
begin
  if p_action in ('staff_change_plan','staff_cancel_change','change_summary','confirm_change') then
    return private.billing_plan_change_command(p_action,p_data);
  end if;
  if p_action in ('staff_charge_due','staff_external') then
    -- Lock before checking the staff quote so that a subsequent consent
    -- cannot change the price under an already displayed confirmation.
    sub_id:=(p_data->>'subscription_id')::uuid;
    if not exists(select from public.membership_subscriptions s where s.id=sub_id
      and private.staff_action_allowed((p_data->>'actor_id')::uuid,'finance.manage',s.contact_id))
    then raise exception 'Financial management permission required' using errcode='42501'; end if;
    perform from private.nmi_billing_schedules where subscription_id=sub_id for update;
    select * into q from private.nmi_billing_plan_changes where subscription_id=sub_id and status='scheduled';
    if found then
      if p_action='staff_external' then raise exception 'billing_subscription_unavailable'; end if;
      if p_data->>'expected_change_id' is distinct from q.id::text
        or p_data->'expected_amount_cents' is distinct from to_jsonb(q.amount_cents)
      then raise exception 'consent_required'; end if;
    elsif p_data ?| array['expected_change_id','expected_amount_cents'] then
      raise exception 'billing_subscription_not_due';
    end if;
  end if;
  begin
    result:=private.billing_before_plan_changes(p_action,p_data);
  exception when sqlstate 'Z0355' then
    -- Only the worker can hold a stale change. The failed claim rolled back.
    -- Lock and recheck the same due subscription before writing a hold, so a
    -- concurrent approval, payment or cancellation cannot be overwritten.
    if p_action is distinct from 'due_claim' then raise exception 'billing_subscription_unavailable'; end if;
    get stacked diagnostics stale_id=pg_exception_detail;
    select n.subscription_id into sub_id from private.nmi_billing_schedules n
      join public.membership_subscriptions s on s.id=n.subscription_id
      join private.nmi_billing_plan_changes x on x.subscription_id=s.id
      where x.id=stale_id::uuid and x.status='scheduled' and s.status='active'
        and n.vault_id is not null and n.current_attempt_id is null
        and n.period_due_at<=now() and (p_data->'sandbox_recipients') ? n.payer_email
      for update of n,s,x skip locked;
    if found then
      update public.membership_subscriptions set status='paused',next_charge_at=null,updated_at=now()
        where id=sub_id;
      update private.nmi_billing_schedules set failure_category='billing_details_changed'
        where subscription_id=sub_id;
      insert into private.nmi_billing_history(subscription_id,cycle,action,note)
        select sub_id,cycle,'paused','Review changed billing terms before resuming' from private.nmi_billing_schedules
        where subscription_id=sub_id;
    end if;
    return null;
  end;
  if p_action in ('staff_cancel','staff_external') then
    update private.nmi_billing_plan_changes set status='cancelled',cancelled_at=now(),
      cancelled_by=(p_data->>'actor_id')::uuid
      where subscription_id=(p_data->>'subscription_id')::uuid and status in ('proposed','scheduled');
  elsif p_action in ('staff_charge_due','due_claim') and result is not null then
    -- The core loaded its description before the insert trigger. Return
    -- the actual claimed plan and require its amount to match the attempt.
    select plan_name into strict charged_plan from private.nmi_billing_schedules
      where subscription_id=(result#>>'{attempt,billing_subscription_id}')::uuid
        and current_attempt_id=(result#>>'{attempt,id}')::uuid
        and amount_cents=(result#>>'{attempt,amount_cents}')::integer;
    result:=jsonb_set(result,'{description}',to_jsonb(charged_plan));
  end if;
  return result;
end;
$$;
revoke all on function public.nmi_billing_subscription_command(text,jsonb) from public,anon,authenticated;
grant execute on function public.nmi_billing_subscription_command(text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
