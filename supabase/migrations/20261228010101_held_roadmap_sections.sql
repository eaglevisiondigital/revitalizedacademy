-- Section edits are a working copy of one HELD version. Keep the original
-- documents, decisions and sequence numbers in the event log immutable.
create table private.roadmap_section_edits (
  report_id uuid not null,
  proof boolean not null,
  sequence integer not null,
  section text not null,
  content text not null check (char_length(content) between 1 and 60000),
  edited_by uuid not null,
  edited_at timestamptz not null default clock_timestamp(),
  revisions integer not null default 1 check (revisions > 0),
  primary key (report_id, proof, sequence, section),
  foreign key (report_id, proof, sequence)
    references private.roadmap_queue_events(report_id, proof, sequence)
);
alter table private.roadmap_section_edits enable row level security;
revoke all on private.roadmap_section_edits from public, anon, authenticated, service_role;

-- Offsets count PostgreSQL characters, including every CR and LF. Match by
-- label, since older editions put Wise Budgeting before the final two cards.
-- Keep the blank lines separating sections outside their editable ranges.
create function private.roadmap_section_ranges(doc jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare
  drivers constant jsonb := '{
    "Cellular Hydration":"cellular_hydration", "Systemic Detoxification":"systemic_detoxification",
    "Electrobiology Regulation":"electrobiology_rhythms", "The Living Diet":"the_living_diet",
    "Functional Training":"functional_training", "Holistic Recovery":"holistic_recovery",
    "G.I. Renovation":"gastrointestinal_renovation", "Hormonal Balancing":"hormone_balancing",
    "Neural Repatterning":"neural_repatterning", "Momentum Regimens":"momentum_regimens",
    "Mentality Realignment":"mentality_realignment", "Wise Budgeting":"wise_budgeting"
  }';
  body text := doc->>'body';
  line text;
  title text;
  new_key text;
  current_key text := 'overview';
  cursor_pos int := 1;
  start_pos int := 1;
  part text;
  result jsonb := '{}';
  card_count int := 0;
begin
  if body is null or doc->>'plan' is null then return null; end if;
  foreach line in array string_to_array(body, E'\n') || array[''] loop
    title := btrim(split_part(line,'|',1), E' \t\r');
    new_key := null;
    if drivers ? title and btrim(split_part(line,'|',2), E' \t\r') ~ '^[0-9]{1,3}([[:space:]]*/[[:space:]]*100)?$' then
      new_key := drivers->>title;
      card_count := card_count + 1;
    elsif btrim(line, E' \t\r') = 'RECOMMENDATIONS' then
      new_key := 'recommendations';
    elsif title = 'FOUNDER-ONLY REVIEW NOTES' or cursor_pos > length(body) then
      new_key := 'end';
    end if;
    if new_key is not null then
      part := rtrim(substr(body,start_pos,cursor_pos-start_pos), E'\r\n');
      if result ? current_key or part !~ '[^[:space:]]' then return null; end if;
      result := result || jsonb_build_object(current_key, jsonb_build_object('at',start_pos,'text',part));
      if new_key='end' then exit; end if;
      current_key := new_key;
      start_pos := cursor_pos;
    end if;
    cursor_pos := cursor_pos + length(line) + 1;
  end loop;
  if card_count <> 12 then return null; end if;
  -- In the original V4 format the separate action text is the 40-day plan.
  -- Newer inline coaching steps also stay bound to their own Driver.
  if not result ? 'recommendations' then
    result := result || jsonb_build_object('recommendations',jsonb_build_object('text',doc->>'plan'));
  end if;
  return result;
end $$;
revoke all on function private.roadmap_section_ranges(jsonb) from public,anon,authenticated,service_role;

-- Apply only the server-derived ranges, from the end of the original body
-- toward the start. No reformatting, global replacement or browser offsets.
create function private.roadmap_section_document(doc jsonb, ranges jsonb, edits jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare
  change record;
begin
  for change in select key, value, (ranges->key->>'at')::integer as pos
    from jsonb_each_text(edits) order by pos desc loop
    if not coalesce(ranges ? change.key,false) then raise invalid_parameter_value; end if;
    if change.pos is null then
      doc := jsonb_set(doc,'{plan}',to_jsonb(change.value));
    else
      doc := jsonb_set(doc,'{body}',to_jsonb(overlay(doc->>'body' placing change.value
        from change.pos for length(ranges->change.key->>'text'))));
    end if;
  end loop;
  return doc;
end $$;
revoke all on function private.roadmap_section_document(jsonb,jsonb,jsonb) from public,anon,authenticated,service_role;

-- Extend the existing scoped RPC. Keep its session, grant, proof, staff,
-- document and case checks in front of every operation, including saves.
create or replace function private.roadmap_saved_case(p_action text,p_report uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  caller uuid := auth.uid();
  grant_row private.roadmap_queue_access;
  item private.roadmap_queue_cases;
  head private.roadmap_queue_events;
  saved private.roadmap_queue_events;
  result jsonb;
  doc jsonb;
  changes jsonb;
  edit jsonb;
  label text;
  reason text;
  names text[] := '{}';
  score int;
  requested int;
  approvals jsonb;
  history jsonb;
  revision bigint;
  ranges jsonb;
  sections jsonb;
  edits jsonb;
  content text;
  original text;
  original_doc jsonb;
  source_pattern constant text := '(?s)(\nYour answers\r?\nFounder review only · Submitted questionnaire.*)$';
begin
  if caller is null or not exists (
    select 1 from auth.users u join public.staff_access s on s.user_id=u.id
    join auth.sessions a on a.user_id=u.id and a.id=(auth.jwt()->>'session_id')::uuid
    where u.id=caller and u.email_confirmed_at is not null and not u.is_anonymous
      and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
      and (a.not_after is null or a.not_after>now())
      and s.role='owner' and s.status='active' and s.onboarding_status='complete' and s.contact_scope='all'
      and private.staff_has_permission(caller,'health.private.view') and private.staff_has_permission(caller,'crm.view')
  ) then raise insufficient_privilege; end if;

  if p_action in ('authorize','list') and p_report is null then
    select coalesce(jsonb_agg(jsonb_build_object('report_id',c.report_id,'label',c.title,
      'allow_drafts',true,'canonical_binding',jsonb_build_object('backend_family','saved-v4',
      'base_document_hash',c.document_hash)) order by c.report_id),'[]') into result
    from private.roadmap_queue_cases c join private.roadmap_queue_access g using(report_id,proof)
    where g.reviewer=caller and g.expires_at>clock_timestamp() and c.member_release='held'
      and (case when g.proof then auth.jwt()->>'iss'='https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1'
                else private.roadmap_b4_is_founder(caller) end);
    if p_action='authorize' then return jsonb_build_object('authorized',jsonb_array_length(result)>0); end if;
    return result;
  end if;
  select * into grant_row from private.roadmap_queue_access
    where report_id=p_report and reviewer=caller for share;
  if not found or not coalesce(case when grant_row.proof
    then auth.jwt()->>'iss'='https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1'
    else private.roadmap_b4_is_founder(caller) end,false) then raise insufficient_privilege; end if;
  select * into item from private.roadmap_queue_cases where report_id=p_report and proof=grant_row.proof
    and member_release='held' for update;
  if not found or grant_row.expires_at<=clock_timestamp()
    or p_payload->>'base_document_hash' is distinct from item.document_hash then raise insufficient_privilege; end if;
  select * into strict head from private.roadmap_queue_events
    where report_id=p_report and proof=item.proof order by sequence desc limit 1;
  requested := case when p_action='version' then (p_payload->>'version')::int else head.version end;
  select * into strict saved from private.roadmap_queue_events
    where report_id=p_report and proof=item.proof and version=requested and document is not null;
  -- The case lock above serializes the event stream and working copy.
  -- A section save advances optimistic concurrency, never the version log.
  select head.sequence + coalesce(sum(s.revisions),0),
      coalesce(jsonb_object_agg(s.section,s.content) filter (where s.sequence=saved.sequence),'{}')
    into revision,edits from private.roadmap_section_edits s
    where s.report_id=p_report and s.proof=item.proof;
  doc := saved.document;
  if p_action <> 'check' then
    ranges := private.roadmap_section_ranges(doc);
    doc := private.roadmap_section_document(doc,ranges,edits);
    select jsonb_object_agg(key,value->'text') || edits into sections from jsonb_each(ranges);
  end if;
  result := jsonb_build_object('report_id',p_report,'title',item.title,'proof',item.proof,'seat',grant_row.seat,
    'member_release',item.member_release,'version',requested,'review_revision',revision,
    'expires_at',grant_row.expires_at,'document_hash',item.document_hash);
  if p_action='check' then return result; end if;
  if p_action in ('read','version') then
    select coalesce(jsonb_agg(seat order by seat),'[]') into approvals from private.roadmap_queue_events
      where report_id=p_report and proof=item.proof and version=requested and kind='approve';
    select jsonb_agg(jsonb_build_object('version',version,'state',kind,'seat',seat,
      'reason',e.reason,'created_at',created_at) order by sequence desc) into history
      from private.roadmap_queue_events e where report_id=p_report and proof=item.proof;
    return result || jsonb_build_object('document',doc,'sections',sections,'history',history,'approvals',approvals);
  end if;

  if p_action is null or p_action not in ('numeric_save','save','approve','save_section') then raise insufficient_privilege; end if;
  if (p_payload->>'expected_version')::int is distinct from head.version
    or (p_payload->>'expected_review_revision')::bigint is distinct from revision then
    raise exception 'Stale review' using errcode='40001';
  end if;
  if p_action='save_section' then
    label := p_payload->>'section';
    content := p_payload->>'text';
    original := sections->>label;
    if p_payload - array['backend_family','base_document_hash','expected_version','expected_review_revision','section','text'] <> '{}'
      or p_payload->>'backend_family' is distinct from 'saved-v4'
      or jsonb_typeof(p_payload->'text') is distinct from 'string'
      or original is null or content=original or length(content)>60000 or content !~ '[^[:space:]]'
      or exists (select 1 from private.roadmap_queue_events e where e.report_id=p_report
        and e.proof=item.proof and e.version=head.version and e.kind='approve')
      then raise invalid_parameter_value; end if;

    -- A changed heading must never silently reassign a card or score. Keep
    -- verbatim submitted answers and all Founder-only sources out of edits.
    if (label not in ('overview','recommendations') or
        (label='recommendations' and ranges->label ? 'at')) and
        split_part(content,E'\n',1) is distinct from split_part(original,E'\n',1)
      then raise invalid_parameter_value; end if;
    if substring(content from source_pattern) is distinct from substring(original from source_pattern)
      or content ~* '(?n)^[[:blank:]]*FOUNDER-ONLY REVIEW NOTES\M'
      then raise invalid_parameter_value; end if;
    edits := edits || jsonb_build_object(label,content);
    doc := private.roadmap_section_document(saved.document,ranges,edits);
    if length(doc->>'body') not between 100 and 60000 or length(doc->>'plan') not between 100 and 60000
      or (select array_agg(m[1]::int order by ord) from regexp_matches(doc->>'plan','^Day ([0-9]+):','gn')
          with ordinality r(m,ord)) is distinct from array(select generate_series(1,40))
      or (select jsonb_object_agg(key,value->'text') from jsonb_each(private.roadmap_section_ranges(doc)))
          is distinct from (sections || jsonb_build_object(label,content))
      then raise invalid_parameter_value; end if;
    insert into private.roadmap_section_edits as prior(report_id,proof,sequence,section,content,edited_by)
      values(p_report,item.proof,saved.sequence,label,content,caller)
      on conflict (report_id,proof,sequence,section) do update set
        content=excluded.content, edited_by=excluded.edited_by, edited_at=clock_timestamp(), revisions=prior.revisions+1;
    return jsonb_build_object('saved',true,'member_release',item.member_release);
  end if;
  original_doc := doc;
  reason := btrim(p_payload->>'reason');
  if p_action='numeric_save' then
    changes := p_payload->'edits';
    if jsonb_typeof(changes) is distinct from 'array' or jsonb_array_length(changes) not between 1 and 13
      then raise invalid_parameter_value; end if;
    reason := '';
    for edit in select value from jsonb_array_elements(changes) loop
      label := edit->>'key';
      if label is null or not (doc->'scores' ? label) or label=any(names)
        or jsonb_typeof(edit->'value') is distinct from 'number' or (edit->>'value') !~ '^([0-9]{1,2}|100)$'
        or jsonb_typeof(edit->'reason') is distinct from 'string' or length(btrim(edit->>'reason')) not between 3 and 1000
        or doc->'scores'->label=edit->'value' then raise invalid_parameter_value; end if;
      names := array_append(names,label);
      score := (edit->>'value')::int;
      reason := reason || format('%s %s → %s. %s ',label,doc->'scores'->>label,score,btrim(edit->>'reason'));
      doc := jsonb_set(doc,array['scores',label],edit->'value');
    end loop;
  elsif p_action='save' then
    changes := p_payload->'fields';
    if jsonb_typeof(changes) is distinct from 'object'
      or changes - array['stage','q92','q123'] <> '{}'
      or exists(select 1 from jsonb_each(changes) where jsonb_typeof(value)<>'string')
      or length(reason)>1000 or (doc || changes)=doc then raise invalid_parameter_value; end if;
    doc := doc || changes;
  else
    if length(reason)>2000 or exists (select 1 from unnest(array['stage','q92','q123']) k
       where coalesce(doc->>k,'') !~ '[^[:space:]]') then raise invalid_parameter_value; end if;
    -- The browser cannot supply a new document with an approval.
    doc := null;
  end if;
  if reason is null or length(reason)<3 or reason !~ '[^[:space:]]' then raise invalid_parameter_value; end if;
  if doc is not null then
    if length(doc->>'body') not between 100 and 60000 or length(doc->>'plan') not between 100 and 60000
      or greatest(length(doc->>'stage'),length(doc->>'q92'),length(doc->>'q123'))>2000
      or (select array_agg(m[1]::int order by ord) from regexp_matches(doc->>'plan','^Day ([0-9]+):','gn')
        with ordinality r(m,ord)) is distinct from array(select generate_series(1,40))
      then raise invalid_parameter_value; end if;
    -- Match the saved summary, detail headers and numbered priorities only.
    for label in select jsonb_object_keys(doc->'scores') loop
      score := (doc->'scores'->>label)::int;
      doc := jsonb_set(doc,'{body}',to_jsonb(regexp_replace(regexp_replace(doc->>'body',
        '^('||replace(label,'.','\.')||'(: | \| ))[0-9]+', E'\\1'||score,'gn'),
        '^([1-4]\. '||replace(label,'.','\.')||' \()[0-9]+(\))', E'\\1'||score||E'\\2','gn')));
    end loop;
    if doc=original_doc then raise invalid_parameter_value; end if;
  end if;
  insert into private.roadmap_queue_events(report_id,proof,sequence,version,kind,actor,seat,reason,document)
  values(p_report,item.proof,head.sequence+1,head.version+(p_action<>'approve')::int,
    p_action,caller,grant_row.seat,reason,doc);
  return jsonb_build_object('saved',true,'member_release','held');
end $$;
