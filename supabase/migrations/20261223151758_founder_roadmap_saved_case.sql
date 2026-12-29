-- Saved V4 documents in the existing Founder Roadmap queue.
-- No identity, document, permission or publication is seeded by this migration.
create table private.roadmap_queue_cases (
  report_id uuid not null,
  proof boolean not null,
  title text not null,
  document_hash text not null check (document_hash ~ '^[a-f0-9]{64}$'),
  member_release text not null check (member_release = 'held'),
  primary key (report_id, proof)
);
create table private.roadmap_queue_access (
  report_id uuid not null,
  proof boolean not null,
  reviewer uuid not null references auth.users(id) on delete cascade,
  seat text not null check (seat in ('Justyn Oliver','Elle Sherwood','Test founder 1','Test founder 2')),
  expires_at timestamptz not null,
  check (proof = (seat in ('Test founder 1','Test founder 2'))),
  foreign key (report_id,proof) references private.roadmap_queue_cases,
  primary key (reviewer,report_id),
  unique (report_id,proof,seat)
);
create table private.roadmap_queue_events (
  report_id uuid not null,
  proof boolean not null,
  sequence integer not null check (sequence >= 1),
  version integer not null check (version between 1 and sequence),
  kind text not null check (kind in ('original','save','numeric_save','approve')),
  actor uuid,
  seat text not null,
  reason text not null check (length(reason) between 3 and 16000),
  document jsonb,
  created_at timestamptz not null default clock_timestamp(),
  check ((sequence = 1) = (kind = 'original') and (actor is null) = (kind = 'original')),
  check ((kind = 'approve') = (document is null)),
  primary key (report_id,proof,sequence),
  foreign key (report_id,proof) references private.roadmap_queue_cases
);
create unique index roadmap_queue_approval on private.roadmap_queue_events(report_id,proof,version,seat)
 where kind='approve';
create unique index roadmap_queue_version on private.roadmap_queue_events(report_id,proof,version)
 where document is not null;
alter table private.roadmap_queue_cases enable row level security;
alter table private.roadmap_queue_access enable row level security;
alter table private.roadmap_queue_events enable row level security;
revoke all on private.roadmap_queue_cases,private.roadmap_queue_access,private.roadmap_queue_events
 from public,anon,authenticated,service_role;

-- Read a confirmed staff identity from the current session on every operation.
-- The private function is the only write path available to that actor.
create function private.roadmap_saved_case(p_action text,p_report uuid,p_payload jsonb)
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
  doc := saved.document;
  result := jsonb_build_object('report_id',p_report,'title',item.title,'proof',item.proof,'seat',grant_row.seat,
    'member_release',item.member_release,'version',requested,'review_revision',head.sequence,
    'expires_at',grant_row.expires_at,'document_hash',item.document_hash);
  if p_action='check' then return result; end if;
  if p_action in ('read','version') then
    select coalesce(jsonb_agg(seat order by seat),'[]') into approvals from private.roadmap_queue_events
      where report_id=p_report and proof=item.proof and version=requested and kind='approve';
    select jsonb_agg(jsonb_build_object('version',version,'state',kind,'seat',seat,
      'reason',e.reason,'created_at',created_at) order by sequence desc) into history
      from private.roadmap_queue_events e where report_id=p_report and proof=item.proof;
    return result || jsonb_build_object('document',doc,'history',history,'approvals',approvals);
  end if;

  if p_action is null or p_action not in ('numeric_save','save','approve') then raise insufficient_privilege; end if;
  if (p_payload->>'expected_version')::int is distinct from head.version
    or (p_payload->>'expected_review_revision')::int is distinct from head.sequence then
    raise exception 'Stale review' using errcode='40001';
  end if;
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
      or changes - array['body','plan','stage','q92','q123'] <> '{}'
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
    if doc=saved.document then raise invalid_parameter_value; end if;
  end if;
  insert into private.roadmap_queue_events(report_id,proof,sequence,version,kind,actor,seat,reason,document)
  values(p_report,item.proof,head.sequence+1,head.version+(p_action<>'approve')::int,
    p_action,caller,grant_row.seat,reason,doc);
  return jsonb_build_object('saved',true,'member_release','held');
end $$;
revoke all on function private.roadmap_saved_case(text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.roadmap_saved_case(text,uuid,jsonb) to authenticated;

create function public.roadmap_saved_case(p_action text,p_report uuid,p_payload jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select private.roadmap_saved_case(p_action,p_report,p_payload)
$$;
revoke all on function public.roadmap_saved_case(text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.roadmap_saved_case(text,uuid,jsonb) to authenticated;
