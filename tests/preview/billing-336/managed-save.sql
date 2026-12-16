-- Run only on the verified isolated TEST branch with one HHL TEST member.
-- Submit the entire file in a single transaction (psql -1 -v ON_ERROR_STOP=1).
-- All staff fixture, invoice and subscription writes roll back together.
-- No account sign-in, card submission, message, checkout or payment outcome.
do $proof$
declare
  actor uuid := gen_random_uuid();
  payer public.contacts;
  member public.client_memberships;
  chosen public.billing_plans;
  saved jsonb;
  draft jsonb;
  assigned jsonb;
  invoices jsonb;
  plans jsonb;
  evidence jsonb;
begin
  if not exists (select from public.app_runtime_config where config_key='deployment_environment'
      and active and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
     or not exists (select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
     or not exists (select from pg_constraint where conname='preview_attempt_mode'
       and conrelid='private.nmi_payment_attempts'::regclass and convalidated)
     or (select count(*) from public.contacts)<>1 or exists(select from private.nmi_payment_attempts)
  then raise exception 'Isolated TEST fixture required'; end if;
  select * into strict payer from public.contacts where last_name='HHL TEST';
  select * into strict member from public.client_memberships where primary_contact_id=payer.id
    and status='pending' and activation_id is null and currency='CAD';
  select * into strict chosen from public.billing_plans where plan_key='rva_3_month'
    and amount_cents=26700 and currency='CAD' and interval_count=3 and active;
  begin
    -- A non-login fixture in a subtransaction follows the same scoped role
    -- checks as the existing preview receipt tests. No staff session persists.
    insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data)
      values(actor,actor::text||'@example.invalid',now(),'{"first_name":"Synthetic","last_name":"Finance"}','{}');
    insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope)
      values(actor,'owner','active','complete','assigned');
    insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
      select actor,key,true,actor from unnest(array['crm.view','finance.view','finance.manage']) key;
    update public.contacts set assigned_to=actor where id=payer.id;
    perform set_config('request.jwt.claim.sub',actor::text,true);
    perform set_config('request.jwt.claim.role','authenticated',true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
    set local role authenticated;
    select jsonb_agg(jsonb_build_object('name',name,'cycle_cents',amount_cents,'months',interval_count) order by name)
      into plans from public.billing_plans where active and currency='CAD'
        and billing_interval in ('monthly','custom') and (program_code is null or program_code=member.program_code);
    if jsonb_array_length(plans) is distinct from 6 then raise exception 'Plan visibility mismatch'; end if;
    reset role;
    set local role service_role;
    saved:=public.nmi_billing_subscription_command('staff_assign',jsonb_build_object(
      'actor_id',actor,'membership_id',member.id,'billing_plan_id',chosen.id,
      'provider_mode','sandbox','sandbox_recipients',jsonb_build_array(lower(payer.email)),
      'token_hash',md5(gen_random_uuid()::text)||md5(gen_random_uuid()::text)));
    draft:=public.payment_invoice_command('create',jsonb_build_object(
      'actor_id',actor,'contact_id',payer.id,'nonce',gen_random_uuid(),'due_date',current_date+7,
      'line_items',jsonb_build_array(jsonb_build_object('description','HHL TEST quarterly review','amount_cents',26700))));
    invoices:=public.payment_invoice_command('list',jsonb_build_object('actor_id',actor,'contact_id',payer.id));
    reset role;
    set local role authenticated;
    assigned:=public.staff_billing_subscription_list(payer.id);
    reset role;
    if saved->>'status' is distinct from 'pending'
       or assigned#>>'{0,subscription_id}' is distinct from saved->>'subscription_id'
       or assigned#>>'{0,billing_plan_name}' is distinct from chosen.name
       or (assigned#>>'{0,amount_cents}')::int is distinct from 26700
       or draft->>'status' is distinct from 'draft' or draft->>'id' is null
       or invoices#>>'{0,id}' is distinct from draft->>'id'
       or (invoices#>>'{0,total_cents}')::int is distinct from 26700
       or (select to_jsonb(m) from public.client_memberships m where id=member.id) is distinct from to_jsonb(member)
       or exists(select from private.nmi_payment_attempts)
    then raise exception 'Billing readback failed'; end if;
    evidence:=jsonb_build_object('visible_plans',plans,'plan',assigned#>>'{0,billing_plan_name}',
      'subscription',assigned#>>'{0,status}','invoice',invoices#>>'{0,status}',
      'invoice_cents',invoices#>'{0,total_cents}','membership_unchanged',true,'attempts',0);
    raise exception using errcode='Z0350',message='Roll back proof';
  exception when sqlstate 'Z0350' then null;
  end;
  if evidence is null or exists(select from auth.users where id=actor)
    or exists(select from public.membership_subscriptions where membership_id=member.id)
    or exists(select from private.payment_invoices where contact_id=payer.id)
  then raise exception 'Proof did not roll back'; end if;
  perform set_config('rva.test_evidence',evidence::text,true);
end;
$proof$;
select current_setting('rva.test_evidence')::jsonb as rolled_back;
