begin;

-- Only the service may call the scoped command. The old subscription editor
-- must stay closed even where service_role had a default grant on public.
revoke execute on function public.create_membership_subscription(uuid,uuid,text,text,text,text,timestamptz,timestamptz)
  from public, anon, authenticated, service_role;
alter function public.nmi_billing_subscription_command(text,jsonb) set schema private;
revoke all on function private.nmi_billing_subscription_command(text,jsonb)
  from public, anon, authenticated, service_role;

-- A contact can have multiple primary memberships but only one coaching
-- renewal. Both creation paths acquire the same lock before checking the other.
create function private.check_coaching_renewal(p_contact uuid, p_membership uuid)
returns void language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('rva-coaching:' || p_contact::text, 0));
  if exists (
    select from public.membership_subscriptions s
    join public.billing_plans bp on bp.id=s.billing_plan_id
    join private.nmi_billing_schedules n on n.subscription_id=s.id
    where s.contact_id=p_contact and s.membership_id is distinct from p_membership
      and bp.plan_key='rva_coaching_monthly'
      and (s.status not in ('completed','cancelled') or n.current_attempt_id is not null)
  ) then raise exception 'billing_enrollment_autopay_exists'; end if;

  -- The isolated billing bridge has no standalone coaching table.
  if p_membership is not null and to_regclass('private.coaching_memberships') is not null then
    if exists (select from private.coaching_memberships where contact_id=p_contact
        and (status<>'cancelled' or current_attempt_id is not null))
    then raise exception 'billing_enrollment_autopay_exists'; end if;
  end if;
end;
$$;

create function private.guard_coaching_renewal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_coaching_renewal(new.contact_id, null);
  return new;
end;
$$;
revoke all on function private.check_coaching_renewal(uuid,uuid), private.guard_coaching_renewal()
  from public, anon, authenticated, service_role;
do $$
begin
  if to_regclass('private.coaching_memberships') is not null then
    create trigger guard_coaching_renewal before insert on private.coaching_memberships
      for each row execute function private.guard_coaching_renewal();
  end if;
end;
$$;

create function public.nmi_billing_subscription_command(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' set timezone='UTC' as $$
declare
  actor uuid := (p_data->>'actor_id')::uuid;
  m public.client_memberships;
  p public.billing_plans;
begin
  if p_action is null then raise exception 'invalid_request'; end if;
  if p_action <> 'staff_assign' then
    return private.nmi_billing_subscription_command(p_action,p_data);
  end if;
  if private.staff_has_permission(actor,'finance.manage') is not true
      or private.staff_has_permission(actor,'finance.view') is not true then
    raise exception 'Financial management permission required' using errcode='42501';
  end if;
  if p_data - array['actor_id','membership_id','billing_plan_id','token_hash','provider_mode','sandbox_recipients'] <> '{}'::jsonb
    then raise exception 'invalid_request'; end if;

  -- Lock the same rows used by the command through its audit insert. No
  -- subscription operation is allowed to rewrite an enrollment or agreement.
  select * into m from public.client_memberships
    where id=(p_data->>'membership_id')::uuid
      and private.staff_can_access_contact(actor,primary_contact_id) for update;
  if not found then
    raise exception 'Financial management permission required' using errcode='42501';
  end if;
  select * into p from public.billing_plans where id=(p_data->>'billing_plan_id')::uuid for share;
  if not found or p.currency is distinct from m.currency or not p.active
      or (p.program_code is not null and p.program_code is distinct from m.program_code)
    then raise exception 'billing_plan_unavailable'; end if;

  -- Enrollment snapshots say monthly even for a cadence of multiple months.
  -- Never turn a one-time agreement into a recurring arrangement or convert
  -- a monthly installment to the full price of a term.
  if m.activation_id is not null and (
      m.billing_choice is distinct from 'monthly'
      or p.amount_cents is distinct from m.amount_cents
      or p.commitment_months is distinct from m.commitment_months
      or p.interval_count::text is distinct from coalesce(m.metadata#>>'{enrollment_plan,billing_interval_months}','1')
      or not exists (
        select from public.journey_enrollment_activations a
        where a.id=m.activation_id and a.contact_id=m.primary_contact_id and a.program_code=m.program_code
          and a.currency=m.currency and a.billing_choice=m.billing_choice and a.amount_cents=p.amount_cents
          and a.commitment_months is not distinct from p.commitment_months
          and coalesce(a.metadata#>>'{enrollment_plan,billing_interval_months}','1')=p.interval_count::text
      )
      or exists (select from private.external_enrollment_deposits where activation_id=m.activation_id)
  ) then raise exception 'billing_plan_unavailable'; end if;

  if p.plan_key='rva_established_annual' then
    if m.program_code<>'holistic-foundations' or not exists (
      select from public.program_product_plans where plan_code='holistic_foundations_annual_established'
        and active and effective_from<=now() and (effective_until is null or effective_until>now())
    ) then raise exception 'billing_plan_unavailable'; end if;
    if private.plan_eligibility(m.primary_contact_id,'holistic_foundations_annual_established')->'eligible'
        is distinct from 'true'::jsonb then raise exception 'billing_plan_unavailable'; end if;
  elsif p.plan_key='rva_coaching_monthly' then
    perform private.check_coaching_renewal(m.primary_contact_id,m.id);
  end if;

  -- Keep the existing sandbox gate, recipient allowlist, duplicate renewal
  -- check, pending setup link, recurring consent and payment history together.
  return private.nmi_billing_subscription_command(p_action,p_data);
end;
$$;
revoke all on function public.nmi_billing_subscription_command(text,jsonb)
  from public, anon, authenticated;
grant execute on function public.nmi_billing_subscription_command(text,jsonb) to service_role;
commit;
