-- A lead has a separate, steps-only delivery record. Nothing here creates a
-- member entitlement or writes to private.vitality_roadmap_versions.
begin;

alter table public.vitality_reports add column journey_lead_version integer
  check (journey_lead_version > 0);

create table private.journey_lead_sources (
  report_id uuid primary key references public.vitality_reports(id),
  founder_report_id uuid unique not null,
  proof boolean not null default false check (not proof),
  contact_id uuid not null,
  journey_id uuid not null,
  workflow_id uuid not null,
  version integer not null,
  foreign key (founder_report_id,proof) references private.roadmap_queue_cases(report_id,proof),
  check (report_id <> founder_report_id)
);
create table private.journey_lead_receipts (
  report_id uuid not null references private.journey_lead_sources(report_id),
  version integer not null,
  action_id uuid unique not null references public.journey_step_actions(id),
  sent_by uuid not null,
  sent_at timestamptz not null,
  approved_snapshot jsonb not null,
  primary key (report_id,version),
  check (approved_snapshot - array['lead_preview','founder_approvals','journey_link_id'] = '{}')
);
alter table private.journey_lead_sources enable row level security;
alter table private.journey_lead_receipts enable row level security;
revoke all on private.journey_lead_sources, private.journey_lead_receipts
  from public,anon,authenticated,service_role;

create function private.freeze_journey_lead_receipt() returns trigger
language plpgsql set search_path='' as $$
begin
  raise exception 'Journey delivery records cannot be changed' using errcode='55000';
end $$;
create trigger freeze_journey_lead_receipt before update or delete on private.journey_lead_receipts
  for each row execute function private.freeze_journey_lead_receipt();

-- Validate the same public shape before staff prepare a message and at read time.
create function private.checked_journey_steps(preview jsonb) returns jsonb
language plpgsql immutable strict set search_path='' as $$
declare
  names constant text[] := array[
    'Cellular Hydration', 'Systemic Detoxification', 'Electrobiology Regulation',
    'The Living Diet', 'Functional Training', 'Holistic Recovery', 'G.I. Renovation',
    'Hormonal Balancing', 'Neural Repatterning', 'Momentum Regimens',
    'Mentality Realignment', 'Wise Budgeting'
  ];
  card jsonb;
  item jsonb;
  step_text text;
  folded text;
  seen text[];
  choices text[];
  cards jsonb := '[]'::jsonb;
begin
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
      if folded = any(seen)
        or folded like '% · %'
        or folded ~ '(^| )(\(?[0-9]{1,2}[.)]|[-*•]) '
        or folded ~ '\m(days?[ ‐‑‒–—―-]*[0-9]+|(40|forty)[ ‐‑‒–—―-]*days?|build the base|continue and review|daily tracker|revitalization plan|founder.only review notes|source answers|whole person snapshot|related answers used in this review)\M'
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
revoke all on function private.checked_journey_steps(jsonb) from public,anon,authenticated,service_role;

-- Rebuild the lead steps from the final reviewed text, including Founder edits.
-- Only the numbered lines between these two headings can leave this function.
create function private.journey_lead_steps(doc jsonb) returns jsonb
language plpgsql immutable strict set search_path = ''
as $$
declare
  names constant text[] := array[
    'Cellular Hydration', 'Systemic Detoxification', 'Electrobiology Regulation',
    'The Living Diet', 'Functional Training', 'Holistic Recovery', 'G.I. Renovation',
    'Hormonal Balancing', 'Neural Repatterning', 'Momentum Regimens',
    'Mentality Realignment', 'Wise Budgeting'
  ];
  heading constant text := '^(' || replace(array_to_string(names, '|'), '.', '\.') ||
    ') \| ([0-9]{1,3})(?: \| separate planning score)?$';
  invisible constant text := U&'[\00ad\200b-\200f\202a-\202e\2060-\206f\feff]';
  sections text[];
  cards text[];
  title text[];
  parts text[];
  choices text[];
  line text;
  folded text;
  days text[] := '{}';
  steps text[];
  result jsonb := '[]'::jsonb;
  i integer := 0;
begin
  if jsonb_typeof(doc->'body') is distinct from 'string'
    or jsonb_typeof(doc->'plan') is distinct from 'string'
    or jsonb_typeof(doc->'scores') is distinct from 'object' then return null; end if;
  sections := string_to_array(doc->>'body', 'FOUNDER-ONLY REVIEW NOTES');
  if cardinality(sections) <> 2 or strpos(sections[1], 'Source answers | ') > 0
    or regexp_count(sections[1], 'Coach’s recommendations') <> 12 then return null; end if;
  cards := regexp_split_to_array(sections[1], heading, 'n');
  if cardinality(cards) <> 13 then return null; end if;

  -- Require the full calendar for comparison. A daily instruction with its
  -- Day label removed must not become a public recommendation.
  foreach line in array string_to_array(doc->>'plan', E'\n') loop
    if line !~ '^Day [0-9]+:' then continue; end if;
    if split_part(line, ':', 1) <> 'Day ' || (cardinality(days) + 1) then return null; end if;
    folded := lower(normalize(substr(line, strpos(line, ':') + 1), NFKC));
    folded := btrim(regexp_replace(regexp_replace(folded, invisible, '', 'g'), '[[:space:]]+', ' ', 'g'));
    if folded = '' then return null; end if;
    days := array_append(days, folded);
  end loop;
  if cardinality(days) <> 40 then return null; end if;

  for title in select regexp_matches(sections[1], heading, 'gn') loop
    i := i + 1;
    if title[1] <> names[i] or title[2]::int > 100
      or doc->'scores'->names[i] is distinct from to_jsonb(title[2]::int)
      then return null; end if;
    parts := string_to_array(cards[i + 1], E'\nCoach’s recommendations\n');
    if cardinality(parts) <> 2 or regexp_count(cards[i + 1], '^How we review$', 1, 'n') <> 1
      then return null; end if;
    parts := string_to_array(parts[2], E'\n\nHow we review\n');
    if cardinality(parts) <> 2 or parts[2] !~ '[^[:space:]]' then return null; end if;
    choices := string_to_array(parts[1], E'\n');
    if cardinality(choices) not between 1 and 3 then return null; end if;
    steps := '{}';
    foreach line in array choices loop
      if left(line, 3) <> (cardinality(steps) + 1) || '. ' then return null; end if;
      folded := lower(normalize(substr(line, 4), NFKC));
      if folded = '' or folded ~ invisible
        or btrim(regexp_replace(folded, '[[:space:]]+', ' ', 'g')) = any(days)
        then return null; end if;
      steps := array_append(steps, substr(line, 4));
    end loop;
    result := result || jsonb_build_object('driver', names[i], 'steps', steps);
  end loop;
  return private.checked_journey_steps(jsonb_build_object('drivers', result));
end;
$$;
revoke all on function private.journey_lead_steps(jsonb) from public, anon, authenticated, service_role;

-- New non-client intake only. The trusted importer supplies the same identifiers
-- it used for generation. No caller can attach a pre-existing held review.
create function private.import_v4_journey_lead(
  p_review uuid, p_report uuid, p_contact uuid, p_workflow uuid, p_journey uuid,
  p_title text, p_document jsonb
) returns text language plpgsql set search_path='' as $$
declare
  digest text := encode(sha256(convert_to(p_document::text,'UTF8')),'hex');
begin
  perform 1 from public.vitality_reports r
    join public.workflow_records w on w.id=r.workflow_id and w.contact_id=r.contact_id
    join public.contact_journeys j on j.id=r.journey_id and j.contact_id=r.contact_id
    where r.id=p_report and r.contact_id=p_contact and w.id=p_workflow and j.id=p_journey
      and r.status in ('awaiting_review','in_review') and r.journey_lead_version is null
      and r.approved_at is null and r.sent_at is null and r.storage_path is null
      and j.journey_key in ('assessment_first','coaching_application') and j.status<>'cancelled'
      and w.workflow_type='vitality_assessment' and w.status='completed' and w.completed_at<=now()
      and not exists (select 1 from public.client_access where contact_id=r.contact_id)
      and not exists (select 1 from private.roadmap_queue_cases where report_id in (r.id,p_review))
      and not exists (select 1 from private.vitality_roadmap_versions where report_id=r.id)
      and not exists (select 1 from public.vitality_reports newer where newer.journey_id=j.id
        and newer.id<>r.id and newer.created_at>=r.created_at)
    for update of r;
  if not found or private.journey_lead_steps(p_document) is null then
    raise exception 'Check the new V4 lead, assessment and Journey';
  end if;
  insert into private.roadmap_queue_cases(report_id,proof,title,document_hash,member_release)
    values(p_review,false,p_title,digest,'held');
  insert into private.journey_lead_sources
    (report_id,founder_report_id,contact_id,journey_id,workflow_id,version)
    values(p_report,p_review,p_contact,p_journey,p_workflow,1);
  insert into private.roadmap_queue_events(report_id,proof,sequence,version,kind,seat,reason,document)
    values(p_review,false,1,1,'original','V4.0','Non-client review. Member release held.',p_document);
  return digest;
end $$;
revoke all on function private.import_v4_journey_lead(uuid,uuid,uuid,uuid,uuid,text,jsonb)
  from public,anon,authenticated,service_role;

create function private.track_journey_lead_version() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  target uuid;
begin
  update private.journey_lead_sources set version=new.version
    where founder_report_id=new.report_id and version<=new.version returning report_id into target;
  if not found then return new; end if;
  -- A later save invalidates the earlier link. Keep completed send history.
  update public.vitality_reports set journey_lead_version=new.version,
    status='in_review',approved_at=null,approved_by=null,updated_at=now()
    where id=target and status<>'sent';
  return new;
end $$;
create trigger track_journey_lead_version after insert on private.roadmap_queue_events
  for each row when (not new.proof and new.document is not null)
  execute function private.track_journey_lead_version();


-- A version without both actual votes has no delivery payload. A save and
-- a send both lock the same case. Never accept approval identities from staff.
create function private.journey_lead_bundle(s private.journey_lead_sources) returns jsonb
language plpgsql set search_path='' as $$
declare
  saved private.roadmap_queue_events;
  votes jsonb;
  steps jsonb;
begin
  perform 1 from private.roadmap_queue_cases
    where report_id=s.founder_report_id and not proof for share nowait;
  if not found then raise exception 'Missing Founder review'; end if;
  select * into strict saved from private.roadmap_queue_events
    where report_id=s.founder_report_id and not proof and document is not null
    order by sequence desc limit 1;
  if saved.version<>s.version
    or exists (select 1 from unnest(array['stage','q92','q123']) k
               where coalesce(saved.document->>k,'') !~ '[^[:space:]]')
    then raise exception 'Check the current Founder review version and open items'; end if;

  select jsonb_agg(jsonb_build_object('seat',e.seat,'actor',e.actor,'version',e.version,
    'sequence',e.sequence,'approved_at',e.created_at) order by e.seat desc) into votes
    from private.roadmap_queue_events e
    join private.roadmap_queue_access g on g.report_id=e.report_id and g.proof=e.proof
      and g.seat=e.seat and g.reviewer=e.actor
    where e.report_id=s.founder_report_id and not e.proof and e.kind='approve'
      and e.version=s.version and e.sequence>saved.sequence
      and e.created_at between saved.created_at and clock_timestamp()
      and e.created_at<g.expires_at and e.seat in ('Justyn Oliver','Elle Sherwood')
    having count(*)=2 and count(distinct e.actor)=2 and count(distinct e.seat)=2;
  if votes is null then raise exception 'Both Founders must approve this version'; end if;
  steps := private.journey_lead_steps(saved.document);
  if steps is null then raise exception 'Check the V4 next steps'; end if;
  return jsonb_build_object('lead_preview',steps,'founder_approvals',votes);
end $$;

create function private.journey_lead_staff(uid uuid, contact uuid) returns boolean
language sql stable set search_path='' as $$
  select uid is not null and private.staff_has_permission(uid,'crm.manage')
    and private.staff_has_permission(uid,'health.progress.manage')
    and private.staff_can_access_contact(uid,contact)
$$;

-- The ordinary report review remains the explicit staff delivery decision.
-- Staff cannot write their own version, switch its recipient or mark it sent.
create function private.guard_journey_lead_report() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  s private.journey_lead_sources;
begin
  if new.journey_lead_version is null and
    (tg_op='INSERT' or old.journey_lead_version is null) then return new; end if;
  select * into s from private.journey_lead_sources where report_id=new.id;
  if not found or tg_op='INSERT' or new.id<>old.id or new.storage_path is not null or
    (new.contact_id,new.journey_id,new.workflow_id,new.journey_lead_version)
      is distinct from (s.contact_id,s.journey_id,s.workflow_id,s.version)
    then raise exception 'Invalid Journey lead binding'; end if;
  if new.journey_lead_version is distinct from old.journey_lead_version then
    if new.status<>'in_review' or new.approved_at is not null or new.approved_by is not null
      or new.sent_at is not null then raise exception 'Invalid lead revision'; end if;
    return new;
  end if;
  if old.status='sent' and (new.status,new.sent_at) is distinct from (old.status,old.sent_at)
    then raise exception 'This version was already sent'; end if;
  if new.status='approved' and old.status<>'approved' then
    if private.journey_lead_staff(auth.uid(),s.contact_id) is not true
      then raise insufficient_privilege; end if;
    if exists (select 1 from public.client_access where contact_id=s.contact_id) or not exists (
      select 1 from public.contact_journeys where id=s.journey_id and contact_id=s.contact_id
        and journey_key in ('assessment_first','coaching_application') and status<>'cancelled'
    ) then raise exception 'Check the non-client Journey'; end if;
    perform private.journey_lead_bundle(s);
    new.approved_at:=now();
    new.approved_by:=auth.uid();
  elsif (new.approved_at,new.approved_by) is distinct from (old.approved_at,old.approved_by) then
    raise exception 'Invalid staff approval';
  end if;
  if new.status='sent' and old.status<>'sent' then
    if old.status<>'approved' or not exists (
      select 1 from private.journey_lead_receipts d
        where d.report_id=new.id and d.version=s.version and d.sent_by=auth.uid()
          and d.sent_at=new.sent_at
    ) then raise exception 'Complete the approved Journey email or SMS action'; end if;
  elsif new.sent_at is distinct from old.sent_at then raise exception 'Invalid send time'; end if;
  return new;
end $$;
create trigger guard_journey_lead_report before insert or update on public.vitality_reports
  for each row execute function private.guard_journey_lead_report();

-- Check the outbound action before the composer opens. Recheck everything
-- at completion, including completions from the existing follow-up task.
create function private.capture_journey_lead_send() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  r public.vitality_reports;
  s private.journey_lead_sources;
  link public.journey_access_links;
  actor uuid := auth.uid();
  token text;
  bundle jsonb;
begin
  if tg_op='UPDATE' and old.metadata ? 'journey_link_id' and
      (new.created_by,new.contact_id,new.journey_id,new.body,new.metadata,new.journey_step_id,new.action_type)
      is distinct from
      (old.created_by,old.contact_id,old.journey_id,old.body,old.metadata,old.journey_step_id,old.action_type)
    then raise exception 'Prepare a new action to change the Journey delivery'; end if;
  if new.action_type not in ('email','sms') or new.status in ('draft','cancelled')
    then return new; end if;
  if tg_op='UPDATE' and old.status='completed' and new.status='completed' then return new; end if;
  if not exists (select 1 from public.contact_journey_steps st
    where st.id=new.journey_step_id and st.step_key='report_send')
    then return new; end if;

  select * into r from public.vitality_reports where journey_id=new.journey_id
    order by created_at desc limit 1;
  if r.journey_lead_version is null then
    if new.metadata ? 'journey_link_id' or exists (
      select 1 from private.journey_lead_sources where journey_id=new.journey_id
    ) then raise exception 'Check the current Journey report'; end if;
    return new;
  end if;
  select * into strict s from private.journey_lead_sources where report_id=r.id for share;
  select * into strict r from public.vitality_reports where id=s.report_id for update;
  if private.journey_lead_staff(actor,s.contact_id) is not true
    or (tg_op='INSERT' and new.created_by is distinct from actor)
    or (new.status='completed' and (tg_op='INSERT' or old.status not in ('assigned','in_progress')
        or new.completed_by is distinct from actor or new.completed_at is null))
    then raise insufficient_privilege; end if;

  if r.status<>'approved' or r.approved_by is null or r.sent_at is not null
    or new.contact_id is distinct from s.contact_id or new.journey_id is distinct from s.journey_id
    or exists (select 1 from public.client_access where contact_id=s.contact_id)
    or exists (select 1 from private.vitality_roadmap_versions where report_id=s.report_id)
    or exists (select 1 from public.vitality_reports other where other.journey_id=s.journey_id
      and other.id<>r.id and other.created_at>=r.created_at)
    or not exists (
      select 1 from public.contact_journey_steps st
      join public.contact_journeys j on j.id=st.journey_id and j.contact_id=s.contact_id
      join public.workflow_records w on w.id=s.workflow_id and w.contact_id=j.contact_id
      where st.id=new.journey_step_id and st.journey_id=s.journey_id
        and j.journey_key in ('assessment_first','coaching_application')
        and st.status='in_progress' and j.current_step_key='report_send' and j.status<>'cancelled'
        and w.status='completed' and w.workflow_type='vitality_assessment'
        and w.completed_at<=r.approved_at and r.approved_at<=now()
    ) then raise exception 'This Journey is not ready for V4 delivery'; end if;

  -- Exactly one trusted URL in the message. Neither the URL nor its token is
  -- copied to the receipt. A second link to the same person cannot take over.
  token := substring(new.body from
    '(?:^|[[:space:]])https://(?:(?:www\.)?revitalizedacademy\.com|revitalizedacademy\.netlify\.app)/journey/\?token=([a-f0-9]{64})(?:[[:space:]]|$)');
  if token is null or regexp_count(lower(new.body),'/journey/\?token=')<>1
    then raise exception 'Use the secure Journey link in this message'; end if;
  select * into link from public.journey_access_links l
    where l.token_hash=encode(sha256(convert_to(token,'UTF8')),'hex')
      and l.contact_id=s.contact_id and l.journey_id=s.journey_id and l.created_by=new.created_by
      and l.active and l.expires_at>clock_timestamp() for share;
  if not found or new.metadata is distinct from jsonb_build_object(
    'report_id',r.id,'version',s.version,'journey_link_id',link.id)
    then raise exception 'Check the delivery link and approved version'; end if;

  bundle := private.journey_lead_bundle(s);
  if new.status='completed' then
    insert into private.journey_lead_receipts
      (report_id,version,action_id,sent_by,sent_at,approved_snapshot)
    values (s.report_id,s.version,new.id,actor,now(),bundle||jsonb_build_object('journey_link_id',link.id));
  end if;
  return new;
end $$;
create trigger capture_journey_lead_send before insert or update on public.journey_step_actions
  for each row execute function private.capture_journey_lead_send();

-- Runs after advance_journey_step_from_completed_action_trigger. Abort the
-- entire transition if the exact link does not read back the approved steps.
create function private.verify_journey_lead_send() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  d private.journey_lead_receipts;
  token_hash text;
begin
  select * into d from private.journey_lead_receipts where action_id=new.id;
  if found then
    select l.token_hash into strict token_hash from public.journey_access_links l
      where l.id=(d.approved_snapshot->>'journey_link_id')::uuid;
    if public.journey_lead_roadmap(token_hash,new.contact_id,new.journey_id)
      is distinct from d.approved_snapshot->'lead_preview'
      then raise exception 'Could not verify the V4 delivery'; end if;
  end if;
  return new;
end $$;
create trigger verify_journey_lead_send after update of status on public.journey_step_actions
  for each row when (new.status='completed' and old.status is distinct from new.status)
  execute function private.verify_journey_lead_send();

revoke all on function private.track_journey_lead_version(), private.freeze_journey_lead_receipt(),
  private.journey_lead_bundle(private.journey_lead_sources), private.journey_lead_staff(uuid,uuid),
  private.guard_journey_lead_report(), private.capture_journey_lead_send(), private.verify_journey_lead_send()
  from public,anon,authenticated,service_role;

commit;
