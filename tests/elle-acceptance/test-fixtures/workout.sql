-- Run only with the Supabase connector pinned to project ferlxtisjxdvkjkgkqiy.
-- This is fixture data, never a schema migration. No publication, new plan,
-- catalog edits, scheduling, activity creation, notifications or status changes.
do $qa$
declare
  account constant uuid := 'd58fdba5-0a06-4aa8-b18d-c5e217f3942c';
  person constant uuid := 'ef8637f6-8b80-4195-a55d-8e17b670924b';
  member constant uuid := '4271a0bf-4984-4235-a516-5e9c3e014448';
  target constant uuid := 'e20cd230-6997-4a45-ac4c-2246e4982548';
  url text := nullif(current_setting('app.settings.supabase_url',true),'');
  wanted constant text[] := array['Bodyweight Squat','Pull-Up','Push-Up','Bodyweight Calf Raise'];
  w uuid;
  method uuid;
  push_source uuid;
  exercise uuid;
  chosen text;
  existing record;
  next_order integer;
begin
  perform set_config('lock_timeout','2s',true);
  if (url is not null and rtrim(url,'/') <> 'https://ferlxtisjxdvkjkgkqiy.supabase.co')
    or not exists(select from supabase_migrations.schema_migrations
       where version='20261228100717' and name='test_elle_coach_calendar_hold')
    or not exists(select from supabase_migrations.schema_migrations
       where version='20261228094133' and name='test_elle_coach_schedule') then
    raise exception 'Wrong project';
  end if;
  -- No RLS-filtered counts are acceptable for the shared-template guard.
  if row_security_active('public.client_workout_assignments'::regclass)
     or row_security_active('public.fitness_program_workouts'::regclass)
     or row_security_active('public.client_access'::regclass)
  then raise exception 'Shared fixture checks need unfiltered counts'; end if;
  select t.id,t.methodology_id into strict w,method
  from public.client_workout_assignments a
  join public.client_fitness_plans p on p.id=a.fitness_plan_id and p.contact_id=a.contact_id
  join public.workout_templates t on t.id=a.workout_id
  join public.contacts c on c.id=a.contact_id
  join public.client_access ca on ca.contact_id=c.id and ca.user_id=account
  join auth.users u on u.id=ca.user_id and u.email=c.email and u.deleted_at is null and u.email_confirmed_at is not null
  join public.client_memberships m on m.id=ca.membership_id and m.primary_contact_id=c.id
  where a.id=target and a.contact_id=person and a.status='assigned'
    and p.status='active' and (p.membership_id is null or p.membership_id=member)
    and c.email='rva-item2-791a80cec1d6-client@example.invalid'
    and ca.status='active' and not ca.needs_onboarding_claim
    and m.id=member and m.status='active' and m.program_code='holistic-foundations'
    and t.title ~* '^Round A TEST 5x15([^[:alnum:]]|$)' and t.status='published'
  for update of t,a,p;
  if exists (select 1 from public.client_workout_assignments where workout_id=w and id<>target)
     or exists (select 1 from public.fitness_program_workouts where workout_id=w)
     or exists (select 1 from public.client_access where contact_id=person and user_id<>account and status='active')
  then raise exception 'Shared fixture'; end if;
  if exists(select 1 from pg_trigger where tgrelid='public.workout_template_exercises'::regclass
       and not tgisinternal and tgenabled<>'D' and (tgtype::int & 20)<>0)
  then raise exception 'Review active link triggers before changing exercises'; end if;
  perform id from public.workout_template_exercises where workout_id=w for update;
  select coalesce(max(sort_order),0) into next_order from public.workout_template_exercises where workout_id=w;
  select e.methodology_id into strict push_source
    from public.workout_template_exercises l join public.exercise_catalog e on l.exercise_id=e.id
    where l.workout_id=w and e.name='Push-Up' and e.status='published' for share;
  if push_source is null or method is null then raise exception 'Missing source'; end if;
  foreach chosen in array wanted loop
    if (select count(*) from public.workout_template_exercises l join public.exercise_catalog e on e.id=l.exercise_id
          where l.workout_id=w and e.name=chosen)>1 then raise exception 'Ambiguous assignment entry'; end if;
    select l.id,l.sets,l.reps,l.notes,e.status,e.methodology_id into existing
    from public.workout_template_exercises l join public.exercise_catalog e on e.id=l.exercise_id
    where l.workout_id=w and e.name=chosen;
    if found then
      if existing.status<>'published' or existing.methodology_id is distinct from (case when chosen='Bodyweight Squat' then method else push_source end) then raise exception 'Unexpected exercise'; end if;
      if (existing.sets,existing.reps) is distinct from (5,'15'::text)
        and not (chosen='Push-Up' and (existing.sets,existing.reps) is not distinct from (2,'8'::text))
      then raise exception 'Unexpected prior prescription'; end if;
      if coalesce(existing.notes,'') ~* 'RPE' and existing.notes !~* 'RPE\s*6\s*[-–]\s*7\M'
      then raise exception 'Review existing RPE'; end if;
      update public.workout_template_exercises
      set sets=5,reps='15',
        notes=case when notes ~* 'RPE\s*6\s*[-–]\s*7\M' then notes
          else concat_ws(E'\n',nullif(notes,''),'RPE 6–7') end
      where workout_id=w and id=existing.id
        and (sets is distinct from 5 or reps is distinct from '15'
          or coalesce(notes,'') !~* 'RPE\s*6\s*[-–]\s*7\M');
    else
      if chosen not in ('Pull-Up','Bodyweight Calf Raise') then raise exception 'Missing baseline exercise'; end if;
      select e.id into strict exercise from public.exercise_catalog e
      where e.name=chosen and e.methodology_id=push_source and e.status='published' for share;
      next_order:=next_order+1;
      insert into public.workout_template_exercises(workout_id,exercise_id,sort_order,sets,reps,notes)
      values(w,exercise,next_order,5,'15','RPE 6–7');
    end if;
  end loop;
  if (select count(distinct e.name) from public.workout_template_exercises l join public.exercise_catalog e on e.id=l.exercise_id
    where l.workout_id=w and e.name=any(wanted) and l.sets=5 and l.reps='15'
      and l.notes ~* 'RPE\s*6\s*[-–]\s*7\M')<>4 then raise exception 'Postcondition failed'; end if;
end;
$qa$;

select e.name,l.sets,l.reps,l.notes ~* 'RPE\s*6\s*[-–]\s*7\M' as separate_rpe,a.status as assignment_status
from public.client_workout_assignments a
join public.workout_template_exercises l on l.workout_id=a.workout_id
join public.exercise_catalog e on e.id=l.exercise_id
where a.id='e20cd230-6997-4a45-ac4c-2246e4982548'
  and a.contact_id='ef8637f6-8b80-4195-a55d-8e17b670924b'
  and e.name in ('Bodyweight Squat','Pull-Up','Push-Up','Bodyweight Calf Raise')
order by l.sort_order;
