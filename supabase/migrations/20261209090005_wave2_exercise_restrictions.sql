begin;

create table private.wave2_exercise_restrictions (
  id uuid primary key,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  kind text not null check (kind in ('injury', 'imbalance')),
  label text not null check (char_length(btrim(label)) between 1 and 160),
  avoid_movements text[] not null default '{}',
  avoid_muscles text[] not null default '{}',
  notes text not null default '' check (char_length(notes) <= 1000),
  recorded_at timestamptz not null default now(),
  recorded_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null,
  check (cardinality(avoid_movements) + cardinality(avoid_muscles) > 0),
  check (array_position(avoid_movements, null) is null and array_position(avoid_muscles, null) is null),
  check (avoid_movements <@ array['Squat','Hinge','Pull','Push','Lunge','Carry','Rotation','Core','Cardio','Mobility / Range of Motion','Balance / Proprioception','Prehab / Corrective','Athletic / Power']),
  check (avoid_muscles <@ array['Neck','Shoulders','Chest','Upper Back','Lats','Biceps','Triceps','Forearms & Grip','Abdominals','Spinal / Lower Back','Glutes','Hip Flexors','Hip Adductors & Abductors','Quadriceps','Hamstrings','Calves & Lower Leg','Feet & Ankles'])
);

alter table private.wave2_exercise_restrictions enable row level security;
revoke all on private.wave2_exercise_restrictions from public, anon, authenticated, service_role;
create index wave2_active_exercise_restrictions on private.wave2_exercise_restrictions (contact_id)
  where resolved_at is null;

create function public.wave2_record_exercise_restriction(
  p_contact_id uuid, p_id uuid, p_kind text, p_label text,
  p_avoid_movements text[], p_avoid_muscles text[], p_notes text default ''
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_contact uuid := private.wave2_staff_client_contact(p_contact_id, true);
  v_movements text[];
  v_muscles text[];
  v_label text := btrim(p_label);
  v_notes text := coalesce(btrim(p_notes), '');
begin
  if p_id is null or p_kind is null or p_kind not in ('injury', 'imbalance')
    or v_label is null or char_length(v_label) not between 1 and 160
    or char_length(v_notes) > 1000 or p_avoid_movements is null or p_avoid_muscles is null
    or cardinality(p_avoid_movements) > 13 or cardinality(p_avoid_muscles) > 17
    or cardinality(p_avoid_movements) + cardinality(p_avoid_muscles) = 0
  then
    raise exception 'A label, type, and at least one exercise restriction are required' using errcode = '22023';
  end if;

  select array(select distinct tag from unnest(p_avoid_movements) tag order by tag),
         array(select distinct tag from unnest(p_avoid_muscles) tag order by tag)
  into v_movements, v_muscles;

  insert into private.wave2_exercise_restrictions (id, contact_id, kind, label, avoid_movements, avoid_muscles, notes, recorded_by)
  values (p_id, v_contact, p_kind, v_label, v_movements, v_muscles, v_notes, (select auth.uid()))
  on conflict (id) do nothing;

  if not exists (
    select 1 from private.wave2_exercise_restrictions restriction
    where restriction.id = p_id and restriction.contact_id = v_contact
      and restriction.recorded_by = (select auth.uid())
      and (restriction.kind, restriction.label, restriction.avoid_movements, restriction.avoid_muscles, restriction.notes)
        = (p_kind, v_label, v_movements, v_muscles, v_notes)
  ) then
    raise exception 'The restriction could not be saved under this request ID' using errcode = '22023';
  end if;
  return p_id;
end;
$$;

create function public.wave2_resolve_exercise_restriction(p_contact_id uuid, p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_contact uuid := private.wave2_staff_client_contact(p_contact_id, true);
begin
  update private.wave2_exercise_restrictions restriction
  set resolved_at = coalesce(restriction.resolved_at, now()),
      resolved_by = case when restriction.resolved_at is null then (select auth.uid()) else restriction.resolved_by end
  where restriction.id = p_id and restriction.contact_id = v_contact;

  if not found then
    raise exception 'Restriction is unavailable' using errcode = '22023';
  end if;
end;
$$;

create function public.wave2_workout_recommendations(p_contact_id uuid, p_program_id uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_contact uuid := private.wave2_staff_client_contact(p_contact_id);
  v_result jsonb;
begin
  with restrictions as materialized (
    select id, kind, label, avoid_movements, avoid_muscles, notes, recorded_at
    from private.wave2_exercise_restrictions
    where contact_id = v_contact and resolved_at is null
  ), candidates as materialized (
    select workout.id, workout.title, workout.duration_minutes, workout.difficulty, workout.environment
    from public.workout_templates workout
    where workout.status = 'published' and (p_program_id is null or exists (
      select 1 from public.fitness_program_workouts program_workout
      join public.fitness_programs program on program.id = program_workout.program_id and program.status = 'published'
      where program.id = p_program_id and program_workout.workout_id = workout.id
    ))
  ), workout_exercises as materialized (
    select candidate.id as workout_id, item.id as item_id, exercise.name,
      exercise.status, nullif(to_jsonb(exercise) ->> 'functional_movement', '') as movement,
      array(select jsonb_array_elements_text(coalesce(to_jsonb(exercise) -> 'rva_muscles', '[]'::jsonb))) as muscles
    from candidates candidate
    left join public.workout_template_exercises item on item.workout_id = candidate.id
    left join public.exercise_catalog exercise on exercise.id = item.exercise_id
  ), conflicts as (
    select exercise.workout_id, restriction.label, exercise.name,
      concat_ws(', ',
        case when exercise.movement = any(restriction.avoid_movements) then exercise.movement end,
        nullif(array_to_string(array(select unnest(exercise.muscles) intersect select unnest(restriction.avoid_muscles) order by 1), ', '), '')
      ) as matched
    from workout_exercises exercise
    join restrictions restriction
      on exercise.movement = any(restriction.avoid_movements) or exercise.muscles && restriction.avoid_muscles
    where exercise.status = 'published'
  ), grouped_reasons as (
    select workout_id, jsonb_agg(jsonb_build_object('restriction', label, 'exercise', name, 'matched', matched)
      order by label, name, matched) as reasons
    from (select distinct workout_id, label, name, matched from conflicts) unique_conflicts
    group by workout_id
  ), incomplete as (
    select distinct exercise.workout_id
    from workout_exercises exercise
    where exercise.item_id is null or exercise.status is distinct from 'published'
      or exists (select 1 from restrictions restriction
        where (cardinality(restriction.avoid_movements) > 0 and exercise.movement is null)
          or (cardinality(restriction.avoid_muscles) > 0 and cardinality(exercise.muscles) = 0))
  ), evaluated as (
    select candidate.*, coalesce(grouped_reasons.reasons, '[]'::jsonb) as reasons,
      incomplete.workout_id is not null as incomplete,
      case when grouped_reasons.workout_id is not null then 'conflict'
           when incomplete.workout_id is not null then 'incomplete'
           else 'candidate' end as review_status
    from candidates candidate
    left join grouped_reasons on grouped_reasons.workout_id = candidate.id
    left join incomplete on incomplete.workout_id = candidate.id
  )
  select jsonb_build_object(
    'restrictions', coalesce((select jsonb_agg(to_jsonb(restrictions) order by recorded_at desc, id) from restrictions), '[]'::jsonb),
    'candidates', coalesce((select jsonb_agg(to_jsonb(row) order by row.title, row.id) from (
      select * from evaluated where review_status = 'candidate' order by title, id limit 20
    ) row), '[]'::jsonb),
    'review', coalesce((select jsonb_agg(to_jsonb(row) order by row.review_status desc, row.title, row.id) from (
      select * from evaluated where review_status <> 'candidate' order by review_status desc, title, id limit 20
    ) row), '[]'::jsonb),
    'candidate_count', (select count(*) from evaluated where review_status = 'candidate'),
    'review_count', (select count(*) from evaluated where review_status <> 'candidate')
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.wave2_record_exercise_restriction(uuid, uuid, text, text, text[], text[], text),
  public.wave2_resolve_exercise_restriction(uuid, uuid), public.wave2_workout_recommendations(uuid, uuid)
from public, anon, authenticated, service_role;
grant execute on function public.wave2_record_exercise_restriction(uuid, uuid, text, text, text[], text[], text),
  public.wave2_resolve_exercise_restriction(uuid, uuid), public.wave2_workout_recommendations(uuid, uuid)
to authenticated;

commit;
