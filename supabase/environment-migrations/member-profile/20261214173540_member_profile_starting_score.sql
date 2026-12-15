begin;
-- Requires the deployed MK4 profile and private Roadmap issuance contracts.
-- The ordinary member and coaching RPCs keep their existing authorization.
-- An assignment is a private, attributable fallback. Never write it to the
-- released report, movement engine or household wellness snapshots.
create table private.coach_starting_scores (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.contacts(id) on delete cascade,
  assigned_by uuid not null,
  assigned_at timestamptz not null default clock_timestamp(),
  score numeric(5,2) not null check (score between 0 and 100)
);
create index coach_starting_scores_latest on private.coach_starting_scores(contact_id,assigned_at desc,id desc);
alter table private.coach_starting_scores enable row level security;
revoke all on private.coach_starting_scores from public,anon,authenticated,service_role;

-- Resolve existing and newly released results the same way, on every read.
-- Only project a numeric score from a sent report for this member. Never
-- reinterpret completion %, raw answers, review drafts, or proxy assessments.
create function private.member_starting_score(cid uuid, member_user uuid)
returns jsonb language plpgsql stable set search_path='' as $$
declare
  assessment_state text;
  issued numeric;
  manual private.coach_starting_scores;
begin
  select w.status into assessment_state from public.workflow_records w
    where w.workflow_type='vitality_assessment' and w.contact_id=cid
      and (w.user_id is null or w.user_id=member_user) and w.status<>'abandoned'
      and not exists (select from private.vitality_assessment_drafts d where d.workflow_id=w.id
        and d.status='completed' and (d.contact_id<>cid or d.verified_at is null
          or d.snapshot->>'pathway' is distinct from 'Adult'
          or private.vitality_snapshot_values(d.snapshot,'assessment_for') is distinct from '["Myself"]'::jsonb))
    order by w.completed_at desc nulls last,w.id limit 1;
  if assessment_state='completed' and to_regprocedure('private.client_roadmap_issued_results(uuid,uuid,uuid)') is not null then
    select (private.client_roadmap_issued_results(r.id,cid,w.id)->>'score')::numeric into issued
      from public.workflow_records w join public.vitality_reports r on r.workflow_id=w.id and r.contact_id=w.contact_id
      where w.contact_id=cid and w.workflow_type='vitality_assessment'
        and (w.user_id is null or w.user_id=member_user) and w.status='completed' and w.completed_at<=statement_timestamp()
        and r.status='sent' and r.approved_at<=r.sent_at and r.sent_at<=statement_timestamp()
        and (r.journey_id is null or exists(select from public.contact_journeys j where j.id=r.journey_id and j.contact_id=cid))
        and not exists (select from private.vitality_assessment_drafts d where d.workflow_id=w.id
          and (d.contact_id<>cid or d.status<>'completed' or d.verified_at is null
            or d.snapshot->>'pathway' is distinct from 'Adult'
            or private.vitality_snapshot_values(d.snapshot,'assessment_for') is distinct from '["Myself"]'::jsonb))
      order by r.sent_at desc,r.created_at desc,r.id limit 1;
  end if;
  if issued between 0 and 100 then
    return jsonb_build_object('score_source','roadmap','starting_score',issued,'roadmap_state','completed');
  end if;
  select * into manual from private.coach_starting_scores where contact_id=cid order by assigned_at desc,id desc limit 1;
  return jsonb_build_object('score_source',case when manual.id is not null then 'coach' end,
    'starting_score',manual.score,'assignment_id',manual.id,'roadmap_state',coalesce(assessment_state,'not_started'));
end $$;
revoke all on function private.member_starting_score(uuid,uuid) from public,anon,authenticated,service_role;

create function private.review_member_profile(op text, target uuid, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  cid uuid;
  member_user uuid;
  score jsonb;
  can_assign boolean;
  value numeric;
  profile jsonb;
  fields jsonb;
  carried jsonb;
  measurements jsonb;
  goals text;
  answers jsonb;
  missing_section text;
  intake jsonb := '{}';
  standalone boolean := to_regprocedure('public.member_intake_state()') is null;
  metric text;
begin
  if actor is null or op is null then raise insufficient_privilege; end if;
  if op='clients' then return private.mk4_intake('clients',null,'{}'); end if;
  if target is not null then
    if op not in ('score','assign','read') or private.habit_staff_access(target,false,true) is not true
      then raise insufficient_privilege; end if;
    select a.contact_id,a.user_id into cid,member_user
    from public.client_access a join public.client_memberships m on m.id=a.membership_id
    where a.contact_id=target and a.status='active' and not a.needs_onboarding_claim and m.status='active';
    if member_user is null or member_user=actor then raise insufficient_privilege; end if;
    if op in ('score','assign') then
      can_assign := private.habit_staff_access(cid,true,true) is true
        and private.staff_has_permission(actor,'health.progress.manage') is true;
      if op='assign' then
        if not can_assign then raise insufficient_privilege; end if;
        perform pg_advisory_xact_lock(hashtextextended('coach-start:'||cid::text,0));
        score := private.member_starting_score(cid,member_user);
        if score->>'score_source'='roadmap' then
          raise exception 'A released Roadmap already sets this starting score' using errcode='55000';
        end if;
        if payload->>'assignment_id' is distinct from score->>'assignment_id' then
          raise exception 'Reload the latest assignment' using errcode='40001';
        end if;
        if jsonb_typeof(payload->'score') is distinct from 'number' then raise invalid_parameter_value; end if;
        value := (payload->>'score')::numeric;
        if value not between 0 and 100 or round(value,2)<>value then raise invalid_parameter_value; end if;
        insert into private.coach_starting_scores(contact_id,assigned_by,score) values(cid,actor,value);
      end if;
      score := private.member_starting_score(cid,member_user);
      return score||jsonb_build_object('can_assign',can_assign and score->>'score_source' is distinct from 'roadmap');
    end if;
  else
    if op not in ('read','summary','save','finish','measurement') then raise insufficient_privilege; end if;
    select contact_id into strict cid from public.client_access where user_id=actor and status='active';
    member_user := actor;
  end if;
  -- MK4 enforces active, claimed membership or scoped private-health coach
  -- access, a verified adult self assessment, revision checks and validation.
  if op in ('save','finish','measurement') then
    perform pg_advisory_xact_lock(hashtextextended('mk4:'||cid::text,0));
  end if;
  profile := private.mk4_intake('read',target,'{}');
  if profile->>'source' is not null and not exists (
    select from private.vitality_assessment_drafts d join public.workflow_records w on w.id=d.workflow_id
    where d.id=(profile->>'source')::uuid and w.contact_id=cid and w.workflow_type='vitality_assessment'
      and w.status='completed' and (w.user_id is null or w.user_id=member_user)
  ) then raise insufficient_privilege; end if;
  fields := profile->'roadmap';
  carried := profile->'carried';
  if fields#>>'{regular_supplements,0}'='Yes' and fields#>>'{regular_supplements_details,0}' ~ '[^[:space:]]' then
    carried := carried||jsonb_build_object('health67',fields#>>'{regular_supplements_details,0}');
  end if;
  -- A specific 90-day goal and general goals stay distinct. Only a complete
  -- set of 3–5 stated priorities can cover the Discovery question.
  select string_agg(answer,', ' order by n) into goals from (
    select case when v='Other' then fields#>>'{primary_goals_other,0}' else v end as answer,n
    from jsonb_array_elements_text(fields->'primary_goals') with ordinality valueset(v,n)
  ) parsed where answer ~ '[^[:space:]]' having count(*) between 3 and 5;
  if goals is not null then carried := carried||jsonb_build_object('discovery10',goals); end if;
  if target is null then
    if to_regprocedure('public.get_my_intake_body_measurements()') is not null then
      measurements := public.get_my_intake_body_measurements();
      if jsonb_typeof(measurements->'height_cm')='number' and (measurements->>'height_cm')::numeric between 20 and 300 then
        carried := carried||jsonb_build_object('height',(measurements->>'height_cm')||' cm');
      end if;
      if jsonb_typeof(measurements->'weight_kg')='number' and (measurements->>'weight_kg')::numeric between 1 and 1000 then
        carried := carried||jsonb_build_object('weight',(measurements->>'weight_kg')||' kg');
      end if;
    end if;
  end if;

  -- Some workspaces have the profile editor, but no optional dashboard
  -- intake module. Store those two measurements in their existing MK4
  -- fields, using the same revision and validation as the full editor.
  if op='measurement' then
    metric := payload->>'metric';
    if not standalone or metric is null or metric not in ('height','weight')
      or jsonb_typeof(payload->'value') is distinct from 'number' then raise invalid_parameter_value; end if;
    if profile->'answers' ? metric or carried ? metric then
      raise exception 'Measurement already saved' using errcode='40001';
    end if;
    value := (payload->>'value')::numeric;
    if (metric='height' and value not between 20 and 300) or (metric='weight' and value not between 1 and 1000)
      or round(value,2)<>value then raise invalid_parameter_value; end if;
    perform private.mk4_intake('save',null,jsonb_build_object(
      'answers',(profile->'answers')||jsonb_build_object(metric,value::text||case when metric='height' then ' cm' else ' kg' end),
      'revision',profile->'revision','source',profile->'source'));
    return 'true';
  end if;
  if op in ('save','finish') then
    -- Keep prior lead responses intact for authorized review. The member
    -- never needs to fill, clear, or invent values for a prospect section.
    if jsonb_typeof(payload->'answers') is distinct from 'object' then raise invalid_parameter_value; end if;
    select coalesce(jsonb_object_agg(kv.key,kv.value),'{}') into answers from jsonb_each(profile->'answers') kv where kv.key like 'lead%';
    if exists(select from jsonb_object_keys(payload->'answers') k where k like 'lead%') then raise invalid_parameter_value; end if;
    payload := jsonb_set(payload,'{answers}',(payload->'answers')||answers);
    profile := private.mk4_intake('save',null,payload);
  end if;
  answers := (profile->'answers')||carried;
  select section into missing_section from (values
    (1,'Basic Info','basic',1,4),(2,'Measurements','height',0,0),(3,'Measurements','weight',0,0),
    (4,'Discovery Profile','discovery',1,63),(5,'Health Diagnostic','rating',1,12),(6,'Health Diagnostic','health',2,133)
  ) q(position,section,prefix,lo,hi) cross join lateral generate_series(lo,hi) n
  where not (answers ? (prefix||case when n=0 then '' else n::text end)) order by position limit 1;
  if op='finish' then
    if missing_section is not null then raise exception 'Profile incomplete' using errcode='22023'; end if;
    update private.mk4_profiles set completed_at=now() where contact_id=cid;
    profile := profile||jsonb_build_object('completed',now());
  end if;
  if op='summary' then
    if standalone then intake := '{"height":"pending","weight":"pending"}';
    else intake := public.member_intake_state(); end if;
    if answers ? 'height' then intake := intake||'{"height":"completed"}'::jsonb; end if;
    if answers ? 'weight' then intake := intake||'{"weight":"completed"}'::jsonb; end if;
    if fields#>>'{ninety_day_goal,0}' ~ '[^[:space:]]' or goals is not null then
      intake := intake||'{"goals":"completed"}'::jsonb;
    end if;
    score := private.member_starting_score(cid,member_user);
    return (score-'assignment_id')||jsonb_build_object('items',intake,'standalone',standalone,'next_section',missing_section,
      'profile_complete',profile->>'completed' is not null,'linked',profile->>'source' is not null);
  end if;
  if target is null then
    select coalesce(jsonb_object_agg(kv.key,kv.value),'{}') into answers from jsonb_each(profile->'answers') kv where kv.key not like 'lead%';
    profile := (profile-'roadmap')||jsonb_build_object('answers',answers);
  end if;
  return profile||jsonb_build_object('carried',carried);
end $$;
create function public.review_member_profile(op text,target uuid default null,payload jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$
  select private.review_member_profile(op,target,payload)
$$;
revoke all on function private.review_member_profile(text,uuid,jsonb),public.review_member_profile(text,uuid,jsonb)
  from public,anon,service_role;
grant execute on function private.review_member_profile(text,uuid,jsonb),public.review_member_profile(text,uuid,jsonb)
  to authenticated;
commit;
