-- The isolated bridge only shipped summary and receipt commands. Mirror
-- the two mode fields needed by the authenticated payment-link preflight.
begin;
do $guard$
begin
  if not exists (select from public.app_runtime_config where config_key='deployment_environment'
      and active and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
     or not exists (select from private.payment_configuration where singleton and provider_mode='sandbox')
     or not exists (select from pg_constraint where conname='preview_attempt_mode'
       and conrelid='private.nmi_payment_attempts'::regclass and convalidated)
  then raise exception 'Isolated billing review required'; end if;
end;
$guard$;

alter function public.payment_service_command(text,jsonb) set schema private;
revoke all on function private.payment_service_command(text,jsonb) from public, anon, authenticated, service_role;
create function public.payment_service_command(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if p_action='configuration' then
    return (select jsonb_build_object('enabled',enabled,'provider_mode',provider_mode)
            from private.payment_configuration where singleton and provider_mode='sandbox');
  end if;
  return private.payment_service_command(p_action,p_data);
end;
$$;
revoke all on function public.payment_service_command(text,jsonb) from public, anon, authenticated;
grant execute on function public.payment_service_command(text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
