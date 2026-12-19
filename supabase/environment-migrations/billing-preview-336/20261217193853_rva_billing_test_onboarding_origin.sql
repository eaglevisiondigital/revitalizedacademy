-- Isolated #350 billing branch only. The parent must keep its beta origin.
-- Pin the single allowed destination for future enrollment invitations.
-- No outstanding access or delivery link may be repointed.
begin;
lock table public.app_runtime_config in access exclusive mode;
do $guard$
begin
  if not exists (select from public.app_runtime_config where config_key='deployment_environment'
        and active and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic'
        and config_value->>'supabase_ref'='bvooallokgfktssadsrv')
    or not exists (select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
    or not exists (select from pg_constraint where conrelid='public.app_runtime_config'::regclass
        and conname='staging_onboarding_origin' and convalidated)
    or not exists (select from public.app_runtime_config where config_key='client_onboarding'
        and active and config_value->>'origin'='https://beta.revitalizedacademy.com')
    or not exists (select from supabase_migrations.schema_migrations where name='preview_20261214184259_rva_336_staging_billing_bridge')
    or to_regprocedure('public.billing_test_hold_command(text,jsonb)') is null
    or to_regprocedure('public.test_invoice_series_command(text,jsonb)') is null
    or exists (select from public.journey_access_links where active)
    or exists (select from private.agreement_signer_invitations)
    or exists (select from public.notification_delivery_jobs)
    or exists (select from auth.users)
  then raise exception 'Expected unused isolated billing TEST invitation configuration'; end if;
end;
$guard$;
alter table public.app_runtime_config drop constraint staging_onboarding_origin;
update public.app_runtime_config
  set config_value=jsonb_set(config_value,'{origin}',to_jsonb('https://deploy-preview-350--revitalizedacademy.netlify.app'::text))
  where config_key='client_onboarding';
alter table public.app_runtime_config add constraint staging_onboarding_origin
  check (config_key <> 'client_onboarding' or
    (active is true and (config_value->>'origin') is not distinct from 'https://deploy-preview-350--revitalizedacademy.netlify.app'));
commit;
