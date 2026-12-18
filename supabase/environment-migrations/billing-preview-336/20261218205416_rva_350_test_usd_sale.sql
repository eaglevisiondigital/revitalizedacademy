-- Only the non-default TEST branch nqijwrtgnivvkocwqkmh after external branch verification.
-- One isolated custom sale. No enrollment, invoice, renewal, access, user or fixture is created.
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
    or not exists(select from supabase_migrations.schema_migrations where version='20261217193938'
      and name='preview_20261217193853_rva_billing_test_onboarding_origin')
    or (select count(*) from pg_constraint where connamespace='private'::regnamespace and convalidated
      and conname in ('preview_attempt_mode','preview_ledger_mode','preview_webhook_mode'))<>3
    or exists(select from public.payment_merchant_routes where market_code='US')
  then raise exception 'Isolated billing TEST branch with CAD bridge required'; end if;
end;
$guard$;

alter table public.payment_merchant_routes drop constraint payment_merchant_routes_check1,
  add constraint preview_market_route check (provider_code='nmi' and (
    (market_code='CA' and currency='CAD' and route_key='CA_NMI') or
    (market_code='US' and currency='USD' and route_key='US_NMI' and not payment_enabled)));
insert into public.payment_merchant_routes
  (route_key,market_code,country_code,currency,provider_code,configuration_state,payment_enabled)
  values ('US_NMI','US','US','USD','nmi','sandbox_ready',false);

-- An administrator must set the synthetic payer and approved one-time test price separately.
-- The table starts empty. No function, browser role or service key can write this approval.
create table private.billing_test_usd_fixture (
  singleton boolean primary key default true check(singleton),
  contact_id uuid not null unique references public.contacts(id),
  payer_email text not null check (payer_email=lower(trim(payer_email)) and payer_email !~ '[*[:space:]]'),
  amount_cents integer not null check (amount_cents between 1 and 2000000000),
  active boolean not null default false
);
alter table private.billing_test_usd_fixture enable row level security;
revoke all on private.billing_test_usd_fixture from public,anon,authenticated,service_role;

alter table private.payment_requests drop constraint payment_requests_check,
  drop constraint payment_requests_market_route,
  add constraint payment_requests_market_route check (
    (country='CA' and currency='CAD' and merchant_route='CA_NMI' and product in ('custom','program_plan')
      and (plan='one_time' or (plan='monthly' and product='program_plan'
        and plan_code='holistic_foundations_3_month' and total_cents=8900
        and minimum_commitment_months is not distinct from 3
        and minimum_contract_amount_cents is not distinct from 26700
        and post_commitment_behavior is not distinct from 'continues_month_to_month'
        and activation_id is not null)))
    or (country='US' and currency='USD' and merchant_route='US_NMI' and market_code is not distinct from 'US'
      and provider_mode='sandbox' and product='custom' and plan='one_time' and activation_id is null
      and created_by is not null and expires_at is not null and internal_reference is not distinct from 'rva-350-usd-test')
  );
alter table private.nmi_payment_attempts drop constraint preview_attempt_mode,
  add constraint preview_attempt_mode check(provider_mode='sandbox' and membership_id is null
    and (currency='CAD' or (currency='USD' and purpose='sale' and payment_request_id is not null
      and billing_subscription_id is null and vault_id is null)));
alter table private.nmi_payment_ledger drop constraint preview_ledger_mode,
  add constraint preview_ledger_mode check(provider_mode='sandbox' and (currency='CAD' or
    (currency='USD' and purpose='sale' and payment_request_id is not null and membership_id is null)));
alter table private.nmi_webhook_inbox drop constraint preview_webhook_mode,
  add constraint preview_webhook_mode check(provider_mode='sandbox' and
    (currency='CAD' or (currency='USD' and operation='sale')));

create function private.billing_test_usd_terms(actor uuid, person uuid)
returns private.billing_test_usd_fixture language sql stable security invoker set search_path='' as $$
  select f.* from private.billing_test_usd_fixture f
    join public.contacts c on c.id=f.contact_id and lower(trim(c.email))=f.payer_email and c.assigned_to=actor
    join public.staff_access s on s.user_id=actor and s.status='active' and s.role='financial' and s.contact_scope='assigned'
    join auth.users u on u.id=actor and u.email_confirmed_at is not null and lower(u.email)<>f.payer_email
      and u.deleted_at is null and not u.is_anonymous and (u.banned_until is null or u.banned_until<=now())
    where f.active and f.contact_id=person and c.country='US' and c.first_source='rva-350-usd-test' and c.record_kind='crm'
      and not exists(select from public.contacts d where lower(trim(d.email))=f.payer_email and d.id<>person)
      and not exists(select from public.profiles p join public.staff_access t on t.user_id=p.user_id where p.contact_id=person)
      and not exists(select from auth.users v join public.staff_access t on t.user_id=v.id where lower(trim(v.email))=f.payer_email)
      and private.staff_has_permission(actor,'crm.view') and private.staff_has_permission(actor,'finance.view')
      and private.staff_action_allowed(actor,'finance.manage',person)
      and exists(select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
      and exists(select from public.payment_merchant_routes where route_key='US_NMI' and provider_code='nmi'
        and configuration_state='sandbox_ready' and not payment_enabled);
$$;

create function private.billing_test_usd_link(p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := (p_data->>'actor_id')::uuid;
  person uuid := (p_data->>'contact_id')::uuid;
  f private.billing_test_usd_fixture;
  request_id uuid;
begin
  perform 1 from private.billing_test_usd_fixture where contact_id=person for update;
  f:=private.billing_test_usd_terms(actor,person);
  if f.contact_id is null or p_data->>'provider_mode' is distinct from 'sandbox'
      or jsonb_typeof(p_data->'sandbox_recipients') is distinct from 'array'
      or ((p_data->'sandbox_recipients') ? f.payer_email) is not true
    then raise exception 'link_unavailable' using errcode='42501'; end if;
  if exists(select from private.payment_requests r where r.contact_id=person and r.currency='USD'
      and (r.expires_at>now() or exists(select from private.nmi_payment_attempts a
        where a.payment_request_id=r.id and a.status<>'failed')))
    then raise exception 'payment_processing'; end if;
  insert into private.payment_requests (contact_id,token_hash,nonce,product,description,payer_name,payer_email,
    country,market_code,currency,merchant_route,provider_mode,plan,total_cents,created_by,expires_at,internal_reference)
  values (person,p_data->>'token_hash',(p_data->>'nonce')::uuid,'custom','TEST one-time US payment',
    'Synthetic US payer',f.payer_email,'US','US','USD','US_NMI','sandbox','one_time',f.amount_cents,actor,
    now()+interval '1 hour','rva-350-usd-test') returning id into request_id;
  insert into private.payment_installments(request_id,number,amount_cents,due_at) values(request_id,1,f.amount_cents,now());
  return jsonb_build_object('currency','USD','amount_cents',f.amount_cents,'provider_mode','sandbox');
end;
$$;

-- Revalidate immediately before the existing checkout can claim a provider attempt.
create function private.guard_billing_test_usd_attempt() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if not exists(select from private.payment_requests r
    join private.payment_installments i on i.request_id=r.id and i.id=new.installment_id and i.number=1
    cross join lateral private.billing_test_usd_terms(r.created_by,r.contact_id) f
    where r.id=new.payment_request_id and r.currency='USD' and r.expires_at>now() and r.contact_id=new.contact_id
      and f.contact_id=r.contact_id and f.payer_email=r.payer_email and f.amount_cents=r.total_cents
      and f.amount_cents=i.amount_cents and f.amount_cents=new.amount_cents)
    then raise exception 'link_unavailable' using errcode='42501'; end if;
  return new;
end;
$$;
create trigger guard_billing_test_usd_attempt before insert on private.nmi_payment_attempts
  for each row when (new.currency='USD') execute function private.guard_billing_test_usd_attempt();

create function public.billing_test_usd_link(p_data jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select private.billing_test_usd_link(p_data);
$$;
revoke all on function private.billing_test_usd_terms(uuid,uuid),private.guard_billing_test_usd_attempt(),
  private.billing_test_usd_link(jsonb),public.billing_test_usd_link(jsonb) from public,anon,authenticated,service_role;
grant execute on function private.billing_test_usd_link(jsonb),public.billing_test_usd_link(jsonb) to service_role;
notify pgrst,'reload schema';
commit;
