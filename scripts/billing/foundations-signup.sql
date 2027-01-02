-- New, verified primary adult only. Requires the reviewed interval-aware
-- catalog, published client templates and dual-market checkout. No release
-- flags, published terms, credentials or existing enrollments are changed.
BEGIN;
-- A standing company approval must be recorded separately, with the
-- approving officer's authorization. Publishing a template alone does not
-- approve its use for unattended enrollment. This change seeds no approvals.
CREATE TABLE IF NOT EXISTS private.foundations_offer_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  price_id uuid NOT NULL REFERENCES public.program_plan_prices(id),
  template_id uuid NOT NULL REFERENCES public.agreement_templates(id),
  template_version text NOT NULL,
  template_hash text NOT NULL,
  plan_code text NOT NULL,
  currency text NOT NULL,
  amount_cents int NOT NULL,
  interval_months int NOT NULL,
  minimum_cents int NOT NULL,
  approved_by uuid NOT NULL REFERENCES auth.users(id),
  approved_at timestamptz NOT NULL DEFAULT now(),
  authorization_reference text NOT NULL CHECK (btrim(authorization_reference)<>''),
  revoked_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS foundations_current_approval
  ON private.foundations_offer_approvals(price_id) WHERE revoked_at IS NULL;
ALTER TABLE private.foundations_offer_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.foundations_offer_approvals FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.start_my_foundations(
  p_plan_code text,p_country text,p_region text,p_client_name text,p_adult boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  payer uuid:=auth.uid();
  c public.contacts;
  a public.journey_enrollment_activations;
  price public.program_plan_prices;
  plan public.program_product_plans;
  template public.agreement_templates;
  program public.program_catalog;
  approval private.foundations_offer_approvals;
  company text;
  membership uuid;
  journey uuid;
  step uuid;
  agreement uuid;
  months int;
  snapshot jsonb;
  fields jsonb;
  rendered text;
  client_name text:=btrim(p_client_name);
  region text:=upper(btrim(p_region));
BEGIN
  IF payer IS NULL OR p_adult IS DISTINCT FROM true OR p_country IS NULL OR p_country NOT IN ('US','CA')
    OR region IS NULL OR region !~ '^[A-Z]{2}$'
    OR (p_country='CA' AND coalesce(private.coaching_province(region),'QC')='QC')
    OR (p_country='US' AND NOT region=ANY(string_to_array(
      'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY AS GU MP PR VI',' ')))
    OR client_name IS NULL OR length(client_name) NOT BETWEEN 2 AND 150
    OR client_name ~ '[[:cntrl:]{}<>]' OR p_plan_code IS NULL
  THEN RAISE EXCEPTION 'Check your enrollment details.' USING ERRCODE='22023'; END IF;

  -- A partial rollout must not leave an agreement the payer cannot pay,
  -- or start a quarterly/annual charge on the old monthly-only scheduler.
  -- Both updates retain existing routine names. Verify the dual-market
  -- payer check and interval calculations, ignoring whitespace and case.
  IF to_regprocedure('public.foundations_checkout(uuid,uuid,text,text,text[])') IS NULL
    OR to_regprocedure('private.insert_payment_request_for_gateway(uuid,jsonb,text,uuid,uuid,text,text)') IS NULL
    OR to_regprocedure('private.nmi_tier_price_allowed(public.program_product_plans,public.program_plan_prices)') IS NULL
    OR to_regprocedure('private.agreement_requirement_matches_price(public.program_agreement_requirements,uuid)') IS NULL
    OR to_regprocedure('private.enrollment_scheduled_contract_values(public.journey_enrollment_activations,jsonb)') IS NULL
    OR to_regprocedure('private.enrollment_contract_values(public.journey_enrollment_activations,jsonb)') IS NULL
    OR NOT EXISTS (SELECT FROM pg_catalog.pg_trigger t
      WHERE t.tgrelid=to_regclass('private.nmi_payment_attempts') AND t.tgenabled IN ('O','A')
        AND t.tgfoid=to_regprocedure('private.nmi_enrollment_recurring_outcome()'))
    OR EXISTS (
      SELECT FROM (VALUES
        ('private.nmi_checkout_link_command(text,jsonb)',
          'request.currency IN (''CAD'',''USD'')'),
        ('private.nmi_enrollment_recurring_outcome()',
          '(installment.number-anchor_number)*request.billing_interval_months'),
        ('private.nmi_enrollment_recurring_outcome()',
          'WHEN anchor_number=1 AND request.initial_billing_months>1 THEN request.initial_billing_months ELSE request.billing_interval_months END'),
        ('private.nmi_enrollment_recurring_outcome()',
          'WHEN installment.number=1 AND request.initial_billing_months>1 THEN request.initial_billing_months ELSE request.billing_interval_months END')
      ) required(routine,expression)
      LEFT JOIN pg_catalog.pg_proc p ON p.oid=to_regprocedure(required.routine)
      WHERE p.oid IS NULL OR strpos(regexp_replace(lower(p.prosrc),'[[:space:]]','','g'),
        regexp_replace(lower(required.expression),'[[:space:]]','','g'))=0)
  THEN RAISE EXCEPTION 'Foundations enrollment is not available yet.' USING ERRCODE='55000'; END IF;

  -- Never infer a binding from the submitted email or attach a pre-existing
  -- staff enrollment. Serializing with the staff writer also covers retries.
  SELECT crm.* INTO c FROM auth.users u
    JOIN public.profiles profile ON profile.user_id=u.id
    JOIN public.contacts crm ON crm.id=profile.contact_id AND lower(crm.email)=lower(u.email)
    WHERE u.id=payer AND u.email_confirmed_at IS NOT NULL AND u.is_anonymous IS FALSE
      AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until<=now())
      AND coalesce(u.raw_app_meta_data->>'rva_trial_reserved','false')='false'
      AND coalesce(u.raw_app_meta_data->>'rva_trial_confirm_before_invite','false')='false'
      AND crm.record_kind='crm' AND crm.lifecycle_stage<>'inactive'
      AND NOT EXISTS (SELECT FROM public.staff_access s WHERE s.user_id=payer)
    FOR UPDATE OF crm;
  IF NOT FOUND THEN RAISE EXCEPTION 'Verified member account required.' USING ERRCODE='42501'; END IF;
  SELECT * INTO a FROM public.journey_enrollment_activations WHERE contact_id=c.id
    ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE;
  IF FOUND AND a.metadata->>'source'='foundations_signup' AND a.created_by=payer
    AND a.plan_code=p_plan_code AND a.market_code=p_country AND a.access_status='pending'
    AND EXISTS (SELECT FROM public.client_access ca JOIN public.client_memberships m ON m.id=ca.membership_id
      WHERE ca.contact_id=c.id AND ca.user_id=payer AND NOT ca.needs_onboarding_claim
        AND m.activation_id=a.id AND m.status='pending' AND ca.status='onboarding')
  THEN RETURN a.id; END IF;
  IF a.id IS NOT NULL OR EXISTS (SELECT FROM public.client_access WHERE contact_id=c.id OR user_id=payer)
    OR EXISTS (SELECT FROM public.client_memberships WHERE primary_contact_id=c.id)
    OR EXISTS (SELECT FROM public.client_agreements WHERE contact_id=c.id)
    OR EXISTS (SELECT FROM public.household_members WHERE contact_id=c.id)
    OR EXISTS (SELECT FROM public.workflow_records w JOIN public.workflow_answers wa ON wa.workflow_id=w.id
      WHERE w.contact_id=c.id AND w.workflow_type='enrollment' AND w.status<>'abandoned' AND
      ((wa.question_key='enrollment_for' AND (wa.answer#>>'{}') IS DISTINCT FROM 'self')
        OR (wa.question_key='age' AND CASE WHEN wa.answer#>>'{}' ~ '^[0-9]{1,3}$'
          THEN (wa.answer#>>'{}')::int<18 ELSE true END)))
    OR EXISTS (SELECT FROM private.agreement_signer_invitations WHERE
      (redeemed_by=payer OR recipient_email=lower(c.email)) AND revoked_at IS NULL AND expires_at>now())
    OR EXISTS (SELECT FROM public.contact_journeys WHERE contact_id=c.id
      AND status IN ('active','paused','nurture') AND journey_key<>'direct_membership')
    OR (nullif(btrim(c.country),'') IS NOT NULL AND private.normalized_contact_market(c.country) IS DISTINCT FROM p_country)
    OR (nullif(btrim(c.state),'') IS NOT NULL AND (CASE WHEN p_country='CA' THEN private.coaching_province(c.state)
      ELSE upper(btrim(c.state)) END) IS DISTINCT FROM region)
  THEN RAISE EXCEPTION 'Review the existing enrollment or contact details.' USING ERRCODE='22023'; END IF;

  SELECT * INTO STRICT program FROM public.program_catalog WHERE program_code='holistic-foundations' AND active FOR SHARE;
  SELECT * INTO STRICT plan FROM public.program_product_plans WHERE plan_code=p_plan_code
    AND program_code=program.program_code AND active AND effective_from<=now()
    AND (effective_until IS NULL OR effective_until>now()) FOR SHARE;
  SELECT pp.* INTO STRICT price FROM public.program_plan_prices pp
    JOIN public.payment_merchant_routes mr ON mr.route_key=pp.merchant_route
      AND mr.market_code=pp.market_code AND mr.currency=pp.currency AND mr.country_code=pp.country_code
    JOIN private.payment_configuration cfg ON cfg.singleton AND cfg.enabled
      AND pp.checkout_state=CASE cfg.provider_mode WHEN 'live' THEN 'live_ready' WHEN 'sandbox' THEN 'sandbox_ready' END
      AND (cfg.provider_mode='sandbox' OR pp.currency='USD' OR cfg.canadian_currency_verified)
    WHERE pp.plan_code=p_plan_code AND pp.market_code=p_country AND pp.active
      AND pp.effective_from<=now() AND (pp.effective_until IS NULL OR pp.effective_until>now())
      AND private.nmi_tier_price_allowed(plan,pp)
      AND (private.plan_eligibility(c.id,p_plan_code)->>'eligible')::boolean
    FOR SHARE OF pp,mr,cfg;
  months:=(price.metadata->>'nmi_billing_interval_months')::int;
  -- Match the saved standing authorization. No new staff signature is created.
  SELECT t.* INTO STRICT template FROM public.program_agreement_requirements req
    JOIN public.agreement_templates t ON t.id=req.agreement_template_id
      AND t.status='published' AND t.audience='client' AND t.document_type='client_contract'
      AND t.requires_signature AND t.published_by IS NOT NULL AND t.published_at<=now()
    WHERE req.program_code=program.program_code AND req.plan_code=p_plan_code
      AND req.active AND req.required AND req.currency=price.currency AND req.billing_choice='monthly'
      AND req.billing_interval_months=months AND private.agreement_requirement_matches_price(req,price.id)
      AND private.production_client_agreement_publication_released()
      AND ((months=1 AND (t.version='MK7-MONTHLY-99' OR (price.currency='CAD' AND t.version='MK7-MONTHLY-99-CAD')))
        OR (months>1 AND (t.merge_schema->'required') ? 'billing_interval_months'))
    FOR SHARE OF req,t;
  SELECT * INTO STRICT approval FROM private.foundations_offer_approvals
    WHERE price_id=price.id AND template_id=template.id AND template_version=template.version
      AND template_hash=template.content_hash AND plan_code=plan.plan_code AND currency=price.currency
      AND amount_cents=price.amount_cents AND interval_months=months
      AND minimum_cents=plan.minimum_contract_amount_cents AND revoked_at IS NULL
      AND approved_at BETWEEN template.published_at AND now() FOR SHARE;
  SELECT display_name INTO STRICT company FROM public.staff_access
    WHERE user_id=approval.approved_by AND role IN ('owner','admin') AND status='active'
      AND onboarding_status='complete' AND nullif(btrim(display_name),'') IS NOT NULL
      AND private.staff_has_permission(user_id,'finance.manage') FOR SHARE;

  UPDATE public.contacts SET country=coalesce(nullif(btrim(country),''),p_country),
    state=coalesce(nullif(btrim(state),''),region),
    first_name=coalesce(nullif(btrim(first_name),''),split_part(client_name,' ',1)),
    last_name=coalesce(nullif(btrim(last_name),''),nullif(btrim(substr(client_name,length(split_part(client_name,' ',1))+1)),'')),
    updated_at=now() WHERE id=c.id;
  journey:=public.ensure_contact_journey(c.id,'direct_membership','{"source":"foundations_signup"}');
  SELECT id INTO STRICT step FROM public.contact_journey_steps WHERE journey_id=journey AND step_key='payment_agreement';
  snapshot:=jsonb_build_object('source','foundations_signup','offer_approval_id',approval.id,'enrollment_plan',jsonb_build_object(
    'program_code',program.program_code,'plan_code',p_plan_code,'price_id',price.id,'market_code',p_country,
    'display_name',plan.display_name,'currency',price.currency,'amount_cents',price.amount_cents,
    'billing_cadence','monthly','billing_interval_months',months,'minimum_commitment_months',plan.minimum_commitment_months,
    'minimum_contract_amount_cents',plan.minimum_contract_amount_cents,'post_commitment_behavior',plan.post_commitment_behavior));
  INSERT INTO public.journey_enrollment_activations(contact_id,journey_id,journey_step_id,program_code,program_name,
    plan_code,plan_price_id,market_code,merchant_route,billing_choice,billing_cadence,amount_cents,currency,commitment_months,
    coverage_months,minimum_contract_amount_cents,post_commitment_behavior,created_by,metadata)
  VALUES(c.id,journey,step,program.program_code,program.name,p_plan_code,price.id,p_country,price.merchant_route,
    'monthly','monthly',price.amount_cents,price.currency,plan.minimum_commitment_months,plan.coverage_months,
    plan.minimum_contract_amount_cents,plan.post_commitment_behavior,payer,snapshot) RETURNING * INTO a;
  UPDATE public.client_memberships SET plan_code=a.plan_code,plan_price_id=a.plan_price_id,market_code=p_country,
    merchant_route=a.merchant_route,billing_cadence='monthly',coverage_months=a.coverage_months,
    minimum_contract_amount_cents=a.minimum_contract_amount_cents,post_commitment_behavior=a.post_commitment_behavior,
    metadata=metadata||snapshot WHERE activation_id=a.id AND primary_contact_id=c.id AND status='pending'
    RETURNING id INTO STRICT membership;
  IF private.enrollment_identity_issue(a) IS NOT NULL THEN
    RAISE EXCEPTION 'Review the current account before enrolling.' USING ERRCODE='42501'; END IF;
  -- This transaction owns a newly created enrollment only. It cannot claim,
  -- replace or read an existing client invitation.
  UPDATE public.client_access SET needs_onboarding_claim=false,updated_at=now()
    WHERE membership_id=membership AND contact_id=c.id AND user_id=payer AND status='onboarding'
      AND activated_at IS NULL AND needs_onboarding_claim;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unable to link this enrollment.' USING ERRCODE='42501'; END IF;

  fields:=private.enrollment_contract_values(a,jsonb_build_object('client_name',client_name,
    'secondary_client_name','','secondary_client_clause','','program_level',program.name,
    'effective_date',to_char(current_date,'FMMonth DD, YYYY'),'special_conditions','None.',
    'good_faith_deposit','Not applicable','company_approver_name',company,
    'company_approval_date',to_char(approval.approved_at,'FMMonth DD, YYYY')));
  IF fields->>'currency' IS DISTINCT FROM price.currency OR
     (fields->>'billing_interval_months')::integer IS DISTINCT FROM months OR
     nullif(fields->>'appendix_a_plan_structure','') IS NULL
  THEN RAISE EXCEPTION 'Current financial agreement renderer required.'; END IF;
  PERFORM private.validate_agreement_merge_values(template.merge_schema,fields);
  rendered:=private.render_agreement_content(template.content_text,fields);
  IF nullif(btrim(rendered),'') IS NULL OR rendered LIKE '%{{%' OR
     strpos(rendered,price.currency||' '||to_char(price.amount_cents/100.0,'FM9999999990.00'))=0
  THEN RAISE EXCEPTION 'Review the published agreement terms.'; END IF;
  UPDATE public.client_agreements SET status='sent',sent_at=NULL,merge_values=fields,
    rendered_content_text=rendered,rendered_content_hash=encode(sha256(convert_to(rendered,'UTF8')),'hex'),
    company_approved_by=approval.approved_by,company_approved_at=approval.approved_at,company_approver_name=company
    WHERE contact_id=c.id AND membership_id=membership AND activation_id=a.id AND agreement_template_id=template.id
      AND template_version=template.version AND content_hash=template.content_hash
      AND status='not_sent' AND required_client_signatures=1 RETURNING id INTO STRICT agreement;
  IF private.agreement_signer_role(agreement) IS DISTINCT FROM 'primary_client'
    OR EXISTS (SELECT FROM public.client_agreements WHERE activation_id=a.id AND id<>agreement)
  THEN RAISE EXCEPTION 'Check the required signatures.'; END IF;
  INSERT INTO public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
  VALUES(c.id,'foundations_signup','Foundations agreement presented to verified member',payer,
    jsonb_build_object('activation_id',a.id,'agreement_id',agreement,'offer_approval_id',approval.id,'price_id',price.id,'template_id',template.id));
  RETURN a.id;
EXCEPTION WHEN no_data_found OR too_many_rows THEN
  RAISE EXCEPTION 'The selected offer is unavailable. Check the current agreement and billing terms.' USING ERRCODE='22023';
END
$$;
CREATE OR REPLACE FUNCTION public.start_my_foundations(
  p_plan_code text,p_country text,p_region text,p_client_name text,p_adult boolean
) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.start_my_foundations(p_plan_code,p_country,p_region,p_client_name,p_adult)
$$;
REVOKE ALL ON FUNCTION private.start_my_foundations(text,text,text,text,boolean),
  public.start_my_foundations(text,text,text,text,boolean) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.start_my_foundations(text,text,text,text,boolean),
  public.start_my_foundations(text,text,text,text,boolean) TO authenticated;
COMMIT;
