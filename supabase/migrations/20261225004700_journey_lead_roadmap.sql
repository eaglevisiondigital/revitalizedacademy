-- Read-only projection for journey-link. No writer, release action or access
-- to Founder drafts. A journey link never grants access to a coaching plan.
begin;

create function public.journey_lead_roadmap(
  p_token_hash text, p_contact_id uuid, p_journey_id uuid
) returns jsonb
language plpgsql stable strict security definer set search_path = ''
as $$
declare
  preview jsonb;
  approvals jsonb;
  item jsonb;
  issued_version integer;
  actors uuid[] := '{}';
  seats text[] := '{}';
begin
  -- Determine the newest report and version BEFORE testing eligibility.
  -- A newer draft or conflicting record must never revive an old release.
  select v.approved_snapshot -> 'lead_preview', v.approved_snapshot -> 'founder_approvals', v.version
    into preview, approvals, issued_version
    from public.journey_access_links l
    join public.contact_journeys j on j.id = l.journey_id and j.contact_id = l.contact_id
    join public.vitality_reports r on r.journey_id = j.id and r.contact_id = j.contact_id
    join public.workflow_records w on w.id = r.workflow_id and w.contact_id = r.contact_id
    join private.journey_lead_sources s on s.report_id = r.id and s.workflow_id = w.id
      and s.contact_id = r.contact_id and s.journey_id = r.journey_id and s.version = r.journey_lead_version
    join private.journey_lead_receipts v on v.report_id = s.report_id
      and v.version = s.version and v.sent_at = r.sent_at
    where l.token_hash = p_token_hash and p_token_hash ~ '^[0-9a-f]{64}$'
      and l.contact_id = p_contact_id and l.journey_id = p_journey_id
      and l.active and l.expires_at > statement_timestamp() and j.status <> 'cancelled'
      and j.journey_key in ('assessment_first','coaching_application')
      and w.workflow_type = 'vitality_assessment' and w.status = 'completed'
      and r.status = 'sent' and r.approved_by is not null and r.created_at is not null
      and w.completed_at <= r.approved_at and r.approved_at <= r.sent_at
      and r.sent_at <= statement_timestamp()
      and not exists (
        select 1 from public.vitality_reports newer
        where newer.journey_id = j.id and newer.id <> r.id
          and (newer.created_at is null or newer.created_at >= r.created_at)
      )
      and not exists (select 1 from public.client_access where contact_id = r.contact_id)
      and v.approved_snapshot -> 'journey_link_id' = to_jsonb(l.id)
      and not exists (
        select 1 from private.roadmap_queue_cases held
        where held.report_id = r.id and held.member_release = 'held'
      )
      and not exists (
        select 1 from private.vitality_roadmap_versions newer
        where newer.report_id = r.id
      );

  -- Require both Founder receipts on the immutable release itself. A single
  -- actor in two seats or a receipt from a previous version cannot qualify.
  if jsonb_typeof(approvals) is distinct from 'array' then return null; end if;
  if jsonb_array_length(approvals) <> 2 then return null; end if;
  for item in select value from jsonb_array_elements(approvals) loop
    if item -> 'version' is distinct from to_jsonb(issued_version)
      or (item ->> 'actor' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') is not true
      then return null; end if;
    actors := array_append(actors, (item ->> 'actor')::uuid);
    seats := array_append(seats, item ->> 'seat');
  end loop;
  if actors[1] = actors[2] or not seats @> array['Justyn Oliver','Elle Sherwood']
    then return null; end if;

  return private.checked_journey_steps(preview);
end;
$$;

revoke all on function public.journey_lead_roadmap(text, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.journey_lead_roadmap(text, uuid, uuid) to service_role;

commit;
