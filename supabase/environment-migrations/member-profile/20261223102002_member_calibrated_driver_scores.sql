begin;
-- After member_profile_starting_score and restore_hhl_registrants_and_roadmap_results.
-- Use the same self-assessment and sent-report checks as the starting score.
-- No scoring, backfill, or change to the member/coach access policies.
create or replace function private.member_starting_score(cid uuid, member_user uuid)
returns jsonb language plpgsql stable set search_path='' as $$
declare
  assessment_state text;
  result jsonb;
  calibrated boolean;
  drivers jsonb := '{}';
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
    -- Match the version selected by client_roadmap_issued_results. Check
    -- calibration after ordering so a newer release retires the older chart.
    select private.client_roadmap_issued_results(r.id,cid,w.id),
      (select lower(btrim(v.scoring_version)) = 'v4-calibrated'
       from private.vitality_roadmap_versions v
       where v.report_id=r.id and v.contact_id=cid and v.source_workflow_id=w.id
         and v.state='released' and v.released_at<=statement_timestamp()
       order by v.version desc limit 1)
    into result, calibrated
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
    issued := (result->>'score')::numeric;
    -- No change to the coach's score/assign responses. Expose only the
    -- issued reader's label/score pairs to the member, never the snapshot.
    if auth.uid()=member_user and calibrated and jsonb_typeof(result->'chart')='array' then
      drivers := jsonb_build_object('calibrated_driver_scores',result->'chart');
    end if;
  end if;
  if issued between 0 and 100 then
    return drivers || jsonb_build_object('score_source','roadmap','starting_score',issued,'roadmap_state','completed');
  end if;
  select * into manual from private.coach_starting_scores where contact_id=cid order by assigned_at desc,id desc limit 1;
  return drivers || jsonb_build_object('score_source',case when manual.id is not null then 'coach' end,
    'starting_score',manual.score,'assignment_id',manual.id,'roadmap_state',coalesce(assessment_state,'not_started'));
end $$;
revoke all on function private.member_starting_score(uuid,uuid) from public,anon,authenticated,service_role;

commit;
