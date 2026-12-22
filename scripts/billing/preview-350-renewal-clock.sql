-- Apply manually on TEST preview #350 only. Never provision a worker credential
-- or activate collection as part of installation. No calls during this install.
begin;
set local lock_timeout = '4s';
do $guard$
begin
  if private.billing_test_receipt_enabled() is not true
    or not exists (select from public.app_runtime_config where config_key='client_onboarding'
      and active and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
    or not exists (select from supabase_migrations.schema_migrations
      where name='preview_20261222200900_rva_350_renewal_claim')
    or to_regprocedure('public.billing_test_claim_renewal(text,jsonb,uuid,uuid,integer,integer,uuid,timestamptz)') is null
  then raise exception 'Isolated TEST billing preview #350 required'; end if;
end;
$guard$;

create extension if not exists pg_cron;

-- The only possible request is a worker-authenticated empty POST to #350.
-- Guard expiry and cycle selection remain server-side in the deployed handler.
create function private.billing_350_due_tick() returns bigint
language plpgsql security invoker set search_path='' as $$
declare
  credential text;
begin
  if private.billing_test_receipt_enabled() is not true
    or not exists (select from public.app_runtime_config where config_key='client_onboarding'
      and active and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
    or not exists (select from cron.job where jobname='rva-350-managed-due' and active)
    or not exists (select from private.nmi_billing_schedules n
      join public.membership_subscriptions s on s.id=n.subscription_id
      where n.period_due_at<=now() and n.cycle>=2 and n.current_attempt_id is null
        and s.status='active' and not s.cancel_at_period_end and s.cancelled_at is null
        and n.consent_at is not null and n.vault_id is not null and n.initial_transaction_id is not null)
  then return null; end if;
  select decrypted_secret into credential from vault.decrypted_secrets where name='rva_350_renewal_worker';
  if credential is null or length(credential) not between 32 and 505 or credential ~ '[[:space:]]'
    then return null; end if;
  return net.http_post(url:='https://deploy-preview-350--revitalizedacademy.netlify.app/api/billing-subscriptions/run-due',
    headers:=jsonb_build_object('Authorization','Bearer '||credential,'Content-Type','application/json'),
    body:='{}'::jsonb, timeout_milliseconds:=30000);
end;
$$;
revoke all on function private.billing_350_due_tick() from public,anon,authenticated,service_role;
do $clock$
declare
  id bigint;
begin
  if exists(select from cron.job where jobname='rva-350-managed-due') then
    raise exception 'Existing clock cannot be replaced';
  end if;
  id:=cron.schedule('rva-350-managed-due','0 * * * *','select private.billing_350_due_tick()');
  perform cron.alter_job(id, active=>false);
  if not exists(select from cron.job where jobid=id and not active) then
    raise exception 'Clock is not disabled';
  end if;
end;
$clock$;
commit;
