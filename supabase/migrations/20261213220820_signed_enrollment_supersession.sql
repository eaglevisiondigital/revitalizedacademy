-- Forward migration after #333. Catalog and client data are deliberately out of scope.
-- Apply as one transaction using the migration runner.
-- Keep the original row and its signatures intact. A nullable column without a
-- default needs no UPDATE or table rewrite. Every original remains the sole
-- target of legacy (contact, template) upserts. A successor is a separate row.
ALTER TABLE public.client_agreements
  ADD COLUMN supersedes_agreement_id uuid REFERENCES public.client_agreements(id) ON DELETE RESTRICT,
  ADD CONSTRAINT client_agreement_distinct_predecessor CHECK (supersedes_agreement_id <> id);
CREATE UNIQUE INDEX client_agreements_original_per_template
  ON public.client_agreements(contact_id,agreement_template_id) WHERE supersedes_agreement_id IS NULL;
CREATE UNIQUE INDEX client_agreements_one_successor
  ON public.client_agreements(supersedes_agreement_id) WHERE supersedes_agreement_id IS NOT NULL;
CREATE UNIQUE INDEX client_agreements_one_replacement_per_activation
  ON public.client_agreements(activation_id) WHERE supersedes_agreement_id IS NOT NULL;
ALTER TABLE public.client_agreements DROP CONSTRAINT client_agreements_contact_id_agreement_template_id_key;

-- Preserve the installed billing, trial and complimentary checks. Change only
-- the conflict target of each existing writer and prevent automatic drafts
-- from rebinding a completed or partly signed original to another membership.
-- The installed backfill trigger delegates to the record helper. The earlier
-- recovered version writes directly. Only patch functions that actually upsert.
DO $version_writers$
DECLARE
  f record;
  source text;
  patched text;
  target constant text := '(contact_id,agreement_template_id)';
  mandatory integer := 0;
BEGIN
  FOR f IN
    SELECT p.oid,p.proname,n.nspname,p.prosrc
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname IN ('private','public') AND p.prokind='f'
      AND p.prosrc ~* 'insert\s+into\s+(public\.)?client_agreements\M'
      AND p.prosrc ~* 'on\s+conflict\s*(\(\s*(contact_id|agreement_template_id)\s*,|on\s+constraint\s+client_agreements_contact_id_agreement_template_id_key)'
  LOOP
    IF f.oid NOT IN (
        'private.backfill_agreement_requirement_record(uuid)'::regprocedure,
        'private.issue_required_agreements_for_membership()'::regprocedure,
        'public.issue_client_agreement(uuid,uuid,boolean)'::regprocedure,
        'private.prepare_approved_client_contract(uuid,uuid,jsonb,boolean)'::regprocedure
    ) THEN
      IF (f.nspname,f.proname) <> ('private','backfill_program_agreement_requirement')
          OR f.oid <> to_regprocedure('private.backfill_program_agreement_requirement()') THEN
        RAISE EXCEPTION 'Review unrecognized client agreement upsert in %', f.oid::regprocedure;
      END IF;
    ELSE
      mandatory:=mandatory+1;
    END IF;
    IF regexp_count(f.prosrc,'on conflict ?\(contact_id,agreement_template_id\) do update',1,'i')<>1
       OR length(f.prosrc)-length(replace(f.prosrc,target,''))<>length(target) THEN
      RAISE EXCEPTION 'Review changed agreement conflict target in %', f.oid::regprocedure;
    END IF;
    source:=pg_get_functiondef(f.oid);
    patched:=replace(source,target,target||' WHERE supersedes_agreement_id IS NULL');
    IF f.proname IN ('backfill_agreement_requirement_record','backfill_program_agreement_requirement',
                     'issue_required_agreements_for_membership') THEN
      IF regexp_count(f.prosrc,'updated_at=now\(\);')<>1
         OR f.prosrc NOT LIKE '%public.client_agreements.activation_id%' THEN
        RAISE EXCEPTION 'Review changed agreement provisioning in %', f.oid::regprocedure;
      END IF;
      patched:=replace(patched,'updated_at=now();',$guard$updated_at=now()
      WHERE public.client_agreements.status NOT IN ('signed','waived')
        AND public.client_agreements.signed_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.agreement_acceptances s
                        WHERE s.client_agreement_id=public.client_agreements.id AND s.accepted_terms);$guard$);
    END IF;
    EXECUTE patched;
  END LOOP;
  IF mandatory<>4 THEN RAISE EXCEPTION 'Review missing agreement upsert before enabling replacements'; END IF;
END $version_writers$;

-- Run as invoker to distinguish the controlled definer operation from direct
-- table writes. A supersession cannot be minted by client-supplied metadata.
CREATE FUNCTION private.guard_agreement_version() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
  predecessor text;
  prior public.client_agreements%rowtype;
  controlled boolean := current_user=pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid=TG_RELID));
BEGIN
  IF TG_OP<>'INSERT' THEN
    IF OLD.status='signed' OR OLD.signed_at IS NOT NULL THEN
      RAISE EXCEPTION 'Signed agreement is immutable' USING ERRCODE='42501';
    END IF;
    IF TG_OP='DELETE' THEN
      IF OLD.supersedes_agreement_id IS NOT NULL THEN
        RAISE EXCEPTION 'Replacement agreement is retained for audit' USING ERRCODE='42501';
      END IF;
      RETURN OLD;
    END IF;
    IF NEW.supersedes_agreement_id IS DISTINCT FROM OLD.supersedes_agreement_id THEN
      RAISE EXCEPTION 'Agreement lineage is immutable' USING ERRCODE='42501';
    END IF;
    IF OLD.supersedes_agreement_id IS NOT NULL THEN
      IF NOT controlled OR OLD.status NOT IN ('sent','viewed') OR NEW.status NOT IN ('viewed','declined','signed')
        OR (to_jsonb(NEW)-ARRAY['status','viewed_at','declined_at','signed_at','updated_at'])
           IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','viewed_at','declined_at','signed_at','updated_at'])
        OR (NEW.status='signed' AND (NEW.signed_at IS NULL OR NOT private.agreement_signatures_satisfied(NEW))) THEN
        RAISE EXCEPTION 'Replacement terms are immutable and require a fresh signature' USING ERRCODE='42501';
      END IF;
      RETURN NEW;
    END IF;
    IF NEW.activation_id IS NOT DISTINCT FROM OLD.activation_id THEN RETURN NEW; END IF;
  END IF;

  IF NEW.supersedes_agreement_id IS NOT NULL AND NOT controlled THEN
    RAISE EXCEPTION 'Use the authorized agreement replacement action' USING ERRCODE='42501';
  END IF;
  IF NEW.activation_id IS NOT NULL THEN
    SELECT a.metadata->>'supersedes_agreement_id' INTO predecessor
      FROM public.journey_enrollment_activations a WHERE a.id=NEW.activation_id;
  END IF;
  IF predecessor IS NULL AND NEW.supersedes_agreement_id IS NULL THEN RETURN NEW; END IF;

  SELECT g.* INTO prior FROM public.client_agreements g
    JOIN public.journey_enrollment_activations a ON a.id=NEW.activation_id AND a.contact_id=g.contact_id
    JOIN public.client_memberships m ON m.activation_id=a.id AND m.primary_contact_id=g.contact_id
    WHERE g.id=predecessor::uuid AND g.contact_id=NEW.contact_id AND m.id=NEW.membership_id
      AND g.activation_id<>a.id AND g.membership_id<>m.id
      AND g.status='signed' AND g.signed_at IS NOT NULL AND private.agreement_signatures_satisfied(g)
    FOR UPDATE OF g;
  IF NOT FOUND OR NOT controlled OR TG_OP<>'INSERT' THEN
    RAISE EXCEPTION 'Replacement agreement requires a signed predecessor and a separate enrollment' USING ERRCODE='42501';
  END IF;
  -- Membership provisioning (including later status changes and requirement
  -- backfills) must never create a second, generic draft on this activation.
  IF NEW.supersedes_agreement_id IS NULL AND NEW.status='not_sent' AND NEW.rendered_content_hash IS NULL THEN
    RETURN NULL;
  END IF;
  PERFORM private.require_production_enrollment_owner(NEW.contact_id);
  IF NEW.supersedes_agreement_id IS DISTINCT FROM prior.id OR NEW.status<>'sent'
     OR NEW.sent_at IS NOT NULL OR NEW.signed_at IS NOT NULL OR NEW.waived_at IS NOT NULL
     OR NEW.created_by IS DISTINCT FROM auth.uid() OR NEW.company_approved_by IS DISTINCT FROM auth.uid()
     OR NEW.rendered_content_text IS NULL OR NEW.rendered_content_hash IS DISTINCT FROM
        encode(sha256(convert_to(NEW.rendered_content_text,'UTF8')),'hex')
     OR NOT EXISTS (SELECT FROM public.agreement_templates t WHERE t.id=NEW.agreement_template_id
       AND t.status='published' AND t.document_type='client_contract' AND t.audience='client'
       AND t.content_hash=NEW.content_hash AND t.version=NEW.template_version AND t.agreement_key=NEW.agreement_key) THEN
    RAISE EXCEPTION 'A fresh approved replacement agreement is required' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_agreement_version() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER a_guard_agreement_version BEFORE INSERT OR UPDATE OR DELETE ON public.client_agreements
  FOR EACH ROW EXECUTE FUNCTION private.guard_agreement_version();

CREATE FUNCTION private.guard_agreement_acceptance_history() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
  IF TG_OP<>'INSERT' AND (OLD.accepted_terms OR EXISTS (
      SELECT FROM public.client_agreements g WHERE g.id=OLD.client_agreement_id
      AND (g.status='signed' OR g.signed_at IS NOT NULL OR g.supersedes_agreement_id IS NOT NULL))) THEN
    RAISE EXCEPTION 'An accepted signature is immutable' USING ERRCODE='42501';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF EXISTS (SELECT FROM public.client_agreements g WHERE g.id=NEW.client_agreement_id
             AND (g.status='signed' OR g.signed_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'Completed agreement signatures are immutable' USING ERRCODE='42501';
  END IF;
  IF EXISTS (SELECT FROM public.client_agreements g WHERE g.id=NEW.client_agreement_id
             AND g.supersedes_agreement_id IS NOT NULL)
     AND (TG_OP<>'INSERT' OR current_user<>pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid=TG_RELID))
       OR NEW.signed_by_user_id IS DISTINCT FROM auth.uid() OR NOT NEW.accepted_terms
       OR NOT EXISTS (SELECT FROM public.client_agreements g WHERE g.id=NEW.client_agreement_id
         AND g.status IN ('sent','viewed') AND g.contact_id=NEW.contact_id AND g.rendered_content_hash=NEW.content_hash
         AND private.agreement_signer_role(g.id)=NEW.signer_role)) THEN
    RAISE EXCEPTION 'Replacement signatures must come from the authenticated signer' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_agreement_acceptance_history() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_agreement_acceptance_history BEFORE INSERT OR UPDATE OR DELETE ON public.agreement_acceptances
  FOR EACH ROW EXECUTE FUNCTION private.guard_agreement_acceptance_history();

-- A zero statement can never be used to waive a bill. A dedicated grant,
-- its published offer and its current identity must all verify. Never
-- reinterpret an unset catalog price as a verified waiver.
CREATE FUNCTION private.verified_zero_enrollment(a public.journey_enrollment_activations)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF (a.payment_status='waived' AND a.currency='CAD' AND a.amount_cents=0 AND a.payment_waived_at IS NOT NULL
      AND a.access_status IN ('pending','active') AND private.enrollment_has_grant(a)) IS NOT TRUE
     OR NOT EXISTS (
       SELECT FROM public.client_access ca JOIN auth.users u ON u.id=ca.user_id
       JOIN public.contacts c ON c.id=ca.contact_id
       WHERE c.id=a.contact_id AND ca.status IN ('invited','onboarding','active') AND NOT ca.needs_onboarding_claim
         AND u.email_confirmed_at IS NOT NULL AND lower(trim(u.email))=lower(trim(c.email))
         AND (u.banned_until IS NULL OR u.banned_until<=now()) AND u.deleted_at IS NULL
         AND NOT EXISTS(SELECT FROM public.contacts other WHERE other.id<>c.id AND lower(trim(other.email))=lower(trim(c.email))))
  THEN RETURN false; END IF;
  IF a.metadata->>'source'='full_member_trial' THEN
    IF to_regprocedure('private.full_member_trial_offer_matches(public.client_agreements)') IS NULL THEN RETURN false; END IF;
    RETURN EXISTS (SELECT FROM public.client_agreements g WHERE g.activation_id=a.id AND g.contact_id=a.contact_id
      AND private.full_member_trial_offer_matches(g)
      AND (g.status IN ('not_sent','sent','viewed') OR (g.status='signed' AND private.full_member_trial_term_open(a))));
  END IF;
  IF to_regprocedure('private.complimentary_agreement_matches_offer(public.client_agreements)') IS NULL THEN RETURN false; END IF;
  RETURN EXISTS (SELECT FROM public.client_agreements g WHERE g.activation_id=a.id AND g.contact_id=a.contact_id
       AND g.status IN ('not_sent','sent','viewed','signed') AND private.complimentary_agreement_matches_offer(g))
     AND (private.complimentary_enrollment_grant_is_valid(a) OR private.justyn_founder_comp_waiver_is_valid(a)
          OR private.elle_founder_comp_waiver_is_valid(a) OR private.complimentary_course_trial_grant_is_valid(a,true));
END $$;
REVOKE ALL ON FUNCTION private.verified_zero_enrollment(public.journey_enrollment_activations)
  FROM PUBLIC,anon,authenticated,service_role;


-- This is a new enrollment, not an amendment of the signed evidence. Review
-- and commit are separately authenticated. A successful commit is atomic.
CREATE TABLE private.enrollment_supersession_reviews (
  review_hash text PRIMARY KEY CHECK (review_hash ~ '^[a-f0-9]{64}$'),
  actor_id uuid NOT NULL REFERENCES auth.users(id),
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  original_agreement_id uuid NOT NULL REFERENCES public.client_agreements(id),
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 12 AND 1000),
  old_terms jsonb NOT NULL,
  new_terms jsonb NOT NULL,
  reviewed_content_hash text NOT NULL
);
CREATE INDEX supersession_review_contact ON private.enrollment_supersession_reviews(contact_id,reviewed_at);
CREATE TABLE private.enrollment_supersessions (
  review_hash text PRIMARY KEY REFERENCES private.enrollment_supersession_reviews(review_hash),
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  actor_id uuid NOT NULL REFERENCES auth.users(id),
  superseded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  status text NOT NULL DEFAULT 'superseded' CHECK (status='superseded'),
  original_agreement_id uuid NOT NULL UNIQUE REFERENCES public.client_agreements(id),
  agreement_id uuid NOT NULL UNIQUE REFERENCES public.client_agreements(id),
  original_activation_id uuid NOT NULL UNIQUE REFERENCES public.journey_enrollment_activations(id),
  activation_id uuid NOT NULL UNIQUE REFERENCES public.journey_enrollment_activations(id),
  original_row_digest text NOT NULL,
  acceptance_digest text NOT NULL,
  CHECK (original_agreement_id<>agreement_id AND original_activation_id<>activation_id)
);
CREATE INDEX supersession_contact ON private.enrollment_supersessions(contact_id,superseded_at);
ALTER TABLE private.enrollment_supersession_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.enrollment_supersessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.enrollment_supersession_reviews,private.enrollment_supersessions
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.keep_supersession_audit() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  RAISE EXCEPTION 'Signed enrollment history is append-only.' USING ERRCODE='42501';
END $$;
REVOKE ALL ON FUNCTION private.keep_supersession_audit() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER keep_supersession BEFORE UPDATE OR DELETE ON private.enrollment_supersessions
  FOR EACH ROW EXECUTE FUNCTION private.keep_supersession_audit();
CREATE TRIGGER keep_supersession_review BEFORE UPDATE OR DELETE ON private.enrollment_supersession_reviews
  FOR EACH ROW EXECUTE FUNCTION private.keep_supersession_audit();

-- The initial production deposit RPC still requires unsigned, pending terms.
-- Only the new pending activation uses it. Once the replacement is assigned,
-- all ordinary correction paths must also regard this successor as locked.
ALTER FUNCTION private.enrollment_terms_locked(public.journey_enrollment_activations)
  RENAME TO terms_locked_before_supersession;
CREATE FUNCTION private.enrollment_terms_locked(a public.journey_enrollment_activations)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT private.terms_locked_before_supersession(a)
    OR EXISTS (SELECT FROM private.enrollment_supersessions s
               WHERE s.activation_id=a.id OR s.original_activation_id=a.id)
$$;
REVOKE ALL ON FUNCTION private.enrollment_terms_locked(public.journey_enrollment_activations)
  FROM PUBLIC,anon,authenticated,service_role;

-- The two enrollment identities and commercial terms must not drift even
-- through a generic privileged writer. Only the successor can progress.
CREATE FUNCTION private.guard_supersession_activation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.metadata ? 'supersedes_agreement_id' THEN
      PERFORM private.require_production_enrollment_owner(NEW.contact_id);
      IF NOT EXISTS (SELECT FROM public.client_agreements g
          WHERE g.id=(NEW.metadata->>'supersedes_agreement_id')::uuid AND g.contact_id=NEW.contact_id
            AND g.status='signed' AND g.signed_at IS NOT NULL AND g.activation_id<>NEW.id) THEN
        RAISE EXCEPTION 'Missing signed predecessor.' USING ERRCODE='42501';
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.metadata->>'supersedes_agreement_id' IS DISTINCT FROM NEW.metadata->>'supersedes_agreement_id'
     OR EXISTS (SELECT FROM private.enrollment_supersessions WHERE original_activation_id=OLD.id)
     OR (OLD.metadata ? 'supersedes_agreement_id' AND
        (OLD.contact_id,OLD.journey_id,OLD.journey_step_id,OLD.program_code,OLD.program_name,OLD.plan_code,
         OLD.plan_price_id,OLD.market_code,OLD.merchant_route,OLD.billing_choice,OLD.billing_cadence,
         OLD.amount_cents,OLD.currency,OLD.commitment_months,OLD.coverage_months,
         OLD.minimum_contract_amount_cents,OLD.post_commitment_behavior,OLD.metadata)
        IS DISTINCT FROM
        (NEW.contact_id,NEW.journey_id,NEW.journey_step_id,NEW.program_code,NEW.program_name,NEW.plan_code,
         NEW.plan_price_id,NEW.market_code,NEW.merchant_route,NEW.billing_choice,NEW.billing_cadence,
         NEW.amount_cents,NEW.currency,NEW.commitment_months,NEW.coverage_months,
         NEW.minimum_contract_amount_cents,NEW.post_commitment_behavior,NEW.metadata)) THEN
    RAISE EXCEPTION 'Supersession history and replacement terms are immutable.' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_supersession_activation() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_supersession_activation BEFORE INSERT OR UPDATE ON public.journey_enrollment_activations
  FOR EACH ROW EXECUTE FUNCTION private.guard_supersession_activation();

-- Receipts are real payments. A future installment is never due early.
-- No customer token or amount is encoded in the authenticated statement URL.
CREATE FUNCTION private.replacement_balance(terms jsonb, paid bigint, as_of_date date)
RETURNS jsonb LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
  SELECT jsonb_build_object('supersession',true,
    'balance_cents',greatest((terms->>'total_cents')::bigint-paid,0),
    'due_today_cents',greatest((terms->>'deposit_cents')::bigint+
      coalesce(sum((d->>'amount_cents')::integer),0)-paid,0))
  FROM jsonb_array_elements(terms->'schedule') d WHERE (d->>'due_date')::date<=as_of_date
$$;
REVOKE ALL ON FUNCTION private.replacement_balance(jsonb,bigint,date) FROM PUBLIC,anon,authenticated,service_role;
-- Keep the existing entitlement, offer and invitation checks in the onboarding
-- context. Hide a superseded document only in the current action list.
ALTER FUNCTION private.client_onboarding_context() RENAME TO onboarding_before_supersession;
REVOKE ALL ON FUNCTION private.onboarding_before_supersession() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.client_onboarding_context()
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE ctx jsonb:=private.onboarding_before_supersession();
BEGIN
  RETURN ctx||jsonb_build_object(
    'agreements',(SELECT coalesce(jsonb_agg(item ORDER BY pos),'[]'::jsonb)
      FROM jsonb_array_elements(ctx->'agreements') WITH ORDINALITY x(item,pos)
      WHERE NOT EXISTS(SELECT FROM private.enrollment_supersessions s
        WHERE s.original_agreement_id=(item->>'client_agreement_id')::uuid)),
    'enrollments',(SELECT coalesce(jsonb_agg(item ORDER BY pos),'[]'::jsonb)
      FROM jsonb_array_elements(ctx->'enrollments') WITH ORDINALITY x(item,pos)
      WHERE NOT EXISTS(SELECT FROM private.enrollment_supersessions s
        WHERE s.original_activation_id=(item->>'activation_id')::uuid)));
END $$;

ALTER FUNCTION private.production_client_enrollment_state(uuid) RENAME TO enrollment_state_before_supersession;
REVOKE ALL ON FUNCTION private.enrollment_state_before_supersession(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.production_client_enrollment_state(p_contact_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE ctx jsonb:=private.enrollment_state_before_supersession(p_contact_id); history jsonb;
  a public.journey_enrollment_activations;
  verified boolean;
BEGIN
  IF ctx->>'payment_status'='waived' AND ctx->>'amount_cents'='0' THEN
    SELECT * INTO a FROM public.journey_enrollment_activations WHERE id=(ctx->>'activation_id')::uuid AND contact_id=p_contact_id;
    verified:=coalesce(private.verified_zero_enrollment(a),false);
    RETURN ctx||jsonb_build_object('verified_zero_due',verified,'signing_blocker',
      CASE WHEN verified THEN ctx->>'signing_blocker'
      ELSE coalesce(private.enrollment_identity_issue(a),'Verify the trial or complimentary offer and its account before signing. No payment should be requested.') END);
  END IF;
  SELECT jsonb_build_object('status',s.status,'original_agreement_id',s.original_agreement_id,
    'agreement_id',s.agreement_id,'reason',r.reason,'superseded_at',s.superseded_at,
    'actor_id',s.actor_id,'actor',(SELECT display_name FROM public.staff_access WHERE user_id=s.actor_id),'old_program_name',r.old_terms->>'program_name',
    'old_terms',r.old_terms,'new_terms',r.new_terms)
  INTO history FROM private.enrollment_supersessions s
  JOIN private.enrollment_supersession_reviews r USING(review_hash)
  WHERE s.activation_id=(ctx->>'activation_id')::uuid AND s.contact_id=p_contact_id;
  IF history IS NULL THEN RETURN ctx; END IF;
  RETURN ctx||jsonb_build_object('supersession',history,'terms_locked',true);
END $$;
REVOKE ALL ON FUNCTION private.client_onboarding_context(),private.production_client_enrollment_state(uuid)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.client_onboarding_context(),private.production_client_enrollment_state(uuid)
  TO authenticated;


-- Validate and render from the authorized catalog and its exact published
-- contract. No custom price, free-form merge values, or signer identity input.
CREATE FUNCTION private.signed_enrollment_supersession(
  p_contact_id uuid, p_activation_id uuid, p_plan_code text, p_deposit_cents integer,
  p_frequency text, p_installment_count integer, p_first_due_date date, p_reason text,
  p_commit boolean, p_review_hash text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
<<op>>
DECLARE
  actor uuid:=auth.uid();
  approver text;
  member_name text;
  original public.journey_enrollment_activations;
  replacement public.journey_enrollment_activations;
  old_member public.client_memberships;
  new_member public.client_memberships;
  account public.client_access;
  signed_doc public.client_agreements;
  template public.agreement_templates;
  agreement_id_new uuid;
  program public.program_catalog;
  allowed uuid[];
  plan jsonb;
  terms jsonb;
  old_terms jsonb;
  new_terms jsonb;
  fields jsonb;
  content text;
  content_digest text;
  original_digest text;
  acceptance_digest text;
  appendix text;
  installment_text text;
  reason text:=btrim(p_reason);
  review_id text;
  audit jsonb;
  state_after jsonb;
BEGIN
  PERFORM private.require_production_enrollment_owner(p_contact_id);
  IF p_commit IS NULL OR (p_commit AND (p_review_hash IS NULL OR p_review_hash !~ '^[0-9a-f]{64}$'))
     OR (NOT p_commit AND p_review_hash IS NOT NULL) OR reason IS NULL
     OR length(reason) NOT BETWEEN 12 AND 1000 OR length(regexp_replace(reason,'[[:space:]]','','g'))<6 THEN
    RAISE EXCEPTION 'Review the terms and enter a specific correction reason (12–1000 characters).' USING ERRCODE='22023';
  END IF;
  SELECT nullif(btrim(display_name),'') INTO approver FROM public.staff_access
    WHERE user_id=actor AND status='active' FOR SHARE;
  SELECT nullif(btrim(concat_ws(' ',first_name,last_name)),'') INTO member_name
    FROM public.contacts WHERE id=p_contact_id FOR UPDATE;
  IF member_name IS NULL OR approver IS NULL OR NOT private.production_client_agreement_publication_released() THEN
    RAISE EXCEPTION 'A named client, named approver and released contract publication are required.' USING ERRCODE='42501';
  END IF;
  -- Same lock order as assignment and signing. A stale second submit never
  -- selects the new enrollment and cannot record a second payment.
  SELECT * INTO original FROM public.journey_enrollment_activations WHERE contact_id=p_contact_id
    ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF original.id IS NULL OR original.id IS DISTINCT FROM p_activation_id OR original.access_status<>'pending'
     OR original.agreement_status<>'signed' OR original.agreement_signed_at IS NULL
     OR original.payment_status<>'pending' OR original.paid_at IS NOT NULL OR original.payment_waived_at IS NOT NULL
     OR original.provider_subscription_id IS NOT NULL OR original.provider_payment_id IS NOT NULL
     OR original.payment_reference IS NOT NULL OR original.payment_url IS NOT NULL
     OR private.enrollment_has_grant(original) OR private.enrollment_payment_satisfied(original)
     OR EXISTS (SELECT FROM private.external_enrollment_deposits WHERE activation_id=original.id)
     OR EXISTS (SELECT FROM public.payment_records WHERE activation_id=original.id)
     OR EXISTS (SELECT FROM private.payment_requests r WHERE (r.activation_id=original.id
         OR (r.contact_id=p_contact_id AND r.product='program_plan' AND r.activation_id IS NULL))
         AND r.status<>'voided')
     OR EXISTS (SELECT FROM private.enrollment_supersessions WHERE original_activation_id=original.id) THEN
    RAISE EXCEPTION 'Reopen the current signed enrollment. Only pending access with no payment, waiver, grant or live payment request can be replaced.' USING ERRCODE='22023';
  END IF;
  SELECT * INTO signed_doc FROM public.client_agreements WHERE activation_id=original.id AND contact_id=p_contact_id
    AND status='signed' FOR UPDATE;
  SELECT * INTO old_member FROM public.client_memberships WHERE activation_id=original.id
    AND primary_contact_id=p_contact_id FOR UPDATE;
  SELECT * INTO account FROM public.client_access WHERE contact_id=p_contact_id
    AND membership_id=old_member.id FOR UPDATE;
  IF signed_doc.id IS NULL OR signed_doc.signed_at IS NULL OR signed_doc.required_client_signatures<>1
     OR signed_doc.membership_id IS DISTINCT FROM old_member.id OR old_member.id IS NULL
     OR old_member.status<>'pending' OR account.status IS DISTINCT FROM 'onboarding'
     OR account.activated_at IS NOT NULL OR account.user_id IS NULL OR account.user_id=actor
     OR account.needs_onboarding_claim IS NOT FALSE OR private.enrollment_identity_issue(original) IS NOT NULL
     OR private.agreement_signatures_satisfied(signed_doc) IS NOT TRUE
     OR signed_doc.rendered_content_text IS NULL OR signed_doc.rendered_content_hash IS DISTINCT FROM
          encode(sha256(convert_to(signed_doc.rendered_content_text,'UTF8')),'hex')
     OR EXISTS (SELECT FROM public.client_agreements g WHERE g.activation_id=original.id AND g.id<>signed_doc.id)
     OR EXISTS (SELECT FROM public.client_memberships m WHERE m.primary_contact_id=p_contact_id AND m.id<>old_member.id
        AND m.status IN ('pending','active','paused'))
     OR EXISTS (SELECT FROM public.client_access ca WHERE ca.membership_id=old_member.id AND ca.contact_id<>p_contact_id)
     OR EXISTS (SELECT FROM private.agreement_signer_invitations i WHERE i.agreement_id=signed_doc.id AND i.revoked_at IS NULL)
     OR EXISTS (SELECT FROM public.notification_delivery_jobs d WHERE d.client_agreement_id=signed_doc.id
        AND d.status IN ('queued','processing','failed','blocked')) THEN
    RAISE EXCEPTION 'A single signed agreement, verified primary signer and pending membership without other claims are required.' USING ERRCODE='22023';
  END IF;
  SELECT encode(sha256(convert_to(to_jsonb(s)::text,'UTF8')),'hex') INTO acceptance_digest
    FROM public.agreement_acceptances s WHERE s.client_agreement_id=signed_doc.id AND s.accepted_terms
      AND s.signed_by_user_id=account.user_id AND s.signer_role='primary_client'
      AND s.content_hash=signed_doc.rendered_content_hash FOR SHARE;
  IF acceptance_digest IS NULL THEN
    RAISE EXCEPTION 'The original acceptance does not match the verified member and contract.' USING ERRCODE='42501';
  END IF;
  original_digest:=encode(sha256(convert_to(to_jsonb(signed_doc)::text,'UTF8')),'hex');

  SELECT * INTO program FROM public.program_catalog
    WHERE 'catalog:'||program_code||':one_time'=p_plan_code AND active FOR SHARE;
  SELECT value INTO plan FROM jsonb_array_elements(private.production_client_plan_options(p_contact_id)->'plans')
    WHERE value->>'plan_code'=p_plan_code;
  IF program.program_code IS NULL OR plan IS NULL OR program.program_code=original.program_code
     OR program.default_commitment_months IS NULL OR program.default_commitment_months<1
     OR (plan @> '{"catalog_only":true,"billing_cadence":"one_time","eligibility":{"eligible":true}}') IS NOT TRUE
     OR plan->>'program_code' IS DISTINCT FROM program.program_code
     OR plan->>'currency' IS NULL OR plan->>'currency' IS DISTINCT FROM original.currency
     OR plan->>'market_code' IS DISTINCT FROM original.market_code
     OR plan->>'currency' IS DISTINCT FROM (CASE original.market_code WHEN 'CA' THEN 'CAD' WHEN 'US' THEN 'USD' WHEN 'GB' THEN 'GBP' END)
     OR (plan->>'catalog_cents')::int IS DISTINCT FROM (program.pricing->>'one_time_cents')::int THEN
    RAISE EXCEPTION 'Choose a different active program with a fixed total in the current market currency.' USING ERRCODE='22023';
  END IF;
  replacement.contact_id:=p_contact_id;
  replacement.program_code:=program.program_code;
  replacement.program_name:=program.name;
  replacement.market_code:=original.market_code;
  replacement.currency:=plan->>'currency';
  replacement.amount_cents:=(plan->>'catalog_cents')::int;
  replacement.commitment_months:=program.default_commitment_months;
  replacement.billing_choice:='one_time';
  replacement.metadata:=jsonb_build_object('enrollment_plan',plan,'supersedes_agreement_id',signed_doc.id);
  IF p_deposit_cents IS NULL OR p_deposit_cents<=0 OR p_deposit_cents>=replacement.amount_cents
     OR p_first_due_date IS NULL OR p_first_due_date<=current_date THEN
    RAISE EXCEPTION 'Record the actual partial payment and choose a future first installment date.' USING ERRCODE='22023';
  END IF;
  terms:=private.external_enrollment_plan(replacement,p_deposit_cents,p_frequency,p_installment_count,
    p_first_due_date,p_deposit_cents,NULL,0,NULL);
  PERFORM 1 FROM public.program_agreement_requirements r WHERE r.program_code=program.program_code FOR SHARE;
  allowed:=private.enrollment_template_ids(replacement,'{}'::jsonb);
  IF cardinality(allowed) IS DISTINCT FROM 1 OR NOT EXISTS (
       SELECT FROM public.program_agreement_requirements r
       WHERE r.program_code=program.program_code AND r.agreement_template_id=allowed[1]
         AND r.active AND r.required AND r.billing_choice=replacement.billing_choice
         AND r.currency=replacement.currency AND r.plan_code IS NULL AND r.billing_interval_months IS NULL)
     OR (SELECT count(*) FROM public.program_agreement_requirements r
       WHERE r.program_code=program.program_code AND r.active AND r.required AND r.plan_code IS NULL
         AND (r.billing_choice IS NULL OR r.billing_choice=replacement.billing_choice)
         AND (r.currency IS NULL OR r.currency=replacement.currency)
         AND private.agreement_requirement_matches_price(r,replacement.plan_price_id))<>1 THEN
    RAISE EXCEPTION 'One required, published client contract must match the program, fixed price and currency.' USING ERRCODE='22023';
  END IF;
  SELECT * INTO template FROM public.agreement_templates WHERE id=allowed[1]
    AND status='published' AND audience='client' AND document_type='client_contract' FOR SHARE;
  IF template.id IS NULL OR template.content_text IS NULL OR
     (strpos(template.content_text,'{{appendix_a_plan_structure}}')=0
      AND strpos(template.content_text,'{{payment_schedule}}')=0) THEN
    RAISE EXCEPTION 'The published contract must include the payment schedule or plan appendix.' USING ERRCODE='22023';
  END IF;
  IF template.merge_schema->'required' ? 'billing_interval_months' AND p_frequency<>'monthly' THEN
    RAISE EXCEPTION 'This agreement requires monthly billing. Choose a monthly installment schedule.' USING ERRCODE='22023';
  END IF;
  SELECT string_agg((d->>'due_date')||' · '||replacement.currency||' '||
    to_char((d->>'amount_cents')::numeric/100,'FM9999999990.00'), E'\n' ORDER BY pos)
    INTO installment_text FROM jsonb_array_elements(terms->'schedule') WITH ORDINALITY x(d,pos);
  appendix:=format(E'%s · Total %s %s\nPaid externally %s %s\nBalance %s %s in %s %s installments\n%s',
    program.name,replacement.currency,to_char(replacement.amount_cents/100.0,'FM9999999990.00'),
    replacement.currency,to_char(p_deposit_cents/100.0,'FM9999999990.00'),replacement.currency,
    to_char((replacement.amount_cents-p_deposit_cents)/100.0,'FM9999999990.00'),p_installment_count,p_frequency,installment_text);
  fields:=jsonb_build_object('client_name',member_name,'program_level',program.name,'program_name',program.name,
    'term_duration',replacement.commitment_months||' months','effective_date',current_date,
    'company_approval_date',current_date,'company_approver_name',approver,
    'good_faith_deposit',replacement.currency||' '||to_char(p_deposit_cents/100.0,'FM9999999990.00'),
    'billing_interval_months',CASE WHEN p_frequency='monthly' THEN 1 END,
    'adjusted_billing_payment',CASE WHEN p_frequency='monthly' AND
      (replacement.amount_cents-p_deposit_cents)%p_installment_count=0 THEN
      replacement.currency||' '||to_char((terms#>>'{schedule,0,amount_cents}')::numeric/100,'FM9999999990.00')
      ELSE 'See payment schedule' END,
    'secondary_client_name','','secondary_client_clause','','special_conditions','',
    'appendix_a_plan_structure',appendix,'payment_schedule',appendix);
  fields:=fields||jsonb_build_object('monthly_fee',fields->>'adjusted_billing_payment',
                                     'adjusted_monthly_payment',fields->>'adjusted_billing_payment');
  PERFORM private.validate_agreement_merge_values(template.merge_schema,fields);
  content:=private.render_agreement_content(template.content_text,fields);
  IF content IS NULL OR strpos(content,appendix)=0 OR strpos(content,'{{')>0 THEN
    RAISE EXCEPTION 'The replacement cannot be rendered with the approved schedule. Review the template.' USING ERRCODE='22023';
  END IF;
  content_digest:=encode(sha256(convert_to(content,'UTF8')),'hex');
  old_terms:=jsonb_build_object('activation_id',original.id,'membership_id',old_member.id,
    'program_name',original.program_name,'program_code',original.program_code,'plan_code',original.plan_code,
    'price_id',original.plan_price_id,'amount_cents',original.amount_cents,'currency',original.currency,
    'cadence',original.billing_cadence,'commitment_months',original.commitment_months,
    'plan',original.metadata->'enrollment_plan','template_id',signed_doc.agreement_template_id,
    'version',signed_doc.template_version,'signed_hash',signed_doc.rendered_content_hash,
    'signed_at',signed_doc.signed_at,'payment_status',original.payment_status);
  new_terms:=terms||jsonb_build_object('program_code',program.program_code,'program_name',program.name,
    'commitment_months',replacement.commitment_months,'plan',plan,'template_id',template.id,
    'template_hash',template.content_hash,'version',template.version,'effective_date',current_date);
  IF NOT p_commit THEN
    review_id:=encode(sha256(convert_to(gen_random_uuid()::text||content_digest,'UTF8')),'hex');
    INSERT INTO private.enrollment_supersession_reviews(review_hash,actor_id,contact_id,original_agreement_id,
      reason,old_terms,new_terms,reviewed_content_hash)
      VALUES(review_id,actor,p_contact_id,signed_doc.id,reason,old_terms,new_terms,content_digest);
    RETURN terms||jsonb_build_object('original_agreement_id',signed_doc.id,'program_name',program.name,
      'balance_cents',replacement.amount_cents-p_deposit_cents,'contract_name',template.name,
      'contract_version',template.version,'rendered_content_text',content,'review_hash',review_id);
  END IF;
  IF NOT EXISTS (SELECT FROM private.enrollment_supersession_reviews r
     WHERE r.review_hash=p_review_hash AND r.actor_id=actor AND r.contact_id=p_contact_id
       AND r.reviewed_at>clock_timestamp()-interval '30 minutes' AND r.original_agreement_id=signed_doc.id
       AND r.reason=op.reason AND r.old_terms=op.old_terms AND r.new_terms=op.new_terms AND r.reviewed_content_hash=content_digest)
  THEN
    RAISE EXCEPTION 'Review expired or terms changed. Review the replacement again.' USING ERRCODE='40001';
  END IF;


  -- Do not reuse an activation or membership: a valid old acceptance must
  -- never satisfy a replacement. Retain the existing journey and verified identity.
  INSERT INTO public.journey_enrollment_activations(contact_id,journey_id,journey_step_id,
      program_code,program_name,market_code,billing_choice,amount_cents,currency,commitment_months,
      metadata,created_by,created_at)
    VALUES(p_contact_id,original.journey_id,original.journey_step_id,program.program_code,program.name,
      replacement.market_code,'one_time',replacement.amount_cents,replacement.currency,
      replacement.commitment_months,replacement.metadata,actor,clock_timestamp())
    RETURNING * INTO replacement;
  -- The normal provisioning trigger creates the pending membership and binds
  -- client_access to it. Never relink the identity by guessing an email address.
  UPDATE public.client_memberships m SET market_code=replacement.market_code,
      metadata=m.metadata||jsonb_build_object('enrollment_plan',plan),
      assigned_coach_id=coalesce(old_member.assigned_coach_id,m.assigned_coach_id),updated_at=now()
    WHERE m.activation_id=replacement.id AND m.primary_contact_id=p_contact_id
      AND m.household_id=old_member.household_id AND m.status='pending' RETURNING * INTO new_member;
  IF new_member.id IS NULL OR NOT EXISTS (
    SELECT FROM public.client_access ca WHERE ca.contact_id=p_contact_id AND ca.membership_id=new_member.id
      AND ca.user_id=account.user_id AND ca.status='onboarding' AND NOT ca.needs_onboarding_claim
      AND ca.activated_at IS NULL) OR private.enrollment_identity_issue(replacement) IS NOT NULL THEN
    RAISE EXCEPTION 'The pending replacement could not retain the current verified member.' USING ERRCODE='42501';
  END IF;
  UPDATE public.client_memberships SET status='cancelled',ends_at=now(),updated_at=now()
    WHERE id=old_member.id AND status='pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'Original membership changed.' USING ERRCODE='40001'; END IF;
  UPDATE public.journey_enrollment_activations SET payment_status='cancelled',updated_at=now()
    WHERE id=original.id AND payment_status='pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'Original payment changed.' USING ERRCODE='40001'; END IF;

  PERFORM private.record_external_enrollment_deposit(p_contact_id,replacement.id,p_plan_code,
    p_deposit_cents,p_frequency,p_installment_count,p_first_due_date,p_deposit_cents,NULL,0,NULL,replacement.amount_cents);
  IF NOT EXISTS (SELECT FROM private.external_enrollment_deposits d
      WHERE d.activation_id=replacement.id AND d.terms=op.terms AND d.recorded_by=actor) THEN
    RAISE EXCEPTION 'Recorded payment differs from reviewed terms.' USING ERRCODE='40001';
  END IF;
  -- NULL sent_at prevents the dedicated invitation. The delivery guard
  -- keeps the two inbox notices local through the audit insert.
  INSERT INTO public.client_agreements(contact_id,membership_id,activation_id,agreement_template_id,
      agreement_key,template_version,content_hash,status,sent_at,created_by,merge_values,rendered_content_text,
      rendered_content_hash,company_approved_by,company_approved_at,company_approver_name,
      required_client_signatures,supersedes_agreement_id)
    VALUES(p_contact_id,new_member.id,replacement.id,template.id,template.agreement_key,template.version,
      template.content_hash,'sent',NULL,actor,fields,content,content_digest,actor,now(),approver,1,signed_doc.id)
    RETURNING id INTO agreement_id_new;
  PERFORM private.bind_assigned_enrollment(agreement_id_new);

  INSERT INTO private.enrollment_supersessions(review_hash,contact_id,actor_id,original_agreement_id,
    agreement_id,original_activation_id,activation_id,original_row_digest,acceptance_digest)
    VALUES(p_review_hash,p_contact_id,actor,signed_doc.id,agreement_id_new,original.id,replacement.id,
      original_digest,acceptance_digest);
  audit:=jsonb_build_object('status','superseded','review_hash',p_review_hash,
    'original_agreement_id',signed_doc.id,'agreement_id',agreement_id_new,'original_activation_id',original.id,
    'activation_id',replacement.id,'previous',old_terms,'replacement',new_terms,'reason',reason);
  INSERT INTO public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata) VALUES
    (p_contact_id,'signed_enrollment_superseded','Original agreement superseded and preserved',actor,audit),
    (p_contact_id,'replacement_agreement_assigned','Replacement awaiting member signature',actor,audit);
  state_after:=private.production_client_enrollment_state(p_contact_id);
  IF state_after->>'activation_id' IS DISTINCT FROM replacement.id::text
     OR state_after->>'payment_status' IS DISTINCT FROM 'paid'
     OR state_after->>'agreement_status' IS DISTINCT FROM 'sent'
     OR state_after->>'member_access' IS DISTINCT FROM 'onboarding'
     OR state_after->>'signing_blocker' IS NOT NULL
     OR state_after#>>'{external_payment,due_today_cents}' IS DISTINCT FROM '0'
     OR state_after->>'terms_locked' IS DISTINCT FROM 'true'
     OR EXISTS (SELECT FROM public.agreement_acceptances WHERE client_agreement_id=agreement_id_new)
     OR NOT EXISTS (SELECT FROM public.client_agreements g WHERE g.id=signed_doc.id AND to_jsonb(g)=to_jsonb(signed_doc))
     OR NOT EXISTS (SELECT FROM public.agreement_acceptances s WHERE s.client_agreement_id=signed_doc.id
       AND encode(sha256(convert_to(to_jsonb(s)::text,'UTF8')),'hex')=acceptance_digest)
  THEN
    RAISE EXCEPTION 'Replacement, payment, account or signature verification failed. No correction was saved.' USING ERRCODE='40001';
  END IF;
  RETURN audit-ARRAY['previous','replacement','reason'];
END $$;

CREATE FUNCTION public.preview_signed_enrollment_supersession(
  p_contact_id uuid,p_activation_id uuid,p_plan_code text,p_deposit_cents integer,p_frequency text,
  p_installment_count integer,p_first_due_date date,p_reason text)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.signed_enrollment_supersession(p_contact_id,p_activation_id,p_plan_code,p_deposit_cents,
    p_frequency,p_installment_count,p_first_due_date,p_reason,false,NULL)
$$;
CREATE FUNCTION public.supersede_signed_enrollment(
  p_contact_id uuid,p_activation_id uuid,p_plan_code text,p_deposit_cents integer,p_frequency text,
  p_installment_count integer,p_first_due_date date,p_reason text,p_review_hash text)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.signed_enrollment_supersession(p_contact_id,p_activation_id,p_plan_code,p_deposit_cents,
    p_frequency,p_installment_count,p_first_due_date,p_reason,true,p_review_hash)
$$;
REVOKE ALL ON FUNCTION
  public.preview_signed_enrollment_supersession(uuid,uuid,text,integer,text,integer,date,text),
  public.supersede_signed_enrollment(uuid,uuid,text,integer,text,integer,date,text,text),
  private.signed_enrollment_supersession(uuid,uuid,text,integer,text,integer,date,text,boolean,text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION
  public.preview_signed_enrollment_supersession(uuid,uuid,text,integer,text,integer,date,text),
  public.supersede_signed_enrollment(uuid,uuid,text,integer,text,integer,date,text,text),
  private.signed_enrollment_supersession(uuid,uuid,text,integer,text,integer,date,text,boolean,text)
  TO authenticated;

-- The standard signer RPC is the only route for acceptance. Associate its
-- events with the immutable review. The member never receives staff notes.
CREATE FUNCTION private.audit_replacement_signature() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  INSERT INTO public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
    SELECT NEW.contact_id,'replacement_agreement_'||NEW.status,'Replacement agreement '||NEW.status,
      auth.uid(),jsonb_build_object('review_hash',s.review_hash,'original_agreement_id',s.original_agreement_id,
        'agreement_id',NEW.id,'activation_id',s.activation_id,'status',NEW.status)
    FROM private.enrollment_supersessions s WHERE s.agreement_id=NEW.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'No matching audited replacement.' USING ERRCODE='42501'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.audit_replacement_signature() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER audit_replacement_signature AFTER UPDATE OF status ON public.client_agreements
  FOR EACH ROW WHEN (NEW.supersedes_agreement_id IS NOT NULL AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION private.audit_replacement_signature();

-- A portal-only assignment (sent_at IS NULL) suppresses the dedicated
-- invitation but the generic agreement and onboarding notifications also
-- fan out to email, SMS and push. Keep the inbox entries. Suppress outbound
-- jobs only while the signed correction RPC is provisioning the replacement,
-- before it seals that activation in the append-only supersession ledger.
-- Ordinary notifications, later signing and activation keep normal delivery.
CREATE FUNCTION private.guard_supersession_delivery() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF EXISTS (
    SELECT FROM public.member_notifications n
    JOIN public.client_access ca ON ca.contact_id=n.contact_id AND ca.user_id=n.user_id
    JOIN public.client_memberships m ON m.id=ca.membership_id AND m.primary_contact_id=n.contact_id
    JOIN public.journey_enrollment_activations a ON a.id=m.activation_id AND a.contact_id=n.contact_id
    WHERE n.id=NEW.notification_id AND n.user_id=NEW.user_id AND n.contact_id=NEW.contact_id
      AND ca.status='onboarding' AND ca.activated_at IS NULL AND m.status='pending'
      AND a.access_status='pending' AND a.created_by=auth.uid()
      AND a.metadata ? 'supersedes_agreement_id'
      AND NOT EXISTS (SELECT FROM private.enrollment_supersessions s WHERE s.activation_id=a.id)
      AND (
        (n.notification_type='billing_onboarding_required' AND n.source_type='client_access' AND n.source_id IS NULL)
        OR (n.notification_type='agreement_sent' AND n.source_type='agreement' AND EXISTS (
          SELECT FROM public.client_agreements g
          WHERE g.id=n.source_id AND g.contact_id=n.contact_id AND g.activation_id=a.id
            AND g.supersedes_agreement_id::text=a.metadata->>'supersedes_agreement_id'
            AND g.status='sent' AND g.sent_at IS NULL))
      )
  ) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_supersession_delivery() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_supersession_delivery BEFORE INSERT ON public.notification_delivery_jobs
  FOR EACH ROW WHEN (NEW.notification_id IS NOT NULL AND pg_trigger_depth()>0)
  EXECUTE FUNCTION private.guard_supersession_delivery();
CREATE TRIGGER guard_supersession_push BEFORE INSERT ON public.push_delivery_jobs
  FOR EACH ROW WHEN (NEW.notification_id IS NOT NULL AND pg_trigger_depth()>0)
  EXECUTE FUNCTION private.guard_supersession_delivery();

-- A signed schedule and its external receipts stay immutable. The link
-- records the amount requested, never a discount or a second payment.
CREATE TABLE private.enrollment_payment_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL REFERENCES auth.users(id),
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  activation_id uuid NOT NULL REFERENCES public.journey_enrollment_activations(id),
  paid_cents integer NOT NULL CHECK (paid_cents>=0),
  due_cents integer NOT NULL CHECK (due_cents>=0),
  amount_cents integer NOT NULL CHECK (amount_cents BETWEEN 0 AND due_cents),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  reason text CHECK (length(btrim(reason)) BETWEEN 12 AND 1000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL CHECK (expires_at>created_at),
  request_id uuid UNIQUE REFERENCES private.payment_requests(id) DEFERRABLE INITIALLY DEFERRED,
  CHECK ((due_cents=0 AND amount_cents=0 AND request_id IS NULL)
      OR (amount_cents>0 AND request_id IS NOT NULL AND (amount_cents=due_cents OR reason IS NOT NULL)))
);
CREATE INDEX enrollment_link_activation ON private.enrollment_payment_links(activation_id,expires_at);
ALTER TABLE private.enrollment_payment_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.enrollment_payment_links FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER keep_enrollment_payment_link BEFORE UPDATE OR DELETE ON private.enrollment_payment_links
  FOR EACH ROW EXECUTE FUNCTION private.keep_supersession_audit();

CREATE FUNCTION private.issue_enrollment_payment_link(p_contact_id uuid,p_activation_id uuid,
  p_expected_paid_cents integer,p_expected_due_cents integer,p_amount_cents integer,p_reason text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE
  a public.journey_enrollment_activations;
  l private.enrollment_payment_links;
  plan jsonb;
  due integer;
  paid integer;
  amount integer;
  reason text:=nullif(btrim(p_reason),'');
  path text;
BEGIN
  PERFORM private.require_production_enrollment_owner(p_contact_id);
  PERFORM 1 FROM public.contacts WHERE id=p_contact_id FOR UPDATE;
  SELECT * INTO a FROM public.journey_enrollment_activations WHERE contact_id=p_contact_id
    ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF a.id IS NULL OR a.id IS DISTINCT FROM p_activation_id THEN
    RAISE EXCEPTION 'Reopen the current enrollment before creating a link.' USING ERRCODE='40001';
  END IF;
  IF private.verified_zero_enrollment(a) THEN
    due:=0; paid:=0;
  ELSE
    plan:=private.external_enrollment_terms(a);
    IF (plan->>'supersession') IS DISTINCT FROM 'true' OR private.enrollment_identity_issue(a) IS NOT NULL
        OR NOT EXISTS (SELECT FROM private.enrollment_supersessions s JOIN public.client_agreements g ON g.id=s.agreement_id
                       WHERE s.activation_id=a.id AND g.status IN ('sent','viewed','signed')) THEN
      RAISE EXCEPTION 'Check the verified account, agreement and payment terms. An unset price is not a waiver.' USING ERRCODE='22023';
    END IF;
    due:=(plan->>'due_today_cents')::integer;
    paid:=(plan->>'paid_cents')::integer;
  END IF;
  IF due IS NULL OR paid IS NULL OR due IS DISTINCT FROM p_expected_due_cents OR paid IS DISTINCT FROM p_expected_paid_cents THEN
    RAISE EXCEPTION 'The amount has changed. Refresh the enrollment and review it again.' USING ERRCODE='40001';
  END IF;
  amount:=coalesce(p_amount_cents,due);
  IF (p_amount_cents IS NOT NULL AND (amount<=0 OR amount>due OR reason IS NULL
       OR length(reason) NOT BETWEEN 12 AND 1000 OR length(regexp_replace(reason,'[[:space:]]','','g'))<6))
     OR (p_amount_cents IS NULL AND reason IS NOT NULL) THEN
    RAISE EXCEPTION 'Request up to the amount due and include the reason for a staff-set payment.' USING ERRCODE='22023';
  END IF;
  IF amount>0 AND (a.access_status<>'active' OR a.agreement_status<>'signed' OR a.market_code<>'CA'
      OR a.currency<>'CAD' OR NOT EXISTS (
        SELECT FROM public.client_memberships m JOIN public.client_access ca ON ca.membership_id=m.id
        WHERE m.activation_id=a.id AND m.primary_contact_id=p_contact_id AND m.status='active'
          AND ca.status='active' AND ca.contact_id=p_contact_id)) THEN
    RAISE EXCEPTION 'Collect only after signature and activation on an eligible Canadian enrollment.' USING ERRCODE='22023';
  END IF;
  INSERT INTO private.enrollment_payment_links(actor_id,contact_id,activation_id,paid_cents,due_cents,amount_cents,
      currency,reason,expires_at,request_id)
    VALUES(auth.uid(),p_contact_id,a.id,paid,due,amount,a.currency,reason,clock_timestamp()+interval '24 hours',
      CASE WHEN amount>0 THEN gen_random_uuid() END)
    RETURNING * INTO l;
  IF amount>0 THEN
    path:=private.issue_positive_enrollment_link(l);
    IF path IS NULL OR path !~ '^/pay/[A-Za-z0-9_-]{43}$' THEN
      RAISE EXCEPTION 'Unable to prepare a secure payment link.' USING ERRCODE='22023';
    END IF;
  ELSE
    path:='/member/#payment/'||l.id;
  END IF;
  INSERT INTO public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
    VALUES(p_contact_id,'enrollment_payment_link_issued',CASE WHEN amount>0 THEN 'Installment payment link created'
        ELSE 'Zero due statement link created' END,auth.uid(),to_jsonb(l));
  RETURN jsonb_build_object('kind',CASE WHEN amount>0 THEN 'payment' ELSE 'statement' END,'path',path,
    'currency',l.currency,'amount_cents',amount,'expires_at',l.expires_at);
END $$;

CREATE FUNCTION private.my_enrollment_payment_link(p_link_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
  SELECT jsonb_build_object('kind','statement','amount_cents',l.amount_cents,'currency',l.currency,
      'activation_id',a.id,'expires_at',l.expires_at)
    INTO result FROM private.enrollment_payment_links l
    JOIN public.journey_enrollment_activations a ON a.id=l.activation_id AND a.contact_id=l.contact_id
    JOIN public.client_access ca ON ca.contact_id=a.contact_id AND ca.user_id=auth.uid()
    WHERE l.id=p_link_id AND l.request_id IS NULL AND l.amount_cents=0 AND l.due_cents=0
      AND l.expires_at>statement_timestamp() AND a.currency=l.currency
      AND a.id=(SELECT id FROM public.journey_enrollment_activations WHERE contact_id=a.contact_id ORDER BY created_at DESC LIMIT 1)
      AND (private.verified_zero_enrollment(a) OR (private.enrollment_identity_issue(a) IS NULL AND
        private.external_enrollment_terms(a) @> jsonb_build_object('supersession',true,'due_today_cents',0,'paid_cents',l.paid_cents)
        AND EXISTS(SELECT FROM private.enrollment_supersessions s JOIN public.client_agreements g ON g.id=s.agreement_id
                   WHERE s.activation_id=a.id AND g.status IN ('sent','viewed','signed'))));
  IF result IS NULL THEN RAISE EXCEPTION 'Statement unavailable. Reopen the current enrollment.' USING ERRCODE='42501'; END IF;
  RETURN result;
END $$;
CREATE FUNCTION public.my_enrollment_payment_link(p_link_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.my_enrollment_payment_link(p_link_id)
$$;
CREATE FUNCTION public.issue_enrollment_payment_link(p_contact_id uuid,p_activation_id uuid,
  p_expected_paid_cents integer,p_expected_due_cents integer,p_amount_cents integer DEFAULT NULL,p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.issue_enrollment_payment_link(p_contact_id,p_activation_id,p_expected_paid_cents,p_expected_due_cents,p_amount_cents,p_reason)
$$;
REVOKE ALL ON FUNCTION public.my_enrollment_payment_link(uuid),private.my_enrollment_payment_link(uuid),
  public.issue_enrollment_payment_link(uuid,uuid,integer,integer,integer,text),
  private.issue_enrollment_payment_link(uuid,uuid,integer,integer,integer,text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.my_enrollment_payment_link(uuid),private.my_enrollment_payment_link(uuid),
  public.issue_enrollment_payment_link(uuid,uuid,integer,integer,integer,text),
  private.issue_enrollment_payment_link(uuid,uuid,integer,integer,integer,text)
  TO authenticated;

-- Only audited, due installments for an active replacement can use this product.
-- Refuse to overwrite a changed product allow-list or activation constraint.
DO $constraints$
BEGIN
  IF (SELECT encode(sha256(convert_to(pg_get_constraintdef(oid),'UTF8')),'hex')
      FROM pg_constraint WHERE conrelid='private.payment_requests'::regclass
        AND conname='payment_requests_product_check')
        IS DISTINCT FROM '8e70352101703fe8ca44a5badd64ede626a35135ee694df75273062626804647'
     OR (SELECT encode(sha256(convert_to(pg_get_constraintdef(oid),'UTF8')),'hex')
      FROM pg_constraint WHERE conrelid='private.payment_requests'::regclass
        AND conname='payment_requests_enrollment_product')
        IS DISTINCT FROM '91c9719eb36b495c838a4f881ca5d37138d3d99fe5265f90c4be87619dda8e7a'
  THEN RAISE EXCEPTION 'Review the installed payment request constraints before installing.'; END IF;
END $constraints$;
ALTER TABLE private.payment_requests
  DROP CONSTRAINT payment_requests_product_check,
  DROP CONSTRAINT payment_requests_enrollment_product,
  ADD CONSTRAINT payment_requests_product_check CHECK
    (product IN ('webinar','program_plan','coaching','custom','enrollment_installment')),
  ADD CONSTRAINT payment_requests_enrollment_product CHECK (
    CASE WHEN product='enrollment_installment' THEN
      activation_id IS NOT NULL AND plan='one_time' AND market_code IS NOT DISTINCT FROM 'CA'
      AND country='CA' AND currency='CAD' AND merchant_route='CA_NMI' AND initial_billing_months=1
      AND plan_code IS NULL AND plan_price_id IS NULL AND expires_at IS NOT NULL
      AND webinar_event_id IS NULL AND created_by IS NOT NULL
    ELSE activation_id IS NULL OR product='program_plan' END
  );

-- The processor's existing append/projection path gives each attempt exactly
-- one signed amount. Success contributes once, void/refund subtract, and
-- pending/review/declined attempts never count. Do not post a second receipt.
CREATE FUNCTION private.enrollment_gateway_paid(d private.external_enrollment_deposits)
RETURNS bigint LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT coalesce(sum(n.signed_amount_cents),0)::bigint
  FROM private.enrollment_payment_links l
  JOIN private.payment_requests r ON r.id=l.request_id AND r.activation_id=l.activation_id
    AND r.contact_id=l.contact_id AND r.product='enrollment_installment' AND r.total_cents=l.amount_cents
  JOIN private.payment_configuration cfg ON cfg.singleton AND cfg.provider_mode=r.provider_mode
  JOIN private.nmi_payment_ledger n ON n.payment_request_id=r.id AND n.contact_id=r.contact_id
    AND n.provider_mode=r.provider_mode AND n.currency=r.currency AND n.merchant_route=r.merchant_route
  WHERE l.activation_id=d.activation_id AND l.contact_id=d.contact_id AND l.currency=d.currency
    AND n.purpose IN ('sale','refund','void') AND n.status='succeeded'
$$;
CREATE OR REPLACE FUNCTION private.external_enrollment_paid(d private.external_enrollment_deposits)
RETURNS bigint LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT d.deposit_cents+coalesce(sum(r.amount_cents),0)+private.enrollment_gateway_paid(d)
  FROM private.external_enrollment_receipts r WHERE r.activation_id=d.activation_id
$$;
CREATE OR REPLACE FUNCTION private.external_enrollment_terms(a public.journey_enrollment_activations)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT d.terms||jsonb_build_object('paid_cents',payment.paid,'threshold_met',payment.paid>=d.threshold_cents)
    ||CASE WHEN EXISTS (SELECT FROM private.enrollment_supersessions s WHERE s.activation_id=a.id)
      THEN private.replacement_balance(d.terms,payment.paid,current_date)
        ||jsonb_build_object('gateway_paid_cents',private.enrollment_gateway_paid(d))
      ELSE '{}'::jsonb END
  FROM private.external_enrollment_deposits d
  CROSS JOIN LATERAL (SELECT private.external_enrollment_paid(d) AS paid OFFSET 0) payment
  WHERE d.activation_id=a.id AND d.contact_id=a.contact_id AND d.currency=a.currency
    AND d.total_cents=private.enrollment_fixed_total(a)
$$;

-- All three paths (issue, claim, external receipt) serialize on the current
-- activation. Expiry never frees an unresolved processor operation. If the
-- provider mode changed, require reconciliation before additional payments.
CREATE FUNCTION private.enrollment_installment_busy(p_activation uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT EXISTS (
    SELECT FROM private.enrollment_payment_links l
    JOIN private.nmi_payment_attempts n ON n.payment_request_id=l.request_id
    WHERE l.activation_id=p_activation AND (n.status IN ('processing','review')
      OR (n.status='succeeded' AND NOT EXISTS (SELECT FROM private.payment_configuration cfg
          WHERE cfg.singleton AND cfg.provider_mode=n.provider_mode)))
  )
$$;
CREATE FUNCTION private.check_external_receipt_in_flight() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM FROM public.journey_enrollment_activations WHERE id=NEW.activation_id FOR UPDATE;
  IF private.enrollment_installment_busy(NEW.activation_id) THEN
    RAISE EXCEPTION 'An installment is processing, under review or from a different provider mode. Reconcile it before recording a receipt.' USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER check_external_receipt_in_flight BEFORE INSERT ON private.external_enrollment_receipts
  FOR EACH ROW EXECUTE FUNCTION private.check_external_receipt_in_flight();

-- Use the audited snapshot and recheck the issuer's scope, signature, access,
-- processor, market and exact scheduled amount at both display and claim.
CREATE FUNCTION private.checked_enrollment_installment(l private.enrollment_payment_links, p_mode text)
RETURNS public.contacts LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  c public.contacts;
  a public.journey_enrollment_activations;
  terms jsonb;
BEGIN
  SELECT * INTO c FROM public.contacts WHERE id=l.contact_id AND record_kind='crm' FOR UPDATE;
  SELECT * INTO a FROM public.journey_enrollment_activations WHERE contact_id=c.id
    ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF a.id IS DISTINCT FROM l.activation_id OR l.request_id IS NULL OR l.amount_cents<=0
      OR l.amount_cents>l.due_cents OR l.expires_at<=clock_timestamp()
      OR l.id IS DISTINCT FROM (SELECT id FROM private.enrollment_payment_links
          WHERE activation_id=a.id AND request_id IS NOT NULL ORDER BY created_at DESC,id DESC LIMIT 1)
      OR a.market_code IS DISTINCT FROM 'CA' OR a.currency IS DISTINCT FROM 'CAD' OR l.currency<>'CAD'
      OR private.normalized_contact_market(c.country) IS DISTINCT FROM 'CA'
      OR coalesce(private.coaching_province(c.state),'QC')='QC'
      OR NOT EXISTS (SELECT FROM private.payment_configuration WHERE singleton AND enabled AND provider_mode=p_mode)
      OR NOT EXISTS (SELECT FROM public.staff_access WHERE user_id=l.actor_id AND role IN ('owner','admin')
          AND status='active' AND onboarding_status='complete')
      OR private.staff_has_permission(l.actor_id,'finance.manage') IS NOT TRUE
      OR private.staff_can_access_contact(l.actor_id,c.id) IS NOT TRUE
      OR a.payment_status IS DISTINCT FROM 'paid' OR a.access_status IS DISTINCT FROM 'active'
      OR a.agreement_status IS DISTINCT FROM 'signed' OR a.agreement_signed_at IS NULL
      OR a.payment_completion_method IS DISTINCT FROM 'external_deposit'
      OR private.enrollment_identity_issue(a) IS NOT NULL OR private.enrollment_gates_complete(a) IS NOT TRUE
      OR NOT EXISTS (SELECT FROM private.enrollment_supersessions s
          JOIN public.client_agreements g ON g.id=s.agreement_id AND g.activation_id=s.activation_id AND g.contact_id=s.contact_id
          JOIN public.client_memberships m ON m.activation_id=s.activation_id AND m.primary_contact_id=s.contact_id
          JOIN public.client_access ca ON ca.membership_id=m.id AND ca.contact_id=s.contact_id
          WHERE s.activation_id=a.id AND s.contact_id=c.id AND g.status='signed' AND private.agreement_signatures_satisfied(g)
            AND m.status='active' AND ca.status='active')
  THEN RAISE EXCEPTION 'link_unavailable' USING ERRCODE='22023'; END IF;
  terms:=private.external_enrollment_terms(a);
  IF (terms @> jsonb_build_object('supersession',true,'threshold_met',true,
        'paid_cents',l.paid_cents,'due_today_cents',l.due_cents)) IS NOT TRUE
      OR (terms->>'balance_cents')::bigint<l.amount_cents
  THEN RAISE EXCEPTION 'link_unavailable' USING ERRCODE='22023'; END IF;
  IF private.enrollment_installment_busy(a.id) THEN RAISE EXCEPTION 'payment_processing' USING ERRCODE='22023'; END IF;
  RETURN c;
END $$;

-- Keep the external-deposit prohibition on ordinary program checkout. The
-- only exception needs a matching immutable link inserted by the staff RPC.
CREATE OR REPLACE FUNCTION private.guard_external_enrollment_checkout()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM 1 FROM public.journey_enrollment_activations WHERE id=NEW.activation_id FOR UPDATE;
  IF EXISTS (SELECT FROM private.enrollment_supersessions WHERE original_activation_id=NEW.activation_id) THEN
    RAISE EXCEPTION 'This enrollment was superseded. Reopen the current enrollment.' USING ERRCODE='22023';
  END IF;
  IF NEW.product='enrollment_installment' THEN
    IF TG_OP<>'INSERT' OR NOT EXISTS (
      SELECT FROM private.enrollment_payment_links l
      WHERE l.request_id=NEW.id AND l.contact_id=NEW.contact_id AND l.activation_id=NEW.activation_id
        AND l.actor_id=auth.uid() AND l.actor_id=NEW.created_by AND l.amount_cents=NEW.total_cents
        AND l.currency=NEW.currency AND l.expires_at=NEW.expires_at AND l.expires_at>clock_timestamp()
    ) THEN RAISE EXCEPTION 'Audited installment link required.' USING ERRCODE='42501'; END IF;
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT FROM private.external_enrollment_deposits WHERE activation_id=NEW.activation_id) THEN
    RAISE EXCEPTION 'An external deposit is recorded. Collect the remaining installments externally.' USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END $$;
CREATE FUNCTION private.keep_installment_request() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF (to_jsonb(NEW)-ARRAY['status','consent_at','consent_version'])
        IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','consent_at','consent_version']) THEN
    RAISE EXCEPTION 'Installment request terms are immutable.' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER keep_installment_request BEFORE UPDATE ON private.payment_requests
  FOR EACH ROW WHEN (OLD.product='enrollment_installment' OR NEW.product='enrollment_installment')
  EXECUTE FUNCTION private.keep_installment_request();

CREATE FUNCTION private.issue_positive_enrollment_link(l private.enrollment_payment_links)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  c public.contacts;
  mode text;
  raw_token text;
BEGIN
  PERFORM private.require_production_enrollment_owner(l.contact_id);
  IF l.actor_id IS DISTINCT FROM auth.uid() OR NOT EXISTS (SELECT FROM private.enrollment_payment_links stored WHERE stored=l)
  THEN RAISE EXCEPTION 'Audited installment link required.' USING ERRCODE='42501'; END IF;
  SELECT provider_mode INTO mode FROM private.payment_configuration WHERE singleton AND enabled;
  IF mode IS NULL THEN RAISE EXCEPTION 'Online collection is disabled.' USING ERRCODE='22023'; END IF;
  c:=private.checked_enrollment_installment(l,mode);
  IF EXISTS (
      SELECT FROM private.enrollment_payment_links prior
      JOIN private.payment_requests r ON r.id=prior.request_id
      WHERE prior.activation_id=l.activation_id AND prior.id<>l.id AND prior.expires_at>clock_timestamp()
        AND prior.paid_cents=l.paid_cents AND prior.due_cents=l.due_cents
        AND r.status IN ('pending','failed','past_due','authorized','review')
  ) THEN RAISE EXCEPTION 'An installment link is already open for this amount due.' USING ERRCODE='22023'; END IF;
  raw_token:=translate(rtrim(encode(extensions.gen_random_bytes(32),'base64'),'='),'+/','-_');
  INSERT INTO private.payment_requests(id,contact_id,activation_id,token_hash,nonce,product,market_code,
    description,payer_name,payer_email,country,currency,merchant_route,provider_mode,plan,total_cents,created_by,expires_at)
  VALUES(l.request_id,c.id,l.activation_id,encode(sha256(convert_to(raw_token,'UTF8')),'hex'),gen_random_uuid(),
    'enrollment_installment','CA','Enrollment installment',concat_ws(' ',c.first_name,c.last_name),lower(c.email),
    'CA','CAD','CA_NMI',mode,'one_time',l.amount_cents,l.actor_id,l.expires_at);
  INSERT INTO private.payment_installments(request_id,number,amount_cents,due_at)
    VALUES(l.request_id,1,l.amount_cents,now());
  RETURN '/pay/'||raw_token;
END $$;

CREATE FUNCTION private.checkout_enrollment_installment(p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  l private.enrollment_payment_links;
  c public.contacts;
  r private.payment_requests;
  i private.payment_installments;
  checkout jsonb;
BEGIN
  IF p_action IS NULL OR p_action NOT IN ('context','claim') OR p_data ? 'enrollment_payment_option'
    OR p_data->'recurring_consent'='true'::jsonb
  THEN RAISE EXCEPTION 'invalid_request'; END IF;
  SELECT link.* INTO l FROM private.enrollment_payment_links link
    JOIN private.payment_requests request ON request.id=link.request_id
    WHERE request.token_hash=p_data->>'token_hash' AND request.product='enrollment_installment';
  IF NOT FOUND THEN RAISE EXCEPTION 'link_unavailable'; END IF;
  c:=private.checked_enrollment_installment(l,p_data->>'provider_mode');
  SELECT * INTO r FROM private.payment_requests WHERE id=l.request_id AND token_hash=p_data->>'token_hash'
    AND product='enrollment_installment' AND activation_id=l.activation_id AND contact_id=l.contact_id
    AND lower(payer_email)=lower(c.email) AND total_cents=l.amount_cents AND currency=l.currency
    AND created_by=l.actor_id AND expires_at=l.expires_at AND status IN ('pending','failed','past_due')
    AND provider_mode=p_data->>'provider_mode' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'link_unavailable'; END IF;
  SELECT * INTO i FROM private.payment_installments WHERE request_id=r.id AND number=1
    AND amount_cents=l.amount_cents AND status IN ('pending','failed','past_due') FOR UPDATE;
  IF NOT FOUND OR l.expires_at<=clock_timestamp()
      OR EXISTS (SELECT FROM private.payment_installments WHERE request_id=r.id AND id<>i.id)
  THEN RAISE EXCEPTION 'link_unavailable'; END IF;
  -- The existing helper validates bearer/actor, currency, mode, consent and
  -- due date before its single atomic sale claim. No recurring option here.
  checkout:=private.nmi_checkout_link_command(p_action,p_data);
  -- The installed Netlify service enforces requireEnrollmentNmi for
  -- program_plan. Keep that gate at this boundary. The DB product and
  -- payment summary remain enrollment_installment throughout.
  RETURN checkout||jsonb_build_object('product','program_plan','plan','one_time',
      'country','CA','region',private.coaching_province(c.state));
END $$;
REVOKE ALL ON FUNCTION private.enrollment_gateway_paid(private.external_enrollment_deposits),
  private.enrollment_installment_busy(uuid), private.check_external_receipt_in_flight(),
  private.checked_enrollment_installment(private.enrollment_payment_links,text),
  private.keep_installment_request(), private.issue_positive_enrollment_link(private.enrollment_payment_links),
  private.checkout_enrollment_installment(text,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;

-- Preserve each reviewed version of the installed checkout verbatim after
-- this branch, including its existing subscription and retry rules. Route
-- before the request lock to take contact and activation locks in RPC order.
DO $route$
DECLARE
  target constant regprocedure:='public.nmi_checkout_command(text,jsonb)'::regprocedure;
  original text:=pg_get_functiondef(target);
  anchor constant text:=$anchor$  SELECT * INTO request FROM private.payment_requests WHERE token_hash=p_data->>'token_hash' FOR UPDATE;$anchor$;
  branch constant text:=$branch$  IF EXISTS (SELECT FROM private.payment_requests WHERE token_hash=p_data->>'token_hash'
      AND product='enrollment_installment') THEN
    RETURN private.checkout_enrollment_installment(p_action,p_data);
  END IF;
$branch$;
BEGIN
  IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=target)
       NOT IN ('f40b177418314259543f6bff620339c5500e2c4288bd91f7a8abecf1624722ef',
               '0b1efc3a104fb2eae44b090933fde1a3ce0346f5bbf66805960a606d258ff30c')
     OR array_length(string_to_array(original,anchor),1)<>2
  THEN RAISE EXCEPTION 'Review the installed NMI checkout function before installing.'; END IF;
  EXECUTE replace(original,anchor,branch||anchor);
END $route$;
REVOKE ALL ON FUNCTION public.nmi_checkout_command(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.nmi_checkout_command(text,jsonb) TO service_role;
