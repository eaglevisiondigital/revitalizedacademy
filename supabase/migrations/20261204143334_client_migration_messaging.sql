begin;

-- Client migration reuses the coach conversation provisioned by the membership
-- and access triggers. Resolve it from the signed-in client, never a browser ID.
create function private.client_migration_conversation()
returns public.member_conversations
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_contact_id uuid;
  v_conversation public.member_conversations;
begin
  select access.contact_id into v_contact_id
  from public.client_access access
  where access.user_id = (select auth.uid())
    and private.client_migration_access(access.contact_id);

  if v_contact_id is null then
    raise exception 'Client messaging access is required' using errcode = '42501';
  end if;

  select conversation.* into v_conversation
  from public.client_access access
  join public.client_memberships membership on membership.id = access.membership_id
    and membership.status = 'active'
  join public.staff_access coach on coach.user_id = membership.assigned_coach_id
    and coach.status = 'active'
    and (coach.role <> 'coach' or coach.onboarding_status in ('complete', 'waived'))
  join public.member_conversations conversation on conversation.contact_id = access.contact_id
    and conversation.membership_id = membership.id
    and conversation.conversation_type = 'coach_client' and conversation.status = 'active'
  join public.member_conversation_participants member_participant
    on member_participant.conversation_id = conversation.id
    and member_participant.user_id = access.user_id
    and member_participant.contact_id = access.contact_id
    and member_participant.participant_type = 'member' and member_participant.left_at is null
  join public.member_conversation_participants coach_participant
    on coach_participant.conversation_id = conversation.id
    and coach_participant.user_id = coach.user_id
    and coach_participant.participant_type <> 'member' and coach_participant.left_at is null
  where access.contact_id = v_contact_id and access.user_id = (select auth.uid());

  return v_conversation;
end;
$$;

create function private.get_my_client_migration_messages(p_before_at timestamptz, p_before_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_conversation public.member_conversations := private.client_migration_conversation();
  v_user_id uuid := auth.uid();
  v_messages jsonb;
  v_has_older boolean;
  v_latest_at timestamptz;
begin
  if (p_before_at is null) <> (p_before_id is null) then
    raise exception 'A complete message cursor is required' using errcode = '22023';
  end if;

  with page as (
    select message.id, message.body, message.created_at, message.sender_user_id = v_user_id as is_mine
    from public.member_messages message
    where message.conversation_id = v_conversation.id and message.deleted_at is null
      and (p_before_at is null or (message.created_at, message.id) < (p_before_at, p_before_id))
    order by message.created_at desc, message.id desc
    limit 51
  ), visible as (
    select page.* from page order by created_at desc, id desc limit 50
  )
  select coalesce(jsonb_agg(to_jsonb(visible) order by visible.created_at, visible.id), '[]'::jsonb),
    (select count(*) > 50 from page), max(visible.created_at)
  into v_messages, v_has_older, v_latest_at
  from visible;

  if p_before_at is null and v_latest_at is not null then
    update public.member_conversation_participants participant
    set last_read_at = v_latest_at
    where participant.conversation_id = v_conversation.id and participant.user_id = v_user_id
      and participant.left_at is null
      and (participant.last_read_at is null or participant.last_read_at < v_latest_at);
  end if;

  return jsonb_build_object('conversation_available', v_conversation.id is not null,
    'messages', v_messages, 'has_older', v_has_older);
end;
$$;

create function private.send_my_client_migration_message(p_request_id uuid, p_body text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_conversation public.member_conversations := private.client_migration_conversation();
  v_user_id uuid := auth.uid();
  v_body text := regexp_replace(p_body, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  v_id uuid;
begin
  if v_conversation.id is null then
    raise exception 'Care team conversation is unavailable' using errcode = '42501';
  end if;
  if p_request_id is null or v_body is null or char_length(v_body) not between 1 and 8000 then
    raise exception 'A request ID and message between 1 and 8000 characters are required' using errcode = '22023';
  end if;

  insert into public.member_messages (id, conversation_id, sender_user_id, sender_contact_id, body, message_type)
  values (p_request_id, v_conversation.id, v_user_id, v_conversation.contact_id, v_body, 'text')
  on conflict (id) do nothing
  returning id into v_id;

  if v_id is null then
    select message.id into v_id
    from public.member_messages message
    where message.id = p_request_id and message.conversation_id = v_conversation.id
      and message.sender_user_id = v_user_id and message.sender_contact_id = v_conversation.contact_id
      and message.body = v_body and message.message_type = 'text' and message.deleted_at is null;

    if v_id is null then
      raise exception 'Message retry identity conflict' using errcode = '23505';
    end if;
  end if;

  return v_id;
end;
$$;

create function public.get_my_client_migration_messages(
  p_before_at timestamptz default null, p_before_id uuid default null
)
returns jsonb
language sql security invoker set search_path = ''
as $$ select private.get_my_client_migration_messages(p_before_at, p_before_id); $$;

create function public.send_my_client_migration_message(p_request_id uuid, p_body text)
returns uuid
language sql security invoker set search_path = ''
as $$ select private.send_my_client_migration_message(p_request_id, p_body); $$;

revoke all on function private.client_migration_conversation(),
  private.get_my_client_migration_messages(timestamptz, uuid),
  private.send_my_client_migration_message(uuid, text),
  public.get_my_client_migration_messages(timestamptz, uuid),
  public.send_my_client_migration_message(uuid, text) from public, anon, authenticated;
grant execute on function private.get_my_client_migration_messages(timestamptz, uuid),
  private.send_my_client_migration_message(uuid, text),
  public.get_my_client_migration_messages(timestamptz, uuid),
  public.send_my_client_migration_message(uuid, text) to authenticated;

-- Browser callers can acknowledge or mute their membership and edit their
-- message content. Contact/thread identity and participation are server-owned.
revoke update on public.member_conversation_participants, public.member_messages
  from public, anon, authenticated;
grant update (last_read_at, muted) on public.member_conversation_participants to authenticated;
grant update (body, edited_at, deleted_at) on public.member_messages to authenticated;
alter policy conversation_participants_self_update on public.member_conversation_participants
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Current browser clients never provision participants. Existing membership
-- triggers and the support service still provision through privileged paths.
revoke insert on public.member_conversation_participants from public, anon, authenticated;

-- Staff with the manage permission still need contact scope when replying
-- outside a conversation in which they are participants.
create policy member_messages_scoped_insert on public.member_messages as restrictive for insert to authenticated
with check (
  exists (
    select 1 from public.member_conversations conversation
    where conversation.id = member_messages.conversation_id and conversation.status = 'active'
      and (
        private.current_user_is_conversation_participant(conversation.id)
        or (
          conversation.contact_id is not null
          and private.staff_has_permission((select auth.uid()), 'messaging.manage')
          and private.staff_can_access_contact((select auth.uid()), conversation.contact_id)
        )
      )
  )
  and (
    (sender_contact_id is null and (select private.active_staff_session()))
    or exists (
      select 1 from public.client_access access
      where access.contact_id = member_messages.sender_contact_id and access.user_id = (select auth.uid())
    )
  )
);

commit;
