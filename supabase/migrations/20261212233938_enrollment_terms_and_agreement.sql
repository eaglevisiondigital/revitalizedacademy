BEGIN;
SET LOCAL lock_timeout = '5s';

-- The recovered migration history lacks the deployed trial/complimentary
-- release. Only the known, older sync needs the plan-specific replacement.
-- Validate both trigger bindings before touching either path. Never infer
-- that an unfamiliar installation is safe to overwrite.
DO $review$
DECLARE
  sync_hash text := encode(sha256(convert_to(pg_get_functiondef(
    'private.sync_client_agreement_to_activation()'::regprocedure),'UTF8')),'hex');
  recovered boolean := sync_hash='646c120c0795eead08e808b62ad6955c7bf84b25325ccdb31ffb275791391a37';
BEGIN
  IF (SELECT count(*) FROM pg_trigger
      WHERE tgrelid='public.client_agreements'::regclass AND tgenabled='O'
        AND pg_get_triggerdef(oid) IN (
          'CREATE TRIGGER sync_client_agreement_to_activation_trigger AFTER INSERT OR UPDATE OF status ON public.client_agreements FOR EACH ROW EXECUTE FUNCTION private.sync_client_agreement_to_activation()',
          'CREATE TRIGGER queue_primary_client_agreement_email_trigger AFTER INSERT OR UPDATE OF status, sent_at ON public.client_agreements FOR EACH ROW EXECUTE FUNCTION private.queue_primary_client_agreement_email()'
        )) <> 2 THEN
    RAISE EXCEPTION 'Review changed agreement trigger bindings before installing enrollment corrections';
  END IF;

  IF recovered AND to_regclass('private.complimentary_agreement_offers') IS NULL
     AND to_regprocedure('private.full_member_trial_cutover(uuid)') IS NULL
     AND to_regprocedure('private.agreement_requirement_matches_price(public.program_agreement_requirements,uuid)') IS NULL
  THEN
    CREATE FUNCTION private.enrollment_has_grant(a public.journey_enrollment_activations)
      RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$ SELECT false $$;
    CREATE FUNCTION private.enrollment_portal_offer(g public.client_agreements)
      RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$ SELECT false $$;
    CREATE FUNCTION private.enrollment_price_matches(r public.program_agreement_requirements,
        a public.journey_enrollment_activations, prior jsonb)
      RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
        SELECT (to_jsonb(r)->>'billing_interval_months') IS NOT DISTINCT FROM (prior->>'offer_billing_interval_months')
      $$;
  ELSIF sync_hash='5e4148550deeb2f5219e62551fdf2316784316ad77fa591a09b287936adb7db5'
    AND to_regclass('private.complimentary_agreement_offers') IS NOT NULL
    AND NOT EXISTS (
      SELECT FROM (VALUES
        ('private.agreement_requirement_matches_price(public.program_agreement_requirements,uuid)', 'd90fa934f080819912ca042c1088faa2381ccf87b4928bcf9765f3c9063d8cca'),
        ('private.enrollment_gates_complete(public.journey_enrollment_activations)', 'd0c8ded744e596be514bcc7294ae669574308e3055f39f00ccff728bde07ae93'),
        ('private.full_member_trial_cutover(uuid)', '0ae53c0abe6b2ccc028df6593c1a2b5ee9e0505ed1287f5c3be5b0b9932b7213'),
        ('private.queue_primary_client_agreement_email()', '945c07de1c3305dbed50f14acd2fb8fb5405de229c65bb3f209bc14420d82de8'),
        ('private.client_onboarding_context()', 'b6fae9ac9cb8340cba1d54c090053cf6189316cf94f8f66c72a30ca0a3796f48'),
        ('private.complimentary_agreement_available_to_signer(public.client_agreements)', 'd64c7d38ad434bf88d7fdafbdaa88405a6ea180785745bf9aab2f0cdcfe46b23'),
        ('private.complimentary_agreement_matches_offer(public.client_agreements)', '770b327d5405a9108f67c501df396f9c3ea5372b0183c050fa943ad7c5e582a6')
      ) expected(signature,hash)
      LEFT JOIN pg_proc p ON p.oid=to_regprocedure(expected.signature)
      WHERE encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') IS DISTINCT FROM expected.hash)
  THEN
    -- Never turn a managed offer into a paid enrollment, even after expiry.
    CREATE FUNCTION private.enrollment_has_grant(a public.journey_enrollment_activations)
      RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
        SELECT private.complimentary_enrollment_grant_is_valid(a) OR EXISTS (
          SELECT FROM private.complimentary_agreement_offers o WHERE o.activation_id=a.id)
      $$;
    -- The full trial switches memberships only after signing. Its own checks
    -- verify the previous membership, grant, offer, recipient and document.
    -- Do not call available_to_signer here. It calls agreement_signer_role.
    CREATE FUNCTION private.enrollment_portal_offer(g public.client_agreements)
      RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
        SELECT EXISTS (SELECT FROM private.complimentary_agreement_offers o
          WHERE o.agreement_id=g.id AND o.recipient_user_id=auth.uid())
          AND private.complimentary_agreement_matches_offer(g)
      $$;
    CREATE FUNCTION private.enrollment_price_matches(r public.program_agreement_requirements,
        a public.journey_enrollment_activations, prior jsonb)
      RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
        SELECT private.agreement_requirement_matches_price(r,a.plan_price_id)
      $$;
  ELSE
    RAISE EXCEPTION 'Unreviewed agreement installation. Stop and compare the installed functions';
  END IF;
END $review$;
REVOKE ALL ON FUNCTION private.enrollment_has_grant(public.journey_enrollment_activations),
  private.enrollment_portal_offer(public.client_agreements),
  private.enrollment_price_matches(public.program_agreement_requirements,public.journey_enrollment_activations,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;

-- A link is not a payment. Serialize with checkout (which also locks the
-- request), retain financial history, and never detach an in-flight charge.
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
    private.enrollment_has_grant(a)
    OR a.provider_payment_id IS NOT NULL OR a.provider_subscription_id IS NOT NULL OR a.payment_waived_at IS NOT NULL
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

-- Signatures take the same activation -> agreement lock order. Clear the
-- obsolete personalized draft rather than carrying its approval to new terms.
-- Preserve the contact's audit history and unrelated journey links.
CREATE FUNCTION private.withdraw_unsigned_terms(a public.journey_enrollment_activations)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE g public.client_agreements%rowtype;
BEGIN
  PERFORM 1 FROM public.client_agreements WHERE activation_id=a.id ORDER BY id FOR UPDATE;
  IF private.enrollment_terms_locked(a) THEN
    RAISE EXCEPTION 'Signed or activated enrollment terms are locked. Review the existing agreement and payment.'
      USING ERRCODE='22023';
  END IF;
  PERFORM private.retire_unpaid_enrollment_links(a.id);
  -- Old staff-entered labels alone are neither a verified charge nor a
  -- receipt with an amount. Retain their evidence and require explicit
  -- recording of the actual money received on the corrected program.
  IF a.payment_status IN ('paid','partially_paid') AND private.external_enrollment_terms(a) IS NULL THEN
    INSERT INTO public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
    VALUES(a.contact_id,'enrollment_payment_review','Confirm the external payment amount on the corrected plan',auth.uid(),
      jsonb_build_object('activation_id',a.id,'previous_status',a.payment_status,'previous_date',a.paid_at,
        'previous_method',a.payment_completion_method,'reference',a.payment_reference));
    UPDATE public.journey_enrollment_activations SET payment_status='pending',paid_at=NULL,payment_completion_method=NULL
      WHERE id=a.id;
  END IF;
  FOR g IN SELECT * FROM public.client_agreements WHERE activation_id=a.id LOOP
    UPDATE private.agreement_signer_invitations SET revoked_at=now()
      WHERE agreement_id=g.id AND revoked_at IS NULL;
    UPDATE public.journey_access_links l SET active=false WHERE l.contact_id=a.contact_id AND l.journey_id=a.journey_id
      AND l.active AND EXISTS (SELECT FROM public.notification_delivery_jobs d
        WHERE d.client_agreement_id=g.id AND d.created_at=l.created_at AND d.contact_id=l.contact_id);
    UPDATE public.notification_delivery_jobs SET status='cancelled',body='Enrollment terms superseded.',updated_at=now()
      WHERE (client_agreement_id=g.id OR signer_invitation_id IN
        (SELECT id FROM private.agreement_signer_invitations WHERE agreement_id=g.id))
      AND status IN ('queued','failed','blocked');
    UPDATE public.client_agreements SET status='not_sent',activation_id=NULL,membership_id=NULL,
      sent_at=NULL,viewed_at=NULL,declined_at=NULL,merge_values='{}',rendered_content_text=NULL,
      rendered_content_hash=NULL,company_approved_at=NULL,company_approved_by=NULL,company_approver_name=NULL,
      required_client_signatures=1,updated_at=now() WHERE id=g.id;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION private.withdraw_unsigned_terms(public.journey_enrollment_activations)
  FROM PUBLIC,anon,authenticated,service_role;
-- A fixed total belongs to the saved program, never a staff-entered quote.
-- A monthly unit price alone or a catalog price in another market is not a total.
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

-- Keep the installed gateway reconciliation and refund checks unchanged for
-- every other enrollment. Never treat future installment promises as receipts.
ALTER FUNCTION private.enrollment_initial_net_paid(public.journey_enrollment_activations)
  RENAME TO processor_enrollment_initial_net_paid;
ALTER FUNCTION private.enrollment_payment_satisfied(public.journey_enrollment_activations)
  RENAME TO processor_enrollment_payment_satisfied;
CREATE FUNCTION private.enrollment_initial_net_paid(a public.journey_enrollment_activations)
RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce((private.external_enrollment_terms(a)->>'paid_cents')::bigint,
    private.processor_enrollment_initial_net_paid(a))
$$;
CREATE FUNCTION private.enrollment_payment_satisfied(a public.journey_enrollment_activations)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce((private.external_enrollment_terms(a)->>'threshold_met')::boolean,
    private.processor_enrollment_payment_satisfied(a))
$$;
REVOKE ALL ON FUNCTION private.enrollment_initial_net_paid(public.journey_enrollment_activations),
  private.enrollment_payment_satisfied(public.journey_enrollment_activations),
  private.processor_enrollment_initial_net_paid(public.journey_enrollment_activations),
  private.processor_enrollment_payment_satisfied(public.journey_enrollment_activations)
  FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON FUNCTION private.enrollment_payment_satisfied(public.journey_enrollment_activations)
IS 'Initial payment satisfied by the existing processor gate or external receipts reaching the required deposit.';

-- Keep the actual deposit when staff correct unsigned terms. Recompute only
-- the outstanding installments, before the existing payment hold rechecks them.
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
    RETURN private.production_client_enrollment_state(p_contact_id);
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
  UPDATE public.journey_enrollment_activations
    SET payment_status=CASE WHEN private.enrollment_payment_satisfied(a) THEN 'paid' ELSE 'pending' END,
      payment_completion_method='external_deposit',
      paid_at=CASE WHEN private.enrollment_payment_satisfied(a) THEN now() END,updated_at=now()
    WHERE id=a.id RETURNING * INTO a;
  PERFORM private.refresh_unsigned_enrollment_contract(a);
  INSERT INTO public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
    VALUES(p_contact_id,'external_enrollment_deposit','External payment schedule recorded',auth.uid(),
      terms||jsonb_build_object('activation_id',a.id,'program_code',a.program_code,'plan_code',p_plan_code));
  RETURN private.production_client_enrollment_state(p_contact_id);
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
    RETURN private.production_client_enrollment_state(p_contact_id);
  END IF;
  paid:=private.external_enrollment_paid(d)+p_received_cents;
  IF paid>d.total_cents THEN
    RAISE EXCEPTION 'The receipt exceeds the remaining program balance.' USING ERRCODE='22023';
  END IF;
  INSERT INTO private.external_enrollment_receipts(activation_id,receipt_id,amount_cents,recorded_by)
    VALUES(a.id,p_receipt_id,p_received_cents,auth.uid());
  -- The existing lifecycle trigger rechecks all required signatures, access
  -- restrictions and account status. No signature or entitlement is waived.
  IF paid>=d.threshold_cents AND a.payment_status='pending' THEN
    UPDATE public.journey_enrollment_activations SET payment_status='paid',paid_at=now(),updated_at=now()
      WHERE id=a.id;
  END IF;
  INSERT INTO public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
    VALUES(p_contact_id,'external_enrollment_receipt','External payment received',auth.uid(),
      jsonb_build_object('activation_id',a.id,'receipt_id',p_receipt_id,'currency',a.currency,
        'amount_cents',p_received_cents,'paid_cents',paid,'threshold_met',paid>=d.threshold_cents));
  RETURN private.production_client_enrollment_state(p_contact_id);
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
CREATE OR REPLACE FUNCTION private.save_production_client_plan_intent(p_contact_id uuid,p_plan_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  a public.journey_enrollment_activations%rowtype;
  program public.program_catalog%rowtype;
  opts jsonb; plan jsonb; market text; product text; price_id uuid; currency_code text;
  cadence text; choice text; amount integer; months integer; j uuid; s uuid; snapshot jsonb;
BEGIN
  PERFORM private.require_production_enrollment_owner(p_contact_id);
  PERFORM 1 FROM public.contacts WHERE id=p_contact_id FOR UPDATE;
  opts:=private.production_client_plan_options(p_contact_id);
  market:=opts->>'market_code';
  IF market IS NULL THEN RAISE EXCEPTION 'Set the client country before choosing a plan' USING ERRCODE='22023'; END IF;
  SELECT value INTO plan FROM jsonb_array_elements(opts->'plans') WHERE value->>'plan_code'=p_plan_code;
  IF plan IS NULL THEN RAISE EXCEPTION 'Active program and approved plan required' USING ERRCODE='22023'; END IF;
  SELECT * INTO program FROM public.program_catalog WHERE program_code=plan->>'program_code' AND active FOR SHARE;
  -- Recheck after taking the lock in case the Owner edited this row while we waited.
  IF NOT FOUND OR NOT (private.production_client_plan_options(p_contact_id)->'plans' @> jsonb_build_array(plan)) THEN
    RAISE EXCEPTION 'Program changed. Reload the record before saving.' USING ERRCODE='40001';
  END IF;
  IF (plan->'eligibility'->>'eligible')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'Established Member Annual requires six qualifying months or an audited Owner/Admin override' USING ERRCODE='22023';
  END IF;
  months:=(plan->>'minimum_commitment_months')::integer;
  choice:=plan->>'billing_cadence';
  IF plan->>'catalog_only'='true' THEN
    -- Unqualified catalog dollars are references only. No currency conversion.
    currency_code:=CASE market WHEN 'CA' THEN 'CAD' WHEN 'US' THEN 'USD' ELSE 'GBP' END;
    IF plan->>'currency'=currency_code THEN amount:=(plan->>'catalog_cents')::integer; END IF;
  ELSE
    product:=p_plan_code;
    price_id:=(plan->>'price_id')::uuid;
    currency_code:=plan->>'currency';
    cadence:=choice;
    IF choice='annual' THEN choice:='one_time'; END IF;
    amount:=(plan->>'amount_cents')::integer;
  END IF;
  snapshot:=jsonb_build_object('enrollment_plan',plan);
  SELECT * INTO a FROM public.journey_enrollment_activations WHERE contact_id=p_contact_id
    ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF a.id IS NOT NULL AND a.program_code=program.program_code AND a.market_code=market AND
     ((a.plan_code=product AND a.plan_price_id=price_id) OR a.metadata->'enrollment_plan'=plan)
  THEN RETURN private.production_client_enrollment_state(p_contact_id); END IF;
  -- Provisioning also upserts client_access on the first activation. A legacy
  -- access row must not be rebound to a new pending membership.
  PERFORM 1 FROM public.client_access ca WHERE ca.contact_id=p_contact_id
    AND ca.status IN ('ready','active','payment_suspended','suspended','inactive') FOR UPDATE;
  IF FOUND THEN RAISE EXCEPTION 'Issued or active enrollment terms are locked' USING ERRCODE='22023'; END IF;
  IF a.id IS NOT NULL THEN
    PERFORM private.withdraw_unsigned_terms(a);
    INSERT INTO public.contact_activity(contact_id,activity_type,title,detail,actor_user_id,metadata)
      VALUES(p_contact_id,'enrollment_terms_corrected','Unsigned enrollment corrected',
        format('%s (%s) → %s (%s)',a.program_name,coalesce(a.metadata#>>'{enrollment_plan,display_name}',a.plan_code,a.billing_choice),
               program.name,plan->>'display_name'),auth.uid(),
        jsonb_build_object('activation_id',a.id,'from_program',a.program_name,
          'from_plan',coalesce(a.metadata#>>'{enrollment_plan,display_name}',a.plan_code,a.billing_choice),
          'to_program',program.name,'to_plan',plan->>'display_name',
          'previous',coalesce(a.metadata->'enrollment_plan',jsonb_build_object('program_code',a.program_code,'plan_code',a.plan_code)),
          'replacement',plan));
    UPDATE public.journey_enrollment_activations SET
      agreement_status='not_sent',agreement_url=NULL,agreement_completion_method=NULL,
      program_code=program.program_code,program_name=program.name,plan_code=product,plan_price_id=price_id,
      market_code=market,merchant_route=plan->>'merchant_route',billing_choice=choice,billing_cadence=cadence,
      amount_cents=amount,currency=currency_code,commitment_months=months,coverage_months=(plan->>'coverage_months')::integer,
      minimum_contract_amount_cents=(plan->>'minimum_contract_amount_cents')::integer,
      post_commitment_behavior=plan->>'post_commitment_behavior',metadata=metadata||snapshot,updated_at=now()
    WHERE id=a.id;
  ELSE
    SELECT cj.id INTO j FROM public.contact_journeys cj WHERE cj.contact_id=p_contact_id AND cj.status IN ('active','paused','nurture')
      AND EXISTS(SELECT FROM public.contact_journey_steps WHERE journey_id=cj.id AND step_key='payment_agreement')
      ORDER BY cj.created_at DESC LIMIT 1;
    IF j IS NULL THEN j:=public.ensure_contact_journey(p_contact_id,'direct_membership',jsonb_build_object('source','production_owner_enrollment')); END IF;
    SELECT id INTO s FROM public.contact_journey_steps WHERE journey_id=j AND step_key='payment_agreement';
    IF s IS NULL THEN RAISE EXCEPTION 'Existing enrollment journey has no payment/agreement step' USING ERRCODE='22023'; END IF;
    INSERT INTO public.journey_enrollment_activations(contact_id,journey_id,journey_step_id,program_code,program_name,
      plan_code,plan_price_id,market_code,merchant_route,billing_choice,billing_cadence,amount_cents,currency,commitment_months,
      coverage_months,minimum_contract_amount_cents,post_commitment_behavior,created_by,metadata)
    VALUES(p_contact_id,j,s,program.program_code,program.name,product,price_id,market,plan->>'merchant_route',
      choice,cadence,amount,currency_code,months,(plan->>'coverage_months')::integer,
      (plan->>'minimum_contract_amount_cents')::integer,plan->>'post_commitment_behavior',auth.uid(),snapshot)
    RETURNING id INTO a.id;
  END IF;
  UPDATE public.client_memberships m SET
    program_code=program.program_code,plan_code=product,plan_price_id=price_id,market_code=market,
    merchant_route=plan->>'merchant_route',billing_choice=choice,billing_cadence=cadence,
    amount_cents=amount,currency=currency_code,commitment_months=months,
    commitment_ends_at=m.starts_at+make_interval(months=>months),coverage_months=(plan->>'coverage_months')::integer,
    minimum_contract_amount_cents=(plan->>'minimum_contract_amount_cents')::integer,
    post_commitment_behavior=plan->>'post_commitment_behavior',metadata=m.metadata||snapshot,updated_at=now()
  WHERE m.activation_id=a.id AND m.status='pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Check the current membership before changing enrollment.' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
    VALUES(p_contact_id,'production_plan_intent_configured','Enrollment plan saved',auth.uid(),
      jsonb_build_object('program_code',program.program_code,'plan_code',p_plan_code,'price_id',price_id,
        'market_code',market,'currency',currency_code,'merchant_route',plan->>'merchant_route'));
  RETURN private.production_client_enrollment_state(p_contact_id);
END $$;
-- An existing account can receive an assignment directly. Never infer a new
-- identity from the email alone or move a profile between contacts.
CREATE FUNCTION private.enrollment_identity_issue(a public.journey_enrollment_activations)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE ca public.client_access%rowtype; email_key text; login_email text; verified boolean;
BEGIN
  SELECT * INTO ca FROM public.client_access WHERE contact_id=a.contact_id;
  IF NOT FOUND OR NOT EXISTS (
    SELECT FROM public.client_memberships m WHERE m.id=ca.membership_id AND m.activation_id=a.id
      AND m.primary_contact_id=a.contact_id AND m.status NOT IN ('cancelled','completed')
      AND (m.status<>'paused' OR ca.status='payment_suspended')
  ) THEN RETURN 'This enrollment is not linked to the current membership. Review the client account.'; END IF;
  IF ca.status IN ('inactive','suspended') OR (a.access_status='suspended' AND ca.status<>'payment_suspended') THEN
    RETURN 'Member access is inactive or suspended. Review the restriction before signing.';
  END IF;
  SELECT nullif(lower(trim(email)),'') INTO email_key FROM public.contacts WHERE id=a.contact_id;
  IF email_key IS NULL THEN RETURN 'Add a client email before assigning the agreement.'; END IF;
  IF EXISTS (SELECT FROM public.contacts WHERE id<>a.contact_id AND lower(trim(email))=email_key) THEN
    RETURN 'More than one contact uses this email. Resolve the duplicate before signing.';
  END IF;
  IF ca.user_id IS NULL THEN
    IF EXISTS (SELECT FROM auth.users WHERE lower(trim(email))=email_key) THEN
      RETURN 'The account for this email is not linked to this client. Review the account link.';
    END IF;
    RETURN 'No member account yet. Ask the client to verify this email and open the enrollment invitation.';
  END IF;
  SELECT lower(trim(email)), email_confirmed_at IS NOT NULL INTO login_email,verified
    FROM auth.users WHERE id=ca.user_id;
  IF login_email IS DISTINCT FROM email_key OR EXISTS (
    SELECT FROM public.profiles p WHERE (p.user_id=ca.user_id AND p.contact_id<>a.contact_id)
      OR (p.contact_id=a.contact_id AND p.user_id<>ca.user_id)
  ) THEN RETURN 'The linked account does not match this client or email. Review the account link.'; END IF;
  IF verified IS NOT TRUE THEN RETURN 'The client must verify their account email before signing.'; END IF;
  IF EXISTS (SELECT FROM auth.users WHERE id<>ca.user_id AND lower(trim(email))=email_key) THEN
    RETURN 'More than one login uses this email. Review the account link before signing.';
  END IF;
  IF ca.needs_onboarding_claim AND NOT EXISTS (
    SELECT FROM public.profiles WHERE user_id=ca.user_id AND contact_id=a.contact_id
  ) THEN RETURN 'The member profile is missing. Review the account link before signing.'; END IF;
  IF ca.needs_onboarding_claim AND EXISTS (SELECT FROM public.staff_access WHERE user_id=ca.user_id) THEN
    RETURN 'A staff account is linked. Verify the client separately using the private invitation.';
  END IF;
  IF EXISTS (SELECT FROM private.agreement_signer_invitations i WHERE i.activation_id=a.id
      AND (i.redeemed_by=ca.user_id OR i.recipient_email=email_key) AND i.revoked_at IS NULL AND i.expires_at>now()) THEN
    RETURN 'The same account is listed as a second signer. Each adult needs a separate account.';
  END IF;
  IF EXISTS (SELECT FROM public.household_members WHERE contact_id=a.contact_id
      AND date_of_birth>current_date-interval '18 years') THEN RETURN 'An adult must sign this agreement.'; END IF;
  RETURN NULL;
END $$;

-- Older sends wrote the journey link and delivery job in the same transaction
-- as sent_at. An unrelated, expired, revoked or ambiguous link is insufficient.
-- New signups must still claim with their private token.
CREATE FUNCTION private.delivered_enrollment_link(a public.journey_enrollment_activations)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT l.id FROM public.client_access ca
  JOIN public.profiles p ON p.contact_id=ca.contact_id AND p.user_id=ca.user_id
  JOIN auth.users u ON u.id=p.user_id
  JOIN public.client_agreements g ON g.contact_id=ca.contact_id AND g.membership_id=ca.membership_id
    AND g.activation_id=a.id AND g.status IN ('sent','viewed') AND g.rendered_content_hash IS NOT NULL
  JOIN public.notification_delivery_jobs d ON d.client_agreement_id=g.id AND d.contact_id=g.contact_id
    AND d.created_at=g.sent_at AND d.channel='email' AND d.status='sent' AND d.provider_message_id IS NOT NULL
    AND lower(trim(d.recipient))=lower(trim(u.email))
  JOIN public.journey_access_links l ON l.contact_id=ca.contact_id AND l.journey_id=a.journey_id
    AND l.created_at=g.sent_at AND l.active AND l.expires_at>now()
  WHERE ca.contact_id=a.contact_id AND ca.needs_onboarding_claim AND ca.activated_at IS NULL
    AND ca.status IN ('onboarding','invited','ready') AND a.access_status='pending'
    AND u.email_confirmed_at<=g.sent_at AND p.created_at<=g.sent_at AND ca.updated_at<=g.sent_at
    AND NOT EXISTS (SELECT FROM public.contact_activity x WHERE x.contact_id=ca.contact_id
      AND x.activity_type IN ('assigned_enrollment_linked','onboarding_access_claimed')
      AND x.metadata->>'activation_id'=a.id::text)
    AND g.company_approved_by IS NOT NULL AND g.company_approved_at=g.sent_at
    AND NOT EXISTS (SELECT FROM public.journey_access_links other WHERE other.contact_id=l.contact_id
      AND other.journey_id=l.journey_id AND other.created_at=l.created_at AND other.id<>l.id)
  ORDER BY g.sent_at DESC LIMIT 1
$$;

CREATE FUNCTION private.enrollment_identity_blocker(a public.journey_enrollment_activations)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE issue text:=private.enrollment_identity_issue(a);
BEGIN
  IF issue IS NOT NULL THEN RETURN issue; END IF;
  IF EXISTS (SELECT FROM public.client_access WHERE contact_id=a.contact_id AND needs_onboarding_claim)
     AND private.delivered_enrollment_link(a) IS NULL THEN
    IF EXISTS (SELECT FROM public.notification_delivery_jobs d
        JOIN public.client_agreements g ON g.id=d.client_agreement_id
        JOIN public.contacts c ON c.id=g.contact_id
        WHERE g.activation_id=a.id AND g.status IN ('sent','viewed') AND g.sent_at=d.created_at
          AND d.channel='email' AND d.status<>'cancelled'
          AND lower(trim(d.recipient)) IS DISTINCT FROM lower(trim(c.email))) THEN
      RETURN 'The invitation went to a different email. Verify the client and reassign the agreement.';
    END IF;
    IF NOT EXISTS (SELECT FROM public.journey_access_links WHERE contact_id=a.contact_id AND journey_id=a.journey_id
        AND active AND expires_at>now()) THEN
      RETURN 'The enrollment invitation is missing, expired or revoked. Reassign the agreement to the verified account.';
    END IF;
    RETURN 'The account is waiting for the client to open their private enrollment invitation.';
  END IF;
  RETURN NULL;
END $$;

-- Caller has either explicitly assigned a rendered agreement as scoped staff,
-- or is the verified recipient of a previously delivered, still-live assignment.
CREATE FUNCTION private.bind_assigned_enrollment(p_agreement_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.journey_enrollment_activations%rowtype; member_id uuid; link_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RETURN; END IF;
  IF p_agreement_id IS NOT NULL THEN
    SELECT e.* INTO a FROM public.journey_enrollment_activations e
    JOIN public.client_agreements g ON g.activation_id=e.id AND g.contact_id=e.contact_id
    JOIN public.client_access ca ON ca.contact_id=g.contact_id AND ca.membership_id=g.membership_id
    WHERE g.id=p_agreement_id AND g.status IN ('sent','viewed') AND g.rendered_content_hash IS NOT NULL
      AND g.company_approved_by=auth.uid() AND g.company_approved_at=now() FOR UPDATE OF e;
    IF NOT FOUND THEN RETURN; END IF;
    PERFORM private.require_production_enrollment_owner(a.contact_id);
  ELSE
    SELECT e.* INTO a FROM public.client_access ca
    JOIN public.client_memberships m ON m.id=ca.membership_id
    JOIN public.journey_enrollment_activations e ON e.id=m.activation_id AND e.contact_id=ca.contact_id
    WHERE ca.user_id=auth.uid() AND ca.needs_onboarding_claim FOR UPDATE OF e;
    IF NOT FOUND THEN RETURN; END IF;
  END IF;
  IF private.enrollment_has_grant(a) THEN RETURN; END IF;
  SELECT ca.user_id INTO member_id FROM public.client_access ca
  WHERE ca.contact_id=a.contact_id AND ca.needs_onboarding_claim AND ca.activated_at IS NULL
    AND ca.status IN ('invited','onboarding','ready') AND a.access_status='pending'
    AND EXISTS (SELECT FROM public.client_memberships m WHERE m.id=ca.membership_id
      AND m.activation_id=a.id AND m.status='pending')
    -- The original invitation claim locks its link and access row first.
    -- Let an in-progress claim finish rather than waiting in reverse order.
    AND (p_agreement_id IS NOT NULL OR ca.user_id=auth.uid()) FOR UPDATE SKIP LOCKED;
  IF member_id IS NULL OR private.enrollment_identity_issue(a) IS NOT NULL THEN RETURN; END IF;
  IF p_agreement_id IS NULL THEN
    SELECT id INTO link_id FROM public.journey_access_links
      WHERE id=private.delivered_enrollment_link(a) AND active AND expires_at>now() FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN RETURN; END IF;
    UPDATE public.journey_access_links SET last_used_at=now() WHERE id=link_id;
  END IF;
  UPDATE public.client_access SET needs_onboarding_claim=false,invited_at=coalesce(invited_at,now()),updated_at=now()
    WHERE contact_id=a.contact_id AND user_id=member_id;
  INSERT INTO public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
  VALUES(a.contact_id,'assigned_enrollment_linked','Agreement linked to the verified client account',auth.uid(),
    jsonb_build_object('activation_id',a.id,'agreement_id',p_agreement_id,'member_id',member_id,'invitation_id',link_id));
END $$;

CREATE FUNCTION private.claim_assigned_enrollment()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
  SELECT private.bind_assigned_enrollment(NULL)
$$;

-- Recheck pending primary access on both presentation and signature. Retain
-- the existing hash, expiry and redemption checks for independent co-signers.
ALTER FUNCTION private.agreement_signer_role(uuid) RENAME TO enrollment_original_signer_role;
CREATE FUNCTION private.agreement_signer_role(p_id uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE role_name text:=private.enrollment_original_signer_role(p_id);
BEGIN
  IF role_name='primary_client' AND EXISTS (
    SELECT FROM public.client_agreements g JOIN public.journey_enrollment_activations a ON a.id=g.activation_id
    WHERE g.id=p_id AND g.status IN ('sent','viewed') AND NOT private.enrollment_portal_offer(g)
      AND (g.contact_id<>a.contact_id OR
      NOT EXISTS (SELECT FROM public.client_access ca WHERE ca.contact_id=g.contact_id AND ca.membership_id=g.membership_id)
      OR private.enrollment_identity_issue(a) IS NOT NULL)
  ) THEN RETURN NULL; END IF;
  RETURN role_name;
END $$;

REVOKE ALL ON FUNCTION private.enrollment_identity_issue(public.journey_enrollment_activations),
  private.delivered_enrollment_link(public.journey_enrollment_activations),
  private.enrollment_identity_blocker(public.journey_enrollment_activations),
  private.bind_assigned_enrollment(uuid), private.claim_assigned_enrollment(),
  private.enrollment_original_signer_role(uuid),private.agreement_signer_role(uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.agreement_signer_role(uuid) TO authenticated;
-- Use the installed, scoped state for existing products (including any
-- release-specific billing interval). Catalog offerings have no product FK.
ALTER FUNCTION private.production_client_enrollment_state(uuid) RENAME TO enrollment_state_before_corrections;
REVOKE ALL ON FUNCTION private.enrollment_state_before_corrections(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.enrollment_template_ids(a public.journey_enrollment_activations, prior jsonb)
RETURNS uuid[] LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT ARRAY(
    SELECT t.id FROM public.program_agreement_requirements r
    JOIN public.agreement_templates t ON t.id=r.agreement_template_id
    WHERE private.production_client_agreement_publication_released()
      AND r.program_code=a.program_code AND r.active AND r.required
      AND t.status='published' AND t.audience='client' AND t.document_type='client_contract'
      AND ((r.plan_code=a.plan_code AND prior->>'agreement_mapping_ready'='true')
        OR (r.plan_code IS NULL AND a.plan_code IS NULL AND a.program_code<>'holistic-foundations'))
      AND (r.billing_choice IS NULL OR r.billing_choice=a.billing_choice)
      AND (r.currency IS NULL OR r.currency=a.currency)
      AND private.enrollment_price_matches(r,a,prior)
      AND (coalesce((prior->>'billing_interval_months')::integer,1)=1 OR
         t.merge_schema->'required' ? 'billing_interval_months')
    ORDER BY r.sort_order,t.id)
$$;
REVOKE ALL ON FUNCTION private.enrollment_template_ids(public.journey_enrollment_activations,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;

-- Render only through the approved template. Financial fields come from the
-- saved snapshot, not the browser. Each amount and date is part of the text
-- the member accepts, including any one-cent differences between payments.
CREATE FUNCTION private.enrollment_contract_values(a public.journey_enrollment_activations, fields jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE
  terms jsonb:=private.external_enrollment_terms(a);
  total integer:=private.enrollment_fixed_total(a);
  appendix text;
  payment text;
  schedule text;
  phase jsonb;
  price_interval integer;
BEGIN
  IF total IS NULL OR (a.plan_code IS NOT NULL AND terms IS NULL) THEN RETURN fields; END IF;
  appendix:=a.program_name||' · Total '||a.currency||' '||to_char(total/100.0,'FM9999999990.00');
  fields:=fields||jsonb_build_object('program_name',a.program_name,'term_duration',
    CASE WHEN a.commitment_months IS NOT NULL THEN a.commitment_months||' months' ELSE a.program_name END);
  IF terms IS NOT NULL THEN
    appendix:=appendix||E'\nDeposit required to start: '||a.currency||' '||
      to_char((terms->>'threshold_cents')::numeric/100,'FM9999999990.00')||
      E'\nPaid externally at setup: '||a.currency||' '||to_char((terms->>'deposit_cents')::numeric/100,'FM9999999990.00');
    FOREACH phase IN ARRAY ARRAY[jsonb_build_object('schedule',terms->'deposit_schedule',
      'installment_count',terms->'deposit_installment_count','frequency',terms->'deposit_frequency'),terms] LOOP
      IF jsonb_array_length(phase->'schedule')>0 THEN
        SELECT string_agg((due->>'due_date')||' · '||a.currency||' '||
          to_char((due->>'amount_cents')::numeric/100,'FM9999999990.00'), E'\n' ORDER BY pos)
          INTO schedule FROM jsonb_array_elements(phase->'schedule') WITH ORDINALITY AS x(due,pos);
        appendix:=appendix||E'\n'||CASE WHEN phase=terms THEN 'Balance' ELSE 'Deposit' END||
          ' ('||(phase->>'installment_count')||' '||(phase->>'frequency')||' installments)'||E'\n'||schedule;
      END IF;
    END LOOP;
    payment:=CASE WHEN terms->>'frequency'='monthly' THEN a.currency||' '||
      to_char((terms#>>'{schedule,0,amount_cents}')::numeric/100,'FM9999999990.00')||' (see schedule)'
      ELSE 'See payment schedule' END;
    fields:=fields||jsonb_build_object('good_faith_deposit',a.currency||' '||
      to_char((terms->>'threshold_cents')::numeric/100,'FM9999999990.00'),
      'monthly_fee',payment,'adjusted_monthly_payment',payment,'payment_schedule',appendix);
    SELECT (pp.metadata->>'nmi_billing_interval_months')::integer INTO price_interval
      FROM public.program_plan_prices pp WHERE pp.id=a.plan_price_id;
    IF price_interval>1 THEN
      fields:=fields||jsonb_build_object('adjusted_billing_payment','See payment schedule',
        'billing_interval_months',price_interval);
    END IF;
  ELSE
    fields:=fields||jsonb_build_object('good_faith_deposit','See payment terms',
      'monthly_fee','Not applicable','adjusted_monthly_payment','Not applicable');
  END IF;
  RETURN fields||jsonb_build_object('appendix_a_plan_structure',appendix);
END $$;
REVOKE ALL ON FUNCTION private.enrollment_contract_values(public.journey_enrollment_activations,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;

-- A newly recorded plan may post after the contract has been presented.
-- Re-render unsigned terms in this transaction, without dispatching new mail.
-- An open page with the previous content hash can no longer sign it.
CREATE FUNCTION private.refresh_unsigned_enrollment_contract(a public.journey_enrollment_activations)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE g record; fields jsonb; rendered text;
BEGIN
  FOR g IN SELECT c.*,t.content_text,t.merge_schema,t.status AS publication
    FROM public.client_agreements c JOIN public.agreement_templates t ON t.id=c.agreement_template_id
    WHERE c.activation_id=a.id AND c.status IN ('sent','viewed','not_sent')
      AND c.rendered_content_hash IS NOT NULL AND t.document_type='client_contract' FOR UPDATE OF c
  LOOP
    IF g.publication<>'published' OR (strpos(g.content_text,'{{appendix_a_plan_structure}}')=0
       AND strpos(g.content_text,'{{payment_schedule}}')=0) THEN
      RAISE EXCEPTION 'Select a published contract with a payment schedule or plan appendix before recording this plan.' USING ERRCODE='22023';
    END IF;
    fields:=private.enrollment_contract_values(a,g.merge_values);
    PERFORM private.validate_agreement_merge_values(g.merge_schema,fields);
    rendered:=private.render_agreement_content(g.content_text,fields);
    UPDATE private.agreement_signer_invitations SET revoked_at=now() WHERE agreement_id=g.id AND revoked_at IS NULL;
    UPDATE public.client_agreements SET merge_values=fields,rendered_content_text=rendered,
      rendered_content_hash=encode(extensions.digest(convert_to(rendered,'UTF8'),'sha256'),'hex'),
      company_approved_by=auth.uid(),company_approved_at=now(),updated_at=now()
      WHERE id=g.id;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION private.refresh_unsigned_enrollment_contract(public.journey_enrollment_activations)
  FROM PUBLIC,anon,authenticated,service_role;

-- Explicit in-app assignment is distinct from saving an unissued draft.
-- sent_at records email dispatch requests only. Do not enqueue an invitation
-- when the member is assigned a contract without email.
DROP TRIGGER queue_primary_client_agreement_email_trigger ON public.client_agreements;
CREATE TRIGGER queue_primary_client_agreement_email_trigger
  AFTER INSERT OR UPDATE OF status,sent_at ON public.client_agreements FOR EACH ROW
  WHEN (NEW.status='sent' AND NEW.sent_at IS NOT NULL)
  EXECUTE FUNCTION private.queue_primary_client_agreement_email();

ALTER FUNCTION public.prepare_client_contract(uuid,uuid,jsonb,boolean) SET SCHEMA private;
ALTER FUNCTION private.prepare_client_contract(uuid,uuid,jsonb,boolean) RENAME TO prepare_approved_client_contract;
REVOKE ALL ON FUNCTION private.prepare_approved_client_contract(uuid,uuid,jsonb,boolean)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.assign_enrollment_agreement(p_contact_id uuid,p_agreement_template_id uuid,
  p_merge_values jsonb,p_send boolean,p_assign boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.journey_enrollment_activations; g uuid; allowed uuid[];
BEGIN
  PERFORM private.require_production_enrollment_owner(p_contact_id);
  PERFORM 1 FROM public.contacts WHERE id=p_contact_id FOR UPDATE;
  SELECT * INTO a FROM public.journey_enrollment_activations WHERE contact_id=p_contact_id
    ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT private.production_client_agreement_publication_released() THEN
    RAISE EXCEPTION 'Production client agreement publication is held pending legal approval' USING ERRCODE='42501';
  END IF;
  IF jsonb_typeof(p_merge_values) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Review the agreement details before assignment.' USING ERRCODE='22023';
  END IF;
  IF private.enrollment_has_grant(a) THEN
    RAISE EXCEPTION 'Use the existing complimentary or trial agreement for this enrollment.' USING ERRCODE='22023';
  END IF;
  allowed:=private.enrollment_template_ids(a,private.enrollment_state_before_corrections(p_contact_id));
  IF p_agreement_template_id IS NULL OR NOT (p_agreement_template_id=ANY(allowed)) THEN
    RAISE EXCEPTION 'Approved plan-specific agreement mapping required. Reopen the current enrollment.' USING ERRCODE='22023';
  END IF;
  IF EXISTS (SELECT FROM public.client_agreements c WHERE c.contact_id=p_contact_id
    AND c.agreement_template_id=p_agreement_template_id AND (c.status IN ('signed','waived')
      OR EXISTS (SELECT FROM public.agreement_acceptances s WHERE s.client_agreement_id=c.id AND s.accepted_terms))) THEN
    RAISE EXCEPTION 'Signed agreement content is immutable' USING ERRCODE='22023';
  END IF;
  IF private.external_enrollment_terms(a) IS NOT NULL AND NOT EXISTS (
      SELECT FROM public.agreement_templates t WHERE t.id=p_agreement_template_id
      AND (strpos(t.content_text,'{{appendix_a_plan_structure}}')>0 OR strpos(t.content_text,'{{payment_schedule}}')>0)) THEN
    RAISE EXCEPTION 'Select a published contract with a payment schedule or plan appendix.' USING ERRCODE='22023';
  END IF;
  g:=private.prepare_approved_client_contract(p_contact_id,p_agreement_template_id,
    private.enrollment_contract_values(a,p_merge_values),p_send);
  IF NOT EXISTS (SELECT FROM public.client_agreements c JOIN public.client_memberships m ON m.id=c.membership_id
    WHERE c.id=g AND c.activation_id=a.id AND m.activation_id=a.id AND m.primary_contact_id=p_contact_id) THEN
    RAISE EXCEPTION 'The current membership and enrollment do not match. Review the client record.';
  END IF;
  IF p_assign AND NOT p_send THEN
    UPDATE public.client_agreements SET status='sent',sent_at=NULL,viewed_at=NULL,declined_at=NULL WHERE id=g;
    UPDATE public.notification_delivery_jobs SET status='cancelled',body='Agreement assigned in member account.',updated_at=now()
      WHERE client_agreement_id=g AND status IN ('queued','failed','blocked');
  END IF;
  IF p_send OR p_assign THEN PERFORM private.bind_assigned_enrollment(g); END IF;
  RETURN g;
END $$;
CREATE FUNCTION public.assign_enrollment_agreement(p_contact_id uuid,p_agreement_template_id uuid,
  p_merge_values jsonb,p_send boolean DEFAULT true)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.assign_enrollment_agreement(p_contact_id,p_agreement_template_id,p_merge_values,coalesce(p_send,false),true)
$$;
CREATE FUNCTION public.prepare_client_contract(p_contact_id uuid,p_agreement_template_id uuid,
  p_merge_values jsonb,p_send boolean DEFAULT true)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.assign_enrollment_agreement(p_contact_id,p_agreement_template_id,p_merge_values,coalesce(p_send,false),false)
$$;
REVOKE ALL ON FUNCTION private.assign_enrollment_agreement(uuid,uuid,jsonb,boolean,boolean),
  public.assign_enrollment_agreement(uuid,uuid,jsonb,boolean), public.prepare_client_contract(uuid,uuid,jsonb,boolean)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.assign_enrollment_agreement(uuid,uuid,jsonb,boolean,boolean),
  public.assign_enrollment_agreement(uuid,uuid,jsonb,boolean), public.prepare_client_contract(uuid,uuid,jsonb,boolean)
  TO authenticated;
-- Report actionable blockers on the scoped staff record, separately from
-- email delivery. An accepted email alone says nothing about signing access.
CREATE FUNCTION private.production_client_enrollment_state(p_contact_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE
  a public.journey_enrollment_activations;
  prior jsonb; correction jsonb; templates uuid[]; issue text; ext jsonb;
BEGIN
  prior:=private.enrollment_state_before_corrections(p_contact_id);
  SELECT * INTO a FROM public.journey_enrollment_activations WHERE contact_id=p_contact_id ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN prior; END IF;
  IF private.enrollment_has_grant(a) THEN
    RETURN prior||jsonb_build_object('agreement_mapping_ready',false,'agreement_template_ids','[]'::jsonb,
      'signing_blocker','This enrollment uses a separate complimentary or trial agreement. Review that offer in the member account.',
      'terms_locked',true,'fixed_total_cents',NULL,'external_payment',NULL);
  END IF;
  templates:=private.enrollment_template_ids(a,prior);
  ext:=private.external_enrollment_terms(a);
  IF NOT private.production_client_agreement_publication_released() THEN
    issue:='Agreement publication is on hold. A released agreement is required before assignment.';
  ELSIF cardinality(templates)=0 THEN
    issue:='No published agreement is assigned to this program, plan and currency. Check the agreement mapping.';
  ELSIF ext IS NOT NULL AND EXISTS (SELECT FROM public.agreement_templates t WHERE t.id=ANY(templates)
      AND strpos(t.content_text,'{{appendix_a_plan_structure}}')=0 AND strpos(t.content_text,'{{payment_schedule}}')=0) THEN
    issue:='The approved agreement needs a payment schedule or plan appendix for this external payment plan.';
  ELSIF EXISTS (SELECT FROM unnest(templates) AS t(id) WHERE NOT EXISTS (
     SELECT FROM public.client_agreements g WHERE g.activation_id=a.id AND g.contact_id=p_contact_id
     AND g.agreement_template_id=t.id AND g.status<>'not_sent')) THEN
    issue:='An agreement has not been assigned. Select Prepare Agreement and assign the current contract.';
  ELSIF EXISTS (SELECT FROM public.client_agreements g WHERE g.activation_id=a.id
      AND g.agreement_template_id=ANY(templates) AND g.status='declined') THEN
    issue:='The client declined the agreement. Review the terms before reassigning it.';
  ELSIF EXISTS (SELECT FROM public.client_agreements g WHERE g.activation_id=a.id
      AND g.agreement_template_id=ANY(templates) AND g.status IN ('sent','viewed')
      AND (g.rendered_content_hash IS NULL OR g.rendered_content_text IS NULL
        OR g.rendered_content_hash<>encode(extensions.digest(convert_to(g.rendered_content_text,'UTF8'),'sha256'),'hex')
        OR NOT EXISTS (SELECT FROM public.client_access ca WHERE ca.contact_id=p_contact_id AND ca.membership_id=g.membership_id))) THEN
    issue:='The assigned agreement is incomplete or linked to a different membership. Prepare it again.';
  ELSIF EXISTS (SELECT FROM public.client_agreements g WHERE g.activation_id=a.id
      AND g.agreement_template_id=ANY(templates) AND NOT private.agreement_signatures_satisfied(g)) THEN
    issue:=private.enrollment_identity_blocker(a);
    IF issue IS NULL AND EXISTS (SELECT FROM public.client_agreements g
       JOIN public.agreement_acceptances s ON s.client_agreement_id=g.id AND s.accepted_terms
       WHERE g.activation_id=a.id AND g.agreement_template_id=ANY(templates)
         AND g.status='viewed' AND s.signer_role='primary_client' AND g.required_client_signatures=2) THEN
      issue:='The primary client has signed. The second adult must sign from their own verified account.';
    END IF;
  END IF;
  SELECT (h.metadata-'previous'-'replacement')||jsonb_build_object(
    'actor',coalesce(nullif(s.display_name,''),h.actor_user_id::text),'changed_at',h.created_at)
    INTO correction FROM public.contact_activity h LEFT JOIN public.staff_access s ON s.user_id=h.actor_user_id
    WHERE h.contact_id=p_contact_id AND h.activity_type='enrollment_terms_corrected'
      AND h.metadata->>'activation_id'=a.id::text ORDER BY h.created_at DESC,h.id DESC LIMIT 1;
  RETURN prior||jsonb_build_object('agreement_mapping_ready',cardinality(templates)>0,
    'agreement_template_ids',templates,'signing_blocker',issue,'last_correction',correction,
    'terms_locked',private.enrollment_terms_locked(a),'external_payment',ext,
    'fixed_total_cents',private.enrollment_fixed_total(a));
END $$;
REVOKE ALL ON FUNCTION private.production_client_enrollment_state(uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.production_client_enrollment_state(uuid) TO authenticated;

-- Preserve the installed trial, recovery and entitlement context. The member
-- gets only their own payment schedule, never staff or receipt metadata.
ALTER FUNCTION private.client_onboarding_context() RENAME TO onboarding_context_before_corrections;
REVOKE ALL ON FUNCTION private.onboarding_context_before_corrections() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.client_onboarding_context()
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; agreements jsonb; enrollments jsonb;
BEGIN
  PERFORM private.claim_assigned_enrollment();
  result:=private.onboarding_context_before_corrections();
  -- The installed context has already run the offer-specific eligibility
  -- checks. Only flag a portal-only offer in that result, never a paid draft.
  SELECT coalesce(jsonb_agg(CASE WHEN item->>'status'='not_sent'
      AND item->>'signer_role'='primary_client' AND EXISTS (
        SELECT FROM public.client_agreements g WHERE g.id=(item->>'client_agreement_id')::uuid
          AND g.status='not_sent' AND private.enrollment_portal_offer(g))
      THEN item||jsonb_build_object('portal_offer',true) ELSE item END ORDER BY pos),'[]') INTO agreements
    FROM jsonb_array_elements(result->'agreements') WITH ORDINALITY x(item,pos)
    WHERE item->>'status' NOT IN ('sent','viewed') OR item->>'signer_role' IN ('primary_client','secondary_client');
  SELECT coalesce(jsonb_agg(CASE WHEN ext.terms IS NULL THEN
      CASE WHEN a.metadata#>>'{enrollment_plan,catalog_only}'='true'
        THEN item||jsonb_build_object('catalog_only',true,'payment_url',NULL) ELSE item END ELSE
    item||jsonb_build_object('external_payment',ext.terms,'payment_url',NULL,
      'payment_satisfied',private.enrollment_payment_satisfied(a)) END ORDER BY pos),'[]') INTO enrollments
    FROM jsonb_array_elements(result->'enrollments') WITH ORDINALITY x(item,pos)
    LEFT JOIN public.journey_enrollment_activations a ON a.id::text=item->>'activation_id'
    LEFT JOIN LATERAL (SELECT private.external_enrollment_terms(a) AS terms WHERE a.id IS NOT NULL) ext ON true
    WHERE a.id IS NULL OR private.enrollment_has_grant(a) OR NOT EXISTS (
      SELECT FROM public.client_access ca WHERE ca.contact_id=a.contact_id AND ca.user_id=auth.uid()
        AND private.enrollment_identity_issue(a) IS NOT NULL
        AND EXISTS (SELECT FROM public.client_agreements g WHERE g.activation_id=a.id AND g.status IN ('sent','viewed')));
  RETURN result||jsonb_build_object('agreements',agreements,'enrollments',enrollments);
END $$;
REVOKE ALL ON FUNCTION private.client_onboarding_context() FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.client_onboarding_context() TO authenticated;
CREATE OR REPLACE FUNCTION public.my_onboarding_context()
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.client_onboarding_context()
$$;
-- The legacy staff table policy grants access to the record, not authority
-- to bypass the exact-price renderer or remove a second adult's signature.
CREATE FUNCTION private.guard_enrollment_contract_write()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
  IF current_user IN ('authenticated','anon') AND
     (NEW.activation_id IS NOT NULL OR (TG_OP='UPDATE' AND OLD.activation_id IS NOT NULL)
       OR EXISTS (SELECT FROM public.agreement_templates t WHERE t.document_type='client_contract'
         AND (t.id=NEW.agreement_template_id OR (TG_OP='UPDATE' AND t.id=OLD.agreement_template_id)))) THEN
    RAISE EXCEPTION 'Use the agreement actions on the enrollment to change this contract.' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_enrollment_contract_write() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_enrollment_contract_write BEFORE INSERT OR UPDATE ON public.client_agreements
  FOR EACH ROW EXECUTE FUNCTION private.guard_enrollment_contract_write();

CREATE POLICY enrollment_contract_reader ON public.client_agreements AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT private.active_staff_session()) OR activation_id IS NULL
    OR status IN ('signed','waived','declined')
    OR (status IN ('sent','viewed') AND private.agreement_signer_role(id)='primary_client'));

-- Linking a browser identity or clearing the private claim is an enrollment
-- action even when an old table policy would permit a raw staff update.
CREATE TRIGGER require_enrollment_account_link BEFORE UPDATE OF contact_id,user_id,membership_id,needs_onboarding_claim
  ON public.client_access FOR EACH ROW WHEN (OLD.membership_id IS NOT NULL OR NEW.membership_id IS NOT NULL)
  EXECUTE FUNCTION private.require_enrollment_terms_rpc();
CREATE TRIGGER require_enrollment_account_insert BEFORE INSERT ON public.client_access
  FOR EACH ROW WHEN (NEW.membership_id IS NOT NULL) EXECUTE FUNCTION private.require_enrollment_terms_rpc();
-- The agreement status must count exactly the requirements considered by
-- enrollment_gates_complete. Two plans can share both a currency and cadence.
-- Leave the reviewed deployed trigger, function, privileges and owner intact.
-- Recheck the target immediately before replacing the recovered version.
DO $install_sync$
DECLARE
  sync_hash text := encode(sha256(convert_to(pg_get_functiondef(
    'private.sync_client_agreement_to_activation()'::regprocedure),'UTF8')),'hex');
BEGIN
  IF sync_hash='5e4148550deeb2f5219e62551fdf2316784316ad77fa591a09b287936adb7db5' THEN
    RETURN;
  ELSIF sync_hash IS DISTINCT FROM '646c120c0795eead08e808b62ad6955c7bf84b25325ccdb31ffb275791391a37' THEN
    RAISE EXCEPTION 'Agreement sync changed during installation';
  END IF;

CREATE OR REPLACE FUNCTION private.sync_client_agreement_to_activation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  a public.journey_enrollment_activations;
  required_count integer;
  satisfied_count integer;
  declined boolean;
  issued boolean;
BEGIN
  IF NEW.activation_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO a FROM public.journey_enrollment_activations WHERE id=NEW.activation_id;

  -- A missing contract still counts as required. Each contact can have at
  -- most one agreement for a template.
  SELECT count(*), count(*) FILTER (WHERE private.agreement_signatures_satisfied(g)),
         bool_or(g.status='declined'), bool_or(g.status IN ('sent','viewed','signed','waived'))
    INTO required_count,satisfied_count,declined,issued
    FROM public.program_agreement_requirements r
    LEFT JOIN public.client_agreements g ON g.activation_id=a.id AND g.contact_id=a.contact_id
      AND g.agreement_template_id=r.agreement_template_id
    WHERE r.program_code=a.program_code AND r.active AND r.required
      AND (r.plan_code=a.plan_code OR (r.plan_code IS NULL AND a.program_code<>'holistic-foundations'))
      AND (r.billing_choice IS NULL OR r.billing_choice=a.billing_choice)
      AND (r.currency IS NULL OR r.currency=a.currency)
      AND (to_jsonb(r)->>'billing_interval_months' IS NULL OR
        to_jsonb(r)->>'billing_interval_months'=a.metadata#>>'{enrollment_plan,billing_interval_months}');

  -- Keep the existing fallback for other programs without explicit mappings.
  -- Foundations can never complete without a matching plan requirement.
  IF required_count=0 AND a.program_code<>'holistic-foundations' THEN
    SELECT count(*), count(*) FILTER (WHERE private.agreement_signatures_satisfied(g)),
           bool_or(g.status='declined'), bool_or(g.status IN ('sent','viewed','signed','waived'))
      INTO required_count,satisfied_count,declined,issued
      FROM public.client_agreements g JOIN public.agreement_templates t ON t.id=g.agreement_template_id
      WHERE g.activation_id=a.id AND (t.status<>'retired' OR g.status IN ('signed','waived'));
  END IF;

  IF NOT coalesce(declined,false) AND required_count>0 AND satisfied_count=required_count THEN
    UPDATE public.journey_enrollment_activations
      SET agreement_status='signed',agreement_signed_at=coalesce(agreement_signed_at,now()),
          agreement_completion_method=coalesce(agreement_completion_method,'revitalized_esign'),updated_at=now()
      WHERE id=a.id;
  ELSE
    UPDATE public.journey_enrollment_activations
      SET agreement_status=CASE WHEN declined THEN 'declined' WHEN issued THEN 'sent' ELSE 'not_sent' END,
          updated_at=now()
      WHERE id=a.id;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.sync_client_agreement_to_activation() FROM PUBLIC,anon,authenticated,service_role;
END $install_sync$;

-- Add a currency only when staff explicitly qualify a one-time catalog price.
-- Keep the 10–12 argument editor unchanged for all other saves. The original
-- routine authorizes programs.manage, checks the version, locks the row and
-- audits the price. Currency and its audit commit or roll back with that save.
CREATE FUNCTION private.staff_update_program(
  p_program_code text, p_expected_updated_at timestamptz, p_name text,
  p_program_type text, p_active boolean, p_commitment_months integer, p_duration_days integer,
  p_weekly_cents integer, p_monthly_cents integer, p_one_time_cents integer,
  p_description text, p_inclusions text[], p_currency text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  priced jsonb;
  saved public.program_catalog%ROWTYPE;
BEGIN
  priced:=private.staff_update_program(
    p_program_code,p_expected_updated_at,p_name,p_program_type,p_active,
    p_commitment_months,p_duration_days,p_weekly_cents,p_monthly_cents,p_one_time_cents,
    p_description,p_inclusions);
  IF p_one_time_cents IS NULL OR p_currency IS NULL OR p_currency NOT IN ('CAD','USD','GBP') THEN
    RAISE EXCEPTION 'Choose CAD, USD or GBP for a one-time program price.' USING ERRCODE='22023';
  END IF;
  UPDATE public.program_catalog SET pricing=pricing||jsonb_build_object('currency',p_currency)
    WHERE program_code=p_program_code AND nullif(btrim(pricing->>'currency'),'') IS NULL
    RETURNING * INTO saved;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The program currency is already set.' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.manual_override_audit
    (entity_type,action,permission_key,actor_user_id,actor_role,previous_value,new_value,reason)
  VALUES ('program_catalog','program_currency_set','programs.manage',auth.uid(),
    (SELECT role FROM public.staff_access WHERE user_id=auth.uid()),priced,to_jsonb(saved),
    'Set the currency for a one-time catalog price');
  RETURN to_jsonb(saved);
END $$;

CREATE FUNCTION public.staff_update_program(
  p_program_code text, p_expected_updated_at timestamptz, p_name text,
  p_program_type text, p_active boolean, p_commitment_months integer, p_duration_days integer,
  p_weekly_cents integer, p_monthly_cents integer, p_one_time_cents integer,
  p_description text, p_inclusions text[], p_currency text
) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.staff_update_program(
    p_program_code,p_expected_updated_at,p_name,p_program_type,p_active,
    p_commitment_months,p_duration_days,p_weekly_cents,p_monthly_cents,p_one_time_cents,
    p_description,p_inclusions,p_currency)
$$;
REVOKE ALL ON FUNCTION
  private.staff_update_program(text,timestamptz,text,text,boolean,integer,integer,integer,integer,integer,text,text[],text),
  public.staff_update_program(text,timestamptz,text,text,boolean,integer,integer,integer,integer,integer,text,text[],text)
FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION
  private.staff_update_program(text,timestamptz,text,text,boolean,integer,integer,integer,integer,integer,text,text[],text),
  public.staff_update_program(text,timestamptz,text,text,boolean,integer,integer,integer,integer,integer,text,text[],text)
TO authenticated;
COMMIT;
