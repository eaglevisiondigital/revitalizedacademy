# S8-3 production migration set (MODE B)

The two pinned Round 12 receipt files and their paired rollbacks are quoted in full below. Four D10 candidate dependencies follow the pinned pair at the closing head. The complete forward and rollback files are linked at their verified candidate commit. The comparison baseline is the prior verified package and Git sources. Preview provider applies and the approved concurrent appointments index source remain open. [S8-3 preview receipt and index gap](s8-3-preview-migration-receipt.md)

| Order | Scope | Forward SQL | Rollback SQL |
| --- | --- | --- | --- |
| 1 | Pinned Round 12 receipt | [`supabase/migrations/20261130051859_round12_scheduling_rules.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/migrations/20261130051859_round12_scheduling_rules.sql) | [`supabase/rollbacks/20261130051859_round12_scheduling_rules.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/rollbacks/20261130051859_round12_scheduling_rules.sql) |
| 2 | Pinned Round 12 receipt | [`supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql) | [`supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql) |
| 3 | D10 booking policy dependency | [`supabase/migrations/20261130202000_d10_booking_policy.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/migrations/20261130202000_d10_booking_policy.sql) | [`supabase/rollbacks/20261130202000_d10_booking_policy.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/rollbacks/20261130202000_d10_booking_policy.sql) |
| 4 | D10 team-host dependency | [`supabase/migrations/20261130211614_d10_team_scheduling_hosts.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/migrations/20261130211614_d10_team_scheduling_hosts.sql) | [`supabase/rollbacks/20261130211614_d10_team_scheduling_hosts.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/rollbacks/20261130211614_d10_team_scheduling_hosts.sql) |
| 5 | Scheduling-only host dependency | [`supabase/migrations/20261130224709_d10_advocate_team_hosts.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/migrations/20261130224709_d10_advocate_team_hosts.sql) | [`supabase/rollbacks/20261130224709_d10_advocate_team_hosts.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/rollbacks/20261130224709_d10_advocate_team_hosts.sql) |
| 6 | S8-5 D10 request recovery links | [`supabase/migrations/20261201001949_d10_request_outcome_links.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/migrations/20261201001949_d10_request_outcome_links.sql) | [`supabase/rollbacks/20261201001949_d10_request_outcome_links.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/rollbacks/20261201001949_d10_request_outcome_links.sql) |

The calendar and tasks file alters the scheduling bookings table created by the rules file. Run the named transactional forwards in order through the approved production release sequence after authorization and retain the provider response and migration ledger read-back for each. The S8-5 forward follows the five opening files and updates the booker’s notification recovery link to preserve the request’s exact host and meeting purpose. Its paired rollback restores the opening function. The S8-5 forward requires a separate preview receipt.

The approved predecessor index name, exact concurrent replacement SQL, version, sequence and rollback remain a named record gap held by the R12-2 and R12-5 migration owners. After their approved source establishes the order, run the `CREATE UNIQUE INDEX CONCURRENTLY` statement by itself in autocommit on a direct or session-mode connection for the verified target. It cannot execute inside a transaction block. Confirm the resulting index is unique and valid and read back the exact definition before registering the migration version. [Preview preflight and fixture requirements](s8-3-preview-migration-receipt.md#standing-single-clearing-action) · [PostgreSQL index creation](https://www.postgresql.org/docs/current/sql-createindex.html#SQL-CREATEINDEX-CONCURRENTLY)

For an authorized rollback, confirm the restore point and restore a compatible frontend. The verified rollback files run in reverse order for the files applied. The team-host rollbacks enforce their stored assignments and policy guards. The D10 policy rollback preserves confirmed bookings and archives terminal requests after its stored guards are resolved. The calendar and tasks rollback retains task rows and notes. The rules rollback archives scheduling records and restores prior availability and reminders. Verify retained records and restored behavior. The concurrent index rollback depends on the missing approved source. [S7-6 release rollback](https://github.com/eaglevisiondigital/revitalizedacademy/blob/497bf0b93d8ab8819ab3bb549f73cb2de4b389c7/docs/engineering/scheduling-next7/release-package.md)

## Byte comparison

S8-3 compared the opening candidate’s raw Git blobs with the eight complete S7-3 SQL fences and with the two additive scheduling-only host files on S7-5. The first four files also matched the original R12-2 and R12-5 implementation blobs. The comparisons include trailing newlines. [S7-3 package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/63ecec19842a1a6502d84b27d9c9f7d121e273d6/docs/engineering/scheduling-next7/s7-3-production-migration-set.md) · [S7-5 branch](https://github.com/eaglevisiondigital/revitalizedacademy/tree/2895a50fa5bcc72443a42bba2e70fe5bef4b4def)

~~~text
MATCH supabase/migrations/20261130051859_round12_scheduling_rules.sql bytes=59281 blob=8bad8a03d363de9caf1652520d494539a4322419 SHA-256=6b9e36ed313e0cbf0c346ae19fbc7cdf4cf9195b4d2d3900c81c74599400a3d2 source=S7-3 SQL fence, c1c145e86c85a0009953d14ab35e5499dd7f8426
MATCH supabase/rollbacks/20261130051859_round12_scheduling_rules.sql bytes=8983 blob=16304eda98893c8a08cb072417bab5c449561c8d SHA-256=e239d244399ce203b3cacc62c3aa74f901dfaad9002a7d98d90f8882a7294fdc source=S7-3 SQL fence, c1c145e86c85a0009953d14ab35e5499dd7f8426
MATCH supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql bytes=12898 blob=7cb969ab9470bca570ac711c139bba6a5fed93e4 SHA-256=557a2fb85e73ae982c8dbee7b48a881e651948f92c316fb3d568d856eaa6c5d7 source=S7-3 SQL fence, 587eb30c69e5c8189d77ccf33a1cca61ba704f8e
MATCH supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql bytes=1342 blob=a751074cea296c5ece07efc0748c6584e27b08f4 SHA-256=b0ac93898db019a98ac31ef53d129f9b629a019d7006fd8e66600cd8532e5997 source=S7-3 SQL fence, 587eb30c69e5c8189d77ccf33a1cca61ba704f8e
MATCH supabase/migrations/20261130202000_d10_booking_policy.sql bytes=43802 blob=2e524fa77abb8585753d8a09d494e1db10fd1e14 SHA-256=57e76c67ce173f852c33f1c8892ddeb8f46d46eede96e19690bd630330ce0e1e source=S7-3 SQL fence
MATCH supabase/rollbacks/20261130202000_d10_booking_policy.sql bytes=23665 blob=003e67a482615e7984f1d01677e0e49fe666a0bb SHA-256=a1ad92f805e7dded0389e5ae22c647f5e2665fb9f51f058ced51db4e64cac6c1 source=S7-3 SQL fence
MATCH supabase/migrations/20261130211614_d10_team_scheduling_hosts.sql bytes=3523 blob=0116f65f525e7a9623996dc8f64a720c11690482 SHA-256=9dfc3653b1c81fe9783a7e8b71827c60f8eb0f193400efd92c7d163e5c591787 source=S7-3 SQL fence
MATCH supabase/rollbacks/20261130211614_d10_team_scheduling_hosts.sql bytes=2827 blob=6c78f44ba5665e8933c3131be6e3f3cbf4213ac7 SHA-256=64b20fb426b107d5933b74f559809bc1e848366ca2102ae20060a3c4ab34a33b source=S7-3 SQL fence
MATCH supabase/migrations/20261130224709_d10_advocate_team_hosts.sql bytes=7760 blob=eff09fb741d4132b9137e7c3d7e77a65af3724dd SHA-256=adacb846916903f54e8bedb9b57656f461e90b69b797b0e0bbf62e29ab655406 source=2895a50fa5bcc72443a42bba2e70fe5bef4b4def
MATCH supabase/rollbacks/20261130224709_d10_advocate_team_hosts.sql bytes=5776 blob=b7f43727e04cb64032fec01696ef21a4a7fbb915 SHA-256=21abbb82151ffebe93f68107692169a6fa811b293a68d530d274ed7f2a07dd56 source=2895a50fa5bcc72443a42bba2e70fe5bef4b4def
R12 source blobs: 4/4 exact matches, including trailing newlines
S7-3 packaged SQL: 8/8 exact matches, including trailing newlines
S7-5 additive pair: 2/2 exact matches, including trailing newlines
~~~

## Closing candidate byte comparison

The five opening forward-and-rollback pairs at `8755969591c92029a16731f534ec76ed5a2ab50b` match the GitHub-verified PR #160 candidate `629210135fc51db2b51797ad941467c0ddf90326`. The S8-5 pair matches the raw files on its code commit `629210135fc51db2b51797ad941467c0ddf90326`, including their final newlines. The release comparison uses approved repository SQL as its baseline. The preview provider receipts remain open. [Closing candidate](https://github.com/eaglevisiondigital/revitalizedacademy/commit/629210135fc51db2b51797ad941467c0ddf90326) · [S8-5 source commit](https://github.com/eaglevisiondigital/revitalizedacademy/commit/629210135fc51db2b51797ad941467c0ddf90326)

~~~text
Opening-file comparison: 10/10 exact matches, including trailing newlines
MATCH supabase/migrations/20261201001949_d10_request_outcome_links.sql bytes=1592 blob=3532c14d80d9f86bc6115a4e5911a582e49386f7 SHA-256=538a7c92166a68bc6cbab51bd49f1461db14b9ef22e97e58ac28886db0ef5ce6
MATCH supabase/rollbacks/20261201001949_d10_request_outcome_links.sql bytes=1294 blob=92203f39c03beb0fcf5cb319d6822d6b303175b2 SHA-256=8ba1cf9dc45aa4491ae3be0e3798caffcf31552e563d7b81a78cc36b6abf39e2
S8-5 additive pair: 2/2 exact matches, including trailing newlines
S8-5 rollback restores the opening notification function signature and body byte for byte from supabase/migrations/20261130202000_d10_booking_policy.sql
~~~

## supabase/migrations/20261130051859_round12_scheduling_rules.sql

[Verified source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/migrations/20261130051859_round12_scheduling_rules.sql)

~~~sql
begin;

create extension if not exists btree_gist with schema extensions;

alter table public.staff_availability_rules
  add column effective_from date,
  add column effective_until date,
  add constraint staff_availability_effective_dates check (
    effective_from is null or effective_until is null or effective_until >= effective_from
  );

alter table public.staff_availability_exceptions
  drop constraint staff_availability_exceptions_exception_type_check,
  add constraint staff_availability_exceptions_exception_type_check
    check (exception_type in ('unavailable','available','override'));

create table public.scheduling_hosts (
  user_id uuid primary key references public.staff_access(user_id) on delete cascade,
  host_type text not null check (host_type in ('founder','coach')),
  time_zone text not null,
  active boolean not null default true
);

create table public.scheduling_advocates (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (btrim(display_name) <> ''),
  active boolean not null default true
);

create table public.scheduling_purposes (
  id uuid primary key default gen_random_uuid(),
  purpose_key text unique not null check (purpose_key ~ '^[a-z][a-z0-9_]{1,62}$'),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text not null default '',
  active boolean not null default false,
  duration_minutes integer not null check (duration_minutes between 5 and 720),
  eligible_host_ids uuid[] not null default '{}',
  bookable_by text[] not null default '{advocate}' check (
    cardinality(bookable_by) > 0 and bookable_by <@ array['advocate','founder','admin','coach']::text[]
  ),
  required_participants text[] not null default '{advocate,client,host}' check (
    required_participants <@ array['advocate','client','host']::text[]
    and required_participants @> array['client','host']::text[]
  ),
  location text,
  meeting_url text check (meeting_url is null or meeting_url ~ '^https://[^[:space:]]+$'),
  preparation_questions jsonb not null default '[]' check (jsonb_typeof(preparation_questions) = 'array'),
  buffer_before_minutes integer not null default 0 check (buffer_before_minutes between 0 and 480),
  buffer_after_minutes integer not null default 0 check (buffer_after_minutes between 0 and 480),
  minimum_notice_minutes integer not null default 60 check (minimum_notice_minutes between 0 and 129600),
  booking_horizon_days integer not null default 30 check (booking_horizon_days between 1 and 366),
  max_bookings_per_host_per_day integer check (max_bookings_per_host_per_day between 1 and 288),
  reminders jsonb not null default '[]' check (jsonb_typeof(reminders) = 'array'),
  follow_up_tasks jsonb not null default '[]' check (jsonb_typeof(follow_up_tasks) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.scheduling_bookings (
  id uuid primary key default gen_random_uuid(),
  purpose_id uuid not null references public.scheduling_purposes(id),
  purpose_title text not null,
  host_user_id uuid not null references auth.users(id),
  host_name text not null,
  advocate_user_id uuid not null references auth.users(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  occupied_start timestamptz not null check (occupied_start <= starts_at),
  occupied_end timestamptz not null check (occupied_end >= ends_at),
  time_zone text not null,
  status text not null default 'scheduled' check (status in ('requested','scheduled','completed','no_show','cancelled')),
  client_name text not null,
  client_email text not null,
  location text,
  meeting_url text,
  notes text,
  answers jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index scheduling_bookings_host_day on public.scheduling_bookings(host_user_id,purpose_id,starts_at);
create index scheduling_bookings_advocate on public.scheduling_bookings(advocate_user_id,starts_at);

create table public.scheduling_booking_participants (
  booking_id uuid not null references public.scheduling_bookings(id) on delete cascade,
  participant_role text not null check (participant_role in ('advocate','client','host')),
  user_id uuid references auth.users(id) on delete set null,
  display_name text not null,
  email text,
  primary key (booking_id,participant_role)
);
create index scheduling_participants_user on public.scheduling_booking_participants(user_id,booking_id);

create table public.scheduling_booking_tasks (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.scheduling_bookings(id) on delete cascade,
  assigned_to uuid not null references auth.users(id),
  title text not null,
  due_at timestamptz not null,
  status text not null default 'open' check (status in ('open','completed')),
  instructions text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index scheduling_booking_tasks_assignee on public.scheduling_booking_tasks(assigned_to,status,due_at);

create table public.scheduling_config_audit (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  configuration text not null,
  record_id uuid not null,
  operation text not null,
  previous_value jsonb,
  new_value jsonb,
  occurred_at timestamptz not null default clock_timestamp()
);

create table private.scheduling_reminders (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.scheduling_bookings(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  due_at timestamptz not null,
  queued_at timestamptz,
  unique (booking_id,user_id,due_at)
);
create index scheduling_reminders_due on private.scheduling_reminders(due_at) where queued_at is null;

-- A single exclusion constraint protects staff time across every writer, including legacy direct writes.
-- A linked coaching session and its original journey appointment share a logical booking key.
create table private.scheduling_host_reservations (
  source text not null,
  source_id uuid not null,
  logical_booking text not null,
  host_user_id uuid not null,
  occupied tstzrange not null,
  primary key (source,source_id),
  constraint scheduling_host_no_overlap exclude using gist (
    host_user_id with =, occupied with &&, logical_booking with <>
  )
);

alter table public.scheduling_hosts enable row level security;
alter table public.scheduling_advocates enable row level security;
alter table public.scheduling_purposes enable row level security;
alter table public.scheduling_bookings enable row level security;
alter table public.scheduling_booking_participants enable row level security;
alter table public.scheduling_booking_tasks enable row level security;
alter table public.scheduling_config_audit enable row level security;
alter table private.scheduling_host_reservations enable row level security;
alter table private.scheduling_reminders enable row level security;

revoke all on public.scheduling_hosts, public.scheduling_advocates, public.scheduling_purposes,
  public.scheduling_bookings, public.scheduling_booking_participants, public.scheduling_booking_tasks,
  public.scheduling_config_audit, private.scheduling_host_reservations, private.scheduling_reminders
  from public, anon, authenticated;
grant select on public.scheduling_bookings, public.scheduling_booking_participants,
  public.scheduling_booking_tasks, public.scheduling_config_audit to authenticated;

create function private.scheduling_actor()
returns uuid language sql stable set search_path = '' as $$
  select case when (auth.jwt()->>'is_anonymous') is distinct from 'true' then auth.uid() end
$$;

create function private.scheduling_is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff_access s
    where s.user_id = private.scheduling_actor() and s.status = 'active'
      and s.onboarding_status = 'complete' and s.role in ('owner','admin')
      and private.staff_has_permission(s.user_id,'staff.manage')
  )
$$;

create function private.scheduling_is_founder()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.scheduling_hosts h join public.staff_access s using (user_id)
    where h.user_id = private.scheduling_actor() and h.host_type = 'founder'
      and h.active and s.status = 'active' and s.onboarding_status = 'complete'
  )
$$;

create function private.scheduling_can_configure()
returns boolean language sql stable set search_path = '' as $$
  select private.scheduling_is_admin() or private.scheduling_is_founder()
$$;

create function private.scheduling_is_advocate()
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := private.scheduling_actor();
  affiliate_actor uuid;
begin
  if actor is null then return false; end if;

  -- Existing managed deployments own Health Advocate membership and session checks.
  -- The standalone schema has no affiliate role, so use a separately provisioned registry there.
  if to_regprocedure('private.affiliate_require_subject()') is not null then
    execute 'select private.affiliate_require_subject()' into affiliate_actor;
    return affiliate_actor = actor;
  end if;
  return exists (
    select 1 from public.scheduling_advocates a where a.user_id = actor and a.active
  );
exception when insufficient_privilege then
  return false;
end;
$$;

create function private.scheduling_can_book_as(allowed text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select
    ('advocate' = any(allowed) and private.scheduling_is_advocate())
    or ('founder' = any(allowed) and private.scheduling_is_founder())
    or ('admin' = any(allowed) and private.scheduling_is_admin())
    or ('coach' = any(allowed) and exists (
      select 1 from public.staff_access s
      where s.user_id = private.scheduling_actor() and s.status = 'active'
        and s.onboarding_status = 'complete' and s.role = 'coach'
    ))
$$;

create function private.scheduling_can_see_booking(p_booking_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.scheduling_actor() is not null and (
    private.scheduling_is_admin()
    or exists (
      select 1 from public.scheduling_bookings b
      where b.id = p_booking_id and private.scheduling_actor() in (b.host_user_id,b.advocate_user_id)
    )
    or exists (
      select 1 from public.scheduling_booking_participants p
      where p.booking_id = p_booking_id and p.user_id = private.scheduling_actor()
    )
  )
$$;

create policy scheduling_bookings_read on public.scheduling_bookings for select to authenticated
  using (private.scheduling_can_see_booking(id));
create policy scheduling_participants_read on public.scheduling_booking_participants for select to authenticated
  using (private.scheduling_can_see_booking(booking_id));
create policy scheduling_tasks_read on public.scheduling_booking_tasks for select to authenticated
  using (assigned_to = (select private.scheduling_actor()) or (select private.scheduling_is_admin()));
create policy scheduling_audit_read on public.scheduling_config_audit for select to authenticated
  using ((select private.scheduling_is_admin()) or (
    actor_user_id = (select private.scheduling_actor()) and (select private.scheduling_is_founder())
  ));

-- Configuration is only writable through the acknowledged-change RPC. Existing coaching
-- preflight keeps its staff read permission, while advocate sessions cannot read raw rules.
create policy scheduling_rules_staff_only on public.staff_availability_rules as restrictive for select to authenticated
  using ((select private.scheduling_can_configure()) or (
    not (select private.scheduling_is_advocate())
    and (select private.staff_has_permission((select private.scheduling_actor()),'coaching.view'))
  ));
create policy scheduling_exceptions_staff_only on public.staff_availability_exceptions as restrictive for select to authenticated
  using ((select private.scheduling_can_configure()) or (
    not (select private.scheduling_is_advocate())
    and (select private.staff_has_permission((select private.scheduling_actor()),'coaching.view'))
  ));
revoke insert, update, delete, truncate on public.staff_availability_rules, public.staff_availability_exceptions from public, anon, authenticated;

create function private.scheduling_valid_zone(zone_name text)
returns boolean language sql stable set search_path = '' as $$
  select zone_name is not null and exists (
    select 1 from pg_catalog.pg_timezone_names where name = zone_name
  )
$$;

create function private.scheduling_check_host_zone()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not private.scheduling_valid_zone(new.time_zone) then
    raise exception 'INVALID_TIME_ZONE';
  end if;
  return new;
end;
$$;
create trigger scheduling_host_zone before insert or update of time_zone on public.scheduling_hosts
  for each row execute function private.scheduling_check_host_zone();

create function private.scheduling_record_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  before_value jsonb;
  after_value jsonb;
begin
  before_value := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  after_value := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  if before_value is distinct from after_value then
    insert into public.scheduling_config_audit(actor_user_id,configuration,record_id,operation,previous_value,new_value)
    values (
      private.scheduling_actor(),tg_table_name,
      coalesce(after_value->>'id',before_value->>'id',after_value->>'user_id',before_value->>'user_id')::uuid,
      tg_op,before_value,after_value
    );
  end if;
  return coalesce(new,old);
end;
$$;
create trigger scheduling_hosts_audit after insert or update or delete on public.scheduling_hosts
  for each row execute function private.scheduling_record_audit();
create trigger scheduling_advocates_audit after insert or update or delete on public.scheduling_advocates
  for each row execute function private.scheduling_record_audit();
create trigger scheduling_purposes_audit after insert or update or delete on public.scheduling_purposes
  for each row execute function private.scheduling_record_audit();
create trigger scheduling_rules_audit after insert or update or delete on public.staff_availability_rules
  for each row execute function private.scheduling_record_audit();
create trigger scheduling_exceptions_audit after insert or update or delete on public.staff_availability_exceptions
  for each row execute function private.scheduling_record_audit();

create function private.scheduling_sync_reservation()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  existing_id uuid;
  host_id uuid;
  occupied_start timestamptz;
  occupied_end timestamptz;
  row_status text;
  logical_id text;
begin
  if tg_op = 'DELETE' then
    delete from private.scheduling_host_reservations r where r.source = tg_table_name and r.source_id = old.id;
    return old;
  end if;

  existing_id := new.id;
  row_status := new.status;
  if tg_table_name = 'scheduling_bookings' then
    host_id := new.host_user_id;
    occupied_start := new.occupied_start;
    occupied_end := new.occupied_end;
    logical_id := 'scheduling:' || existing_id;
  elsif tg_table_name = 'coaching_sessions' then
    host_id := new.coach_user_id;
    occupied_start := new.scheduled_start;
    occupied_end := coalesce(new.scheduled_end,new.scheduled_start + interval '60 minutes');
    logical_id := case when new.appointment_id is null then 'coaching:' || existing_id
                       else 'journey:' || new.appointment_id end;
  else
    host_id := new.assigned_to;
    occupied_start := new.scheduled_start;
    occupied_end := coalesce(new.scheduled_end,new.scheduled_start + interval '60 minutes');
    logical_id := 'journey:' || existing_id;
  end if;

  if host_id is not null and tg_table_name <> 'scheduling_bookings' then
    perform pg_advisory_xact_lock(127942,hashtext(host_id::text));
  end if;
  if row_status in ('requested','scheduled') and host_id is not null and occupied_end > occupied_start
     and occupied_end > statement_timestamp() then
    insert into private.scheduling_host_reservations(source,source_id,logical_booking,host_user_id,occupied)
    values (tg_table_name,existing_id,logical_id,host_id,tstzrange(occupied_start,occupied_end,'[)'))
    on conflict (source,source_id) do update
      set logical_booking=excluded.logical_booking,host_user_id=excluded.host_user_id,occupied=excluded.occupied;
  else
    delete from private.scheduling_host_reservations r where r.source = tg_table_name and r.source_id = existing_id;
  end if;
  return new;
end;
$$;

create trigger scheduling_reserve_booking after insert or update or delete on public.scheduling_bookings
  for each row execute function private.scheduling_sync_reservation();
create trigger scheduling_reserve_coaching after insert or update or delete on public.coaching_sessions
  for each row execute function private.scheduling_sync_reservation();
create trigger scheduling_reserve_journey after insert or update or delete on public.journey_appointments
  for each row execute function private.scheduling_sync_reservation();

-- Backfill without updating appointment rows, so no legacy notifications or workflow side effects fire.
-- A pre-existing overlap aborts the migration and leaves the original rows intact.
insert into private.scheduling_host_reservations(source,source_id,logical_booking,host_user_id,occupied)
select 'journey_appointments',j.id,'journey:' || j.id,j.assigned_to,
       tstzrange(j.scheduled_start,coalesce(j.scheduled_end,j.scheduled_start + interval '60 minutes'),'[)')
from public.journey_appointments j
where j.status in ('requested','scheduled') and j.assigned_to is not null
  and coalesce(j.scheduled_end,j.scheduled_start + interval '60 minutes') > greatest(j.scheduled_start,statement_timestamp())
union all
select 'coaching_sessions',c.id,case when c.appointment_id is null then 'coaching:' || c.id
                                   else 'journey:' || c.appointment_id end,c.coach_user_id,
       tstzrange(c.scheduled_start,coalesce(c.scheduled_end,c.scheduled_start + interval '60 minutes'),'[)')
from public.coaching_sessions c
where c.status in ('requested','scheduled')
  and coalesce(c.scheduled_end,c.scheduled_start + interval '60 minutes') > greatest(c.scheduled_start,statement_timestamp());

insert into public.scheduling_purposes (
  purpose_key,title,description,active,duration_minutes,required_participants,preparation_questions,reminders,follow_up_tasks
) values
  ('three_way_call','Three-way call','Introduce a client to a founder with their Health Advocate present.',true,30,
   '{advocate,client,host}','[{"key":"goal","label":"What would the client like to discuss?","required":true}]',
   '[{"minutes_before":60}]',
   '[{"title":"Follow up after the three-way call","assignee_role":"advocate","due_offset_minutes":1440},{"title":"Record the three-way call next steps","assignee_role":"host","due_offset_minutes":1440}]'),
  ('meet_and_greet','Meet and greet','An introductory call with a founder.',true,20,'{client,host}','[]',
   '[{"minutes_before":60}]',
   '[{"title":"Follow up after the meet and greet","assignee_role":"advocate","due_offset_minutes":1440}]'),
  ('consultation','Consultation','A focused discussion with a founder.',true,45,'{client,host}',
   '[{"key":"goal","label":"What would help you prepare for the consultation?","required":false}]',
   '[{"minutes_before":60}]',
   '[{"title":"Record consultation next steps","assignee_role":"host","due_offset_minutes":1440}]');

-- Convert a civil day window to real instants. On offset-change days map each
-- wall minute individually so nonexistent minutes vanish and repeated minutes both open.
create function private.scheduling_wall_window(
  local_day date, wall_start time, wall_end time, zone_name text
)
returns tstzmultirange language sql stable set search_path = '' as $$
  with bounds as (
    select local_day + wall_start as starts,local_day + wall_end as ends
  ), day_span as (
    select local_day::timestamp at time zone 'UTC' as utc_day,
      ((local_day + 1)::timestamp at time zone zone_name) -
      ((local_day - 1)::timestamp at time zone zone_name) = interval '48 hours' as unchanged_offset
  )
  select case when unchanged_offset then
    tstzmultirange(tstzrange(starts at time zone zone_name,ends at time zone zone_name,'[)'))
  else coalesce((
    select range_agg(tstzrange(
      stamp + greatest(starts - wall,interval '0'),
      stamp + least(ends - wall,interval '1 minute'),'[)'
    ))
    from generate_series(utc_day - interval '1 day',utc_day + interval '2 days',interval '1 minute') as g(stamp)
    cross join lateral (select stamp at time zone zone_name as wall) local
    where wall < ends and wall + interval '1 minute' > starts
  ),'{}'::tstzmultirange) end
  from bounds cross join day_span
$$;

create function private.scheduling_open_windows(host_id uuid, lower_at timestamptz, upper_at timestamptz)
returns tstzmultirange language sql stable security definer set search_path = '' as $$
  with host as (
    select h.time_zone from public.scheduling_hosts h join public.staff_access s using (user_id)
    where h.user_id = host_id and h.active and s.status = 'active' and s.onboarding_status = 'complete'
  ), weekly as (
    select coalesce(range_agg(open_interval),'{}'::tstzmultirange) opened
    from public.staff_availability_rules r cross join host
    cross join lateral generate_series(
      (lower_at at time zone r.time_zone)::date::timestamp,
      (upper_at at time zone r.time_zone)::date::timestamp,
      interval '1 day'
    ) d(local_day)
    cross join lateral unnest(private.scheduling_wall_window(
      d.local_day::date,r.start_time,r.end_time,r.time_zone
    )) windows(open_interval)
    where r.user_id = host_id and r.active
      and extract(dow from d.local_day) = r.day_of_week
      and (r.effective_from is null or d.local_day::date >= r.effective_from)
      and (r.effective_until is null or d.local_day::date <= r.effective_until)
  ), exceptions as (
    select e.*,host.time_zone
    from public.staff_availability_exceptions e cross join host
    where e.user_id = host_id
      and e.starts_at < upper_at + interval '1 day' and e.ends_at > lower_at - interval '1 day'
  ), corrections as (
    select
      coalesce(range_agg(tstzrange(starts_at,ends_at,'[)')) filter (
        where exception_type in ('available','override')
      ),'{}'::tstzmultirange) added,
      coalesce(range_agg(tstzrange(starts_at,ends_at,'[)')) filter (
        where exception_type = 'unavailable'
      ),'{}'::tstzmultirange) closed
    from exceptions
  ), overridden_days as (
    select coalesce(range_agg(tstzrange(
      local_day at time zone time_zone,(local_day + interval '1 day') at time zone time_zone,'[)'
    )),'{}'::tstzmultirange) removed
    from exceptions cross join lateral generate_series(
      (starts_at at time zone time_zone)::date::timestamp,
      ((ends_at - interval '1 microsecond') at time zone time_zone)::date::timestamp,
      interval '1 day'
    ) d(local_day)
    where exception_type = 'override'
  )
  select ((weekly.opened - overridden_days.removed) + corrections.added) - corrections.closed
  from weekly cross join corrections cross join overridden_days
$$;

create function private.scheduling_hosts_for(purpose public.scheduling_purposes, selected_host uuid)
returns table(user_id uuid, display_name text, host_type text, time_zone text)
language sql stable security definer set search_path = '' as $$
  select h.user_id,coalesce(nullif(btrim(s.display_name),''),'Scheduling host'),h.host_type,h.time_zone
  from public.scheduling_hosts h join public.staff_access s using (user_id)
  where h.active and s.status = 'active' and s.onboarding_status = 'complete'
    and (selected_host is null or h.user_id = selected_host)
    and case when cardinality(purpose.eligible_host_ids) = 0 then h.host_type = 'founder'
             else h.user_id = any(purpose.eligible_host_ids) end
$$;

create function private.scheduling_under_daily_limit(
  purpose public.scheduling_purposes, host_id uuid, slot_at timestamptz, host_zone text
)
returns boolean language sql stable security definer set search_path = '' as $$
  select purpose.max_bookings_per_host_per_day is null or (
    select count(*) < purpose.max_bookings_per_host_per_day
    from public.scheduling_bookings b
    where b.host_user_id = host_id and b.purpose_id = purpose.id and b.status <> 'cancelled'
      and b.starts_at >= ((slot_at at time zone host_zone)::date::timestamp at time zone host_zone)
      and b.starts_at < (((slot_at at time zone host_zone)::date + 1)::timestamp at time zone host_zone)
  )
$$;

create function private.scheduling_slots(
  purpose public.scheduling_purposes, range_start timestamptz, range_end timestamptz, selected_host uuid
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  before_slot interval := make_interval(mins => purpose.buffer_before_minutes);
  after_slot interval := make_interval(mins => purpose.buffer_after_minutes);
  duration interval := make_interval(mins => purpose.duration_minutes);
  earliest timestamptz := greatest(range_start,statement_timestamp() + make_interval(mins => purpose.minimum_notice_minutes));
  latest timestamptz := least(range_end,statement_timestamp() + make_interval(days => purpose.booking_horizon_days));
  result jsonb;
begin
  if range_start is null or range_end is null or range_end <= range_start
     or range_end - range_start > interval '62 days' or not isfinite(range_start) or not isfinite(range_end) then
    raise exception 'INVALID_BOOKING_RANGE' using errcode = '22023';
  end if;
  if latest <= earliest then
    return '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(to_jsonb(slots) order by starts_at,host_name,host_user_id),'[]'::jsonb)
  into result
  from (
    select h.user_id host_user_id,h.display_name host_name,slot.at starts_at,slot.at + duration ends_at,h.time_zone
    from private.scheduling_hosts_for(purpose,selected_host) h
    cross join lateral unnest(private.scheduling_open_windows(h.user_id,earliest - before_slot,latest + after_slot)) w(opened)
    cross join lateral (
      select lower(w.opened) + before_slot as first_slot,upper(w.opened) - duration - after_slot as last_slot
    ) window_limits
    cross join lateral generate_series(
      window_limits.first_slot + greatest(0,ceil(extract(epoch from (earliest - window_limits.first_slot)) / 900)) * interval '15 minutes',
      least(latest - duration,window_limits.last_slot),
      interval '15 minutes'
    ) slot(at)
    where not exists (
      select 1 from private.scheduling_host_reservations r where r.host_user_id = h.user_id
        and r.occupied && tstzrange(slot.at - before_slot,slot.at + duration + after_slot,'[)')
    )
    and private.scheduling_under_daily_limit(purpose,h.user_id,slot.at,h.time_zone)
  ) slots;
  return result;
end;
$$;

create function private.scheduling_access()
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('advocate',private.scheduling_is_advocate(),'configure',private.scheduling_can_configure())
$$;

create function private.scheduling_list_purposes()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if private.scheduling_actor() is null then
    raise exception 'SCHEDULING_SIGN_IN_REQUIRED' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',p.id,'purpose_key',p.purpose_key,'title',p.title,'description',p.description,
      'duration_minutes',p.duration_minutes,'required_participants',p.required_participants,
      'location',p.location,'preparation_questions',p.preparation_questions,
      'hosts',(select coalesce(jsonb_agg(to_jsonb(h) order by h.display_name,h.user_id),'[]'::jsonb)
               from private.scheduling_hosts_for(p,null) h)
    ) order by p.title),'[]'::jsonb)
    from public.scheduling_purposes p where p.active and private.scheduling_can_book_as(p.bookable_by)
  );
end;
$$;

create function private.scheduling_list_slots(
  p_purpose_id uuid, p_range_start timestamptz, p_range_end timestamptz, p_host_user_id uuid
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  purpose public.scheduling_purposes;
begin
  select * into purpose from public.scheduling_purposes p
  where p.id = p_purpose_id and p.active and private.scheduling_can_book_as(p.bookable_by);
  if not found then
    raise exception 'PURPOSE_UNAVAILABLE' using errcode = '42501';
  end if;
  return private.scheduling_slots(purpose,p_range_start,p_range_end,p_host_user_id);
end;
$$;

create function private.scheduling_booking(
  p_purpose_id uuid, p_host_user_id uuid, p_starts_at timestamptz, p_details jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.scheduling_actor();
  purpose public.scheduling_purposes;
  host record;
  booking public.scheduling_bookings;
  client_display_name text := btrim(coalesce(p_details->>'client_name',''));
  client_address text := lower(btrim(coalesce(p_details->>'client_email','')));
  booking_notes text := nullif(btrim(p_details->>'notes'),'');
  booking_answers jsonb := coalesce(p_details->'answers','{}');
  client_user uuid;
  booking_end timestamptz;
  busy_start timestamptz;
  busy_end timestamptz;
  constraint_name text;
begin
  -- Lock the purpose, then the host, in the same order as configuration changes.
  perform pg_advisory_xact_lock_shared(127941,hashtext(p_purpose_id::text));
  perform pg_advisory_xact_lock(127942,hashtext(p_host_user_id::text));

  select * into purpose from public.scheduling_purposes p
  where p.id = p_purpose_id and p.active and private.scheduling_can_book_as(p.bookable_by);
  if actor is null or not found then
    raise exception 'PURPOSE_UNAVAILABLE' using errcode = '42501';
  end if;
  if p_starts_at is null or not isfinite(p_starts_at) then
    raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
  end if;
  if p_starts_at < statement_timestamp() + make_interval(mins => purpose.minimum_notice_minutes) then
    raise exception 'MINIMUM_NOTICE' using errcode = '22023';
  end if;
  select * into host from private.scheduling_hosts_for(purpose,p_host_user_id) h;
  if p_host_user_id is null or not found then
    raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
  end if;
  booking_end := p_starts_at + make_interval(mins => purpose.duration_minutes);
  busy_start := p_starts_at - make_interval(mins => purpose.buffer_before_minutes);
  busy_end := booking_end + make_interval(mins => purpose.buffer_after_minutes);
  if booking_end > statement_timestamp() + make_interval(days => purpose.booking_horizon_days) then
    raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
  end if;

  if jsonb_typeof(p_details) is distinct from 'object' or char_length(client_display_name) not between 1 and 160
     or char_length(client_address) > 254 or client_address !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
     or char_length(booking_notes) > 4000 or jsonb_typeof(booking_answers) is distinct from 'object'
     or exists (
       select 1 from jsonb_array_elements(purpose.preparation_questions) q
       where coalesce((q->>'required')::boolean,false)
         and nullif(btrim(booking_answers->>(q->>'key')),'') is null
     )
     or exists (
       select 1 from jsonb_each(booking_answers) a(key,value)
       where jsonb_typeof(a.value) <> 'string' or char_length(a.value#>>'{}') > 2000
         or not exists (select 1 from jsonb_array_elements(purpose.preparation_questions) q where q->>'key' = a.key)
     ) then
    raise exception 'INVALID_DETAILS' using errcode = '22023';
  end if;

  if exists (
    select 1 from private.scheduling_host_reservations r
    where r.host_user_id = host.user_id and r.occupied && tstzrange(busy_start,busy_end,'[)')
  ) or not private.scheduling_under_daily_limit(purpose,host.user_id,p_starts_at,host.time_zone) then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
  end if;
  if not exists (
    select 1
    from unnest(private.scheduling_open_windows(host.user_id,busy_start,busy_end)) w(opened)
    where w.opened @> tstzrange(busy_start,busy_end,'[)')
      and mod(extract(epoch from (busy_start - lower(w.opened))),900) = 0
  ) then
    raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
  end if;

  -- A client account is linked only when the signed-in booker already owns a verified referral.
  select ca.user_id into client_user
  from public.referral_profiles rp
  join public.referrals ref on ref.referrer_contact_id = rp.contact_id
  join public.contacts c on c.id = ref.referred_contact_id
  join public.client_access ca on ca.contact_id = c.id
  join auth.users u on u.id = ca.user_id
  where rp.user_id = actor and rp.status = 'active' and ca.status = 'active' and lower(c.email) = client_address
    and lower(u.email) = client_address and u.email_confirmed_at is not null
  order by ca.user_id limit 1;

  insert into public.scheduling_bookings(
    purpose_id,purpose_title,host_user_id,host_name,advocate_user_id,starts_at,ends_at,occupied_start,occupied_end,
    time_zone,client_name,client_email,location,meeting_url,notes,answers
  ) values (
    purpose.id,purpose.title,host.user_id,host.display_name,actor,p_starts_at,booking_end,busy_start,busy_end,
    host.time_zone,client_display_name,client_address,purpose.location,purpose.meeting_url,booking_notes,booking_answers
  ) returning * into booking;

  insert into public.scheduling_booking_participants(booking_id,participant_role,user_id,display_name,email)
  values (booking.id,'host',host.user_id,host.display_name,null),
         (booking.id,'client',client_user,client_display_name,client_address);
  if 'advocate' = any(purpose.required_participants) then
    insert into public.scheduling_booking_participants(booking_id,participant_role,user_id,display_name)
    values (booking.id,'advocate',actor,coalesce(
      (select a.display_name from public.scheduling_advocates a where a.user_id = actor),
      (select s.display_name from public.staff_access s where s.user_id = actor),
      'Health Advocate'
    ));
  end if;

  insert into public.scheduling_booking_tasks(booking_id,assigned_to,title,due_at,instructions)
  select booking.id,
         case when task->>'assignee_role' = 'host' then host.user_id else actor end,
         task->>'title',booking.ends_at + make_interval(mins => (task->>'due_offset_minutes')::int),
         nullif(task->>'instructions','')
  from jsonb_array_elements(purpose.follow_up_tasks) task;

  insert into public.member_notifications(user_id,notification_type,title,body,link_url,source_type,source_id)
  select recipient,'scheduling_booking_confirmed',purpose.title || ' confirmed',
         'Your call is scheduled for ' || to_char(booking.starts_at at time zone booking.time_zone,'Mon FMDD, YYYY at FMHH12:MI AM')
         || ' (' || booking.time_zone || ').',
         case
           when recipient = host.user_id then '/portal/#calendar'
           when recipient = actor then '/portal/scheduling.html'
           else '/member/'
         end,
         'scheduling_booking',booking.id
  from (select distinct recipient from unnest(array[actor,host.user_id,client_user]) recipient
        where recipient is not null) confirmed;

  insert into private.scheduling_reminders(booking_id,user_id,due_at)
  select distinct booking.id,recipient,booking.starts_at - make_interval(mins => (reminder->>'minutes_before')::int)
  from jsonb_array_elements(purpose.reminders) reminder
  cross join unnest(array[actor,host.user_id,client_user]) recipient
  where recipient is not null and booking.starts_at - make_interval(mins => (reminder->>'minutes_before')::int) > statement_timestamp();

  return jsonb_build_object(
    'id',booking.id,'host_user_id',booking.host_user_id,'host_name',booking.host_name,
    'starts_at',booking.starts_at,'ends_at',booking.ends_at,'status',booking.status,
    'location',booking.location,'meeting_url',booking.meeting_url
  );
exception when exclusion_violation then
  get stacked diagnostics constraint_name = CONSTRAINT_NAME;
  if constraint_name = 'scheduling_host_no_overlap' then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
  end if;
  raise;
end;
$$;

create function private.scheduling_complete_follow_up(p_task_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.scheduling_booking_tasks
  set status = 'completed',completed_at = coalesce(completed_at,statement_timestamp())
  where id = p_task_id and assigned_to = private.scheduling_actor();
  return found;
end;
$$;

create function private.scheduling_can_edit_host(host_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.scheduling_hosts h where h.user_id = host_id
      and (private.scheduling_is_admin() or (private.scheduling_is_founder() and h.user_id = private.scheduling_actor()))
  )
$$;

create function private.scheduling_get_config()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.scheduling_can_configure() then
    raise exception 'SCHEDULING_CONFIGURATION_FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'hosts',(
      select coalesce(jsonb_agg(jsonb_build_object(
        'user_id',h.user_id,'display_name',s.display_name,'host_type',h.host_type,'time_zone',h.time_zone,
        'can_edit',private.scheduling_can_edit_host(h.user_id)
      ) order by s.display_name,h.user_id),'[]')
      from public.scheduling_hosts h join public.staff_access s using (user_id)
      where h.active and s.status = 'active' and s.onboarding_status = 'complete'
    ),
    'purposes',(select coalesce(jsonb_agg(to_jsonb(p) order by p.title),'[]') from public.scheduling_purposes p),
    'rules',(
      select coalesce(jsonb_agg(to_jsonb(r) order by r.user_id,r.day_of_week,r.start_time),'[]')
      from public.staff_availability_rules r where private.scheduling_can_edit_host(r.user_id)
    ),
    'exceptions',(
      select coalesce(jsonb_agg(to_jsonb(e) order by e.user_id,e.starts_at),'[]')
      from public.staff_availability_exceptions e where private.scheduling_can_edit_host(e.user_id)
    )
  );
end;
$$;

create function private.scheduling_conflicts(host_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with upcoming as (
    select j.id,j.scheduled_start,j.scheduled_end,j.appointment_type,
      coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Unnamed client') person_name,r.occupied
    from private.scheduling_host_reservations r
      join public.journey_appointments j on r.source = 'journey_appointments' and r.source_id = j.id
      join public.contacts c on j.contact_id = c.id
    where r.host_user_id = host_id and j.scheduled_start >= statement_timestamp()
    union all
    select k.id,k.scheduled_start,k.scheduled_end,'coaching_session',
      coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Unnamed client'),r.occupied
    from private.scheduling_host_reservations r
      join public.coaching_sessions k on r.source = 'coaching_sessions' and r.source_id = k.id
      join public.contacts c on k.contact_id = c.id
    where r.host_user_id = host_id and k.scheduled_start >= statement_timestamp()
    union all
    select b.id,b.starts_at,b.ends_at,b.purpose_title,b.client_name,r.occupied
    from private.scheduling_host_reservations r
      join public.scheduling_bookings b on r.source = 'scheduling_bookings' and r.source_id = b.id
    where r.host_user_id = host_id and b.starts_at >= statement_timestamp()
  )
  select coalesce(jsonb_agg(to_jsonb(u) - 'occupied' order by u.scheduled_start,u.id),'[]')
  from upcoming u where not (private.scheduling_open_windows(host_id,lower(u.occupied),upper(u.occupied)) @> u.occupied)
$$;

create function private.scheduling_set_purpose(change jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  purpose public.scheduling_purposes;
  current_id uuid := nullif(change->>'id','')::uuid;
  purpose_id uuid;
begin
  if current_id is not null then
    select p.* into strict purpose from public.scheduling_purposes p where p.id = current_id;
  else
    purpose := jsonb_populate_record(null::public.scheduling_purposes,jsonb_build_object(
      'id',gen_random_uuid(),'active',false,'description','','eligible_host_ids','[]'::jsonb,
      'bookable_by',jsonb_build_array('advocate'),'required_participants',jsonb_build_array('advocate','client','host'),
      'preparation_questions','[]'::jsonb,'buffer_before_minutes',0,'buffer_after_minutes',0,
      'minimum_notice_minutes',60,'booking_horizon_days',30,'reminders','[]'::jsonb,'follow_up_tasks','[]'::jsonb,
      'created_at',transaction_timestamp()
    ));
  end if;
  purpose := jsonb_populate_record(purpose,change - 'id' - 'created_at' - 'updated_at');
  purpose.updated_at := clock_timestamp();
  if exists (
    select 1 from unnest(purpose.eligible_host_ids) ids(id)
    where not exists (select 1 from public.scheduling_hosts h where h.user_id = ids.id)
  ) then
    raise exception 'INVALID_ELIGIBLE_HOST' using errcode = '22023';
  end if;
  if jsonb_typeof(purpose.preparation_questions) is distinct from 'array'
     or jsonb_typeof(purpose.reminders) is distinct from 'array'
     or jsonb_typeof(purpose.follow_up_tasks) is distinct from 'array' then
    raise exception 'INVALID_PURPOSE_CONFIGURATION' using errcode = '22023';
  end if;
  if jsonb_array_length(purpose.preparation_questions) > 30 or jsonb_array_length(purpose.reminders) > 10
     or jsonb_array_length(purpose.follow_up_tasks) > 30
     or exists (
       select 1 from jsonb_array_elements(purpose.preparation_questions) q
       where coalesce(q->>'key','') !~ '^[a-z][a-z0-9_]{0,62}$'
         or coalesce(char_length(btrim(q->>'label')),0) not between 1 and 240
         or coalesce(jsonb_typeof(q->'required'),'boolean') <> 'boolean'
     )
     or exists (
       select 1 from jsonb_array_elements(purpose.preparation_questions) q
       group by q->>'key' having count(*) > 1
     )
     or exists (
       select 1 from jsonb_array_elements(purpose.reminders) reminder
       where coalesce(reminder->>'minutes_before','') !~ '^[0-9]{1,5}$'
         or case when reminder->>'minutes_before' ~ '^[0-9]{1,5}$'
                 then (reminder->>'minutes_before')::int not between 1 and 43200 else false end
     )
     or exists (
       select 1 from jsonb_array_elements(purpose.follow_up_tasks) task
       where coalesce(task->>'assignee_role','') not in ('advocate','host')
         or coalesce(char_length(btrim(task->>'title')),0) not between 1 and 240
         or coalesce(task->>'due_offset_minutes','') !~ '^[0-9]{1,6}$'
         or case when task->>'due_offset_minutes' ~ '^[0-9]{1,6}$'
                 then (task->>'due_offset_minutes')::int > 525600 else false end
         or char_length(task->>'instructions') > 4000
     ) then
    raise exception 'INVALID_PURPOSE_CONFIGURATION' using errcode = '22023';
  end if;
  purpose.title := btrim(purpose.title);
  purpose.location := nullif(btrim(purpose.location),'');
  purpose.meeting_url := nullif(btrim(purpose.meeting_url),'');
  insert into public.scheduling_purposes select (purpose).*
  on conflict (id) do update set
    purpose_key=excluded.purpose_key,title=excluded.title,description=excluded.description,active=excluded.active,
    duration_minutes=excluded.duration_minutes,eligible_host_ids=excluded.eligible_host_ids,bookable_by=excluded.bookable_by,
    required_participants=excluded.required_participants,location=excluded.location,meeting_url=excluded.meeting_url,
    preparation_questions=excluded.preparation_questions,buffer_before_minutes=excluded.buffer_before_minutes,
    buffer_after_minutes=excluded.buffer_after_minutes,minimum_notice_minutes=excluded.minimum_notice_minutes,
    booking_horizon_days=excluded.booking_horizon_days,max_bookings_per_host_per_day=excluded.max_bookings_per_host_per_day,
    reminders=excluded.reminders,follow_up_tasks=excluded.follow_up_tasks,updated_at=excluded.updated_at
  returning id into purpose_id;
  return purpose_id;
end;
$$;

create function private.scheduling_set_availability(host_id uuid, change jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  rule_entry record;
  exception_entry record;
begin
  if not private.scheduling_can_edit_host(host_id) then
    raise exception 'SCHEDULING_CONFIGURATION_FORBIDDEN' using errcode = '42501';
  end if;
  if coalesce(jsonb_array_length(change->'rules'),0) + coalesce(jsonb_array_length(change->'exceptions'),0)
     + coalesce(jsonb_array_length(change->'delete_rule_ids'),0) + coalesce(jsonb_array_length(change->'delete_exception_ids'),0) > 150 then
    raise exception 'INVALID_AVAILABILITY_CHANGE' using errcode = '22023';
  end if;

  delete from public.staff_availability_rules r
  where r.user_id = host_id and r.id in (
    select value::uuid from jsonb_array_elements_text(coalesce(change->'delete_rule_ids','[]'::jsonb))
  );
  delete from public.staff_availability_exceptions e
  where e.user_id = host_id and e.id in (
    select value::uuid from jsonb_array_elements_text(coalesce(change->'delete_exception_ids','[]'::jsonb))
  );

  for rule_entry in select * from jsonb_to_recordset(coalesce(change->'rules','[]'::jsonb)) as r(
    id uuid,day_of_week integer,start_time time,end_time time,time_zone text,active boolean,effective_from date,effective_until date
  ) loop
    if not private.scheduling_valid_zone(rule_entry.time_zone) then
      raise exception 'INVALID_TIME_ZONE' using errcode = '22023';
    end if;
    if rule_entry.id is null then
      insert into public.staff_availability_rules(
        user_id,day_of_week,start_time,end_time,time_zone,active,effective_from,effective_until,created_by
      ) values (
        host_id,rule_entry.day_of_week,rule_entry.start_time,rule_entry.end_time,rule_entry.time_zone,
        coalesce(rule_entry.active,true),rule_entry.effective_from,rule_entry.effective_until,private.scheduling_actor()
      );
    else
      update public.staff_availability_rules r
      set day_of_week=rule_entry.day_of_week,start_time=rule_entry.start_time,end_time=rule_entry.end_time,time_zone=rule_entry.time_zone,
          active=coalesce(rule_entry.active,true),effective_from=rule_entry.effective_from,effective_until=rule_entry.effective_until,
          updated_at=clock_timestamp()
      where r.id = rule_entry.id and r.user_id = host_id;
      if not found then raise exception 'AVAILABILITY_RULE_NOT_FOUND' using errcode = '22023'; end if;
    end if;
  end loop;

  for exception_entry in select * from jsonb_to_recordset(coalesce(change->'exceptions','[]'::jsonb)) as e(
    id uuid,starts_at timestamptz,ends_at timestamptz,exception_type text,reason text
  ) loop
    if exception_entry.starts_at is null or exception_entry.ends_at is null
       or not isfinite(exception_entry.starts_at) or not isfinite(exception_entry.ends_at)
       or exception_entry.ends_at - exception_entry.starts_at > interval '366 days'
       or char_length(exception_entry.reason) > 1000 then
      raise exception 'INVALID_AVAILABILITY_EXCEPTION' using errcode = '22023';
    end if;
    if exception_entry.id is null then
      insert into public.staff_availability_exceptions(user_id,starts_at,ends_at,exception_type,reason,created_by)
      values (host_id,exception_entry.starts_at,exception_entry.ends_at,exception_entry.exception_type,
              nullif(btrim(exception_entry.reason),''),private.scheduling_actor());
    else
      update public.staff_availability_exceptions e
      set starts_at=exception_entry.starts_at,ends_at=exception_entry.ends_at,exception_type=exception_entry.exception_type,
          reason=nullif(btrim(exception_entry.reason),'')
      where e.id = exception_entry.id and e.user_id = host_id;
      if not found then raise exception 'AVAILABILITY_EXCEPTION_NOT_FOUND' using errcode = '22023'; end if;
    end if;
  end loop;
end;
$$;

create function private.scheduling_change(
  change jsonb, preview_only boolean, keep_existing boolean, range_start timestamptz, range_end timestamptz
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  host_id uuid := nullif(change->>'host_user_id','')::uuid;
  target_purpose_id uuid := nullif(change#>>'{purpose,id}','')::uuid;
  preview_host_id uuid := nullif(change->>'preview_host_user_id','')::uuid;
  preview_purpose_id uuid := nullif(change->>'preview_purpose_id','')::uuid;
  previous_purpose public.scheduling_purposes;
  new_purpose public.scheduling_purposes;
  previous_conflicts jsonb := '[]';
  new_conflicts jsonb := '[]';
  slots jsonb := '[]';
  saved boolean := false;
begin
  if not private.scheduling_can_configure() then
    raise exception 'SCHEDULING_CONFIGURATION_FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(change) is distinct from 'object'
     or (host_id is not null) = (jsonb_typeof(change->'purpose') is not distinct from 'object') then
    raise exception 'INVALID_CONFIGURATION_CHANGE' using errcode = '22023';
  end if;

  if host_id is not null then
    if not private.scheduling_can_edit_host(host_id) then
      raise exception 'SCHEDULING_CONFIGURATION_FORBIDDEN' using errcode = '42501';
    end if;
    perform pg_advisory_xact_lock(127942,hashtext(host_id::text));
    previous_conflicts := private.scheduling_conflicts(host_id);
  elsif target_purpose_id is not null then
    perform pg_advisory_xact_lock(127941,hashtext(target_purpose_id::text));
    select p.* into strict previous_purpose from public.scheduling_purposes p where p.id = target_purpose_id;
  end if;

  begin
    if host_id is not null then
      perform private.scheduling_set_availability(host_id,change);
      select coalesce(jsonb_agg(candidate order by candidate->>'scheduled_start'),'[]') into new_conflicts
      from jsonb_array_elements(private.scheduling_conflicts(host_id)) candidate
      where not exists (
        select 1 from jsonb_array_elements(previous_conflicts) prior where prior->>'id' = candidate->>'id'
      );
    else
      target_purpose_id := private.scheduling_set_purpose(change->'purpose');
      preview_purpose_id := target_purpose_id;
      select p.* into new_purpose from public.scheduling_purposes p where p.id = target_purpose_id;
      if previous_purpose.id is not null then
        select coalesce(jsonb_agg(jsonb_build_object(
          'id',b.id,'person_name',b.client_name,'scheduled_start',b.starts_at,'scheduled_end',b.ends_at,
          'appointment_type',b.purpose_title
        ) order by b.starts_at,b.id),'[]') into new_conflicts
        from public.scheduling_bookings b
        where b.purpose_id = target_purpose_id and b.starts_at >= statement_timestamp() and b.status in ('requested','scheduled')
          and (
            (previous_purpose.active and not new_purpose.active)
            or (new_purpose.duration_minutes,new_purpose.required_participants,new_purpose.location,new_purpose.meeting_url,
                 new_purpose.buffer_before_minutes,new_purpose.buffer_after_minutes)
               is distinct from
                (previous_purpose.duration_minutes,previous_purpose.required_participants,previous_purpose.location,previous_purpose.meeting_url,
                 previous_purpose.buffer_before_minutes,previous_purpose.buffer_after_minutes)
            or (exists (select 1 from private.scheduling_hosts_for(previous_purpose,b.host_user_id))
                and not exists (select 1 from private.scheduling_hosts_for(new_purpose,b.host_user_id)))
          );
      end if;
    end if;

    if preview_only then
      select p.* into new_purpose from public.scheduling_purposes p where p.id = preview_purpose_id;
      if found and 'advocate' = any(new_purpose.bookable_by) then
        slots := private.scheduling_slots(new_purpose,range_start,range_end,preview_host_id);
      end if;
      raise exception 'SIMULATED_CONFIGURATION' using errcode = 'P1206';
    end if;

    if exists (
      select 1 from jsonb_array_elements(new_conflicts) candidate
      where not coalesce(keep_existing,false)
        or not coalesce((change->'confirmed_conflict_ids') ? (candidate->>'id'),false)
    ) then
      raise exception 'CONFIRM_CONFIGURATION_CONFLICTS' using errcode = 'P1206';
    end if;
    saved := true;
  exception when sqlstate 'P1206' then
    -- Subtransaction rollback leaves every current booking and all configuration/audit rows intact.
    saved := false;
  end;
  return jsonb_build_object(
    'saved',saved,'conflicts',new_conflicts,'slots',slots,
    'purpose_id',case when saved then target_purpose_id end
  );
end;
$$;

create function private.scheduling_queue_due_reminders()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  queued integer;
begin
  with due as (
    select r.id,r.user_id,b.purpose_title,b.starts_at,b.time_zone,b.host_user_id,b.advocate_user_id
    from private.scheduling_reminders r join public.scheduling_bookings b on b.id = r.booking_id
    where r.queued_at is null and r.due_at <= statement_timestamp()
      and b.status = 'scheduled' and b.starts_at > statement_timestamp()
    order by r.due_at
    limit 500
    for update of r skip locked
  ), notifications as (
    insert into public.member_notifications(user_id,notification_type,title,body,link_url,source_type,source_id)
    select user_id,'appointment_reminder',purpose_title || ' reminder',
      'Your call is scheduled for ' || to_char(starts_at at time zone time_zone,'Mon FMDD, YYYY at FMHH12:MI AM')
      || ' (' || time_zone || ').',
      case
        when user_id = host_user_id then '/portal/#calendar'
        when user_id = advocate_user_id then '/portal/scheduling.html'
        else '/member/'
      end,
      'scheduling_booking_reminder',id
    from due
    on conflict (user_id,notification_type,source_type,source_id) where source_id is not null do nothing
    returning source_id
  )
  update private.scheduling_reminders r set queued_at = statement_timestamp()
  where r.id in (select id from due);
  get diagnostics queued = ROW_COUNT;
  return queued;
end;
$$;

alter function private.queue_upcoming_appointment_reminders() rename to scheduling_legacy_appointment_reminders;
create function private.queue_upcoming_appointment_reminders()
returns integer language sql security definer set search_path = '' as $$
  select private.scheduling_legacy_appointment_reminders() + private.scheduling_queue_due_reminders()
$$;
revoke all on function private.queue_upcoming_appointment_reminders() from public, anon, authenticated;
grant execute on function private.queue_upcoming_appointment_reminders() to service_role;

-- Some managed installs ship the legacy helper without an active scheduled invocation.
-- Reuse that invocation when present and register a dedicated scheduler only where needed.
do $schedule$
begin
  if to_regclass('cron.job') is not null then
    if not exists (
      select 1 from cron.job where active and command like '%queue_upcoming_appointment_reminders%'
    ) then
      perform cron.schedule(
        'rva-round12-scheduling-reminders',
        '*/5 * * * *',
        'select private.scheduling_queue_due_reminders()'
      );
    end if;
  end if;
end;
$schedule$;

-- Public functions are invoker-only PostgREST entry points. Authorizers and
-- narrowly scoped privileged implementation live in the non-exposed private schema.
create function public.rva_scheduling_access()
returns jsonb language sql stable set search_path = '' as $$
  select private.scheduling_access()
$$;

create function public.rva_scheduling_list_purposes()
returns jsonb language sql stable set search_path = '' as $$
  select private.scheduling_list_purposes()
$$;

create function public.rva_scheduling_list_slots(
  p_purpose_id uuid,p_range_start timestamptz,p_range_end timestamptz,p_host_user_id uuid default null
)
returns jsonb language sql stable set search_path = '' as $$
  select private.scheduling_list_slots(p_purpose_id,p_range_start,p_range_end,p_host_user_id)
$$;

create function public.rva_scheduling_book(
  p_purpose_id uuid,p_host_user_id uuid,p_starts_at timestamptz,p_details jsonb
)
returns jsonb language sql set search_path = '' as $$
  select private.scheduling_booking(p_purpose_id,p_host_user_id,p_starts_at,p_details)
$$;

create function public.rva_scheduling_complete_follow_up(p_task_id uuid)
returns boolean language sql set search_path = '' as $$
  select private.scheduling_complete_follow_up(p_task_id)
$$;

create function public.rva_scheduling_get_config()
returns jsonb language sql stable set search_path = '' as $$
  select private.scheduling_get_config()
$$;

create function public.rva_scheduling_preview_config(
  p_change jsonb,p_range_start timestamptz,p_range_end timestamptz
)
returns jsonb language sql set search_path = '' as $$
  select private.scheduling_change(p_change,true,false,p_range_start,p_range_end)
$$;

create function public.rva_scheduling_save_config(p_change jsonb,p_keep_existing boolean default false)
returns jsonb language sql set search_path = '' as $$
  select private.scheduling_change(p_change,false,p_keep_existing,null,null)
$$;

-- Existing Supabase default privileges differ among environments. Normalize
-- every introduced entry point, including functions used only by triggers.
do $acl$
declare
  fn record;
begin
  for fn in
    select n.nspname,p.proname,p.oid::regprocedure signature
    from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'private' and p.proname like 'scheduling_%'
           and p.proname <> 'scheduling_legacy_appointment_reminders')
       or (n.nspname = 'public' and p.proname like 'rva_scheduling_%')
  loop
    execute format('revoke all on function %s from public, anon, authenticated',fn.signature);
    if fn.nspname = 'public' or fn.proname in (
      'scheduling_actor','scheduling_is_advocate','scheduling_is_founder','scheduling_is_admin',
      'scheduling_can_configure','scheduling_can_see_booking',
      'scheduling_access','scheduling_list_purposes','scheduling_list_slots','scheduling_booking',
      'scheduling_get_config','scheduling_change','scheduling_complete_follow_up'
    ) then
      execute format('grant execute on function %s to authenticated',fn.signature);
    end if;
  end loop;
end;
$acl$;

commit;
~~~

## supabase/rollbacks/20261130051859_round12_scheduling_rules.sql

[Verified source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/rollbacks/20261130051859_round12_scheduling_rules.sql)

~~~sql
-- Run after reverting the scheduling frontend and the dependent Round 12 calendar migration.
-- The archive is administrator-only and may contain private booking notes and contact details.
begin;

lock table public.journey_appointments, public.coaching_sessions,
  public.staff_availability_rules, public.staff_availability_exceptions,
  public.scheduling_hosts, public.scheduling_advocates, public.scheduling_purposes,
  public.scheduling_bookings, public.scheduling_booking_participants, public.scheduling_booking_tasks,
  public.scheduling_config_audit, private.scheduling_reminders in access exclusive mode;

create table if not exists private.scheduling_rollback_archive (
  archive_id uuid not null,
  archived_at timestamptz not null default transaction_timestamp(),
  source text not null,
  record jsonb not null
);
alter table private.scheduling_rollback_archive enable row level security;
revoke all on private.scheduling_rollback_archive from public, anon, authenticated;

do $archive$
declare
  batch uuid := gen_random_uuid();
  source_name text;
begin
  foreach source_name in array array[
    'public.staff_availability_rules','public.staff_availability_exceptions',
    'public.scheduling_hosts','public.scheduling_advocates','public.scheduling_purposes',
    'public.scheduling_bookings','public.scheduling_booking_participants','public.scheduling_booking_tasks',
    'public.scheduling_config_audit','private.scheduling_reminders'
  ] loop
    execute 'insert into private.scheduling_rollback_archive(archive_id,source,record)'
      || ' select $1,$2,to_jsonb(r) from ' || source_name || ' r'
    using batch,source_name;
  end loop;

  insert into private.scheduling_rollback_archive(archive_id,source,record)
  select batch,'public.member_notifications',to_jsonb(n)
  from public.member_notifications n
  where n.source_type in ('scheduling_booking','scheduling_booking_reminder');

  insert into private.scheduling_rollback_archive(archive_id,source,record)
  select batch,'public.notification_delivery_jobs',to_jsonb(d)
  from public.notification_delivery_jobs d join public.member_notifications n on n.id = d.notification_id
  where n.source_type in ('scheduling_booking','scheduling_booking_reminder');

  insert into private.scheduling_rollback_archive(archive_id,source,record)
  select batch,'public.push_delivery_jobs',to_jsonb(d) - 'push_token'
  from public.push_delivery_jobs d join public.member_notifications n on n.id = d.notification_id
  where n.source_type in ('scheduling_booking','scheduling_booking_reminder');
end;
$archive$;

drop trigger scheduling_reserve_journey on public.journey_appointments;
drop trigger scheduling_reserve_coaching on public.coaching_sessions;
drop trigger scheduling_reserve_booking on public.scheduling_bookings;
drop trigger scheduling_rules_audit on public.staff_availability_rules;
drop trigger scheduling_exceptions_audit on public.staff_availability_exceptions;
drop trigger scheduling_purposes_audit on public.scheduling_purposes;
drop trigger scheduling_hosts_audit on public.scheduling_hosts;
drop trigger scheduling_host_zone on public.scheduling_hosts;
drop trigger scheduling_advocates_audit on public.scheduling_advocates;

-- Reverse only the audited Round 12 edits to the pre-existing availability tables.
-- Existing legacy rows with no audit history are untouched.
with first_events as (
  select distinct on (record_id) record_id from public.scheduling_config_audit
  where configuration = 'staff_availability_rules' order by record_id,occurred_at,id
)
delete from public.staff_availability_rules r where r.id in (select record_id from first_events);

with first_events as (
  select distinct on (record_id) previous_value from public.scheduling_config_audit
  where configuration = 'staff_availability_rules' order by record_id,occurred_at,id
)
insert into public.staff_availability_rules
select restored.*
from first_events e cross join lateral jsonb_populate_record(null::public.staff_availability_rules,e.previous_value) restored
join auth.users u on u.id = restored.user_id
where e.previous_value is not null;

with first_events as (
  select distinct on (record_id) record_id from public.scheduling_config_audit
  where configuration = 'staff_availability_exceptions' order by record_id,occurred_at,id
)
delete from public.staff_availability_exceptions e where e.id in (select record_id from first_events);

with first_events as (
  select distinct on (record_id) previous_value from public.scheduling_config_audit
  where configuration = 'staff_availability_exceptions' order by record_id,occurred_at,id
)
insert into public.staff_availability_exceptions
select restored.*
from first_events e cross join lateral jsonb_populate_record(null::public.staff_availability_exceptions,e.previous_value) restored
join auth.users u on u.id = restored.user_id
where e.previous_value is not null;

-- This removes only the release's notifications and their queued delivery jobs.
delete from public.member_notifications where source_type in ('scheduling_booking','scheduling_booking_reminder');

drop function public.rva_scheduling_save_config(jsonb,boolean);
drop function public.rva_scheduling_preview_config(jsonb,timestamptz,timestamptz);
drop function public.rva_scheduling_get_config();
drop function public.rva_scheduling_complete_follow_up(uuid);
drop function public.rva_scheduling_book(uuid,uuid,timestamptz,jsonb);
drop function public.rva_scheduling_list_slots(uuid,timestamptz,timestamptz,uuid);
drop function public.rva_scheduling_list_purposes();
drop function public.rva_scheduling_access();

do $unschedule$
begin
  if to_regclass('cron.job') is not null then
    if exists (
      select 1 from cron.job where jobname = 'rva-round12-scheduling-reminders'
        and command = 'select private.scheduling_queue_due_reminders()'
    ) then
      perform cron.unschedule('rva-round12-scheduling-reminders');
    end if;
  end if;
end;
$unschedule$;

drop function private.queue_upcoming_appointment_reminders();
alter function private.scheduling_legacy_appointment_reminders() rename to queue_upcoming_appointment_reminders;
drop function private.scheduling_queue_due_reminders();
drop function private.scheduling_change(jsonb,boolean,boolean,timestamptz,timestamptz);
drop function private.scheduling_set_availability(uuid,jsonb);
drop function private.scheduling_set_purpose(jsonb);
drop function private.scheduling_conflicts(uuid);
drop function private.scheduling_get_config();
drop function private.scheduling_can_edit_host(uuid);
drop function private.scheduling_complete_follow_up(uuid);
drop function private.scheduling_booking(uuid,uuid,timestamptz,jsonb);
drop function private.scheduling_list_slots(uuid,timestamptz,timestamptz,uuid);
drop function private.scheduling_list_purposes();
drop function private.scheduling_access();
drop function private.scheduling_slots(public.scheduling_purposes,timestamptz,timestamptz,uuid);
drop function private.scheduling_under_daily_limit(public.scheduling_purposes,uuid,timestamptz,text);
drop function private.scheduling_hosts_for(public.scheduling_purposes,uuid);
drop function private.scheduling_open_windows(uuid,timestamptz,timestamptz);
drop function private.scheduling_wall_window(date,time,time,text);
drop function private.scheduling_sync_reservation();
drop function private.scheduling_record_audit();
drop function private.scheduling_check_host_zone();
drop function private.scheduling_valid_zone(text);

drop policy scheduling_rules_staff_only on public.staff_availability_rules;
drop policy scheduling_exceptions_staff_only on public.staff_availability_exceptions;

drop table private.scheduling_reminders, private.scheduling_host_reservations;
drop table public.scheduling_booking_tasks, public.scheduling_booking_participants, public.scheduling_bookings;
drop table public.scheduling_purposes, public.scheduling_hosts, public.scheduling_advocates, public.scheduling_config_audit;
drop function private.scheduling_can_see_booking(uuid);
drop function private.scheduling_can_book_as(text[]);
drop function private.scheduling_is_advocate();
drop function private.scheduling_can_configure();
drop function private.scheduling_is_founder();
drop function private.scheduling_is_admin();
drop function private.scheduling_actor();

alter table public.staff_availability_rules
  drop constraint staff_availability_effective_dates,
  drop column effective_from,
  drop column effective_until;

alter table public.staff_availability_exceptions
  drop constraint staff_availability_exceptions_exception_type_check,
  add constraint staff_availability_exceptions_exception_type_check
    check (exception_type in ('unavailable','available'));

grant insert, update, delete on public.staff_availability_rules, public.staff_availability_exceptions to authenticated;

-- Preserve the extension, which can be used by other database capabilities.
-- Preserve the removal of authenticated TRUNCATE, which bypasses row-level security.
commit;
~~~

## supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql

[Verified source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/587eb30c69e5c8189d77ccf33a1cca61ba704f8e/supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql)

~~~sql
-- Scoped appointment projection and project task board for the staff and advocate workspaces.

begin;

alter table public.scheduling_bookings add column if not exists status_note text;
create index if not exists scheduling_bookings_calendar_idx on public.scheduling_bookings (starts_at, id);

create or replace function private.scheduling_calendar_manage(p_host uuid)
returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select private.scheduling_is_admin() or (
    p_host = private.scheduling_actor() and exists (
      select 1 from public.staff_access s where s.user_id = p_host
        and s.status = 'active' and s.onboarding_status = 'complete'
    )
  )
$$;

create or replace function private.scheduling_calendar(p_from timestamptz, p_until timestamptz)
returns table (
  item_type text, item_id uuid, person_name text, appointment_type text, purpose_title text,
  status text, scheduled_start timestamptz, scheduled_end timestamptz, time_zone text,
  format text, location_url text, staff_user_id uuid, staff_name text, can_manage boolean
)
language plpgsql stable security definer set search_path = pg_catalog
as $$
begin
  if private.scheduling_actor() is null then
    raise exception using errcode = '42501', message = 'Sign in to see appointments.';
  end if;
  if p_from is null or p_until is null or p_until <= p_from or p_until > p_from + interval '91 days' then
    raise exception using errcode = '22023', message = 'Choose a valid calendar date range.';
  end if;
  return query
    select 'scheduling_booking'::text, b.id, b.client_name, b.purpose_id::text, b.purpose_title,
      b.status, b.starts_at, b.ends_at, b.time_zone,
      case when b.meeting_url is not null then 'online' when b.location is not null then 'in_person' end,
      b.meeting_url, b.host_user_id, b.host_name,
      coalesce(private.scheduling_calendar_manage(b.host_user_id), false)
    from public.scheduling_bookings b
    where b.starts_at >= p_from and b.starts_at < p_until and private.scheduling_can_see_booking(b.id)
    order by b.starts_at, b.id;
end;
$$;

create or replace function public.rva_scheduling_calendar(p_from timestamptz, p_until timestamptz)
returns table (
  item_type text, item_id uuid, person_name text, appointment_type text, purpose_title text,
  status text, scheduled_start timestamptz, scheduled_end timestamptz, time_zone text,
  format text, location_url text, staff_user_id uuid, staff_name text, can_manage boolean
)
language sql stable security invoker set search_path = pg_catalog
as $$ select * from private.scheduling_calendar(p_from, p_until) $$;

create or replace function private.scheduling_update_status(
  p_item_id uuid, p_expected_status text, p_status text, p_reason text
) returns uuid
language plpgsql volatile security definer set search_path = pg_catalog
as $$
declare
  updated_id uuid;
begin
  if private.scheduling_actor() is null then
    raise exception using errcode = '42501', message = 'Sign in to update an appointment.';
  end if;
  if p_expected_status is null or p_expected_status not in ('requested','scheduled')
    or p_status is null or p_status not in ('completed','no_show','cancelled')
    or length(p_reason) > 1000 then
    raise exception using errcode = '22023', message = 'Choose a valid appointment status and note.';
  end if;
  update public.scheduling_bookings b
    set status = p_status, status_note = nullif(btrim(p_reason),''), updated_at = now()
    where b.id = p_item_id and b.status = p_expected_status
      and private.scheduling_calendar_manage(b.host_user_id)
    returning b.id into updated_id;
  if updated_id is null then
    raise exception using errcode = '42501', message = 'Appointment changed or is unavailable.';
  end if;
  return updated_id;
end;
$$;

create or replace function public.rva_scheduling_update_status(
  p_item_id uuid, p_expected_status text, p_status text, p_reason text
) returns uuid
language sql volatile security invoker set search_path = pg_catalog
as $$ select private.scheduling_update_status(p_item_id, p_expected_status, p_status, p_reason) $$;

create table if not exists public.project_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 160),
  status text not null default 'todo' check (status in ('todo','in_progress','done')),
  assigned_to uuid references auth.users(id) on delete set null,
  assigned_name text not null,
  due_date date check (due_date is null or isfinite(due_date)),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists project_tasks_assigned_to_idx on public.project_tasks (assigned_to, status);
create index if not exists project_tasks_created_by_idx on public.project_tasks (created_by);

create or replace function private.project_task_actor()
returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select private.scheduling_actor() is not null and (
    private.scheduling_is_advocate() or exists (
      select 1 from public.staff_access s where s.user_id = private.scheduling_actor()
        and s.status = 'active' and s.onboarding_status = 'complete'
    )
  )
$$;

create or replace function private.project_task_manager()
returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select private.scheduling_actor() is not null
    and private.staff_has_permission(private.scheduling_actor(), 'staff.manage')
    and exists (
      select 1 from public.staff_access s where s.user_id = private.scheduling_actor()
        and s.status = 'active' and s.onboarding_status = 'complete'
    )
$$;

alter table public.project_tasks enable row level security;
revoke all on table public.project_tasks from public, anon, authenticated;
grant select on table public.project_tasks to authenticated;
create policy project_tasks_read on public.project_tasks for select to authenticated
  using ((select private.project_task_actor()) and (
    assigned_to = (select private.scheduling_actor()) or created_by = (select private.scheduling_actor())
    or (select private.project_task_manager())
  ));

create or replace function private.project_task_advocates(p_actor uuid, p_manages boolean)
returns table (user_id uuid, display_name text)
language plpgsql stable security invoker set search_path = pg_catalog
as $$
begin
  -- Booking and task assignment use the same Health Advocate authority on managed deployments.
  if to_regprocedure('private.affiliate_require_subject()') is not null then
    if to_regprocedure('private.affiliate_current_authority(uuid)') is null
      or to_regclass('private.affiliate_memberships') is null
      or (not p_manages and private.scheduling_is_advocate() is not true) then
      return;
    end if;
    return query execute $directory$
      select distinct m.user_id, coalesce(nullif(btrim(r.display_name),''),'Health Advocate')
      from private.affiliate_memberships m
      left join public.referral_profiles r
        on r.user_id = m.user_id and r.contact_id = m.contact_id and r.status = 'active'
      where ($2 or m.user_id = $1) and private.affiliate_current_authority(m.user_id)
    $directory$ using p_actor, p_manages;
    return;
  end if;

  return query
    select a.user_id, a.display_name from public.scheduling_advocates a
    where a.active and (p_manages or a.user_id = p_actor);
end;
$$;

create or replace function private.project_task_people()
returns table (user_id uuid, display_name text, is_self boolean)
language sql stable security definer set search_path = pg_catalog
as $$
  with actor as (
    select private.scheduling_actor() as id, private.project_task_manager() as manages
    where private.project_task_actor()
  ), people as (
    select s.user_id, coalesce(nullif(btrim(s.display_name),''),'Staff member') as display_name, 1 as rank
      from public.staff_access s cross join actor
      where s.status = 'active' and s.onboarding_status = 'complete' and (actor.manages or s.user_id = actor.id)
    union all
    select a.user_id, a.display_name, 2
      from actor cross join lateral private.project_task_advocates(actor.id, actor.manages) a
  ), distinct_people as (
    select distinct on (p.user_id) p.user_id, p.display_name from people p order by p.user_id, p.rank, p.display_name
  )
  select p.user_id, p.display_name, p.user_id = private.scheduling_actor()
    from distinct_people p
    order by (p.user_id = private.scheduling_actor()) desc, lower(p.display_name), p.user_id
$$;

create or replace function public.rva_project_task_access()
returns table (user_id uuid, display_name text, is_self boolean)
language sql stable security invoker set search_path = pg_catalog
as $$ select * from private.project_task_people() $$;

create or replace function private.project_task_create(p_title text, p_assigned_to uuid, p_due_date date)
returns uuid
language plpgsql volatile security definer set search_path = pg_catalog
as $$
declare
  assignee_name text;
  new_id uuid;
begin
  if not private.project_task_actor() then
    raise exception using errcode = '42501', message = 'Project tasks are unavailable for this account.';
  end if;
  if p_title is null or length(btrim(p_title)) not between 1 and 160
    or (p_due_date is not null and not isfinite(p_due_date)) then
    raise exception using errcode = '22023', message = 'Enter a task title and a valid due date.';
  end if;
  select p.display_name into assignee_name from private.project_task_people() p where p.user_id = p_assigned_to;
  if assignee_name is null then
    raise exception using errcode = '42501', message = 'Choose an available assignee.';
  end if;
  insert into public.project_tasks (title, assigned_to, assigned_name, due_date, created_by)
    values (btrim(p_title), p_assigned_to, assignee_name, p_due_date, private.scheduling_actor())
    returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.rva_project_task_create(p_title text, p_assigned_to uuid, p_due_date date)
returns uuid
language sql volatile security invoker set search_path = pg_catalog
as $$ select private.project_task_create(p_title, p_assigned_to, p_due_date) $$;

create or replace function private.project_task_move(p_task_id uuid, p_expected_status text, p_status text)
returns uuid
language plpgsql volatile security definer set search_path = pg_catalog
as $$
declare
  updated_id uuid;
begin
  if not private.project_task_actor() then
    raise exception using errcode = '42501', message = 'Project tasks are unavailable for this account.';
  end if;
  if p_status is null or p_status not in ('todo','in_progress','done') then
    raise exception using errcode = '22023', message = 'Choose a valid project task status.';
  end if;
  update public.project_tasks t set status = p_status, updated_at = now()
    where t.id = p_task_id and t.status = p_expected_status
      and (t.assigned_to = private.scheduling_actor() or t.created_by = private.scheduling_actor() or private.project_task_manager())
    returning t.id into updated_id;
  if updated_id is null then
    raise exception using errcode = '42501', message = 'Project task changed or is unavailable.';
  end if;
  return updated_id;
end;
$$;

create or replace function public.rva_project_task_move(p_task_id uuid, p_expected_status text, p_status text)
returns uuid
language sql volatile security invoker set search_path = pg_catalog
as $$ select private.project_task_move(p_task_id, p_expected_status, p_status) $$;

revoke all on function private.scheduling_calendar_manage(uuid), private.scheduling_calendar(timestamptz,timestamptz),
  private.scheduling_update_status(uuid,text,text,text), private.project_task_actor(),
  private.project_task_manager(), private.project_task_advocates(uuid,boolean),
  private.project_task_people(), private.project_task_create(text,uuid,date),
  private.project_task_move(uuid,text,text), public.rva_scheduling_calendar(timestamptz,timestamptz),
  public.rva_scheduling_update_status(uuid,text,text,text), public.rva_project_task_access(),
  public.rva_project_task_create(text,uuid,date), public.rva_project_task_move(uuid,text,text)
  from public, anon, authenticated;
grant execute on function private.scheduling_calendar(timestamptz,timestamptz),
  private.scheduling_update_status(uuid,text,text,text), private.project_task_actor(),
  private.project_task_manager(), private.project_task_people(), private.project_task_create(text,uuid,date),
  private.project_task_move(uuid,text,text), public.rva_scheduling_calendar(timestamptz,timestamptz),
  public.rva_scheduling_update_status(uuid,text,text,text), public.rva_project_task_access(),
  public.rva_project_task_create(text,uuid,date), public.rva_project_task_move(uuid,text,text)
  to authenticated;

commit;
~~~

## supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql

[Verified source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/587eb30c69e5c8189d77ccf33a1cca61ba704f8e/supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql)

~~~sql
-- Disable the Round 12 workspace APIs before rolling back scheduling rules.
-- Project task rows and appointment status notes remain available to the database owner.
begin;
drop function if exists public.rva_scheduling_calendar(timestamptz,timestamptz);
drop function if exists private.scheduling_calendar(timestamptz,timestamptz);
drop function if exists public.rva_scheduling_update_status(uuid,text,text,text);
drop function if exists private.scheduling_update_status(uuid,text,text,text);
drop function if exists private.scheduling_calendar_manage(uuid);
drop function if exists public.rva_project_task_access();
drop function if exists public.rva_project_task_create(text,uuid,date);
drop function if exists public.rva_project_task_move(uuid,text,text);
drop function if exists private.project_task_create(text,uuid,date);
drop function if exists private.project_task_move(uuid,text,text);
drop function if exists private.project_task_people();
drop function if exists private.project_task_advocates(uuid,boolean);
drop policy if exists project_tasks_read on public.project_tasks;
revoke all on table public.project_tasks from public, anon, authenticated;
drop function if exists private.project_task_manager();
drop function if exists private.project_task_actor();
drop index if exists public.scheduling_bookings_calendar_idx;
commit;
~~~
