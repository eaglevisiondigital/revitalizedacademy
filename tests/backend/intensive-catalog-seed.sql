-- TEST ONLY. Include inside a rollback-only transaction, before the catalog.
DO $sandbox_seed$
BEGIN
  IF NOT EXISTS (SELECT FROM private.payment_configuration WHERE singleton AND provider_mode='sandbox')
    THEN RAISE EXCEPTION 'Sandbox fixtures only'; END IF;
  IF NOT EXISTS (SELECT FROM public.program_catalog WHERE program_code='total-wellness-12' AND active)
    THEN RAISE EXCEPTION 'Expected active TEST Intensive'; END IF;
  UPDATE public.app_runtime_config SET active=true,config_value=config_value||'{"status":"released"}'::jsonb
    WHERE config_key='production_client_agreement_publication';
  IF private.production_client_agreement_publication_released() IS NOT TRUE THEN
    RAISE EXCEPTION 'Missing TEST publication gate';
  END IF;
  LOCK TABLE public.program_agreement_requirements IN ACCESS EXCLUSIVE MODE NOWAIT;
  ALTER TABLE public.program_agreement_requirements DISABLE TRIGGER backfill_program_agreement_requirement_trigger;
  WITH legal AS (
    INSERT INTO public.agreement_templates(agreement_key,name,version,content_text,content_hash,
      audience,document_type,status,published_at,requires_signature,merge_schema)
    SELECT 'revitalized-academy-client-contract','TEST ONLY 12-Month Intensive '||ccy,
      'MK7-12-MONTH-INTENSIVE-'||ccy||'-R2','Synthetic agreement for '||ccy||' 30000.00. Signing amount 10000.00.',
      'computed by trigger','client','client_contract','published',now(),true,'{"required":[],"optional":[]}'
    FROM (VALUES ('USD'),('CAD')) m(ccy)
    RETURNING id,version)
  INSERT INTO public.program_agreement_requirements(program_code,plan_code,currency,billing_choice,
    agreement_template_id,active,required)
    SELECT 'total-wellness-12',NULL,split_part(version,'-',5),'one_time',id,true,true FROM legal;
  ALTER TABLE public.program_agreement_requirements ENABLE TRIGGER backfill_program_agreement_requirement_trigger;
END;
$sandbox_seed$;
