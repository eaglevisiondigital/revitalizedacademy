-- Read-only projection for journey-link. No writer, release action or access
-- to Founder drafts. A journey link never grants access to a coaching plan.
begin;

create function public.journey_lead_roadmap(
  p_token_hash text, p_contact_id uuid, p_journey_id uuid
) returns jsonb
language plpgsql stable strict security definer set search_path = ''
as $$
declare
  names constant text[] := array[
    'Cellular Hydration', 'Systemic Detoxification', 'Electrobiology Regulation',
    'The Living Diet', 'Functional Training', 'Holistic Recovery', 'G.I. Renovation',
    'Hormonal Balancing', 'Neural Repatterning', 'Momentum Regimens',
    'Mentality Realignment', 'Wise Budgeting'
  ];
  preview jsonb;
  approvals jsonb;
  issued_version integer;
  issued_report uuid;
  private_days text[];
  actors uuid[] := '{}';
  seats text[] := '{}';
  card jsonb;
  item jsonb;
  step_text text;
  folded text;
  seen text[];
  choices text[];
  cards jsonb := '[]'::jsonb;
begin
  -- Determine the newest report and version BEFORE testing eligibility.
  -- A newer draft or conflicting record must never revive an old release.
  select v.approved_snapshot -> 'lead_preview', v.approved_snapshot -> 'founder_approvals', v.version, r.id
    into preview, approvals, issued_version, issued_report
    from public.journey_access_links l
    join public.contact_journeys j on j.id = l.journey_id and j.contact_id = l.contact_id
    join public.vitality_reports r on r.journey_id = j.id and r.contact_id = j.contact_id
    join public.workflow_records w on w.id = r.workflow_id and w.contact_id = r.contact_id
    join private.vitality_roadmap_versions v on v.report_id = r.id
      and v.contact_id = r.contact_id and v.source_workflow_id = w.id
    where l.token_hash = p_token_hash and p_token_hash ~ '^[0-9a-f]{64}$'
      and l.contact_id = p_contact_id and l.journey_id = p_journey_id
      and l.active and l.expires_at > statement_timestamp() and j.status <> 'cancelled'
      and w.workflow_type = 'vitality_assessment' and w.status = 'completed'
      and r.status = 'sent' and r.approved_by is not null and r.created_at is not null
      and w.completed_at <= r.approved_at and r.approved_at <= r.sent_at
      and r.sent_at <= statement_timestamp()
      and not exists (
        select 1 from public.vitality_reports newer
        where newer.journey_id = j.id and newer.id <> r.id
          and (newer.created_at is null or newer.created_at >= r.created_at)
      )
      and v.state = 'released' and v.scoring_version = 'V4.0' and v.approved_by is not null
      and w.completed_at <= v.approved_at and v.approved_at <= v.released_at
      and v.released_at <= r.sent_at
      and v.approved_snapshot -> 'journey_link_id' = to_jsonb(l.id)
      and not exists (
        select 1 from private.roadmap_queue_cases held
        where held.report_id = r.id and held.member_release = 'held'
      )
      and not exists (
        select 1 from private.vitality_roadmap_versions newer
        where newer.report_id = r.id and newer.version > v.version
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

  -- Match the generator's rule against copying a daily instruction without its
  -- label. Comparison stays inside PostgreSQL. No day text enters the result.
  select array_agg(btrim(regexp_replace(regexp_replace(
      lower(normalize(line, NFKC)), '^day [0-9]+:', ''), '[[:space:]]+', ' ', 'g')))
    into private_days
    from private.vitality_roadmap_versions v
    cross join lateral regexp_split_to_table(v.approved_snapshot ->> 'plan', E'\n') as lines(line)
    where v.report_id = issued_report and v.version = issued_version
      and line ~* '^Day [0-9]+:';

  -- Read only the generator's dedicated projection. Reject malformed shapes
  -- without falling back to a document, a file URL or a free-text summary.
  if jsonb_typeof(preview -> 'drivers') is distinct from 'array' then return null; end if;
  if (preview - 'drivers') <> '{}'::jsonb or jsonb_array_length(preview -> 'drivers') <> 12
    then return null; end if;
  for i in 1..12 loop
    card := preview -> 'drivers' -> (i - 1);
    if jsonb_typeof(card -> 'steps') is distinct from 'array' then return null; end if;
    if (card - 'driver' - 'steps') <> '{}'::jsonb
      or card -> 'driver' is distinct from to_jsonb(names[i])
      or jsonb_array_length(card -> 'steps') not between 1 and 3
      then return null; end if;
    seen := '{}';
    choices := '{}';
    for item in select value from jsonb_array_elements(card -> 'steps') loop
      if jsonb_typeof(item) <> 'string' then return null; end if;
      step_text := item #>> '{}';
      if length(step_text) not between 1 and 600 then return null; end if;
      folded := lower(normalize(step_text, NFKC));
      if folded ~ '^[[:space:]]|[[:space:]]$|[[:cntrl:]<>]'
        or folded ~ U&'[\00ad\200b-\200f\2028-\202e\2060-\206f\feff]'
        then return null; end if;
      folded := regexp_replace(folded, '[[:space:]]+', ' ', 'g');
      if folded = any(seen) or folded = any(coalesce(private_days, '{}'::text[]))
        or folded ~ '(^| )(\(?[0-9]{1,2}[.)]|[-*•]) '
        or folded ~ '\m(days?[ ‐‑‒–—―-]*[0-9]+|(40|forty)[ ‐‑‒–—―-]*days?|build the base|continue and review|daily tracker|revitalization plan|founder.only review notes|source answers)\M'
        or folded ~ '(https?://|www\.|data:|javascript:|\]\()'
        then return null; end if;
      seen := array_append(seen, folded);
      choices := array_append(choices, step_text);
    end loop;
    cards := cards || jsonb_build_object('driver', names[i], 'steps', choices);
  end loop;
  return jsonb_build_object('drivers', cards);
end;
$$;

revoke all on function public.journey_lead_roadmap(text, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.journey_lead_roadmap(text, uuid, uuid) to service_role;

commit;
