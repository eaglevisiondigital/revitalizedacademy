-- Disposable rehearsal only. Separately authorized catalog configuration is not part of the migration.
BEGIN;
DO $config$
DECLARE
  p public.program_catalog;
  saved jsonb;
  template uuid;
  previous_count bigint;
BEGIN
  IF current_database() !~ '^rva_ss_[a-z0-9_]+$' OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
    OR inet_client_addr() IS DISTINCT FROM '127.0.0.1'::inet OR current_setting('session_replication_role')<>'origin'
    OR EXISTS (SELECT FROM auth.users WHERE email IS NULL OR email NOT LIKE '%@example.invalid')
    OR EXISTS (SELECT FROM public.contacts WHERE email IS NULL OR email NOT LIKE '%@example.invalid')
    OR EXISTS (SELECT FROM public.payment_merchant_routes WHERE payment_enabled)
  THEN RAISE EXCEPTION 'Disposable #333 rehearsal database required'; END IF;
  PERFORM set_config('request.jwt.claim.sub',(SELECT id::text FROM auth.users WHERE email='test-owner@example.invalid'),true);
  SELECT * INTO STRICT p FROM public.program_catalog WHERE program_code='total-wellness-6' AND name='6-Month Intensive'
    AND active AND (pricing->>'one_time_cents')::int=900000 AND pricing->>'currency' IS NULL FOR UPDATE;
  SELECT t.id INTO STRICT template
  FROM public.program_agreement_requirements r JOIN public.agreement_templates t ON t.id=r.agreement_template_id
  WHERE r.program_code='holistic-foundations' AND r.plan_code='holistic_foundations_6_month' AND r.active AND r.required
    AND EXISTS (SELECT FROM public.journey_enrollment_activations old
      WHERE old.contact_id='4e8a3160-413d-40cf-a999-000000000001' AND old.plan_code=r.plan_code
        AND private.agreement_requirement_matches_price(r,old.plan_price_id))
    AND r.billing_choice='monthly' AND t.status='published'
    AND t.audience='client' AND t.document_type='client_contract' AND t.version='MK7-6-MONTH'
    AND t.id='eb0dabbf-1f08-4543-9720-24df1e666a50' AND t.content_text LIKE 'SYNTHETIC TEST ONLY.%';
  SELECT count(*) INTO previous_count FROM public.client_agreements;
  IF EXISTS (SELECT FROM public.program_agreement_requirements WHERE program_code=p.program_code AND active AND required)
    OR EXISTS (SELECT FROM public.client_memberships WHERE program_code=p.program_code AND status IN ('pending','active'))
  THEN RAISE EXCEPTION 'Fresh, unused Intensive fixture required'; END IF;
  saved:=public.staff_update_program(p.program_code,p.updated_at,p.name,p.program_type,p.active,p.default_commitment_months,
    (p.metadata->>'duration_days')::int,(p.pricing->>'weekly_cents')::int,(p.pricing->>'monthly_cents')::int,
    (p.pricing->>'one_time_cents')::int,NULL,NULL,'CAD');
  IF (saved-'updated_at') IS DISTINCT FROM (jsonb_set(to_jsonb(p),'{pricing,currency}','"CAD"')-'updated_at') THEN
    RAISE EXCEPTION 'Qualifying currency unexpectedly changed another catalog value';
  END IF;
  -- A catalog-only choice has no price row, so its exact approved interval is NULL.
  INSERT INTO public.program_agreement_requirements(program_code,agreement_template_id,required,active,
    billing_choice,currency,plan_code,billing_interval_months)
  VALUES(p.program_code,template,true,true,'one_time','CAD',NULL,NULL);
  IF previous_count<>(SELECT count(*) FROM public.client_agreements) THEN
    RAISE EXCEPTION 'Unexpected agreement backfill in isolated configuration';
  END IF;
  RAISE NOTICE 'PASS Intensive catalog CAD 9000.00, same published test template, exact one-time mapping, no agreement backfill.';
END
$config$;
COMMIT;
