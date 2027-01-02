-- Sandbox only. Assemble with fixtures.sql inside BEGIN / ROLLBACK.
-- The synthetic payer signs through the installed authenticated signing RPC.
-- Both the mail acceptance and gateway response below are simulated in SQL.
-- Use 'invoice' for the hosted TEST invoice RPC, 'payment_link' for staff-create.
-- Select explicitly. Errors on one path never fall through to another path.
CREATE OR REPLACE FUNCTION pg_temp.prove_foundations(f jsonb, route text DEFAULT 'invoice')
RETURNS jsonb LANGUAGE plpgsql AS $proof$
DECLARE
  actor uuid:=(f->>'staff_id')::uuid;
  payer uuid:=(f->>'member_id')::uuid;
  client uuid:=(f->>'contact_id')::uuid;
  activation uuid:=(f->>'activation_id')::uuid;
  agreement uuid:=(f->>'agreement_id')::uuid;
  nonce uuid:=gen_random_uuid();
  token text:=encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex');
  issue jsonb:=jsonb_build_object('actor_id',actor,'contact_id',client,'activation_id',activation,
    'nonce',nonce,'provider_mode','sandbox');
  payload jsonb:=jsonb_build_object('actor_id',payer,'actor_email',f->>'email','token_hash',token,
    'provider_mode','sandbox','consent_version','payments-v1','recurring_consent',true);
  a public.journey_enrollment_activations; inv uuid; req uuid;
  draft jsonb; delivery jsonb; summary jsonb; opened jsonb; claim jsonb; sale jsonb; receipt jsonb;
  signed_copy jsonb; acceptance jsonb; approved integer; member_open boolean;
BEGIN
  IF NOT EXISTS (SELECT FROM private.payment_configuration WHERE singleton AND enabled AND provider_mode='sandbox')
    OR NOT EXISTS (SELECT FROM public.contacts c JOIN public.profiles p ON p.contact_id=c.id
      JOIN auth.users u ON u.id=p.user_id WHERE c.id=client AND p.user_id=payer AND c.email=f->>'email'
        AND u.email=c.email AND c.email LIKE 'test-member-%@example.invalid' AND u.email_confirmed_at IS NOT NULL)
    THEN RAISE EXCEPTION 'Foundations: sandbox configuration or synthetic payer missing'; END IF;
  SELECT * INTO STRICT a FROM public.journey_enrollment_activations
    WHERE id=activation AND contact_id=client AND program_code='holistic-foundations' AND currency='CAD'
      AND market_code='CA' AND billing_cadence='monthly' AND payment_status='pending' AND agreement_status='signed';
  SELECT price.amount_cents INTO STRICT approved FROM public.program_plan_prices price
    WHERE price.id=a.plan_price_id AND price.plan_code=a.plan_code AND price.currency='CAD' AND price.active
      AND price.amount_cents=a.amount_cents AND price.amount_cents>0 AND price.checkout_state='sandbox_ready';
  SELECT to_jsonb(g),to_jsonb(s) INTO STRICT signed_copy,acceptance FROM public.client_agreements g
    JOIN public.agreement_acceptances s ON s.client_agreement_id=g.id AND s.signed_by_user_id=payer
    WHERE g.id=agreement AND g.activation_id=activation AND g.contact_id=client AND g.status='signed'
      AND g.sent_at IS NOT NULL AND g.signed_at IS NOT NULL AND s.accepted_terms AND s.content_hash=g.rendered_content_hash
      AND private.agreement_signatures_satisfied(g);
  PERFORM pg_temp.as_test_user(payer,f->>'email');
  member_open:=public.member_paid_access_allowed();
  PERFORM pg_temp.as_test_user(NULL,NULL);
  IF member_open IS DISTINCT FROM false OR private.enrollment_payment_satisfied(a) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Foundations: signature did not leave access gated on payment'; END IF;

  IF route='invoice' THEN
    IF private.backoffice_enrollment_agreement_ready(a) IS NOT TRUE THEN
      RAISE EXCEPTION 'Foundations: agreement not ready for invoice'; END IF;
    draft:=private.create_enrollment_invoice(issue);
    inv:=(draft->>'id')::uuid;
    IF inv IS NULL OR draft->>'status' IS DISTINCT FROM 'draft' OR draft->>'activation_id' IS DISTINCT FROM activation::text
      OR draft->>'currency' IS DISTINCT FROM 'CAD' OR (draft->>'total_cents')::int IS DISTINCT FROM approved
      THEN RAISE EXCEPTION 'Foundations: draft is not the selected enrollment price'; END IF;
    issue:=issue||jsonb_build_object('invoice_id',inv,'gateway','nmi','token_hash',token,'payer_email',f->>'email');
    delivery:=public.payment_invoice_command('claim_send',issue);
    SELECT payment_request_id INTO STRICT req FROM private.payment_invoices
      WHERE id=inv AND activation_id=activation AND sent_at IS NULL AND payment_request_id IS NOT NULL;
    BEGIN
      PERFORM public.nmi_checkout_command('context',payload);
      RAISE EXCEPTION 'Foundations: unsent invoice opened';
    EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'link_unavailable' THEN RAISE; END IF; END;
    PERFORM public.payment_invoice_command('sent',issue||jsonb_build_object(
      'claim_id',delivery->>'claim_id','mail_provider','resend','mail_message_id',gen_random_uuid()));
    IF NOT EXISTS (SELECT FROM private.payment_invoices WHERE id=inv AND sent_at IS NOT NULL)
      THEN RAISE EXCEPTION 'Foundations: simulated invoice send not acknowledged'; END IF;
  ELSIF route='payment_link' THEN
    req:=public.staff_create_enrollment_payment_request(client,issue||jsonb_build_object(
      'gateway','nmi','product','program_plan','plan_code',a.plan_code,'country','CA','currency',a.currency,
      'plan','monthly','total_cents',approved,'schedule',jsonb_build_array(
        jsonb_build_object('amount_cents',approved,'due_at',now()))),token,nonce);
  ELSE RAISE EXCEPTION 'Foundations: unknown issue route'; END IF;
  IF NOT EXISTS(SELECT FROM private.payment_requests r WHERE r.id=req AND r.activation_id=activation
    AND r.contact_id=client AND r.plan_code=a.plan_code AND r.plan_price_id=a.plan_price_id AND r.total_cents=approved
    AND r.currency='CAD' AND r.product='program_plan' AND r.plan='monthly' AND r.merchant_route='CA_NMI'
    AND r.provider_mode='sandbox' AND private.nmi_enrollment_payer(r,payer))
    THEN RAISE EXCEPTION 'Foundations: payment route or payer mismatch'; END IF;
  summary:=public.payment_service_command('summary',payload);
  IF a.plan_code='holistic_foundations_monthly_99' THEN
    IF summary->>'billing_interval_months' IS DISTINCT FROM '1'
      OR summary->>'minimum_commitment_months' IS DISTINCT FROM '3'
      OR summary->>'minimum_contract_amount_cents' IS DISTINCT FROM '29700'
      OR summary->>'monthly_amount_cents' IS DISTINCT FROM '9900'
      OR summary ? 'enrollment_payment_options' THEN RAISE EXCEPTION 'Incorrect current monthly terms'; END IF;
    BEGIN
      UPDATE private.payment_requests SET total_cents=9901 WHERE id=req;
      RAISE EXCEPTION 'Unexpected amount accepted for CAD 99';
    EXCEPTION WHEN check_violation THEN NULL; END;
  END IF;
  BEGIN
    PERFORM public.nmi_checkout_command('context',payload-'recurring_consent');
    RAISE EXCEPTION 'Foundations: missing recurring consent accepted';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'consent_required' THEN RAISE; END IF; END;
  opened:=public.nmi_checkout_command('context',payload);
  IF summary->>'merchant_route' IS DISTINCT FROM 'CA_NMI' OR summary->>'currency' IS DISTINCT FROM 'CAD'
    OR opened->>'product' IS DISTINCT FROM 'program_plan' OR opened->>'plan' IS DISTINCT FROM 'monthly'
    OR opened->>'currency' IS DISTINCT FROM 'CAD' OR (opened->>'amount_cents')::int IS DISTINCT FROM approved
    THEN RAISE EXCEPTION 'Foundations: wrong checkout amount or route'; END IF;
  -- A receipt entered between viewing a link and submitting the card cannot
  -- leave the full old amount collectible. Roll back the simulated race.
  BEGIN
    PERFORM pg_temp.as_test_user(actor,(SELECT email FROM auth.users WHERE id=actor));
    PERFORM public.record_enrollment_finance_action(client,activation,'credit','Synthetic pre-checkout credit',
      '{"amount_cents":100}'::jsonb,gen_random_uuid());
    PERFORM pg_temp.as_test_user(NULL,NULL);
    PERFORM public.nmi_checkout_command('claim',payload);
    RAISE EXCEPTION 'Stale checkout remained collectible';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'plan_not_available' THEN RAISE; END IF; END;
  claim:=public.nmi_checkout_command('claim',payload);
  IF claim#>>'{attempt,payment_request_id}' IS DISTINCT FROM req::text OR
     (claim#>>'{attempt,amount_cents}')::int IS DISTINCT FROM approved
    THEN RAISE EXCEPTION 'Foundations: checkout claim changed'; END IF;
  sale:=jsonb_build_object('provider_mode','sandbox','reference',claim#>>'{attempt,reference}',
    'provider_transaction_id',floor(random()*1e14+1e14)::bigint::text,'status','paid',
    'vault_id','test_'||replace(gen_random_uuid()::text,'-',''),'currency','CAD','amount_cents',approved);
  PERFORM public.nmi_payment_command('outcome',sale);
  PERFORM public.nmi_payment_command('outcome',sale);
  IF route='invoice' THEN
    SELECT private.enrollment_invoice_snapshot(i) INTO STRICT receipt FROM private.payment_invoices i WHERE i.id=inv;
    IF receipt->>'status' IS DISTINCT FROM 'paid' OR (receipt->>'ledger_paid_cents')::int IS DISTINCT FROM approved
      THEN RAISE EXCEPTION 'Foundations: invoice status or ledger mismatch'; END IF;
  END IF;
  IF NOT EXISTS(SELECT FROM public.journey_enrollment_activations j WHERE j.id=activation
      AND j.payment_status='paid' AND private.enrollment_payment_satisfied(j) AND j.access_status='active')
    OR (SELECT count(*) FROM private.nmi_payment_ledger WHERE payment_request_id=req AND status='succeeded'
      AND provider_mode='sandbox' AND signed_amount_cents=approved AND currency='CAD')<>1
    OR NOT EXISTS(SELECT FROM private.nmi_enrollment_billing b JOIN private.payment_installments p
      ON p.request_id=b.payment_request_id WHERE b.payment_request_id=req AND b.status='active'
      AND p.number=2 AND p.amount_cents=approved AND p.due_at>now() AND p.status='pending')
    OR (SELECT to_jsonb(g) FROM public.client_agreements g WHERE g.id=agreement) IS DISTINCT FROM signed_copy
    OR (SELECT to_jsonb(s) FROM public.agreement_acceptances s WHERE s.client_agreement_id=agreement) IS DISTINCT FROM acceptance
    THEN RAISE EXCEPTION 'Foundations: simulated payment, ledger, access or signature check failed'; END IF;
  PERFORM pg_temp.as_test_user(payer,f->>'email');
  member_open:=public.member_paid_access_allowed();
  PERFORM pg_temp.as_test_user(NULL,NULL);
  IF member_open IS NOT TRUE THEN RAISE EXCEPTION 'Foundations: signed-in member lacks access after payment'; END IF;
  RETURN jsonb_build_object('plan',a.plan_code,'amount_cents',approved,'currency','CAD','mode','sandbox',
    'activation',activation,'enrollment','PASS','agreement_sent','PASS','agreement_signed','PASS',
    'access_before_payment_blocked','PASS','issue_route',route,'recurring_consent_required','PASS',
    'payment_open','PASS','simulated_sale','PASS','one_ledger_credit','PASS','next_installment','PASS',
    'signature_preserved','PASS','full_member_access','PASS') ||
    CASE WHEN route='invoice' THEN jsonb_build_object('draft','PASS','invoice_send_simulated','PASS')
      ELSE jsonb_build_object('enrollment_payment_request','PASS') END;
END $proof$;

-- Synthetic current plan for old TEST restores only. Never change an
-- existing offer or any existing agreement. Run in the rollback harness.
CREATE OR REPLACE FUNCTION pg_temp.seed_current_foundations()
RETURNS void LANGUAGE plpgsql AS $monthly$
DECLARE product constant text:='holistic_foundations_monthly_99';
BEGIN
  IF NOT EXISTS (SELECT FROM private.payment_configuration WHERE singleton AND enabled AND provider_mode='sandbox')
    THEN RAISE EXCEPTION 'Enabled sandbox required'; END IF;
  IF EXISTS (SELECT FROM public.program_product_plans WHERE plan_code=product) THEN RETURN; END IF;
  LOCK TABLE public.program_agreement_requirements IN ACCESS EXCLUSIVE MODE NOWAIT;
  IF NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='public.program_agreement_requirements'::regclass
      AND tgname='backfill_program_agreement_requirement_trigger' AND tgenabled='O')
    THEN RAISE EXCEPTION 'Check TEST backfill trigger'; END IF;
  ALTER TABLE public.program_agreement_requirements DISABLE TRIGGER backfill_program_agreement_requirement_trigger;
  -- Mirror 20261221144437's current minimum in an isolated fixture. The
  -- recovered schema lacks this plan. Do not replace the old CAD 89 price.
  INSERT INTO public.program_product_plans(plan_code,program_code,display_name,billing_cadence,
    minimum_commitment_months,minimum_contract_amount_cents,post_commitment_behavior,active)
  VALUES(product,'holistic-foundations','TEST Foundations monthly','monthly',3,29700,
    'continues_month_to_month',true);
  INSERT INTO public.program_plan_prices(plan_code,market_code,country_code,currency,
    amount_cents,merchant_route,checkout_state)
  SELECT product,market_code,country_code,currency,9900,route_key,'sandbox_ready'
    FROM public.payment_merchant_routes WHERE market_code='CA' AND currency='CAD';
  WITH t AS (
    INSERT INTO public.agreement_templates(agreement_key,name,version,content_text,content_hash,status,
      audience,document_type,merge_schema)
    VALUES(gen_random_uuid()::text,'TEST ONLY','TEST','TEST Membership {{client_name}}','computed by trigger',
      'published','client','client_contract','{"required":["client_name"],"optional":[]}')
    RETURNING id
  )
  INSERT INTO public.program_agreement_requirements(program_code,agreement_template_id,required,active,
    billing_choice,currency,plan_code)
  SELECT 'holistic-foundations',id,true,true,'monthly','CAD',product FROM t;
  ALTER TABLE public.program_agreement_requirements ENABLE TRIGGER backfill_program_agreement_requirement_trigger;
END $monthly$;

-- Optional replay for a fresh local restore by scripts/test-payment-database.cjs.
-- Run SELECT pg_temp.prove_local_foundations() inside BEGIN / ROLLBACK after
-- loading fixtures.sql and this file. The historical baseline contains the
-- CAD monthly plan but omits managed Auth fields, app data and contracts.
CREATE OR REPLACE FUNCTION pg_temp.prove_local_foundations(current_offer boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql AS $local$
DECLARE
  product text:=CASE WHEN current_offer THEN 'holistic_foundations_monthly_99'
    ELSE 'holistic_foundations_3_month' END;
BEGIN
  IF current_database() !~ '^rva_gate_[0-9]+_[0-9]+$'
    OR NOT EXISTS (SELECT FROM private.payment_configuration WHERE singleton AND provider_mode='sandbox')
    OR EXISTS (SELECT FROM auth.users)
    THEN RAISE EXCEPTION 'Fresh disposable local database required'; END IF;
  ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS role text, ADD COLUMN IF NOT EXISTS aud text,
    ADD COLUMN IF NOT EXISTS is_anonymous boolean;
  INSERT INTO public.journey_definitions(journey_key,name,audience)
    VALUES('direct_membership','Local membership','client') ON CONFLICT DO NOTHING;
  INSERT INTO public.journey_step_definitions(journey_key,step_key,step_order,name,step_type,required)
    VALUES('direct_membership','application_capture',1,'Contact','form',true),
      ('direct_membership','payment_agreement',2,'Agreement','form',true) ON CONFLICT DO NOTHING;
  INSERT INTO public.staff_permission_catalog(permission_key,label,category)
    SELECT k,k,'Finance' FROM unnest(ARRAY['finance.view','finance.manage','crm.view']) k ON CONFLICT DO NOTHING;
  INSERT INTO public.staff_role_permission_defaults(role,permission_key,allowed)
    SELECT 'owner',k,true FROM unnest(ARRAY['finance.view','finance.manage','crm.view']) k
    ON CONFLICT(role,permission_key) DO UPDATE SET allowed=true;
  UPDATE private.payment_configuration SET enabled=true WHERE singleton AND provider_mode='sandbox';
  IF current_offer THEN
    PERFORM pg_temp.seed_current_foundations();
  ELSE
    UPDATE public.program_plan_prices SET checkout_state='sandbox_ready'
      WHERE plan_code=product AND market_code='CA';
    WITH t AS (
      INSERT INTO public.agreement_templates(agreement_key,name,version,content_text,content_hash,status,
        audience,document_type,merge_schema)
      VALUES(gen_random_uuid()::text,'TEST ONLY','TEST','TEST Membership {{client_name}}','computed by trigger',
        'published','client','client_contract','{"required":["client_name"],"optional":[]}')
      RETURNING id
    )
    INSERT INTO public.program_agreement_requirements(program_code,agreement_template_id,required,active,
      billing_choice,currency,plan_code)
    SELECT 'holistic-foundations',id,true,true,'monthly','CAD',product FROM t;
  END IF;
  RETURN pg_temp.prove_foundations(pg_temp.signed_enrollment(product,'CA'),
    'payment_link') - 'activation';
END $local$;
