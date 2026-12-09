begin;

create table private.wave2_group_class_attendance (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.contacts(id) on delete cascade,
  class_name text not null check (char_length(class_name) between 1 and 120),
  attended_on date not null check (isfinite(attended_on) and attended_on >= date '0001-01-01'),
  logged_at timestamptz not null default now()
);
create unique index wave2_group_class_attendance_unique
  on private.wave2_group_class_attendance(contact_id, attended_on desc, lower(class_name));

create table private.wave2_lifestyle_score_evidence (
  contact_id uuid primary key references public.contacts(id) on delete cascade,
  observed_at timestamptz not null,
  inputs jsonb not null
);

create table private.wave2_lifestyle_score_snapshot_inputs (
  score_snapshot_id uuid primary key references public.wellness_score_snapshots(id) on delete cascade,
  observed_at timestamptz not null,
  inputs jsonb not null
);

alter table private.wave2_group_class_attendance enable row level security;
alter table private.wave2_lifestyle_score_evidence enable row level security;
alter table private.wave2_lifestyle_score_snapshot_inputs enable row level security;
revoke all on private.wave2_group_class_attendance, private.wave2_lifestyle_score_evidence,
  private.wave2_lifestyle_score_snapshot_inputs from public, anon, authenticated, service_role;

-- The legacy My Coach lane uses the membership's current assigned coach.
create function private.wave2_lifestyle_coach_replies(p_since timestamptz, p_until timestamptz)
returns jsonb language sql stable security definer set search_path = ''
as $$
  with conversation as materialized (
    select c.id, membership.assigned_coach_id
    from private.client_migration_conversation() c
    join public.client_memberships membership on membership.id = c.membership_id
  ), ordered as (
    select message.sender_user_id, message.created_at, conversation.assigned_coach_id,
      lag(message.sender_user_id) over timeline as previous_sender,
      lag(message.created_at) over timeline as previous_at
    from public.member_messages message
    join conversation on conversation.id = message.conversation_id
    where message.deleted_at is null and message.created_at between p_since and p_until
      and message.sender_user_id in ((select auth.uid()), conversation.assigned_coach_id)
    window timeline as (order by message.created_at, message.id)
  )
  select jsonb_build_object('coach_replies', count(*), 'coach_reply_minutes',
    round(avg(extract(epoch from created_at - previous_at) / 60), 1))
  from ordered
  where sender_user_id = assigned_coach_id and previous_sender = (select auth.uid());
$$;

-- The Community preview migrations are hosted independently of the main migration sequence.
-- Skip the aggregate until its existing thread and content authorization functions are installed.
create function private.wave2_lifestyle_community(p_since timestamptz, p_until timestamptz)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  result jsonb;
begin
  if to_regprocedure('private.rva_community_thread_candidates()') is null
    or to_regprocedure('private.rva_community_can_read_thread(uuid)') is null
    or to_regprocedure('private.rva_community_visible_content(uuid,timestamp with time zone,uuid)') is null
  then
    return jsonb_build_object('community_posts', null, 'community_replies', null, 'peer_connections', null);
  end if;

  with threads as materialized (
    select distinct thread.id, thread.kind
    from private.rva_community_thread_candidates() candidate(conversation_id)
    join public.rva_community_conversations thread on thread.id = candidate.conversation_id
    where thread.kind in ('discussion', 'group_chat', 'peer')
      and private.rva_community_can_read_thread(thread.id)
  ), activity as (
    select threads.id, threads.kind, message.parent_id, message.sender_id
    from threads
    join public.rva_community_messages message on message.conversation_id = threads.id
    where message.created_at between p_since and p_until and message.sender_id is not null
      and private.rva_community_visible_content(message.sender_id, message.hidden_at, message.parent_id)
  ), peers as (
    select id from activity where kind = 'peer' group by id
    having bool_or(sender_id = actor) and bool_or(sender_id <> actor)
  )
  select jsonb_build_object(
    'community_posts', count(*) filter (where kind = 'discussion' and parent_id is null and sender_id = actor),
    'community_replies', count(*) filter (where kind in ('discussion', 'group_chat') and (parent_id is not null or kind = 'group_chat') and sender_id = actor),
    'peer_connections', (select count(*) from peers))
  into result from activity;
  return result;
end;
$$;

create function public.get_my_wave2_lifestyle()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  client_contact uuid := private.wave2_my_client_contact();
  observed_at timestamptz := now();
  today date := (observed_at at time zone 'UTC')::date;
  first_day date := today - 29;
  first_instant timestamptz := first_day::timestamp at time zone 'UTC';
  inputs jsonb;
  history jsonb;
begin
  -- Serialize fresh observations and attendance edits for this contact only.
  perform pg_advisory_xact_lock(hashtextextended('wave2-lifestyle:' || client_contact::text, 0));
  select jsonb_build_object('from', first_day, 'through', today, 'classes_attended', count(*))
    into inputs from private.wave2_group_class_attendance attendance
    where attendance.contact_id = client_contact and attendance.attended_on between first_day and today;
  inputs := inputs || private.wave2_lifestyle_community(first_instant, observed_at)
    || private.wave2_lifestyle_coach_replies(first_instant, observed_at);

  insert into private.wave2_lifestyle_score_evidence as saved(contact_id, observed_at, inputs)
  values (client_contact, observed_at, inputs)
  on conflict (contact_id) do update set observed_at = excluded.observed_at, inputs = excluded.inputs
  where saved.observed_at <= excluded.observed_at;

  select coalesce(jsonb_agg(to_jsonb(recent) order by recent.attended_on desc, recent.id), '[]'::jsonb)
    into history from (
      select attendance.id, attendance.class_name, attendance.attended_on,
        'self_reported'::text as source
      from private.wave2_group_class_attendance attendance
      where attendance.contact_id = client_contact
      order by attendance.attended_on desc, attendance.id limit 100
    ) recent;
  return jsonb_build_object('inputs', inputs, 'attendance', history);
end;
$$;

create function public.save_my_wave2_class_attendance(p_class_name text, p_attended_on date)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  client_contact uuid := private.wave2_my_client_contact();
  clean_name text := btrim(regexp_replace(p_class_name, '[[:space:]]+', ' ', 'g'));
  attendance_id uuid;
begin
  if clean_name is null or char_length(clean_name) not between 1 and 120
    or p_attended_on is null or not isfinite(p_attended_on)
    or p_attended_on < date '0001-01-01' or p_attended_on > (now() at time zone 'UTC')::date
  then
    raise exception 'Enter a class name and a past or current date' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('wave2-lifestyle:' || client_contact::text, 0));
  insert into private.wave2_group_class_attendance(contact_id, class_name, attended_on)
  values (client_contact, clean_name, p_attended_on)
  on conflict (contact_id, attended_on, lower(class_name)) do nothing returning id into attendance_id;
  if attendance_id is null then
    select attendance.id into attendance_id from private.wave2_group_class_attendance attendance
    where attendance.contact_id = client_contact and attendance.attended_on = p_attended_on
      and lower(attendance.class_name) = lower(clean_name);
  end if;
  perform public.get_my_wave2_lifestyle();
  return attendance_id;
end;
$$;

create function public.remove_my_wave2_class_attendance(p_attendance_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  client_contact uuid := private.wave2_my_client_contact();
begin
  perform pg_advisory_xact_lock(hashtextextended('wave2-lifestyle:' || client_contact::text, 0));
  delete from private.wave2_group_class_attendance attendance
  where attendance.id = p_attendance_id and attendance.contact_id = client_contact;
  perform public.get_my_wave2_lifestyle();
end;
$$;

-- Preserve evidence beside the existing score snapshot. Family aggregation can
-- continue using those snapshots while the numeric methodology awaits approval.
create function private.wave2_capture_lifestyle_score_inputs()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into private.wave2_lifestyle_score_snapshot_inputs(score_snapshot_id, observed_at, inputs)
  select new.id, evidence.observed_at, evidence.inputs
  from private.wave2_lifestyle_score_evidence evidence
  where evidence.contact_id = new.contact_id and evidence.observed_at <= new.calculated_at
    and (evidence.observed_at at time zone 'UTC')::date = (new.calculated_at at time zone 'UTC')::date;
  return new;
end;
$$;

create trigger wave2_capture_lifestyle_score_inputs
  after insert on public.wellness_score_snapshots for each row
  when (new.score_type = 'revitalized_health_score')
  execute function private.wave2_capture_lifestyle_score_inputs();

revoke all on function private.wave2_lifestyle_coach_replies(timestamptz, timestamptz),
  private.wave2_lifestyle_community(timestamptz, timestamptz), private.wave2_capture_lifestyle_score_inputs(),
  public.get_my_wave2_lifestyle(), public.save_my_wave2_class_attendance(text, date),
  public.remove_my_wave2_class_attendance(uuid) from public, anon, authenticated;
grant execute on function public.get_my_wave2_lifestyle(), public.save_my_wave2_class_attendance(text, date),
  public.remove_my_wave2_class_attendance(uuid) to authenticated;

commit;
