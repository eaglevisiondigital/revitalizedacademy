-- Keep member access tied to the existing contact, membership, and assignment.
-- The client lifecycle policy and existing participant/staff policies still apply.
create function private.member_owns_current_coach_conversation(
  conversation_uuid uuid, member_uuid uuid
)
returns boolean
language sql stable security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1
    from public.member_conversations c
    join public.client_access ca
      on ca.contact_id = c.contact_id and ca.membership_id = c.membership_id
    join public.client_memberships cm
      on cm.id = ca.membership_id and cm.primary_contact_id = ca.contact_id
    join public.journey_enrollment_activations a on a.id = cm.activation_id
    join public.member_conversation_participants member_participant
      on member_participant.conversation_id = c.id and member_participant.user_id = ca.user_id
      and member_participant.contact_id = ca.contact_id and member_participant.participant_type = 'member'
      and member_participant.left_at is null
    join public.member_conversation_participants coach_participant
      on coach_participant.conversation_id = c.id and coach_participant.user_id = cm.assigned_coach_id
      and coach_participant.participant_type in ('coach', 'owner', 'admin', 'support') and coach_participant.left_at is null
    where c.id = conversation_uuid and c.conversation_type = 'coach_client' and c.status = 'active'
      and ca.user_id = member_uuid and ca.status = 'active' and not ca.needs_onboarding_claim
      and cm.status = 'active' and a.access_status = 'active'
      and private.enrollment_gates_complete(a)
  );
$$;
revoke all on function private.member_owns_current_coach_conversation(uuid, uuid)
  from public, anon, authenticated, service_role;

create function private.current_member_owns_coach_conversation(conversation_uuid uuid)
returns boolean
language sql stable security definer
set search_path = pg_catalog
as $$
  select private.member_owns_current_coach_conversation(conversation_uuid, (select auth.uid()));
$$;
revoke all on function private.current_member_owns_coach_conversation(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.current_member_owns_coach_conversation(uuid) to authenticated;

-- The client inbox excludes staff-side participation for accounts with both roles.
create view public.my_client_coach_conversations with (security_invoker = true) as
  select conversation_id, conversation_type, title, status, last_message_at,
         last_read_at, unread_count, last_message_preview
  from public.my_conversations
  where conversation_type = 'coach_client'
    and private.current_member_owns_coach_conversation(conversation_id);
revoke all on public.my_client_coach_conversations from public, anon, authenticated, service_role;
grant select on public.my_client_coach_conversations to authenticated;

create function private.staff_has_coach_conversation_scope(
  conversation_uuid uuid, staff_uuid uuid
)
returns boolean
language sql stable security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1
    from public.member_conversations c
    left join public.client_memberships cm on cm.id = c.membership_id and cm.primary_contact_id = c.contact_id
    where c.id = conversation_uuid and c.conversation_type = 'coach_client'
      and exists (
        select 1 from public.staff_access s where s.user_id = staff_uuid and s.status = 'active'
          and (s.role <> 'coach' or s.onboarding_status in ('complete', 'waived'))
      )
      and ((c.status = 'active' and cm.assigned_coach_id = staff_uuid)
        or (private.staff_has_permission(staff_uuid, 'messaging.manage')
          and c.contact_id is not null and private.staff_can_access_contact(staff_uuid, c.contact_id)))
  );
$$;
revoke all on function private.staff_has_coach_conversation_scope(uuid, uuid)
  from public, anon, authenticated, service_role;

create function private.current_user_has_messaging_scope(conversation_uuid uuid)
returns boolean
language sql stable security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1 from public.member_conversations c
    where c.id = conversation_uuid
      and case
        when c.conversation_type <> 'coach_client' then
          private.active_staff_session() or private.current_user_is_conversation_participant(c.id)
        else private.staff_has_coach_conversation_scope(c.id, (select auth.uid()))
          or private.member_owns_current_coach_conversation(c.id, (select auth.uid()))
      end
  );
$$;
revoke all on function private.current_user_has_messaging_scope(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.current_user_has_messaging_scope(uuid) to authenticated;

create policy current_coach_conversation_scope on public.member_conversations
  as restrictive for select to authenticated
  using (private.current_user_has_messaging_scope(id));

create policy current_coach_participant_scope on public.member_conversation_participants
  as restrictive for all to authenticated
  using (private.current_user_has_messaging_scope(conversation_id))
  with check (private.current_user_has_messaging_scope(conversation_id));

create policy current_coach_message_scope on public.member_messages
  as restrictive for all to authenticated
  using (private.current_user_has_messaging_scope(conversation_id))
  with check (private.current_user_has_messaging_scope(conversation_id));

create policy current_coach_message_author on public.member_messages
  as restrictive for insert to authenticated
  with check (
    ((select private.active_staff_session()) and sender_contact_id is null)
    or not exists (
      select 1 from public.member_conversations c
      where c.id = conversation_id and c.conversation_type = 'coach_client'
    )
    or (
      private.current_member_owns_coach_conversation(conversation_id)
      and sender_contact_id in (
        select ca.contact_id from public.client_access ca
        where ca.user_id = (select auth.uid()) and ca.status = 'active' and not ca.needs_onboarding_claim
      )
    )
  );

create policy current_coach_message_attachment_scope on public.member_message_attachments
  as restrictive for all to authenticated
  using (exists (select 1 from public.member_messages m where m.id = message_id));

create policy current_coach_message_file_scope on storage.objects
  as restrictive for all to authenticated
  using (
    case when bucket_id = 'member-message-attachments' then
      private.current_user_has_messaging_scope(
        case when split_part(name, '/', 1) ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
          then split_part(name, '/', 1)::uuid
        end
      )
    else true end
  );

-- The sender's archive/edit fields and participant read/mute fields stay writable.
-- Trusted assignment and support writers keep their existing service/definer access.
revoke update on public.member_conversation_participants, public.member_messages
  from public, anon, authenticated;
grant update (muted, last_read_at) on public.member_conversation_participants to authenticated;
grant update (body, message_type, edited_at, deleted_at, metadata) on public.member_messages to authenticated;

-- TRUNCATE does not run row-level policies.
revoke truncate on public.member_conversations, public.member_conversation_participants,
  public.member_messages, public.member_message_attachments from public, anon, authenticated;

-- Advance the existing participant timestamp only through a displayed message.
-- Keep the one-argument RPC for its existing callers.
create function public.mark_my_conversation_read(p_conversation_id uuid, p_message_id uuid)
returns boolean
language plpgsql security invoker
set search_path = pg_catalog
as $$
declare
  read_through timestamptz;
begin
  if p_message_id is null then
    return exists (
      select 1 from public.member_conversation_participants p
      where p.conversation_id = p_conversation_id and p.user_id = (select auth.uid()) and p.left_at is null
    );
  end if;

  select m.created_at into read_through
  from public.member_messages m
  where m.id = p_message_id and m.conversation_id = p_conversation_id and m.deleted_at is null;
  if not found then
    return false;
  end if;

  update public.member_conversation_participants p
  set last_read_at = greatest(p.last_read_at, read_through)
  where p.conversation_id = p_conversation_id and p.user_id = (select auth.uid()) and p.left_at is null;
  return found;
end;
$$;
revoke all on function public.mark_my_conversation_read(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.mark_my_conversation_read(uuid, uuid) to authenticated;

-- The existing upload handler writes using the service role. Recheck the
-- member sender's assignment at row creation, including after a prior text send.
create function private.guard_coach_message_attachment()
returns trigger
language plpgsql security definer
set search_path = pg_catalog
as $$
begin
  if exists (
    select 1
    from public.member_messages m
    join public.member_conversations c on c.id = m.conversation_id
    join public.member_conversation_participants p
      on p.conversation_id = c.id and p.user_id = m.sender_user_id
    where m.id = new.message_id and c.conversation_type = 'coach_client'
      and not case when p.participant_type = 'member' then
        private.member_owns_current_coach_conversation(c.id, m.sender_user_id)
      else private.staff_has_coach_conversation_scope(c.id, m.sender_user_id) end
  ) then
    raise exception 'Conversation access required' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_coach_message_attachment()
  from public, anon, authenticated, service_role;

create trigger guard_coach_message_attachment
  before insert on public.member_message_attachments
  for each row execute function private.guard_coach_message_attachment();

-- End the removed coach's participant access on an explicit unassignment.
CREATE OR REPLACE FUNCTION private.repair_coach_conversation_participants()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_conversation_id uuid;
  v_member_user uuid;
  v_old_coach uuid;
begin
  if NEW.assigned_coach_id is null then
    if TG_OP = 'UPDATE' and OLD.assigned_coach_id is not null then
      update public.member_conversation_participants p
      set left_at = now()
      from public.member_conversations c
      where c.id = p.conversation_id and c.contact_id = NEW.primary_contact_id
        and c.membership_id = NEW.id and c.conversation_type = 'coach_client' and c.status = 'active'
        and p.user_id = OLD.assigned_coach_id and p.left_at is null;
    end if;
    return NEW;
  end if;

  select user_id into v_member_user
  from public.client_access
  where contact_id=NEW.primary_contact_id
    and status='active'
  limit 1;

  v_conversation_id := private.ensure_coach_client_conversation(
    NEW.primary_contact_id,NEW.id,v_member_user,NEW.assigned_coach_id
  );

  if v_conversation_id is null then
    return NEW;
  end if;

  if TG_OP='UPDATE' and OLD.assigned_coach_id is distinct from NEW.assigned_coach_id and OLD.assigned_coach_id is not null then
    v_old_coach := OLD.assigned_coach_id;

    update public.member_conversation_participants
    set left_at=now()
    where conversation_id=v_conversation_id
      and user_id=v_old_coach
      and left_at is null;
  end if;

  return NEW;
end;
$function$
;

-- Reuse the existing in-app notification and exclude historical coach
-- participants from member-authored coaching notices.
CREATE OR REPLACE FUNCTION private.sync_member_message_metadata()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  p record;
  v_sender_name text;
  v_member_coaching_message boolean;
  v_assigned_coach uuid;
begin
  update public.member_conversations
  set last_message_at=NEW.created_at,updated_at=NEW.created_at
  where id=NEW.conversation_id;

  select coalesce(sa.display_name,c.first_name,'ReVitalized Member')
  into v_sender_name
  from auth.users u
  left join public.staff_access sa on sa.user_id=u.id
  left join public.profiles pr on pr.user_id=u.id
  left join public.contacts c on c.id=pr.contact_id
  where u.id=NEW.sender_user_id;

  select c.conversation_type = 'coach_client' and exists (
    select 1 from public.member_conversation_participants author
    where author.conversation_id = c.id and author.user_id = NEW.sender_user_id
      and author.participant_type = 'member'
  ), cm.assigned_coach_id
  into v_member_coaching_message, v_assigned_coach
  from public.member_conversations c
  left join public.client_memberships cm on cm.id = c.membership_id
  where c.id = NEW.conversation_id;

  for p in
    select *
    from public.member_conversation_participants
    where conversation_id=NEW.conversation_id
      and user_id<>NEW.sender_user_id
      and left_at is null
      and not muted
      and (not v_member_coaching_message or user_id = v_assigned_coach)
  loop
    insert into public.member_notifications(
      user_id,contact_id,notification_type,title,body,link_url,
      source_type,source_id
    )
    values(
      p.user_id,
      p.contact_id,
      'new_message',
      'New message from ' || coalesce(v_sender_name,'ReVitalized Academy'),
      left(NEW.body,240),
      case when p.participant_type='member' then '/member/' else '/portal/' end,
      'member_message',
      NEW.id
    );
  end loop;

  return NEW;
end;
$function$
;
