-- A null marker means the row predates tracking. Do not infer lateness from
-- dates, or change an on-time submission when it is read or retried later.
alter table public.client_checkins add column is_backfill boolean;
alter table public.client_checkins alter column is_backfill set default false;

-- Patch the existing writers in place, retaining their policies, grants and
-- any installation-specific metrics. Stamp each row on its initial write so
-- the progress sync trigger does not emit an extra update.
do $migration$
declare
  weekly text;
  submission text;
  previous_link constant text := $link$jsonb_build_object('checkin_id',NEW.id)$link$;
begin
  -- Pin the period selection, validation and retry branches to the previous
  -- weekly migration before modifying either submission path.
  select pg_get_functiondef(oid) into weekly from pg_proc
    where oid = 'private.rva_weekly_checkin_for_period(text,jsonb,boolean,boolean,date)'::regprocedure
      and prosecdef and encode(sha256(convert_to(prosrc,'UTF8')),'hex') =
        '1b48927badb586d4ed4b8e6c6d64d0bdbafd74cc351dc84f315e41994bb44056';
  if weekly is null then
    raise exception 'Reconcile the previous weekly check-in function before installing markers';
  end if;

  -- The trigger creates some readings and the submission activity. The
  -- weekly function creates the remaining readings. Keep checkin_id intact.
  select pg_get_functiondef(oid) into submission from pg_proc
    where oid = 'private.process_submitted_client_checkin()'::regprocedure and prosecdef;
  if cardinality(string_to_array(submission, previous_link)) is distinct from 3 then
    raise exception 'Expected the two check-in links for progress and activity';
  end if;
  execute replace(submission, previous_link,
    previous_link || $stamp$ || case when NEW.is_backfill then '{"is_backfill":true}'::jsonb else '{}'::jsonb end$stamp$);

  weekly := replace(weekly, 'submitted_at = metric_time, updated_at = now()',
    'submitted_at = metric_time, is_backfill = coalesce(p_previous,false), updated_at = now()');
  weekly := replace(weekly, 'responses,submitted_at,created_by)',
    'responses,submitted_at,created_by,is_backfill)');
  weekly := replace(weekly, 'cleaned,metric_time,actor)',
    'cleaned,metric_time,actor,coalesce(p_previous,false))');
  weekly := replace(weekly, $link$jsonb_build_object('checkin_id',item.id)$link$,
    $stamp$jsonb_build_object('checkin_id',item.id) || case when item.is_backfill then '{"is_backfill":true}'::jsonb else '{}'::jsonb end$stamp$);
  execute weekly;
end
$migration$;

notify pgrst, 'reload schema';
