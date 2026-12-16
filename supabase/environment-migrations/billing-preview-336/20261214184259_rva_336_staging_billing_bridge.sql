-- Only for rva-nmi-billing-preview-336 on the staging branch.
-- Staging retains its approved agreement mappings, approval checks, manual records,
-- access lifecycle and notification triggers. This bridge never sends a request.
begin;
set local lock_timeout = '4s';
set local check_function_bodies = true;
do $scope$
begin
 if current_setting('app.settings.project_ref',true) is not null and
    current_setting('app.settings.project_ref',true) <> 'nqijwrtgnivvkocwqkmh' then
   raise exception 'Unexpected project for PR 336';
 end if;
 if not exists (select 1 from supabase_migrations.schema_migrations where name='staging_environment_guardrails')
    or not exists (select 1 from supabase_migrations.schema_migrations where version='20261015134741')
    or not exists (select 1 from public.app_runtime_config where config_key='deployment_environment'
   and active and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
   or to_regprocedure('private.require_beta_enrollment_owner(uuid)') is null
   or not exists (select 1 from public.program_agreement_requirements where active and program_code='holistic-foundations')
   or to_regprocedure('private.beta_client_enrollment_state(uuid)') is null
   or to_regclass('private.payment_requests') is not null
   or to_regclass('private.nmi_payment_attempts') is not null
   or to_regclass('private.nmi_payment_ledger') is not null then
   raise exception 'PR 336 requires the unbridged synthetic staging schema';
 end if;
end $scope$;
-- Use the same scoped owner, CRM and finance checks as the existing beta enrollment workflow.
CREATE FUNCTION private.require_production_enrollment_owner(p_contact_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT private.require_beta_enrollment_owner(p_contact_id)
$$;
REVOKE ALL ON FUNCTION private.require_production_enrollment_owner(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE public.program_product_plans (
  plan_code text PRIMARY KEY,
  program_code text NOT NULL REFERENCES public.program_catalog(program_code),
  display_name text NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 160),
  billing_cadence text NOT NULL CHECK (billing_cadence IN ('monthly','annual')),
  billing_interval_count integer NOT NULL DEFAULT 1 CHECK (billing_interval_count = 1),
  minimum_commitment_months integer NOT NULL CHECK (minimum_commitment_months BETWEEN 1 AND 120),
  coverage_months integer CHECK (coverage_months IS NULL OR coverage_months BETWEEN 1 AND 120),
  minimum_contract_amount_cents integer CHECK (minimum_contract_amount_cents IS NULL OR minimum_contract_amount_cents > 0),
  post_commitment_behavior text NOT NULL CHECK (post_commitment_behavior IN ('continues_month_to_month','ends')),
  eligibility_months integer NOT NULL DEFAULT 0 CHECK (eligibility_months BETWEEN 0 AND 120),
  active boolean NOT NULL DEFAULT false,
  effective_from timestamptz NOT NULL DEFAULT now(),
  effective_until timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata)='object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (effective_until IS NULL OR effective_until > effective_from),
  CHECK ((billing_cadence='annual' AND coverage_months IS NOT NULL) OR billing_cadence='monthly')
);

CREATE TABLE public.payment_merchant_routes (
  route_key text PRIMARY KEY,
  market_code text NOT NULL CHECK (market_code IN ('CA','US','GB')),
  country_code text NOT NULL CHECK (country_code IN ('CA','US','GB')),
  currency text NOT NULL CHECK (currency IN ('CAD','USD','GBP')),
  provider_code text NOT NULL,
  configuration_state text NOT NULL CHECK (configuration_state IN ('configuration_pending','credentials_required','sandbox_ready','disabled')),
  payment_enabled boolean NOT NULL DEFAULT false,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata)='object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (market_code,currency),
  CHECK (market_code=country_code),
  CHECK (market_code='CA' AND currency='CAD' AND route_key='CA_NMI' AND provider_code='nmi'),
  CHECK (NOT payment_enabled OR configuration_state='sandbox_ready')
);

CREATE TABLE public.program_plan_prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_code text NOT NULL REFERENCES public.program_product_plans(plan_code),
  market_code text NOT NULL CHECK (market_code IN ('CA','US','GB')),
  country_code text NOT NULL CHECK (country_code IN ('CA','US','GB')),
  currency text NOT NULL CHECK (currency IN ('CAD','USD','GBP')),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  merchant_route text NOT NULL REFERENCES public.payment_merchant_routes(route_key),
  checkout_state text NOT NULL CHECK (checkout_state IN ('held','configuration_pending','sandbox_ready','disabled')),
  active boolean NOT NULL DEFAULT true,
  effective_from timestamptz NOT NULL DEFAULT now(),
  effective_until timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata)='object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan_code,market_code,currency),
  CHECK (market_code=country_code),
  CHECK (effective_until IS NULL OR effective_until > effective_from)
);

CREATE TABLE public.program_plan_eligibility_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  plan_code text NOT NULL REFERENCES public.program_product_plans(plan_code),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 12 AND 1000),
  approved_by uuid NOT NULL REFERENCES auth.users(id),
  approved_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  revoked_by uuid REFERENCES auth.users(id),
  revoked_at timestamptz,
  revoke_reason text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata)='object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at IS NULL OR expires_at > approved_at),
  CHECK ((revoked_at IS NULL AND revoked_by IS NULL AND revoke_reason IS NULL) OR
         (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND length(trim(revoke_reason)) BETWEEN 12 AND 1000))
);
CREATE UNIQUE INDEX program_plan_eligibility_override_active
  ON public.program_plan_eligibility_overrides(contact_id,plan_code)
  WHERE revoked_at IS NULL;

ALTER TABLE public.program_product_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_merchant_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.program_plan_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.program_plan_eligibility_overrides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.program_product_plans,public.payment_merchant_routes,public.program_plan_prices,public.program_plan_eligibility_overrides
  FROM PUBLIC,anon,authenticated,service_role;

INSERT INTO public.program_product_plans(
  plan_code,program_code,display_name,billing_cadence,minimum_commitment_months,coverage_months,
  minimum_contract_amount_cents,post_commitment_behavior,eligibility_months,active,metadata
) VALUES
 ('holistic_foundations_3_month','holistic-foundations','Holistic Foundations 3-Month Commitment','monthly',3,NULL,26700,'continues_month_to_month',0,true,'{"agreement_status":"held","description":"Three-month minimum; continues month-to-month afterward."}');

-- Only the existing Canadian test plan and its catalog price, no people or credentials.
INSERT INTO public.payment_merchant_routes(route_key,market_code,country_code,currency,provider_code,configuration_state,payment_enabled)
VALUES ('CA_NMI','CA','CA','CAD','nmi','sandbox_ready',false);
INSERT INTO public.program_plan_prices(plan_code,market_code,country_code,currency,amount_cents,merchant_route,checkout_state)
VALUES ('holistic_foundations_3_month','CA','CA','CAD',8900,'CA_NMI','sandbox_ready');

ALTER TABLE public.journey_enrollment_activations
  ADD COLUMN plan_code text REFERENCES public.program_product_plans(plan_code),
  ADD COLUMN plan_price_id uuid REFERENCES public.program_plan_prices(id),
  ADD COLUMN market_code text,
  ADD COLUMN merchant_route text,
  ADD COLUMN billing_cadence text,
  ADD COLUMN coverage_months integer,
  ADD COLUMN minimum_contract_amount_cents integer,
  ADD COLUMN post_commitment_behavior text;
ALTER TABLE public.journey_enrollment_activations
  ADD CONSTRAINT journey_activation_market_check CHECK (market_code IS NULL OR market_code IN ('CA','US','GB')),
  ADD CONSTRAINT journey_activation_cadence_check CHECK (billing_cadence IS NULL OR billing_cadence IN ('monthly','annual'));

ALTER TABLE public.client_memberships
  ADD COLUMN plan_code text REFERENCES public.program_product_plans(plan_code),
  ADD COLUMN plan_price_id uuid REFERENCES public.program_plan_prices(id),
  ADD COLUMN market_code text,
  ADD COLUMN merchant_route text,
  ADD COLUMN billing_cadence text,
  ADD COLUMN coverage_months integer,
  ADD COLUMN minimum_contract_amount_cents integer,
  ADD COLUMN post_commitment_behavior text;

CREATE FUNCTION private.normalized_contact_market(p_country text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE regexp_replace(upper(trim(coalesce(p_country,''))),'[^A-Z]','','g')
  WHEN 'CA' THEN 'CA' WHEN 'CANADA' THEN 'CA'
  WHEN 'US' THEN 'US' WHEN 'USA' THEN 'US' WHEN 'UNITEDSTATES' THEN 'US' WHEN 'UNITEDSTATESOFAMERICA' THEN 'US'
  WHEN 'GB' THEN 'GB' WHEN 'UK' THEN 'GB' WHEN 'UNITEDKINGDOM' THEN 'GB' WHEN 'GREATBRITAIN' THEN 'GB'
 END
$$;
REVOKE ALL ON FUNCTION private.normalized_contact_market(text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.holistic_foundations_qualifying_months(p_contact_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(max(greatest(0,
   extract(year from age(least(coalesce(m.commitment_ends_at,now()),now()),m.starts_at))::integer*12 +
   extract(month from age(least(coalesce(m.commitment_ends_at,now()),now()),m.starts_at))::integer
 )),0)
 FROM public.client_memberships m
 WHERE m.primary_contact_id=p_contact_id AND m.program_code='holistic-foundations'
   AND m.status IN ('active','completed') AND m.starts_at IS NOT NULL
   AND coalesce(m.metadata->>'environment','') NOT IN ('beta','staging','test','synthetic')
   AND lower(coalesce(m.metadata->>'synthetic','false'))<>'true'
$$;
REVOKE ALL ON FUNCTION private.holistic_foundations_qualifying_months(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.plan_eligibility(p_contact_id uuid,p_plan_code text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.program_product_plans%rowtype; months integer; overridden boolean;
BEGIN
 SELECT * INTO p FROM public.program_product_plans WHERE plan_code=p_plan_code AND active AND effective_from<=now() AND (effective_until IS NULL OR effective_until>now());
 IF p.plan_code IS NULL THEN RAISE EXCEPTION 'Active product plan not found' USING ERRCODE='22023'; END IF;
 months:=private.holistic_foundations_qualifying_months(p_contact_id);
 overridden:=EXISTS(SELECT 1 FROM public.program_plan_eligibility_overrides o WHERE o.contact_id=p_contact_id AND o.plan_code=p_plan_code AND o.revoked_at IS NULL AND (o.expires_at IS NULL OR o.expires_at>now()));
 RETURN jsonb_build_object('eligible',p.eligibility_months=0 OR months>=p.eligibility_months OR overridden,
   'qualifying_months',months,'required_months',p.eligibility_months,'override_active',overridden,
   'reason',CASE WHEN p.eligibility_months=0 OR months>=p.eligibility_months THEN 'eligible'
                 WHEN overridden THEN 'owner_admin_override'
                 ELSE format('%s more qualifying month(s) required',p.eligibility_months-months) END);
END $$;
REVOKE ALL ON FUNCTION private.plan_eligibility(uuid,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.enrollment_market_options(p_contact_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE market text; result jsonb;
BEGIN
 PERFORM private.require_production_enrollment_owner(p_contact_id);
 SELECT private.normalized_contact_market(country) INTO market FROM public.contacts WHERE id=p_contact_id;
 IF market IS NULL THEN RAISE EXCEPTION 'Set the client country to Canada, United States, or United Kingdom before choosing a plan' USING ERRCODE='22023'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object(
   'plan_code',p.plan_code,'display_name',p.display_name,'description',p.metadata->>'description',
   'billing_cadence',p.billing_cadence,'minimum_commitment_months',p.minimum_commitment_months,
   'coverage_months',p.coverage_months,'minimum_contract_amount_cents',p.minimum_contract_amount_cents,
   'post_commitment_behavior',p.post_commitment_behavior,'amount_cents',price.amount_cents,
   'market_code',price.market_code,'currency',price.currency,'merchant_route',price.merchant_route,
   'checkout_state',price.checkout_state,'payment_enabled',route.payment_enabled,
   'eligibility',private.plan_eligibility(p_contact_id,p.plan_code)
 ) ORDER BY CASE p.plan_code WHEN 'holistic_foundations_monthly_flex' THEN 1 WHEN 'holistic_foundations_3_month' THEN 2 ELSE 3 END),'[]'::jsonb)
 INTO result
 FROM public.program_product_plans p JOIN public.program_plan_prices price ON price.plan_code=p.plan_code
 JOIN public.payment_merchant_routes route ON route.route_key=price.merchant_route
 WHERE p.program_code='holistic-foundations' AND p.active AND price.active AND price.market_code=market
   AND p.effective_from<=now() AND (p.effective_until IS NULL OR p.effective_until>now())
   AND price.effective_from<=now() AND (price.effective_until IS NULL OR price.effective_until>now());
 RETURN jsonb_build_object('market_code',market,'plans',result,'agreement_publication_status',
  (SELECT config_value->>'status' FROM public.app_runtime_config WHERE config_key='production_client_agreement_publication' AND active));
END $$;

CREATE FUNCTION private.enrollment_options_for_market(p_contact_id uuid,p_preview_country text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE market text; result jsonb; market_plans jsonb;
BEGIN
  PERFORM private.require_production_enrollment_owner(p_contact_id);
  SELECT private.normalized_contact_market(country) INTO market FROM public.contacts WHERE id=p_contact_id;
  IF p_preview_country IS NOT NULL THEN
    IF private.staff_has_permission(auth.uid(),'crm.manage') IS NOT TRUE THEN
      RAISE EXCEPTION 'Manage People & CRM permission required' USING ERRCODE='42501';
    END IF;
    IF market IS NOT NULL OR p_preview_country NOT IN ('CA','US','GB') THEN
      RAISE EXCEPTION 'Preview requires a missing country and a supported market' USING ERRCODE='22023';
    END IF;
    market:=p_preview_country;
  ELSIF market IS NOT NULL THEN
    market_plans:=private.enrollment_market_options(p_contact_id)->'plans';
  END IF;
  WITH programs AS (
    SELECT * FROM public.program_catalog WHERE active
  ), approved AS (
    SELECT p.program_code, p.plan_code, coalesce(offer.terms->>'display_name',p.display_name) AS display_name,
      coalesce(offer.terms,'{}'::jsonb) || jsonb_build_object(
        'billing_interval_months',coalesce(offer.terms->>'billing_interval_months',
          price.metadata->>'nmi_billing_interval_months','1')::integer,
        'program_code',p.program_code,'plan_code',p.plan_code,
        'description',coalesce(offer.terms->>'description',p.metadata->>'description'),'billing_cadence',p.billing_cadence,
        'minimum_commitment_months',p.minimum_commitment_months,'coverage_months',p.coverage_months,
        'minimum_contract_amount_cents',p.minimum_contract_amount_cents,
        'post_commitment_behavior',p.post_commitment_behavior,'amount_cents',price.amount_cents,
        'market_code',market,'currency',price.currency,'merchant_route',price.merchant_route,
        'checkout_state',CASE WHEN offer.terms ? 'checkout_state' AND
          offer.terms->>'checkout_state' IS DISTINCT FROM price.checkout_state THEN 'held' ELSE price.checkout_state END,
        'payment_enabled',route.payment_enabled AND coalesce((offer.terms->>'payment_enabled')::boolean,true),
        'eligibility',CASE WHEN offer.terms ? 'eligibility' AND
          (offer.terms#>>'{eligibility,eligible}')::boolean IS NOT TRUE
          THEN offer.terms->'eligibility' ELSE private.plan_eligibility(p_contact_id,p.plan_code) END,
        'price_id',price.id
      ) AS terms
    FROM programs c JOIN public.program_product_plans p USING(program_code)
    JOIN public.program_plan_prices price USING(plan_code)
    JOIN public.payment_merchant_routes route ON route.route_key=price.merchant_route
      AND route.market_code=price.market_code AND route.currency=price.currency
    LEFT JOIN LATERAL jsonb_array_elements(market_plans) WITH ORDINALITY AS offer(terms,position)
      ON offer.terms->>'plan_code'=p.plan_code
    WHERE (p_preview_country IS NOT NULL OR p.program_code<>'holistic-foundations' OR offer.terms IS NOT NULL)
      AND coalesce(offer.terms->>'market_code',market)=market
      AND coalesce(offer.terms->>'currency',price.currency)=price.currency
      AND coalesce(offer.terms->>'merchant_route',price.merchant_route)=price.merchant_route
      AND coalesce((offer.terms->>'amount_cents')::integer,price.amount_cents)=price.amount_cents
      AND coalesce((offer.terms->>'price_id')::uuid,price.id)=price.id
      AND p.active AND price.active AND price.market_code=market
      AND p.effective_from<=now() AND (p.effective_until IS NULL OR p.effective_until>now())
      AND price.effective_from<=now() AND (price.effective_until IS NULL OR price.effective_until>now())
  ), catalog AS (
    SELECT c.program_code, 'catalog:'||c.program_code||':'||v.choice AS plan_code,
      c.name||' — '||v.label AS display_name,
      jsonb_build_object(
        'program_code',c.program_code,'catalog_only',true,'billing_cadence',v.choice,
        'minimum_commitment_months',c.default_commitment_months,'duration_days',c.metadata->'duration_days',
        'catalog_cents',v.cents,'market_code',market,'currency',v.currency,
        'payment_enabled',false,'checkout_state','held','eligibility',jsonb_build_object('eligible',true)
      ) AS terms
    FROM programs c
    CROSS JOIN LATERAL (
      SELECT choice,label,cents,CASE WHEN c.pricing->>'currency' IN ('CAD','USD','GBP') THEN c.pricing->>'currency' END AS currency
      FROM (VALUES
        ('weekly','Weekly',c.pricing->'weekly_cents'),
        ('monthly','Monthly',c.pricing->'monthly_cents'),
        ('one_time','One time',c.pricing->'one_time_cents'),
        ('coach','Price discussed with coach',NULL::jsonb)
      ) AS choices(choice,label,cents)
      WHERE jsonb_typeof(cents)='number' OR (choice='coach' AND
        NOT EXISTS (SELECT FROM jsonb_each(c.pricing) e
          WHERE e.key IN ('weekly_cents','monthly_cents','one_time_cents') AND jsonb_typeof(e.value)='number'))
    ) v
    WHERE market IS NOT NULL
      AND NOT EXISTS (SELECT FROM approved p WHERE p.program_code=c.program_code)
  ), choices AS (
    SELECT * FROM approved UNION ALL SELECT * FROM catalog
  )
  SELECT jsonb_build_object(
    'market_code',market,'country_required',market IS NULL OR p_preview_country IS NOT NULL,
    'programs',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'program_code',program_code,'name',name,
      'description',CASE WHEN jsonb_typeof(metadata->'description')='string' THEN metadata->>'description' END,
      'inclusions',CASE WHEN jsonb_typeof(metadata->'inclusions')='array' THEN metadata->'inclusions' END)
      ORDER BY program_code='holistic-foundations' DESC,created_at,name) FROM programs),'[]'),
    'plans',coalesce((SELECT jsonb_agg(terms||jsonb_build_object('plan_code',plan_code,'display_name',display_name)
      ORDER BY program_code, (SELECT min(pos) FROM jsonb_array_elements(market_plans)
        WITH ORDINALITY AS original(value,pos) WHERE value->>'plan_code'=choices.plan_code),
        display_name) FROM choices),'[]'),
    'agreement_publication_status',(SELECT config_value->>'status' FROM public.app_runtime_config
      WHERE config_key='production_client_agreement_publication' AND active)
  ) INTO result;
  RETURN result;
END $$;

-- Preview uses effective catalog terms without modifying the contact. The
-- enrollment checkout revalidates the saved country before creating a request.
REVOKE ALL ON FUNCTION private.enrollment_options_for_market(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.production_client_plan_options(p_contact_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT private.enrollment_options_for_market(p_contact_id,NULL)
$$;
CREATE FUNCTION private.preview_enrollment_plans(p_contact_id uuid,p_country text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT private.enrollment_options_for_market(p_contact_id,coalesce(p_country,''))
$$;
CREATE FUNCTION public.preview_enrollment_plans(p_contact_id uuid,p_country text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.preview_enrollment_plans(p_contact_id,p_country)
$$;
REVOKE ALL ON FUNCTION private.preview_enrollment_plans(uuid,text), public.preview_enrollment_plans(uuid,text)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.preview_enrollment_plans(uuid,text), public.preview_enrollment_plans(uuid,text)
  TO authenticated;

CREATE FUNCTION public.production_client_plan_options(p_contact_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT private.production_client_plan_options(p_contact_id) $$;
REVOKE ALL ON FUNCTION private.production_client_plan_options(uuid),public.production_client_plan_options(uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.production_client_plan_options(uuid),public.production_client_plan_options(uuid) TO authenticated;

revoke all on function private.enrollment_market_options(uuid) from public,anon,authenticated,service_role;

create table private.payment_configuration (
 singleton boolean primary key default true check(singleton), enabled boolean not null default false,
 provider_mode text not null default 'sandbox' check(provider_mode='sandbox'),
 canadian_currency_verified boolean not null default false,
 webinar_event_id uuid references public.webinar_events(id),
 webinar_event_date_label text not null default 'October 17, 2026',
 webinar_checkout_disclosure text not null default 'Registration is confirmed once payment is successfully processed. Because seating is limited, webinar registration payments are non-refundable unless ReVitalized Academy cancels the event. If you are unable to attend, contact ReVitalized Academy before the event regarding available options.',
 terms_url text, refund_url text,
 check(length(webinar_event_date_label) between 1 and 120),
 check(length(webinar_checkout_disclosure) between 1 and 1200),
 check(terms_url is null or terms_url ~ '^https://'), check(refund_url is null or refund_url ~ '^https://')
);
insert into private.payment_configuration(singleton,enabled) values(true,true);
create table private.payment_requests (
 id uuid primary key default gen_random_uuid(), contact_id uuid not null references public.contacts(id),
 token_hash text not null unique check(token_hash ~ '^[a-f0-9]{64}$'), nonce uuid not null unique,
 product text not null check(product in ('webinar','program_plan','coaching','custom')),
 plan_code text references public.program_product_plans(plan_code),
 plan_price_id uuid references public.program_plan_prices(id),
 market_code text check(market_code is null or market_code in ('CA','US','GB')),
 minimum_commitment_months integer,
 coverage_months integer,
 minimum_contract_amount_cents integer,
 post_commitment_behavior text,
 description text not null check(length(description) between 1 and 500), payer_name text not null,
 payer_email text not null, country text not null, currency text not null, merchant_route text not null,
 provider_mode text not null check(provider_mode='sandbox'),
 plan text not null check(plan in ('one_time','monthly','installments')),
 total_cents integer not null check(total_cents>0), webinar_event_id uuid references public.webinar_events(id),
 created_by uuid references auth.users(id), expires_at timestamptz, created_at timestamptz not null default now(),
 status text not null default 'pending' check(status in ('pending','authorized','paid','settled','failed','voided','refunded','past_due','review')),
 sales_rep text, referral_source text, campaign_source text, internal_reference text,
 consent_at timestamptz, consent_version text, customer_profile_id text, payment_profile_id text,
 subscription_id text unique, subscription_first_number integer not null default 2, subscription_starts_at timestamptz,
 next_subscription_due_at timestamptz, recurring_state text not null default 'not_started',
 check(country='CA' and currency='CAD' and merchant_route='CA_NMI' and product in ('custom','program_plan')),
 check((product='program_plan' and plan_code is not null and plan_price_id is not null and market_code is not null) or
       (product<>'program_plan' and plan_code is null and plan_price_id is null))
);
create index payment_requests_contact on private.payment_requests(contact_id,created_at desc);

create table private.payment_installments (
 id uuid primary key default gen_random_uuid(), request_id uuid not null references private.payment_requests(id),
 number integer not null check(number>0), amount_cents integer not null check(amount_cents>0), due_at timestamptz not null,
 status text not null default 'pending' check(status in ('pending','processing','authorized','paid','settled','failed','voided','refunded','past_due','review')),
 paid_at timestamptz, failed_at timestamptz,
 unique(request_id,number)
);
create index payment_installments_due on private.payment_installments(due_at) where status in ('pending','past_due');
create table private.payment_attempts (
 id uuid primary key default gen_random_uuid(), installment_id uuid not null references private.payment_installments(id),
 reference text not null unique default encode(extensions.gen_random_bytes(10),'hex'),
 kind text not null check(kind in ('hosted','profile_charge')), created_at timestamptz not null default now(),
 status text not null default 'processing' check(status in ('processing','pending','authorized','paid','settled','failed','voided','review')),
 provider_transaction_id text
);
create unique index payment_attempt_one_active on private.payment_attempts(installment_id)
 where status in ('processing','pending','authorized','paid','settled','review');
create table private.payment_provider_transactions (
 merchant_route text not null, provider_mode text not null, transaction_id text not null,
 request_id uuid not null references private.payment_requests(id), installment_id uuid not null references private.payment_installments(id),
 amount_cents integer not null check(amount_cents>0), status text not null,
 last_four text check(last_four ~ '^\d{4}$'), card_brand text, occurred_at timestamptz not null,
 updated_at timestamptz not null default now(), primary key(merchant_route,provider_mode,transaction_id)
);
create index payment_transaction_reconcile_due on private.payment_provider_transactions(updated_at) where status in ('pending','authorized','paid');

create table private.payment_receipt_outbox (
 id uuid primary key default gen_random_uuid(), request_id uuid not null references private.payment_requests(id),
 transaction_id text not null, amount_cents integer not null, provider_mode text not null,
 created_at timestamptz not null default now(), claimed_at timestamptz, sent_at timestamptz, cancelled_at timestamptz,
 attempts integer not null default 0, error_code text, unique(request_id,transaction_id)
);

alter table public.payment_records add column payment_request_id uuid references private.payment_requests(id),
 add column installment_id uuid references private.payment_installments(id), add column merchant_route text,
 add column provider_mode text, add column provider_transaction_id text, add column provider_status text,
 add column sales_rep text, add column referral_source text, add column campaign_source text;

-- The two legacy tables only participate in duplicate-payment checks.
alter table private.payment_attempts add constraint unsupported_attempt check(false);
alter table private.payment_provider_transactions add constraint unsupported_transaction check(false);
alter table private.payment_receipt_outbox add constraint sandbox_receipts check(provider_mode='sandbox');

do $$ declare t text; begin
 foreach t in array array['payment_configuration','payment_requests','payment_installments','payment_attempts','payment_provider_transactions','payment_receipt_outbox'] loop
  execute format('alter table private.%I enable row level security',t);
  execute format('revoke all on private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

-- NMI attempts hold the provider operation lock. A single trigger projects outcomes to the ledger.
create table private.nmi_payment_attempts (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default gen_random_uuid()::text,
  contact_id uuid not null references public.contacts(id),
  payment_request_id uuid references private.payment_requests(id),
  installment_id uuid references private.payment_installments(id),
  membership_id uuid,
  membership_cycle integer check (membership_cycle > 0),
  purpose text not null check (purpose in ('sale','membership_start','membership_renewal','refund','void')),
  provider_mode text not null check (provider_mode in ('sandbox')),
  currency text not null check (currency in ('CAD','USD')),
  amount_cents integer not null check (amount_cents > 0),
  original_attempt_id uuid references private.nmi_payment_attempts(id),
  status text not null default 'processing' check (status in ('processing','review','failed','succeeded')),
  provider_transaction_id text check (provider_transaction_id ~ '^[0-9]{1,40}$'),
  vault_id text check (vault_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  failure_code text check (failure_code ~ '^nmi_[234][0-9]{2}$'),
  occurred_at timestamptz,
  created_at timestamptz not null default now(),
  check ((payment_request_id is null) = (installment_id is null)),
  check ((membership_id is null) = (membership_cycle is null)),
  check ((payment_request_id is null) <> (membership_id is null)),
  check ((original_attempt_id is not null) = (purpose in ('refund','void'))),
  check (purpose <> 'sale' or payment_request_id is not null),
  check (purpose not in ('membership_start','membership_renewal') or membership_id is not null),
  check (status <> 'succeeded' or provider_transaction_id is not null)
);
create unique index nmi_active_installment_attempt on private.nmi_payment_attempts(installment_id)
  where purpose='sale' and status in ('processing','review','succeeded');
create unique index nmi_active_membership_attempt on private.nmi_payment_attempts(membership_id,membership_cycle)
  where purpose in ('membership_start','membership_renewal') and status in ('processing','review','succeeded');
create unique index nmi_active_reversal_attempt on private.nmi_payment_attempts(original_attempt_id)
  where original_attempt_id is not null and status in ('processing','review','succeeded');
create unique index nmi_provider_operation on private.nmi_payment_attempts(
  provider_mode,currency,provider_transaction_id,(case when original_attempt_id is null then 'sale' else purpose end)
) where provider_transaction_id is not null and status='succeeded';
create index nmi_stale_attempts on private.nmi_payment_attempts(provider_mode,created_at) where status='processing';

create table private.nmi_payment_ledger (
  attempt_id uuid primary key references private.nmi_payment_attempts(id),
  contact_id uuid not null references public.contacts(id),
  payment_request_id uuid references private.payment_requests(id),
  installment_id uuid references private.payment_installments(id),
  membership_id uuid,
  provider_mode text not null,
  currency text not null,
  merchant_route text generated always as (case currency when 'CAD' then 'CA_NMI' else 'US_NMI' end) stored,
  amount_cents integer not null,
  purpose text not null,
  status text not null check (status in ('review','failed','succeeded')),
  signed_amount_cents integer generated always as (
    case when status<>'succeeded' then 0 when purpose in ('refund','void') then -amount_cents else amount_cents end
  ) stored,
  provider_transaction_id text,
  failure_code text,
  occurred_at timestamptz not null
);
create index nmi_payment_ledger_request on private.nmi_payment_ledger(payment_request_id);

create table private.nmi_webhook_inbox (
  provider_mode text not null,
  event_id text not null,
  operation text not null,
  outcome text not null,
  provider_transaction_id text,
  failure_code text,
  reference text,
  amount_cents integer not null,
  currency text not null,
  attempt_id uuid references private.nmi_payment_attempts(id),
  created_at timestamptz not null default now(),
  primary key(provider_mode,event_id)
);

alter table private.nmi_payment_attempts enable row level security;
alter table private.nmi_payment_ledger enable row level security;
alter table private.nmi_webhook_inbox enable row level security;
revoke all on private.nmi_payment_attempts,private.nmi_payment_ledger,private.nmi_webhook_inbox from public,anon,authenticated,service_role;

create function private.nmi_claim_attempt(
  p_contact uuid,p_request uuid,p_installment uuid,p_membership uuid,p_purpose text,p_provider_mode text,p_currency text,
  p_amount_cents int,p_original uuid default null,p_membership_cycle int default null
) returns private.nmi_payment_attempts language plpgsql security definer set search_path='' as $$
declare attempt private.nmi_payment_attempts;
begin
  if p_request is not null and not exists (
    select 1 from private.payment_requests r join private.payment_installments i on i.request_id=r.id
    where r.id=p_request and i.id=p_installment and r.contact_id=p_contact and r.provider_mode=p_provider_mode
      and r.currency=p_currency and i.amount_cents=p_amount_cents
      and r.merchant_route=case p_currency when 'CAD' then 'CA_NMI' when 'USD' then 'US_NMI' end
  ) then raise exception 'transaction_mismatch'; end if;

  insert into private.nmi_payment_attempts(contact_id,payment_request_id,installment_id,membership_id,membership_cycle,purpose,
    provider_mode,currency,amount_cents,original_attempt_id)
  values(p_contact,p_request,p_installment,p_membership,p_membership_cycle,p_purpose,p_provider_mode,p_currency,p_amount_cents,p_original)
  on conflict do nothing returning * into attempt;
  if attempt.id is null then raise exception 'payment_processing'; end if;
  return attempt;
end;
$$;

create function private.nmi_project_payment_outcome() returns trigger
language plpgsql security definer set search_path='' as $$
declare installment_status text;
begin
  if new.status='processing' then return new; end if;

  insert into private.nmi_payment_ledger(attempt_id,contact_id,payment_request_id,installment_id,membership_id,provider_mode,
    currency,amount_cents,purpose,status,provider_transaction_id,failure_code,occurred_at)
  values(new.id,new.contact_id,new.payment_request_id,new.installment_id,new.membership_id,new.provider_mode,
    new.currency,new.amount_cents,new.purpose,new.status,new.provider_transaction_id,new.failure_code,new.occurred_at)
  on conflict(attempt_id) do update set status=excluded.status,provider_transaction_id=excluded.provider_transaction_id,
    failure_code=excluded.failure_code,occurred_at=excluded.occurred_at;

  if new.installment_id is null or old.status=new.status or (new.original_attempt_id is not null and new.status<>'succeeded') then
    return new;
  end if;

  installment_status := case
    when new.status<>'succeeded' then new.status
    when new.purpose='refund' then 'refunded'
    when new.purpose='void' then 'voided'
    else 'paid'
  end;
  perform 1 from private.payment_requests where id=new.payment_request_id for update;
  update private.payment_installments set status=installment_status,
    paid_at=case when installment_status='paid' then new.occurred_at else paid_at end,
    failed_at=case when installment_status='failed' then new.occurred_at else failed_at end
  where id=new.installment_id;
  update private.payment_requests set status=case
    when installment_status='paid' and exists (
      select 1 from private.payment_installments i where i.request_id=new.payment_request_id and i.status not in ('paid','settled')
    ) then 'pending' else installment_status end
  where id=new.payment_request_id;

  return new;
end;
$$;
create trigger nmi_project_payment_outcome after insert or update of status,provider_transaction_id,failure_code on private.nmi_payment_attempts
for each row execute function private.nmi_project_payment_outcome();

create function private.nmi_apply_outcome(p_attempt private.nmi_payment_attempts,p_data jsonb)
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
    or (vault is not null and (p_attempt.purpose not in ('membership_start','membership_renewal') or requested_state<>'paid'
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

create function public.nmi_payment_command(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare attempt private.nmi_payment_attempts; original private.nmi_payment_attempts; notice private.nmi_webhook_inbox;
  mode text:=p_data->>'provider_mode'; operation text:=p_data->>'operation'; email text; reviewed int:=0;
  actor_id uuid:=(p_data->>'actor_id')::uuid;
begin
  if p_action='outcome' then
    select * into attempt from private.nmi_payment_attempts where reference=p_data->>'reference' for update;
    return to_jsonb(private.nmi_apply_outcome(attempt,p_data));
  end if;

  if p_action='review_stale' then
    if mode is null or mode not in ('sandbox') then raise exception 'invalid_action'; end if;
    for attempt in select * from private.nmi_payment_attempts a where a.provider_mode=mode and a.status='processing'
      and a.created_at<now()-interval '2 minutes' order by a.created_at,a.id limit 10 for update skip locked
    loop
      perform private.nmi_apply_outcome(attempt,jsonb_build_object('provider_mode',attempt.provider_mode,
        'currency',attempt.currency,'amount_cents',attempt.amount_cents,'status','review'));
      reviewed:=reviewed+1;
    end loop;
    return jsonb_build_object('reviewed',reviewed);
  end if;

  if p_action in ('reversal_context','reversal_claim') then
    select * into original from private.nmi_payment_attempts where id=(p_data->>'attempt_id')::uuid
      and provider_mode=mode and status='succeeded' and original_attempt_id is null for update;
    if original.id is null or not exists (
      select 1 from public.staff_access s where s.user_id=actor_id and s.status='active'
        and (s.role<>'coach' or s.onboarding_status='complete')
        and private.staff_action_allowed(actor_id,'finance.manage',original.contact_id)
    )
      then raise exception 'reversal_not_available' using errcode='42501'; end if;
    if p_data->>'purpose' is null or p_data->>'purpose' not in ('refund','void') then raise exception 'invalid_action'; end if;
    if exists(select 1 from private.nmi_payment_attempts where original_attempt_id=original.id and status<>'failed')
      then raise exception 'payment_processing'; end if;
    if p_action='reversal_context' then
      select coalesce(r.payer_email,c.email) into email from public.contacts c
        left join private.payment_requests r on r.id=original.payment_request_id where c.id=original.contact_id;
      return jsonb_build_object('payer_email',email,'currency',original.currency);
    end if;
    attempt:=private.nmi_claim_attempt(original.contact_id,original.payment_request_id,original.installment_id,original.membership_id,
      p_data->>'purpose',original.provider_mode,original.currency,original.amount_cents,original.id,original.membership_cycle);
    return to_jsonb(attempt)||jsonb_build_object('original_transaction_id',original.provider_transaction_id);
  end if;

  if p_action='webhook' then
    if mode is null or mode not in ('sandbox') or operation is null or operation not in ('sale','refund','void')
      or p_data->>'event_id' is null or p_data->>'event_id' !~ '^[A-Za-z0-9_-]{1,100}$'
      or p_data->>'status' is null or p_data->>'status' not in ('paid','refunded','voided','failed','review')
      or (p_data->>'provider_transaction_id' is null and (p_data->>'reference' is null or p_data->>'status' not in ('failed','review')))
      or p_data->>'provider_transaction_id' !~ '^[0-9]{1,40}$'
      or p_data->>'currency' is null or p_data->>'currency' not in ('CAD','USD')
      or (p_data->>'amount_cents')::int is null or (p_data->>'amount_cents')::int<=0
    then raise exception 'invalid_webhook'; end if;
    insert into private.nmi_webhook_inbox(provider_mode,event_id,operation,outcome,provider_transaction_id,failure_code,reference,amount_cents,currency)
    values(mode,p_data->>'event_id',operation,p_data->>'status',p_data->>'provider_transaction_id',p_data->>'failure_code',p_data->>'reference',
      (p_data->>'amount_cents')::int,p_data->>'currency') on conflict do nothing;
    select * into strict notice from private.nmi_webhook_inbox where provider_mode=mode and event_id=p_data->>'event_id' for update;
    if notice.attempt_id is not null then return jsonb_build_object('matched',true); end if;

    select * into attempt from private.nmi_payment_attempts a where a.reference=notice.reference and a.provider_mode=mode
      and (case when a.original_attempt_id is null then 'sale' else a.purpose end)=notice.operation for update;
    if attempt.id is null then
      select * into attempt from private.nmi_payment_attempts a where a.provider_mode=mode and a.currency=notice.currency
        and a.provider_transaction_id=notice.provider_transaction_id and a.status='succeeded'
        and (case when a.original_attempt_id is null then 'sale' else a.purpose end)=notice.operation for update;
    end if;
    if attempt.id is null and notice.operation in ('void','refund') then
      select * into original from private.nmi_payment_attempts a where a.provider_mode=mode and a.currency=notice.currency
        and a.original_attempt_id is null and a.status='succeeded'
        and (a.reference=notice.reference or (notice.operation='void' and a.provider_transaction_id=notice.provider_transaction_id));
      if original.id is not null then
        select * into attempt from private.nmi_payment_attempts a where a.original_attempt_id=original.id
          and a.purpose=notice.operation and a.status in ('processing','review') for update;
      end if;
    end if;
    if attempt.id is null then return jsonb_build_object('matched',false); end if;

    attempt:=private.nmi_apply_outcome(attempt,jsonb_build_object('provider_mode',notice.provider_mode,'currency',notice.currency,
      'amount_cents',notice.amount_cents,'status',notice.outcome,'provider_transaction_id',notice.provider_transaction_id,
      'failure_code',notice.failure_code));
    update private.nmi_webhook_inbox set attempt_id=attempt.id where provider_mode=mode and event_id=notice.event_id;
    return jsonb_build_object('matched',true);
  end if;
  raise exception 'invalid_action';
end;
$$;

revoke all on function private.nmi_claim_attempt(uuid,uuid,uuid,uuid,text,text,text,int,uuid,int),
  private.nmi_project_payment_outcome(),private.nmi_apply_outcome(private.nmi_payment_attempts,jsonb) from public,anon,authenticated,service_role;
revoke all on function public.nmi_payment_command(text,jsonb) from public,anon,authenticated;
grant execute on function public.nmi_payment_command(text,jsonb) to service_role;

alter table private.nmi_payment_attempts add constraint preview_attempt_mode check(provider_mode='sandbox' and currency='CAD' and membership_id is null);
alter table private.nmi_payment_ledger add constraint preview_ledger_mode check(provider_mode='sandbox' and currency='CAD');
alter table private.nmi_webhook_inbox add constraint preview_webhook_mode check(provider_mode='sandbox' and currency='CAD');

create function public.nmi_checkout_command(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  request private.payment_requests;
  installment private.payment_installments;
  attempt private.nmi_payment_attempts;
  actor_id uuid := (p_data->>'actor_id')::uuid;
  checkout jsonb;
begin
  if p_action not in ('context', 'claim') then raise exception 'invalid_request'; end if;

  select * into request from private.payment_requests
    where token_hash = p_data->>'token_hash' for update;
  if request.id is null or request.expires_at <= now()
    or request.merchant_route not in ('CA_NMI', 'US_NMI')
    or request.provider_mode is distinct from p_data->>'provider_mode'
    or (actor_id is not null and lower(coalesce(p_data->>'actor_email', '')) <> lower(request.payer_email)
      and not exists (select 1 from public.profiles where user_id = actor_id and contact_id = request.contact_id)) then
    raise exception 'link_unavailable';
  end if;
  if request.status = 'review' then raise exception 'payment_processing'; end if;

  select * into installment from private.payment_installments where request_id = request.id
    and status not in ('paid', 'settled', 'refunded', 'voided') order by number limit 1 for update;
  if installment.id is null or installment.due_at > now() then raise exception 'nothing_due'; end if;
  if installment.status not in ('pending', 'failed', 'past_due') then raise exception 'payment_processing'; end if;

  checkout := jsonb_build_object('currency', request.currency, 'payer_email', request.payer_email,
    'description', request.description, 'amount_cents', installment.amount_cents);
  if p_action = 'context' then return checkout; end if;
  if p_data->>'consent_version' is distinct from 'payments-v1' then raise exception 'consent_required'; end if;

  select * into attempt from private.nmi_claim_attempt(request.contact_id, request.id, installment.id,
    null, 'sale', request.provider_mode, request.currency, installment.amount_cents);
  update private.payment_requests set consent_at = now(), consent_version = 'payments-v1', status = 'pending'
    where id = request.id;
  update private.payment_installments set status = 'processing' where id = installment.id;
  return checkout || jsonb_build_object('attempt', to_jsonb(attempt));
end;
$$;

revoke all on function public.nmi_checkout_command(text, jsonb) from public, anon, authenticated;
grant execute on function public.nmi_checkout_command(text, jsonb) to service_role;

create table private.payment_invoices (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.contacts(id),
  created_by uuid not null references auth.users(id),
  nonce uuid not null,
  description text not null check (length(description) between 1 and 500),
  total_cents integer not null check (total_cents between 1 and 2000000000),
  country text not null,
  currency text not null,
  created_at timestamptz not null default now(),
  payment_request_id uuid unique references private.payment_requests(id),
  send_started_at timestamptz,
  send_claim_id uuid,
  send_claimed_at timestamptz,
  sent_at timestamptz,
  reconciled_entry_id uuid,
  reconciled_at timestamptz,
  reconciled_by uuid references auth.users(id),
  paid_at timestamptz,
  paid_by uuid references auth.users(id),
  unique (created_by, nonce),
  check ((country = 'CA' and currency = 'CAD') or (country = 'US' and currency = 'USD'))
);
create index payment_invoices_contact_created on private.payment_invoices(contact_id, created_at desc);
alter table private.payment_invoices enable row level security;
revoke all on private.payment_invoices from public, anon, authenticated;

create function private.payment_invoice_ledger(r private.payment_requests)
returns table (net_cents bigint, entry_id uuid, attempt_id uuid)
language sql stable set search_path = '' as $$
  with entries as (
    select l.attempt_id as id, l.attempt_id, l.signed_amount_cents as amount_cents
    from private.nmi_payment_ledger l
    where r.merchant_route in ('CA_NMI', 'US_NMI')
      and l.payment_request_id = r.id and l.contact_id = r.contact_id
      and l.currency = r.currency and l.provider_mode = r.provider_mode
      and exists (
        select 1 from private.payment_installments i
        where i.id = l.installment_id and i.request_id = r.id and i.number = 1
      )
  )
  select coalesce(sum(amount_cents), 0),
    case when count(*) filter (where amount_cents > 0) = 1
      then (array_agg(id) filter (where amount_cents = r.total_cents))[1] end,
    case when count(*) filter (where amount_cents > 0) = 1
      then (array_agg(attempt_id) filter (where amount_cents = r.total_cents))[1] end
  from entries;
$$;

create function private.coaching_province(p_region text)
returns text language sql immutable set search_path='' as $$
  select case regexp_replace(
    translate(upper(trim(coalesce(p_region,''))), 'éèêëÉÈÊËîÎôÔ', 'EEEEEEEEIIOO'),
    '[^A-Z]','','g')
    when 'AB' then 'AB' when 'ALBERTA' then 'AB'
    when 'BC' then 'BC' when 'BRITISHCOLUMBIA' then 'BC' when 'COLOMBIEBRITANNIQUE' then 'BC'
    when 'MB' then 'MB' when 'MANITOBA' then 'MB'
    when 'NB' then 'NB' when 'NEWBRUNSWICK' then 'NB' when 'NOUVEAUBRUNSWICK' then 'NB'
    when 'NL' then 'NL' when 'NEWFOUNDLANDANDLABRADOR' then 'NL' when 'TERRENEUVEETLABRADOR' then 'NL'
    when 'NS' then 'NS' when 'NOVASCOTIA' then 'NS' when 'NOUVELLEECOSSE' then 'NS'
    when 'NT' then 'NT' when 'NWT' then 'NT' when 'NORTHWESTTERRITORIES' then 'NT'
      when 'TERRITOIRESDUNORDOUEST' then 'NT'
    when 'NU' then 'NU' when 'NUNAVUT' then 'NU'
    when 'ON' then 'ON' when 'ONTARIO' then 'ON'
    when 'PE' then 'PE' when 'PEI' then 'PE' when 'PRINCEEDWARDISLAND' then 'PE'
      when 'ILEDUPRINCEEDOUARD' then 'PE'
    when 'QC' then 'QC' when 'CAQC' then 'QC' when 'PQ' then 'QC' when 'QUEBEC' then 'QC'
    when 'SK' then 'SK' when 'SASKATCHEWAN' then 'SK'
    when 'YT' then 'YT' when 'YUKON' then 'YT' when 'YUKONTERRITORY' then 'YT'
  end;
$$;

ALTER TABLE private.payment_requests
  ADD COLUMN activation_id uuid REFERENCES public.journey_enrollment_activations(id),
  ADD CONSTRAINT payment_requests_enrollment_product
    CHECK (activation_id IS NULL OR product='program_plan');
CREATE INDEX payment_requests_enrollment_lookup ON private.payment_requests(activation_id)
  WHERE activation_id IS NOT NULL;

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

ALTER TABLE private.payment_requests ADD CONSTRAINT payment_requests_market_route CHECK (
  (country='CA' AND currency='CAD' AND merchant_route='CA_NMI'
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
    AND ((p_data->'sandbox_recipients') ? lower(r.payer_email))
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

ALTER TABLE private.payment_requests
  ADD COLUMN initial_billing_months smallint NOT NULL DEFAULT 1,
  ADD CONSTRAINT payment_requests_initial_billing_months CHECK (
    initial_billing_months=1 OR (
      initial_billing_months=3 AND country='CA' AND currency='CAD' AND merchant_route='CA_NMI'
      AND provider_mode='sandbox' AND product='program_plan' AND plan='monthly'
      AND plan_code IS NOT DISTINCT FROM 'holistic_foundations_3_month'
      AND activation_id IS NOT NULL AND total_cents=8900
      AND minimum_commitment_months IS NOT DISTINCT FROM 3
      AND minimum_contract_amount_cents IS NOT DISTINCT FROM 26700
    )
  );

CREATE FUNCTION private.nmi_initial_prepayment_available(r private.payment_requests)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT coalesce(
    r.country='CA' AND r.currency='CAD' AND r.merchant_route='CA_NMI'
    AND r.provider_mode='sandbox' AND r.product='program_plan' AND r.plan='monthly'
    AND r.plan_code='holistic_foundations_3_month' AND r.activation_id IS NOT NULL
    AND r.total_cents=8900 AND r.minimum_commitment_months=3
    AND r.minimum_contract_amount_cents=26700,
    false
  );
$$;
REVOKE ALL ON FUNCTION private.nmi_initial_prepayment_available(private.payment_requests)
  FROM PUBLIC,anon,authenticated,service_role;

-- Match the activation's original monthly price before checking the net first payment.
-- A partial refund of a prepayment must never satisfy the original monthly amount.
CREATE FUNCTION private.enrollment_initial_payment_balance(a public.journey_enrollment_activations)
RETURNS TABLE (net_cents bigint, required_cents int)
LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT balance.net_cents,
    CASE WHEN r.initial_billing_months=1 THEN a.amount_cents
      WHEN EXISTS (
        SELECT 1 FROM private.payment_installments i
        JOIN private.nmi_payment_ledger l ON l.installment_id=i.id AND l.payment_request_id=r.id
        WHERE i.request_id=r.id AND i.number=1 AND i.amount_cents=r.minimum_contract_amount_cents
          AND l.contact_id=r.contact_id AND l.currency=r.currency AND l.provider_mode=r.provider_mode
          AND l.signed_amount_cents=i.amount_cents
      ) THEN r.minimum_contract_amount_cents
    END
  FROM private.payment_requests r
  JOIN private.payment_configuration cfg ON cfg.singleton AND cfg.provider_mode=r.provider_mode
  CROSS JOIN LATERAL private.payment_invoice_ledger(r) balance
  WHERE r.activation_id=a.id
    AND r.contact_id=a.contact_id AND r.currency=a.currency AND r.market_code=a.market_code
    AND r.product='program_plan' AND r.plan_code=a.plan_code AND r.plan_price_id=a.plan_price_id
    AND r.total_cents=a.amount_cents
  ORDER BY balance.net_cents DESC, r.initial_billing_months DESC
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION private.enrollment_initial_payment_balance(public.journey_enrollment_activations)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.enrollment_initial_net_paid(a public.journey_enrollment_activations)
RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce((SELECT net_cents FROM private.enrollment_initial_payment_balance(a)),0);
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
  selected_option text:=p_data->>'enrollment_payment_option';
  offered boolean;
  initial_due boolean;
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

  offered:=private.nmi_initial_prepayment_available(request);
  initial_due:=offered AND EXISTS (
    SELECT 1 FROM private.payment_installments
    WHERE request_id=request.id AND number=1 AND status NOT IN ('paid','settled','refunded','voided')
  );
  IF p_data ? 'enrollment_payment_option' AND (
    selected_option IS NULL OR selected_option NOT IN ('monthly','prepaid')
  ) THEN RAISE EXCEPTION 'enrollment_payment_option_unavailable'; END IF;

  IF initial_due THEN
    IF selected_option IS NULL THEN
      selected_option:=CASE WHEN request.initial_billing_months=3 THEN 'prepaid' ELSE 'monthly' END;
    END IF;
    IF request.consent_at IS NOT NULL AND (selected_option='prepaid') IS DISTINCT FROM
      (request.initial_billing_months=3)
    THEN RAISE EXCEPTION 'enrollment_payment_option_locked'; END IF;

    IF p_action='claim' AND request.consent_at IS NULL AND selected_option='prepaid' THEN
      UPDATE private.payment_installments
      SET amount_cents=request.minimum_contract_amount_cents
      WHERE request_id=request.id AND number=1 AND amount_cents=request.total_cents AND status='pending';
      IF NOT FOUND THEN RAISE EXCEPTION 'enrollment_payment_option_unavailable'; END IF;
      UPDATE private.payment_requests SET initial_billing_months=3 WHERE id=request.id;
    END IF;
  ELSIF NOT offered AND selected_option='prepaid' THEN
    RAISE EXCEPTION 'enrollment_payment_option_unavailable';
  END IF;

  checkout:=private.nmi_checkout_link_command(p_action,p_data);
  IF initial_due THEN
    checkout:=checkout||jsonb_build_object('enrollment_payment_option',selected_option);
    IF p_action='context' AND request.consent_at IS NULL AND selected_option='prepaid' THEN
      checkout:=checkout||jsonb_build_object('amount_cents',request.minimum_contract_amount_cents);
    END IF;
  END IF;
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

CREATE OR REPLACE FUNCTION private.nmi_enrollment_recurring_outcome() RETURNS trigger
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
    -- Adding coverage to the original anchor preserves month-end handling.
    next_due:=anchor_at+make_interval(months=>installment.number-anchor_number+
      CASE WHEN anchor_number=1 THEN request.initial_billing_months ELSE 1 END);
    IF next_due<=greatest(paid_at,now()) THEN
      anchor_at:=greatest(paid_at,now());
      anchor_number:=installment.number;
      next_due:=anchor_at+make_interval(months=>
        CASE WHEN installment.number=1 THEN request.initial_billing_months ELSE 1 END);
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

create or replace function private.payment_request_summary(p_request uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('description',r.description,'payer_name',r.payer_name,'product',r.product,'plan_code',r.plan_code,'plan_price_id',r.plan_price_id,
 'market_code',r.market_code,'merchant_route',r.merchant_route,'minimum_commitment_months',r.minimum_commitment_months,'coverage_months',r.coverage_months,
 'minimum_contract_amount_cents',r.minimum_contract_amount_cents,'post_commitment_behavior',r.post_commitment_behavior,'currency',r.currency,'provider_mode',r.provider_mode,
 'plan',r.plan,'status',r.status,'contract_total_cents',case when r.plan<>'monthly' then r.total_cents end,
 'monthly_amount_cents',case when r.plan='monthly' then r.total_cents end,'recurring_state',r.recurring_state,
 'paid_cents',coalesce((select sum(p.amount_cents) from public.payment_records p where p.payment_request_id=r.id and p.status='recorded' and p.transaction_type='payment'),0)
  +coalesce((select sum(p.signed_amount_cents) from private.nmi_payment_ledger p where p.payment_request_id=r.id),0),
 'scheduled_cents',case when r.plan='monthly' and r.recurring_state='active' then r.total_cents else coalesce((select sum(i.amount_cents) from private.payment_installments i where i.request_id=r.id and i.status in ('pending','past_due','failed')),0) end,
 'next_due_at',coalesce((select min(i.due_at) from private.payment_installments i where i.request_id=r.id and i.status in ('pending','past_due','failed')),r.next_subscription_due_at),
 'schedule',coalesce((select jsonb_agg(jsonb_build_object('number',i.number,'amount_cents',i.amount_cents,'due_at',i.due_at,'status',i.status,'paid_at',i.paid_at,'failed_at',i.failed_at) order by i.number) from private.payment_installments i where i.request_id=r.id),'[]'::jsonb),
 'event_date_label',case when r.product='webinar' then c.webinar_event_date_label end,
 'checkout_disclosure',case when r.product='webinar' then c.webinar_checkout_disclosure end,
 'terms_url',c.terms_url,'refund_url',c.refund_url)
 || CASE WHEN private.nmi_initial_prepayment_available(r) THEN jsonb_build_object(
   'enrollment_payment_options',jsonb_build_object(
     'monthly',jsonb_build_object('initial_amount_cents',r.total_cents,'prepaid_months',1),
     'prepaid',jsonb_build_object('initial_amount_cents',r.minimum_contract_amount_cents,'prepaid_months',3)),
   'enrollment_payment_option',CASE WHEN r.initial_billing_months=3 THEN 'prepaid' ELSE 'monthly' END,
   'enrollment_payment_option_locked',r.consent_at IS NOT NULL
 ) ELSE '{}'::jsonb END
 from private.payment_requests r cross join private.payment_configuration c where r.id=p_request;
$$;

-- Keep the verified net balance for sandbox attempts separate from the staging access gate.
create function public.payment_service_command(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r private.payment_requests; result jsonb;
begin
 if p_action='summary' then
  select * into r from private.payment_requests where token_hash=p_data->>'token_hash' for update;
  if r.id is null or r.expires_at<=now() then raise exception 'link_unavailable'; end if;
  if p_data->>'actor_id' is not null and not exists(select 1 from public.profiles where user_id=(p_data->>'actor_id')::uuid and contact_id=r.contact_id)
  and lower(coalesce(p_data->>'actor_email',''))<>r.payer_email then raise exception 'link_unavailable'; end if;
  if p_action='summary' then return private.payment_request_summary(r.id); end if;
 end if;
 if p_action='receipts_claim' then
  with picked as (select id from private.payment_receipt_outbox where sent_at is null and cancelled_at is null and created_at>now()-interval '23 hours' and (claimed_at is null or claimed_at<now()-interval '5 minutes') and attempts<5 order by created_at limit 1 for update skip locked), claimed as (
   update private.payment_receipt_outbox set claimed_at=now(),attempts=attempts+1 where id in(select id from picked) returning *)
   select coalesce(jsonb_agg(to_jsonb(claimed)||jsonb_build_object('request',to_jsonb(rr))),'[]'::jsonb) into result from claimed join private.payment_requests rr on rr.id=claimed.request_id;
  return result;
 end if;
 if p_action='receipt_done' then
  update private.payment_receipt_outbox set sent_at=case when p_data->>'error_code' is null then now() else null end,error_code=p_data->>'error_code' where id=(p_data->>'id')::uuid; return '{}'::jsonb;
 end if;
 raise exception 'invalid_action';
end; $$;
revoke all on function public.payment_service_command(text,jsonb) from public,anon,authenticated;
grant execute on function public.payment_service_command(text,jsonb) to service_role;

revoke all on function private.payment_invoice_ledger(private.payment_requests), private.coaching_province(text),
  private.insert_payment_request_for_gateway(uuid,jsonb,text,uuid,uuid,text,text), private.payment_request_summary(uuid),
  private.enrollment_initial_net_paid(public.journey_enrollment_activations)
  from public,anon,authenticated,service_role;
revoke all on table private.payment_invoices from service_role;
revoke all on function public.nmi_checkout_command(text,jsonb) from public,anon,authenticated;
grant execute on function public.nmi_checkout_command(text,jsonb) to service_role;

CREATE FUNCTION private.retire_unpaid_enrollment_links(p_activation_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE r private.payment_requests%rowtype;
BEGIN
  FOR r IN SELECT * FROM private.payment_requests WHERE activation_id=p_activation_id ORDER BY id FOR UPDATE LOOP
    PERFORM 1 FROM private.payment_installments WHERE request_id=r.id ORDER BY number FOR UPDATE;
    IF r.status NOT IN ('pending','failed','voided','past_due') OR r.subscription_id IS NOT NULL
       OR r.recurring_state <> 'not_started'
       OR EXISTS (SELECT FROM private.payment_installments i WHERE i.request_id=r.id
          AND i.status NOT IN ('pending','failed','voided','past_due'))
       OR EXISTS (SELECT FROM private.payment_attempts t JOIN private.payment_installments i ON i.id=t.installment_id
          WHERE i.request_id=r.id AND t.status<>'failed')
       OR EXISTS (SELECT FROM private.payment_provider_transactions WHERE request_id=r.id AND status<>'failed')
       OR EXISTS (SELECT FROM private.nmi_payment_attempts WHERE payment_request_id=r.id AND status<>'failed')
    THEN RAISE EXCEPTION 'A payment is processing or has posted. Review the transaction before changing terms.'
      USING ERRCODE='22023'; END IF;
    UPDATE private.payment_installments SET status='voided' WHERE request_id=r.id AND status<>'voided';
    UPDATE private.payment_requests SET status='voided',expires_at=now() WHERE id=r.id AND status<>'voided';
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION private.retire_unpaid_enrollment_links(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Keep the trigger for edits outside this workflow. Only a voided, unused
-- request may coexist with a correction.
CREATE OR REPLACE FUNCTION private.lock_enrollment_payment_terms() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF (NEW.contact_id,NEW.plan_code,NEW.plan_price_id,NEW.amount_cents,NEW.currency,NEW.market_code)
    IS DISTINCT FROM (OLD.contact_id,OLD.plan_code,OLD.plan_price_id,OLD.amount_cents,OLD.currency,OLD.market_code)
    AND EXISTS (SELECT FROM private.payment_requests r WHERE r.activation_id=OLD.id AND r.status<>'voided')
  THEN RAISE EXCEPTION 'Issued enrollment payment terms are locked' USING ERRCODE='22023'; END IF;
  RETURN NEW;
END $$;

-- Prevent scoped table privileges from bypassing the catalog resolver, legal
-- freeze and audit. Status transitions still use the existing lifecycle gates.
CREATE FUNCTION private.require_enrollment_terms_rpc() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
  IF current_user IN ('authenticated','anon') THEN
    RAISE EXCEPTION 'Use Start Enrollment / Choose Program to save or correct enrollment terms.'
      USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.require_enrollment_terms_rpc() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER require_enrollment_terms_rpc BEFORE INSERT OR UPDATE OF
  contact_id,program_code,program_name,plan_code,plan_price_id,market_code,merchant_route,billing_choice,
  billing_cadence,amount_cents,currency,commitment_months,coverage_months,minimum_contract_amount_cents,
  post_commitment_behavior,metadata ON public.journey_enrollment_activations
  FOR EACH ROW EXECUTE FUNCTION private.require_enrollment_terms_rpc();
CREATE TRIGGER require_membership_terms_rpc BEFORE UPDATE OF
  primary_contact_id,activation_id,program_code,plan_code,plan_price_id,market_code,merchant_route,billing_choice,
  billing_cadence,amount_cents,currency,commitment_months,coverage_months,minimum_contract_amount_cents,
  post_commitment_behavior ON public.client_memberships
  FOR EACH ROW EXECUTE FUNCTION private.require_enrollment_terms_rpc();

CREATE FUNCTION private.enrollment_terms_locked(a public.journey_enrollment_activations)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT a.id IS NOT NULL AND (
    a.provider_payment_id IS NOT NULL OR a.provider_subscription_id IS NOT NULL OR a.payment_waived_at IS NOT NULL
    OR a.payment_status NOT IN ('pending','paid','partially_paid')
    OR a.access_status<>'pending' OR a.agreement_status IN ('signed','waived') OR a.agreement_signed_at IS NOT NULL
    OR EXISTS (SELECT FROM public.client_agreements g WHERE g.activation_id=a.id
      AND (g.status IN ('signed','waived') OR g.signed_at IS NOT NULL OR EXISTS (
        SELECT FROM public.agreement_acceptances s WHERE s.client_agreement_id=g.id AND s.accepted_terms)))
    OR EXISTS (SELECT FROM public.payment_records WHERE activation_id=a.id AND status NOT IN ('failed','voided'))
    OR EXISTS (SELECT FROM private.payment_requests r WHERE r.activation_id=a.id
      AND (r.status IN ('authorized','paid','settled','refunded','review')
        OR EXISTS (SELECT FROM private.nmi_payment_attempts t WHERE t.payment_request_id=r.id AND t.status<>'failed')))
    OR EXISTS (SELECT FROM public.client_memberships m WHERE m.activation_id=a.id AND m.status<>'pending')
    OR EXISTS (SELECT FROM public.client_access ca WHERE ca.contact_id=a.contact_id AND
      (ca.status NOT IN ('onboarding','invited') OR ca.activated_at IS NOT NULL
        OR NOT EXISTS (SELECT FROM public.client_memberships m WHERE m.id=ca.membership_id AND m.activation_id=a.id)))
  )
$$;
REVOKE ALL ON FUNCTION private.enrollment_terms_locked(public.journey_enrollment_activations)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.enrollment_fixed_total(a public.journey_enrollment_activations)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path='' AS $$
  SELECT CASE
    WHEN a.plan_code IS NOT NULL AND a.plan_price_id IS NOT NULL AND a.minimum_contract_amount_cents>0
      THEN a.minimum_contract_amount_cents
    WHEN a.billing_choice='one_time' AND a.amount_cents>0 AND a.metadata->'enrollment_plan' @>
      jsonb_build_object('catalog_only',true,'program_code',a.program_code,'billing_cadence','one_time',
                         'catalog_cents',a.amount_cents,'currency',a.currency)
      THEN a.amount_cents
  END
$$;
REVOKE ALL ON FUNCTION private.enrollment_fixed_total(public.journey_enrollment_activations)
  FROM PUBLIC,anon,authenticated,service_role;

-- Preview, recording and unsigned corrections share one integer-cents calculation.
-- Give one extra cent to the first few installments, preserving the exact total.
-- Monthly dues use the original day, even after a short month such as February.
CREATE FUNCTION private.external_installment_schedule(balance integer,frequency text,n integer,first_due date)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE schedule jsonb:='[]';
BEGIN
  IF balance=0 THEN
    IF n IS DISTINCT FROM 0 OR first_due IS NOT NULL OR frequency IS NOT NULL THEN
      RAISE EXCEPTION 'A fully funded phase has no installments or first payment date.' USING ERRCODE='22023';
    END IF;
  ELSE
    -- Bound schedule size, independently of the program duration.
    IF n IS NULL OR n NOT BETWEEN 1 AND 520 OR n>balance OR frequency IS NULL
       OR frequency NOT IN ('weekly','biweekly','monthly') OR first_due IS NULL
       OR first_due NOT BETWEEN DATE '0001-01-01' AND DATE '9999-12-31' THEN
      RAISE EXCEPTION 'Choose the first payment date, frequency and 1–520 installments of at least one cent.' USING ERRCODE='22023';
    END IF;
    SELECT jsonb_agg(jsonb_build_object(
      'due_date',CASE frequency
        WHEN 'monthly' THEN (first_due+make_interval(months=>i))::date
        WHEN 'biweekly' THEN first_due+14*i
        ELSE first_due+7*i END,
      'amount_cents',balance/n + CASE WHEN i<balance%n THEN 1 ELSE 0 END
    ) ORDER BY i) INTO schedule FROM generate_series(0,n-1) i;
    IF length(schedule->-1->>'due_date')>10 THEN
      RAISE EXCEPTION 'The last installment must be within the supported calendar.' USING ERRCODE='22023';
    END IF;
  END IF;
  RETURN schedule;
END $$;
REVOKE ALL ON FUNCTION private.external_installment_schedule(integer,text,integer,date)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.external_enrollment_plan(a public.journey_enrollment_activations,
  deposit integer,frequency text,n integer,first_due date,threshold integer,
  deposit_frequency text,deposit_n integer,deposit_first date)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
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
  threshold:=coalesce(threshold,1+(total-1)/3);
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
END $$;
REVOKE ALL ON FUNCTION private.external_enrollment_plan(public.journey_enrollment_activations,integer,text,integer,date,integer,text,integer,date)
  FROM PUBLIC,anon,authenticated,service_role;

-- One scoped staff attestation of money received outside the platform. Future
-- installments are obligations, never receipts, a waiver, or a gateway charge.
CREATE TABLE private.external_enrollment_deposits (
  activation_id uuid PRIMARY KEY REFERENCES public.journey_enrollment_activations(id),
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  terms jsonb NOT NULL,
  currency text GENERATED ALWAYS AS (terms->>'currency') STORED NOT NULL CHECK (currency IN ('CAD','USD','GBP')),
  deposit_cents integer GENERATED ALWAYS AS ((terms->>'deposit_cents')::integer) STORED NOT NULL CHECK (deposit_cents>=0),
  total_cents integer GENERATED ALWAYS AS ((terms->>'total_cents')::integer) STORED NOT NULL CHECK (total_cents>=deposit_cents),
  threshold_cents integer GENERATED ALWAYS AS ((terms->>'threshold_cents')::integer) STORED NOT NULL
    CHECK (threshold_cents BETWEEN 1 AND total_cents),
  recorded_by uuid NOT NULL REFERENCES auth.users(id),
  recorded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.external_enrollment_deposits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.external_enrollment_deposits FROM PUBLIC,anon,authenticated,service_role;

-- Subsequent receipts are append-only. Progress changes without ever
-- rewriting the agreed deposit, either schedule or the signed contract.
CREATE TABLE private.external_enrollment_receipts (
  activation_id uuid NOT NULL REFERENCES private.external_enrollment_deposits(activation_id),
  receipt_id uuid NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents>0),
  recorded_by uuid NOT NULL REFERENCES auth.users(id),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (activation_id,receipt_id)
);
ALTER TABLE private.external_enrollment_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.external_enrollment_receipts FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.external_enrollment_paid(d private.external_enrollment_deposits)
RETURNS bigint LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT d.deposit_cents+coalesce(sum(r.amount_cents),0)
  FROM private.external_enrollment_receipts r WHERE r.activation_id=d.activation_id
$$;
CREATE FUNCTION private.external_enrollment_terms(a public.journey_enrollment_activations)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT d.terms||jsonb_build_object('paid_cents',private.external_enrollment_paid(d),
      'threshold_met',private.external_enrollment_paid(d)>=d.threshold_cents)
  FROM private.external_enrollment_deposits d
  WHERE d.activation_id=a.id AND d.contact_id=a.contact_id AND d.currency=a.currency
    AND d.total_cents=private.enrollment_fixed_total(a)
$$;
REVOKE ALL ON FUNCTION private.external_enrollment_terms(public.journey_enrollment_activations),
  private.external_enrollment_paid(private.external_enrollment_deposits)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.guard_external_enrollment_terms()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d private.external_enrollment_deposits; revised jsonb; total integer; funded boolean;
BEGIN
  SELECT * INTO d FROM private.external_enrollment_deposits WHERE activation_id=OLD.id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF (NEW.contact_id,NEW.currency) IS DISTINCT FROM (d.contact_id,d.currency) THEN
    RAISE EXCEPTION 'An external deposit cannot be moved to a different client or currency.' USING ERRCODE='22023';
  END IF;
  total:=private.enrollment_fixed_total(NEW);
  IF total IS DISTINCT FROM d.total_cents THEN
    IF total IS NULL OR total<private.external_enrollment_paid(d) THEN
      RAISE EXCEPTION 'The new program needs a fixed price covering the recorded deposit.' USING ERRCODE='22023';
    END IF;
    funded:=total<=greatest(d.threshold_cents,d.deposit_cents);
    IF NOT funded AND d.terms->>'first_due_date' IS NULL THEN
      RAISE EXCEPTION 'This enrollment previously had no remaining installments. A first payment date and schedule are required for the higher price.' USING ERRCODE='22023';
    END IF;
    revised:=private.external_enrollment_plan(NEW,d.deposit_cents,
      CASE WHEN NOT funded THEN d.terms->>'frequency' END,
      CASE WHEN NOT funded THEN (d.terms->>'installment_count')::integer ELSE 0 END,
      CASE WHEN NOT funded THEN (d.terms->>'first_due_date')::date END,
      least(total,d.threshold_cents),d.terms->>'deposit_frequency',(d.terms->>'deposit_installment_count')::integer,
      (d.terms->>'deposit_first_due_date')::date);
    IF NEW.payment_status='pending' AND private.external_enrollment_paid(d)>=least(total,d.threshold_cents) THEN
      NEW.payment_status:='paid';
      NEW.paid_at:=now();
    END IF;
    UPDATE private.external_enrollment_deposits SET terms=revised WHERE activation_id=OLD.id;
    INSERT INTO public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
      VALUES(OLD.contact_id,'external_enrollment_recalculated','Installments recalculated after enrollment correction',
        auth.uid(),jsonb_build_object('activation_id',OLD.id,'from',d.terms,'to',revised));
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_external_enrollment_terms() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER a0_external_enrollment_terms BEFORE UPDATE OF contact_id,currency,amount_cents,program_code,plan_code,
  plan_price_id,minimum_contract_amount_cents,billing_choice,metadata
  ON public.journey_enrollment_activations FOR EACH ROW EXECUTE FUNCTION private.guard_external_enrollment_terms();

-- Both gateway entry points insert here. Serialize with the deposit writer,
-- including requests opened in another tab before the staff record refreshed.
CREATE FUNCTION private.guard_external_enrollment_checkout()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM 1 FROM public.journey_enrollment_activations WHERE id=NEW.activation_id FOR UPDATE;
  IF EXISTS (SELECT FROM private.external_enrollment_deposits WHERE activation_id=NEW.activation_id) THEN
    RAISE EXCEPTION 'An external deposit is recorded. Collect the remaining installments externally.' USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_external_enrollment_checkout() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_external_enrollment_checkout BEFORE INSERT OR UPDATE OF activation_id
  ON private.payment_requests FOR EACH ROW WHEN (NEW.activation_id IS NOT NULL)
  EXECUTE FUNCTION private.guard_external_enrollment_checkout();

CREATE FUNCTION private.preview_external_enrollment_deposit(p_contact_id uuid,p_activation_id uuid,
  p_plan_code text,p_deposit_cents integer,p_frequency text,p_installment_count integer,p_first_due_date date,
  p_threshold_cents integer DEFAULT NULL,p_deposit_frequency text DEFAULT NULL,
  p_deposit_installment_count integer DEFAULT 0,p_deposit_first_due_date date DEFAULT NULL,
  p_expected_total_cents integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.journey_enrollment_activations; market text; terms jsonb;
BEGIN
  PERFORM private.require_production_enrollment_owner(p_contact_id);
  SELECT private.normalized_contact_market(country) INTO market FROM public.contacts WHERE id=p_contact_id;
  SELECT * INTO a FROM public.journey_enrollment_activations WHERE contact_id=p_contact_id ORDER BY created_at DESC LIMIT 1;
  IF a.id IS NULL OR a.id IS DISTINCT FROM p_activation_id OR p_plan_code IS NULL OR
     coalesce(a.plan_code,a.metadata#>>'{enrollment_plan,plan_code}') IS DISTINCT FROM p_plan_code OR
     market IS NULL OR market IS DISTINCT FROM a.market_code OR
     a.currency IS DISTINCT FROM (CASE market WHEN 'CA' THEN 'CAD' WHEN 'US' THEN 'USD' ELSE 'GBP' END) THEN
    RAISE EXCEPTION 'The enrollment or country changed. Reopen the record before recording payment.' USING ERRCODE='40001';
  END IF;
  IF p_expected_total_cents IS NOT NULL AND private.enrollment_fixed_total(a) IS DISTINCT FROM p_expected_total_cents THEN
    RAISE EXCEPTION 'The fixed program total changed. Reopen the record before recording payment.' USING ERRCODE='40001';
  END IF;
  terms:=private.external_enrollment_plan(a,p_deposit_cents,p_frequency,p_installment_count,p_first_due_date,
    p_threshold_cents,p_deposit_frequency,p_deposit_installment_count,p_deposit_first_due_date);
  RETURN terms||jsonb_build_object('paid_cents',p_deposit_cents,
    'threshold_met',p_deposit_cents>=(terms->>'threshold_cents')::integer);
END $$;

CREATE FUNCTION private.record_external_enrollment_deposit(p_contact_id uuid,p_activation_id uuid,
  p_plan_code text,p_deposit_cents integer,p_frequency text,p_installment_count integer,p_first_due_date date,
  p_threshold_cents integer DEFAULT NULL,p_deposit_frequency text DEFAULT NULL,
  p_deposit_installment_count integer DEFAULT 0,p_deposit_first_due_date date DEFAULT NULL,
  p_expected_total_cents integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.journey_enrollment_activations; terms jsonb; previous jsonb;
BEGIN
  PERFORM private.require_production_enrollment_owner(p_contact_id);
  PERFORM 1 FROM public.contacts WHERE id=p_contact_id FOR UPDATE;
  SELECT * INTO a FROM public.journey_enrollment_activations WHERE contact_id=p_contact_id
    ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  terms:=private.preview_external_enrollment_deposit(p_contact_id,p_activation_id,p_plan_code,p_deposit_cents,
    p_frequency,p_installment_count,p_first_due_date,p_threshold_cents,p_deposit_frequency,
    p_deposit_installment_count,p_deposit_first_due_date,p_expected_total_cents);
  terms:=terms-ARRAY['paid_cents','threshold_met'];
  SELECT d.terms INTO previous FROM private.external_enrollment_deposits d WHERE activation_id=a.id;
  IF FOUND THEN
    IF previous IS DISTINCT FROM terms THEN
      RAISE EXCEPTION 'An external deposit has already been recorded. Review the saved schedule.' USING ERRCODE='22023';
    END IF;
    RETURN public.production_client_enrollment_state(p_contact_id);
  END IF;
  PERFORM 1 FROM public.client_agreements WHERE activation_id=a.id ORDER BY id FOR UPDATE;
  IF private.enrollment_terms_locked(a)
     OR NOT EXISTS (SELECT FROM public.client_memberships m JOIN public.client_access ca ON ca.membership_id=m.id
       WHERE m.activation_id=a.id AND m.primary_contact_id=p_contact_id AND ca.contact_id=p_contact_id
         AND m.status='pending' AND ca.status IN ('invited','onboarding') FOR UPDATE OF m,ca)
  THEN RAISE EXCEPTION 'An unsigned enrollment with pending membership is required.' USING ERRCODE='22023'; END IF;
  PERFORM private.retire_unpaid_enrollment_links(a.id);
  IF EXISTS (SELECT FROM public.payment_records WHERE activation_id=a.id AND status NOT IN ('failed','voided'))
     OR EXISTS (SELECT FROM private.payment_requests WHERE activation_id=a.id AND status<>'voided')
  THEN RAISE EXCEPTION 'Review existing payment activity before recording an external deposit.' USING ERRCODE='22023'; END IF;
  INSERT INTO private.external_enrollment_deposits(activation_id,contact_id,terms,recorded_by)
    VALUES(a.id,p_contact_id,terms,auth.uid());

-- A preview receipt must never publish or rewrite an issued agreement, or change
  -- membership access. Record amounts in the audited external ledger only.
  IF EXISTS (SELECT FROM public.client_agreements WHERE activation_id=a.id AND
    (status IS DISTINCT FROM 'not_sent' OR rendered_content_hash IS NOT NULL OR rendered_content_text IS NOT NULL))
  THEN RAISE EXCEPTION 'Review the existing agreement before recording an external plan.' USING ERRCODE='22023'; END IF;

INSERT INTO public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
    VALUES(p_contact_id,'external_enrollment_deposit','External payment schedule recorded',auth.uid(),
      terms||jsonb_build_object('activation_id',a.id,'program_code',a.program_code,'plan_code',p_plan_code));
  RETURN public.production_client_enrollment_state(p_contact_id);
END $$;

CREATE FUNCTION public.preview_external_enrollment_deposit(p_contact_id uuid,p_activation_id uuid,
  p_plan_code text,p_deposit_cents integer,p_frequency text,p_installment_count integer,p_first_due_date date,
  p_threshold_cents integer DEFAULT NULL,p_deposit_frequency text DEFAULT NULL,
  p_deposit_installment_count integer DEFAULT 0,p_deposit_first_due_date date DEFAULT NULL,
  p_expected_total_cents integer DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.preview_external_enrollment_deposit(p_contact_id,p_activation_id,p_plan_code,p_deposit_cents,
    p_frequency,p_installment_count,p_first_due_date,p_threshold_cents,p_deposit_frequency,
    p_deposit_installment_count,p_deposit_first_due_date,p_expected_total_cents)
$$;
CREATE FUNCTION public.record_external_enrollment_deposit(p_contact_id uuid,p_activation_id uuid,
  p_plan_code text,p_deposit_cents integer,p_frequency text,p_installment_count integer,p_first_due_date date,
  p_threshold_cents integer DEFAULT NULL,p_deposit_frequency text DEFAULT NULL,
  p_deposit_installment_count integer DEFAULT 0,p_deposit_first_due_date date DEFAULT NULL,
  p_expected_total_cents integer DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.record_external_enrollment_deposit(p_contact_id,p_activation_id,p_plan_code,p_deposit_cents,
    p_frequency,p_installment_count,p_first_due_date,p_threshold_cents,p_deposit_frequency,
    p_deposit_installment_count,p_deposit_first_due_date,p_expected_total_cents)
$$;
REVOKE ALL ON FUNCTION private.record_external_enrollment_deposit(uuid,uuid,text,integer,text,integer,date,integer,text,integer,date,integer),
  public.record_external_enrollment_deposit(uuid,uuid,text,integer,text,integer,date,integer,text,integer,date,integer),
  private.preview_external_enrollment_deposit(uuid,uuid,text,integer,text,integer,date,integer,text,integer,date,integer),
  public.preview_external_enrollment_deposit(uuid,uuid,text,integer,text,integer,date,integer,text,integer,date,integer) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.record_external_enrollment_deposit(uuid,uuid,text,integer,text,integer,date,integer,text,integer,date,integer),
  public.record_external_enrollment_deposit(uuid,uuid,text,integer,text,integer,date,integer,text,integer,date,integer),
  private.preview_external_enrollment_deposit(uuid,uuid,text,integer,text,integer,date,integer,text,integer,date,integer),
  public.preview_external_enrollment_deposit(uuid,uuid,text,integer,text,integer,date,integer,text,integer,date,integer) TO authenticated;

CREATE FUNCTION private.record_external_enrollment_receipt(p_contact_id uuid,p_activation_id uuid,
  p_received_cents integer,p_receipt_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  a public.journey_enrollment_activations;
  d private.external_enrollment_deposits;
  prior integer;
  paid bigint;
BEGIN
  PERFORM private.require_production_enrollment_owner(p_contact_id);
  IF p_received_cents IS NULL OR p_received_cents<=0 OR p_receipt_id IS NULL THEN
    RAISE EXCEPTION 'Enter a positive external receipt and a unique reference.' USING ERRCODE='22023';
  END IF;
  PERFORM 1 FROM public.contacts WHERE id=p_contact_id FOR UPDATE;
  SELECT * INTO a FROM public.journey_enrollment_activations WHERE contact_id=p_contact_id
    ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  SELECT * INTO d FROM private.external_enrollment_deposits WHERE activation_id=a.id;
  IF NOT FOUND OR a.id IS DISTINCT FROM p_activation_id OR private.external_enrollment_terms(a) IS NULL THEN
    RAISE EXCEPTION 'Reopen the current enrollment and check its external payment plan.' USING ERRCODE='40001';
  END IF;
  SELECT amount_cents INTO prior FROM private.external_enrollment_receipts
    WHERE activation_id=a.id AND receipt_id=p_receipt_id;
  IF FOUND THEN
    IF prior<>p_received_cents THEN
      RAISE EXCEPTION 'This receipt has already been recorded with another amount.' USING ERRCODE='22023';
    END IF;
    RETURN public.production_client_enrollment_state(p_contact_id);
  END IF;
  paid:=private.external_enrollment_paid(d)+p_received_cents;
  IF paid>d.total_cents THEN
    RAISE EXCEPTION 'The receipt exceeds the remaining program balance.' USING ERRCODE='22023';
  END IF;
  INSERT INTO private.external_enrollment_receipts(activation_id,receipt_id,amount_cents,recorded_by)
    VALUES(a.id,p_receipt_id,p_received_cents,auth.uid());

INSERT INTO public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
    VALUES(p_contact_id,'external_enrollment_receipt','External payment received',auth.uid(),
      jsonb_build_object('activation_id',a.id,'receipt_id',p_receipt_id,'currency',a.currency,
        'amount_cents',p_received_cents,'paid_cents',paid,'threshold_met',paid>=d.threshold_cents));
  RETURN public.production_client_enrollment_state(p_contact_id);
END $$;
CREATE FUNCTION public.record_external_enrollment_receipt(p_contact_id uuid,p_activation_id uuid,
  p_received_cents integer,p_receipt_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.record_external_enrollment_receipt(p_contact_id,p_activation_id,p_received_cents,p_receipt_id)
$$;
REVOKE ALL ON FUNCTION private.record_external_enrollment_receipt(uuid,uuid,integer,uuid),
  public.record_external_enrollment_receipt(uuid,uuid,integer,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.record_external_enrollment_receipt(uuid,uuid,integer,uuid),
  public.record_external_enrollment_receipt(uuid,uuid,integer,uuid) TO authenticated;

-- For the billing panel, report paid amounts from the ledger. The installed
-- staging agreement, readiness and client-access functions remain authoritative.
create function public.production_client_enrollment_state(p_contact_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a public.journey_enrollment_activations; prior jsonb; ext jsonb; satisfied boolean;
begin
  perform private.require_beta_enrollment_owner(p_contact_id);
  prior:=private.beta_client_enrollment_state(p_contact_id);
  select * into a from public.journey_enrollment_activations where contact_id=p_contact_id
    order by created_at desc,id desc limit 1;
  ext:=private.external_enrollment_terms(a);
  satisfied:=coalesce((ext->>'threshold_met')::boolean,
    (select a.amount_cents>0 and b.net_cents=b.required_cents from private.enrollment_initial_payment_balance(a) b),
    private.enrollment_payment_satisfied(a), false);
  return prior||jsonb_build_object('activation_id',a.id,'plan_code',a.plan_code,
    'enrollment_plan',a.metadata->'enrollment_plan','plan_price_id',a.plan_price_id,
    'market_code',a.market_code,'commitment_months',a.commitment_months,
    'minimum_contract_amount_cents',a.minimum_contract_amount_cents,'billing_cadence',a.billing_cadence,
    'fixed_total_cents',private.enrollment_fixed_total(a),'terms_locked',private.enrollment_terms_locked(a),
    'payment_satisfied',satisfied,'external_payment',ext,
    'payment_status',case when satisfied then 'paid' when ext is not null then 'pending' else a.payment_status end);
end $$;
revoke all on function public.production_client_enrollment_state(uuid) from public,anon,service_role;
grant execute on function public.production_client_enrollment_state(uuid) to authenticated;

-- Keep the original gateway and ledger behavior. Record the staff instruction in the same
-- transaction that reserves the reversal, before any request leaves the server.
alter table private.nmi_payment_attempts
  add column reversal_actor_id uuid,
  add column reversal_actor_name text,
  add column reversal_reason text,
  add column reversal_reason_category text,
  add constraint nmi_reversal_audit_fields check (
    (reversal_actor_id is null and reversal_actor_name is null and reversal_reason is null)
    or (original_attempt_id is not null and reversal_actor_id is not null and reversal_reason is not null
      and length(reversal_reason) between 3 and 240 and reversal_reason !~ '[[:cntrl:]]')
  ),
  add constraint nmi_reversal_reason_category check (
    reversal_reason_category is null or (original_attempt_id is not null and status = 'failed'
      and reversal_reason_category in ('already_voided', 'already_refunded', 'not_settled', 'settled', 'declined'))
  );

alter function public.nmi_payment_command(text, jsonb) set schema private;
alter function private.nmi_payment_command(text, jsonb) rename to nmi_payment_command_core;
revoke all on function private.nmi_payment_command_core(text, jsonb) from public, anon, authenticated, service_role;

create function public.nmi_payment_command(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  result jsonb;
  attempt_id uuid;
  issuer uuid;
  reason text;
  category text := p_data->>'reason_category';
begin
  if p_action = 'reversal_claim' then
    reason := btrim(p_data->>'reason');
    if coalesce(jsonb_typeof(p_data->'reason') <> 'string', true)
      or length(reason) not between 3 and 240 or reason ~ '[[:cntrl:]]' then
      raise exception 'invalid_reversal_reason';
    end if;

    result := private.nmi_payment_command_core(p_action, p_data);
    issuer := (p_data->>'actor_id')::uuid;
    update private.nmi_payment_attempts a
      set reversal_actor_id = issuer, reversal_reason = reason,
        reversal_actor_name = (select nullif(btrim(s.display_name), '') from public.staff_access s where s.user_id = issuer)
      where a.id = (result->>'id')::uuid;
    return result;
  end if;

  result := private.nmi_payment_command_core(p_action, p_data);
  if p_data->>'status' is distinct from 'failed' or category is null
    or category not in ('already_voided', 'already_refunded', 'not_settled', 'settled', 'declined') then
    return result;
  end if;

  if p_action = 'outcome' then
    attempt_id := (result->>'id')::uuid;
  elsif p_action = 'webhook' and result->>'matched' = 'true' then
    select w.attempt_id into attempt_id
    from private.nmi_webhook_inbox w
    where w.provider_mode = p_data->>'provider_mode' and w.event_id = p_data->>'event_id'
      and w.outcome = 'failed';
  end if;

  if attempt_id is not null then
    update private.nmi_payment_attempts a
      set reversal_reason_category = category
      where a.id = attempt_id and a.original_attempt_id is not null and a.status = 'failed'
        and (a.reversal_reason_category is null or a.reversal_reason_category = 'declined');
    if p_action = 'outcome' then
      result := result || jsonb_build_object('reversal_reason_category', (
        select a.reversal_reason_category from private.nmi_payment_attempts a where a.id = attempt_id
      ));
    end if;
  end if;
  return result;
end;
$$;

revoke all on function public.nmi_payment_command(text, jsonb) from public, anon, authenticated;
grant execute on function public.nmi_payment_command(text, jsonb) to service_role;

-- An invoice can reverse its first successful installment at most once. A failed attempt
-- preserves its history and remains eligible for a different action or a later retry.
create function private.invoice_reversal_attempt_id(p_request uuid)
returns uuid language sql stable set search_path = '' as $$
  select a.id
  from private.nmi_payment_attempts a
  join private.payment_installments i on i.id = a.installment_id and i.request_id = p_request
  where a.payment_request_id = p_request and i.number = 1 and a.purpose = 'sale' and a.status = 'succeeded'
    and not exists (
      select 1 from private.nmi_payment_attempts reversal
      where reversal.original_attempt_id = a.id and reversal.status in ('processing', 'review', 'succeeded')
    );
$$;

create function private.invoice_reversal_history(p_request uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'purpose', a.purpose, 'status', a.status, 'issued_by', a.reversal_actor_id,
    'issued_by_name', a.reversal_actor_name, 'issued_at', a.created_at,
    'amount_cents', a.amount_cents, 'currency', a.currency, 'reason', a.reversal_reason,
    'reason_category', case when a.status = 'failed' then coalesce(a.reversal_reason_category, 'declined') end
  ) order by a.created_at desc, a.id desc), '[]'::jsonb)
  from private.nmi_payment_attempts a
  where a.payment_request_id = p_request and a.original_attempt_id is not null;
$$;

revoke all on function private.invoice_reversal_attempt_id(uuid), private.invoice_reversal_history(uuid)
  from public, anon, authenticated, service_role;

alter table private.payment_invoices
  add column line_items jsonb,
  add column due_date date,
  add column client_note text check (length(client_note) <= 1000),
  add column voided_at timestamptz,
  add column voided_by uuid references auth.users(id),
  add column void_reason text check (length(void_reason) between 1 and 1000);

-- External receipts against these invoices do not change enrollment-payment records.
create table private.payment_invoice_external_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references private.payment_invoices(id),
  nonce uuid not null,
  amount_cents integer not null check (amount_cents > 0),
  received_date date not null,
  method_note text not null check (length(method_note) between 1 and 250),
  recorded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (invoice_id, nonce)
);
alter table private.payment_invoice_external_payments enable row level security;
revoke all on private.payment_invoice_external_payments from public, anon, authenticated, service_role;

create function private.rva_billing_invoice_lines(p_lines jsonb)
returns integer language plpgsql immutable set search_path = '' as $$
declare
  line jsonb;
  total bigint := 0;
  amount bigint;
begin
  if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'invalid_invoice'; end if;
  if jsonb_array_length(p_lines) not between 1 and 30 then raise exception 'invalid_invoice'; end if;
  for line in select value from jsonb_array_elements(p_lines) loop
    if jsonb_typeof(line) is distinct from 'object' or jsonb_typeof(line->'description') is distinct from 'string'
      or length(trim(line->>'description')) not between 1 and 500
      or jsonb_typeof(line->'amount_cents') is distinct from 'number'
      or line->>'amount_cents' !~ '^[1-9][0-9]{0,9}$' then
      raise exception 'invalid_invoice';
    end if;
    amount := (line->>'amount_cents')::bigint;
    total := total + amount;
  end loop;
  if total not between 1 and 2000000000 then raise exception 'invalid_invoice'; end if;
  return total::integer;
end;
$$;

create function private.rva_billing_invoice_snapshot(v private.payment_invoices, r private.payment_requests)
returns jsonb language sql stable set search_path = '' set timezone = 'UTC' as $$
  with info as (
    select c.id as contact_id, trim(concat_ws(' ', c.first_name, c.last_name)) as client_name,
      sum_paid.total, recorded.payments, e.first_due, e.first_paid, e.first_status, e.first_amount,
      coalesce(v.total_cents, case when r.product = 'program_plan' then e.first_amount end, r.total_cents) as total_cents,
      coalesce(v.due_date, e.first_due::date) as due_date,
      v.id is not null and v.currency = 'CAD' and (r.id is null or r.merchant_route = 'CA_NMI' and r.provider_mode = 'sandbox') as can_adjust,
      r.id is not null and coalesce(e.first_status in ('processing', 'authorized', 'review'), false) as payment_pending,
      v.sent_at as sent_at
    from public.contacts c
    left join private.payment_installments e0 on e0.request_id = r.id and e0.number = 1
    cross join lateral (select e0.due_at first_due, e0.paid_at first_paid, e0.status first_status, e0.amount_cents first_amount) e
    cross join lateral (
      select greatest(0, coalesce(sum(pay.amount_cents), 0)) total
      from (
        select n.signed_amount_cents::bigint amount_cents from private.nmi_payment_ledger n
        where n.payment_request_id = r.id and n.installment_id = e0.id
        union all
        select case when p.transaction_type = 'payment' then p.amount_cents else -p.amount_cents end
        from public.payment_records p where p.status = 'recorded' and p.transaction_type in ('payment', 'refund', 'reversal')
          and p.payment_request_id = r.id and p.installment_id = e0.id and r.merchant_route not in ('CA_NMI', 'US_NMI')
        union all
        select p.amount_cents from private.payment_invoice_external_payments p where p.invoice_id = v.id
      ) pay
    ) sum_paid
    cross join lateral (
      select coalesce(jsonb_agg(jsonb_build_object('amount_cents', a.amount_cents, 'received_at', a.received_at,
        'method', a.method, 'method_note', a.method_note, 'status', a.status) order by a.received_at desc), '[]'::jsonb) payments
      from (
        select p.amount_cents, p.received_date::timestamptz as received_at, 'external' as method, p.method_note, 'recorded' as status
        from private.payment_invoice_external_payments p where p.invoice_id = v.id
        union all
        select n.signed_amount_cents, n.occurred_at, 'card', null, 'recorded'
        from private.nmi_payment_ledger n where n.payment_request_id = r.id and n.installment_id = e0.id
          and n.purpose = 'sale' and n.status = 'succeeded'
      ) a
    ) recorded
    where c.id = coalesce(v.contact_id, r.contact_id)
  ), state as (
    select info.*, case
      when v.voided_at is not null or total = 0 and first_status = 'voided' then 'voided'
      when total = 0 and first_status = 'refunded' then 'refunded'
      when total >= total_cents then 'paid'
      when payment_pending then 'payment_review'
      when total > 0 then 'partially_paid'
      when (sent_at is not null or v.id is null) and due_date < current_date then 'overdue'
      when first_status = 'failed' then 'payment_failed'
      when sent_at is not null then 'sent'
      when v.id is null then 'awaiting_payment'
      when r.id is not null then 'sending'
      else 'draft'
    end as status
    from info
  )
  select jsonb_build_object(
    'id', coalesce(v.id, r.id), 'contact_id', contact_id, 'client_name', client_name,
    'kind', case when v.id is null then case when r.product = 'program_plan' then 'enrollment' else 'direct' end
      when v.line_items is null then 'legacy' else 'generic' end,
    'description', coalesce(v.description, r.description), 'currency', coalesce(v.currency, r.currency),
    'total_cents', total_cents, 'ledger_paid_cents', total, 'created_at', coalesce(v.created_at, r.created_at),
    'line_items', coalesce(v.line_items, jsonb_build_array(jsonb_build_object('description', coalesce(v.description, r.description), 'amount_cents', total_cents))),
    'due_date', due_date, 'note', v.client_note, 'recipient', case when sent_at is not null then r.payer_email end,
    'sent_at', sent_at, 'paid_at', case when status = 'paid' then coalesce(v.paid_at, first_paid) end,
    'voided_at', v.voided_at, 'voided_by', v.voided_by, 'voided_by_name',
    (select nullif(trim(s.display_name), '') from public.staff_access s where s.user_id = v.voided_by), 'void_reason', v.void_reason,
    'status', status, 'payments', payments,
    'can_edit', can_adjust and r.id is null and status = 'draft',
    'can_send', can_adjust and sent_at is null and status in ('draft', 'sending', 'partially_paid'),
    'can_external', can_adjust and not payment_pending and total < total_cents
      and status not in ('refunded', 'voided') and coalesce(first_status not in ('refunded', 'voided'), true)
      and (v.send_started_at is null or v.sent_at is not null),
    'can_void', can_adjust and not payment_pending
      and status in ('draft', 'sent', 'overdue', 'partially_paid', 'payment_failed')
      and (r.id is null or v.sent_at is not null),
    'attempt_id', private.invoice_reversal_attempt_id(r.id),
    'can_reverse_void', coalesce(first_status = 'paid', false),
    'reversals', private.invoice_reversal_history(r.id)
  ) from state;
$$;

create function private.rva_billing_invoice_payment_state(p_request uuid, p_cents integer)
returns void language plpgsql set search_path = '' as $$
begin
  if p_request is null then return; end if;
  if p_cents > 0 then
    update private.payment_installments set amount_cents = p_cents, status = 'pending'
      where request_id = p_request and number = 1;
    update private.payment_requests set status = 'pending' where id = p_request;
  else
    update private.payment_installments set status = 'paid', paid_at = now()
      where request_id = p_request and number = 1;
    update private.payment_requests set status = 'paid' where id = p_request;
  end if;
end;
$$;

create or replace function public.payment_invoice_command(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  v private.payment_invoices;
  r private.payment_requests;
  c public.contacts;
  payment_record private.payment_invoice_external_payments;
  actor uuid := (p_data->>'actor_id')::uuid;
  contact uuid := (p_data->>'contact_id')::uuid;
  requested_status text := nullif(p_data->>'status', '');
  invoice_lines jsonb;
  invoice_total integer;
  invoice_description text;
  invoice_due date;
  invoice_note text;
  action_nonce uuid;
  amount integer;
  payment_date date;
  method_note text;
  job_email text;
  ledger record;
  result jsonb;
  page_limit integer := least(100, greatest(1, coalesce((p_data->>'limit')::integer, 50)));
  page_offset integer := greatest(0, coalesce((p_data->>'offset')::integer, 0));
begin
  -- The existing token summary checks the optional member identity before requesting these details.
  if p_action = 'public_details' then
    select * into r from private.payment_requests where token_hash = p_data->>'token_hash';
    if r.merchant_route is distinct from 'CA_NMI' or r.provider_mode is distinct from 'sandbox' then return 'null'::jsonb; end if;
    select * into v from private.payment_invoices where payment_request_id = r.id;
    if v.id is null then return 'null'::jsonb; end if;
    if r.expires_at <= now() or v.sent_at is null then raise exception 'link_unavailable'; end if;
    return jsonb_build_object('line_items', coalesce(v.line_items, jsonb_build_array(
      jsonb_build_object('description', v.description, 'amount_cents', v.total_cents))), 'due_date', v.due_date, 'note', v.client_note,
      'external_paid_cents', (select coalesce(sum(amount_cents), 0)
        from private.payment_invoice_external_payments where invoice_id = v.id));
  end if;

  if p_action = 'receipt_claim' then
    with picked as (
      select o.id from private.payment_receipt_outbox o join private.payment_requests pr on pr.id = o.request_id
      where o.provider_mode = 'sandbox' and pr.merchant_route = 'CA_NMI'
        and exists (select 1 from private.payment_invoices i where i.payment_request_id = pr.id)
        and lower(pr.payer_email) in (select jsonb_array_elements_text(p_data->'recipients'))
        and o.sent_at is null and o.cancelled_at is null and o.created_at > now() - interval '23 hours'
        and (o.claimed_at is null or o.claimed_at < now() - interval '5 minutes') and o.attempts < 5
      order by o.created_at, o.id limit 1 for update of o skip locked
    ), claimed as (
      update private.payment_receipt_outbox o set claimed_at = clock_timestamp(), attempts = o.attempts + 1
      from picked where o.id = picked.id returning o.*
    )
    select jsonb_build_object('id', cl.id, 'claim', cl.claimed_at, 'amount_cents', cl.amount_cents,
      'payer_email', pr.payer_email, 'description', pr.description)
    into result from claimed cl join private.payment_requests pr on pr.id = cl.request_id;
    return coalesce(result, 'null'::jsonb);
  end if;

  if p_action = 'receipt_done' then
    update private.payment_receipt_outbox o set
      sent_at = case when p_data->'delivered' = 'true'::jsonb then now() end,
      error_code = case when p_data->'delivered' is distinct from 'true'::jsonb then 'receipt_delivery_pending' end
    where id = (p_data->>'id')::uuid and claimed_at = (p_data->>'claim')::timestamptz
      and provider_mode = 'sandbox' and sent_at is null and cancelled_at is null
      and exists (select 1 from private.payment_invoices where payment_request_id = o.request_id);
    return '{}'::jsonb;
  end if;

  if not exists (
    select 1 from public.staff_access s where s.user_id = actor and s.status = 'active'
      and (s.role <> 'coach' or s.onboarding_status = 'complete')
      and private.staff_has_permission(actor, 'finance.manage')
  ) then raise exception 'invoice_not_available' using errcode = '42501'; end if;

  if p_action in ('list', 'global_list') then
    if p_action = 'list' and (contact is null or not private.staff_action_allowed(actor, 'finance.manage', contact)) then
      raise exception 'invoice_not_available' using errcode = '42501';
    end if;
    if requested_status is not null and requested_status not in ('draft', 'sending', 'sent', 'paid', 'partially_paid',
      'overdue', 'voided', 'refunded', 'awaiting_payment', 'payment_review', 'payment_failed') then raise exception 'invalid_invoice'; end if;
    with candidates as (
      select i, pr, i.id as id, i.created_at from private.payment_invoices i
      left join private.payment_requests pr on pr.id = i.payment_request_id
      where (contact is null or i.contact_id = contact) and private.staff_action_allowed(actor, 'finance.manage', i.contact_id)
      union all
      select null::private.payment_invoices, pr, pr.id, pr.created_at from private.payment_requests pr
      where pr.product in ('program_plan', 'custom') and (contact is null or pr.contact_id = contact)
        and private.staff_action_allowed(actor, 'finance.manage', pr.contact_id)
        and not exists (select 1 from private.payment_invoices i where i.payment_request_id = pr.id)
    ), filtered as (
      select private.rva_billing_invoice_snapshot(candidates.i, candidates.pr) as invoice, created_at, id
      from candidates
      where requested_status is null
        or private.rva_billing_invoice_snapshot(candidates.i, candidates.pr)->>'status' = requested_status
      order by created_at desc, id desc
      offset case when p_action = 'global_list' then page_offset else 0 end
      limit case when p_action = 'global_list' then page_limit + 1 else null end
    ), numbered as (
      select *, row_number() over (order by created_at desc, id desc) as position from filtered
    )
    select case when p_action = 'list' then coalesce(jsonb_agg(invoice order by position), '[]'::jsonb)
      else jsonb_build_object('invoices', coalesce(jsonb_agg(invoice order by position) filter (where position <= page_limit), '[]'::jsonb),
        'has_more', count(*) > page_limit) end
    into result from numbered;
    return result;
  end if;

  if p_action = 'create' then
    select * into c from public.contacts where id = contact;
  else
    select * into v from private.payment_invoices where id = (p_data->>'invoice_id')::uuid for update;
    select * into c from public.contacts where id = v.contact_id;
  end if;
  if c.id is null or not private.staff_action_allowed(actor, 'finance.manage', c.id) then
    raise exception 'invoice_not_available' using errcode = '42501';
  end if;
  if v.payment_request_id is not null then
    select * into strict r from private.payment_requests where id = v.payment_request_id for update;
  end if;

  if p_action in ('create', 'edit') then
    invoice_lines := p_data->'line_items';
    invoice_total := private.rva_billing_invoice_lines(invoice_lines);
    invoice_description := trim(invoice_lines->0->>'description');
    invoice_due := (p_data->>'due_date')::date;
    invoice_note := nullif(trim(p_data->>'note'), '');
    if invoice_due is null or coalesce(length(invoice_note), 0) > 1000 then raise exception 'invalid_invoice'; end if;
    if p_action = 'create' then
      if private.normalized_contact_market(c.country) is distinct from 'CA' then raise exception 'invoice_market_unavailable'; end if;
      action_nonce := (p_data->>'nonce')::uuid;
      insert into private.payment_invoices(contact_id, created_by, nonce, description, total_cents, country, currency,
        line_items, due_date, client_note)
      values(c.id, actor, action_nonce, invoice_description, invoice_total, 'CA', 'CAD', invoice_lines, invoice_due, invoice_note)
      on conflict (created_by, nonce) do nothing returning * into v;
      if v.id is null then
        select * into strict v from private.payment_invoices where created_by = actor and nonce = action_nonce;
        if (v.contact_id, v.line_items, v.due_date, v.client_note) is distinct from (c.id, invoice_lines, invoice_due, invoice_note) then
          raise exception 'invalid_invoice';
        end if;
      end if;
    else
      result := private.rva_billing_invoice_snapshot(v, r);
      if result->'can_edit' is distinct from 'true'::jsonb then raise exception 'invoice_locked'; end if;
      update private.payment_invoices set description = invoice_description, total_cents = invoice_total,
        line_items = invoice_lines, due_date = invoice_due, client_note = invoice_note where id = v.id returning * into v;
    end if;
    if v.payment_request_id is not null then
      select * into strict r from private.payment_requests where id = v.payment_request_id;
    end if;
    return private.rva_billing_invoice_snapshot(v, r);
  end if;

  if p_action in ('delivery_context', 'claim_send') then
    if v.sent_at is not null then return jsonb_build_object('invoice', private.rva_billing_invoice_snapshot(v, r)); end if;
    result := private.rva_billing_invoice_snapshot(v, r);
    if result->'can_send' is distinct from 'true'::jsonb then raise exception 'invoice_locked'; end if;
    if private.normalized_contact_market(c.country) is distinct from 'CA' then raise exception 'invoice_market_unavailable'; end if;
    job_email := lower(trim(c.email));
    if job_email is null or length(job_email) > 254 or job_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
      raise exception 'invoice_not_available';
    end if;
    if p_action = 'delivery_context' then return jsonb_build_object('payer_email', job_email); end if;
    if v.send_claimed_at > now() - interval '30 seconds' then raise exception 'invoice_delivery_in_progress'; end if;
    if v.send_started_at < now() - interval '23 hours' then raise exception 'invoice_delivery_review'; end if;
    if job_email is distinct from p_data->>'payer_email' or p_data->>'provider_mode' is distinct from 'sandbox'
      or not coalesce(p_data->>'token_hash' ~ '^[a-f0-9]{64}$', false) then raise exception 'invoice_not_available'; end if;
    if r.id is null then
      insert into private.payment_requests(contact_id, token_hash, nonce, product, description, payer_name, payer_email,
        country, currency, merchant_route, provider_mode, plan, total_cents, created_by)
      values(c.id, p_data->>'token_hash', gen_random_uuid(), 'custom', v.description, result->>'client_name',
        job_email, 'CA', 'CAD', 'CA_NMI', 'sandbox', 'one_time', v.total_cents, v.created_by) returning * into r;
      insert into private.payment_installments(request_id, number, amount_cents, due_at)
      values(r.id, 1, v.total_cents - (result->>'ledger_paid_cents')::integer, now());
    elsif (r.token_hash, r.provider_mode, r.merchant_route, r.payer_email)
      is distinct from (p_data->>'token_hash', 'sandbox', 'CA_NMI', job_email) then raise exception 'invoice_delivery_review'; end if;
    update private.payment_invoices set payment_request_id = r.id, send_started_at = coalesce(send_started_at, now()),
      send_claim_id = gen_random_uuid(), send_claimed_at = now() where id = v.id returning * into v;
    return jsonb_build_object('claim_id', v.send_claim_id, 'payer_email', r.payer_email,
      'line_items', result->'line_items', 'due_date', v.due_date, 'note', v.client_note,
      'amount_due_cents', v.total_cents - (result->>'ledger_paid_cents')::integer, 'currency', v.currency);
  end if;

  if p_action in ('sent', 'release_send') then
    if v.sent_at is not null then return private.rva_billing_invoice_snapshot(v, r); end if;
    if v.send_claim_id is null or v.send_claim_id is distinct from (p_data->>'claim_id')::uuid then
      raise exception 'invoice_delivery_in_progress';
    end if;
    update private.payment_invoices set send_claim_id = null, send_claimed_at = null,
      sent_at = case when p_action = 'sent' then now() else sent_at end
      where id = v.id returning * into v;
    return private.rva_billing_invoice_snapshot(v, r);
  end if;

  if p_action = 'external' then
    action_nonce := (p_data->>'nonce')::uuid;
    amount := (p_data->>'amount_cents')::integer;
    payment_date := (p_data->>'received_date')::date;
    method_note := trim(p_data->>'method_note');
    if action_nonce is null or amount is null or amount < 1 or payment_date is null or payment_date > current_date
      or coalesce(length(method_note), 0) not between 1 and 250 then raise exception 'invalid_invoice'; end if;
    select * into payment_record from private.payment_invoice_external_payments where invoice_id = v.id and nonce = action_nonce;
    if payment_record.id is not null then
      if (payment_record.amount_cents, payment_record.received_date, payment_record.method_note)
        is distinct from (amount, payment_date, method_note) then raise exception 'invalid_invoice'; end if;
      return private.rva_billing_invoice_snapshot(v, r);
    end if;
    result := private.rva_billing_invoice_snapshot(v, r);
    if result->'can_external' is distinct from 'true'::jsonb then raise exception 'invoice_locked'; end if;
    invoice_total := v.total_cents - (result->>'ledger_paid_cents')::integer;
    if amount > invoice_total then raise exception 'invoice_amount_changed'; end if;
    insert into private.payment_invoice_external_payments(invoice_id, nonce, amount_cents, received_date, method_note, recorded_by)
    values(v.id, action_nonce, amount, payment_date, method_note, actor);
    perform private.rva_billing_invoice_payment_state(r.id, invoice_total - amount);
    if amount = invoice_total then
      update private.payment_invoices set paid_at = now(), paid_by = actor where id = v.id returning * into v;
    end if;
    return private.rva_billing_invoice_snapshot(v, r);
  end if;

  if p_action = 'void' then
    method_note := trim(p_data->>'reason');
    if coalesce(length(method_note), 0) not between 1 and 1000 then raise exception 'invalid_invoice'; end if;
    result := private.rva_billing_invoice_snapshot(v, r);
    if v.voided_at is not null then return result; end if;
    if result->'can_void' is distinct from 'true'::jsonb then raise exception 'invoice_locked'; end if;
    update private.payment_installments set status = 'voided' where request_id = r.id and number = 1;
    update private.payment_requests set status = 'voided' where id = r.id;
    update private.payment_invoices set voided_at = now(), voided_by = actor, void_reason = method_note where id = v.id returning * into v;
    return private.rva_billing_invoice_snapshot(v, r);
  end if;

  -- Retain historical reconciliation actions for cached staff clients.
  if p_action in ('reconcile', 'mark_paid') then
    if v.sent_at is null then raise exception 'invoice_not_sent'; end if;
    select * into ledger from private.payment_invoice_ledger(r);
    if ledger.entry_id is null or ledger.net_cents <> v.total_cents or r.status not in ('paid', 'settled') then
      raise exception 'invoice_ledger_unmatched';
    end if;
    if p_action = 'reconcile' and v.reconciled_entry_id is distinct from ledger.entry_id then
      update private.payment_invoices set reconciled_entry_id = ledger.entry_id, reconciled_at = now(), reconciled_by = actor
        where id = v.id returning * into v;
    elsif p_action = 'mark_paid' and v.reconciled_entry_id is distinct from ledger.entry_id then
      raise exception 'invoice_reconcile_required';
    elsif p_action = 'mark_paid' and v.paid_at is null then
      update private.payment_invoices set paid_at = now(), paid_by = actor where id = v.id returning * into v;
    end if;
    return private.rva_billing_invoice_snapshot(v, r);
  end if;

  raise exception 'invalid_invoice';
end;
$$;

-- Reuse the enrollment checkout contract. For invoices, hold the same request lock used by
-- external payment and void before checking the customer's quoted remaining balance.
alter function public.nmi_checkout_command(text,jsonb) rename to rva_billing_nmi_checkout_core;
alter function public.rva_billing_nmi_checkout_core(text,jsonb) set schema private;
revoke all on function private.rva_billing_nmi_checkout_core(text,jsonb) from public, anon, authenticated, service_role;

create function public.nmi_checkout_command(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r private.payment_requests;
  v private.payment_invoices;
  amount integer;
  checkout jsonb;
begin
  select * into r from private.payment_requests where token_hash = p_data->>'token_hash' and product = 'custom' for update;
  select * into v from private.payment_invoices where payment_request_id = r.id;
  if v.id is null then return private.rva_billing_nmi_checkout_core(p_action, p_data); end if;
  if v.sent_at is null or v.voided_at is not null or r.merchant_route is distinct from 'CA_NMI'
    or r.provider_mode is distinct from 'sandbox' then raise exception 'link_unavailable'; end if;
  select amount_cents into amount from private.payment_installments where request_id = r.id and number = 1;
  if amount is distinct from (p_data->>'invoice_amount_cents')::integer then raise exception 'invoice_amount_changed'; end if;
  checkout := private.rva_billing_nmi_checkout_core(p_action, p_data);
  return checkout || jsonb_build_object('invoice_expected_amount', amount);
end;
$$;
revoke all on function public.nmi_checkout_command(text,jsonb) from public, anon, authenticated;
grant execute on function public.nmi_checkout_command(text,jsonb) to service_role;

create function private.rva_billing_invoice_receipt() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.provider_mode <> 'sandbox' or new.status <> 'succeeded'
    or not exists (select 1 from private.payment_invoices where payment_request_id = new.payment_request_id) then return new; end if;
  if new.purpose = 'sale' then
    insert into private.payment_receipt_outbox(request_id, transaction_id, amount_cents, provider_mode)
    values(new.payment_request_id, new.provider_transaction_id, new.amount_cents, new.provider_mode)
    on conflict(request_id, transaction_id) do nothing;
  elsif new.purpose in ('refund', 'void') then
    update private.payment_receipt_outbox o set cancelled_at = now() from private.nmi_payment_attempts original
      where original.id = new.original_attempt_id and o.request_id = new.payment_request_id
        and o.transaction_id = original.provider_transaction_id and o.sent_at is null;
  end if;
  return new;
end;
$$;
create trigger rva_billing_invoice_receipt after update of status on private.nmi_payment_attempts
for each row when (old.status is distinct from new.status) execute function private.rva_billing_invoice_receipt();

revoke all on function private.rva_billing_invoice_snapshot(private.payment_invoices, private.payment_requests),
  private.rva_billing_invoice_lines(jsonb), private.rva_billing_invoice_payment_state(uuid,integer), private.rva_billing_invoice_receipt()
  from public, anon, authenticated, service_role;
revoke all on function public.payment_invoice_command(text, jsonb) from public, anon, authenticated;
grant execute on function public.payment_invoice_command(text, jsonb) to service_role;

-- Preserve the legacy helper signature while requiring Manage Financial for reads too.
create or replace function private.can_manage_payment_contact(p_contact uuid, p_write boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.staff_action_allowed((select auth.uid()), 'finance.manage', p_contact);
$$;

-- The public portal never reads or writes gateway references directly.
revoke all on public.membership_subscriptions, public.billing_events, public.billing_invoices
  from public, anon, authenticated;
revoke all on public.admin_billing_overview, public.admin_contact_next_step
  from public, anon, authenticated;
revoke execute on function public.create_membership_subscription(uuid,uuid,text,text,text,text,timestamptz,timestamptz)
  from public, anon, authenticated;

drop policy if exists billing_plans_staff_read on public.billing_plans;
create policy billing_plans_staff_read on public.billing_plans for select to authenticated
  using (private.staff_has_permission((select auth.uid()), 'finance.manage'));

-- Keep the existing member views self-scoped after closing the raw table grants.
alter view public.my_billing_summary set (security_invoker = false, security_barrier = true);
create or replace view public.my_payment_history with (security_invoker = false, security_barrier = true) as
  select be.id as event_id, be.event_type, null::text as provider, be.amount_cents,
    be.currency, be.status, be.occurred_at
  from public.client_access ca
  join public.billing_events be on be.contact_id = ca.contact_id
  where ca.user_id = (select auth.uid())
    and be.event_type in ('payment_succeeded','payment_failed','refund','manual_adjustment')
  order by be.occurred_at desc;

-- Table reads cover the ordinary client record. Financial terms use the scoped RPC.
revoke select on public.client_memberships from public, anon, authenticated;
grant select (id, household_id, primary_contact_id, activation_id, program_code, status,
  commitment_months, starts_at, commitment_ends_at, ends_at, assigned_coach_id, created_by,
  created_at, updated_at, plan_code) on public.client_memberships to authenticated;
alter view public.my_member_dashboard set (security_invoker = false, security_barrier = true);
alter view public.my_membership_overview set (security_invoker = false, security_barrier = true);

revoke select on public.journey_enrollment_activations from public, anon, authenticated;
revoke insert, update on public.journey_enrollment_activations from public, anon, authenticated;
grant select (id, contact_id, journey_id, journey_step_id, program_code, program_name, plan_code,
  commitment_months, payment_status, agreement_status, agreement_signed_at, access_status,
  created_by, created_at, updated_at, agreement_completion_method, access_completion_method)
  on public.journey_enrollment_activations to authenticated;
grant update (agreement_status, access_status, payment_status) on public.journey_enrollment_activations
  to authenticated;
drop policy if exists journey_enrollment_activations_staff_read on public.journey_enrollment_activations;
create policy journey_enrollment_activations_staff_read on public.journey_enrollment_activations
  for select to authenticated using (private.staff_can_access_contact((select auth.uid()), contact_id));

-- Preserve the historical staff rollup while requiring the billing permission on its output.
do $$
declare definition text := rtrim(pg_get_viewdef('public.admin_enrollment_readiness'::regclass), E'\n ;');
begin
  execute format(
    'create or replace view public.admin_enrollment_readiness with (security_invoker=false, security_barrier=true) as
     select readiness.* from (%s) readiness
     where private.staff_has_permission((select auth.uid()), %L)
       and private.staff_can_access_contact((select auth.uid()), readiness.contact_id)',
    definition, 'finance.manage');
end;
$$;

drop policy if exists payment_records_staff_read on public.payment_records;
create policy payment_records_staff_read on public.payment_records for select to authenticated
  using (private.staff_action_allowed((select auth.uid()), 'finance.manage', contact_id));
revoke select on public.payment_records from public, anon, authenticated;
grant select (id, contact_id, journey_id, activation_id, transaction_type, status, amount_cents, currency,
  payment_method, reference_number, received_at, recorded_by, notes, created_at, reversed_at,
  reversed_by, reversal_reason) on public.payment_records to authenticated;

create or replace function public.staff_list_payment_requests(p_contact uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_manage_payment_contact(p_contact, true) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg((private.payment_request_summary(r.id) - array['merchant_route','plan_price_id'])
      || jsonb_build_object('id', r.id, 'created_at', r.created_at, 'sales_rep', r.sales_rep,
        'referral_source', r.referral_source, 'campaign_source', r.campaign_source)
      order by r.created_at desc)
    from private.payment_requests r where r.contact_id = p_contact
      and not exists (select 1 from private.payment_invoices i where i.payment_request_id = r.id)
  ), '[]'::jsonb);
end;
$$;

create function public.staff_membership_billing_summary(p_membership_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('billing_choice', m.billing_choice, 'amount_cents', m.amount_cents, 'currency', m.currency)
  from public.client_memberships m
  where m.id = p_membership_id and private.can_manage_payment_contact(m.primary_contact_id, true);
$$;

create function public.staff_enrollment_billing_summary(p_journey_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'program_code', a.program_code, 'program_name', a.program_name,
    'billing_choice', a.billing_choice, 'commitment_months', a.commitment_months, 'amount_cents', a.amount_cents,
    'currency', a.currency, 'payment_status', a.payment_status, 'agreement_status', a.agreement_status,
    'access_status', a.access_status, 'payment_url', a.payment_url, 'agreement_url', a.agreement_url,
    'payment_reference', a.payment_reference)
  from public.journey_enrollment_activations a
  where a.journey_id = p_journey_id and private.can_manage_payment_contact(a.contact_id, true)
  order by a.created_at desc, a.id desc limit 1;
$$;

revoke all on function public.staff_membership_billing_summary(uuid), public.staff_enrollment_billing_summary(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.staff_membership_billing_summary(uuid), public.staff_enrollment_billing_summary(uuid)
  to authenticated;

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

alter table private.external_enrollment_deposits add constraint preview_currency check(currency='CAD');
revoke all on function public.create_membership_subscription(uuid,uuid,text,text,text,text,timestamptz,timestamptz) from service_role;
revoke all on function private.can_manage_payment_contact(uuid,boolean) from public,anon,authenticated,service_role;
revoke all on function public.staff_list_payment_requests(uuid) from public,anon,service_role;
grant execute on function public.staff_list_payment_requests(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
