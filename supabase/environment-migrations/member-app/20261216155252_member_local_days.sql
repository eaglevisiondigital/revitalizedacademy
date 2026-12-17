-- Requires browser_local_day, the member-app Health Mission and challenge
-- contracts, and coaching_habit_library. No change to prior completion dates.
begin;

-- A legacy UTC row for Dec 16 might actually be a Dec 15 local completion.
-- Keep both keys so checking in on Dec 16 locally cannot erase that record.
-- Do not cascade through unexpected dependencies on the original key.
alter table private.health_mission_checkins
  add column local_calendar boolean not null default false,
  drop constraint health_mission_checkins_pkey,
  add primary key(habit_id,checkin_date,local_calendar);

-- This optional hint is set only by a successful member check-in, so the
-- staff read can follow that member's last explicit clock. Never return it.
alter table private.health_missions add column last_checkin_zone text;

do $migration$
declare
  definition text;
  prior constant text := $prior$SELECT bool_or(checkin.checkin_date = current_date AND checkin.completed) AS done_today,
              count(*) FILTER (WHERE checkin.completed) AS completed_days
            FROM private.health_mission_checkins checkin
            WHERE p_can_view_completion AND checkin.habit_id = habit.id$prior$;
  -- Same treatment as get_my_habit_progress. A local undo supersedes an
  -- older UTC completion for the same civil day. Preserve original rows.
  replacement constant text := $new$SELECT bool_or(actual.day = private.browser_day(mission.last_checkin_zone)
                AND actual.completed) AS done_today,
              count(*) FILTER (WHERE actual.completed) AS completed_days
            FROM (
              SELECT DISTINCT ON (day)
                CASE WHEN ch.local_calendar THEN ch.checkin_date ELSE
                  (ch.updated_at AT TIME ZONE coalesce(nullif(current_setting('rva.browser_zone',true),''),
                    mission.last_checkin_zone,'UTC'))::date END AS day,
                ch.completed
              FROM private.health_mission_checkins ch
              WHERE p_can_view_completion AND ch.habit_id = habit.id
              ORDER BY day, ch.local_calendar DESC, ch.updated_at DESC
            ) actual$new$;
begin
  -- Abort on drift instead of replacing a newer scope or authorization rule.
  if not exists (select from pg_proc where oid='private.get_my_habit_progress(date,text)'::regprocedure
      and prosecdef and md5(prosrc)='2b95c0d2c4991892f0e1bb2e82571de3') then
    raise exception 'Reconcile habit scoring and local check-ins first';
  end if;
  select pg_get_functiondef(oid) into definition from pg_proc
    where oid='private.health_mission_snapshot(uuid,uuid,boolean,boolean)'::regprocedure
      and prosecdef and md5(prosrc)='f340394a6ccb910bd3e2627dc419dbe9';
  if definition is null or strpos(definition,prior)=0 then
    raise exception 'Reconcile Health Mission snapshot first';
  end if;
  definition := replace(definition,prior,replacement);
  -- Never let a clock change unlock a date already locked by the staff
  -- editor. The editor still uses its original authorization and cutoff.
  definition := replace(definition,'current_date','private.browser_day(mission.last_checkin_zone)');
  execute replace(definition,'p_can_manage AND private.browser_day(mission.last_checkin_zone) < mission.starts_on',
    'p_can_manage AND current_date < mission.starts_on AND mission.last_checkin_zone IS NULL');

  select pg_get_functiondef(oid) into definition from pg_proc
    where oid='private.set_client_health_mission(uuid,date,jsonb)'::regprocedure
      and prosecdef and md5(prosrc)='02269d4f3f529c34e95f07ae33ab23ab';
  if definition is null then raise exception 'Reconcile Health Mission editor first'; end if;
  execute replace(definition,'current_date >= mission.starts_on',
    '(current_date >= mission.starts_on OR mission.last_checkin_zone IS NOT NULL)');

  -- An actor ahead of UTC could check in before staff see the milestone as
  -- active. A saved entry always locks that milestone, even on a timezone change.
  select pg_get_functiondef(oid) into definition from pg_proc
    where oid='private.health_mission_milestone_is_editable(private.health_missions,integer,boolean,boolean)'::regprocedure
      and prosecdef and md5(prosrc)='133d09dbb7bfc3fead9e99bf0ea76cda';
  if definition is null then raise exception 'Reconcile milestone edit guards first'; end if;
  execute replace(definition,'SELECT p_can_manage AND (',
    'SELECT p_can_manage AND NOT EXISTS (
       SELECT 1 FROM private.health_mission_habits h JOIN private.health_mission_checkins ch ON ch.habit_id=h.id
       WHERE h.mission_id=p_mission.id AND h.end_day=p_end_day
     ) AND (');

  -- Keep the existing membership gate and row lock; calculate the active
  -- window on the server with the same clock used for the returned snapshot.
  select pg_get_functiondef(oid) into definition from pg_proc
    where oid='private.set_my_health_mission_habit(uuid,boolean)'::regprocedure
      and prosecdef and md5(prosrc)='fac633a083a21e536ebcfaf5f6d1bb2a';
  if definition is null then raise exception 'Reconcile Health Mission check-in first'; end if;
  definition := replace(definition,'current_date','private.browser_day(mission.last_checkin_zone)');
  definition := replace(definition,'(habit_id, checkin_date, completed, member_user_id)',
    '(habit_id, checkin_date, completed, member_user_id, local_calendar)');
  definition := replace(definition,'p_completed, auth.uid())','p_completed, auth.uid(), true)');
  definition := replace(definition,'ON CONFLICT (habit_id, checkin_date)',
    'ON CONFLICT (habit_id, checkin_date, local_calendar)');
  definition := replace(definition,'RETURN private.health_mission_snapshot(',
    $guard$UPDATE private.health_missions SET last_checkin_zone=current_setting('rva.browser_zone',true)
    WHERE id=mission.id AND nullif(current_setting('rva.browser_zone',true),'') IS NOT NULL
      AND last_checkin_zone IS DISTINCT FROM current_setting('rva.browser_zone',true);
  RETURN private.health_mission_snapshot($guard$);
  execute definition;

  select pg_get_functiondef(oid) into definition from pg_proc
    where oid='private.member_challenges(uuid,numeric,date,timestamptz,timestamptz,uuid)'::regprocedure
      and prosecdef and md5(prosrc)='94f3d6ff5e19ed85040b13845110f578';
  if definition is null then raise exception 'Reconcile challenge detail first'; end if;
  execute replace(definition,'statement_timestamp()::date','private.browser_day()');
end $migration$;

create function public.get_my_health_mission(p_time_zone text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  prior_zone text := coalesce(current_setting('rva.browser_zone',true),'');
  result jsonb;
begin
  perform private.use_browser_zone(p_time_zone);
  result := private.get_my_health_mission();
  perform set_config('rva.browser_zone',prior_zone,true);
  return result;
end $$;
create function public.set_my_health_mission_habit(p_habit_id uuid,p_completed boolean,p_day date,p_time_zone text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  prior_zone text := coalesce(current_setting('rva.browser_zone',true),'');
  result jsonb;
begin
  perform private.use_browser_zone(p_time_zone);
  if p_day is distinct from (statement_timestamp() at time zone p_time_zone)::date then
    raise exception 'Refresh the mission before checking in' using errcode='PT409';
  end if;
  result := private.set_my_health_mission_habit(p_habit_id,p_completed);
  perform set_config('rva.browser_zone',prior_zone,true);
  return result;
end $$;

create function public.member_challenges(p_enrollment uuid,p_time_zone text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  prior_zone text := coalesce(current_setting('rva.browser_zone',true),'');
  result jsonb;
begin
  perform private.use_browser_zone(p_time_zone);
  result := private.member_challenges(p_enrollment,null,null,null,null,null);
  perform set_config('rva.browser_zone',prior_zone,true);
  return result;
end $$;
create function public.member_challenges(p_enrollment uuid,p_value numeric,p_day date,p_revision timestamptz,
  p_definition timestamptz,p_actor uuid,p_time_zone text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  prior_zone text := coalesce(current_setting('rva.browser_zone',true),'');
  result jsonb;
begin
  perform private.use_browser_zone(p_time_zone);
  result := private.member_challenges(p_enrollment,p_value,p_day,p_revision,p_definition,p_actor);
  perform set_config('rva.browser_zone',prior_zone,true);
  return result;
exception when serialization_failure then
  -- A stale form can never succeed by replaying the identical request.
  -- Let real serialization failures bubble up for a transaction retry.
  if sqlerrm <> 'Reload this challenge before saving' then raise; end if;
  raise exception using errcode='PT409',message=sqlerrm;
end $$;

revoke all on function public.get_my_health_mission(text),
  public.set_my_health_mission_habit(uuid,boolean,date,text),
  public.member_challenges(uuid,text),
  public.member_challenges(uuid,numeric,date,timestamptz,timestamptz,uuid,text)
  from public,anon,authenticated,service_role;
grant execute on function public.get_my_health_mission(text),
  public.set_my_health_mission_habit(uuid,boolean,date,text),
  public.member_challenges(uuid,text),
  public.member_challenges(uuid,numeric,date,timestamptz,timestamptz,uuid,text)
  to authenticated;
notify pgrst, 'reload schema';
commit;
