-- One rollback-only exercise of the already installed RVA TEST functions.
-- Fixture identity, access, prior receipt, and current date must all match.
do $proof$
declare
  fixture constant uuid := '912eb5a9-ffe3-4d21-85a0-69b353993f13';
  zone constant text := 'America/Chicago';
  ref public.client_checkins%rowtype;
  coach uuid;
  week jsonb;
  observations jsonb := '[]';
  sample jsonb;
  original_sample jsonb;
  report jsonb;
  answers jsonb;
  late boolean;
  run integer;
  rid uuid;
  monday date;
  rejected text;
  unchanged boolean;
begin
  select c.* into strict ref from public.client_checkins c
    join auth.users m on c.created_by=m.id and m.email like '%@example.invalid'
    join public.client_access a on a.contact_id=c.contact_id and a.user_id=m.id
      and a.membership_id=c.membership_id and a.status='active'
    where c.id=fixture and c.status='submitted' and c.period_start='2026-12-21'
      and c.period_end='2026-12-27' and c.is_backfill is null
      and c.submitted_at='2026-12-29 15:15:28.351215+00'
      and c.period_start=date_trunc('week',statement_timestamp() at time zone zone)::date-7
    for update of c nowait;
  select ass.coach_user_id into strict coach from public.client_coach_assignments ass
    join auth.users u on u.id=ass.coach_user_id and u.email like '%@example.invalid'
    where ass.contact_id=ref.contact_id and ass.role='primary' and ass.status='active';
  if (select count(*) from jsonb_object_keys(ref.responses))<>20 then raise exception 'Fixture mismatch'; end if;
  begin
    -- Only this transaction sees the original synthetic week as unoccupied.
    update public.client_checkins set period_start=period_start-28,period_end=period_end-28
      where id=fixture and contact_id=ref.contact_id;
    foreach late in array array[true,false] loop
      monday := case when late then ref.period_start else ref.period_start+7 end;
      set local role authenticated;
      perform set_config('request.jwt.claim.sub',ref.created_by::text,true);
      week := case when late then public.get_my_previous_weekly_progress_checkin(zone)
              else public.get_my_weekly_progress_checkin(zone) end;
      if week->>'status' is distinct from 'not_started' or week->>'period_start' is distinct from monday::text
        or week->>'checkin_id' is not null or week->'responses' is distinct from '{}'::jsonb
        then raise exception 'Expected a missed or empty week'; end if;
      answers := case when (week->>'smart_sleep')::boolean then ref.responses-'sleep_hours' else ref.responses end;
      rid := null;
      for run in 1..2 loop
        perform set_config('request.jwt.claim.sub',ref.created_by::text,true);
        if auth.uid() is distinct from ref.created_by or current_user <> 'authenticated' then raise exception 'Member role'; end if;
        week := case when late then public.submit_my_previous_weekly_progress_checkin(answers,monday,zone)
                else public.submit_my_weekly_progress_checkin(answers,zone) end;
        if week->>'status' is distinct from 'submitted' or week->'responses' is distinct from answers
           or week->>'period_start' is distinct from monday::text or week->>'checkin_id' is null then
          raise exception 'Unexpected receipt';
        end if;
        if run=1 then rid := (week->>'checkin_id')::uuid;
        elsif rid::text is distinct from week->>'checkin_id' then raise exception 'Duplicate receipt'; end if;
        if rid=fixture then raise exception 'Expected fresh receipt'; end if;
        perform set_config('request.jwt.claim.sub',coach::text,true);
        if auth.uid() is distinct from coach or current_user <> 'authenticated' then raise exception 'Coach role'; end if;
        select jsonb_build_object(
          'checkin',(select jsonb_build_object('id',c.id,'period_start',c.period_start,'period_end',c.period_end,
            'is_backfill',c.is_backfill,'submitted_at',c.submitted_at,'status',c.status,
            'matches_answers',c.responses=answers,'sha256',encode(sha256(convert_to(to_jsonb(c)::text,'UTF8')),'hex'))
            from public.client_checkins c where c.contact_id=ref.contact_id and c.template_id=ref.template_id and c.period_start=monday),
          'progress_entries',(select jsonb_agg(jsonb_build_object('id',p.id,'metric_key',p.metric_key,
            'recorded_at',p.recorded_at,'metadata',p.metadata) order by p.metric_key)
            from public.progress_entries p where p.contact_id=ref.contact_id and p.metadata->>'checkin_id'=rid::text),
          'contact_activity',(select jsonb_agg(jsonb_build_object('id',a.id,'activity_type',a.activity_type,'metadata',a.metadata))
            from public.contact_activity a where a.contact_id=ref.contact_id and a.metadata->>'checkin_id'=rid::text)
        ) into sample;
        if sample#>>'{checkin,id}' is distinct from rid::text or sample#>'{checkin,is_backfill}' is distinct from to_jsonb(late)
          or sample#>'{checkin,matches_answers}' is distinct from 'true'::jsonb
          or jsonb_array_length(sample->'progress_entries') is distinct from (case when answers?'sleep_hours' then 10 else 9 end)
          or jsonb_array_length(sample->'contact_activity') is distinct from 1
          or sample#>>'{contact_activity,0,activity_type}' is distinct from 'weekly_checkin_submitted'
          or exists (select from jsonb_array_elements((sample->'progress_entries')||(sample->'contact_activity')) x
            where x->'metadata' is distinct from (jsonb_build_object('checkin_id',rid) ||
              case when late then '{"is_backfill":true}'::jsonb else '{}'::jsonb end))
          then raise exception 'Unexpected marker, link or row count for previous=%', late; end if;
        if run=1 then original_sample := sample;
        elsif sample is distinct from original_sample then raise exception 'Changed on retry'; end if;
      end loop;
      perform set_config('request.jwt.claim.sub',ref.created_by::text,true);
      rejected := null;
      begin
        if late then perform public.submit_my_previous_weekly_progress_checkin(answers||'{"stress":9}'::jsonb,monday,zone);
        else perform public.submit_my_weekly_progress_checkin(answers||'{"stress":9}'::jsonb,zone); end if;
      exception when unique_violation then rejected := sqlstate;
      end;
      if rejected is distinct from '23505' then raise exception 'Changed retry not rejected'; end if;
      observations := observations || jsonb_build_array(sample || jsonb_build_object('initial_status','not_started',
        'rpc',case when late then 'submit_my_previous_weekly_progress_checkin' else 'submit_my_weekly_progress_checkin' end,
        'answers',(select count(*) from jsonb_object_keys(answers)),'identical_retry_same_sample',true,'changed_retry',rejected));
      reset role;
    end loop;
    raise sqlstate 'PT901' using message='Roll back both synthetic submissions';
  exception when sqlstate 'PT901' then
    if sqlerrm <> 'Roll back both synthetic submissions' then raise; end if;
  end;
  select exists(select from public.client_checkins c where c.id=fixture and to_jsonb(c)=to_jsonb(ref))
    and not exists(select from jsonb_array_elements(observations) ob where
        exists(select from public.client_checkins c where c.id=(ob#>>'{checkin,id}')::uuid)
        or exists(select from public.progress_entries p where p.contact_id=ref.contact_id and p.metadata->>'checkin_id'=ob#>>'{checkin,id}')
        or exists(select from public.contact_activity a where a.contact_id=ref.contact_id and a.metadata->>'checkin_id'=ob#>>'{checkin,id}'))
    into unchanged;
  if not unchanged or jsonb_array_length(observations)<>2 then raise exception 'Rollback check failed'; end if;
  report := jsonb_build_object('observed_at',clock_timestamp(),'fixture',fixture,'zone',zone,
     'mode','Supabase SQL, authenticated role with original synthetic member and assigned coach subjects, rolled back',
     'ledger',(select version from supabase_migrations.schema_migrations where name='weekly_checkin_backfill_marker'),
     'observations',observations,'original_restored_and_trial_rows_absent',unchanged);
  perform set_config('test.rva_marker_report',report::text,true);
end
$proof$;
select current_setting('test.rva_marker_report')::jsonb as receipt;
