-- Read-only. Run before and after the migration sequence on the verified PR 336 branch.
with active_mappings as (
  select count(*) filter (where program_code='holistic-foundations') as active_hf,
         md5(string_agg(to_jsonb(r)::text,',' order by id)) as fingerprint
  from public.program_agreement_requirements r where active
), history as (
  select count(*) as migrations, max(version) as latest,
         bool_or(name='staging_environment_guardrails') as staging_guard
  from supabase_migrations.schema_migrations
), objects as (
  select jsonb_object_agg(name,to_regclass(name) is not null) as relations
  from unnest(array[
    'private.payment_configuration','private.payment_requests','private.payment_invoices',
    'private.nmi_billing_history','private.nmi_payment_attempts','private.nmi_payment_ledger',
    'private.external_enrollment_deposits','private.external_enrollment_receipts'
  ]) as relation(name)
), commands as (
  select jsonb_object_agg(name,
           jsonb_build_object('installed',id is not null,
             'anonymous',has_function_privilege('anon',id,'execute'),
             'authenticated',has_function_privilege('authenticated',id,'execute'))) as rpc
  from (
    select name,to_regprocedure(name)::oid as id from unnest(array[
      'public.record_external_enrollment_deposit(uuid,uuid,text,integer,text,integer,date,integer,text,integer,date,integer)',
      'public.record_external_enrollment_receipt(uuid,uuid,integer,uuid)',
      'public.staff_billing_members_by_plan()','public.staff_billing_subscription_list(uuid)',
      'public.payment_invoice_command(text,jsonb)'
    ]) as signature(name)
  ) q
)
select history.*,active_mappings.*,objects.*,commands.*,
  (select count(*) from pg_constraint where conname in
   ('preview_attempt_mode','preview_ledger_mode','preview_webhook_mode')
   and connamespace='private'::regnamespace and convalidated) as sandbox_checks
from history,active_mappings,objects,commands;
