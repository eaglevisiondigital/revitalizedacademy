-- Dedicated Community lane. This migration is for the authorized preview only.
-- It leaves the existing member conversations, client lifecycle and staff roles intact.
begin;

create table public.rva_community_conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('care', 'peer', 'household', 'group_chat', 'discussion')),
  title text not null check (char_length(btrim(title)) between 1 and 100),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.rva_community_participants (
  conversation_id uuid not null references public.rva_community_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (conversation_id, user_id)
);
create index rva_community_participants_user on public.rva_community_participants(user_id, conversation_id);

create table public.rva_community_direct_pairs (
  conversation_id uuid primary key references public.rva_community_conversations(id) on delete cascade,
  kind text not null check (kind in ('care', 'peer')),
  user_low uuid not null references auth.users(id) on delete cascade,
  user_high uuid not null references auth.users(id) on delete cascade,
  client_id uuid references auth.users(id) on delete cascade,
  care_role text check (care_role in ('staff', 'coach', 'health_advocate')),
  check (user_low < user_high),
  check ((kind = 'peer' and client_id is null and care_role is null)
      or (kind = 'care' and client_id is not null and client_id in (user_low, user_high) and care_role is not null))
);
create unique index rva_community_peer_pair on public.rva_community_direct_pairs(user_low, user_high)
  where kind = 'peer';
create unique index rva_community_care_pair on public.rva_community_direct_pairs(user_low, user_high, care_role)
  where kind = 'care';
create index rva_community_pairs_high on public.rva_community_direct_pairs(user_high);
create index rva_community_pairs_client on public.rva_community_direct_pairs(client_id);

create table public.rva_community_household_spaces (
  conversation_id uuid primary key references public.rva_community_conversations(id) on delete cascade,
  household_id uuid not null unique references public.households(id) on delete cascade
);

create table public.rva_community_groups (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null unique references public.rva_community_conversations(id) on delete cascade,
  manager_id uuid references auth.users(id) on delete set null
);
create index rva_community_groups_manager on public.rva_community_groups(manager_id);

create table public.rva_community_group_memberships (
  group_id uuid not null references public.rva_community_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'active', 'declined', 'left', 'removed')),
  updated_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index rva_community_group_memberships_user
  on public.rva_community_group_memberships(user_id, status, group_id);

create table public.rva_community_peer_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.rva_community_care_advocate_assignments (
  client_id uuid not null references auth.users(id) on delete cascade,
  advocate_id uuid not null references auth.users(id) on delete cascade,
  assigned_by uuid references auth.users(id) on delete set null,
  assigned_at timestamptz not null default now(),
  check (client_id <> advocate_id),
  primary key (client_id, advocate_id)
);
create index rva_community_advocate_assignments_advocate
  on public.rva_community_care_advocate_assignments(advocate_id, client_id);

create table public.rva_community_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.rva_community_conversations(id) on delete cascade,
  sender_id uuid references auth.users(id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  request_id uuid not null,
  sequence bigint generated always as identity,
  created_at timestamptz not null default clock_timestamp(),
  parent_id uuid,
  hidden_at timestamptz,
  unique (conversation_id, sender_id, request_id),
  unique (conversation_id, id),
  foreign key (conversation_id, parent_id)
    references public.rva_community_messages(conversation_id, id) on delete cascade
);
create unique index rva_community_messages_thread_sequence
  on public.rva_community_messages(conversation_id, sequence desc);
create index rva_community_messages_parent on public.rva_community_messages(conversation_id, parent_id);
create index rva_community_messages_sender on public.rva_community_messages(sender_id);

create table public.rva_community_read_receipts (
  conversation_id uuid not null references public.rva_community_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  last_sequence bigint not null,
  primary key (conversation_id, user_id)
);
create index rva_community_read_receipts_user on public.rva_community_read_receipts(user_id);

create table public.rva_community_terms_acceptances (
  user_id uuid not null references auth.users(id) on delete cascade,
  version text not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, version)
);

create table public.rva_community_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (blocker_id <> blocked_id),
  primary key (blocker_id, blocked_id)
);
create index rva_community_blocks_blocked on public.rva_community_blocks(blocked_id, blocker_id);

create table public.rva_community_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users(id) on delete set null,
  message_id uuid not null references public.rva_community_messages(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 1 and 1000),
  created_at timestamptz not null default now(),
  unique (reporter_id, message_id)
);
create index rva_community_reports_message on public.rva_community_reports(message_id);

create table public.rva_community_moderation_queue (
  report_id uuid primary key references public.rva_community_reports(id) on delete cascade,
  status text not null default 'open' check (status in ('open', 'dismissed', 'removed', 'restored')),
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  resolution_note text check (char_length(resolution_note) <= 1000)
);
create index rva_community_moderation_queue_status on public.rva_community_moderation_queue(status, report_id);

-- The live enrollment gate matches the current member lifecycle rather than
-- enabling the new capability for stale profiles or secondary signers alone.
create view private.rva_community_clients as
select ca.user_id, ca.contact_id, ca.membership_id, ca.household_id,
       coalesce(nullif(btrim(concat_ws(' ', c.first_name, left(c.last_name, 1))), ''), 'Community member') as display_name
from public.client_access ca
join public.client_memberships cm on cm.id = ca.membership_id
join public.journey_enrollment_activations a on a.id = cm.activation_id
join public.contacts c on c.id = ca.contact_id
where ca.user_id is not null and ca.status = 'active' and not ca.needs_onboarding_claim
  and cm.status = 'active' and a.access_status = 'active' and private.enrollment_gates_complete(a);
revoke all on private.rva_community_clients from public, anon, authenticated, service_role;

create function private.rva_community_staff_role(p_user_id uuid) returns text
language sql stable security definer set search_path = pg_catalog
as $$
  select s.role from public.staff_access s
  where s.user_id = p_user_id and s.status = 'active'
    and s.role in ('owner', 'admin', 'support', 'coach')
    and (s.role <> 'coach' or s.onboarding_status in ('complete', 'waived'));
$$;

create function private.rva_community_can_moderate(p_user_id uuid) returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select coalesce(private.rva_community_staff_role(p_user_id) in ('owner', 'admin'), false)
    and private.staff_has_permission(p_user_id, 'messaging.manage');
$$;

create function private.rva_community_actor_role(p_user_id uuid) returns text
language sql stable security definer set search_path = pg_catalog
as $$
  select case
    when r = 'coach' then 'coach'
    when r is not null and exists (
      select 1 from public.rva_community_care_advocate_assignments a
      join private.rva_community_clients c on c.user_id = a.client_id
      where a.advocate_id = p_user_id
    ) and private.staff_has_permission(p_user_id, 'messaging.manage') then 'health_advocate'
    when r is not null then 'staff'
    when exists(select 1 from private.rva_community_clients where user_id = p_user_id) then 'client'
  end from private.rva_community_staff_role(p_user_id) as roles(r);
$$;

create function private.rva_community_display_name(p_user_id uuid) returns text
language sql stable security definer set search_path = pg_catalog
as $$
  select coalesce(
    (select nullif(btrim(s.display_name), '') from public.staff_access s where s.user_id = p_user_id
      and private.rva_community_staff_role(p_user_id) is not null),
    (select c.display_name from private.rva_community_clients c where c.user_id = p_user_id),
    'Community member'
  );
$$;

create function private.rva_community_care_role(p_staff_id uuid, p_client_id uuid) returns text
language sql stable security definer set search_path = pg_catalog
as $$
  select case
    when r = 'coach' and private.staff_can_access_contact(p_staff_id, c.contact_id)
      and exists (
        select 1 from public.client_coach_assignments a
        where a.coach_user_id = p_staff_id and a.contact_id = c.contact_id
          and a.membership_id = c.membership_id
          and a.status = 'active' and a.ended_at is null
      ) then 'coach'
    when r in ('owner', 'admin', 'support') and exists (
      select 1 from public.rva_community_care_advocate_assignments a
      where a.advocate_id = p_staff_id and a.client_id = p_client_id
    ) then 'health_advocate'
    when r in ('owner', 'admin', 'support') and private.staff_can_access_contact(p_staff_id, c.contact_id)
      then 'staff'
  end
  from private.rva_community_clients c
  cross join private.rva_community_staff_role(p_staff_id) roles(r)
  where c.user_id = p_client_id and p_client_id <> p_staff_id
    and private.staff_has_permission(p_staff_id, 'messaging.manage');
$$;

create function private.rva_community_household_for(p_user_id uuid) returns uuid
language sql stable security definer set search_path = pg_catalog
as $$
  select c.household_id
  from private.rva_community_clients c
  join public.household_members m on m.household_id = c.household_id and m.contact_id = c.contact_id
  join public.households h on h.id = c.household_id
  where c.user_id = p_user_id and h.status = 'active' and h.household_type in ('couple', 'family')
    and m.status = 'active';
$$;

create function private.rva_community_terms_accepted(p_user_id uuid) returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select exists(select 1 from public.rva_community_terms_acceptances a
    where a.user_id = p_user_id and a.version = '2026-11-30');
$$;

create function private.rva_community_content_allowed(p_body text) returns boolean
language sql immutable set search_path = pg_catalog
as $$
  -- C-5 replaces this with the posting filter. Fail closed until installed.
  select false;
$$;

create function private.rva_community_pair_blocked(p_first uuid, p_second uuid) returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select exists(select 1 from public.rva_community_blocks b
    where (b.blocker_id = p_first and b.blocked_id = p_second)
       or (b.blocker_id = p_second and b.blocked_id = p_first));
$$;

create function private.rva_community_lock_pair(p_first uuid, p_second uuid) returns void
language sql volatile set search_path = pg_catalog
as $$
  select pg_advisory_xact_lock(hashtextextended(least(p_first, p_second)::text || greatest(p_first, p_second)::text, 0));
$$;

create function private.rva_community_peer_enabled(p_user_id uuid) returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select private.rva_community_actor_role(p_user_id) = 'client'
    and private.rva_community_terms_accepted(p_user_id)
    and exists(select 1 from public.rva_community_peer_preferences p where p.user_id = p_user_id and p.enabled);
$$;

create function private.rva_community_can_read_thread(p_conversation_id uuid) returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select coalesce((
    select case c.kind
      when 'care' then exists (
        select 1 from public.rva_community_direct_pairs d
        join public.rva_community_participants p on p.conversation_id = d.conversation_id
        where d.conversation_id = c.id and p.user_id = auth.uid()
          and not private.rva_community_pair_blocked(d.user_low, d.user_high)
          and private.rva_community_care_role(
            case when d.client_id = d.user_low then d.user_high else d.user_low end, d.client_id
          ) = d.care_role
      )
      when 'peer' then exists (
        select 1 from public.rva_community_direct_pairs d
        join public.rva_community_participants p on p.conversation_id = d.conversation_id
        where d.conversation_id = c.id and p.user_id = auth.uid()
          and not private.rva_community_pair_blocked(d.user_low, d.user_high)
          and private.rva_community_peer_enabled(d.user_low) and private.rva_community_peer_enabled(d.user_high)
      )
      when 'household' then exists (
        select 1 from public.rva_community_household_spaces s
        where s.conversation_id = c.id and s.household_id = private.rva_community_household_for(auth.uid())
      )
      else exists (
        select 1 from public.rva_community_groups g
        join public.rva_community_group_memberships m on m.group_id = g.id
        where g.conversation_id = c.id and m.user_id = auth.uid() and m.status = 'active'
          and private.rva_community_actor_role(auth.uid()) is not null
          and private.rva_community_terms_accepted(auth.uid())
      )
    end
    from public.rva_community_conversations c
    where c.id = p_conversation_id and auth.uid() is not null
  ), false);
$$;

create function private.rva_community_visible_content(
  p_sender_id uuid, p_hidden_at timestamptz, p_parent_id uuid
) returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select p_hidden_at is null
    and not private.rva_community_pair_blocked(auth.uid(), p_sender_id)
    and (p_parent_id is null or exists (
      select 1 from public.rva_community_messages root
      where root.id = p_parent_id and root.hidden_at is null
        and not private.rva_community_pair_blocked(auth.uid(), root.sender_id)
    ));
$$;

create function private.rva_community_can_read_message(p_message_id uuid) returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select exists (
    select 1 from public.rva_community_messages m
    where m.id = p_message_id and private.rva_community_can_read_thread(m.conversation_id)
      and private.rva_community_visible_content(m.sender_id, m.hidden_at, m.parent_id)
  );
$$;

create function private.rva_community_is_group_manager(p_group_id uuid) returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select private.rva_community_can_moderate(auth.uid()) and exists (
    select 1 from public.rva_community_groups g
    join public.rva_community_group_memberships m on m.group_id = g.id and m.user_id = g.manager_id
    where g.id = p_group_id and g.manager_id = auth.uid() and m.status = 'active'
      and private.rva_community_terms_accepted(auth.uid())
  );
$$;

create function private.rva_community_is_group_recipient(p_user_id uuid) returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select private.rva_community_can_moderate(auth.uid()) and p_user_id <> auth.uid()
    and not private.rva_community_pair_blocked(auth.uid(), p_user_id)
    and (
      private.rva_community_staff_role(p_user_id) is not null
      or exists (select 1 from private.rva_community_clients c where c.user_id = p_user_id
        and private.staff_can_access_contact(auth.uid(), c.contact_id))
    );
$$;

-- Select-only row policies also cover direct API requests. All changes go
-- through the capability-specific functions below, never a client table write.
do $$
declare t text;
begin
  foreach t in array array[
    'conversations', 'participants', 'direct_pairs', 'household_spaces', 'groups', 'group_memberships',
    'peer_preferences', 'care_advocate_assignments', 'messages', 'read_receipts', 'terms_acceptances',
    'blocks', 'reports', 'moderation_queue'
  ] loop
    execute format('alter table public.%I enable row level security', 'rva_community_' || t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', 'rva_community_' || t);
  end loop;
end;
$$;

revoke all on sequence public.rva_community_messages_sequence_seq from public, anon, authenticated, service_role;

grant select on public.rva_community_conversations, public.rva_community_participants,
  public.rva_community_household_spaces, public.rva_community_groups, public.rva_community_group_memberships,
  public.rva_community_blocks, public.rva_community_terms_acceptances,
  public.rva_community_reports, public.rva_community_moderation_queue to authenticated;
grant select (id, conversation_id, sender_id, body, created_at, parent_id)
  on public.rva_community_messages to authenticated;

create policy rva_community_threads_read on public.rva_community_conversations for select to authenticated
  using (private.rva_community_can_read_thread(id));
create policy rva_community_participants_read on public.rva_community_participants for select to authenticated
  using (user_id = (select auth.uid()) and private.rva_community_can_read_thread(conversation_id));
create policy rva_community_household_read on public.rva_community_household_spaces for select to authenticated
  using (private.rva_community_can_read_thread(conversation_id));
create policy rva_community_groups_read on public.rva_community_groups for select to authenticated
  using (private.rva_community_can_read_thread(conversation_id));
create policy rva_community_messages_read on public.rva_community_messages for select to authenticated
  using (private.rva_community_can_read_message(id));
create policy rva_community_blocks_read on public.rva_community_blocks for select to authenticated
  using (blocker_id = (select auth.uid()));
create policy rva_community_acceptances_read on public.rva_community_terms_acceptances for select to authenticated
  using (user_id = (select auth.uid()));

create function private.rva_community_my_group_membership_visible(p_group_id uuid) returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select auth.uid() is not null and (
    private.rva_community_is_group_manager(p_group_id)
    or exists (
      select 1 from public.rva_community_group_memberships m
      join public.rva_community_groups g on g.id = m.group_id
      where m.group_id = p_group_id and m.user_id = auth.uid() and m.status in ('pending', 'active')
        and private.rva_community_actor_role(auth.uid()) is not null
        and (m.status = 'active' or not private.rva_community_pair_blocked(auth.uid(), g.manager_id))
    )
  );
$$;

create policy rva_community_group_member_read on public.rva_community_group_memberships for select to authenticated
  using (user_id = (select auth.uid()) and private.rva_community_my_group_membership_visible(group_id));

create function private.rva_community_is_moderator() returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select private.rva_community_can_moderate(auth.uid());
$$;

create policy rva_community_reports_read on public.rva_community_reports for select to authenticated
  using (reporter_id = (select auth.uid()) or (select private.rva_community_is_moderator()));
create policy rva_community_queue_read on public.rva_community_moderation_queue for select to authenticated
  using ((select private.rva_community_is_moderator()));

create function private.rva_community_viewer_role() returns text
language sql stable security definer set search_path = pg_catalog
as $$
  select private.rva_community_actor_role(auth.uid());
$$;

create function private.rva_community_care_recipients()
returns table (user_id uuid, display_name text, role text)
language sql stable security definer set search_path = pg_catalog
as $$
  select recipients.user_id, private.rva_community_display_name(recipients.user_id), recipients.role
  from (
    select s.user_id, private.rva_community_care_role(s.user_id, auth.uid()) as role
    from public.staff_access s
    where private.rva_community_viewer_role() = 'client'
    union all
    select c.user_id, 'client'::text
    from private.rva_community_clients c
    where private.rva_community_care_role(auth.uid(), c.user_id) is not null
  ) recipients
  where recipients.role is not null and not private.rva_community_pair_blocked(auth.uid(), recipients.user_id)
  order by 2, 1;
$$;

create function private.rva_community_set_advocate_assignment(
  p_client_id uuid, p_advocate_id uuid, p_enabled boolean
) returns void
language plpgsql security definer set search_path = pg_catalog
as $$
declare v_contact_id uuid;
begin
  if not private.rva_community_is_moderator() or p_enabled is null
    or p_advocate_id is null or p_advocate_id = p_client_id then
    raise exception using errcode = '42501', message = 'This Health Advocate assignment is unavailable.';
  end if;
  select c.contact_id into v_contact_id from private.rva_community_clients c where c.user_id = p_client_id;
  if v_contact_id is null or not private.staff_can_access_contact(auth.uid(), v_contact_id) then
    raise exception using errcode = '42501', message = 'This Health Advocate assignment is unavailable.';
  end if;
  if p_enabled then
    if not coalesce(private.rva_community_staff_role(p_advocate_id) in ('owner', 'admin', 'support'), false)
      or not private.staff_has_permission(p_advocate_id, 'messaging.manage') then
      raise exception using errcode = '42501', message = 'This Health Advocate assignment is unavailable.';
    end if;
    insert into public.rva_community_care_advocate_assignments(client_id, advocate_id, assigned_by)
    values (p_client_id, p_advocate_id, auth.uid()) on conflict (client_id, advocate_id) do nothing;
  else
    delete from public.rva_community_care_advocate_assignments a
    where a.client_id = p_client_id and a.advocate_id = p_advocate_id;
  end if;
end;
$$;

create function private.rva_community_open_pair(p_recipient_id uuid, p_kind text) returns uuid
language plpgsql security definer set search_path = pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_low uuid := least(v_user_id, p_recipient_id);
  v_high uuid := greatest(v_user_id, p_recipient_id);
  v_client_id uuid;
  v_role text;
  v_id uuid;
begin
  if v_user_id is null or p_recipient_id is null or v_user_id = p_recipient_id then
    raise exception using errcode = '42501', message = 'This conversation is unavailable.';
  end if;
  perform private.rva_community_lock_pair(v_user_id, p_recipient_id);
  if private.rva_community_pair_blocked(v_user_id, p_recipient_id) then
    raise exception using errcode = '42501', message = 'This conversation is unavailable.';
  end if;

  if p_kind = 'care' then
    if private.rva_community_viewer_role() = 'client' then
      v_client_id := v_user_id;
      v_role := private.rva_community_care_role(p_recipient_id, v_user_id);
    else
      v_client_id := p_recipient_id;
      v_role := private.rva_community_care_role(v_user_id, p_recipient_id);
    end if;
    if v_role is null then
      raise exception using errcode = '42501', message = 'This conversation is unavailable.';
    end if;
  elsif p_kind = 'peer' then
    if not coalesce(private.rva_community_peer_enabled(v_user_id)
      and private.rva_community_peer_enabled(p_recipient_id), false) then
      raise exception using errcode = '42501', message = 'This conversation is unavailable.';
    end if;
  else
    raise exception 'Invalid conversation type.';
  end if;

  select d.conversation_id into v_id from public.rva_community_direct_pairs d
  where d.kind = p_kind and d.user_low = v_low and d.user_high = v_high
    and d.care_role is not distinct from v_role;
  if v_id is null then
    insert into public.rva_community_conversations(kind, title, created_by)
    values (p_kind, case p_kind when 'care' then 'Care team' else 'Direct message' end, v_user_id)
    returning id into v_id;
    insert into public.rva_community_direct_pairs(conversation_id, kind, user_low, user_high, client_id, care_role)
    values (v_id, p_kind, v_low, v_high, v_client_id, v_role);
    insert into public.rva_community_participants(conversation_id, user_id)
    values (v_id, v_low), (v_id, v_high);
  end if;
  return v_id;
end;
$$;

create function private.rva_community_open_care(p_recipient_id uuid) returns uuid
language sql volatile security definer set search_path = pg_catalog
as $$
  select private.rva_community_open_pair(p_recipient_id, 'care');
$$;

create function private.rva_community_open_peer(p_recipient_id uuid) returns uuid
language sql volatile security definer set search_path = pg_catalog
as $$
  select private.rva_community_open_pair(p_recipient_id, 'peer');
$$;

create function private.rva_community_peer_opt_in() returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select coalesce(private.rva_community_viewer_role() = 'client', false) and exists (
    select 1 from public.rva_community_peer_preferences p where p.user_id = auth.uid() and p.enabled
  );
$$;

create function private.rva_community_set_peer_opt_in(p_enabled boolean) returns boolean
language plpgsql security definer set search_path = pg_catalog
as $$
begin
  if private.rva_community_viewer_role() is distinct from 'client' or p_enabled is null then
    raise exception using errcode = '42501', message = 'Peer messaging is unavailable.';
  end if;
  if p_enabled and not private.rva_community_terms_accepted(auth.uid()) then
    raise exception 'Accept the Community terms before enabling peer messaging.';
  end if;
  insert into public.rva_community_peer_preferences(user_id, enabled)
  values (auth.uid(), p_enabled)
  on conflict (user_id) do update set enabled = excluded.enabled, updated_at = now();
  return p_enabled;
end;
$$;

create function private.rva_community_peer_recipients()
returns table (user_id uuid, display_name text)
language sql stable security definer set search_path = pg_catalog
as $$
  select c.user_id, c.display_name
  from private.rva_community_clients c
  join public.rva_community_peer_preferences p on p.user_id = c.user_id and p.enabled
  where private.rva_community_peer_enabled(auth.uid()) and c.user_id <> auth.uid()
    and private.rva_community_peer_enabled(c.user_id)
    and not private.rva_community_pair_blocked(auth.uid(), c.user_id)
  order by c.display_name, c.user_id;
$$;

create function private.rva_community_open_household() returns uuid
language plpgsql security definer set search_path = pg_catalog
as $$
declare
  v_household_id uuid := private.rva_community_household_for(auth.uid());
  v_id uuid;
begin
  if v_household_id is null then
    raise exception using errcode = '42501', message = 'A family space is unavailable for this account.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_household_id::text, 2));
  if private.rva_community_household_for(auth.uid()) is distinct from v_household_id then
    raise exception using errcode = '42501', message = 'A family space is unavailable for this account.';
  end if;
  select s.conversation_id into v_id from public.rva_community_household_spaces s
  where s.household_id = v_household_id;
  if v_id is null then
    insert into public.rva_community_conversations(kind, title, created_by)
    values ('household', 'Family space', auth.uid()) returning id into v_id;
    insert into public.rva_community_household_spaces(conversation_id, household_id)
    values (v_id, v_household_id);
  end if;
  return v_id;
end;
$$;

create function private.rva_community_thread_candidates()
returns setof uuid
language sql stable security definer set search_path = pg_catalog
as $$
  select p.conversation_id from public.rva_community_participants p where p.user_id = auth.uid()
  union all
  select s.conversation_id from public.rva_community_household_spaces s
  where s.household_id = private.rva_community_household_for(auth.uid())
  union all
  select g.conversation_id from public.rva_community_groups g
  join public.rva_community_group_memberships m on m.group_id = g.id
  where m.user_id = auth.uid() and m.status = 'active';
$$;

create function private.rva_community_list_threads()
returns table (
  id uuid, kind text, title text, unread_count bigint, last_message_at timestamptz, last_message text,
  participant_names text[]
)
language sql stable security definer set search_path = pg_catalog
as $$
  select c.id, c.kind,
    case when c.kind in ('care', 'peer') then coalesce(names.participant_names[1], c.title) else c.title end,
    unread.total, latest.created_at, latest.body, coalesce(names.participant_names, array[]::text[])
  from private.rva_community_thread_candidates() candidates(conversation_id)
  join public.rva_community_conversations c on c.id = candidates.conversation_id
  left join public.rva_community_read_receipts r on r.user_id = auth.uid() and r.conversation_id = c.id
  left join lateral (
    select m.created_at, left(m.body, 180) as body
    from public.rva_community_messages m where m.conversation_id = c.id
      and private.rva_community_visible_content(m.sender_id, m.hidden_at, m.parent_id)
    order by m.sequence desc limit 1
  ) latest on true
  cross join lateral (
    select count(*) as total from public.rva_community_messages m
    where m.conversation_id = c.id and m.sequence > coalesce(r.last_sequence, 0)
      and m.sender_id is distinct from auth.uid()
      and private.rva_community_visible_content(m.sender_id, m.hidden_at, m.parent_id)
  ) unread
  cross join lateral (
    select array_agg(private.rva_community_display_name(p.user_id) order by p.user_id) as participant_names
    from public.rva_community_participants p
    where p.conversation_id = c.id and p.user_id <> auth.uid()
  ) names
  where private.rva_community_can_read_thread(c.id)
  order by coalesce(latest.created_at, c.created_at) desc, c.id;
$$;

create function private.rva_community_list_messages(
  p_conversation_id uuid, p_before_message_id uuid, p_limit integer
) returns table (
  id uuid, conversation_id uuid, sender_id uuid, sender_name text, body text, created_at timestamptz,
  is_mine boolean, parent_id uuid
)
language plpgsql stable security definer set search_path = pg_catalog
as $$
declare v_before bigint;
begin
  if not private.rva_community_can_read_thread(p_conversation_id) then
    raise exception using errcode = '42501', message = 'This conversation is unavailable.';
  end if;
  if p_before_message_id is not null then
    select m.sequence into v_before from public.rva_community_messages m
    where m.id = p_before_message_id and m.conversation_id = p_conversation_id
      and private.rva_community_visible_content(m.sender_id, m.hidden_at, m.parent_id);
    if v_before is null then
      raise exception using errcode = '42501', message = 'This message is unavailable.';
    end if;
  end if;
  return query
    select m.id, m.conversation_id, m.sender_id, private.rva_community_display_name(m.sender_id), m.body,
      m.created_at, m.sender_id is not distinct from auth.uid(), m.parent_id
    from public.rva_community_messages m
    where m.conversation_id = p_conversation_id and (v_before is null or m.sequence < v_before)
      and private.rva_community_visible_content(m.sender_id, m.hidden_at, m.parent_id)
    order by m.sequence desc limit least(greatest(coalesce(p_limit, 50), 1), 100);
end;
$$;

create function private.rva_community_send(
  p_conversation_id uuid, p_body text, p_request_id uuid, p_parent_id uuid
) returns uuid
language plpgsql security definer set search_path = pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_body text := btrim(p_body);
  v_id uuid;
  v_saved_body text;
  v_saved_parent uuid;
  v_kind text;
  v_pair record;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'This conversation is unavailable.';
  end if;
  if p_request_id is null or v_body is null or char_length(v_body) not between 1 and 4000
    or v_body !~ '[^[:space:]]' then
    raise exception using errcode = '22023', message = 'Enter a message between 1 and 4,000 characters.';
  end if;

  if not private.rva_community_can_read_thread(p_conversation_id) then
    raise exception using errcode = '42501', message = 'This conversation is unavailable.';
  end if;
  select d.user_low, d.user_high into v_pair
  from public.rva_community_direct_pairs d where d.conversation_id = p_conversation_id;
  if found then
    perform private.rva_community_lock_pair(v_pair.user_low, v_pair.user_high);
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_conversation_id::text, 1));
  if not private.rva_community_can_read_thread(p_conversation_id) then
    raise exception using errcode = '42501', message = 'This conversation is unavailable.';
  end if;
  if not private.rva_community_terms_accepted(v_user_id) then
    raise exception 'Accept the Community terms before posting.';
  end if;

  select m.id, m.body, m.parent_id into v_id, v_saved_body, v_saved_parent
  from public.rva_community_messages m
  where m.conversation_id = p_conversation_id and m.sender_id = v_user_id and m.request_id = p_request_id;
  if v_id is not null then
    if v_saved_body is distinct from v_body or v_saved_parent is distinct from p_parent_id then
      raise exception using errcode = '22023', message = 'This request has already been used.';
    end if;
    return v_id;
  end if;

  if private.rva_community_content_allowed(v_body) is not true then
    raise exception 'Please revise your message to meet the Community rules.';
  end if;
  if p_parent_id is not null then
    select c.kind into v_kind from public.rva_community_conversations c where c.id = p_conversation_id;
    if v_kind <> 'discussion' or not exists (
      select 1 from public.rva_community_messages m
      where m.id = p_parent_id and m.conversation_id = p_conversation_id and m.parent_id is null
        and private.rva_community_visible_content(m.sender_id, m.hidden_at, m.parent_id)
    ) then
      raise exception using errcode = '42501', message = 'This discussion post is unavailable.';
    end if;
  end if;

  insert into public.rva_community_messages(conversation_id, sender_id, body, request_id, parent_id)
  values (p_conversation_id, v_user_id, v_body, p_request_id, p_parent_id)
  returning id into v_id;
  return v_id;
end;
$$;

create function private.rva_community_mark_read(
  p_conversation_id uuid, p_message_id uuid
) returns void
language plpgsql security definer set search_path = pg_catalog
as $$
declare v_sequence bigint;
begin
  select m.sequence into v_sequence from public.rva_community_messages m
  where m.id = p_message_id and m.conversation_id = p_conversation_id
    and private.rva_community_can_read_message(m.id);
  if v_sequence is null then
    raise exception using errcode = '42501', message = 'This message is unavailable.';
  end if;
  insert into public.rva_community_read_receipts(conversation_id, user_id, last_sequence)
  values (p_conversation_id, auth.uid(), v_sequence)
  on conflict (conversation_id, user_id) do update
    set last_sequence = greatest(rva_community_read_receipts.last_sequence, excluded.last_sequence);
end;
$$;

create function private.rva_community_invite_group_member(p_group_id uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path = pg_catalog
as $$
begin
  if not private.rva_community_is_group_manager(p_group_id) or p_user_id is null then
    raise exception using errcode = '42501', message = 'This group invitation is unavailable.';
  end if;
  perform private.rva_community_lock_pair(auth.uid(), p_user_id);
  if not private.rva_community_is_group_recipient(p_user_id) then
    raise exception using errcode = '42501', message = 'This group invitation is unavailable.';
  end if;
  insert into public.rva_community_group_memberships(group_id, user_id)
  values (p_group_id, p_user_id)
  on conflict (group_id, user_id) do update set status = 'pending', updated_at = now()
  where rva_community_group_memberships.status not in ('pending', 'active');
end;
$$;

create function private.rva_community_create_group(
  p_title text, p_kind text, p_member_ids uuid[]
) returns uuid
language plpgsql security definer set search_path = pg_catalog
as $$
declare
  v_conversation_id uuid;
  v_group_id uuid;
  v_recipient_id uuid;
begin
  if not private.rva_community_is_moderator() or not private.rva_community_terms_accepted(auth.uid()) then
    raise exception using errcode = '42501', message = 'Group creation is unavailable.';
  end if;
  if p_kind is null or p_kind not in ('group_chat', 'discussion')
    or p_title is null or char_length(btrim(p_title)) not between 1 and 100 or p_title !~ '[^[:space:]]'
    or cardinality(p_member_ids) > 50 then
    raise exception using errcode = '22023', message = 'Enter a group name and choose up to 50 invitees.';
  end if;
  if private.rva_community_content_allowed(btrim(p_title)) is not true then
    raise exception 'Please revise your group name to meet the Community rules.';
  end if;
  insert into public.rva_community_conversations(kind, title, created_by)
  values (p_kind, btrim(p_title), auth.uid()) returning id into v_conversation_id;
  insert into public.rva_community_groups(conversation_id, manager_id)
  values (v_conversation_id, auth.uid()) returning id into v_group_id;
  insert into public.rva_community_group_memberships(group_id, user_id, status)
  values (v_group_id, auth.uid(), 'active');
  for v_recipient_id in select distinct u.id from unnest(p_member_ids) u(id) order by u.id loop
    perform private.rva_community_invite_group_member(v_group_id, v_recipient_id);
  end loop;
  return v_conversation_id;
end;
$$;

create function private.rva_community_list_groups()
returns table (
  id uuid, conversation_id uuid, title text, kind text, membership_status text, can_manage boolean
)
language sql stable security definer set search_path = pg_catalog
as $$
  select g.id, c.id, c.title, c.kind, m.status, private.rva_community_is_group_manager(g.id)
  from public.rva_community_group_memberships m
  join public.rva_community_groups g on g.id = m.group_id
  join public.rva_community_conversations c on c.id = g.conversation_id
  where m.user_id = auth.uid() and m.status in ('active', 'pending')
    and private.rva_community_viewer_role() is not null
    and (m.status = 'active' or not private.rva_community_pair_blocked(auth.uid(), g.manager_id))
  order by c.title, g.id;
$$;

create function private.rva_community_group_recipients()
returns table (user_id uuid, display_name text, role text)
language sql stable security definer set search_path = pg_catalog
as $$
  select recipients.user_id, private.rva_community_display_name(recipients.user_id),
    private.rva_community_actor_role(recipients.user_id)
  from (
    select c.user_id from private.rva_community_clients c
    union
    select s.user_id from public.staff_access s
  ) recipients
  where private.rva_community_is_group_recipient(recipients.user_id)
  order by 2, 1;
$$;

create function private.rva_community_update_group_membership(p_group_id uuid, p_action text) returns void
language plpgsql security definer set search_path = pg_catalog
as $$
declare
  v_status text;
  v_new_status text;
  v_manager_id uuid;
begin
  if private.rva_community_viewer_role() is null then
    raise exception using errcode = '42501', message = 'This group invitation is unavailable.';
  end if;
  select m.status, g.manager_id into v_status, v_manager_id
  from public.rva_community_group_memberships m
  join public.rva_community_groups g on g.id = m.group_id
  where m.group_id = p_group_id and m.user_id = auth.uid();
  if p_action = 'accept' and v_status = 'pending' then
    if not private.rva_community_terms_accepted(auth.uid()) then
      raise exception 'Accept the Community terms before joining.';
    end if;
    perform private.rva_community_lock_pair(auth.uid(), v_manager_id);
    if v_manager_id is null or not private.rva_community_can_moderate(v_manager_id)
      or private.rva_community_pair_blocked(auth.uid(), v_manager_id)
      or not exists (
        select 1 from public.rva_community_group_memberships manager
        where manager.group_id = p_group_id and manager.user_id = v_manager_id and manager.status = 'active'
      ) then
      raise exception using errcode = '42501', message = 'This group invitation is unavailable.';
    end if;
    v_new_status := 'active';
  elsif p_action = 'decline' and v_status = 'pending' then
    v_new_status := 'declined';
  elsif p_action = 'leave' and v_status = 'active' then
    v_new_status := 'left';
  else
    raise exception using errcode = '42501', message = 'This group membership change is unavailable.';
  end if;
  update public.rva_community_group_memberships m set status = v_new_status, updated_at = now()
  where m.group_id = p_group_id and m.user_id = auth.uid() and m.status = v_status;
  if not found then
    raise exception using errcode = '42501', message = 'This group membership change is unavailable.';
  end if;
end;
$$;

create function private.rva_community_list_group_members(p_group_id uuid)
returns table (user_id uuid, display_name text, status text)
language sql stable security definer set search_path = pg_catalog
as $$
  select m.user_id, private.rva_community_display_name(m.user_id), m.status
  from public.rva_community_group_memberships m
  where m.group_id = p_group_id and private.rva_community_is_group_manager(m.group_id)
    and not private.rva_community_pair_blocked(auth.uid(), m.user_id)
  order by 2, 1;
$$;

create function private.rva_community_remove_group_member(p_group_id uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path = pg_catalog
as $$
begin
  if not private.rva_community_is_group_manager(p_group_id) or p_user_id is null or p_user_id = auth.uid() then
    raise exception using errcode = '42501', message = 'This group membership change is unavailable.';
  end if;
  update public.rva_community_group_memberships m set status = 'removed', updated_at = now()
  where m.group_id = p_group_id and m.user_id = p_user_id and m.status in ('pending', 'active');
end;
$$;

-- Only these authenticated wrappers are surfaced to PostgREST. The corresponding
-- definer functions live in the existing, unexposed private schema.

create function public.community_viewer_role()
returns text
language sql stable security invoker set search_path = pg_catalog
as $$
  select private.rva_community_viewer_role();
$$;

create function public.community_care_recipients()
returns table (user_id uuid, display_name text, role text)
language sql stable security invoker set search_path = pg_catalog
as $$
  select * from private.rva_community_care_recipients();
$$;

create function public.community_set_advocate_assignment(p_client_id uuid, p_advocate_id uuid, p_enabled boolean)
returns void
language sql volatile security invoker set search_path = pg_catalog
as $$
  select private.rva_community_set_advocate_assignment(p_client_id, p_advocate_id, p_enabled);
$$;

create function public.community_open_care(p_recipient_id uuid)
returns uuid
language sql volatile security invoker set search_path = pg_catalog
as $$
  select private.rva_community_open_care(p_recipient_id);
$$;

create function public.community_open_peer(p_recipient_id uuid)
returns uuid
language sql volatile security invoker set search_path = pg_catalog
as $$
  select private.rva_community_open_peer(p_recipient_id);
$$;

create function public.community_peer_opt_in()
returns boolean
language sql stable security invoker set search_path = pg_catalog
as $$
  select private.rva_community_peer_opt_in();
$$;

create function public.community_set_peer_opt_in(p_enabled boolean)
returns boolean
language sql volatile security invoker set search_path = pg_catalog
as $$
  select private.rva_community_set_peer_opt_in(p_enabled);
$$;

create function public.community_peer_recipients()
returns table (user_id uuid, display_name text)
language sql stable security invoker set search_path = pg_catalog
as $$
  select * from private.rva_community_peer_recipients();
$$;

create function public.community_open_household()
returns uuid
language sql volatile security invoker set search_path = pg_catalog
as $$
  select private.rva_community_open_household();
$$;

create function public.community_list_threads()
returns table (
  id uuid, kind text, title text, unread_count bigint, last_message_at timestamptz, last_message text,
  participant_names text[]
)
language sql stable security invoker set search_path = pg_catalog
as $$
  select * from private.rva_community_list_threads();
$$;

create function public.community_list_messages(p_conversation_id uuid, p_before_message_id uuid default null, p_limit integer default 50)
returns table (
  id uuid, conversation_id uuid, sender_id uuid, sender_name text, body text, created_at timestamptz,
  is_mine boolean, parent_id uuid
)
language sql stable security invoker set search_path = pg_catalog
as $$
  select * from private.rva_community_list_messages(p_conversation_id, p_before_message_id, p_limit);
$$;

create function public.community_send(p_conversation_id uuid, p_body text, p_request_id uuid, p_parent_id uuid default null)
returns uuid
language sql volatile security invoker set search_path = pg_catalog
as $$
  select private.rva_community_send(p_conversation_id, p_body, p_request_id, p_parent_id);
$$;

create function public.community_mark_read(p_conversation_id uuid, p_message_id uuid)
returns void
language sql volatile security invoker set search_path = pg_catalog
as $$
  select private.rva_community_mark_read(p_conversation_id, p_message_id);
$$;

create function public.community_invite_group_member(p_group_id uuid, p_user_id uuid)
returns void
language sql volatile security invoker set search_path = pg_catalog
as $$
  select private.rva_community_invite_group_member(p_group_id, p_user_id);
$$;

create function public.community_create_group(p_title text, p_kind text, p_member_ids uuid[])
returns uuid
language sql volatile security invoker set search_path = pg_catalog
as $$
  select private.rva_community_create_group(p_title, p_kind, p_member_ids);
$$;

create function public.community_list_groups()
returns table (
  id uuid, conversation_id uuid, title text, kind text, membership_status text, can_manage boolean
)
language sql stable security invoker set search_path = pg_catalog
as $$
  select * from private.rva_community_list_groups();
$$;

create function public.community_group_recipients()
returns table (user_id uuid, display_name text, role text)
language sql stable security invoker set search_path = pg_catalog
as $$
  select * from private.rva_community_group_recipients();
$$;

create function public.community_update_group_membership(p_group_id uuid, p_action text)
returns void
language sql volatile security invoker set search_path = pg_catalog
as $$
  select private.rva_community_update_group_membership(p_group_id, p_action);
$$;

create function public.community_list_group_members(p_group_id uuid)
returns table (user_id uuid, display_name text, status text)
language sql stable security invoker set search_path = pg_catalog
as $$
  select * from private.rva_community_list_group_members(p_group_id);
$$;

create function public.community_remove_group_member(p_group_id uuid, p_user_id uuid)
returns void
language sql volatile security invoker set search_path = pg_catalog
as $$
  select private.rva_community_remove_group_member(p_group_id, p_user_id);
$$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and starts_with(p.proname, 'rva_community_')
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end;
$$;

revoke all on function public.community_viewer_role() from public, anon, authenticated, service_role;
grant execute on function public.community_viewer_role() to authenticated;

revoke all on function public.community_care_recipients() from public, anon, authenticated, service_role;
grant execute on function public.community_care_recipients() to authenticated;

revoke all on function public.community_set_advocate_assignment(uuid, uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.community_set_advocate_assignment(uuid, uuid, boolean) to authenticated;

revoke all on function public.community_open_care(uuid) from public, anon, authenticated, service_role;
grant execute on function public.community_open_care(uuid) to authenticated;

revoke all on function public.community_open_peer(uuid) from public, anon, authenticated, service_role;
grant execute on function public.community_open_peer(uuid) to authenticated;

revoke all on function public.community_peer_opt_in() from public, anon, authenticated, service_role;
grant execute on function public.community_peer_opt_in() to authenticated;

revoke all on function public.community_set_peer_opt_in(boolean) from public, anon, authenticated, service_role;
grant execute on function public.community_set_peer_opt_in(boolean) to authenticated;

revoke all on function public.community_peer_recipients() from public, anon, authenticated, service_role;
grant execute on function public.community_peer_recipients() to authenticated;

revoke all on function public.community_open_household() from public, anon, authenticated, service_role;
grant execute on function public.community_open_household() to authenticated;

revoke all on function public.community_list_threads() from public, anon, authenticated, service_role;
grant execute on function public.community_list_threads() to authenticated;

revoke all on function public.community_list_messages(uuid, uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.community_list_messages(uuid, uuid, integer) to authenticated;

revoke all on function public.community_send(uuid, text, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.community_send(uuid, text, uuid, uuid) to authenticated;

revoke all on function public.community_mark_read(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.community_mark_read(uuid, uuid) to authenticated;

revoke all on function public.community_invite_group_member(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.community_invite_group_member(uuid, uuid) to authenticated;

revoke all on function public.community_create_group(text, text, uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.community_create_group(text, text, uuid[]) to authenticated;

revoke all on function public.community_list_groups() from public, anon, authenticated, service_role;
grant execute on function public.community_list_groups() to authenticated;

revoke all on function public.community_group_recipients() from public, anon, authenticated, service_role;
grant execute on function public.community_group_recipients() to authenticated;

revoke all on function public.community_update_group_membership(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.community_update_group_membership(uuid, text) to authenticated;

revoke all on function public.community_list_group_members(uuid) from public, anon, authenticated, service_role;
grant execute on function public.community_list_group_members(uuid) to authenticated;

revoke all on function public.community_remove_group_member(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.community_remove_group_member(uuid, uuid) to authenticated;

grant execute on function
  private.rva_community_can_read_thread(uuid),
  private.rva_community_can_read_message(uuid),
  private.rva_community_my_group_membership_visible(uuid),
  private.rva_community_is_moderator(),
  private.rva_community_viewer_role(),
  private.rva_community_care_recipients(),
  private.rva_community_set_advocate_assignment(uuid, uuid, boolean),
  private.rva_community_open_care(uuid),
  private.rva_community_open_peer(uuid),
  private.rva_community_peer_opt_in(),
  private.rva_community_set_peer_opt_in(boolean),
  private.rva_community_peer_recipients(),
  private.rva_community_open_household(),
  private.rva_community_list_threads(),
  private.rva_community_list_messages(uuid, uuid, integer),
  private.rva_community_send(uuid, text, uuid, uuid),
  private.rva_community_mark_read(uuid, uuid),
  private.rva_community_invite_group_member(uuid, uuid),
  private.rva_community_create_group(text, text, uuid[]),
  private.rva_community_list_groups(),
  private.rva_community_group_recipients(),
  private.rva_community_update_group_membership(uuid, text),
  private.rva_community_list_group_members(uuid),
  private.rva_community_remove_group_member(uuid, uuid)
to authenticated;

commit;
