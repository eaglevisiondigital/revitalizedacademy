-- RVA Community Round 1, C-5. Apply only to preview project ferlxtisjxdvkjkgkqiy.

begin;

create table private.rva_community_filter_phrases (
  phrase text primary key check (phrase ~ '^[[:alnum:]]+( [[:alnum:]]+)*$' and char_length(phrase) between 3 and 80),
  enabled boolean not null default true,
  changed_by uuid,
  changed_at timestamptz not null default clock_timestamp()
);

-- Match complete normalized phrases. Only authorized moderation staff can
-- update the private rule table through the checked management function.
insert into private.rva_community_filter_phrases (phrase) values
  ('i will hurt you'),
  ('go kill yourself'),
  ('send me nudes'),
  ('i will find and hurt you');

revoke all on table private.rva_community_filter_phrases from public, anon, authenticated, service_role;

create function private.rva_community_normalize_content(p_body text)
returns text
language sql immutable strict
set search_path = ''
as $$
  select pg_catalog.btrim(pg_catalog.regexp_replace(
    pg_catalog.lower(pg_catalog.normalize(p_body, 'NFKC')), '[^[:alnum:]]+', ' ', 'g'
  ));
$$;

create or replace function private.rva_community_content_allowed(p_body text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_body is not null and not exists (
    select 1 from private.rva_community_filter_phrases as rule
    where rule.enabled and pg_catalog.strpos(
      ' ' || private.rva_community_normalize_content(p_body) || ' ', ' ' || rule.phrase || ' '
    ) > 0
  );
$$;

create function private.rva_community_list_filter_phrases()
returns table (phrase text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not coalesce(private.rva_community_can_moderate(auth.uid()), false) then
    raise exception 'Moderation permission required.' using errcode = '42501';
  end if;
  return query select rule.phrase from private.rva_community_filter_phrases as rule where rule.enabled order by rule.phrase;
end;
$$;

create function private.rva_community_set_filter_phrase(p_phrase text, p_enabled boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  normalized text;
begin
  if not coalesce(private.rva_community_can_moderate(actor), false) then
    raise exception 'Moderation permission required.' using errcode = '42501';
  end if;
  if p_phrase is null or pg_catalog.length(p_phrase) > 200 or p_enabled is null then
    raise exception 'Enter a phrase between 3 and 80 characters.' using errcode = '22023';
  end if;
  normalized := private.rva_community_normalize_content(p_phrase);
  if pg_catalog.length(normalized) not between 3 and 80 then
    raise exception 'Enter a phrase between 3 and 80 characters.' using errcode = '22023';
  end if;
  if p_enabled then
    insert into private.rva_community_filter_phrases (phrase, changed_by) values (normalized, actor)
    on conflict (phrase) do update set enabled = true, changed_by = actor, changed_at = pg_catalog.clock_timestamp();
  else
    update private.rva_community_filter_phrases set enabled = false, changed_by = actor, changed_at = pg_catalog.clock_timestamp()
    where phrase = normalized and enabled;
  end if;
end;
$$;

create function private.rva_community_terms_version()
returns text
language sql immutable
set search_path = ''
as $$ select '2026-11-30'::text $$;

create or replace function private.rva_community_terms_accepted(p_user_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.rva_community_terms_acceptances as accepted
    where accepted.user_id = p_user_id and accepted.version = private.rva_community_terms_version()
  );
$$;

create function private.rva_community_get_terms()
returns table (version text, body text, accepted boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if private.rva_community_actor_role(auth.uid()) is null then
    raise exception 'Community access required.' using errcode = '42501';
  end if;
  return query select
    private.rva_community_terms_version(),
    $rules$Treat other members with respect. ReVitalized Academy has zero tolerance for harassment, bullying, hate speech, threats, sexual exploitation, illegal or objectionable content, and publishing another person’s personal information without their consent.

You can report a post or message and block another member. Staff review reports and may remove content and restrict Community access for violations. Report urgent safety concerns to your local emergency services.$rules$::text,
    private.rva_community_terms_accepted(auth.uid());
end;
$$;

create function private.rva_community_accept_terms(p_version text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if private.rva_community_actor_role(actor) is null then
    raise exception 'Community access required.' using errcode = '42501';
  end if;
  if p_version is distinct from private.rva_community_terms_version() then
    raise exception 'The Community terms have changed. Reload the latest terms and try again.' using errcode = '22023';
  end if;
  insert into public.rva_community_terms_acceptances (user_id, version)
  values (actor, p_version) on conflict (user_id, version) do nothing;
end;
$$;

create function private.rva_community_report_content(p_content_type text, p_message_id uuid, p_reason text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  reason_text text := pg_catalog.btrim(p_reason, E' \t\n\r');
  reported_sender uuid;
  reported_kind text;
  report_id uuid;
begin
  if actor is null or private.rva_community_actor_role(actor) is null then
    raise exception 'Community access required.' using errcode = '42501';
  end if;
  if p_content_type is null or p_content_type not in ('post', 'message')
     or reason_text is null or pg_catalog.length(reason_text) not between 1 and 500 then
    raise exception 'Enter a report reason between 1 and 500 characters.' using errcode = '22023';
  end if;
  select message.sender_id, thread.kind into reported_sender, reported_kind
  from public.rva_community_messages as message
  join public.rva_community_conversations as thread on thread.id = message.conversation_id
  where message.id = p_message_id and private.rva_community_can_read_message(message.id);
  if not found or reported_sender = actor or (reported_kind = 'discussion') <> (p_content_type = 'post') then
    raise exception 'That content cannot be reported.' using errcode = '42501';
  end if;
  insert into public.rva_community_reports (reporter_id, message_id, reason)
    values (actor, p_message_id, reason_text)
    on conflict (reporter_id, message_id) do nothing
    returning id into report_id;
  if report_id is null then
    select report.id into report_id from public.rva_community_reports as report
    where report.reporter_id = actor and report.message_id = p_message_id;
  end if;
  insert into public.rva_community_moderation_queue (report_id)
    values (report_id) on conflict do nothing;
  return report_id;
end;
$$;

create function private.rva_community_block_user(p_user_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or actor = p_user_id or p_user_id is null or private.rva_community_actor_role(actor) is null then
    raise exception 'That member cannot be blocked.' using errcode = '42501';
  end if;
  perform private.rva_community_lock_pair(actor, p_user_id);
  if exists (select 1 from public.rva_community_blocks as block where block.blocker_id = actor and block.blocked_id = p_user_id) then
    return;
  end if;
  if not exists (
    select 1 from public.rva_community_messages as message
    where message.sender_id = p_user_id and private.rva_community_can_read_message(message.id)
  ) then
    raise exception 'That member cannot be blocked.' using errcode = '42501';
  end if;
  insert into public.rva_community_blocks (blocker_id, blocked_id) values (actor, p_user_id);
end;
$$;

create function private.rva_community_unblock_user(p_user_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if private.rva_community_actor_role(actor) is null or p_user_id is null then
    raise exception 'Community access required.' using errcode = '42501';
  end if;
  perform private.rva_community_lock_pair(actor, p_user_id);
  delete from public.rva_community_blocks as block
  where block.blocker_id = actor and block.blocked_id = p_user_id;
end;
$$;

create function private.rva_community_list_blocks()
returns table (user_id uuid, display_name text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if private.rva_community_actor_role(auth.uid()) is null then
    raise exception 'Community access required.' using errcode = '42501';
  end if;
  return query select block.blocked_id, private.rva_community_display_name(block.blocked_id)
  from public.rva_community_blocks as block where block.blocker_id = auth.uid()
  order by block.created_at desc, block.blocked_id;
end;
$$;

create table private.rva_community_moderation_decisions (
  id bigint generated always as identity primary key,
  report_id uuid not null references public.rva_community_reports (id) on delete cascade,
  message_id uuid not null references public.rva_community_messages (id) on delete cascade,
  actor_id uuid not null,
  action text not null check (action in ('hide', 'dismiss', 'restore')),
  note text not null check (pg_catalog.length(note) between 1 and 500),
  decided_at timestamptz not null default pg_catalog.clock_timestamp()
);
create index rva_community_moderation_decisions_message_idx
  on private.rva_community_moderation_decisions (message_id, id desc);
create index rva_community_moderation_decisions_report_idx
  on private.rva_community_moderation_decisions (report_id);
revoke all on table private.rva_community_moderation_decisions from public, anon, authenticated, service_role;

create function private.rva_community_list_moderation(p_status text, p_offset integer, p_limit integer)
returns table (
  id uuid, content_type text, body text, reason text, created_at timestamptz,
  status text, review_action text, review_note text, content_hidden boolean, can_restore boolean
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not coalesce(private.rva_community_can_moderate(auth.uid()), false) then
    raise exception 'Moderation permission required.' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('open', 'resolved') then
    raise exception 'Select an available moderation status.' using errcode = '22023';
  end if;
  return query
    select report.id,
      case when thread.kind = 'discussion' then 'post' else 'message' end,
      message.body, report.reason, report.created_at, queue.status,
      case queue.status when 'removed' then 'hide' when 'dismissed' then 'dismiss' when 'restored' then 'restore' end,
      queue.resolution_note, message.hidden_at is not null,
      coalesce(queue.status = 'removed' and message.hidden_at is not null and last_visibility.report_id = report.id, false)
    from public.rva_community_moderation_queue as queue
    join public.rva_community_reports as report on report.id = queue.report_id
    join public.rva_community_messages as message on message.id = report.message_id
    join public.rva_community_conversations as thread on thread.id = message.conversation_id
    left join lateral (
      select decision.report_id
      from private.rva_community_moderation_decisions as decision
      where decision.message_id = message.id and decision.action in ('hide', 'restore')
      order by decision.id desc limit 1
    ) as last_visibility on true
    where (p_status = 'open') = (queue.status = 'open')
    order by report.created_at desc, report.id desc
    offset greatest(coalesce(p_offset, 0), 0)
    limit greatest(1, least(coalesce(p_limit, 30), 100));
end;
$$;

create function private.rva_community_review_report(p_report_id uuid, p_action text, p_note text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  review_note text := pg_catalog.btrim(p_note, E' \t\n\r');
  reported_message uuid;
  latest_visibility_report uuid;
  previous_status text;
  current_hidden_at timestamptz;
  next_status text;
begin
  if not coalesce(private.rva_community_can_moderate(actor), false) then
    raise exception 'Moderation permission required.' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('hide', 'dismiss', 'restore')
     or review_note is null or pg_catalog.length(review_note) not between 1 and 500 then
    raise exception 'Enter a review note between 1 and 500 characters.' using errcode = '22023';
  end if;
  select report.message_id into reported_message from public.rva_community_reports as report where report.id = p_report_id;
  if not found then raise exception 'Report unavailable.' using errcode = '22023'; end if;
  -- Serialize visibility changes for independent reports about the same message.
  select message.hidden_at into current_hidden_at from public.rva_community_messages as message
  where message.id = reported_message for update;
  if not found then raise exception 'Reported content unavailable.' using errcode = '22023'; end if;
  select queue.status into previous_status from public.rva_community_moderation_queue as queue
  where queue.report_id = p_report_id for update;
  if not found then raise exception 'Report unavailable.' using errcode = '22023'; end if;
  if p_action = 'restore' then
    select decision.report_id into latest_visibility_report
    from private.rva_community_moderation_decisions as decision
    where decision.message_id = reported_message and decision.action in ('hide', 'restore')
    order by decision.id desc limit 1;
    if previous_status <> 'removed' or latest_visibility_report is distinct from p_report_id or current_hidden_at is null then
      raise exception 'This decision cannot restore the reported content.' using errcode = '22023';
    end if;
    update public.rva_community_messages set hidden_at = null where id = reported_message;
    next_status := 'restored';
  else
    if previous_status <> 'open' then raise exception 'This report has already been reviewed.' using errcode = '22023'; end if;
    if p_action = 'hide' then
      if current_hidden_at is not null then
        raise exception 'This content is already hidden. Review the decision that hid it.' using errcode = '22023';
      end if;
      update public.rva_community_messages set hidden_at = pg_catalog.clock_timestamp() where id = reported_message;
      next_status := 'removed';
    else
      next_status := 'dismissed';
    end if;
  end if;
  update public.rva_community_moderation_queue
    set status = next_status, resolved_by = actor, resolved_at = pg_catalog.clock_timestamp(), resolution_note = review_note
    where report_id = p_report_id;
  insert into private.rva_community_moderation_decisions (report_id, message_id, actor_id, action, note)
    values (p_report_id, reported_message, actor, p_action, review_note);
end;
$$;

create index rva_community_discussion_page_idx
  on public.rva_community_messages (conversation_id, parent_id, sequence desc);

create function private.rva_community_list_discussion(
  p_conversation_id uuid, p_parent_id uuid, p_before_message_id uuid, p_limit integer
)
returns table (id uuid, sender_id uuid, sender_name text, body text, created_at timestamptz, parent_id uuid, is_mine boolean)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  before_sequence bigint;
begin
  if not coalesce(private.rva_community_can_read_thread(p_conversation_id), false)
     or not exists (select 1 from public.rva_community_conversations as thread where thread.id = p_conversation_id and thread.kind = 'discussion') then
    raise exception 'Discussion unavailable.' using errcode = '42501';
  end if;
  if p_parent_id is not null and not exists (
    select 1 from public.rva_community_messages as parent
    where parent.id = p_parent_id and parent.conversation_id = p_conversation_id and parent.parent_id is null
      and private.rva_community_can_read_message(parent.id)
  ) then
    raise exception 'Discussion post unavailable.' using errcode = '42501';
  end if;
  if p_before_message_id is not null then
    select message.sequence into before_sequence from public.rva_community_messages as message
    where message.id = p_before_message_id and message.conversation_id = p_conversation_id
      and message.parent_id is not distinct from p_parent_id and private.rva_community_can_read_message(message.id);
    if not found then raise exception 'That discussion page is unavailable.' using errcode = '42501'; end if;
  end if;
  return query
    select message.id, message.sender_id, private.rva_community_display_name(message.sender_id),
      message.body, message.created_at, message.parent_id, message.sender_id = auth.uid()
    from public.rva_community_messages as message
    where message.conversation_id = p_conversation_id
      and message.parent_id is not distinct from p_parent_id
      and (before_sequence is null or message.sequence < before_sequence)
      and private.rva_community_visible_content(message.sender_id, message.hidden_at, message.parent_id)
    order by message.sequence desc
    limit greatest(1, least(coalesce(p_limit, 30), 50));
end;
$$;

-- In the exposed API schema each function uses the caller's privileges. The
-- checked implementations live in the private, non-API schema.
create function public.community_list_filter_phrases()
returns table (phrase text)
language sql stable security invoker set search_path = ''
as $$ select * from private.rva_community_list_filter_phrases() $$;

create function public.community_set_filter_phrase(p_phrase text, p_enabled boolean)
returns void language sql security invoker set search_path = ''
as $$ select private.rva_community_set_filter_phrase(p_phrase, p_enabled) $$;

create function public.community_get_terms()
returns table (version text, body text, accepted boolean)
language sql stable security invoker set search_path = ''
as $$ select * from private.rva_community_get_terms() $$;

create function public.community_accept_terms(p_version text)
returns void language sql security invoker set search_path = ''
as $$ select private.rva_community_accept_terms(p_version) $$;

create function public.community_report_content(p_content_type text, p_message_id uuid, p_reason text)
returns uuid language sql security invoker set search_path = ''
as $$ select private.rva_community_report_content(p_content_type, p_message_id, p_reason) $$;

create function public.community_block_user(p_user_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.rva_community_block_user(p_user_id) $$;

create function public.community_unblock_user(p_user_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.rva_community_unblock_user(p_user_id) $$;

create function public.community_list_blocks()
returns table (user_id uuid, display_name text)
language sql stable security invoker set search_path = ''
as $$ select * from private.rva_community_list_blocks() $$;

create function public.community_list_moderation(p_status text, p_offset integer default 0, p_limit integer default 30)
returns table (
  id uuid, content_type text, body text, reason text, created_at timestamptz,
  status text, review_action text, review_note text, content_hidden boolean, can_restore boolean
)
language sql stable security invoker set search_path = ''
as $$ select * from private.rva_community_list_moderation(p_status, p_offset, p_limit) $$;

create function public.community_review_report(p_report_id uuid, p_action text, p_note text)
returns void language sql security invoker set search_path = ''
as $$ select private.rva_community_review_report(p_report_id, p_action, p_note) $$;

create function public.community_list_discussion(
  p_conversation_id uuid, p_parent_id uuid default null, p_before_message_id uuid default null, p_limit integer default 30
)
returns table (id uuid, sender_id uuid, sender_name text, body text, created_at timestamptz, parent_id uuid, is_mine boolean)
language sql stable security invoker set search_path = ''
as $$ select * from private.rva_community_list_discussion(p_conversation_id, p_parent_id, p_before_message_id, p_limit) $$;

revoke execute on function
  private.rva_community_content_allowed(text), private.rva_community_normalize_content(text),
  private.rva_community_terms_version(), private.rva_community_terms_accepted(uuid)
from public, anon, authenticated, service_role;

revoke execute on function
  private.rva_community_list_filter_phrases(), private.rva_community_set_filter_phrase(text, boolean),
  private.rva_community_get_terms(), private.rva_community_accept_terms(text),
  private.rva_community_report_content(text, uuid, text), private.rva_community_block_user(uuid),
  private.rva_community_unblock_user(uuid), private.rva_community_list_blocks(),
  private.rva_community_list_moderation(text, integer, integer), private.rva_community_review_report(uuid, text, text),
  private.rva_community_list_discussion(uuid, uuid, uuid, integer),
  public.community_list_filter_phrases(), public.community_set_filter_phrase(text, boolean),
  public.community_get_terms(), public.community_accept_terms(text),
  public.community_report_content(text, uuid, text), public.community_block_user(uuid),
  public.community_unblock_user(uuid), public.community_list_blocks(),
  public.community_list_moderation(text, integer, integer), public.community_review_report(uuid, text, text),
  public.community_list_discussion(uuid, uuid, uuid, integer)
from public, anon, service_role;

grant execute on function
  private.rva_community_list_filter_phrases(), private.rva_community_set_filter_phrase(text, boolean),
  private.rva_community_get_terms(), private.rva_community_accept_terms(text),
  private.rva_community_report_content(text, uuid, text), private.rva_community_block_user(uuid),
  private.rva_community_unblock_user(uuid), private.rva_community_list_blocks(),
  private.rva_community_list_moderation(text, integer, integer), private.rva_community_review_report(uuid, text, text),
  private.rva_community_list_discussion(uuid, uuid, uuid, integer),
  public.community_list_filter_phrases(), public.community_set_filter_phrase(text, boolean),
  public.community_get_terms(), public.community_accept_terms(text),
  public.community_report_content(text, uuid, text), public.community_block_user(uuid),
  public.community_unblock_user(uuid), public.community_list_blocks(),
  public.community_list_moderation(text, integer, integer), public.community_review_report(uuid, text, text),
  public.community_list_discussion(uuid, uuid, uuid, integer)
to authenticated;

commit;
