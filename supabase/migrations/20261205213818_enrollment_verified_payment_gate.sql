-- Bind each new program-plan obligation to the enrollment established through the journey.
-- Historical unbound links are kept intact. Contact or plan similarity cannot establish provenance.
BEGIN;

ALTER TABLE private.payment_requests
  ADD COLUMN activation_id uuid REFERENCES public.journey_enrollment_activations(id),
  ADD CONSTRAINT payment_requests_enrollment_product
    CHECK (activation_id IS NULL OR product='program_plan');
CREATE INDEX payment_requests_enrollment_lookup ON private.payment_requests(activation_id)
  WHERE activation_id IS NOT NULL;

CREATE FUNCTION private.enrollment_initial_net_paid(a public.journey_enrollment_activations)
RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce(max(balance.net_cents),0)
  FROM private.payment_requests r
  JOIN private.payment_configuration cfg ON cfg.singleton AND cfg.provider_mode=r.provider_mode
  CROSS JOIN LATERAL private.payment_invoice_ledger(r) balance
  WHERE r.activation_id=a.id
    AND r.contact_id=a.contact_id AND r.currency=a.currency AND r.market_code=a.market_code
    AND r.product='program_plan' AND r.plan_code=a.plan_code AND r.plan_price_id=a.plan_price_id
    AND r.total_cents=a.amount_cents;
$$;
REVOKE ALL ON FUNCTION private.enrollment_initial_net_paid(public.journey_enrollment_activations)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.enrollment_payment_satisfied(a public.journey_enrollment_activations)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce(a.amount_cents>0 AND private.enrollment_initial_net_paid(a)=a.amount_cents,false);
$$;
COMMENT ON FUNCTION private.enrollment_payment_satisfied(public.journey_enrollment_activations)
IS 'Enrollment payment is satisfied by the verified net first installment of an exact program-plan obligation.';

CREATE OR REPLACE FUNCTION private.guard_production_payment_hold() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.payment_url IS NOT NULL OR NEW.payment_status IN ('waived','partially_paid')
    OR (NEW.payment_status='paid') IS DISTINCT FROM private.enrollment_payment_satisfied(NEW)
  THEN RAISE EXCEPTION 'Payments v1 requires a verified enrollment payment' USING ERRCODE='42501'; END IF;
  RETURN NEW;
END;
$$;

-- Authorize.Net reconciliation already verifies the provider transaction and binds the
-- installment before projecting a ledger record. Preserve the hold on manual writes.
CREATE OR REPLACE FUNCTION private.deny_unreleased_production_payment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF TG_OP IN ('INSERT','UPDATE')
    AND auth.role()='service_role'
    AND NEW.recorded_by IS NULL AND NEW.payment_method='integrated_processor'
    AND NEW.provider='authorize_net' AND NEW.transaction_type='payment'
    AND EXISTS (
      SELECT 1 FROM private.payment_provider_transactions t
      JOIN private.payment_requests r ON r.id=t.request_id
      JOIN private.payment_installments i ON i.id=t.installment_id AND i.request_id=r.id
      WHERE t.transaction_id=NEW.provider_transaction_id
        AND t.merchant_route=NEW.merchant_route AND t.provider_mode=NEW.provider_mode
        AND r.id=NEW.payment_request_id AND i.id=NEW.installment_id AND r.activation_id IS NOT NULL
        AND (NEW.activation_id IS NULL OR NEW.activation_id=r.activation_id)
        AND r.contact_id=NEW.contact_id AND r.currency=NEW.currency
        AND t.amount_cents=NEW.amount_cents AND t.status=NEW.provider_status
        AND ((NEW.status='recorded' AND t.status IN ('paid','settled'))
          OR (NEW.status='voided' AND t.status='voided')
          OR (NEW.status='reversed' AND t.status='refunded'))
    )
  THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Enrollment payment recording requires verified provider reconciliation' USING ERRCODE='42501';
END;
$$;

CREATE FUNCTION private.refresh_lifecycle_from_payment_ledger() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  a public.journey_enrollment_activations;
  projected_status text;
BEGIN
  SELECT activation.* INTO a
  FROM private.payment_requests request
  JOIN public.journey_enrollment_activations activation ON activation.id=request.activation_id
  WHERE request.id=NEW.payment_request_id FOR UPDATE OF activation;
  IF NOT FOUND THEN RETURN NEW; END IF;

  projected_status:=CASE
    WHEN private.enrollment_payment_satisfied(a) THEN 'paid'
    WHEN a.payment_status='paid' THEN 'refunded'
    ELSE a.payment_status
  END;
  IF a.payment_status IS DISTINCT FROM projected_status THEN
    UPDATE public.journey_enrollment_activations SET payment_status=projected_status,updated_at=now() WHERE id=a.id;
  ELSE
    PERFORM private.refresh_client_lifecycle(a.id);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.refresh_lifecycle_from_payment_ledger() FROM PUBLIC,anon,authenticated,service_role;
-- Run after nmi_project_payment_outcome so checkout and reconciliation both lock
-- the payment request before lifecycle refresh locks its activation.
CREATE TRIGGER zz_enrollment_lifecycle_from_nmi_attempt AFTER INSERT OR UPDATE OF status,provider_transaction_id
  ON private.nmi_payment_attempts FOR EACH ROW
  WHEN (NEW.status<>'processing' AND NEW.payment_request_id IS NOT NULL)
  EXECUTE FUNCTION private.refresh_lifecycle_from_payment_ledger();
CREATE TRIGGER enrollment_lifecycle_from_authorize_net_ledger AFTER INSERT OR UPDATE OF status,provider_status
  ON public.payment_records FOR EACH ROW EXECUTE FUNCTION private.refresh_lifecycle_from_payment_ledger();

-- Link issuance and provider reconciliation serialize on the activation. Once a
-- link exists, a later edit cannot move that payment obligation to other terms.
CREATE FUNCTION private.lock_enrollment_payment_terms() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF (NEW.contact_id,NEW.plan_code,NEW.plan_price_id,NEW.amount_cents,NEW.currency,NEW.market_code)
    IS DISTINCT FROM (OLD.contact_id,OLD.plan_code,OLD.plan_price_id,OLD.amount_cents,OLD.currency,OLD.market_code)
    AND EXISTS (SELECT 1 FROM private.payment_requests r WHERE r.activation_id=OLD.id)
  THEN RAISE EXCEPTION 'Issued enrollment payment terms are locked' USING ERRCODE='22023'; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.lock_enrollment_payment_terms() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER lock_enrollment_payment_terms
  BEFORE UPDATE OF contact_id,plan_code,plan_price_id,amount_cents,currency,market_code
  ON public.journey_enrollment_activations FOR EACH ROW EXECUTE FUNCTION private.lock_enrollment_payment_terms();

create function private.insert_payment_request_for_gateway(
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
    or v_plan.billing_cadence<>'annual'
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


REVOKE ALL ON FUNCTION private.insert_payment_request_for_gateway(uuid,jsonb,text,uuid,uuid,text,text)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.insert_payment_request(p_contact uuid,p_data jsonb,p_token_hash text,p_nonce uuid,p_actor uuid)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
  SELECT private.insert_payment_request_for_gateway(p_contact,p_data,p_token_hash,p_nonce,p_actor,'authorize_net',NULL);
$$;

-- The existing authenticated RPC always follows its approved catalog route. Only
-- the server that verifies the staff actor and NMI configuration can select NMI.
CREATE FUNCTION public.staff_create_enrollment_payment_request(p_contact uuid,p_data jsonb,p_token_hash text,p_nonce uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor uuid:=(p_data->>'actor_id')::uuid;
BEGIN
  IF p_data->>'product' IS DISTINCT FROM 'program_plan'
    OR p_data->>'gateway' IS DISTINCT FROM 'nmi'
    OR NOT EXISTS (
      SELECT 1 FROM public.staff_access s WHERE s.user_id=actor AND s.status='active'
        AND (s.role<>'coach' OR s.onboarding_status='complete')
        AND private.staff_action_allowed(actor,'finance.manage',p_contact)
    )
  THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
  RETURN private.insert_payment_request_for_gateway(p_contact,p_data,p_token_hash,p_nonce,actor,'nmi',p_data->>'provider_mode');
END;
$$;
REVOKE ALL ON FUNCTION public.staff_create_enrollment_payment_request(uuid,jsonb,text,uuid)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.staff_create_enrollment_payment_request(uuid,jsonb,text,uuid) TO service_role;

ALTER FUNCTION public.nmi_checkout_command(text,jsonb) SET SCHEMA private;
ALTER FUNCTION private.nmi_checkout_command(text,jsonb) RENAME TO nmi_checkout_link_command;
REVOKE ALL ON FUNCTION private.nmi_checkout_link_command(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.nmi_checkout_command(p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  request private.payment_requests;
  contact public.contacts;
  region text;
  context jsonb;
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
  context:=private.nmi_checkout_link_command(p_action,p_data);
  RETURN context||jsonb_build_object('product',request.product,'plan',request.plan,'country',request.country,'region',region);
END;
$$;
REVOKE ALL ON FUNCTION public.nmi_checkout_command(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.nmi_checkout_command(text,jsonb) TO service_role;

create or replace function private.enrollment_gates_complete(a public.journey_enrollment_activations)
returns boolean
language sql
stable
security definer
set search_path to 'pg_catalog','public','private'
as $$
  select private.enrollment_payment_satisfied(a)
  and (
    case
      when a.program_code='holistic-foundations'
        and not private.production_client_agreement_publication_released()
      then false
      when exists (
        select 1
        from public.program_agreement_requirements par
        where par.program_code=a.program_code
          and (par.plan_code=a.plan_code or (par.plan_code is null and a.program_code<>'holistic-foundations'))
          and (par.billing_choice is null or par.billing_choice=a.billing_choice)
          and (par.currency is null or par.currency=a.currency)
          and par.active
          and par.required
      ) then
        not exists (
          select 1
          from public.program_agreement_requirements par
          where par.program_code=a.program_code
            and (par.plan_code=a.plan_code or (par.plan_code is null and a.program_code<>'holistic-foundations'))
            and (par.billing_choice is null or par.billing_choice=a.billing_choice)
            and (par.currency is null or par.currency=a.currency)
            and par.active
            and par.required
            and not exists (
              select 1
              from public.client_agreements ca
              where ca.activation_id=a.id
                and ca.contact_id=a.contact_id
                and ca.agreement_template_id=par.agreement_template_id
                and private.agreement_signatures_satisfied(ca)
            )
        )
      when a.program_code='holistic-foundations' then false
      else
        (
          exists (
            select 1
            from public.client_agreements ca
            join public.agreement_templates t on t.id=ca.agreement_template_id
            where ca.activation_id=a.id
              and (t.status<>'retired' or ca.status in ('signed','waived'))
          )
          and not exists (
            select 1
            from public.client_agreements ca
            join public.agreement_templates t on t.id=ca.agreement_template_id
            where ca.activation_id=a.id
              and (t.status<>'retired' or ca.status in ('signed','waived'))
              and not private.agreement_signatures_satisfied(ca)
          )
        )
        or (
          a.agreement_status='waived'
          and not exists (
            select 1
            from public.client_agreements ca
            join public.agreement_templates t on t.id=ca.agreement_template_id
            where ca.activation_id=a.id
              and (t.status<>'retired' or ca.status in ('signed','waived'))
          )
        )
    end
  );
$$;

-- The enrollment table's permissive policy is staff-only. Expose the existing
-- readiness fields through the same verified, claimed membership boundary as onboarding.
CREATE FUNCTION private.my_claimed_enrollment_readiness()
RETURNS TABLE(
  activation_id uuid,program_code text,program_name text,agreed_amount_cents integer,currency text,
  payment_status text,agreement_status text,access_status text,incomplete_agreements integer,
  required_signatures integer,collected_signatures integer,enrollment_requirements_complete boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='pg_catalog','public','private' AS $$
 SELECT a.id AS activation_id,
    a.program_code,
    a.program_name,
    a.amount_cents AS agreed_amount_cents,
    a.currency,
    a.payment_status,
    a.agreement_status,
    a.access_status,
    COALESCE(( SELECT count(*)::integer AS count
           FROM client_agreements ca_1
          WHERE ca_1.activation_id = a.id AND (ca_1.status <> ALL (ARRAY['signed'::text, 'waived'::text]))), 0) AS incomplete_agreements,
    COALESCE(( SELECT sum(ca_1.required_client_signatures) FILTER (WHERE ca_1.status<>'waived')::integer AS sum
           FROM client_agreements ca_1
          WHERE ca_1.activation_id = a.id), 0) AS required_signatures,
    COALESCE(( SELECT count(*)::integer AS count
           FROM agreement_acceptances aa
             JOIN client_agreements ca_1 ON ca_1.id = aa.client_agreement_id
          WHERE ca_1.activation_id = a.id AND ca_1.status<>'waived' AND aa.accepted_terms AND aa.content_hash=coalesce(ca_1.rendered_content_hash,ca_1.content_hash) AND (aa.signer_role = ANY (ARRAY['primary_client'::text, 'secondary_client'::text]))), 0) AS collected_signatures,
    private.enrollment_gates_complete(a) AS enrollment_requirements_complete
   FROM journey_enrollment_activations a
     JOIN client_memberships cm ON cm.activation_id=a.id AND cm.primary_contact_id=a.contact_id
     JOIN client_access ca ON ca.membership_id=cm.id AND ca.contact_id=a.contact_id
  WHERE ca.user_id = (SELECT auth.uid())
    AND NOT ca.needs_onboarding_claim
    AND ca.status IN ('invited','onboarding','ready','active','payment_suspended')
    AND cm.status NOT IN ('cancelled','completed')
  ORDER BY a.created_at DESC
 LIMIT 1;
$$;
REVOKE ALL ON FUNCTION private.my_claimed_enrollment_readiness() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.my_claimed_enrollment_readiness() TO authenticated,service_role;

CREATE OR REPLACE VIEW public.my_enrollment_readiness WITH (security_invoker=true) AS
SELECT * FROM private.my_claimed_enrollment_readiness();

CREATE OR REPLACE FUNCTION private.production_client_enrollment_state(p_contact_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.journey_enrollment_activations%rowtype; c public.contacts%rowtype; delivery jsonb; eligibility jsonb;
BEGIN
 PERFORM private.require_production_enrollment_owner(p_contact_id);
 SELECT * INTO c FROM public.contacts WHERE id=p_contact_id;
 SELECT * INTO a FROM public.journey_enrollment_activations WHERE contact_id=p_contact_id ORDER BY created_at DESC LIMIT 1;
 IF a.plan_code IS NOT NULL THEN eligibility:=private.plan_eligibility(p_contact_id,a.plan_code); END IF;
 SELECT jsonb_build_object('status',d.status,'provider_accepted',d.provider_message_id IS NOT NULL,'updated_at',d.updated_at)
 INTO delivery FROM public.notification_delivery_jobs d JOIN public.client_agreements g ON g.id=d.client_agreement_id
 WHERE g.activation_id=a.id ORDER BY d.created_at DESC LIMIT 1;
 RETURN jsonb_build_object('email',c.email,'recipient_approved',true,'enrollment_created',a.id IS NOT NULL,'activation_id',a.id,
  'program_code',a.program_code,'program_name',a.program_name,'plan_code',a.plan_code,'plan_price_id',a.plan_price_id,
  'market_code',a.market_code,'merchant_route',a.merchant_route,'billing_choice',a.billing_choice,'billing_cadence',a.billing_cadence,
  'amount_cents',a.amount_cents,'currency',a.currency,'commitment_months',a.commitment_months,'coverage_months',a.coverage_months,
  'minimum_contract_amount_cents',a.minimum_contract_amount_cents,'post_commitment_behavior',a.post_commitment_behavior,'eligibility',eligibility,
  'agreement_status',a.agreement_status,'payment_status',a.payment_status,
  'payment_satisfied',coalesce(private.enrollment_payment_satisfied(a),false),'activation_status',a.access_status,
  'agreement_publication_status',(SELECT config_value->>'status' FROM public.app_runtime_config WHERE config_key='production_client_agreement_publication' AND active),
  'agreement_publication_reason',(SELECT config_value->>'reason' FROM public.app_runtime_config WHERE config_key='production_client_agreement_publication' AND active),
  'agreement_mapping_ready',private.production_client_agreement_publication_released() AND a.plan_code IS NOT NULL AND EXISTS(
    SELECT 1 FROM public.program_agreement_requirements r JOIN public.agreement_templates t ON t.id=r.agreement_template_id
    WHERE r.program_code=a.program_code AND r.plan_code=a.plan_code AND (r.currency IS NULL OR r.currency=a.currency)
      AND r.active AND r.required AND t.status='published' AND t.audience='client' AND t.document_type='client_contract'),
  'agreement_count',(SELECT count(*) FROM public.client_agreements WHERE activation_id=a.id),'invitation',delivery,
  'ready_for_access',CASE WHEN a.id IS NOT NULL THEN private.enrollment_gates_complete(a) ELSE false END,
  'member_access',(SELECT status FROM public.client_access WHERE contact_id=p_contact_id),
  'account_claimed',(SELECT user_id IS NOT NULL AND NOT needs_onboarding_claim FROM public.client_access WHERE contact_id=p_contact_id),
  'membership_status',(SELECT m.status FROM public.client_access ca JOIN public.client_memberships m ON m.id=ca.membership_id WHERE ca.contact_id=p_contact_id));
END $$;

CREATE OR REPLACE FUNCTION private.client_onboarding_context() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,private AS $$
DECLARE ca public.client_access%rowtype; v_enrollments jsonb; v_agreements jsonb; v_notices jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 SELECT * INTO ca FROM public.client_access WHERE user_id=auth.uid();
 IF ca.needs_onboarding_claim THEN ca.contact_id:=NULL; ca.status:='invitation_required'; END IF;
 IF ca.status IN ('inactive','suspended') THEN RETURN jsonb_build_object('access_state',ca.status,'full_access',false,'enrollments','[]'::jsonb,'agreements','[]'::jsonb,'notifications','[]'::jsonb); END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('activation_id',a.id,'program_name',a.program_name,'program_code',a.program_code,'billing_choice',a.billing_choice,'commitment_months',a.commitment_months,'amount_cents',a.amount_cents,'currency',a.currency,'payment_url',NULL,'payment_status',a.payment_status,'payment_satisfied',private.enrollment_payment_satisfied(a),'requirements_complete',private.enrollment_gates_complete(a),'net_paid_cents',private.enrollment_initial_net_paid(a),'access_status',a.access_status)),'[]') INTO v_enrollments FROM public.journey_enrollment_activations a WHERE a.contact_id=ca.contact_id;
 SELECT coalesce(jsonb_agg(jsonb_build_object('client_agreement_id',a.id,'name',t.name,'template_version',a.template_version,'content_text',coalesce(a.rendered_content_text,t.content_text),'content_hash',coalesce(a.rendered_content_hash,a.content_hash),'status',a.status,'required_client_signatures',a.required_client_signatures,'signer_role',private.agreement_signer_role(a.id),'already_signed',EXISTS(SELECT 1 FROM public.agreement_acceptances aa WHERE aa.client_agreement_id=a.id AND aa.signed_by_user_id=auth.uid() AND aa.accepted_terms),'accepted_signatures',(SELECT count(DISTINCT signed_by_user_id) FROM public.agreement_acceptances aa WHERE aa.client_agreement_id=a.id AND aa.accepted_terms AND aa.signer_role IN ('primary_client','secondary_client') AND aa.content_hash=coalesce(a.rendered_content_hash,a.content_hash)),
 'invitations',CASE WHEN a.contact_id=ca.contact_id THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',i.id,'expires_at',i.expires_at,'redeemed',i.redeemed_at IS NOT NULL,'revoked',i.revoked_at IS NOT NULL)),'[]') FROM private.agreement_signer_invitations i WHERE i.agreement_id=a.id) ELSE '[]'::jsonb END)),'[]') INTO v_agreements
 FROM public.client_agreements a JOIN public.agreement_templates t ON t.id=a.agreement_template_id
 WHERE (a.contact_id=ca.contact_id OR private.agreement_signer_role(a.id)='secondary_client' OR EXISTS(SELECT 1 FROM public.agreement_acceptances aa WHERE aa.client_agreement_id=a.id AND aa.signed_by_user_id=auth.uid() AND aa.signer_role='secondary_client')) AND a.status<>'not_sent';
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'body',n.body,'created_at',n.created_at)),'[]') INTO v_notices FROM (SELECT * FROM public.member_notifications WHERE user_id=auth.uid() AND NOT coalesce(ca.needs_onboarding_claim,false) AND (notification_type LIKE 'billing_%' OR notification_type LIKE 'agreement_%' OR notification_type='account_active') ORDER BY created_at DESC LIMIT 30)n;
 RETURN jsonb_build_object('access_state',coalesce(ca.status,'signer_only'),'full_access',private.full_member_access(),'email',(SELECT email FROM auth.users WHERE id=auth.uid()),'enrollments',v_enrollments,'agreements',v_agreements,'notifications',v_notices);
END; $$;

COMMIT;
