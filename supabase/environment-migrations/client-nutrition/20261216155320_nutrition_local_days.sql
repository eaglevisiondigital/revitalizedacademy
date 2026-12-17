-- Requires browser_local_day and the installed CL-12 Track 3 reader, target
-- sources and Advisor. Never change a selected diary date or stored log.
begin;
do $migration$
declare definition text;
begin
  -- The Advisor shows the preceding seven complete local days. Keep Chicago
  -- for the separate staff digest and older callers without a browser zone.
  select pg_get_functiondef(oid) into definition from pg_proc
    where oid='private.nutrition_diary_signals(uuid)'::regprocedure
    and not prosecdef and md5(prosrc)='3ba74a5b391f5ce3867b5434d7fff749';
  if definition is null then raise exception 'Reconcile nutrition signals first'; end if;
  execute replace(definition, $old$(now() AT TIME ZONE 'America/Chicago')::date$old$,
                              $new$private.browser_day('America/Chicago')$new$);

  -- Active plan boundaries must move with the diary's Today control. Keep
  -- historical date selection and all priority/source rules intact.
  select pg_get_functiondef(oid) into definition from pg_proc
    where oid='private.effective_nutrient_targets_for_contact(uuid)'::regprocedure
    and prosecdef and md5(prosrc)='fafc472bd1be764f8439dc126c63fba8';
  if definition is null then raise exception 'Reconcile nutrition target sources first'; end if;
  execute replace(definition, 'current_date', 'private.browser_day()');
end $migration$;

create function public.get_my_client_nutrition(p_log_date date,p_time_zone text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  prior_zone text := coalesce(current_setting('rva.browser_zone',true),'');
  result jsonb;
begin
  perform private.use_browser_zone(p_time_zone);
  result := public.get_my_client_nutrition(p_log_date);
  perform set_config('rva.browser_zone',prior_zone,true);
  return result;
end $$;
create function public.get_my_advisor_nutrition(p_time_zone text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  prior_zone text := coalesce(current_setting('rva.browser_zone',true),'');
  result jsonb;
begin
  perform private.use_browser_zone(p_time_zone);
  result := public.get_my_advisor_nutrition();
  perform set_config('rva.browser_zone',prior_zone,true);
  return result;
end $$;
revoke all on function public.get_my_client_nutrition(date,text),public.get_my_advisor_nutrition(text)
  from public,anon,authenticated,service_role;
grant execute on function public.get_my_client_nutrition(date,text),public.get_my_advisor_nutrition(text)
  to authenticated;
notify pgrst, 'reload schema';
commit;
