-- Manual reviewed release. Never applied by a build. Installs no customer,
-- recurring authorization, scheduler credential or historical backfill.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $preflight$
BEGIN
  IF current_user<>'postgres' OR NOT EXISTS (
    SELECT FROM public.app_runtime_config WHERE config_key='client_onboarding' AND active
      AND config_value->>'origin'='https://revitalizedacademy.com'
  ) OR NOT EXISTS (SELECT FROM private.payment_configuration WHERE singleton AND enabled
      AND provider_mode='live')
    OR to_regclass('private.nmi_receipt_claims') IS NULL
    OR EXISTS (SELECT FROM unnest(ARRAY['anon','authenticated']) t(role_name)
       WHERE has_function_privilege(role_name,'public.nmi_payment_command(text,jsonb)','EXECUTE'))
  THEN RAISE EXCEPTION 'Verify production billing, restricted outcomes and signed receipt installation'; END IF;
END
$preflight$;

-- The staff-editable legacy subscription table cannot confer a mandate. Keep
-- the managed schedule private, independent of the enrollment renewal worker.
CREATE TABLE private.managed_cad_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  UNIQUE (id,cents),
  membership_id uuid NOT NULL UNIQUE REFERENCES public.client_memberships(id),
  agreement_id uuid NOT NULL UNIQUE REFERENCES public.client_agreements(id),
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  payer_id uuid NOT NULL REFERENCES auth.users(id),
  payer_email text NOT NULL,
  region text NOT NULL CHECK(region IN ('AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','SK','YT')),
  plan_code text NOT NULL, cents integer NOT NULL, months integer NOT NULL,
  CHECK ((plan_code,cents,months) IN (
    ('holistic_foundations_monthly_99',9900,1),('holistic_foundations_3_month',26700,3),
    ('holistic_foundations_6_month',47400,6),('holistic_foundations_annual',82800,12))),
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN
    ('pending','active','processing','past_due','paused','cancelled','review')),
  consent_at timestamptz, saved_method_consent_at timestamptz,
  cycle integer NOT NULL DEFAULT 1 CHECK(cycle>0),
  anchor_at timestamptz, due_at timestamptz,
  original_id uuid UNIQUE REFERENCES private.nmi_payment_attempts(id),
  vault_id text CHECK(vault_id ~ '^[A-Za-z0-9_-]{1,64}$' AND vault_id<>'0'),
  original_transaction text CHECK(original_transaction ~ '^[0-9]{1,40}$' AND original_transaction !~ '^0+$'),
  CHECK (state NOT IN ('active','paused','past_due') OR
    (consent_at IS NOT NULL AND saved_method_consent_at IS NOT NULL AND original_id IS NOT NULL
     AND anchor_at IS NOT NULL AND due_at IS NOT NULL AND cycle>1
     AND vault_id IS NOT NULL AND original_transaction IS NOT NULL))
);
CREATE UNIQUE INDEX managed_cad_one_open ON private.managed_cad_schedules(contact_id)
  WHERE state<>'cancelled';
CREATE INDEX managed_cad_due ON private.managed_cad_schedules(due_at,id) WHERE state='active';

-- One real invoice per cycle. A retry uses the same unpaid installment.
CREATE TABLE private.managed_cad_cycles (
  invoice_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  invoiced_at timestamptz NOT NULL DEFAULT now(),
  invoice_cents integer NOT NULL CHECK(invoice_cents IN (9900,26700,47400,82800)),
  currency text NOT NULL DEFAULT 'CAD' CHECK(currency='CAD'),
  schedule_id uuid NOT NULL,
  FOREIGN KEY (schedule_id,invoice_cents) REFERENCES private.managed_cad_schedules(id,cents),
  cycle integer NOT NULL CHECK(cycle>0),
  request_id uuid NOT NULL UNIQUE REFERENCES private.payment_requests(id) DEFERRABLE INITIALLY DEFERRED,
  due_at timestamptz NOT NULL,
  paid_attempt uuid UNIQUE REFERENCES private.nmi_payment_attempts(id),
  PRIMARY KEY(schedule_id,cycle)
);

-- Empty by design. Only an independently reviewed operator action can permit
-- one exact cycle. No API, worker, member, service or staff role can grant it.
CREATE TABLE private.managed_cad_permits (
  schedule_id uuid NOT NULL,
  FOREIGN KEY (schedule_id,cents) REFERENCES private.managed_cad_schedules(id,cents),
  cycle integer NOT NULL CHECK(cycle>0),
  action text NOT NULL CHECK(action IN ('start','due','retry')),
  CHECK((action='start')=(cycle=1)),
  cents integer NOT NULL CHECK(cents IN (9900,26700,47400,82800)),
  prior_decline uuid UNIQUE REFERENCES private.nmi_payment_attempts(id),
  CHECK((action='retry')=(prior_decline IS NOT NULL)),
  approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  CHECK(expires_at>approved_at AND expires_at<=approved_at+interval '15 minutes'),
  attempt_id uuid UNIQUE REFERENCES private.nmi_payment_attempts(id),
  query_transaction text CHECK(query_transaction ~ '^[0-9]{1,40}$' AND query_transaction !~ '^0+$'),
  PRIMARY KEY(schedule_id,cycle,action)
);
ALTER TABLE private.managed_cad_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.managed_cad_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.managed_cad_permits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.managed_cad_schedules,private.managed_cad_cycles,private.managed_cad_permits
  FROM PUBLIC,anon,authenticated,service_role;

-- Re-read the signed membership on each claim. A client, a staff identity,
-- a waived contract or a price alone cannot stand in for its confirmed payer.
CREATE FUNCTION private.managed_cad_terms(p_member uuid,p_agreement uuid)
RETURNS TABLE(contact_id uuid,payer_id uuid,payer_email text,region text,plan_code text,cents integer,months integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $terms$
  SELECT c.id,u.id,lower(c.email),private.coaching_province(c.state),b.plan_key,b.amount_cents,b.interval_count
  FROM public.client_memberships m
  JOIN public.contacts c ON c.id=m.primary_contact_id
  JOIN public.client_access ca ON ca.contact_id=c.id AND ca.membership_id=m.id
    AND ca.status='active' AND NOT ca.needs_onboarding_claim
  JOIN auth.users u ON u.id=ca.user_id AND u.email_confirmed_at IS NOT NULL AND lower(u.email)=lower(c.email)
    AND coalesce(to_jsonb(u)->>'is_anonymous','false')='false'
  JOIN public.client_agreements a ON a.id=p_agreement AND a.membership_id=m.id AND a.contact_id=c.id
    AND a.rendered_content_hash=encode(sha256(convert_to(a.rendered_content_text,'UTF8')),'hex')
    AND a.status='signed' AND a.signed_at IS NOT NULL AND private.agreement_signatures_satisfied(a)
  JOIN public.agreement_templates t ON t.id=a.agreement_template_id AND t.document_type='client_contract'
    AND t.status='published' AND t.requires_signature
  JOIN public.agreement_acceptances sig ON sig.client_agreement_id=a.id AND sig.contact_id=c.id
    AND sig.signed_by_user_id=u.id AND sig.signer_role='primary_client' AND sig.accepted_terms
    AND sig.content_hash=a.rendered_content_hash AND sig.signed_at IS NOT NULL
  JOIN public.billing_plans b ON b.program_code=m.program_code AND b.plan_key=m.plan_code AND b.active
    AND b.amount_cents=m.amount_cents AND b.currency='CAD' AND b.billing_interval='monthly'
  JOIN public.program_plan_prices pp ON pp.id=m.plan_price_id AND pp.plan_code=b.plan_key AND pp.active
    AND pp.country_code='CA' AND pp.market_code='CA' AND pp.currency='CAD' AND pp.amount_cents=b.amount_cents
    AND pp.metadata->'nmi_billing_interval_months'=to_jsonb(b.interval_count)
    AND pp.checkout_state='live_ready' AND pp.effective_from<=now() AND (pp.effective_until IS NULL OR pp.effective_until>now())
  JOIN public.program_product_plans plan ON plan.plan_code=b.plan_key AND plan.program_code=m.program_code
    AND plan.active AND plan.billing_cadence='monthly' AND plan.minimum_commitment_months=m.commitment_months
    AND plan.minimum_contract_amount_cents=m.minimum_contract_amount_cents
    AND plan.metadata->'enrollment_offer'->'billing_interval_months'=to_jsonb(b.interval_count)
    AND plan.metadata->'enrollment_offer'->'billing_amount_cents'=to_jsonb(b.amount_cents)
  JOIN public.program_agreement_requirements ar ON ar.agreement_template_id=t.id AND ar.plan_code=b.plan_key
    AND private.agreement_requirement_matches_price(ar,pp.id)
    AND ar.required AND ar.active AND ar.program_code=m.program_code AND ar.billing_choice='monthly'
    AND (ar.currency IS NULL OR ar.currency='CAD')
  WHERE m.id=p_member AND m.status='active' AND m.program_code='holistic-foundations'
    AND m.currency='CAD' AND m.commitment_months=b.commitment_months AND m.plan_code IS NOT NULL
    AND m.minimum_contract_amount_cents=b.amount_cents*b.commitment_months/b.interval_count
    AND (b.amount_cents,b.interval_count,b.commitment_months) IN ((9900,1,3),(26700,3,3),(47400,6,6),(82800,12,12))
    AND private.normalized_contact_market(c.country)='CA' AND private.coaching_province(c.state)<>'QC'
    AND lower(c.email) ~ '^[^[:space:],;<>@]+@[^[:space:],;<>@]+[.][^[:space:],;<>@]+$'
    AND NOT EXISTS (SELECT FROM public.staff_access WHERE user_id=u.id)
    AND NOT EXISTS (SELECT FROM public.membership_subscriptions WHERE membership_id=m.id)
    AND NOT EXISTS (SELECT FROM private.coaching_memberships WHERE contact_id=c.id AND status<>'cancelled')
    AND NOT EXISTS (SELECT FROM private.payment_requests WHERE contact_id=c.id AND product='program_plan'
      AND plan='monthly' AND status NOT IN ('voided','refunded') AND recurring_state<>'cancelled')
$terms$;

-- Serialize competing routes. A staff-supplied freeform reference cannot
-- create a managed receipt, nor can a second enrollment collect in parallel.
CREATE FUNCTION private.managed_cad_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $guard$
BEGIN
  IF NEW.internal_reference LIKE 'managed-cad:%' THEN
    IF NOT EXISTS (
      SELECT FROM private.managed_cad_cycles c JOIN private.managed_cad_schedules s ON s.id=c.schedule_id
       WHERE c.request_id=NEW.id AND NEW.internal_reference='managed-cad:'||s.id||':'||c.cycle
        AND NEW.contact_id=s.contact_id AND NEW.product='coaching' AND NEW.plan='one_time'
        AND NEW.currency=c.currency AND NEW.total_cents=c.invoice_cents AND NEW.total_cents=s.cents AND NEW.provider_mode='live'
        AND NEW.payer_email=s.payer_email AND NEW.consent_at=s.consent_at
        AND NEW.consent_version='payments-v1' AND NEW.expires_at<=now()
    ) THEN RAISE EXCEPTION 'invalid_managed_request'; END IF;
  END IF;
  IF NEW.product='program_plan' AND NEW.plan='monthly' AND NEW.provider_mode='live' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.contact_id::text,14593));
    IF EXISTS (SELECT FROM private.managed_cad_schedules WHERE contact_id=NEW.contact_id AND state<>'cancelled')
      THEN RAISE EXCEPTION 'subscription_managed'; END IF;
  END IF;
  RETURN NEW;
END
$guard$;
CREATE TRIGGER managed_cad_guard BEFORE INSERT OR UPDATE OF internal_reference ON private.payment_requests
  FOR EACH ROW EXECUTE FUNCTION private.managed_cad_guard();

CREATE FUNCTION private.managed_cad_guard_coaching() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $guard$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.contact_id::text,14593));
  IF EXISTS (SELECT FROM private.managed_cad_schedules WHERE contact_id=NEW.contact_id AND state<>'cancelled')
    THEN RAISE EXCEPTION 'subscription_managed'; END IF;
  RETURN NEW;
END
$guard$;
CREATE TRIGGER managed_cad_guard_coaching BEFORE INSERT ON private.coaching_memberships
  FOR EACH ROW WHEN (NEW.provider_mode='live') EXECUTE FUNCTION private.managed_cad_guard_coaching();

CREATE FUNCTION private.managed_cad_posted(p_attempt uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $posted$
  SELECT EXISTS (
    SELECT FROM private.managed_cad_permits p JOIN private.managed_cad_schedules s ON s.id=p.schedule_id
    JOIN private.managed_cad_cycles c ON c.schedule_id=s.id AND c.cycle=p.cycle
    JOIN private.nmi_payment_attempts a ON a.id=p.attempt_id AND a.payment_request_id=c.request_id
      AND c.invoice_cents=s.cents AND p.cents=s.cents AND a.contact_id=s.contact_id AND a.currency='CAD' AND a.provider_mode='live' AND a.status='succeeded'
      AND a.amount_cents=s.cents AND a.purpose='sale' AND a.provider_transaction_id=p.query_transaction
    JOIN private.nmi_payment_ledger l ON l.attempt_id=a.id AND l.status='succeeded' AND l.currency='CAD'
      AND l.provider_mode='live' AND l.purpose='sale' AND l.signed_amount_cents=s.cents
      AND l.contact_id=s.contact_id AND l.payment_request_id=c.request_id AND l.installment_id=a.installment_id
      AND l.provider_transaction_id=a.provider_transaction_id
    JOIN private.nmi_webhook_inbox w ON w.attempt_id=a.id AND w.operation='sale' AND w.outcome='paid'
      AND w.provider_mode='live' AND w.failure_code IS NULL AND w.reference=a.reference AND w.currency='CAD'
      AND w.amount_cents=s.cents AND w.provider_transaction_id=a.provider_transaction_id
    WHERE a.id=p_attempt AND NOT EXISTS (SELECT FROM private.nmi_payment_attempts r
      WHERE r.original_attempt_id=a.id AND r.status<>'failed')
  )
$posted$;

CREATE FUNCTION private.managed_cad_advance(p_attempt uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $advance$
DECLARE
  s private.managed_cad_schedules;
  paid timestamptz;
  next_due timestamptz;
BEGIN
  SELECT m.* INTO s FROM private.managed_cad_schedules m JOIN private.managed_cad_permits p
    ON p.schedule_id=m.id AND p.cycle=m.cycle WHERE p.attempt_id=p_attempt AND m.state='processing'
    FOR UPDATE OF m;
  IF NOT FOUND OR NOT private.managed_cad_posted(p_attempt) THEN RETURN; END IF;
  SELECT occurred_at INTO STRICT paid FROM private.nmi_payment_attempts WHERE id=p_attempt;
  IF paid IS NULL OR s.vault_id IS NULL OR s.original_transaction IS NULL THEN RETURN; END IF;
  -- Always calculate from the original day. January 31 renews February 28/29
  -- and then March 31. Never charge missed months in a catch-up loop.
  next_due:=coalesce(s.anchor_at,paid)+make_interval(months=>s.months*s.cycle);
  UPDATE private.managed_cad_cycles SET paid_attempt=p_attempt WHERE schedule_id=s.id AND cycle=s.cycle;
  UPDATE private.managed_cad_schedules SET cycle=cycle+1, anchor_at=coalesce(anchor_at,paid),
    state=CASE WHEN next_due<=now() THEN 'review' ELSE 'active' END,due_at=next_due
    WHERE id=s.id;
END
$advance$;

CREATE FUNCTION private.managed_cad_webhook() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $hook$
BEGIN
  PERFORM private.managed_cad_advance(NEW.attempt_id);
  RETURN NULL;
END
$hook$;
CREATE TRIGGER managed_cad_webhook AFTER UPDATE OF attempt_id ON private.nmi_webhook_inbox
  FOR EACH ROW WHEN (NEW.provider_mode='live' AND NEW.operation='sale' AND NEW.outcome='paid'
    AND OLD.attempt_id IS NULL AND NEW.attempt_id IS NOT NULL) EXECUTE FUNCTION private.managed_cad_webhook();

-- A managed sale is a normal NMI sale tied to one invoice. The vault remains
-- private to this mandate and is never copied to the generic checkout command.
CREATE FUNCTION private.managed_cad_outcome(d jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $result$
DECLARE
  a private.nmi_payment_attempts;
  p private.managed_cad_permits;
  s private.managed_cad_schedules;
BEGIN
  SELECT * INTO STRICT a FROM private.nmi_payment_attempts WHERE reference=d->>'reference' FOR UPDATE;
  SELECT * INTO STRICT p FROM private.managed_cad_permits WHERE attempt_id=a.id FOR UPDATE;
  SELECT * INTO STRICT s FROM private.managed_cad_schedules WHERE id=p.schedule_id FOR UPDATE;
  IF a.provider_mode<>'live' OR a.currency<>'CAD' OR a.amount_cents<>s.cents OR a.purpose<>'sale'
    OR s.cycle<>p.cycle OR s.state<>'processing' OR p.query_transaction IS NOT NULL
    OR d->>'status' IS NULL OR d->>'status' NOT IN ('paid','failed','review')
    OR NOT EXISTS(SELECT FROM private.managed_cad_cycles WHERE schedule_id=s.id AND cycle=s.cycle
                  AND request_id=a.payment_request_id)
    THEN RAISE EXCEPTION 'payment_processing'; END IF;
  IF d->>'status'='paid' THEN
    IF d->'query_verified' IS DISTINCT FROM 'true'::jsonb
      OR d->>'provider_transaction_id' IS NULL OR d->>'provider_transaction_id'=s.original_transaction
      OR ((p.action='start') IS DISTINCT FROM (d->>'vault_id' IS NOT NULL))
      THEN RAISE EXCEPTION 'transaction_mismatch'; END IF;
    UPDATE private.managed_cad_permits SET query_transaction=d->>'provider_transaction_id' WHERE attempt_id=a.id;
    IF p.action='start' THEN
      UPDATE private.managed_cad_schedules SET vault_id=d->>'vault_id',original_id=a.id,
        original_transaction=d->>'provider_transaction_id' WHERE id=s.id;
    END IF;
  ELSE
    UPDATE private.managed_cad_schedules SET state=CASE
      WHEN p.action='due' AND d->>'status'='failed' AND d->>'failure_code' IN ('nmi_200','nmi_201','nmi_202')
      THEN 'past_due' ELSE 'review' END WHERE id=s.id;
  END IF;
  a:=private.nmi_apply_outcome(a,d-'vault_id'-'query_verified');
  PERFORM private.managed_cad_advance(a.id);
  RETURN jsonb_build_object('status',a.status);
END
$result$;

CREATE FUNCTION public.managed_cad_command(p_action text,p_data jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $command$
DECLARE
  s private.managed_cad_schedules;
  permit private.managed_cad_permits;
  a private.nmi_payment_attempts;
  actor uuid:=(p_data->>'actor_id')::uuid;
  member uuid:=(p_data->>'membership_id')::uuid;
  agreement uuid:=(p_data->>'agreement_id')::uuid;
  contact uuid;
  req uuid;
  inst uuid;
  terms record;
  cad_verified boolean;
  label text;
BEGIN
  IF p_action IS NULL OR p_action NOT IN ('assign','summary','start','due','retry','pause','resume','cancel','outcome')
    OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'invalid_action'; END IF;
  IF p_action='outcome' THEN RETURN private.managed_cad_outcome(p_data); END IF;
  -- Saving a pending schedule never grants consent. A positive currency
  -- verification remains mandatory for each start, due, retry and resume.
  SELECT canadian_currency_verified INTO cad_verified
    FROM private.payment_configuration WHERE singleton AND enabled AND provider_mode='live';
  IF NOT FOUND OR NOT EXISTS(SELECT FROM public.app_runtime_config WHERE config_key='client_onboarding' AND active
       AND config_value->>'origin'='https://revitalizedacademy.com')
    OR (cad_verified IS NOT TRUE AND p_action NOT IN ('assign','summary','pause','cancel'))
    THEN RAISE EXCEPTION 'payments_unavailable'; END IF;
  IF p_action='assign' THEN
    SELECT primary_contact_id INTO STRICT contact FROM public.client_memberships WHERE id=member;
    PERFORM pg_advisory_xact_lock(hashtextextended(contact::text,14593));
    s.contact_id:=contact;
  ELSIF p_action='due' THEN
    IF p_data<>'{}'::jsonb THEN RAISE EXCEPTION 'invalid_action'; END IF;
    SELECT m.* INTO s FROM private.managed_cad_schedules m JOIN private.managed_cad_permits p
      ON p.schedule_id=m.id AND p.cycle=m.cycle AND p.cents=m.cents AND p.action='due'
      WHERE m.state='active' AND m.due_at<=now() AND p.approved_at<=clock_timestamp()
      AND p.expires_at>clock_timestamp() AND p.attempt_id IS NULL
      ORDER BY m.due_at,m.id LIMIT 1 FOR UPDATE OF m SKIP LOCKED;
    IF NOT FOUND THEN RETURN NULL; END IF;
  ELSIF p_action='summary' AND NOT p_data?'schedule_id' THEN
    -- Only a single open schedule owned by this verified payer can be discovered.
    SELECT * INTO STRICT s FROM private.managed_cad_schedules
      WHERE payer_id=actor AND payer_email=p_data->>'actor_email' AND state<>'cancelled';
  ELSE
    SELECT * INTO STRICT s FROM private.managed_cad_schedules WHERE id=(p_data->>'schedule_id')::uuid FOR UPDATE;
  END IF;

  IF p_action IN ('assign','retry','pause','resume') THEN
    IF NOT EXISTS (SELECT FROM public.staff_access st JOIN auth.users u ON u.id=st.user_id
        WHERE st.user_id=actor AND st.status='active' AND st.onboarding_status='complete'
        AND u.email_confirmed_at IS NOT NULL AND lower(u.email)=p_data->>'actor_email'
        AND private.staff_action_allowed(actor,'finance.manage',s.contact_id))
      THEN RAISE EXCEPTION 'verified_sign_in_required' USING ERRCODE='42501'; END IF;
  ELSIF p_action<>'due' AND (actor IS DISTINCT FROM s.payer_id OR s.payer_email IS DISTINCT FROM p_data->>'actor_email'
    OR NOT EXISTS(SELECT FROM auth.users WHERE id=actor AND email_confirmed_at IS NOT NULL AND lower(email)=s.payer_email))
    THEN RAISE EXCEPTION 'verified_sign_in_required' USING ERRCODE='42501'; END IF;

  IF p_action='assign' THEN
    -- Staff scope is checked before reading signed terms. A lost response
    -- can be retried by the same staff member without replacing any record.
    SELECT * INTO STRICT terms FROM private.managed_cad_terms(member,agreement);
    IF terms.contact_id IS DISTINCT FROM contact THEN RAISE EXCEPTION 'plan_not_available'; END IF;
    SELECT * INTO s FROM private.managed_cad_schedules WHERE membership_id=member FOR UPDATE;
    IF FOUND THEN
      IF s.state<>'pending' OR (s.agreement_id,s.created_by,s.contact_id,s.payer_id,s.payer_email,
           s.region,s.plan_code,s.cents,s.months) IS DISTINCT FROM
           (agreement,actor,contact,terms.payer_id,terms.payer_email,terms.region,terms.plan_code,terms.cents,terms.months)
        THEN RAISE EXCEPTION 'subscription_managed'; END IF;
    ELSE
      INSERT INTO private.managed_cad_schedules(membership_id,agreement_id,contact_id,payer_id,payer_email,
        region,plan_code,cents,months,created_by)
      VALUES(member,agreement,contact,terms.payer_id,terms.payer_email,terms.region,
        terms.plan_code,terms.cents,terms.months,actor) RETURNING * INTO s;
    END IF;
  ELSIF p_action IN ('pause','resume','cancel') THEN
    IF s.state='processing' OR (p_action='pause' AND s.state<>'active')
      OR (p_action='resume' AND s.state<>'paused') THEN RAISE EXCEPTION 'payment_processing'; END IF;
    UPDATE private.managed_cad_schedules SET
      state=CASE p_action WHEN 'cancel' THEN 'cancelled' WHEN 'pause' THEN 'paused' ELSE 'active' END,
      vault_id=CASE WHEN p_action<>'cancel' THEN vault_id END,
      due_at=CASE WHEN p_action<>'cancel' THEN due_at END
      WHERE id=s.id RETURNING * INTO s;
  END IF;
  IF p_action IN ('summary','assign','cancel','pause','resume') THEN
    RETURN jsonb_build_object('schedule_id',s.id,'state',s.state,'cycle',s.cycle,'due_at',s.due_at,
        'amount_cents',s.cents,'currency','CAD','months',s.months,'plan_code',s.plan_code,
        'projected_renewal',CASE WHEN s.state='pending' THEN now()+make_interval(months=>s.months) END,
        'can_start',cad_verified IS TRUE AND p_action='summary' AND s.state='pending' AND EXISTS (
            SELECT FROM private.managed_cad_permits p WHERE p.schedule_id=s.id AND p.cycle=1 AND p.action='start'
            AND p.cents=s.cents AND p.attempt_id IS NULL AND p.approved_at<=clock_timestamp()
            AND p.expires_at>clock_timestamp()));
  END IF;

  IF NOT EXISTS(SELECT FROM private.managed_cad_terms(s.membership_id,s.agreement_id) t
      WHERE (t.contact_id,t.payer_id,t.payer_email,t.region,t.plan_code,t.cents,t.months)=
            (s.contact_id,s.payer_id,s.payer_email,s.region,s.plan_code,s.cents,s.months))
    THEN RAISE EXCEPTION 'plan_not_available'; END IF;
  SELECT * INTO permit FROM private.managed_cad_permits WHERE schedule_id=s.id AND action=p_action
    AND cycle=s.cycle AND cents=s.cents AND attempt_id IS NULL AND approved_at<=clock_timestamp()
    AND expires_at>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'nothing_due'; END IF;
  IF p_action='start' THEN
    IF s.state<>'pending' OR s.cycle<>1 OR p_data->'consent' IS DISTINCT FROM 'true'::jsonb
      OR p_data->'saved_method_consent' IS DISTINCT FROM 'true'::jsonb
      OR p_data->>'plan_code' IS DISTINCT FROM s.plan_code
      OR p_data->'amount_cents' IS DISTINCT FROM to_jsonb(s.cents) OR p_data->'months' IS DISTINCT FROM to_jsonb(s.months)
      THEN RAISE EXCEPTION 'consent_required'; END IF;
    UPDATE private.managed_cad_schedules SET consent_at=now(),saved_method_consent_at=now(),due_at=now()
      WHERE id=s.id RETURNING * INTO s;
  ELSE
    IF s.state<>(CASE WHEN p_action='retry' THEN 'past_due' ELSE 'active' END) OR s.cycle<2
      OR s.due_at IS NULL OR s.due_at>now()
      OR s.due_at<>s.anchor_at+make_interval(months=>s.months*(s.cycle-1))
      OR s.consent_at IS NULL OR s.saved_method_consent_at IS NULL
      OR NOT private.managed_cad_posted(s.original_id)
      OR NOT EXISTS (SELECT FROM private.nmi_payment_attempts orig
                    JOIN private.managed_cad_cycles first_cycle ON first_cycle.paid_attempt=orig.id
                    WHERE orig.id=s.original_id AND orig.provider_transaction_id=s.original_transaction
                      AND first_cycle.schedule_id=s.id AND first_cycle.cycle=1)
      OR (SELECT count(*) FROM private.managed_cad_cycles c WHERE c.schedule_id=s.id AND c.cycle<s.cycle
          AND private.managed_cad_posted(c.paid_attempt))<>s.cycle-1
      THEN RAISE EXCEPTION 'nothing_due'; END IF;
  END IF;

  IF p_action='retry' THEN
    SELECT c.request_id,prev.installment_id INTO req,inst FROM private.managed_cad_cycles c
      JOIN private.nmi_payment_attempts prev ON prev.payment_request_id=c.request_id
      JOIN private.managed_cad_permits p ON p.attempt_id=prev.id AND p.action='due'
      JOIN private.payment_installments i ON i.id=prev.installment_id AND i.request_id=c.request_id
      WHERE c.schedule_id=s.id AND c.cycle=s.cycle AND c.paid_attempt IS NULL AND prev.id=permit.prior_decline
       AND prev.id=(p_data->>'prior_decline')::uuid AND prev.status='failed' AND prev.purpose='sale' AND i.status='failed'
       AND prev.failure_code IN ('nmi_200','nmi_201','nmi_202') AND prev.amount_cents=s.cents
       AND NOT EXISTS(SELECT FROM private.nmi_payment_attempts other
           WHERE other.payment_request_id=c.request_id AND other.id<>prev.id);
    IF NOT FOUND THEN RAISE EXCEPTION 'nothing_due'; END IF;
  ELSE
    req:=gen_random_uuid();
    label:='Holistic Foundations · '||s.months||CASE WHEN s.months=1 THEN ' month' ELSE ' months' END
        ||CASE WHEN s.cycle=1 THEN ' · Initial payment' ELSE ' · Renewal' END;
    INSERT INTO private.managed_cad_cycles(schedule_id,cycle,request_id,due_at,invoice_cents) VALUES(s.id,s.cycle,req,s.due_at,s.cents);
    -- One non-reusable invoice request per collection. Never issue a generic
    -- payment link or enlist this schedule in the separate enrollment worker.
    INSERT INTO private.payment_requests(id,contact_id,token_hash,nonce,product,description,payer_name,
      payer_email,country,currency,merchant_route,provider_mode,plan,total_cents,created_by,expires_at,
      consent_at,consent_version,internal_reference)
    SELECT req,s.contact_id,encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex'),gen_random_uuid(),
      'coaching',label,concat_ws(' ',first_name,last_name),s.payer_email,'CA','CAD','CA_NMI','live',
      'one_time',s.cents,s.created_by,now(),s.consent_at,'payments-v1','managed-cad:'||s.id||':'||s.cycle
      FROM public.contacts WHERE id=s.contact_id;
    INSERT INTO private.payment_installments(request_id,number,amount_cents,due_at)
      VALUES(req,1,s.cents,s.due_at) RETURNING id INTO inst;
  END IF;
  a:=private.nmi_claim_attempt(s.contact_id,req,inst,NULL,'sale','live','CAD',s.cents);
  IF NOT EXISTS(SELECT FROM private.nmi_receipt_claims WHERE attempt_id=a.id)
    THEN RAISE EXCEPTION 'payments_unavailable'; END IF;
  UPDATE private.payment_installments SET status='processing' WHERE id=inst;
  UPDATE private.managed_cad_schedules SET state='processing' WHERE id=s.id;
  UPDATE private.managed_cad_permits SET attempt_id=a.id WHERE schedule_id=s.id AND cycle=s.cycle
    AND action=p_action AND attempt_id IS NULL AND expires_at>clock_timestamp();
  IF NOT FOUND THEN RAISE EXCEPTION 'nothing_due'; END IF;
  RETURN jsonb_build_object('schedule_id',s.id,'cycle',s.cycle,'plan_code',s.plan_code,
    'amount_cents',s.cents,'months',s.months,'payer_email',s.payer_email,'region',s.region,
    'action',p_action,'expires_at',permit.expires_at,'attempt',to_jsonb(a),'vault_id',s.vault_id,
    'initial_transaction_id',s.original_transaction);
END
$command$;
REVOKE ALL ON FUNCTION private.managed_cad_terms(uuid,uuid),private.managed_cad_guard(),private.managed_cad_guard_coaching(),
  private.managed_cad_posted(uuid),private.managed_cad_advance(uuid),private.managed_cad_webhook(),
  private.managed_cad_outcome(jsonb),public.managed_cad_command(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.managed_cad_command(text,jsonb) TO service_role;
COMMIT;
