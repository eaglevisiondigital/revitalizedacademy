-- Disposable platform fixtures. Pricing and permission predicate from 777ec255.
create role anon;
create role authenticated;
create role service_role;
create schema private;
create schema auth;
create function auth.uid() returns uuid language sql stable as
  $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
create table public.contacts (id uuid primary key);
create table public.staff_access (user_id uuid primary key, status text, role text, onboarding_status text);
create table private.preview_permissions (actor uuid, permission text, contact uuid);
create function private.staff_has_permission(uuid, text) returns boolean language sql stable as
  $$select exists(select from private.preview_permissions where actor = $1 and permission = $2)$$;
create function private.staff_can_access_contact(uuid, uuid) returns boolean language sql stable as
  $$select exists(select from private.preview_permissions where actor = $1 and contact = $2)$$;
create table public.program_product_plans (plan_code text primary key);
create table public.payment_merchant_routes (route_key text primary key);
insert into public.program_product_plans values
  ('holistic_foundations_monthly_flex'), ('holistic_foundations_3_month'), ('holistic_foundations_annual_established');
insert into public.payment_merchant_routes values
  ('CA_AUTHORIZE_NET'), ('US_AUTHORIZE_NET'), ('GB_PAYMENT_PROVIDER_PENDING');

CREATE TABLE public.program_plan_prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_code text NOT NULL REFERENCES public.program_product_plans(plan_code),
  market_code text NOT NULL CHECK (market_code IN ('CA','US','GB')),
  country_code text NOT NULL CHECK (country_code IN ('CA','US','GB')),
  currency text NOT NULL CHECK (currency IN ('CAD','USD','GBP')),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  merchant_route text NOT NULL REFERENCES public.payment_merchant_routes(route_key),
  checkout_state text NOT NULL CHECK (checkout_state IN ('held','configuration_pending','sandbox_ready','live_ready','disabled')),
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

INSERT INTO public.program_plan_prices(plan_code,market_code,country_code,currency,amount_cents,merchant_route,checkout_state,metadata)
SELECT p.plan_code,m.market_code,m.market_code,m.currency,p.amount,m.route_key,
       CASE WHEN m.market_code='GB' THEN 'configuration_pending' ELSE 'held' END,
       jsonb_build_object('payment_release','held','no_fx_conversion',true)
FROM (VALUES
 ('holistic_foundations_monthly_flex',10000),
 ('holistic_foundations_3_month',8900),
 ('holistic_foundations_annual_established',94800)
) AS p(plan_code,amount)
CROSS JOIN (VALUES
 ('CA','CAD','CA_AUTHORIZE_NET'),
 ('US','USD','US_AUTHORIZE_NET'),
 ('GB','GBP','GB_PAYMENT_PROVIDER_PENDING')
) AS m(market_code,currency,route_key);

create function private.can_manage_payment_contact(p_contact uuid,p_write boolean)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.staff_access s where s.user_id=(select auth.uid()) and s.status='active'
 and (s.role<>'coach' or s.onboarding_status='complete')
 and private.staff_has_permission(s.user_id,case when p_write then 'finance.manage' else 'finance.view' end)
 and private.staff_can_access_contact(s.user_id,p_contact));
$$;
