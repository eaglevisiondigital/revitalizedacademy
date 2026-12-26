-- Empty, private relations for the offline invoice proof. Run only in a new
-- PGlite database. No hosted configuration, customer records or credentials.
-- Only the columns needed by the issuer, its dependencies and proof reads
-- are included. The application roles have no direct table privileges.
CREATE SCHEMA private;
CREATE ROLE service_role NOLOGIN;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;

CREATE TABLE public.staff_access (
  user_id uuid PRIMARY KEY,
  fixture_session_sha256 text NOT NULL, fixture_created_at timestamptz NOT NULL DEFAULT now(),
  role text NOT NULL CHECK (role IN ('owner','admin','coach','financial','support')),
  status text NOT NULL CHECK (status IN ('active','inactive','suspended')),
  onboarding_status text NOT NULL CHECK (onboarding_status IN ('pending','complete','waived')),
  contact_scope text NOT NULL CHECK (contact_scope IN ('all','assigned','none'))
);
CREATE TABLE public.staff_role_permission_defaults (
  role text NOT NULL CHECK (role IN ('owner','admin','coach','financial','support')),
  permission_key text NOT NULL CHECK (btrim(permission_key) <> ''),
  allowed boolean NOT NULL,
  PRIMARY KEY (role, permission_key)
);
CREATE TABLE public.staff_role_permissions
  (LIKE public.staff_role_permission_defaults INCLUDING ALL);
CREATE TABLE public.staff_permission_overrides (
  user_id uuid REFERENCES public.staff_access(user_id),
  permission_key text CHECK (btrim(permission_key) <> ''),
  allowed boolean NOT NULL,
  PRIMARY KEY (user_id, permission_key)
);
CREATE TABLE public.contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name text, last_name text, email text, country text, state text,
  assigned_to uuid REFERENCES public.staff_access(user_id),
  record_kind text NOT NULL DEFAULT 'crm' CHECK (record_kind IN ('crm','staff','system')),
  sales_rep_name text, referral_source text, first_source text
);
CREATE TABLE public.client_coach_assignments (
  contact_id uuid REFERENCES public.contacts(id),
  coach_user_id uuid REFERENCES public.staff_access(user_id),
  status text NOT NULL CHECK (status IN ('active','inactive')),
  PRIMARY KEY (contact_id, coach_user_id)
);
CREATE TABLE public.follow_up_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  assigned_to uuid REFERENCES public.staff_access(user_id),
  status text NOT NULL CHECK (status IN ('open','completed','cancelled'))
);

CREATE TABLE public.program_product_plans (
  plan_code text PRIMARY KEY,
  program_code text NOT NULL,
  display_name text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 160),
  billing_cadence text NOT NULL CHECK (billing_cadence IN ('monthly','annual')),
  minimum_commitment_months integer NOT NULL CHECK (minimum_commitment_months BETWEEN 1 AND 120),
  coverage_months integer CHECK (coverage_months BETWEEN 1 AND 120),
  minimum_contract_amount_cents integer CHECK (minimum_contract_amount_cents > 0),
  eligibility_months integer NOT NULL DEFAULT 0 CHECK (eligibility_months BETWEEN 0 AND 120),
  post_commitment_behavior text NOT NULL CHECK (post_commitment_behavior IN ('continues_month_to_month','ends')),
  active boolean NOT NULL DEFAULT false,
  effective_from timestamptz NOT NULL DEFAULT now(),
  effective_until timestamptz CHECK (effective_until > effective_from),
  metadata jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(metadata) = 'object'),
  CHECK (billing_cadence = 'monthly' OR coverage_months IS NOT NULL)
);
CREATE TABLE public.payment_merchant_routes (
  route_key text PRIMARY KEY,
  payment_enabled boolean NOT NULL DEFAULT false,
  configuration_state text NOT NULL DEFAULT 'disabled'
    CHECK (configuration_state IN ('configuration_pending','credentials_required','sandbox_ready','live_ready','disabled'))
);
CREATE TABLE public.program_plan_prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_code text NOT NULL REFERENCES public.program_product_plans(plan_code),
  market_code text NOT NULL CHECK (market_code IN ('CA','US','GB')),
  country_code text NOT NULL CHECK (country_code = market_code),
  currency text NOT NULL CHECK (currency IN ('CAD','USD','GBP')),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  merchant_route text NOT NULL REFERENCES public.payment_merchant_routes(route_key),
  checkout_state text NOT NULL CHECK (checkout_state IN ('held','configuration_pending','sandbox_ready','live_ready','disabled')),
  active boolean NOT NULL DEFAULT true,
  metadata jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(metadata) = 'object'),
  UNIQUE (plan_code, market_code, currency)
);
CREATE TABLE public.program_plan_eligibility_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  plan_code text NOT NULL REFERENCES public.program_product_plans(plan_code),
  revoked_at timestamptz, expires_at timestamptz
);
CREATE TABLE public.agreement_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status text NOT NULL CHECK (status IN ('draft','published','retired')),
  audience text NOT NULL CHECK (audience IN ('client','staff')),
  document_type text NOT NULL,
  version text NOT NULL CHECK (btrim(version) <> ''),
  merge_schema jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(merge_schema) = 'object')
);
CREATE TABLE public.program_agreement_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_code text NOT NULL,
  plan_code text REFERENCES public.program_product_plans(plan_code),
  agreement_template_id uuid NOT NULL REFERENCES public.agreement_templates(id),
  billing_choice text NOT NULL,
  currency text,
  active boolean NOT NULL,
  required boolean NOT NULL,
  UNIQUE (program_code, plan_code, agreement_template_id, billing_choice, currency)
);
CREATE TABLE public.journey_enrollment_activations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  plan_code text NOT NULL REFERENCES public.program_product_plans(plan_code),
  plan_price_id uuid NOT NULL REFERENCES public.program_plan_prices(id),
  program_code text NOT NULL,
  market_code text NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents >= 0),
  currency text NOT NULL,
  billing_cadence text NOT NULL,
  agreement_status text NOT NULL DEFAULT 'not_sent'
    CHECK (agreement_status IN ('not_sent','sent','signed','waived','declined')),
  payment_status text NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending','authorized','paid','partially_paid','waived','failed','refunded','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.client_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  activation_id uuid UNIQUE REFERENCES public.journey_enrollment_activations(id),
  primary_contact_id uuid NOT NULL REFERENCES public.contacts(id),
  program_code text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','paused','completed','cancelled')),
  starts_at timestamptz, commitment_ends_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(metadata) = 'object')
);
CREATE TABLE public.client_access (
  contact_id uuid PRIMARY KEY REFERENCES public.contacts(id),
  membership_id uuid NOT NULL REFERENCES public.client_memberships(id),
  status text NOT NULL CHECK (status IN ('ready','invited','active','suspended','inactive'))
);

CREATE TABLE public.webinar_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_open boolean NOT NULL DEFAULT false,
  starts_at timestamptz NOT NULL,
  reservation_amount_cents integer NOT NULL CHECK (reservation_amount_cents >= 0)
);
CREATE TABLE private.payment_configuration (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false,
  provider_mode text NOT NULL CHECK (provider_mode IN ('sandbox','live')),
  webinar_event_id uuid REFERENCES public.webinar_events(id)
);
CREATE TABLE private.payment_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  activation_id uuid REFERENCES public.journey_enrollment_activations(id),
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  nonce uuid NOT NULL UNIQUE,
  product text NOT NULL CHECK (product IN ('webinar','program_plan','coaching','custom')),
  plan_code text REFERENCES public.program_product_plans(plan_code),
  plan_price_id uuid REFERENCES public.program_plan_prices(id),
  market_code text CHECK (market_code IN ('CA','US','GB')),
  minimum_commitment_months integer CHECK (minimum_commitment_months > 0),
  coverage_months integer CHECK (coverage_months > 0),
  minimum_contract_amount_cents integer CHECK (minimum_contract_amount_cents > 0),
  post_commitment_behavior text,
  description text NOT NULL CHECK (length(description) BETWEEN 1 AND 500),
  payer_name text NOT NULL, payer_email text NOT NULL,
  country text NOT NULL, currency text NOT NULL, merchant_route text NOT NULL,
  provider_mode text NOT NULL CHECK (provider_mode IN ('sandbox','live')),
  plan text NOT NULL CHECK (plan IN ('one_time','monthly','installments')),
  total_cents integer NOT NULL CHECK (total_cents > 0),
  webinar_event_id uuid REFERENCES public.webinar_events(id),
  created_by uuid NOT NULL REFERENCES public.staff_access(user_id),
  expires_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  sales_rep text, referral_source text, campaign_source text, internal_reference text,
  billing_interval_months smallint NOT NULL DEFAULT 1 CHECK (billing_interval_months BETWEEN 1 AND 120),
  initial_billing_months smallint NOT NULL DEFAULT 1 CHECK (initial_billing_months > 0),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','authorized','paid','settled','failed','voided','refunded','past_due','review')),
  CHECK (activation_id IS NULL OR product = 'program_plan'),
  CHECK ((product = 'program_plan' AND plan_code IS NOT NULL AND plan_price_id IS NOT NULL AND market_code IS NOT NULL)
      OR (product <> 'program_plan' AND plan_code IS NULL AND plan_price_id IS NULL)),
  CHECK ((country = 'CA' AND currency = 'CAD' AND merchant_route = 'CA_NMI')
      OR (country = 'US' AND currency = 'USD' AND merchant_route = 'US_NMI'))
);
CREATE TABLE private.payment_installments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES private.payment_requests(id),
  number integer NOT NULL CHECK (number > 0),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  due_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','processing','authorized','paid','settled','failed','voided','refunded','past_due','review')),
  UNIQUE (request_id, number)
);
CREATE TABLE private.payment_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  created_by uuid NOT NULL REFERENCES public.staff_access(user_id),
  nonce uuid NOT NULL,
  description text NOT NULL CHECK (length(description) BETWEEN 1 AND 500),
  total_cents integer NOT NULL CHECK (total_cents BETWEEN 1 AND 2000000000),
  country text NOT NULL, currency text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  payment_request_id uuid UNIQUE REFERENCES private.payment_requests(id),
  send_started_at timestamptz, send_claim_id uuid, send_claimed_at timestamptz, sent_at timestamptz,
  reconciled_entry_id uuid, reconciled_at timestamptz, paid_at timestamptz,
  UNIQUE (created_by, nonce),
  CHECK ((country = 'CA' AND currency = 'CAD') OR (country = 'US' AND currency = 'USD'))
);

-- Read by the ledger and reversal projections, or counted as side effects.
-- None of these tables is populated by draft creation.
CREATE TABLE private.nmi_payment_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_request_id uuid NOT NULL REFERENCES private.payment_requests(id),
  installment_id uuid NOT NULL REFERENCES private.payment_installments(id),
  original_attempt_id uuid REFERENCES private.nmi_payment_attempts(id),
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','review','failed','succeeded')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE private.nmi_payment_ledger (
  attempt_id uuid PRIMARY KEY REFERENCES private.nmi_payment_attempts(id),
  payment_request_id uuid NOT NULL REFERENCES private.payment_requests(id),
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  installment_id uuid NOT NULL REFERENCES private.payment_installments(id),
  currency text NOT NULL,
  provider_mode text NOT NULL CHECK (provider_mode IN ('sandbox','live')),
  signed_amount_cents integer NOT NULL
);
CREATE TABLE public.payment_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  payment_request_id uuid NOT NULL REFERENCES private.payment_requests(id),
  installment_id uuid NOT NULL REFERENCES private.payment_installments(id),
  currency text NOT NULL, provider_mode text NOT NULL, merchant_route text NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  transaction_type text NOT NULL CHECK (transaction_type IN ('payment','refund','reversal','adjustment','waiver')),
  status text NOT NULL CHECK (status IN ('recorded','reversed','voided'))
);
CREATE TABLE private.payment_receipt_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES private.payment_requests(id),
  transaction_id text NOT NULL,
  UNIQUE (request_id, transaction_id)
);

ALTER TABLE private.payment_configuration ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.payment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.payment_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.payment_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.nmi_payment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.nmi_payment_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.payment_receipt_outbox ENABLE ROW LEVEL SECURITY;
