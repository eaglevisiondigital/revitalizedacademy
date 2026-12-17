-- Use the browser's IANA civil day for the duration of one RPC. Never change
-- the connection TimeZone, which also affects unrelated access checks.
begin;

-- Managed Postgres can reject function-level SET for custom parameters.
-- Restore the prior value before returning. Errors roll back the local
-- change with the enclosing statement or PL/pgSQL exception block.
create function private.use_browser_zone(p_time_zone text)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_time_zone is null or length(p_time_zone) > 100
    or (p_time_zone <> 'UTC' and (strpos(p_time_zone,'/') = 0 or p_time_zone ~ '^(posix|right)/'))
    or not exists (select from pg_catalog.pg_timezone_names where name = p_time_zone)
  then raise exception 'Choose a valid regional time zone' using errcode='22023'; end if;
  perform set_config('rva.browser_zone', p_time_zone, true);
end $$;

-- The zone is client input, never the date or any account identifier. Scope
-- and ownership remain the responsibility of the original commands.
create function private.browser_day(p_fallback text default 'UTC')
returns date language sql stable security invoker set search_path = '' as $$
  select (statement_timestamp() at time zone
    coalesce(nullif(current_setting('rva.browser_zone',true),''),p_fallback,'UTC'))::date;
$$;
revoke all on function private.use_browser_zone(text), private.browser_day(text)
  from public,anon,authenticated,service_role;
grant execute on function private.use_browser_zone(text) to authenticated;

-- Keep the role, ownership, revision, range and locking checks in one place.
do $migration$
declare source_sql text;
begin
  select pg_get_functiondef(oid) into source_sql from pg_proc
  where oid='private.challenge_owner_progress(uuid,numeric,date,timestamptz,uuid)'::regprocedure
    and prosecdef and md5(prosrc)='51c1e5ff4279b301ddeec6597a1a3fac';
  if source_sql is null then raise exception 'Reconcile creator challenge progress first'; end if;
  execute replace(source_sql, 'statement_timestamp()::date', 'private.browser_day()');
end $migration$;

-- Distinct read and write arities keep the existing positional SQL and
-- named PostgREST contracts available while cached browsers roll forward.
create function public.challenge_owner_progress(p_challenge uuid,p_time_zone text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  prior_zone text := coalesce(current_setting('rva.browser_zone',true),'');
  result jsonb;
begin
  perform private.use_browser_zone(p_time_zone);
  result := private.challenge_owner_progress(p_challenge,null,null,null,null);
  perform set_config('rva.browser_zone',prior_zone,true);
  return result;
end $$;

create function public.challenge_owner_progress(p_challenge uuid,p_value numeric,p_day date,
  p_definition timestamptz,p_revision uuid,p_time_zone text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  prior_zone text := coalesce(current_setting('rva.browser_zone',true),'');
  result jsonb;
begin
  perform private.use_browser_zone(p_time_zone);
  result := private.challenge_owner_progress(p_challenge,p_value,p_day,p_definition,p_revision);
  perform set_config('rva.browser_zone',prior_zone,true);
  return result;
exception when serialization_failure then
  -- A stale form can never succeed by replaying the identical request.
  -- Let real serialization failures bubble up for a transaction retry.
  if sqlerrm <> 'Reopen My progress before saving' then raise; end if;
  raise exception using errcode='PT409',message=sqlerrm;
end $$;

revoke all on function public.challenge_owner_progress(uuid,text),
  public.challenge_owner_progress(uuid,numeric,date,timestamptz,uuid,text)
  from public,anon,authenticated,service_role;
grant execute on function public.challenge_owner_progress(uuid,text),
  public.challenge_owner_progress(uuid,numeric,date,timestamptz,uuid,text)
  to authenticated;
notify pgrst, 'reload schema';
commit;
