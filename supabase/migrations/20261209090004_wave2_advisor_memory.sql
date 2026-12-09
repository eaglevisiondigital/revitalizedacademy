begin;

create table private.wave2_advisor_journal (
  user_id uuid not null references auth.users(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  entry_id uuid not null,
  entry text not null check (char_length(btrim(entry)) between 1 and 4000),
  recorded_at timestamptz not null default statement_timestamp(),
  primary key (user_id, entry_id)
);
create index wave2_advisor_journal_timeline
  on private.wave2_advisor_journal (user_id, contact_id, recorded_at desc);

create table private.wave2_advisor_turns (
  user_id uuid not null references auth.users(id) on delete cascade,
  client_request_id uuid not null,
  request_id uuid not null unique references public.coach_companion_requests(id) on delete cascade,
  follow_up_to uuid references public.coach_companion_requests(id) on delete set null,
  primary key (user_id, client_request_id)
);

create table private.wave2_advisor_coach_history (
  id bigint generated always as identity primary key,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  coach_name text,
  event text not null check (event in ('assigned', 'ended')),
  recorded_at timestamptz not null default statement_timestamp()
);
create index wave2_advisor_coach_timeline
  on private.wave2_advisor_coach_history (contact_id, recorded_at desc, id desc);

alter table private.wave2_advisor_journal enable row level security;
alter table private.wave2_advisor_turns enable row level security;
alter table private.wave2_advisor_coach_history enable row level security;
revoke all on private.wave2_advisor_journal, private.wave2_advisor_turns,
  private.wave2_advisor_coach_history from public, anon, authenticated, service_role;
revoke all on sequence private.wave2_advisor_coach_history_id_seq from public, anon, authenticated, service_role;

alter table public.ai_advisor_personalization_preferences
  add column wave2_allow_journal_context boolean not null default false;

create function private.wave2_advisor_track_primary_coach()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  old_active boolean := false;
  new_active boolean := false;
  same_assignment boolean := false;
begin
  if tg_op <> 'INSERT' then
    old_active := old.role = 'primary' and old.status = 'active';
  end if;
  if tg_op <> 'DELETE' then
    new_active := new.role = 'primary' and new.status = 'active';
  end if;
  if tg_op = 'UPDATE' then
    same_assignment := old.contact_id = new.contact_id and old.coach_user_id = new.coach_user_id;
  end if;
  if old_active and not (new_active and same_assignment) then
    insert into private.wave2_advisor_coach_history (contact_id, coach_name, event)
    values (old.contact_id, (select display_name from public.staff_directory where user_id = old.coach_user_id), 'ended');
  end if;
  if new_active and not (old_active and same_assignment) then
    insert into private.wave2_advisor_coach_history (contact_id, coach_name, event)
    values (new.contact_id, (select display_name from public.staff_directory where user_id = new.coach_user_id), 'assigned');
  end if;
  return null;
end;
$$;
revoke all on function private.wave2_advisor_track_primary_coach() from public, anon, authenticated, service_role;

insert into private.wave2_advisor_coach_history (contact_id, coach_name, event, recorded_at)
select assignment.contact_id, staff.display_name, 'assigned', assignment.assigned_at
from public.client_coach_assignments assignment
left join public.staff_directory staff on staff.user_id = assignment.coach_user_id
where assignment.role = 'primary' and assignment.status = 'active';

create trigger wave2_advisor_track_primary_coach
after insert or update of contact_id, coach_user_id, role, status or delete
on public.client_coach_assignments for each row
execute function private.wave2_advisor_track_primary_coach();

create function private.wave2_advisor_contact()
returns uuid language plpgsql stable security definer set search_path = ''
as $$
declare
  member_contact uuid := private.wave2_my_client_contact();
begin
  if not exists (
    select 1
    from public.client_access access
    join public.membership_entitlements entitlement on entitlement.membership_id = access.membership_id
    where access.user_id = (select auth.uid()) and access.contact_id = member_contact
      and access.status = 'active' and entitlement.entitlement_key = 'ai_advisor' and entitlement.status = 'active'
  ) then
    raise exception 'Membership with AI Coach access is required' using errcode = '42501';
  end if;
  return member_contact;
end;
$$;

create function private.wave2_advisor_coach_timeline(p_contact uuid)
returns jsonb language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(recent) - 'id' order by recent.recorded_at, recent.id), '[]'::jsonb)
  from (
    select event, coach_name, recorded_at, id
    from private.wave2_advisor_coach_history
    where contact_id = p_contact
    order by recorded_at desc, id desc limit 20
  ) recent;
$$;

create function public.get_my_wave2_advisor()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  member_contact uuid := private.wave2_advisor_contact();
  member_user uuid := (select auth.uid());
  preferences public.ai_advisor_personalization_preferences%rowtype;
begin
  select * into preferences from public.ai_advisor_personalization_preferences
  where user_id = member_user and contact_id = member_contact;
  return jsonb_build_object(
    'personalization', jsonb_build_object(
      'enabled', coalesce(preferences.personalization_enabled and preferences.revoked_at is null, false),
      'scores', coalesce(preferences.allow_health_summary, false),
      'journals', coalesce(preferences.wave2_allow_journal_context, false)
    ),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('key', question_type, 'label', label) order by sort_order, label)
      from public.coach_companion_question_types where active and member_visible
    ), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(to_jsonb(recent) order by recent.created_at, recent.id) from (
        select request.id, request.question, request.status, request.created_at, turn.follow_up_to,
          turn.request_id is not null as wave2,
          case when request.status in ('answered', 'resolved') then request.final_answer end as answer
        from public.coach_companion_requests request
        left join private.wave2_advisor_turns turn on turn.request_id = request.id and turn.user_id = member_user
        where request.requested_by_user_id = member_user and request.contact_id = member_contact
        order by request.created_at desc, request.id desc limit 30
      ) recent
    ), '[]'::jsonb),
    'journals', coalesce((
      select jsonb_agg(to_jsonb(recent) order by recent.recorded_at desc, recent.entry_id) from (
        select entry_id, entry, recorded_at
        from private.wave2_advisor_journal
        where user_id = member_user and contact_id = member_contact
        order by recorded_at desc, entry_id limit 20
      ) recent
    ), '[]'::jsonb),
    'coach_changes', private.wave2_advisor_coach_timeline(member_contact)
  );
end;
$$;

create function public.save_my_wave2_advisor_preferences(p_enabled boolean, p_scores boolean, p_journals boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  member_contact uuid := private.wave2_advisor_contact();
  member_user uuid := (select auth.uid());
  preferences public.ai_advisor_personalization_preferences%rowtype;
begin
  if p_enabled is null or p_scores is null or p_journals is null then
    raise exception 'Provide each advisor preference' using errcode = '22023';
  end if;
  select * into preferences from public.ai_advisor_personalization_preferences
  where user_id = member_user and contact_id = member_contact;
  perform public.update_my_ai_advisor_personalization(
    p_enabled, coalesce(preferences.allow_program_context, true), coalesce(preferences.allow_daily_plan, true),
    coalesce(preferences.allow_goals, true), coalesce(preferences.allow_course_progress, true),
    coalesce(preferences.allow_coaching_momentum, true), p_enabled and p_scores
  );
  update public.ai_advisor_personalization_preferences
  set wave2_allow_journal_context = p_enabled and p_journals
  where user_id = member_user and contact_id = member_contact;
end;
$$;

create function public.save_my_wave2_advisor_journal(p_entry_id uuid, p_entry text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  member_contact uuid := private.wave2_advisor_contact();
  member_user uuid := (select auth.uid());
  entry_text text := btrim(p_entry);
  stored uuid;
begin
  if p_entry_id is null or entry_text is null or char_length(entry_text) not between 1 and 4000 then
    raise exception 'Enter a journal entry up to 4,000 characters' using errcode = '22023';
  end if;
  insert into private.wave2_advisor_journal (user_id, contact_id, entry_id, entry)
  values (member_user, member_contact, p_entry_id, entry_text)
  on conflict (user_id, entry_id) do nothing;
  select entry_id into stored from private.wave2_advisor_journal
  where entry_id = p_entry_id and user_id = member_user and contact_id = member_contact and entry = entry_text;
  if stored is null then
    raise exception 'Journal entry key already used' using errcode = '22023';
  end if;
  return stored;
end;
$$;

create function public.submit_my_wave2_advisor_question(
  p_client_request_id uuid, p_category text, p_question text, p_follow_up_to uuid default null
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  member_contact uuid := private.wave2_advisor_contact();
  member_user uuid := (select auth.uid());
  stored_request uuid;
  existing record;
begin
  if p_client_request_id is null then
    raise exception 'A request key is required' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(member_user::text || ':' || p_client_request_id::text, 0));
  select turn.request_id, turn.follow_up_to, request.question_type, request.question, request.contact_id
  into existing from private.wave2_advisor_turns turn
  join public.coach_companion_requests request on request.id = turn.request_id
  where turn.user_id = member_user and turn.client_request_id = p_client_request_id;
  if found then
    if existing.contact_id <> member_contact or existing.follow_up_to is distinct from p_follow_up_to
      or existing.question_type is distinct from p_category or existing.question is distinct from btrim(p_question) then
      raise exception 'Question key already used' using errcode = '22023';
    end if;
    return existing.request_id;
  end if;
  if p_follow_up_to is not null and not exists (
    select 1 from public.coach_companion_requests
    where id = p_follow_up_to and requested_by_user_id = member_user and contact_id = member_contact
  ) then
    raise exception 'Question is unavailable for follow-up' using errcode = '42501';
  end if;

  stored_request := private.submit_member_companion_question(member_user, p_category, p_question);
  insert into private.wave2_advisor_turns (user_id, client_request_id, request_id, follow_up_to)
  values (member_user, p_client_request_id, stored_request, p_follow_up_to);
  return stored_request;
end;
$$;

-- Read fresh context at generation time under the same member identity. Keep
-- new sensitive source text out of the existing staff-readable snapshot table.
create function public.get_my_wave2_advisor_context(p_request_id uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  member_contact uuid := private.wave2_advisor_contact();
  member_user uuid := (select auth.uid());
  question_record record;
  preferences public.ai_advisor_personalization_preferences%rowtype;
  result jsonb;
begin
  select request.id, request.question, request.question_type, request.status, request.handling_mode,
    turn.follow_up_to, category.allow_personal_context into question_record
  from public.coach_companion_requests request
  join private.wave2_advisor_turns turn on turn.request_id = request.id and turn.user_id = member_user
  join public.coach_companion_question_types category on category.question_type = request.question_type
  where request.id = p_request_id and request.contact_id = member_contact and request.requested_by_user_id = member_user
    and category.active and category.member_visible;
  if not found then
    raise exception 'Advisor question is unavailable' using errcode = '42501';
  end if;
  select * into preferences from public.ai_advisor_personalization_preferences
  where user_id = member_user and contact_id = member_contact;

  result := jsonb_build_object(
    'question', question_record.question, 'category', question_record.question_type,
    'status', question_record.status, 'mode', question_record.handling_mode,
    'captured_at', statement_timestamp()
  );
  if not (question_record.allow_personal_context and coalesce(preferences.personalization_enabled, false)
    and preferences.consented_at is not null and preferences.revoked_at is null) then
    return result;
  end if;
  result := result || jsonb_build_object('conversation', coalesce((
    with recursive ancestry as (
      select question_record.follow_up_to as id, 1 as depth
      union all
      select turn.follow_up_to, ancestry.depth + 1 from ancestry
      join private.wave2_advisor_turns turn on turn.request_id = ancestry.id and turn.user_id = member_user
      where ancestry.depth < 8 and turn.follow_up_to is not null
    )
    select jsonb_agg(jsonb_build_object('question', left(request.question, 2000),
      'answer', case when request.status in ('answered', 'resolved') then left(request.final_answer, 2000) end,
      'asked_at', request.created_at) order by ancestry.depth desc)
    from ancestry join public.coach_companion_requests request on request.id = ancestry.id
    where request.requested_by_user_id = member_user and request.contact_id = member_contact
  ), '[]'::jsonb));
  if preferences.allow_program_context then
    result := result || jsonb_build_object('roadmap', public.get_my_client_roadmap(),
      'coach_changes', private.wave2_advisor_coach_timeline(member_contact));
  end if;
  if preferences.allow_health_summary then
    result := result || jsonb_build_object('scores', coalesce((
      select jsonb_agg(to_jsonb(latest) order by latest.score_type) from (
        select distinct on (score_type) score_type, score, methodology_version, calculated_at
        from public.wellness_score_snapshots
        where contact_id = member_contact and calculated_at <= statement_timestamp()
        order by score_type, calculated_at desc, id desc
      ) latest
    ), '[]'::jsonb));
  end if;
  if preferences.wave2_allow_journal_context then
    result := result || jsonb_build_object('journals', coalesce((
      select jsonb_agg(to_jsonb(recent) order by recent.recorded_at desc) from (
        select left(entry, 1500) as entry, recorded_at
        from private.wave2_advisor_journal
        where user_id = member_user and contact_id = member_contact
        order by recorded_at desc, entry_id limit 8
      ) recent
    ), '[]'::jsonb));
  end if;
  return result;
end;
$$;

-- Backend-only methods claim one spend attempt and record only a reviewable
-- draft. The normal coach review path still controls member delivery.
create function public.claim_wave2_advisor_generation(p_request_id uuid, p_user_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  update public.coach_companion_requests request
  set status = 'retrieving', updated_at = statement_timestamp()
  from private.wave2_advisor_turns turn, public.client_access access
  where request.id = p_request_id and request.requested_by_user_id = p_user_id
    and turn.request_id = request.id and turn.user_id = p_user_id
    and access.user_id = p_user_id and access.contact_id = request.contact_id and access.status = 'active'
    and request.handling_mode = 'answer_if_supported' and request.status = 'queued';
  return found;
end;
$$;

create function public.finish_wave2_advisor_generation(
  p_request_id uuid, p_user_id uuid, p_draft text, p_chunk_ids uuid[], p_similarities double precision[]
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  source_count integer;
  final_draft text := nullif(btrim(p_draft), '');
begin
  perform 1 from public.coach_companion_requests request
  join private.wave2_advisor_turns turn on turn.request_id = request.id and turn.user_id = p_user_id
  where request.id = p_request_id and request.requested_by_user_id = p_user_id
    and request.status = 'retrieving' and request.handling_mode = 'answer_if_supported'
  for update of request;
  if not found then
    return;
  end if;
  if final_draft is not null and char_length(final_draft) <= 8000
    and cardinality(p_chunk_ids) between 1 and 6 and cardinality(p_chunk_ids) = cardinality(p_similarities) then
    insert into public.coach_companion_request_sources (request_id, chunk_id, rank, similarity, used_in_answer)
    select p_request_id, chunk.id, item.ordinality::integer, item.similarity, true
    from unnest(p_chunk_ids, p_similarities) with ordinality as item(chunk_id, similarity, ordinality)
    join public.coach_companion_knowledge_chunks chunk on chunk.id = item.chunk_id and chunk.active
    join public.coach_companion_knowledge_sources source on source.id = chunk.source_id and source.status = 'approved'
    on conflict (request_id, chunk_id) do nothing;
    get diagnostics source_count = row_count;
    if source_count = cardinality(p_chunk_ids) then
      update public.coach_companion_requests set draft_answer = final_draft where id = p_request_id;
    else
      delete from public.coach_companion_request_sources where request_id = p_request_id;
      final_draft := null;
    end if;
  else
    final_draft := null;
  end if;
  perform private.create_companion_review(p_request_id,
    case when final_draft is null then 'AI Coach could not prepare a supported draft.'
      else 'An AI Coach draft with approved sources is ready for human review.' end);
end;
$$;

revoke all on function private.wave2_advisor_contact(), private.wave2_advisor_coach_timeline(uuid),
  public.get_my_wave2_advisor(), public.save_my_wave2_advisor_preferences(boolean, boolean, boolean),
  public.save_my_wave2_advisor_journal(uuid, text), public.submit_my_wave2_advisor_question(uuid, text, text, uuid),
  public.get_my_wave2_advisor_context(uuid), public.claim_wave2_advisor_generation(uuid, uuid),
  public.finish_wave2_advisor_generation(uuid, uuid, text, uuid[], double precision[])
from public, anon, authenticated, service_role;

grant execute on function public.get_my_wave2_advisor(),
  public.save_my_wave2_advisor_preferences(boolean, boolean, boolean),
  public.save_my_wave2_advisor_journal(uuid, text), public.submit_my_wave2_advisor_question(uuid, text, text, uuid),
  public.get_my_wave2_advisor_context(uuid) to authenticated;
grant execute on function public.claim_wave2_advisor_generation(uuid, uuid),
  public.finish_wave2_advisor_generation(uuid, uuid, text, uuid[], double precision[]) to service_role;

commit;
