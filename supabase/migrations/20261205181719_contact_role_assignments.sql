begin;

-- A current row can have a null assignee. That records an explicit clear and
-- prevents an older Office owner or membership coach from resurfacing.
create table private.contact_assignment_history (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.contacts(id) on delete cascade,
  role text not null check (role in ('advocate', 'coach')),
  assignee_id uuid references auth.users(id) on delete set null,
  previous_assignee_id uuid references auth.users(id) on delete set null,
  assigned_by uuid references auth.users(id) on delete set null,
  assigned_at timestamptz not null default clock_timestamp(),
  ended_at timestamptz
);

create unique index contact_assignment_current_idx
  on private.contact_assignment_history (contact_id, role) where ended_at is null;
create index contact_assignment_assignee_idx
  on private.contact_assignment_history (assignee_id, role, contact_id) where ended_at is null;

alter table private.contact_assignment_history enable row level security;
revoke all on private.contact_assignment_history from public, anon, authenticated, service_role;

-- Once the explicit Coach slot takes over, the prior primary assignment
-- cannot continue granting staff scope. Preserve all independent scope
-- sources, including work ownership, secondary coaches and open tasks.
create or replace function private.staff_can_access_contact(p_user_id uuid, p_contact_id uuid)
returns boolean
language sql stable security definer
set search_path = pg_catalog, public, private
as $$
  select exists (
    select 1 from public.staff_access s
    where s.user_id = p_user_id and s.status = 'active'
      and private.staff_has_permission(p_user_id, 'crm.view')
      and (
        s.contact_scope = 'all'
        or (
          s.contact_scope = 'assigned'
          and (
            exists (
              select 1 from public.contacts c where c.id = p_contact_id and c.assigned_to = p_user_id
            )
            or exists (
              select 1 from public.client_coach_assignments a
              where a.contact_id = p_contact_id and a.coach_user_id = p_user_id and a.status = 'active'
                and (a.role <> 'primary' or not exists (
                  select 1 from private.contact_assignment_history h
                  where h.contact_id = p_contact_id and h.role = 'coach' and h.ended_at is null
                ))
            )
            or exists (
              select 1 from public.follow_up_tasks t
              where t.contact_id = p_contact_id and t.assigned_to = p_user_id and t.status = 'open'
            )
          )
        )
      )
  );
$$;

alter table public.notification_delivery_jobs add column contact_assignment_id uuid
  references private.contact_assignment_history(id) on delete cascade;
create unique index contact_assignment_delivery_idx
  on public.notification_delivery_jobs (contact_assignment_id) where contact_assignment_id is not null;

-- Legacy staff notification policies allow broad reads. Assignment notices
-- name a contact, so only the recipient and the server dispatcher may see them.
create policy contact_assignment_notification_recipient on public.member_notifications
  as restrictive for select to authenticated
  using (source_type is distinct from 'contact_role_assignment' or user_id = (select auth.uid()));
create policy contact_assignment_delivery_private on public.notification_delivery_jobs
  as restrictive for select to authenticated
  using (contact_assignment_id is null);

-- The Office's deployed schema predates the recovered local baseline. Keep
-- ownership links on clear (notes and tasks reference them ON DELETE CASCADE).
do $$
begin
  if to_regclass('private.affiliate_lead_owners') is not null then
    execute 'alter table private.affiliate_lead_owners alter column affiliate_user_id drop not null';
  end if;
end;
$$;

create function private.contact_assignment_role(p_user_id uuid, p_role text)
returns boolean
language plpgsql stable
set search_path = ''
as $$
declare
  allowed boolean;
begin
  if not exists (
    select 1 from auth.users u where u.id = p_user_id
      and u.email_confirmed_at is not null and u.deleted_at is null and not u.is_anonymous
      and (u.banned_until is null or u.banned_until <= now())
  ) then
    return false;
  end if;

  if p_role = 'advocate' and to_regprocedure('private.affiliate_current_authority(uuid)') is not null then
    execute 'select private.affiliate_current_authority($1)' into allowed using p_user_id;
    return coalesce(allowed, false);
  end if;

  if p_role = 'coach' then
    return exists (
      select 1 from public.staff_access s
      where s.user_id = p_user_id and s.status = 'active'
        and s.onboarding_status in ('complete', 'waived')
        and private.staff_has_permission(s.user_id, 'coaching.view')
        and (
          exists (
            select 1 from public.profiles p
            join public.contact_tags t on t.contact_id = p.contact_id and t.tag = 'coach'
            where p.user_id = s.user_id
          )
          or (
            s.role = 'coach'
            -- The Advocate-only invitation uses a technical coach record for
            -- NDA signing. A Coach tag grants this role independently.
            and coalesce((
              select i.metadata->>'access_mode' from public.staff_invitations i
              where i.auth_user_id = s.user_id and i.status in ('invited', 'accepted')
              order by i.created_at desc, i.id desc limit 1
            ), '') <> 'advocate'
          )
        )
    );
  end if;

  return false;
end;
$$;

create function private.contact_assignment_label(p_user_id uuid, p_role text)
returns text
language sql stable
set search_path = ''
as $$
  select coalesce(
    case when p_role = 'advocate' then (
      select nullif(btrim(r.display_name), '') from public.referral_profiles r
      where r.user_id = p_user_id and r.status = 'active'
      order by r.created_at desc, r.id limit 1
    ) end,
    (select nullif(btrim(s.display_name), '') from public.staff_access s where s.user_id = p_user_id),
    case when p_role = 'advocate' then 'Health Advocate' else 'Coach' end
  );
$$;

create function private.contact_assignment_legacy_advocate(p_contact_id uuid)
returns jsonb
language plpgsql stable
set search_path = ''
as $$
declare
  result jsonb;
  assigned_by uuid;
  next_follow_up timestamptz;
begin
  if to_regclass('private.affiliate_lead_owners') is null then
    return null;
  end if;
  execute $query$
    select jsonb_build_object(
      'assignee_id', o.affiliate_user_id,
      'display_name', private.contact_assignment_label(o.affiliate_user_id, 'advocate'),
      'assigned_at', o.acquired_at,
      'source_surface', o.source_surface,
      'revision', o.revision
    )
    from private.affiliate_lead_owners o
    where o.contact_id = $1
  $query$ into result using p_contact_id;
  if result is null then
    return null;
  end if;
  if result->>'assignee_id' is not null and to_regclass('private.affiliate_manual_assignment_history') is not null then
    execute $query$
      select h.assigned_by from private.affiliate_manual_assignment_history h
      where h.contact_id = $1 and h.affiliate_user_id = $2
      order by h.assigned_at desc limit 1
    $query$ into assigned_by using p_contact_id, (result->>'assignee_id')::uuid;
  end if;
  if result->>'assignee_id' is not null and to_regclass('private.affiliate_task_links') is not null then
    execute $query$
      select min(t.due_at)
      from private.affiliate_task_links l
      join public.follow_up_tasks t on t.id = l.task_id and t.contact_id = l.contact_id
      where l.contact_id = $1 and l.created_by = $2 and t.created_by = $2
        and t.assigned_to = $2 and t.status = 'open'
    $query$ into next_follow_up using p_contact_id, (result->>'assignee_id')::uuid;
    result := result || jsonb_build_object('next_follow_up_at', next_follow_up);
  end if;
  return result || jsonb_build_object('assigned_by', assigned_by);
end;
$$;

create function private.current_contact_assignment(p_contact_id uuid, p_role text)
returns jsonb
language plpgsql stable
set search_path = ''
as $$
declare
  slot private.contact_assignment_history;
  result jsonb;
begin
  select * into slot from private.contact_assignment_history h
  where h.contact_id = p_contact_id and h.role = p_role and h.ended_at is null;
  if found then
    if slot.assignee_id is null then
      return null;
    end if;
    return jsonb_build_object(
      'assignee_id', slot.assignee_id, 'display_name', private.contact_assignment_label(slot.assignee_id, p_role),
      'assigned_at', slot.assigned_at, 'assigned_by', slot.assigned_by
    );
  end if;

  if p_role = 'advocate' then
    result := private.contact_assignment_legacy_advocate(p_contact_id);
    if result->>'assignee_id' is null then
      return null;
    end if;
    return result - array['source_surface', 'revision', 'next_follow_up_at'];
  end if;

  select jsonb_build_object(
    'assignee_id', a.coach_user_id, 'display_name', private.contact_assignment_label(a.coach_user_id, 'coach'),
    'assigned_at', a.assigned_at, 'assigned_by', a.assigned_by
  ) into result
  from public.client_coach_assignments a
  where a.contact_id = p_contact_id and a.role = 'primary' and a.status = 'active';

  return result;
end;
$$;

create function private.contact_assignment_options(p_role text)
returns jsonb
language plpgsql stable
set search_path = ''
as $$
declare
  result jsonb;
begin
  if p_role = 'advocate' then
    if to_regclass('private.affiliate_memberships') is null then
      return '[]'::jsonb;
    end if;
    execute $query$
      select coalesce(jsonb_agg(jsonb_build_object('assignee_id', opt.user_id, 'display_name', opt.name)
        order by opt.name, opt.user_id), '[]'::jsonb)
      from (
        select m.user_id, private.contact_assignment_label(m.user_id, 'advocate') as name
        from private.affiliate_memberships m
        where private.contact_assignment_role(m.user_id, 'advocate')
      ) opt
    $query$ into result;
    return result;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('assignee_id', opt.user_id, 'display_name', opt.name)
    order by opt.name, opt.user_id), '[]'::jsonb) into result
  from (
    select s.user_id, private.contact_assignment_label(s.user_id, 'coach') as name
    from public.staff_access s where private.contact_assignment_role(s.user_id, 'coach')
  ) opt;
  return result;
end;
$$;

create function private.require_contact_assignment_role(p_role text)
returns uuid
language plpgsql stable
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if not private.contact_assignment_role(actor, p_role) then
    raise exception 'Assignment access unavailable' using errcode = '42501';
  end if;
  if p_role = 'advocate' then
    if to_regprocedure('private.affiliate_require_subject()') is null then
      raise exception 'Assignment access unavailable' using errcode = '42501';
    end if;
    execute 'select private.affiliate_require_subject()' into actor;
  end if;
  return actor;
end;
$$;

create function public.staff_contact_assignments(p_contact_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  staff_scope boolean;
  can_manage boolean;
  advocate jsonb;
  coach jsonb;
  retryable_notices jsonb;
begin
  if actor is null or not exists (
    select 1 from public.contacts c where c.id = p_contact_id and c.record_kind = 'crm'
  ) then
    raise exception 'Assignment access unavailable' using errcode = '42501';
  end if;

  staff_scope := private.active_staff_session() and private.staff_can_access_contact(actor, p_contact_id);
  advocate := private.current_contact_assignment(p_contact_id, 'advocate');
  coach := private.current_contact_assignment(p_contact_id, 'coach');
  if not staff_scope and not (
    actor is not distinct from (coach->>'assignee_id')::uuid and private.contact_assignment_role(actor, 'coach')
  ) then
    if actor = (advocate->>'assignee_id')::uuid then
      perform private.require_contact_assignment_role('advocate');
    else
      raise exception 'Assignment access unavailable' using errcode = '42501';
    end if;
  end if;

  can_manage := staff_scope and private.staff_has_permission(actor, 'crm.manage');
  if can_manage then
    select jsonb_object_agg(h.role, h.id) into retryable_notices
    from private.contact_assignment_history h
    join public.notification_delivery_jobs j on j.contact_assignment_id = h.id and j.user_id = h.assignee_id
    join auth.users u on u.id = j.user_id and lower(btrim(u.email)) = lower(btrim(j.recipient))
    where h.contact_id = p_contact_id and h.assigned_by = actor and h.ended_at is null
      and j.status in ('queued', 'failed', 'blocked', 'processing') and j.channel = 'email' and j.provider = 'resend'
      and private.contact_assignment_role(h.assignee_id, h.role)
      and (j.attempt_count = 0 or j.created_at > now() - interval '23 hours');
    if retryable_notices ? 'advocate' then
      advocate := advocate || jsonb_build_object('notice_assignment_id', retryable_notices->'advocate');
    end if;
    if retryable_notices ? 'coach' then
      coach := coach || jsonb_build_object('notice_assignment_id', retryable_notices->'coach');
    end if;
  end if;

  return jsonb_build_object(
    'can_manage', can_manage,
    'advocate', case when staff_scope then advocate else advocate - 'assigned_by' end,
    'coach', case when staff_scope then coach else coach - 'assigned_by' end,
    'advocate_options', case when can_manage then private.contact_assignment_options('advocate') else '[]'::jsonb end,
    'coach_options', case when can_manage then private.contact_assignment_options('coach') else '[]'::jsonb end
  );
end;
$$;

create function public.staff_set_contact_assignment(
  p_contact_id uuid, p_role text, p_assignee_id uuid, p_expected_assignee_id uuid
)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  contact public.contacts;
  old_assignee uuid;
  change_id uuid;
  changed_at timestamptz;
  notice_id uuid;
  notice_title text;
  notice_body text;
  workspace text;
  recipient text;
begin
  if p_role is null or p_role not in ('advocate', 'coach') then
    raise exception 'Choose Health Advocate or Coach' using errcode = '22023';
  end if;
  if actor is null or not private.active_staff_session()
    or not private.staff_has_permission(actor, 'crm.manage')
    or not private.staff_can_access_contact(actor, p_contact_id)
  then
    raise exception 'Assignment access unavailable' using errcode = '42501';
  end if;

  -- Use the existing Office lock for the Advocate slot, including legacy
  -- writes to its owner table. The Coach slot can change independently.
  perform pg_advisory_xact_lock(hashtextextended(
    (case when p_role = 'advocate' then 'affiliate-owner:' else 'rva-coach-assignment:' end) || p_contact_id::text, 0
  ));
  select * into contact from public.contacts c where c.id = p_contact_id and c.record_kind = 'crm' for share;
  if not found or not private.staff_can_access_contact(actor, p_contact_id) then
    raise exception 'Assignment access unavailable' using errcode = '42501';
  end if;

  old_assignee := (private.current_contact_assignment(p_contact_id, p_role)->>'assignee_id')::uuid;
  if old_assignee is not distinct from p_assignee_id then
    select h.id into change_id from private.contact_assignment_history h
    where h.contact_id = p_contact_id and h.role = p_role and h.ended_at is null
      and h.assigned_by = actor and h.assignee_id = p_assignee_id;
    return public.staff_contact_assignments(p_contact_id) || jsonb_build_object('notice_assignment_id', change_id);
  end if;
  if old_assignee is distinct from p_expected_assignee_id then
    raise exception 'Assignment changed. Reload the record and try again.' using errcode = '40001';
  end if;
  if p_assignee_id is not null and not private.contact_assignment_role(p_assignee_id, p_role) then
    raise exception 'The selected person is unavailable for this role' using errcode = '22023';
  end if;

  changed_at := clock_timestamp();

  -- Give an assignment-only recipient the limited reads below. A previous
  -- Office owner loses the old independently editable surface on transfer.
  if p_role = 'advocate' and to_regclass('private.affiliate_lead_owners') is not null then
    execute 'update private.affiliate_lead_owners set affiliate_user_id = null, revision = revision + 1
      where contact_id = $1 and affiliate_user_id is not null' using p_contact_id;
  end if;

  -- Retain a pending notice receipt but remove the obsolete contact name.
  update public.notification_delivery_jobs j
  set status = 'cancelled', body = 'This assignment changed before delivery.', updated_at = changed_at
  from private.contact_assignment_history h
  where j.contact_assignment_id = h.id and h.contact_id = p_contact_id and h.role = p_role and h.ended_at is null
    and j.status in ('queued', 'failed', 'blocked');

  update private.contact_assignment_history h set ended_at = changed_at
  where h.contact_id = p_contact_id and h.role = p_role and h.ended_at is null;
  insert into private.contact_assignment_history(contact_id, role, assignee_id, previous_assignee_id, assigned_by, assigned_at)
  values (p_contact_id, p_role, p_assignee_id, old_assignee, actor, changed_at) returning id into change_id;

  if p_assignee_id is not null then
    notice_title := case when p_role = 'advocate' then 'New Health Advocate contact assignment' else 'New Coach contact assignment' end;
    workspace := case when p_role = 'advocate' then '/portal/?workspace=affiliate' else '/portal/#my-clients' end;
    notice_body := 'You have been assigned ' ||
      coalesce(nullif(btrim(concat_ws(' ', contact.first_name, contact.last_name)), ''), 'an unnamed contact') || '. ' ||
      'Sign in to your ' || (case when p_role = 'advocate' then 'Health Advocate Office' else 'Coaching workspace' end) ||
      ' to view the record.';
    select nullif(btrim(u.email), '') into recipient from auth.users u where u.id = p_assignee_id;
    insert into public.member_notifications(user_id, notification_type, title, body, link_url, source_type, source_id)
    values (p_assignee_id, 'contact_role_assigned', notice_title, notice_body, workspace, 'contact_role_assignment', change_id)
    returning id into notice_id;
    insert into public.notification_delivery_jobs(
      notification_id, user_id, channel, provider, recipient, subject, body, status, block_reason, contact_assignment_id
    ) values (
      notice_id, p_assignee_id, 'email', 'resend', recipient, notice_title, notice_body,
      case when recipient is null then 'blocked' else 'queued' end,
      case when recipient is null then 'missing_email_address' end, change_id
    );
  end if;

  if private.staff_can_access_contact(actor, p_contact_id) then
    return public.staff_contact_assignments(p_contact_id) || jsonb_build_object(
      'notice_assignment_id', case when p_assignee_id is not null then change_id end
    );
  end if;

  -- A scoped staff member may hand off the contact that gave them scope.
  -- Return the completed state without restoring scope or picker access.
  return jsonb_build_object(
    'can_manage', false,
    'advocate', private.current_contact_assignment(p_contact_id, 'advocate') - 'assigned_by',
    'coach', private.current_contact_assignment(p_contact_id, 'coach') - 'assigned_by',
    'advocate_options', '[]'::jsonb,
    'coach_options', '[]'::jsonb,
    'notice_assignment_id', case when p_assignee_id is not null then change_id end
  );
end;
$$;

create function public.claim_contact_assignment_notice(p_actor uuid, p_assignment_id uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  assignment private.contact_assignment_history;
  job public.notification_delivery_jobs;
  claimed_at timestamptz;
begin
  select * into assignment from private.contact_assignment_history h
  where h.id = p_assignment_id and h.assigned_by = p_actor and h.ended_at is null;
  if not found or not exists (
    select 1 from public.staff_access s where s.user_id = p_actor and s.status = 'active'
      and (s.role <> 'coach' or s.onboarding_status in ('complete', 'waived'))
      and private.staff_has_permission(s.user_id, 'crm.manage')
  ) then
    return jsonb_build_object('status', 'unavailable');
  end if;

  -- Serialize with reassignment. Neither contact scope nor a client-supplied
  -- recipient is needed after a staff member hands off their last record.
  perform pg_advisory_xact_lock(hashtextextended(
    (case when assignment.role = 'advocate' then 'affiliate-owner:' else 'rva-coach-assignment:' end)
      || assignment.contact_id::text, 0
  ));
  select * into assignment from private.contact_assignment_history h
  where h.id = p_assignment_id and h.ended_at is null and h.assignee_id is not null;
  if not found or not private.contact_assignment_role(assignment.assignee_id, assignment.role) then
    return jsonb_build_object('status', 'unavailable');
  end if;

  select * into job from public.notification_delivery_jobs j
  where j.contact_assignment_id = p_assignment_id and j.user_id = assignment.assignee_id
    and j.channel = 'email' and j.provider = 'resend' and j.recipient is not null
  for update;
  if not found or job.status = 'cancelled' then
    return jsonb_build_object('status', 'unavailable');
  end if;
  if job.status = 'sent' then
    return jsonb_build_object('status', 'sent');
  end if;
  if not exists (
    select 1 from auth.users u where u.id = assignment.assignee_id and lower(btrim(u.email)) = lower(btrim(job.recipient))
  ) then
    return jsonb_build_object('status', 'unavailable');
  end if;

  claimed_at := clock_timestamp();
  if job.scheduled_for > claimed_at or (job.status = 'processing' and job.last_attempt_at > claimed_at - interval '5 minutes') then
    return jsonb_build_object('status', 'processing');
  end if;
  -- Resend's idempotency key is stable for the job. Leave older uncertain
  -- attempts for review once the provider's deduplication window can expire.
  if job.attempt_count > 0 and job.created_at <= claimed_at - interval '23 hours' then
    return jsonb_build_object('status', 'unavailable');
  end if;

  update public.notification_delivery_jobs j set status = 'processing', attempt_count = j.attempt_count + 1,
    last_attempt_at = claimed_at, updated_at = claimed_at, error_message = null, block_reason = null
  where j.id = job.id returning * into job;
  return jsonb_build_object('status', 'send', 'job', jsonb_build_object(
    'id', job.id, 'recipient', job.recipient, 'subject', job.subject, 'body', job.body, 'attempt_count', job.attempt_count
  ));
end;
$$;

create function public.finish_contact_assignment_notice(
  p_job_id uuid, p_attempt_count integer, p_status text, p_provider_message_id text, p_error text
)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_status is null or p_status not in ('sent', 'blocked', 'failed')
    or (p_status = 'sent' and nullif(btrim(p_provider_message_id), '') is null)
  then
    raise exception 'Invalid assignment notice result' using errcode = '22023';
  end if;

  update public.notification_delivery_jobs j set status = p_status,
    provider_message_id = case when p_status = 'sent' then p_provider_message_id end,
    sent_at = case when p_status = 'sent' then clock_timestamp() end,
    error_message = case when p_status = 'failed' then left(p_error, 2000) end,
    block_reason = case when p_status = 'blocked' then left(p_error, 2000) end,
    updated_at = clock_timestamp()
  where j.id = p_job_id and j.contact_assignment_id is not null
    and j.status = 'processing' and j.attempt_count = p_attempt_count;
  return jsonb_build_object('status', case when found then p_status else 'unavailable' end);
end;
$$;

create function private.contact_assignment_legacy_advocate_ids(p_user_id uuid)
returns table(contact_id uuid)
language plpgsql stable
set search_path = ''
as $$
begin
  if to_regclass('private.affiliate_lead_owners') is not null then
    return query execute 'select o.contact_id from private.affiliate_lead_owners o
      where o.affiliate_user_id = $1' using p_user_id;
  end if;
end;
$$;

create function public.my_contact_assignments(
  p_role text, p_contact_id uuid default null, p_before_at timestamptz default null, p_before_id uuid default null
)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  actor uuid;
  result jsonb;
begin
  if p_role is null or p_role not in ('advocate', 'coach')
    or (p_before_at is null) <> (p_before_id is null)
    or (p_before_at is not null and (not isfinite(p_before_at) or p_contact_id is not null))
  then
    raise exception 'Invalid assignment request' using errcode = '22023';
  end if;
  actor := private.require_contact_assignment_role(p_role);

  with legacy_ids as (
    select a.contact_id
    from public.client_coach_assignments a
    where p_role = 'coach' and a.coach_user_id = actor and a.role = 'primary' and a.status = 'active'
    union all
    select a.contact_id
    from private.contact_assignment_legacy_advocate_ids(case when p_role = 'advocate' then actor end) a
    where p_role = 'advocate'
  ), owned as (
    select h.contact_id
    from private.contact_assignment_history h
    where h.assignee_id = actor and h.role = p_role and h.ended_at is null
    union all
    select l.contact_id
    from legacy_ids l
    where not exists (
      select 1 from private.contact_assignment_history h
      where h.contact_id = l.contact_id and h.role = p_role and h.ended_at is null
    )
  ), page as (
    select c.*
    from owned o
    join public.contacts c on c.id = o.contact_id and c.record_kind = 'crm'
    where (p_contact_id is null or c.id = p_contact_id)
      and (p_before_at is null or (c.created_at, c.id) < (p_before_at, p_before_id))
    order by c.created_at desc, c.id desc
    limit 31
  ), numbered as (
    select p.*, row_number() over (order by p.created_at desc, p.id desc) as position from page p
  ), projected as (
    select c.position, c.created_at, c.id, jsonb_build_object(
      'id', c.id, 'first_name', c.first_name, 'last_name', c.last_name, 'email', c.email, 'phone', c.phone,
      'lifecycle_stage', c.lifecycle_stage, 'follow_up_status', c.follow_up_status,
      'next_follow_up_at', case when p_role = 'advocate' and (legacy.owner->>'assignee_id')::uuid = actor
        then (legacy.owner->>'next_follow_up_at')::timestamptz else c.next_follow_up_at end,
      'first_source', c.first_source, 'last_source', c.last_source,
      'created_at', c.created_at, 'updated_at', c.updated_at,
      'source_surface', legacy.owner->>'source_surface',
      'revision', legacy.owner->'revision',
      'legacy_access', coalesce(p_role = 'advocate' and (legacy.owner->>'assignee_id')::uuid = actor, false),
      'advocate', private.current_contact_assignment(c.id, 'advocate') - 'assigned_by',
      'coach', private.current_contact_assignment(c.id, 'coach') - 'assigned_by'
    ) as item
    from numbered c
    cross join lateral (select private.contact_assignment_legacy_advocate(c.id) as owner) legacy
    where c.position <= 30
  )
  select jsonb_build_object(
    'items', coalesce(jsonb_agg(p.item order by p.position), '[]'::jsonb),
    'next', (
      select jsonb_build_object('before_at', n.created_at, 'before_id', n.id)
      from numbered n where n.position = 30 and exists (select 1 from numbered k where k.position = 31)
    )
  ) into result from projected p;

  if p_contact_id is not null and jsonb_array_length(result->'items') = 0 then
    raise exception 'Assignment access unavailable' using errcode = '42501';
  end if;
  return result;
end;
$$;

create function public.my_contact_assignment_notes(
  p_contact_id uuid, p_cursor uuid default null, p_limit integer default 30
)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  actor uuid := private.require_contact_assignment_role('advocate');
  result jsonb;
begin
  if p_limit is null or p_limit not between 1 and 100 then
    raise exception 'Invalid notes page size' using errcode = '22023';
  end if;
  if actor is distinct from (private.current_contact_assignment(p_contact_id, 'advocate')->>'assignee_id')::uuid
    or not exists (select 1 from public.contacts c where c.id = p_contact_id and c.record_kind = 'crm')
  then
    raise exception 'Assignment access unavailable' using errcode = '42501';
  end if;
  if to_regclass('private.affiliate_lead_notes') is null then
    return jsonb_build_object('items', '[]'::jsonb, 'next', null);
  end if;

  execute $query$
    with page as (
      select n.id, n.contact_id, n.body, n.created_at
      from private.affiliate_lead_notes n
      where n.contact_id = $1 and n.author_user_id = $2 and ($3 is null or n.id > $3)
      order by n.id limit $4 + 1
    ), numbered as (
      select p.*, row_number() over (order by p.id) as position from page p
    )
    select jsonb_build_object(
      'items', coalesce(jsonb_agg(jsonb_build_object(
        'id', n.id, 'contact_id', n.contact_id, 'body', n.body, 'created_at', n.created_at
      ) order by n.position) filter (where n.position <= $4), '[]'::jsonb),
      'next', (select k.id from numbered k where k.position = $4 and exists (
        select 1 from numbered extra where extra.position = $4 + 1
      ))
    ) from numbered n
  $query$ into result using p_contact_id, actor, p_cursor, p_limit;
  return result;
end;
$$;

revoke all on function private.contact_assignment_role(uuid, text),
  private.contact_assignment_label(uuid, text), private.contact_assignment_legacy_advocate(uuid),
  private.current_contact_assignment(uuid, text), private.contact_assignment_options(text),
  private.require_contact_assignment_role(text), private.contact_assignment_legacy_advocate_ids(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.staff_contact_assignments(uuid), public.staff_set_contact_assignment(uuid, text, uuid, uuid),
  public.my_contact_assignments(text, uuid, timestamptz, uuid), public.my_contact_assignment_notes(uuid, uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.staff_contact_assignments(uuid), public.staff_set_contact_assignment(uuid, text, uuid, uuid),
  public.my_contact_assignments(text, uuid, timestamptz, uuid), public.my_contact_assignment_notes(uuid, uuid, integer)
  to authenticated;
revoke all on function public.claim_contact_assignment_notice(uuid, uuid),
  public.finish_contact_assignment_notice(uuid, integer, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.claim_contact_assignment_notice(uuid, uuid),
  public.finish_contact_assignment_notice(uuid, integer, text, text, text) to service_role;

commit;
