-- Non-default TEST branch nqijwrtgnivvkocwqkmh only. Verify the branch externally.
-- The commercial agreement stays CA/CAD. Only two distinct custom TEST sales
-- use its approved payer and the published USD 89 price, with no enrollment credit.
begin;
set local lock_timeout='4s';
do $guard$
declare
  payer public.contacts;
  tag constant text:='rva-payments-correction-20261218';
begin
  if (current_setting('app.settings.project_ref',true) is not null and
      current_setting('app.settings.project_ref',true)<>'nqijwrtgnivvkocwqkmh')
    or not exists(select from public.app_runtime_config where config_key='deployment_environment'
      and active and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
    or not exists(select from public.app_runtime_config where config_key='client_onboarding'
      and active and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
    or not exists(select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
    or not exists(select from public.payment_merchant_routes where route_key='US_NMI' and provider_code='nmi'
        and configuration_state='sandbox_ready' and not payment_enabled)
    or not exists(select from supabase_migrations.schema_migrations where version='20261218215033'
        and name='preview_20261218205416_rva_350_test_usd_sale')
    or (select count(*) from pg_constraint where convalidated and (conrelid,conname) in (
      ('private.nmi_payment_attempts'::regclass,'preview_attempt_mode'),
      ('private.nmi_payment_ledger'::regclass,'preview_ledger_mode'),
      ('private.nmi_webhook_inbox'::regclass,'preview_webhook_mode'),
      ('private.payment_requests'::regclass,'payment_requests_market_route'),
      ('public.payment_merchant_routes'::regclass,'preview_market_route')))<>5
    or exists(select from private.billing_test_usd_fixture)
    or exists(select from private.payment_requests where currency='USD')
    or exists(select from private.nmi_payment_attempts where currency='USD')
  then raise exception 'Expected unused isolated #350 USD TEST bridge'; end if;
  select c.* into strict payer from public.contacts c
    join public.journey_enrollment_activations a on a.contact_id=c.id and a.metadata->>'source'=tag
    where c.first_source=tag and c.record_kind='crm' and c.country='CA' and c.state='ON'
      and a.plan_code='holistic_foundations_3_month' and a.market_code='CA' and a.currency='CAD'
      and a.merchant_route='CA_NMI' and a.amount_cents=8900 and a.commitment_months=3;
  if encode(sha256(convert_to(lower(trim(payer.email)),'utf8')),'hex') is distinct from
      '71cf57f8d6ea88433e75e0bc677de92ca8e312b3130fcf559737bd9e19e0e7c0'
    or exists(select from public.contacts d where lower(trim(d.email))=lower(trim(payer.email)) and d.id<>payer.id)
    then raise exception 'Ambiguous TEST contact'; end if;
  insert into private.billing_test_usd_fixture(contact_id,payer_email,amount_cents,active)
    values(payer.id,lower(trim(payer.email)),8900,true);
end;
$guard$;
alter table private.billing_test_usd_fixture add constraint preview_usd_scheduled_price check(amount_cents=8900),
  add constraint preview_usd_payer check(encode(sha256(convert_to(payer_email,'utf8')),'hex')=
    '71cf57f8d6ea88433e75e0bc677de92ca8e312b3130fcf559737bd9e19e0e7c0');

-- Country remains the actual billing country. Market selects the USD sandbox
-- processor for these two tagged, non-enrollment requests only.
alter table private.payment_requests drop constraint payment_requests_market_route,
  add constraint payment_requests_market_route check (
    (country='CA' and currency='CAD' and merchant_route='CA_NMI' and product in ('custom','program_plan')
      and (plan='one_time' or (plan='monthly' and product='program_plan'
        and plan_code='holistic_foundations_3_month' and total_cents=8900
        and minimum_commitment_months is not distinct from 3
        and minimum_contract_amount_cents is not distinct from 26700
        and post_commitment_behavior is not distinct from 'continues_month_to_month'
        and activation_id is not null)))
    or (country='CA' and currency='USD' and merchant_route='US_NMI' and market_code is not distinct from 'US'
      and provider_mode='sandbox' and product='custom' and plan='one_time' and activation_id is null
      and total_cents=8900 and created_by is not null and expires_at is not null
      and internal_reference is not null and internal_reference in ('rva-350-usd-refund','rva-350-usd-void'))
  );
alter table private.nmi_payment_attempts drop constraint preview_attempt_mode,
  add constraint preview_attempt_mode check(provider_mode='sandbox' and membership_id is null
    and (currency='CAD' or (currency='USD' and purpose in ('sale','refund','void') and payment_request_id is not null
      and amount_cents=8900 and billing_subscription_id is null and vault_id is null)));
alter table private.nmi_payment_ledger drop constraint preview_ledger_mode,
  add constraint preview_ledger_mode check(provider_mode='sandbox' and (currency='CAD' or
    (currency='USD' and purpose in ('sale','refund','void') and amount_cents=8900
      and payment_request_id is not null and membership_id is null)));
alter table private.nmi_webhook_inbox drop constraint preview_webhook_mode,
  add constraint preview_webhook_mode check(provider_mode='sandbox' and
    (currency='CAD' or (currency='USD' and operation in ('sale','refund','void') and amount_cents=8900)));

create or replace function private.billing_test_usd_terms(actor uuid, person uuid)
returns private.billing_test_usd_fixture language sql stable security invoker set search_path='' as $$
  select f.* from private.billing_test_usd_fixture f
    join public.contacts c on c.id=f.contact_id and lower(trim(c.email))=f.payer_email and c.assigned_to=actor
    join public.staff_access s on s.user_id=actor and s.status='active' and s.role='financial' and s.contact_scope='assigned'
    join auth.users u on u.id=actor and u.email_confirmed_at is not null and lower(u.email)<>f.payer_email
      and u.deleted_at is null and not u.is_anonymous and (u.banned_until is null or u.banned_until<=now())
    where f.active and f.contact_id=person and f.amount_cents=8900 and c.country='CA' and c.state='ON'
      and c.first_source='rva-payments-correction-20261218' and c.record_kind='crm'
      and exists(select from public.journey_enrollment_activations a where a.contact_id=person
        and a.metadata->>'source'=c.first_source and a.plan_code='holistic_foundations_3_month'
        and a.market_code='CA' and a.currency='CAD' and a.merchant_route='CA_NMI'
        and a.amount_cents=8900 and a.commitment_months=3)
      and exists(select from public.profiles p join auth.users usr on usr.id=p.user_id
        where p.contact_id=person and usr.email_confirmed_at is not null and lower(trim(usr.email))=f.payer_email
          and usr.deleted_at is null and not usr.is_anonymous and (usr.banned_until is null or usr.banned_until<=now()))
      and not exists(select from public.contacts d where lower(trim(d.email))=f.payer_email and d.id<>person)
      and not exists(select from public.profiles p join public.staff_access t on t.user_id=p.user_id where p.contact_id=person)
      and not exists(select from auth.users v join public.staff_access t on t.user_id=v.id where lower(trim(v.email))=f.payer_email)
      and private.staff_has_permission(actor,'crm.view') and private.staff_has_permission(actor,'finance.view')
      and private.staff_action_allowed(actor,'finance.manage',person)
      and exists(select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
      and exists(select from public.payment_merchant_routes where route_key='US_NMI' and provider_code='nmi'
        and configuration_state='sandbox_ready' and not payment_enabled);
$$;

create or replace function private.billing_test_usd_link(p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := (p_data->>'actor_id')::uuid;
  person uuid := (p_data->>'contact_id')::uuid;
  test_case text:=p_data->>'test_case';
  f private.billing_test_usd_fixture;
  request_id uuid;
begin
  perform 1 from private.billing_test_usd_fixture where contact_id=person for update;
  f:=private.billing_test_usd_terms(actor,person);
  if f.contact_id is null or p_data->>'provider_mode' is distinct from 'sandbox'
      or test_case is null or test_case not in ('refund','void')
      or jsonb_typeof(p_data->'sandbox_recipients') is distinct from 'array'
      or ((p_data->'sandbox_recipients') ? f.payer_email) is not true
    then raise exception 'link_unavailable' using errcode='42501'; end if;
  if exists(select from private.payment_requests r where r.contact_id=person and r.currency='USD'
      and r.internal_reference='rva-350-usd-'||test_case
      and (r.expires_at>now() or exists(select from private.nmi_payment_attempts a where a.payment_request_id=r.id)))
    then raise exception 'payment_processing'; end if;
  insert into private.payment_requests (contact_id,token_hash,nonce,product,description,payer_name,payer_email,
    country,market_code,currency,merchant_route,provider_mode,plan,total_cents,created_by,expires_at,internal_reference)
  values (person,p_data->>'token_hash',(p_data->>'nonce')::uuid,'custom','TEST one-time USD payment for '||test_case,
    'Synthetic TEST payer',f.payer_email,'CA','US','USD','US_NMI','sandbox','one_time',f.amount_cents,actor,
    now()+interval '1 hour','rva-350-usd-'||test_case) returning id into request_id;
  insert into private.payment_installments(request_id,number,amount_cents,due_at) values(request_id,1,f.amount_cents,now());
  return jsonb_build_object('test_case',test_case,'currency','USD','amount_cents',f.amount_cents,'provider_mode','sandbox');
end;
$$;

-- Enforce the exact payer even on privileged writes outside the link RPC.
create function private.guard_billing_test_usd_request() returns trigger
language plpgsql security invoker set search_path='' as $$
declare f private.billing_test_usd_fixture;
begin
  f:=private.billing_test_usd_terms(new.created_by,new.contact_id);
  if f.contact_id is null or f.payer_email is distinct from new.payer_email
      or f.amount_cents is distinct from new.total_cents
    then raise exception 'link_unavailable' using errcode='42501'; end if;
  return new;
end;
$$;
revoke all on function private.guard_billing_test_usd_request() from public,anon,authenticated,service_role;
create trigger guard_billing_test_usd_request before insert or update of contact_id,payer_email,total_cents,currency,
  country,market_code,merchant_route,created_by,internal_reference on private.payment_requests
  for each row when(new.currency='USD') execute function private.guard_billing_test_usd_request();

create or replace function private.guard_billing_test_usd_attempt() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if not exists(select from private.payment_requests r
    join private.payment_installments i on i.request_id=r.id and i.id=new.installment_id and i.number=1
    cross join lateral private.billing_test_usd_terms(r.created_by,r.contact_id) f
    where r.id=new.payment_request_id and r.currency='USD' and r.contact_id=new.contact_id
      and f.contact_id=r.contact_id and f.payer_email=r.payer_email and f.amount_cents=r.total_cents
      and f.amount_cents=i.amount_cents and f.amount_cents=new.amount_cents
      and ((new.purpose='sale' and r.expires_at>now() and not exists(
              select from private.nmi_payment_attempts prev where prev.payment_request_id=r.id))
        or (new.purpose in ('refund','void') and r.internal_reference='rva-350-usd-'||new.purpose and exists(
          select from private.nmi_payment_attempts o where o.id=new.original_attempt_id and o.status='succeeded'
            and o.purpose='sale' and o.provider_mode='sandbox' and o.currency='USD' and o.contact_id=r.contact_id
            and o.payment_request_id=r.id and o.installment_id=i.id and o.amount_cents=new.amount_cents))))
    then raise exception 'link_unavailable' using errcode='42501'; end if;
  return new;
end;
$$;

-- The validated staff context supplies the original to the preview server only.
-- Require its checked order and transaction to match again at the atomic claim.
alter function public.nmi_payment_command(text,jsonb) rename to billing_test_original_nmi_command;
alter function public.billing_test_original_nmi_command(text,jsonb) set schema private;
revoke all on function private.billing_test_original_nmi_command(text,jsonb) from public,anon,authenticated,service_role;
create function private.billing_test_nmi_command(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  original private.nmi_payment_attempts;
  r private.payment_requests;
  checked jsonb;
  result jsonb;
begin
  if p_action in ('reversal_context','reversal_claim') then
    select * into original from private.nmi_payment_attempts
      where id=(p_data->>'attempt_id')::uuid and currency='USD' for update;
    if found then
      select * into strict r from private.payment_requests where id=original.payment_request_id;
      if original.provider_mode<>'sandbox' or original.status<>'succeeded' or original.purpose<>'sale'
         or original.amount_cents<>8900 or original.provider_transaction_id is null
         or p_data->>'provider_mode' is distinct from 'sandbox'
         or r.internal_reference is distinct from 'rva-350-usd-'||(p_data->>'purpose')
         or r.created_by is distinct from (p_data->>'actor_id')::uuid
         or (private.billing_test_usd_terms(r.created_by,r.contact_id)).payer_email is distinct from r.payer_email
         or not exists(select from private.nmi_payment_ledger l where l.attempt_id=original.id
           and l.status='succeeded' and l.currency='USD' and l.signed_amount_cents=original.amount_cents
           and l.provider_transaction_id=original.provider_transaction_id)
        then raise exception 'reversal_not_available' using errcode='42501'; end if;
      checked:=jsonb_build_object('transaction_id',original.provider_transaction_id,
        'order_id',original.reference,'operation',p_data->>'purpose');
      if p_action='reversal_claim' and p_data->'preview' is distinct from checked
        then raise exception 'reversal_not_available' using errcode='42501'; end if;
    end if;
  end if;
  result:=private.billing_test_original_nmi_command(p_action,p_data);
  if p_action='reversal_context' and checked is not null then
    return result||checked||jsonb_build_object('amount_cents',original.amount_cents,'test_case',p_data->>'purpose');
  end if;
  return result;
end;
$$;
create function public.nmi_payment_command(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select private.billing_test_nmi_command(p_action,p_data);
$$;
revoke all on function private.billing_test_nmi_command(text,jsonb),public.nmi_payment_command(text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function private.billing_test_nmi_command(text,jsonb),public.nmi_payment_command(text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
