-- NMI enrollment renewals use the existing request, installment, attempt and ledger.
-- The vault credential and subscription state are private, separate from coaching.
BEGIN;

ALTER TABLE private.payment_requests DROP CONSTRAINT payment_requests_market_route;
ALTER TABLE private.payment_requests ADD CONSTRAINT payment_requests_market_route CHECK (
  (country='CA' AND currency='CAD' AND merchant_route='CA_AUTHORIZE_NET')
  OR (country='US' AND currency='USD' AND merchant_route='US_AUTHORIZE_NET')
  OR (country='GB' AND currency='GBP' AND merchant_route='GB_PAYMENT_PROVIDER_PENDING')
  OR (
    ((country='CA' AND currency='CAD' AND merchant_route='CA_NMI')
      OR (country='US' AND currency='USD' AND merchant_route='US_NMI'))
    AND (plan='one_time' OR (
      plan='monthly' AND product='program_plan' AND plan_code='holistic_foundations_3_month'
      AND total_cents=8900 AND minimum_commitment_months IS NOT DISTINCT FROM 3
      AND minimum_contract_amount_cents IS NOT DISTINCT FROM 26700
      AND post_commitment_behavior IS NOT DISTINCT FROM 'continues_month_to_month'
      AND activation_id IS NOT NULL
    ))
  )
);

CREATE TABLE private.nmi_enrollment_billing (
  payment_request_id uuid PRIMARY KEY REFERENCES private.payment_requests(id),
  status text NOT NULL CHECK (status IN ('processing','active','payment_method_required','review','hold','cancelled')),
  consent_at timestamptz NOT NULL DEFAULT now(),
  current_attempt_id uuid UNIQUE REFERENCES private.nmi_payment_attempts(id),
  current_card_tokenized boolean NOT NULL DEFAULT false,
  billing_anchor_at timestamptz,
  billing_anchor_number integer CHECK (billing_anchor_number>0),
  vault_id text CHECK (vault_id~'^[A-Za-z0-9_-]{1,64}$'),
  initial_transaction_id text CHECK (initial_transaction_id~'^[0-9]{1,40}$'),
  cancelled_at timestamptz,
  CHECK ((vault_id IS NULL)=(initial_transaction_id IS NULL)),
  CHECK ((billing_anchor_at IS NULL)=(billing_anchor_number IS NULL)),
  CHECK (NOT current_card_tokenized OR current_attempt_id IS NOT NULL),
  CHECK (status<>'active' OR (vault_id IS NOT NULL AND billing_anchor_at IS NOT NULL))
);
ALTER TABLE private.nmi_enrollment_billing ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.nmi_enrollment_billing FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX nmi_enrollment_renewal_due ON private.payment_requests(provider_mode,currency,next_subscription_due_at)
  WHERE plan='monthly' AND merchant_route IN ('CA_NMI','US_NMI') AND recurring_state='active';

CREATE FUNCTION private.nmi_enrollment_payer(r private.payment_requests,p_actor uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.client_memberships m
    JOIN public.client_access ca ON ca.membership_id=m.id AND ca.contact_id=m.primary_contact_id
    JOIN auth.users u ON u.id=ca.user_id
    WHERE m.activation_id=r.activation_id AND m.primary_contact_id=r.contact_id
      AND u.id=p_actor AND u.email_confirmed_at IS NOT NULL AND lower(u.email)=lower(r.payer_email)
      AND NOT ca.needs_onboarding_claim
  );
$$;
REVOKE ALL ON FUNCTION private.nmi_enrollment_payer(private.payment_requests,uuid)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.insert_payment_request_for_gateway(
 p_contact uuid,p_data jsonb,p_token_hash text,p_nonce uuid,p_actor uuid,p_gateway text,p_mode text
)
returns uuid language plpgsql security definer set search_path='' as $$
declare r uuid; x jsonb; n int:=0; total bigint:=0; expected int; approved_description text; last_due timestamptz; due timestamptz;
 c public.contacts; cfg private.payment_configuration; product text:=p_data->>'product'; plan text:=p_data->>'plan';
 v_market text; v_plan public.program_product_plans%rowtype; v_price public.program_plan_prices%rowtype;
 v_route public.payment_merchant_routes%rowtype; v_eligibility jsonb; v_activation public.journey_enrollment_activations%rowtype;
 v_requested_activation uuid; v_payment_route text;
 v_nmi boolean:=p_gateway='nmi';
begin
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
    or v_price.checkout_state is distinct from (case when p_mode='sandbox' then 'sandbox_ready' else 'live_ready' end)
    or (v_plan.billing_cadence='monthly' AND (
      v_plan.plan_code IS DISTINCT FROM 'holistic_foundations_3_month'
      OR v_price.amount_cents IS DISTINCT FROM 8900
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
  else
   if not v_route.payment_enabled or v_route.configuration_state<>'live_ready' or v_price.checkout_state<>'live_ready'
   then raise exception 'payments_unavailable'; end if;
   v_payment_route:=v_route.route_key;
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
 elsif product='webinar' then
  if (p_data->>'country') is distinct from 'CA' or (p_data->>'currency') is distinct from 'CAD' or (p_data->>'merchant_route') is distinct from 'CA_AUTHORIZE_NET' then raise exception 'country_route_unavailable'; end if;
  expected:=5000; approved_description:='ReVitalized Roadmap to a Healthy You — October 17, 2026';
 elsif product in ('coaching','custom') and (p_data->>'total_cents') ~ '^[1-9][0-9]{0,9}$' then expected:=(p_data->>'total_cents')::int; approved_description:=trim(p_data->>'description');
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
 coalesce(v_market,'CA'),coalesce(v_price.currency,'CAD'),coalesce(v_payment_route,'CA_AUTHORIZE_NET'),cfg.provider_mode,plan,expected,
 case when product='webinar' then cfg.webinar_event_id end,p_actor,(p_data->>'expires_at')::timestamptz,
 left(coalesce(nullif(trim(p_data->>'sales_rep'),''),c.sales_rep_name),120),
 left(coalesce(nullif(trim(p_data->>'referral_source'),''),c.referral_source),160),
 left(coalesce(nullif(trim(p_data->>'campaign_source'),''),c.first_source),160),
 left(p_data->>'internal_reference',1000)) returning id into r;
 n:=0; for x in select value from jsonb_array_elements(p_data->'schedule') loop
  n:=n+1; insert into private.payment_installments(request_id,number,amount_cents,due_at) values(r,n,(x->>'amount_cents')::int,(x->>'due_at')::timestamptz);
 end loop;
 return r;
end; $$;


CREATE OR REPLACE FUNCTION private.nmi_apply_outcome(p_attempt private.nmi_payment_attempts,p_data jsonb)
returns private.nmi_payment_attempts language plpgsql security definer set search_path='' as $$
declare updated_attempt private.nmi_payment_attempts; requested_state text:=p_data->>'status'; new_status text;
  transaction_id text:=p_data->>'provider_transaction_id'; vault text:=p_data->>'vault_id';
  decline_code text:=p_data->>'failure_code';
begin
  if p_attempt.id is null or p_attempt.provider_mode is distinct from p_data->>'provider_mode'
    or p_attempt.currency is distinct from p_data->>'currency' or p_attempt.amount_cents is distinct from (p_data->>'amount_cents')::int
    or requested_state is null or requested_state not in ('paid','refunded','voided','failed','review')
    or (requested_state='paid' and p_attempt.original_attempt_id is not null)
    or (requested_state='refunded' and p_attempt.purpose<>'refund')
    or (requested_state='voided' and p_attempt.purpose<>'void')
    or (requested_state in ('paid','refunded','voided') and transaction_id is null)
    or (decline_code is not null and (requested_state<>'failed' or decline_code !~ '^nmi_[234][0-9]{2}$'))
    or (p_attempt.provider_transaction_id is not null and transaction_id is not null and p_attempt.provider_transaction_id<>transaction_id)
    or (vault is not null and ((p_attempt.purpose not in ('membership_start','membership_renewal') and not (
        p_attempt.purpose='sale' and exists(
          select 1 from private.nmi_enrollment_billing b
          where b.payment_request_id=p_attempt.payment_request_id and b.current_attempt_id=p_attempt.id
            and b.current_card_tokenized
        )
      ) and p_attempt.vault_id is null) or requested_state<>'paid'
      or (p_attempt.vault_id is not null and p_attempt.vault_id<>vault)))
  then raise exception 'transaction_mismatch'; end if;

  new_status:=case when requested_state in ('failed','review') then requested_state else 'succeeded' end;
  if p_attempt.status in ('failed','succeeded') then
    if new_status='review' then return p_attempt; end if;
    if new_status<>p_attempt.status then raise exception 'outcome_requires_review'; end if;
  end if;

  update private.nmi_payment_attempts set status=new_status,
    provider_transaction_id=case when new_status='review' then provider_transaction_id else coalesce(transaction_id,provider_transaction_id) end,
    vault_id=coalesce(vault,vault_id),failure_code=coalesce(failure_code,decline_code),
    occurred_at=case when status=new_status then coalesce(occurred_at,now()) else now() end
  where id=p_attempt.id returning * into updated_attempt;
  return updated_attempt;
end;
$$;

CREATE OR REPLACE FUNCTION public.nmi_checkout_command(p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  request private.payment_requests;
  contact public.contacts;
  recurring private.nmi_enrollment_billing;
  is_recurring boolean;
  region text;
  checkout jsonb;
BEGIN
  SELECT * INTO request FROM private.payment_requests WHERE token_hash=p_data->>'token_hash' FOR UPDATE;
  IF request.product='program_plan' THEN
    SELECT * INTO contact FROM public.contacts WHERE id=request.contact_id;
    IF request.country='CA' THEN region:=private.coaching_province(contact.state); END IF;
    IF lower(contact.email) IS DISTINCT FROM lower(request.payer_email)
      OR private.normalized_contact_market(contact.country) IS DISTINCT FROM request.country
      OR (request.country='CA' AND coalesce(region,'QC')='QC')
      OR NOT EXISTS (
        SELECT 1 FROM public.journey_enrollment_activations a
        JOIN public.client_memberships m ON m.activation_id=a.id AND m.primary_contact_id=a.contact_id
        JOIN public.client_access ca ON ca.membership_id=m.id AND ca.contact_id=a.contact_id
        JOIN private.payment_configuration cfg ON cfg.singleton AND cfg.enabled AND cfg.provider_mode=request.provider_mode
        WHERE a.id=request.activation_id AND a.contact_id=request.contact_id AND a.currency=request.currency
          AND a.plan_price_id=request.plan_price_id AND a.amount_cents=request.total_cents
          AND m.status NOT IN ('cancelled','completed') AND ca.status NOT IN ('inactive','suspended')
      )
    THEN RAISE EXCEPTION 'link_unavailable'; END IF;
  END IF;

  is_recurring:=request.product='program_plan' AND request.plan='monthly'
    AND request.merchant_route IN ('CA_NMI','US_NMI');
  IF is_recurring THEN
    IF p_data->'recurring_consent' IS DISTINCT FROM 'true'::jsonb
      OR p_data->>'consent_version' IS DISTINCT FROM 'payments-v1'
    THEN RAISE EXCEPTION 'consent_required'; END IF;
    SELECT * INTO recurring FROM private.nmi_enrollment_billing WHERE payment_request_id=request.id FOR UPDATE;
    IF recurring.status='payment_method_required'
      AND NOT private.nmi_enrollment_payer(request,(p_data->>'actor_id')::uuid)
    THEN RAISE EXCEPTION 'verified_sign_in_required'; END IF;
    IF recurring.status IN ('processing','review','hold') THEN RAISE EXCEPTION 'payment_processing'; END IF;
    IF recurring.status IN ('active','cancelled') THEN RAISE EXCEPTION 'subscription_managed'; END IF;
  END IF;

  checkout:=private.nmi_checkout_link_command(p_action,p_data);
  IF is_recurring AND p_action='claim' THEN
    INSERT INTO private.nmi_enrollment_billing(payment_request_id,status,current_attempt_id,current_card_tokenized)
      VALUES(request.id,'processing',(checkout#>>'{attempt,id}')::uuid,true)
    ON CONFLICT(payment_request_id) DO UPDATE
      SET status='processing',consent_at=now(),current_attempt_id=excluded.current_attempt_id,current_card_tokenized=true;
    UPDATE private.payment_requests SET recurring_state='subscription_processing' WHERE id=request.id;
  END IF;
  RETURN checkout||jsonb_build_object('product',request.product,'plan',request.plan,'country',request.country,'region',region);
END;
$$;

-- Financial state changes are serialized by the request. Trigger name order
-- projects the ledger first, then billing, and refreshes enrollment last.
CREATE FUNCTION private.nmi_enrollment_recurring_outcome() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
DECLARE
  request private.payment_requests;
  recurring private.nmi_enrollment_billing;
  installment private.payment_installments;
  paid_at timestamptz;
  anchor_at timestamptz;
  anchor_number integer;
  next_due timestamptz;
BEGIN
  SELECT * INTO request FROM private.payment_requests
  WHERE id=NEW.payment_request_id AND plan='monthly' AND merchant_route IN ('CA_NMI','US_NMI') FOR UPDATE;
  IF NOT FOUND THEN RETURN NEW; END IF;
  SELECT * INTO recurring FROM private.nmi_enrollment_billing WHERE payment_request_id=request.id FOR UPDATE;
  IF NOT FOUND THEN RETURN NEW; END IF;

  -- A charge already sent can still settle after autopay stops. Keep its ledger
  -- outcome while leaving the schedule stopped and the billing credential cleared.
  IF recurring.status IN ('cancelled','hold') THEN
    IF recurring.current_attempt_id=NEW.id AND NEW.status IN ('succeeded','failed') THEN
      UPDATE private.nmi_enrollment_billing SET current_attempt_id=NULL,current_card_tokenized=false
      WHERE payment_request_id=request.id;
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.original_attempt_id IS NOT NULL THEN
    IF NEW.status='succeeded' THEN
      UPDATE private.nmi_enrollment_billing SET status='hold' WHERE payment_request_id=request.id;
      UPDATE private.payment_requests SET recurring_state='attention',next_subscription_due_at=NULL WHERE id=request.id;
    END IF;
    RETURN NEW;
  END IF;

  IF recurring.current_attempt_id IS DISTINCT FROM NEW.id THEN RETURN NEW; END IF;
  IF NEW.status='review' OR (NEW.status='succeeded' AND recurring.current_card_tokenized AND NEW.vault_id IS NULL) THEN
    UPDATE private.nmi_enrollment_billing SET status='review' WHERE payment_request_id=request.id;
    UPDATE private.payment_requests SET recurring_state='attention' WHERE id=request.id;
  ELSIF NEW.status='failed' THEN
    UPDATE private.nmi_enrollment_billing SET status='payment_method_required',current_attempt_id=NULL,current_card_tokenized=false
    WHERE payment_request_id=request.id;
    UPDATE private.payment_requests SET recurring_state='payment_method_required' WHERE id=request.id;
  ELSIF NEW.status='succeeded' THEN
    SELECT * INTO STRICT installment FROM private.payment_installments
    WHERE id=NEW.installment_id AND request_id=request.id;
    paid_at:=coalesce(NEW.occurred_at,now());
    anchor_at:=coalesce(recurring.billing_anchor_at,paid_at);
    anchor_number:=coalesce(recurring.billing_anchor_number,installment.number);
    next_due:=anchor_at+make_interval(months=>installment.number-anchor_number+1);
    IF next_due<=greatest(paid_at,now()) THEN
      anchor_at:=greatest(paid_at,now());
      anchor_number:=installment.number;
      next_due:=anchor_at+interval '1 month';
    END IF;

    INSERT INTO private.payment_installments(request_id,number,amount_cents,due_at)
    VALUES(request.id,installment.number+1,request.total_cents,next_due);
    UPDATE private.nmi_enrollment_billing SET
      status='active',current_attempt_id=NULL,current_card_tokenized=false,
      billing_anchor_at=anchor_at,billing_anchor_number=anchor_number,
      vault_id=coalesce(NEW.vault_id,recurring.vault_id),
      initial_transaction_id=CASE WHEN recurring.current_card_tokenized
        THEN NEW.provider_transaction_id ELSE recurring.initial_transaction_id END
    WHERE payment_request_id=request.id;
    UPDATE private.payment_requests SET recurring_state='active',next_subscription_due_at=next_due WHERE id=request.id;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER nmi_recurring_enrollment_outcome AFTER UPDATE OF status,vault_id
  ON private.nmi_payment_attempts FOR EACH ROW
  WHEN (NEW.payment_request_id IS NOT NULL
    AND (OLD.status IS DISTINCT FROM NEW.status OR OLD.vault_id IS DISTINCT FROM NEW.vault_id))
  EXECUTE FUNCTION private.nmi_enrollment_recurring_outcome();
REVOKE ALL ON FUNCTION private.nmi_enrollment_recurring_outcome() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.nmi_enrollment_recurring_command(p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  request private.payment_requests;
  recurring private.nmi_enrollment_billing;
  installment private.payment_installments;
  contact public.contacts;
  attempt private.nmi_payment_attempts;
  region text;
  in_flight boolean;
  mode text:=p_data->>'provider_mode';
BEGIN
  IF p_action='cancel' THEN
    SELECT r.* INTO request FROM private.payment_requests r
    JOIN private.nmi_enrollment_billing b ON b.payment_request_id=r.id
    WHERE r.provider_mode=mode AND (
      (p_data->>'token_hash' IS NOT NULL AND r.token_hash=p_data->>'token_hash')
      OR (p_data->>'token_hash' IS NULL AND r.activation_id=(p_data->>'activation_id')::uuid)
    ) AND private.nmi_enrollment_payer(r,(p_data->>'actor_id')::uuid)
    ORDER BY r.created_at DESC,r.id DESC LIMIT 1 FOR UPDATE OF r;
    IF NOT FOUND THEN RAISE EXCEPTION 'link_unavailable'; END IF;
    SELECT * INTO STRICT recurring FROM private.nmi_enrollment_billing WHERE payment_request_id=request.id FOR UPDATE;
    in_flight:=EXISTS(SELECT 1 FROM private.nmi_payment_attempts
      WHERE id=recurring.current_attempt_id AND status IN ('processing','review'));
    UPDATE private.nmi_enrollment_billing SET status='cancelled',vault_id=NULL,initial_transaction_id=NULL,
      cancelled_at=coalesce(cancelled_at,now()),
      current_attempt_id=CASE WHEN in_flight THEN current_attempt_id END,
      current_card_tokenized=in_flight AND current_card_tokenized
    WHERE payment_request_id=request.id;
    UPDATE private.payment_requests SET recurring_state='cancelled',next_subscription_due_at=NULL WHERE id=request.id;
    RETURN jsonb_build_object('recurring_state','cancelled','in_flight',in_flight);
  END IF;

  IF p_action IS DISTINCT FROM 'due_claim' THEN RAISE EXCEPTION 'invalid_request'; END IF;
  SELECT r.* INTO request FROM private.payment_requests r
  JOIN private.nmi_enrollment_billing b ON b.payment_request_id=r.id
  JOIN private.payment_configuration cfg ON cfg.singleton AND cfg.enabled AND cfg.provider_mode=r.provider_mode
  WHERE r.plan='monthly' AND r.merchant_route IN ('CA_NMI','US_NMI') AND r.recurring_state='active'
    AND r.provider_mode=mode AND (p_data->'currencies') ? r.currency
    AND (mode='live' OR (p_data->'sandbox_recipients') ? lower(r.payer_email))
    AND r.next_subscription_due_at<=now() AND b.status='active'
  ORDER BY r.next_subscription_due_at,r.id LIMIT 1 FOR UPDATE OF r SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO STRICT recurring FROM private.nmi_enrollment_billing WHERE payment_request_id=request.id FOR UPDATE;
  IF recurring.status<>'active' OR recurring.current_attempt_id IS NOT NULL THEN RETURN NULL; END IF;

  SELECT * INTO STRICT contact FROM public.contacts WHERE id=request.contact_id FOR SHARE;
  IF request.country='CA' THEN region:=private.coaching_province(contact.state); END IF;
  IF lower(contact.email) IS DISTINCT FROM lower(request.payer_email)
    OR private.normalized_contact_market(contact.country) IS DISTINCT FROM request.country
    OR (request.country='CA' AND coalesce(region,'QC')='QC')
    OR NOT EXISTS (
      SELECT 1 FROM public.journey_enrollment_activations a
      JOIN public.client_memberships m ON m.activation_id=a.id AND m.primary_contact_id=a.contact_id
      JOIN public.client_access ca ON ca.membership_id=m.id AND ca.contact_id=a.contact_id
      WHERE a.id=request.activation_id AND a.contact_id=request.contact_id
        AND a.currency=request.currency AND a.plan_price_id=request.plan_price_id AND a.amount_cents=request.total_cents
        AND m.status NOT IN ('cancelled','completed') AND ca.status NOT IN ('inactive','suspended')
        AND private.enrollment_gates_complete(a)
    )
  THEN
    UPDATE private.nmi_enrollment_billing SET status='hold' WHERE payment_request_id=request.id;
    UPDATE private.payment_requests SET recurring_state='attention',next_subscription_due_at=NULL WHERE id=request.id;
    RETURN NULL;
  END IF;

  SELECT * INTO STRICT installment FROM private.payment_installments WHERE request_id=request.id
    AND number>1 AND amount_cents=request.total_cents AND status='pending' AND due_at=request.next_subscription_due_at
    FOR UPDATE;
  attempt:=private.nmi_claim_attempt(request.contact_id,request.id,installment.id,NULL,'sale',request.provider_mode,
    request.currency,installment.amount_cents);
  UPDATE private.payment_installments SET status='processing' WHERE id=installment.id;
  UPDATE private.nmi_enrollment_billing SET status='processing',current_attempt_id=attempt.id,current_card_tokenized=false
    WHERE payment_request_id=request.id;
  UPDATE private.payment_requests SET recurring_state='subscription_processing' WHERE id=request.id;
  RETURN jsonb_build_object('attempt',to_jsonb(attempt),'description',request.description,'payer_email',request.payer_email,
    'country',request.country,'region',region,'vault_id',recurring.vault_id,'initial_transaction_id',recurring.initial_transaction_id);
END;
$$;
REVOKE ALL ON FUNCTION public.nmi_enrollment_recurring_command(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.nmi_enrollment_recurring_command(text,jsonb) TO service_role;

COMMIT;
