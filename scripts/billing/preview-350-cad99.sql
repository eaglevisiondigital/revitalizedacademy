-- #350 isolated billing TEST only. No payment, signature, message, or agreement change.
-- The first three months may be prepaid for CAD 267. The rate is CAD 99 per month.
-- Replace two price predicates atomically and leave the distinct USD one-off branch intact.
begin;
set local lock_timeout='4s';
set local statement_timeout='20s';
do $price$
declare
  plan constant text:='holistic_foundations_3_month';
  selected_price uuid;
  draft private.payment_requests;
  prior_agreements jsonb;
  prior_usd jsonb;
  prior_ledger bigint;
  old_lock text;
  a public.journey_enrollment_activations;
  amt integer;
  ids uuid[];
  members uuid[];
begin
  if private.billing_test_receipt_enabled() is not true
    or coalesce(current_setting('app.settings.project_ref',true),'nqijwrtgnivvkocwqkmh')<>'nqijwrtgnivvkocwqkmh'
    or not exists(select from public.app_runtime_config where config_key='client_onboarding' and active
        and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
    or not exists(select from public.app_runtime_config where config_key='deployment_environment' and active
        and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
    or not exists(select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
    or not exists(select from cron.job where jobname='rva-350-managed-due' and not active)
    or (select count(*) from pg_constraint where contype='c' and convalidated and
       pg_get_constraintdef(oid) like '%sandbox%' and (conrelid,conname) in (
        ('private.nmi_payment_attempts'::regclass,'preview_attempt_mode'),
        ('private.nmi_payment_ledger'::regclass,'preview_ledger_mode'),
        ('private.nmi_webhook_inbox'::regclass,'preview_webhook_mode')))<>3
  then raise exception 'Wrong billing preview'; end if;
  lock table private.payment_requests in access exclusive mode;
  lock table public.journey_enrollment_activations,public.client_memberships,public.client_agreements,
      public.agreement_acceptances,private.payment_installments in share row exclusive mode;
  select id into strict selected_price from public.program_plan_prices
    where plan_code=plan and currency='CAD' and market_code='CA' and merchant_route='CA_NMI'
      and amount_cents=8900 and active and checkout_state='sandbox_ready' for update;
  select array_agg(x.id),array_agg(m.id) into ids,members
    from public.journey_enrollment_activations x
    join public.client_memberships m on m.activation_id=x.id and m.primary_contact_id=x.contact_id
    join public.contacts c on c.id=x.contact_id
    where x.plan_price_id=selected_price and x.plan_code=plan and x.currency='CAD' and x.market_code='CA'
      and x.amount_cents=8900 and x.payment_status='pending' and x.agreement_status='not_sent'
      and x.metadata->>'source' in ('rva-payments-round3-pr350','rva-payments-correction-20261218')
      and c.first_source=x.metadata->>'source' and not private.enrollment_terms_locked(x)
      and x.metadata#>>'{enrollment_plan,amount_cents}'='8900' and x.minimum_contract_amount_cents=26700
      and m.currency='CAD' and m.status='pending' and m.amount_cents=8900
      and m.metadata#>>'{enrollment_plan,amount_cents}'='8900';
  if cardinality(ids) is distinct from 2 or ids[1]=ids[2] or
    exists(select from public.client_agreements g where g.activation_id=any(ids)
      and (g.status<>'not_sent' or g.sent_at is not null or g.signed_at is not null
        or g.company_approved_at is not null or g.rendered_content_hash is not null
        or exists(select from public.agreement_acceptances s where s.client_agreement_id=g.id)))
    or exists(select from public.payment_records where activation_id=any(ids))
    or exists(select from private.external_enrollment_deposits where activation_id=any(ids))
    or exists(select from public.membership_subscriptions where membership_id=any(members))
  then raise exception 'Unsigned unused TEST drafts required'; end if;
  select * into strict draft from private.payment_requests r where r.activation_id=any(ids) for update;
  if draft.total_cents<>8900 or draft.currency<>'CAD' or draft.product<>'program_plan'
    or draft.plan<>'monthly' or draft.plan_price_id<>selected_price or draft.status<>'pending'
    or draft.initial_billing_months<>1 or draft.consent_at is not null or draft.consent_version is not null
    or draft.recurring_state<>'not_started' or draft.provider_mode<>'sandbox'
    or exists(select from private.nmi_payment_attempts where payment_request_id=draft.id)
    or exists(select from private.nmi_payment_ledger where payment_request_id=draft.id)
    or exists(select from private.payment_invoices where payment_request_id=draft.id)
    or exists(select from private.nmi_enrollment_billing where payment_request_id=draft.id)
    or exists(select from private.payment_attempts pa join private.payment_installments i on i.id=pa.installment_id where i.request_id=draft.id)
    or (select count(*) from private.payment_installments where request_id=draft.id)<>1
  then raise exception 'Draft already in use'; end if;
  select jsonb_agg(to_jsonb(g) order by g.id) into prior_agreements from public.client_agreements g where g.activation_id=any(ids);
  select jsonb_agg(to_jsonb(r) order by r.id) into prior_usd from private.payment_requests r where r.currency='USD';
  select count(*) into prior_ledger from private.nmi_payment_ledger;
  if (select count(*) from pg_proc p where p.pronamespace='private'::regnamespace and p.proname='lock_enrollment_payment_terms' and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='8931867e5acd993571c6454e5b756b46a1a53729b1f125a7898444434cacdcc4')<>1
    then raise exception 'Unexpected lock_enrollment_payment_terms definition'; end if;
  if (select count(*) from pg_proc p where p.pronamespace='private'::regnamespace and p.proname='nmi_initial_prepayment_available' and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='69e11fc621a8da1a50138724efa3e6734f23850bc05d8019ae84146fbc2ba68f')<>1
    then raise exception 'Unexpected nmi_initial_prepayment_available definition'; end if;
  if (select count(*) from pg_proc p where p.pronamespace='private'::regnamespace and p.proname='insert_payment_request_for_gateway' and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='b891cf22948b9cb4a265a808dc97b8c430603e26f0f111f415b4e80ed250632b')<>1
    then raise exception 'Unexpected insert_payment_request_for_gateway definition'; end if;
  if (select count(*) from pg_proc p where p.pronamespace='private'::regnamespace and p.proname='billing_test_usd_terms' and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='244ab5886f4c9117fb26bd7853629f575f6e1865d2cc037ec352eaea006077ca')<>1
    then raise exception 'Unexpected billing_test_usd_terms definition'; end if;
  if (select count(*) from pg_proc p where p.pronamespace='private'::regnamespace and p.proname='external_enrollment_plan' and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='9949cf5faf83abd502530c8fd64651bada488cc6dd800d718b6eb3390ab9a082')<>1
    then raise exception 'Unexpected external_enrollment_plan definition'; end if;
  if not exists(select from pg_constraint where conname='payment_requests_initial_billing_months' and conrelid='private.payment_requests'::regclass and convalidated
    and md5(pg_get_constraintdef(oid))='6f944c9d6736644cdbdb07e0a1125828') then raise exception 'Unexpected prior price check'; end if;
  if not exists(select from pg_constraint where conname='payment_requests_market_route' and conrelid='private.payment_requests'::regclass and convalidated
    and md5(pg_get_constraintdef(oid))='d30a04e8e451ce32678b6c462a7d006d') then raise exception 'Unexpected prior price check'; end if;
  ALTER TABLE private.payment_requests ADD CONSTRAINT payment_requests_initial_billing_months_new
    CHECK (((initial_billing_months = 1) OR ((initial_billing_months = 3) AND (country = 'CA'::text) AND (currency = 'CAD'::text) AND (merchant_route = 'CA_NMI'::text) AND (provider_mode = 'sandbox'::text) AND (product = 'program_plan'::text) AND (plan = 'monthly'::text) AND (NOT (plan_code IS DISTINCT FROM 'holistic_foundations_3_month'::text)) AND (activation_id IS NOT NULL) AND (total_cents = 9900) AND (NOT (minimum_commitment_months IS DISTINCT FROM 3)) AND (NOT (minimum_contract_amount_cents IS DISTINCT FROM 26700))))) NOT VALID;
  ALTER TABLE private.payment_requests ADD CONSTRAINT payment_requests_market_route_new
    CHECK ((((country = 'CA'::text) AND (currency = 'CAD'::text) AND (merchant_route = 'CA_NMI'::text) AND (product = ANY (ARRAY['custom'::text, 'program_plan'::text])) AND ((plan = 'one_time'::text) OR ((plan = 'monthly'::text) AND (product = 'program_plan'::text) AND (plan_code = 'holistic_foundations_3_month'::text) AND (total_cents = 9900) AND (NOT (minimum_commitment_months IS DISTINCT FROM 3)) AND (NOT (minimum_contract_amount_cents IS DISTINCT FROM 26700)) AND (NOT (post_commitment_behavior IS DISTINCT FROM 'continues_month_to_month'::text)) AND (activation_id IS NOT NULL)))) OR ((country = 'CA'::text) AND (currency = 'USD'::text) AND (merchant_route = 'US_NMI'::text) AND (NOT (market_code IS DISTINCT FROM 'US'::text)) AND (provider_mode = 'sandbox'::text) AND (product = 'custom'::text) AND (plan = 'one_time'::text) AND (activation_id IS NULL) AND (total_cents = 8900) AND (created_by IS NOT NULL) AND (expires_at IS NOT NULL) AND (internal_reference IS NOT NULL) AND (internal_reference = ANY (ARRAY['rva-350-usd-refund'::text, 'rva-350-usd-void'::text]))))) NOT VALID;

ALTER TABLE private.payment_requests
  DROP CONSTRAINT payment_requests_initial_billing_months,
  DROP CONSTRAINT payment_requests_market_route;
  ALTER TABLE private.payment_requests RENAME CONSTRAINT payment_requests_initial_billing_months_new TO payment_requests_initial_billing_months;
  ALTER TABLE private.payment_requests RENAME CONSTRAINT payment_requests_market_route_new TO payment_requests_market_route;
  update public.program_plan_prices set amount_cents=9900,updated_at=now() where id=selected_price;
  update private.payment_installments set amount_cents=9900 where request_id=draft.id and number=1
    and status='pending' and paid_at is null and failed_at is null and amount_cents=8900;
  if not found then raise exception 'Expected one unpaid installment'; end if;
  update private.payment_requests set total_cents=9900 where id=draft.id;
  ALTER TABLE private.payment_requests VALIDATE CONSTRAINT payment_requests_initial_billing_months;
  ALTER TABLE private.payment_requests VALIDATE CONSTRAINT payment_requests_market_route;
  -- The ordinary lock rejects all changes to issued terms. Within this transaction
  -- permit only synchronization to the already corrected unpaid TEST draft. Keep
  -- the trigger enabled and restore its exact definition before commit.
  select pg_get_functiondef('private.lock_enrollment_payment_terms()'::regprocedure) into old_lock;
CREATE OR REPLACE FUNCTION private.lock_enrollment_payment_terms()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF OLD.amount_cents=8900 AND NEW.amount_cents=9900 AND OLD.currency='CAD'
    AND OLD.metadata->>'source'='rva-payments-correction-20261218'
    AND OLD.plan_code='holistic_foundations_3_month' AND OLD.agreement_status='not_sent'
    AND (to_jsonb(NEW)-ARRAY['amount_cents','metadata','updated_at'])=(to_jsonb(OLD)-ARRAY['amount_cents','metadata','updated_at'])
    AND NEW.metadata=jsonb_set(OLD.metadata,'{enrollment_plan,amount_cents}','9900',false)
    AND private.billing_test_receipt_enabled() AND NOT private.enrollment_terms_locked(OLD)
    AND EXISTS (SELECT FROM private.payment_requests r JOIN public.program_plan_prices p ON p.id=r.plan_price_id
      WHERE r.activation_id=OLD.id AND r.contact_id=OLD.contact_id AND r.provider_mode='sandbox' AND r.status='pending'
      AND r.consent_at IS NULL AND p.amount_cents=NEW.amount_cents AND r.total_cents=p.amount_cents)
  THEN RETURN NEW; END IF;
  IF (NEW.contact_id,NEW.plan_code,NEW.plan_price_id,NEW.amount_cents,NEW.currency,NEW.market_code)
    IS DISTINCT FROM (OLD.contact_id,OLD.plan_code,OLD.plan_price_id,OLD.amount_cents,OLD.currency,OLD.market_code)
    AND EXISTS (SELECT FROM private.payment_requests r WHERE r.activation_id=OLD.id AND r.status<>'voided')
  THEN RAISE EXCEPTION 'Issued enrollment payment terms are locked' USING ERRCODE='22023'; END IF;
  RETURN NEW;
END $function$;

  update public.journey_enrollment_activations set amount_cents=9900,
    metadata=jsonb_set(metadata,'{enrollment_plan,amount_cents}','9900',false),updated_at=now() where id=any(ids);
  get diagnostics amt=row_count;
  if amt<>2 then raise exception 'Activation count mismatch';end if;
  execute old_lock;
  if old_lock is distinct from pg_get_functiondef('private.lock_enrollment_payment_terms()'::regprocedure)
    then raise exception 'Terms lock changed'; end if;
  update public.client_memberships set amount_cents=9900,
    metadata=jsonb_set(metadata,'{enrollment_plan,amount_cents}','9900',false),updated_at=now() where id=any(members);
  get diagnostics amt=row_count;
  if amt<>2 then raise exception 'Membership count mismatch';end if;
CREATE OR REPLACE FUNCTION private.nmi_initial_prepayment_available(r private.payment_requests)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT coalesce(
    r.country='CA' AND r.currency='CAD' AND r.merchant_route='CA_NMI'
    AND r.provider_mode='sandbox' AND r.product='program_plan' AND r.plan='monthly'
    AND r.plan_code='holistic_foundations_3_month' AND r.activation_id IS NOT NULL
    AND r.total_cents=9900 AND r.minimum_commitment_months=3
    AND r.minimum_contract_amount_cents=26700,
    false
  );
$function$;
CREATE OR REPLACE FUNCTION private.insert_payment_request_for_gateway(p_contact uuid, p_data jsonb, p_token_hash text, p_nonce uuid, p_actor uuid, p_gateway text, p_mode text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r uuid; x jsonb; n int:=0; total bigint:=0; expected int; approved_description text; last_due timestamptz; due timestamptz;
 c public.contacts; cfg private.payment_configuration; product text:=p_data->>'product'; plan text:=p_data->>'plan';
 v_market text; v_plan public.program_product_plans%rowtype; v_price public.program_plan_prices%rowtype;
 v_route public.payment_merchant_routes%rowtype; v_eligibility jsonb; v_activation public.journey_enrollment_activations%rowtype;
 v_requested_activation uuid; v_payment_route text;
 v_nmi boolean:=p_gateway='nmi';
begin
 if p_gateway is distinct from 'nmi' or p_mode is distinct from 'sandbox' or product is distinct from 'program_plan'
 then raise exception 'payments_unavailable'; end if;
 select * into cfg from private.payment_configuration;
 select * into strict c from public.contacts where id=p_contact;
 if product='program_plan' then
  v_market:=private.normalized_contact_market(c.country);
  if v_market is null then raise exception 'country_route_unavailable'; end if;
  select * into v_plan from public.program_product_plans where plan_code=p_data->>'plan_code' and active;
  select * into v_price from public.program_plan_prices where plan_code=v_plan.plan_code and market_code=v_market and active and effective_from<=now() and (effective_until is null or effective_until>now());
  select * into v_route from public.payment_merchant_routes where route_key=v_price.merchant_route;
  v_requested_activation:=(p_data->>'activation_id')::uuid;
  select * into v_activation from public.journey_enrollment_activations
   where contact_id=p_contact and (v_requested_activation is null or id=v_requested_activation)
   order by created_at desc,id desc limit 1 for update;
  if not exists(select 1 from public.client_memberships m join public.client_access a on a.membership_id=m.id
    where m.activation_id=v_activation.id and m.primary_contact_id=p_contact and a.contact_id=p_contact
      and m.status not in ('cancelled','completed') and a.status not in ('inactive','suspended'))
   then raise exception 'plan_not_available'; end if;
  v_eligibility:=private.plan_eligibility(p_contact,v_plan.plan_code);
  if v_plan.plan_code is null or v_price.id is null or v_route.route_key is null or v_activation.plan_code is distinct from v_plan.plan_code
   or v_activation.plan_price_id is distinct from v_price.id
   or v_activation.amount_cents is distinct from v_price.amount_cents
   or v_activation.currency is distinct from v_price.currency
   or v_activation.market_code is distinct from v_market
   or not (v_eligibility->>'eligible')::boolean then raise exception 'plan_not_available'; end if;
  if cfg.enabled is distinct from true then raise exception 'payments_unavailable'; end if;
  if v_nmi then
   if p_mode is distinct from cfg.provider_mode
    or v_price.checkout_state is distinct from 'sandbox_ready'
    or (v_plan.billing_cadence='monthly' AND (
      v_plan.plan_code IS DISTINCT FROM 'holistic_foundations_3_month'
      OR v_price.amount_cents IS DISTINCT FROM 9900
      OR v_plan.minimum_commitment_months IS DISTINCT FROM 3
      OR v_plan.minimum_contract_amount_cents IS DISTINCT FROM 26700
      OR v_plan.post_commitment_behavior IS DISTINCT FROM 'continues_month_to_month'
    ))
   then raise exception 'payments_unavailable'; end if;
   if p_data->>'currency' is distinct from v_price.currency then raise exception 'country_route_unavailable'; end if;
   if v_market='CA' and coalesce(private.coaching_province(c.state),'QC')='QC'
   then raise exception 'enrollment_region_unavailable'; end if;
   v_payment_route:=case v_market when 'CA' then 'CA_NMI' when 'US' then 'US_NMI' end;
   if v_payment_route is null then raise exception 'country_route_unavailable'; end if;
  else raise exception 'payments_unavailable';
  end if;
  if exists (
   select 1 from private.payment_requests prior
   where prior.contact_id=p_contact and prior.product='program_plan' and prior.provider_mode=cfg.provider_mode
     and (prior.activation_id=v_activation.id or (prior.activation_id is null and prior.plan_price_id=v_price.id))
     and prior.status not in ('refunded','voided')
     and (prior.expires_at is null or prior.expires_at>now()
       or prior.status in ('authorized','paid','settled','review')
       or exists(select 1 from private.payment_installments i where i.request_id=prior.id and i.status='processing'))
  ) then raise exception 'enrollment_payment_request_exists'; end if;
  expected:=v_price.amount_cents; approved_description:=v_plan.display_name;
  plan:=case when v_plan.billing_cadence='monthly' then 'monthly' else 'one_time' end;
 else raise exception 'invalid_product_or_amount'; end if;
 if (product='webinar' and plan<>'one_time') or plan not in ('one_time','monthly','installments')
 or (product='program_plan' and plan is distinct from (case when v_plan.billing_cadence='monthly' then 'monthly' else 'one_time' end))
 or (plan='monthly' and product<>'program_plan') then raise exception 'invalid_plan'; end if;
 if product='webinar' and not exists(select 1 from public.webinar_events e where e.id=cfg.webinar_event_id
 and e.registration_open and e.starts_at>now() and e.reservation_amount_cents=5000) then raise exception 'webinar_unconfigured'; end if;
 if jsonb_typeof(p_data->'schedule')<>'array' then raise exception 'invalid_schedule'; end if;
 for x in select value from jsonb_array_elements(p_data->'schedule') loop
  n:=n+1; if not ((x->>'amount_cents') ~ '^[1-9][0-9]{0,9}$') then raise exception 'invalid_amount'; end if;
  total:=total+(x->>'amount_cents')::int; due:=(x->>'due_at')::timestamptz;
  if due is null or due<now()-interval '5 minutes' or due<last_due then raise exception 'invalid_due_date'; end if;
  last_due:=due;
 end loop;
 if (plan='installments' and n not between 2 and 4) or (plan<>'installments' and n<>1) or total<>expected then raise exception 'unbalanced_plan'; end if;
 if length(approved_description) not between 1 and 500 then raise exception 'invalid_description'; end if;
 if p_data->>'expires_at' is not null and (p_data->>'expires_at')::timestamptz<=now() then raise exception 'invalid_expiration'; end if;
 insert into private.payment_requests(contact_id,activation_id,token_hash,nonce,product,plan_code,plan_price_id,market_code,minimum_commitment_months,coverage_months,minimum_contract_amount_cents,post_commitment_behavior,description,payer_name,payer_email,
 country,currency,merchant_route,provider_mode,plan,total_cents,webinar_event_id,created_by,expires_at,sales_rep,referral_source,campaign_source,internal_reference)
 values(p_contact,v_activation.id,p_token_hash,p_nonce,product,
 case when product='program_plan' then v_plan.plan_code end,case when product='program_plan' then v_price.id end,case when product='program_plan' then v_market end,
 case when product='program_plan' then v_plan.minimum_commitment_months end,case when product='program_plan' then v_plan.coverage_months end,
 case when product='program_plan' then v_plan.minimum_contract_amount_cents end,case when product='program_plan' then v_plan.post_commitment_behavior end,
 approved_description,coalesce(p_data->>'payer_name',concat_ws(' ',c.first_name,c.last_name)),
 lower(case when v_nmi then c.email else coalesce(p_data->>'payer_email',c.email) end),
 coalesce(v_market,'CA'),coalesce(v_price.currency,'CAD'),v_payment_route,cfg.provider_mode,plan,expected,
 case when product='webinar' then cfg.webinar_event_id end,p_actor,(p_data->>'expires_at')::timestamptz,
 left(coalesce(nullif(trim(p_data->>'sales_rep'),''),to_jsonb(c)->>'sales_rep_name'),120),
 left(coalesce(nullif(trim(p_data->>'referral_source'),''),to_jsonb(c)->>'referral_source'),160),
 left(coalesce(nullif(trim(p_data->>'campaign_source'),''),c.first_source),160),
 left(p_data->>'internal_reference',1000)) returning id into r;
 n:=0; for x in select value from jsonb_array_elements(p_data->'schedule') loop
  n:=n+1; insert into private.payment_installments(request_id,number,amount_cents,due_at) values(r,n,(x->>'amount_cents')::int,(x->>'due_at')::timestamptz);
 end loop;
 return r;
end; $function$;
CREATE OR REPLACE FUNCTION private.billing_test_usd_terms(actor uuid, person uuid)
 RETURNS private.billing_test_usd_fixture
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
        and a.amount_cents=9900 and a.commitment_months=3)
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
$function$;
CREATE OR REPLACE FUNCTION private.external_enrollment_plan(a journey_enrollment_activations, deposit integer, frequency text, n integer, first_due date, threshold integer, deposit_frequency text, deposit_n integer, deposit_first date)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
DECLARE
  total integer:=private.enrollment_fixed_total(a);
  gap integer;
  balance integer;
  phase_one jsonb;
  phase_two jsonb;
BEGIN
  IF total IS NULL THEN
    RAISE EXCEPTION 'Choose a program with a fixed total in the enrollment currency.' USING ERRCODE='22023';
  END IF;
  IF a.program_code='holistic-foundations' AND a.currency='CAD' AND a.plan_code='holistic_foundations_3_month'
       AND total=26700 THEN
    IF threshold IS NOT NULL AND threshold<>9900 THEN
      RAISE EXCEPTION 'Good Faith deposit must be CAD 99.00' USING ERRCODE='22023';
    END IF;
    threshold:=9900;
  ELSE
    threshold:=coalesce(threshold,1+(total-1)/3);
  END IF;
  IF deposit IS NULL OR deposit<0 OR deposit>total OR threshold NOT BETWEEN 1 AND total THEN
    RAISE EXCEPTION 'Check the amount received and the required deposit against the program total.' USING ERRCODE='22023';
  END IF;
  gap:=greatest(threshold-deposit,0);
  balance:=total-greatest(deposit,threshold);
  phase_one:=private.external_installment_schedule(gap,deposit_frequency,deposit_n,deposit_first);
  phase_two:=private.external_installment_schedule(balance,frequency,n,first_due);
  IF first_due<=(phase_one->-1->>'due_date')::date THEN
    RAISE EXCEPTION 'The first balance payment must be after the last scheduled deposit payment.' USING ERRCODE='22023';
  END IF;
  RETURN jsonb_build_object('currency',a.currency,'total_cents',total,
    'deposit_cents',deposit,'threshold_cents',threshold,
    'deposit_frequency',deposit_frequency,'deposit_installment_count',deposit_n,
    'deposit_first_due_date',deposit_first,'deposit_installment_cents',coalesce(gap/nullif(deposit_n,0),0),
    'deposit_schedule',phase_one,
    'installment_cents',coalesce(balance/nullif(n,0),0),'installment_count',n,'frequency',frequency,
    'first_due_date',first_due,'schedule',phase_two);
END $function$;

  select * into strict a from public.journey_enrollment_activations where id=draft.activation_id;
  if (select private.nmi_initial_prepayment_available(r) from private.payment_requests r where id=draft.id) is not true
    or private.payment_request_summary(draft.id)#>>'{enrollment_payment_options,monthly,initial_amount_cents}' is distinct from '9900'
    or private.payment_request_summary(draft.id)#>>'{enrollment_payment_options,prepaid,initial_amount_cents}' is distinct from '26700'
    or prior_agreements is distinct from (select jsonb_agg(to_jsonb(g) order by g.id) from public.client_agreements g where g.activation_id=any(ids))
    or prior_usd is distinct from (select jsonb_agg(to_jsonb(r) order by r.id) from private.payment_requests r where r.currency='USD')
    or prior_ledger<>(select count(*) from private.nmi_payment_ledger)
    or not exists(select from public.contacts c where c.id=draft.contact_id and (private.billing_test_usd_terms(c.assigned_to,c.id)).contact_id=c.id)
  then raise exception 'Price or isolation verification failed';end if;
end;
$price$;
commit;
