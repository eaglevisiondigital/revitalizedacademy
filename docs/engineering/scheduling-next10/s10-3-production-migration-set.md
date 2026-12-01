# S10-3 production migration set

**MODE A · Packaged and unapplied.** The production switch-over reserves execution for the authorized release owner. Preview application and the separate concurrent-index migration remain open. This package quotes the complete forward and rollback bodies in order. [Preview receipt and diagnosed-and-owned items](s10-3-preview-migration-receipt.md)

Opening draft PR #160 head `629210135fc51db2b51797ad941467c0ddf90326` contains the six carried pairs. The 3 additive pair(s) are staged on S10-5 at `93be693f7890cf553fb70293ca43dcef34361ead` and require inclusion in the release candidate. Check its inclusion and these file digests against the final candidate before switch-over. [Draft PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160)

| Order | Scope | Full forward SQL | Paired rollback |
| --- | --- | --- | --- |
| 1 | Pinned Round 12 scheduling rules | [`20261130051859_round12_scheduling_rules.sql`](#supabasemigrations20261130051859_round12_scheduling_rulessql) | [Full rollback SQL](#supabaserollbacks20261130051859_round12_scheduling_rulessql) |
| 2 | Pinned Round 12 calendar and project tasks | [`20261130051918_round12_calendar_and_project_tasks.sql`](#supabasemigrations20261130051918_round12_calendar_and_project_taskssql) | [Full rollback SQL](#supabaserollbacks20261130051918_round12_calendar_and_project_taskssql) |
| 3 | D10 booking policy | [`20261130202000_d10_booking_policy.sql`](#supabasemigrations20261130202000_d10_booking_policysql) | [Full rollback SQL](#supabaserollbacks20261130202000_d10_booking_policysql) |
| 4 | D10 team hosts | [`20261130211614_d10_team_scheduling_hosts.sql`](#supabasemigrations20261130211614_d10_team_scheduling_hostssql) | [Full rollback SQL](#supabaserollbacks20261130211614_d10_team_scheduling_hostssql) |
| 5 | Scheduling-only hosts | [`20261130224709_d10_advocate_team_hosts.sql`](#supabasemigrations20261130224709_d10_advocate_team_hostssql) | [Full rollback SQL](#supabaserollbacks20261130224709_d10_advocate_team_hostssql) |
| 6 | D10 request outcome links | [`20261201001949_d10_request_outcome_links.sql`](#supabasemigrations20261201001949_d10_request_outcome_linkssql) | [Full rollback SQL](#supabaserollbacks20261201001949_d10_request_outcome_linkssql) |
| 7 | D10-A 45-minute configuration | [`20261201073914_d10a_booking_request_timeout.sql`](#supabasemigrations20261201073914_d10a_booking_request_timeoutsql) | [Full rollback SQL](#supabaserollbacks20261201073914_d10a_booking_request_timeoutsql) |
| 8 | Scheduling window booking controls | [`20261201074308_scheduling_window_booking_controls.sql`](#supabasemigrations20261201074308_scheduling_window_booking_controlssql) | [Full rollback SQL](#supabaserollbacks20261201074308_scheduling_window_booking_controlssql) |
| 9 | Meet and Greet default duration | [`20261201075104_scheduling_meet_and_greet_default.sql`](#supabasemigrations20261201075104_scheduling_meet_and_greet_defaultsql) | [Full rollback SQL](#supabaserollbacks20261201075104_scheduling_meet_and_greet_defaultsql) |

## Release and rollback order

The calendar and tasks file depends on tables from the rules file. The four carried D10 files follow them. The D10-A configuration migration follows the carried request-outcome link release and stores the ruled 45-minute configuration. Subsequent policy migrations follow their numbered order. Apply only versions whose application and ledger state have been reconciled against the authorized target. Keep the provider success response and ledger read-back for each file. [Preview receipt and exact clearing action](s10-3-preview-migration-receipt.md#single-clearing-action)

The index formerly chartered on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL` has a separate source gap. Its approved predecessor name, exact DROP, replacement SQL, migration version, sequence and rollback belong to the R12-2 and R12-5 migration owners. Once the approved order and SQL are available, the release owner executes the `CREATE UNIQUE INDEX CONCURRENTLY` statement in standalone autocommit on the verified target and reads back the index definition and validity. [Pinned source gap](s10-3-preview-migration-receipt.md#pinned-sql-discrepancy) · [PostgreSQL index creation](https://www.postgresql.org/docs/current/sql-createindex.html#SQL-CREATEINDEX-CONCURRENTLY)

Before an authorized rollback, verify a restore point and restore a compatible frontend. Apply the paired rollback files in reverse order, limited to the forwards already committed. Review the policy, roster and pending-request guards before rollback. The window-controls rollback refuses to discard saved date-specific time zones or window controls. Use an approved export or migration of those settings before that rollback. The project-task rollback retains task rows and notes. The original rules rollback archives scheduling records and restores prior availability and reminders. Confirm restored behavior and retained data. [Prior rollback conditions](https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-production-migration-set.md)

## Local source verification

The comparison read raw bytes with `git cat-file blob <revision>:<path>`, checked release scope using `git diff --name-status <main> <candidate> -- supabase/migrations supabase/rollbacks`, calculated SHA-256 and byte counts with Python, and extracted the complete SQL from each fenced section for comparison with its blob. Each of the two pinned forward and rollback pairs also matched both prior full fences and its named original source branch. The prior comparison used four forwards and four rollbacks and returned `8/8 exact matches, including trailing newlines`. These comparisons establish file contents. [S9-3 manifest](https://github.com/eaglevisiondigital/revitalizedacademy/blob/981a9d1d949eeb486edaee492b12b852213b3716/docs/engineering/scheduling-next9/s9-3-production-migration-set.md#round-9-byte-comparison)

~~~text
MATCH supabase/migrations/20261130051859_round12_scheduling_rules.sql bytes=59281 SHA-256=6b9e36ed313e0cbf0c346ae19fbc7cdf4cf9195b4d2d3900c81c74599400a3d2
MATCH supabase/rollbacks/20261130051859_round12_scheduling_rules.sql bytes=8983 SHA-256=e239d244399ce203b3cacc62c3aa74f901dfaad9002a7d98d90f8882a7294fdc
MATCH supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql bytes=12898 SHA-256=557a2fb85e73ae982c8dbee7b48a881e651948f92c316fb3d568d856eaa6c5d7
MATCH supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql bytes=1342 SHA-256=b0ac93898db019a98ac31ef53d129f9b629a019d7006fd8e66600cd8532e5997
MATCH supabase/migrations/20261130202000_d10_booking_policy.sql bytes=43802 SHA-256=57e76c67ce173f852c33f1c8892ddeb8f46d46eede96e19690bd630330ce0e1e
MATCH supabase/rollbacks/20261130202000_d10_booking_policy.sql bytes=23665 SHA-256=a1ad92f805e7dded0389e5ae22c647f5e2665fb9f51f058ced51db4e64cac6c1
MATCH supabase/migrations/20261130211614_d10_team_scheduling_hosts.sql bytes=3523 SHA-256=9dfc3653b1c81fe9783a7e8b71827c60f8eb0f193400efd92c7d163e5c591787
MATCH supabase/rollbacks/20261130211614_d10_team_scheduling_hosts.sql bytes=2827 SHA-256=64b20fb426b107d5933b74f559809bc1e848366ca2102ae20060a3c4ab34a33b
MATCH supabase/migrations/20261130224709_d10_advocate_team_hosts.sql bytes=7760 SHA-256=adacb846916903f54e8bedb9b57656f461e90b69b797b0e0bbf62e29ab655406
MATCH supabase/rollbacks/20261130224709_d10_advocate_team_hosts.sql bytes=5776 SHA-256=21abbb82151ffebe93f68107692169a6fa811b293a68d530d274ed7f2a07dd56
MATCH supabase/migrations/20261201001949_d10_request_outcome_links.sql bytes=1592 SHA-256=538a7c92166a68bc6cbab51bd49f1461db14b9ef22e97e58ac28886db0ef5ce6
MATCH supabase/rollbacks/20261201001949_d10_request_outcome_links.sql bytes=1294 SHA-256=8ba1cf9dc45aa4491ae3be0e3798caffcf31552e563d7b81a78cc36b6abf39e2
MATCH supabase/migrations/20261201073914_d10a_booking_request_timeout.sql bytes=711 SHA-256=464e7750fbab15aff106add84e04f478fe5f0e94adb3781ab9de79a03ec74847
MATCH supabase/rollbacks/20261201073914_d10a_booking_request_timeout.sql bytes=476 SHA-256=65fbec98766122ab0c642f04a21c2a9e7c6c6175710f9b21a82aa94fb7348b9a
MATCH supabase/migrations/20261201074308_scheduling_window_booking_controls.sql bytes=35985 SHA-256=5553ace9e5f2257fc33357ea9cdf6bf5fc48310051629cb8bbf9bce1e67d77cc
MATCH supabase/rollbacks/20261201074308_scheduling_window_booking_controls.sql bytes=21837 SHA-256=e261a98f77711ca97d1af424061a1261898fcf06695d2acd5abd22c517f52296
MATCH supabase/migrations/20261201075104_scheduling_meet_and_greet_default.sql bytes=1826 SHA-256=c617d449d6339a467efccf5f8b72816f4e0f029ce040204fc80ddea30c9b14c4
MATCH supabase/rollbacks/20261201075104_scheduling_meet_and_greet_default.sql bytes=720 SHA-256=51c5adb888dfd3e346216433d616059007e34ca91d2fcfce25824cdf67c93b74
Opening diff vs main 1c685b61afc511e24e4e410a9ade2608c8790c0c: 6 forward files and 6 paired rollbacks, all added
Carried forward/rollback blobs against both S9-3 and S8-3 manifests: 12/12 exact byte counts and SHA-256 digests
Pinned Round 12 blobs against original branch commits and both prior complete SQL fences: 4/4 exact bytes
Opening candidate: 12 carried blobs. S10-5 branch: 6 additive blobs
This package's complete SQL fences against source blobs: 18/18 exact bytes, including final newlines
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

## supabase/migrations/20261130202000_d10_booking_policy.sql

[Verified source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/migrations/20261130202000_d10_booking_policy.sql)

~~~sql
begin;

alter table public.scheduling_bookings
  add column request_expires_at timestamptz,
  add column open_window_start timestamptz,
  drop constraint scheduling_bookings_status_check,
  add constraint scheduling_bookings_status_check
    check (status in ('requested','scheduled','completed','no_show','cancelled','declined','auto_declined'));
alter table public.scheduling_purposes
  drop constraint scheduling_purposes_bookable_by_check,
  add constraint scheduling_purposes_bookable_by_check check (
    cardinality(bookable_by) > 0 and bookable_by <@ array['advocate','founder','admin','coach','client']::text[]
  );

create index scheduling_bookings_due_requests on public.scheduling_bookings (request_expires_at,id)
  where status = 'requested' and request_expires_at is not null;

create table private.scheduling_booking_policy (
  singleton boolean primary key default true check (singleton),
  request_auto_decline_minutes integer check (request_auto_decline_minutes in (30,45,60))
);
insert into private.scheduling_booking_policy default values;

create table private.scheduling_booker_preferences (
  host_user_id uuid not null references public.scheduling_hosts(user_id) on delete cascade,
  booker_user_id uuid not null references auth.users(id) on delete cascade,
  enabled boolean not null,
  primary key (host_user_id,booker_user_id)
);

create table private.scheduling_request_payloads (
  booking_id uuid primary key references public.scheduling_bookings(id) on delete cascade,
  client_user_id uuid references auth.users(id) on delete set null,
  required_participants text[] not null,
  follow_up_tasks jsonb not null,
  reminders jsonb not null,
  location text,
  meeting_url text
);

alter table private.scheduling_booking_policy enable row level security;
alter table private.scheduling_booker_preferences enable row level security;
alter table private.scheduling_request_payloads enable row level security;
revoke all on private.scheduling_booking_policy, private.scheduling_booker_preferences,
  private.scheduling_request_payloads from public,anon,authenticated;

create function private.scheduling_request_timeout()
returns integer language sql stable set search_path = '' as $$
  select request_auto_decline_minutes from private.scheduling_booking_policy where singleton
$$;

create function private.scheduling_active_host(p_host uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.scheduling_hosts h join public.staff_access s using (user_id)
    where h.user_id = p_host and h.active and s.status = 'active' and s.onboarding_status = 'complete'
  )
$$;

create function private.scheduling_coach_bookers(p_host uuid)
returns table(user_id uuid, display_name text) language sql stable set search_path = '' as $$
  select distinct on (person.user_id) person.user_id, person.display_name
  from public.client_coach_assignments a
  cross join lateral (
    select ca.user_id, nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),'') display_name
    from public.client_access ca join public.contacts c on c.id = ca.contact_id
    where ca.contact_id = a.contact_id and ca.status = 'active'
    union all
    select r.user_id, r.display_name from public.referral_profiles r
    where r.contact_id = a.contact_id and r.status = 'active'
  ) person
  where a.coach_user_id = p_host and a.status = 'active' and person.user_id is not null
  order by person.user_id, person.display_name nulls last
$$;

create function private.scheduling_booker_is_enabled(p_host uuid, p_booker uuid)
returns boolean language sql stable set search_path = '' as $$
  select coalesce((select enabled from private.scheduling_booker_preferences
    where host_user_id = p_host and booker_user_id = p_booker),true)
$$;

create function private.scheduling_can_book_purpose(p_allowed text[])
returns boolean language sql stable set search_path = '' as $$
  select private.scheduling_can_book_as(p_allowed) or (
    'client' = any(p_allowed) and private.scheduling_actor() is not null and private.full_member_access()
  )
$$;

create function private.scheduling_booker_is_eligible(
  p_purpose public.scheduling_purposes,p_host uuid,p_host_type text
)
returns boolean language sql stable set search_path = '' as $$
  select private.scheduling_actor() is not null and (
    (p_host_type = 'coach' and private.scheduling_is_founder())
    or (
      private.scheduling_booker_is_enabled(p_host,private.scheduling_actor())
      and case when p_host_type = 'coach' then
        private.scheduling_can_book_purpose(p_purpose.bookable_by)
          and exists (select 1 from private.scheduling_coach_bookers(p_host) b
            where b.user_id = private.scheduling_actor())
      else private.scheduling_can_book_as(p_purpose.bookable_by) end
    )
  )
$$;

create function private.scheduling_host_bookers(p_host uuid)
returns table(user_id uuid,display_name text) language sql stable set search_path = '' as $$
  select b.user_id,coalesce(b.display_name,'Booker')
  from private.scheduling_coach_bookers(p_host) b
  where exists (select 1 from public.scheduling_hosts h where h.user_id = p_host and h.host_type = 'coach')
    and not exists (select 1 from public.scheduling_hosts h where h.user_id = b.user_id and h.host_type = 'founder' and h.active)
  union
  select a.user_id,a.display_name
  from private.project_task_advocates(p_host,true) a
  where exists (select 1 from public.scheduling_hosts h where h.user_id = p_host and h.host_type = 'founder')
  union
  select s.user_id,coalesce(nullif(btrim(s.display_name),''),'Staff member')
  from public.staff_access s
  where s.user_id <> p_host and s.status = 'active' and s.onboarding_status = 'complete'
    and (s.role in ('owner','admin','coach') or exists (
      select 1 from public.scheduling_hosts h where h.user_id = s.user_id and h.host_type = 'founder' and h.active
    ))
    and exists (select 1 from public.scheduling_hosts h where h.user_id = p_host and h.host_type = 'founder')
$$;

create function private.scheduling_list_bookers()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  host uuid := private.scheduling_actor();
begin
  if not private.scheduling_active_host(host) then
    raise exception 'SCHEDULING_HOST_REQUIRED' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('user_id',b.user_id,'display_name',min_name,
      'enabled',private.scheduling_booker_is_enabled(host,b.user_id)) order by min_name,b.user_id),'[]')
    from (select d.user_id,min(d.display_name) min_name from private.scheduling_host_bookers(host) d group by d.user_id) b
  );
end;
$$;

create function private.scheduling_set_booker(p_booker_user_id uuid,p_enabled boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  host uuid := private.scheduling_actor();
  old_enabled boolean;
  changed record;
begin
  if not private.scheduling_active_host(host) or p_enabled is null then
    raise exception 'SCHEDULING_HOST_REQUIRED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(127942,hashtext(host::text));
  if not exists (select 1 from private.scheduling_host_bookers(host) b where b.user_id = p_booker_user_id) then
    raise exception 'BOOKER_NOT_IN_STRUCTURE' using errcode = '42501';
  end if;
  select enabled into old_enabled from private.scheduling_booker_preferences
  where host_user_id = host and booker_user_id = p_booker_user_id;
  insert into private.scheduling_booker_preferences(host_user_id,booker_user_id,enabled)
  values (host,p_booker_user_id,p_enabled)
  on conflict (host_user_id,booker_user_id) do update set enabled = excluded.enabled
  where private.scheduling_booker_preferences.enabled is distinct from excluded.enabled
  returning host_user_id,booker_user_id,enabled into changed;
  if found then
    insert into public.scheduling_config_audit(actor_user_id,configuration,record_id,operation,previous_value,new_value)
    values (host,'scheduling_booker_preferences',p_booker_user_id,case when old_enabled is null then 'INSERT' else 'UPDATE' end,
      case when old_enabled is not null then to_jsonb(changed) || jsonb_build_object('enabled',old_enabled) end,
      to_jsonb(changed));
  end if;
  return true;
end;
$$;

create or replace function private.scheduling_hosts_for(purpose public.scheduling_purposes,selected_host uuid)
returns table(user_id uuid, display_name text, host_type text, time_zone text)
language sql stable security definer set search_path = '' as $$
  select h.user_id,coalesce(nullif(btrim(s.display_name),''),'Scheduling host'),h.host_type,h.time_zone
  from public.scheduling_hosts h join public.staff_access s using (user_id)
  where h.active and s.status = 'active' and s.onboarding_status = 'complete'
    and (selected_host is null or h.user_id = selected_host)
    and (cardinality(purpose.eligible_host_ids) = 0 or h.user_id = any(purpose.eligible_host_ids))
$$;

create or replace function private.scheduling_under_daily_limit(
  purpose public.scheduling_purposes,host_id uuid,slot_at timestamptz,host_zone text
)
returns boolean language sql stable security definer set search_path = '' as $$
  select purpose.max_bookings_per_host_per_day is null or (
    select count(*) < purpose.max_bookings_per_host_per_day
    from public.scheduling_bookings b
    where b.host_user_id = host_id and b.purpose_id = purpose.id
      and b.status not in ('cancelled','declined','auto_declined')
      and b.starts_at >= ((slot_at at time zone host_zone)::date::timestamp at time zone host_zone)
      and b.starts_at < (((slot_at at time zone host_zone)::date + 1)::timestamp at time zone host_zone)
  )
$$;

create function private.scheduling_is_explicitly_closed(p_host uuid,p_period tstzrange)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.staff_availability_exceptions e where e.user_id = p_host and e.exception_type = 'unavailable'
      and e.starts_at < upper(p_period) and e.ends_at > lower(p_period)
  )
$$;

create function private.scheduling_slots_for_actor(
  purpose public.scheduling_purposes,range_start timestamptz,range_end timestamptz,
  selected_host uuid,preview_advocate boolean
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  before_slot interval := make_interval(mins => purpose.buffer_before_minutes);
  prep interval := make_interval(mins => greatest(purpose.duration_minutes,purpose.buffer_before_minutes));
  after_slot interval := make_interval(mins => purpose.buffer_after_minutes);
  duration interval := make_interval(mins => purpose.duration_minutes);
  earliest timestamptz := greatest(range_start,statement_timestamp() + make_interval(mins => purpose.minimum_notice_minutes));
  horizon timestamptz := statement_timestamp() + make_interval(days => purpose.booking_horizon_days);
  latest timestamptz := least(range_end,horizon);
  request_minutes integer := private.scheduling_request_timeout();
  now_at timestamptz := statement_timestamp();
  first_request timestamptz := greatest(earliest,now_at + make_interval(mins => request_minutes) + prep);
  result jsonb;
begin
  if range_start is null or range_end is null or range_end <= range_start
     or range_end - range_start > interval '62 days' or not isfinite(range_start) or not isfinite(range_end) then
    raise exception 'INVALID_BOOKING_RANGE' using errcode = '22023';
  end if;
  if latest <= earliest then return '[]'::jsonb; end if;

  with eligible_hosts as materialized (
    select h.*,private.scheduling_open_windows(h.user_id,
      case when request_minutes is null then earliest - before_slot else now_at - prep end,
      case when request_minutes is null then latest + after_slot else horizon + after_slot end) as opened
    from private.scheduling_hosts_for(purpose,selected_host) h
    where (preview_advocate and h.host_type = 'founder')
      or (not preview_advocate and private.scheduling_booker_is_eligible(purpose,h.user_id,h.host_type))
  ), candidates as (
    select h.user_id,h.display_name,h.time_zone,slot.at,'instant'::text booking_mode
    from eligible_hosts h cross join lateral unnest(h.opened) w(opened)
    cross join lateral (
      select lower(w.opened) + before_slot as first_slot,upper(w.opened) - duration - after_slot as last_slot
    ) window_limits
    cross join lateral generate_series(
      window_limits.first_slot + greatest(0,ceil(extract(epoch from (earliest - window_limits.first_slot)) / 900)) * interval '15 minutes',
      least(latest - duration,window_limits.last_slot),interval '15 minutes'
    ) slot(at)
    union all
    select h.user_id,h.display_name,h.time_zone,slot.at,'request'::text
    from eligible_hosts h cross join lateral generate_series(
      date_bin(interval '15 minutes',first_request + interval '15 minutes' - interval '1 microsecond','1970-01-01 UTC'::timestamptz),
      latest - duration,interval '15 minutes'
    ) slot(at)
    where request_minutes is not null
      and h.opened && tstzrange(now_at,horizon,'[)')
      and not (h.opened && tstzrange(slot.at,slot.at + duration + after_slot,'[)'))
  )
  select coalesce(jsonb_agg(to_jsonb(slots) order by starts_at,host_name,host_user_id),'[]'::jsonb)
  into result
  from (
    select c.user_id host_user_id,c.display_name host_name,c.at starts_at,c.at + duration ends_at,c.time_zone,c.booking_mode
    from candidates c
    where c.at - prep >= now_at
      and not private.scheduling_is_explicitly_closed(c.user_id,tstzrange(c.at - prep,c.at + duration + after_slot,'[)'))
      and not exists (
      select 1 from private.scheduling_host_reservations r where r.host_user_id = c.user_id
        and r.occupied && tstzrange(c.at - prep,c.at + duration + after_slot,'[)')
    )
    and private.scheduling_under_daily_limit(purpose,c.user_id,c.at,c.time_zone)
  ) slots;
  return result;
end;
$$;

create or replace function private.scheduling_slots(
  purpose public.scheduling_purposes,range_start timestamptz,range_end timestamptz,selected_host uuid
)
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.scheduling_slots_for_actor(purpose,range_start,range_end,selected_host,true)
$$;

create or replace function private.scheduling_access()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('advocate',private.scheduling_is_advocate(),'configure',private.scheduling_can_configure(),
    'book',private.scheduling_can_book_as(array['advocate','founder','admin','coach']) or (
      private.scheduling_can_book_purpose(array['client']) and exists (
        select 1 from public.scheduling_purposes p
        cross join lateral private.scheduling_hosts_for(p,null) h
        where p.active and 'client' = any(p.bookable_by) and h.host_type = 'coach'
          and private.scheduling_booker_is_eligible(p,h.user_id,h.host_type)
      )
    ),
    'manage_bookers',private.scheduling_active_host(private.scheduling_actor()))
$$;

create or replace function private.scheduling_list_purposes()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if private.scheduling_actor() is null then
    raise exception 'SCHEDULING_SIGN_IN_REQUIRED' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',p.id,'purpose_key',p.purpose_key,'title',p.title,'description',p.description,
      'duration_minutes',p.duration_minutes,'required_participants',p.required_participants,
      'location',p.location,'preparation_questions',p.preparation_questions,'hosts',eligibility.hosts
    ) order by p.title),'[]'::jsonb)
    from public.scheduling_purposes p
    cross join lateral (
      select coalesce(jsonb_agg(to_jsonb(h) order by h.display_name,h.user_id),'[]'::jsonb) hosts
      from private.scheduling_hosts_for(p,null) h
      where private.scheduling_booker_is_eligible(p,h.user_id,h.host_type)
    ) eligibility
    where p.active and (private.scheduling_can_book_purpose(p.bookable_by) or eligibility.hosts <> '[]'::jsonb)
  );
end;
$$;

create or replace function private.scheduling_list_slots(
  p_purpose_id uuid,p_range_start timestamptz,p_range_end timestamptz,p_host_user_id uuid
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  purpose public.scheduling_purposes;
begin
  select * into purpose from public.scheduling_purposes p
  where p.id = p_purpose_id and p.active and (private.scheduling_can_book_purpose(p.bookable_by) or exists (
    select 1 from private.scheduling_hosts_for(p,p_host_user_id) h
    where private.scheduling_booker_is_eligible(p,h.user_id,h.host_type)
  ));
  if not found then raise exception 'PURPOSE_UNAVAILABLE' using errcode = '42501'; end if;
  return private.scheduling_slots_for_actor(purpose,p_range_start,p_range_end,p_host_user_id,false);
end;
$$;

create function private.scheduling_confirm_booking(
  booking public.scheduling_bookings,client_user uuid,required_participants text[],follow_up_tasks jsonb,reminders jsonb
)
returns void language plpgsql set search_path = '' as $$
begin
  insert into public.scheduling_booking_participants(booking_id,participant_role,user_id,display_name,email)
  values (booking.id,'host',booking.host_user_id,booking.host_name,null),
         (booking.id,'client',client_user,booking.client_name,booking.client_email);
  if 'advocate' = any(required_participants) then
    insert into public.scheduling_booking_participants(booking_id,participant_role,user_id,display_name)
    values (booking.id,'advocate',booking.advocate_user_id,coalesce(
      (select a.display_name from public.scheduling_advocates a where a.user_id = booking.advocate_user_id),
      (select s.display_name from public.staff_access s where s.user_id = booking.advocate_user_id),
      'Health Advocate'
    ));
  end if;

  insert into public.scheduling_booking_tasks(booking_id,assigned_to,title,due_at,instructions)
  select booking.id,
         case when task->>'assignee_role' = 'host' then booking.host_user_id else booking.advocate_user_id end,
         task->>'title',booking.ends_at + make_interval(mins => (task->>'due_offset_minutes')::int),
         nullif(task->>'instructions','')
  from jsonb_array_elements(follow_up_tasks) task;

  insert into public.member_notifications(user_id,notification_type,title,body,link_url,source_type,source_id)
  select recipient,'scheduling_booking_confirmed',booking.purpose_title || ' confirmed',
         'Your call is scheduled for ' || to_char(booking.starts_at at time zone booking.time_zone,'Mon FMDD, YYYY at FMHH12:MI AM')
         || ' (' || booking.time_zone || ').',
         case
           when recipient = booking.host_user_id then '/portal/#calendar'
           when recipient = booking.advocate_user_id then '/portal/scheduling.html'
           else '/member/'
         end,
         'scheduling_booking',booking.id
  from (select distinct recipient from unnest(array[booking.advocate_user_id,booking.host_user_id,client_user]) recipient
        where recipient is not null) confirmed;

  insert into private.scheduling_reminders(booking_id,user_id,due_at)
  select distinct booking.id,recipient,booking.starts_at - make_interval(mins => (reminder->>'minutes_before')::int)
  from jsonb_array_elements(reminders) reminder
  cross join unnest(array[booking.advocate_user_id,booking.host_user_id,client_user]) recipient
  where recipient is not null and booking.starts_at - make_interval(mins => (reminder->>'minutes_before')::int) > statement_timestamp();

end;
$$;

create function private.scheduling_notify_request(booking public.scheduling_bookings,p_event text)
returns void language sql set search_path = '' as $$
  insert into public.member_notifications(user_id,notification_type,title,body,link_url,source_type,source_id)
  select
    case when p_event = 'scheduling_booking_request' then booking.host_user_id else booking.advocate_user_id end,
    p_event,
    case p_event when 'scheduling_booking_request' then 'New booking request'
      when 'scheduling_booking_declined' then 'Booking request declined'
      else 'Booking request expired' end,
    case when p_event = 'scheduling_booking_request'
      then 'Review your pending ' || booking.purpose_title || ' request.'
      else 'Pick an available time in the host''s open blocks.' end,
    case when p_event = 'scheduling_booking_request' then '/portal/#calendar'
      when exists (select 1 from public.staff_access s where s.user_id = booking.advocate_user_id
        and s.status = 'active' and s.onboarding_status = 'complete') then '/portal/?open=1#calendar'
      else '/portal/scheduling.html?open=1' end,
    'scheduling_booking_request',booking.id
  on conflict (user_id,notification_type,source_type,source_id) where source_id is not null do nothing
$$;

create or replace function private.scheduling_booking(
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
  configured_start timestamptz;
  open_windows tstzmultirange;
  request_window integer;
  expires_at timestamptz;
  current_time_at timestamptz;
  constraint_name text;
begin
  -- Lock the purpose, then the host, in the same order as configuration changes.
  perform pg_advisory_xact_lock_shared(127941,hashtext(p_purpose_id::text));
  perform pg_advisory_xact_lock(127942,hashtext(p_host_user_id::text));

  select * into purpose from public.scheduling_purposes p
  where p.id = p_purpose_id and p.active and (private.scheduling_can_book_purpose(p.bookable_by) or
    (private.scheduling_is_founder() and exists (select 1
      from private.scheduling_hosts_for(p,p_host_user_id) h where h.host_type = 'coach')));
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
  if not private.scheduling_booker_is_eligible(purpose,host.user_id,host.host_type) then
    raise exception 'BOOKER_INELIGIBLE' using errcode = '42501';
  end if;
  booking_end := p_starts_at + make_interval(mins => purpose.duration_minutes);
  configured_start := p_starts_at - make_interval(mins => purpose.buffer_before_minutes);
  busy_start := p_starts_at - make_interval(mins => greatest(purpose.duration_minutes,purpose.buffer_before_minutes));
  busy_end := booking_end + make_interval(mins => purpose.buffer_after_minutes);
  if booking_end > statement_timestamp() + make_interval(days => purpose.booking_horizon_days)
     or busy_start < clock_timestamp()
     or private.scheduling_is_explicitly_closed(host.user_id,tstzrange(busy_start,busy_end,'[)')) then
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
  open_windows := private.scheduling_open_windows(host.user_id,configured_start,busy_end);
  if not exists (
    select 1 from unnest(open_windows) w(opened)
    where w.opened @> tstzrange(configured_start,busy_end,'[)')
      and mod(extract(epoch from (configured_start - lower(w.opened))),900) = 0
  ) then
    request_window := private.scheduling_request_timeout();
    current_time_at := clock_timestamp();
    expires_at := current_time_at + make_interval(mins => request_window);
    if request_window is null or busy_start < expires_at
      or date_bin(interval '15 minutes',p_starts_at,'1970-01-01 UTC'::timestamptz) <> p_starts_at
      or open_windows && tstzrange(p_starts_at,busy_end,'[)')
      or not (private.scheduling_open_windows(host.user_id,current_time_at,
        current_time_at + make_interval(days => purpose.booking_horizon_days))
        && tstzrange(current_time_at,current_time_at + make_interval(days => purpose.booking_horizon_days),'[)')) then
      raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
    end if;
  end if;

  -- Link only an active account matched to the verified signed-in client or to the booker's verified referral.
  select ca.user_id into client_user
  from public.referral_profiles rp
  join public.referrals ref on ref.referrer_contact_id = rp.contact_id
  join public.contacts c on c.id = ref.referred_contact_id
  join public.client_access ca on ca.contact_id = c.id
  join auth.users u on u.id = ca.user_id
  where rp.user_id = actor and rp.status = 'active' and ca.status = 'active' and lower(c.email) = client_address
    and lower(u.email) = client_address and u.email_confirmed_at is not null
  order by ca.user_id limit 1;
  if client_user is null and private.scheduling_can_book_purpose(array['client']) then
    select ca.user_id into client_user
    from public.client_access ca join auth.users u on u.id = ca.user_id
    where ca.user_id = actor and ca.status = 'active' and u.email_confirmed_at is not null
      and lower(u.email) = client_address;
  end if;

  insert into public.scheduling_bookings(
    purpose_id,purpose_title,host_user_id,host_name,advocate_user_id,starts_at,ends_at,occupied_start,occupied_end,
    time_zone,client_name,client_email,location,meeting_url,notes,answers,status,open_window_start,request_expires_at
  ) values (
    purpose.id,purpose.title,host.user_id,host.display_name,actor,p_starts_at,booking_end,busy_start,busy_end,
    host.time_zone,client_display_name,client_address,
    case when expires_at is null then purpose.location end,case when expires_at is null then purpose.meeting_url end,
    booking_notes,booking_answers,case when expires_at is null then 'scheduled' else 'requested' end,
    configured_start,expires_at
  ) returning * into booking;

  if expires_at is null then
    perform private.scheduling_confirm_booking(booking,client_user,purpose.required_participants,
      purpose.follow_up_tasks,purpose.reminders);
  else
    insert into private.scheduling_request_payloads(booking_id,client_user_id,required_participants,
      follow_up_tasks,reminders,location,meeting_url)
    values (booking.id,client_user,purpose.required_participants,purpose.follow_up_tasks,purpose.reminders,
      purpose.location,purpose.meeting_url);
    perform private.scheduling_notify_request(booking,'scheduling_booking_request');
  end if;

  return jsonb_build_object(
    'id',booking.id,'host_user_id',booking.host_user_id,'host_name',booking.host_name,
    'starts_at',booking.starts_at,'ends_at',booking.ends_at,'status',booking.status,
    'location',booking.location,'meeting_url',booking.meeting_url,'request_expires_at',booking.request_expires_at
  );
exception when exclusion_violation then
  get stacked diagnostics constraint_name = CONSTRAINT_NAME;
  if constraint_name = 'scheduling_host_no_overlap' then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
  end if;
  raise;
end;
$$;

create function private.scheduling_list_requests()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := private.scheduling_actor();
begin
  if actor is null then raise exception 'SCHEDULING_SIGN_IN_REQUIRED' using errcode = '42501'; end if;
  return (
    select coalesce(jsonb_agg(requests.item order by requests.pending desc,requests.starts_at desc),'[]'::jsonb)
    from (
      select b.starts_at,b.status = 'requested' as pending,jsonb_build_object(
        'id',b.id,'purpose_id',b.purpose_id,'purpose_title',b.purpose_title,
        'host_user_id',b.host_user_id,'host_display_name',b.host_name,'advocate_user_id',b.advocate_user_id,
        'requester_display_name',coalesce(a.display_name,s.display_name,'Booker'),
        'starts_at',b.starts_at,'ends_at',b.ends_at,'time_zone',b.time_zone,
        'status',b.status,'request_expires_at',b.request_expires_at,
        'can_decide',b.host_user_id = actor and private.scheduling_active_host(actor)
          and b.status = 'requested' and b.request_expires_at > statement_timestamp()
      ) as item
      from public.scheduling_bookings b
      left join public.scheduling_advocates a on a.user_id = b.advocate_user_id
      left join public.staff_access s on s.user_id = b.advocate_user_id
      where b.request_expires_at is not null and actor in (b.host_user_id,b.advocate_user_id)
      order by pending desc,b.starts_at desc,b.id
      limit 100
    ) requests
  );
end;
$$;

-- Releasing the held reservation and writing the booker's notice are one transaction.
create function private.scheduling_decline_request(p_request_id uuid,p_expired boolean)
returns boolean language plpgsql set search_path = '' as $$
declare
  booking public.scheduling_bookings;
begin
  update public.scheduling_bookings b
  set status = case when p_expired then 'auto_declined' else 'declined' end,updated_at = clock_timestamp()
  where b.id = p_request_id and b.status = 'requested' and b.request_expires_at is not null
  returning b.* into booking;
  if not found then return false; end if;
  delete from private.scheduling_request_payloads where booking_id = booking.id;
  perform private.scheduling_notify_request(booking,
    case when p_expired then 'scheduling_booking_auto_declined' else 'scheduling_booking_declined' end);
  return true;
end;
$$;

create function private.scheduling_expire_requests()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  due_id uuid;
  expired_count integer := 0;
begin
  for due_id in
    select b.id from public.scheduling_bookings b
    where b.status = 'requested' and b.request_expires_at <= statement_timestamp()
    order by b.request_expires_at,b.id limit 500 for update skip locked
  loop
    if private.scheduling_decline_request(due_id,true) then expired_count := expired_count + 1; end if;
  end loop;
  return expired_count;
end;
$$;

create function private.scheduling_decide_request(p_request_id uuid,p_approve boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.scheduling_actor();
  booking public.scheduling_bookings;
  payload private.scheduling_request_payloads;
  host_type text;
begin
  if p_approve is null or not private.scheduling_active_host(actor) then
    raise exception 'SCHEDULING_HOST_REQUIRED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(127942,hashtext(actor::text));
  if not private.scheduling_active_host(actor) then
    raise exception 'SCHEDULING_HOST_REQUIRED' using errcode = '42501';
  end if;
  select b.* into booking from public.scheduling_bookings b
  where b.id = p_request_id and b.host_user_id = actor and b.request_expires_at is not null
  for update;
  if not found then raise exception 'REQUEST_UNAVAILABLE' using errcode = '42501'; end if;
  if booking.status <> 'requested' then
    return jsonb_build_object('id',booking.id,'status',booking.status);
  end if;

  if booking.request_expires_at <= clock_timestamp() then
    perform private.scheduling_decline_request(booking.id,true);
    return jsonb_build_object('id',booking.id,'status','auto_declined');
  end if;
  if not p_approve then
    perform private.scheduling_decline_request(booking.id,false);
    return jsonb_build_object('id',booking.id,'status','declined');
  end if;

  select h.host_type into host_type from public.scheduling_hosts h where h.user_id = actor;
  if not (host_type = 'coach' and exists (
    select 1 from public.scheduling_hosts h where h.user_id = booking.advocate_user_id
      and h.host_type = 'founder' and private.scheduling_active_host(h.user_id)
  )) and (not private.scheduling_booker_is_enabled(actor,booking.advocate_user_id)
    or (host_type = 'coach' and not exists (
      select 1 from private.scheduling_coach_bookers(actor) b where b.user_id = booking.advocate_user_id
    ))) then
    raise exception 'BOOKER_INELIGIBLE' using errcode = '42501';
  end if;
  if private.scheduling_is_explicitly_closed(actor,tstzrange(booking.occupied_start,booking.occupied_end,'[)'))
     or exists (
       select 1 from private.scheduling_host_reservations r where r.host_user_id = actor
         and r.occupied && tstzrange(booking.occupied_start,booking.occupied_end,'[)')
         and (r.source,r.source_id) <> ('scheduling_bookings',booking.id)
     ) then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
  end if;

  select * into strict payload from private.scheduling_request_payloads p where p.booking_id = booking.id;
  if booking.request_expires_at <= clock_timestamp() or booking.occupied_start < clock_timestamp() then
    perform private.scheduling_decline_request(booking.id,true);
    return jsonb_build_object('id',booking.id,'status','auto_declined');
  end if;
  update public.scheduling_bookings b set status = 'scheduled',updated_at = clock_timestamp(),
    location = payload.location,meeting_url = payload.meeting_url
  where b.id = booking.id returning b.* into booking;
  perform private.scheduling_confirm_booking(booking,payload.client_user_id,payload.required_participants,
    payload.follow_up_tasks,payload.reminders);
  delete from private.scheduling_request_payloads where booking_id = booking.id;
  return jsonb_build_object('id',booking.id,'status',booking.status);
end;
$$;

create function public.rva_scheduling_list_requests()
returns jsonb language sql stable set search_path = '' as $$
  select private.scheduling_list_requests()
$$;

create function public.rva_scheduling_decide_request(p_request_id uuid,p_approve boolean)
returns jsonb language sql set search_path = '' as $$
  select private.scheduling_decide_request(p_request_id,p_approve)
$$;

create function public.rva_scheduling_list_bookers()
returns jsonb language sql stable set search_path = '' as $$
  select private.scheduling_list_bookers()
$$;

create function public.rva_scheduling_set_booker(p_booker_user_id uuid,p_enabled boolean)
returns boolean language sql set search_path = '' as $$
  select private.scheduling_set_booker(p_booker_user_id,p_enabled)
$$;

-- Existing notification policies allow staff reads. Request notices are recipient-only.
create policy scheduling_request_notifications_recipient on public.member_notifications as restrictive
  for select to authenticated using (
    source_type is distinct from 'scheduling_booking_request' or user_id = (select auth.uid())
  );

-- The baseline queue records a blocked delivery even when a device has no token.
-- This keeps its website notification and the booking request independent of device enrollment.
alter table public.push_delivery_jobs alter column push_token drop not null;
alter table public.push_delivery_jobs add constraint push_delivery_jobs_token_or_blocked
  check (push_token is not null or (status = 'blocked' and block_reason is not null
    and block_reason in ('device_push_disabled','missing_push_token')));

-- Local fixture databases can run expiry directly. Managed databases use the existing pg_cron extension.
do $schedule$
begin
  if to_regclass('cron.job') is not null then
    perform cron.schedule('rva-d10-expire-booking-requests','* * * * *','select private.scheduling_expire_requests()');
  end if;
end;
$schedule$;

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
      and (b.request_expires_at is null or b.status not in ('requested','declined','auto_declined'))
    order by b.starts_at, b.id;
end;
$$;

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
      and (b.request_expires_at is null or b.status = 'scheduled')
      and private.scheduling_calendar_manage(b.host_user_id)
    returning b.id into updated_id;
  if updated_id is null then
    raise exception using errcode = '42501', message = 'Appointment changed or is unavailable.';
  end if;
  return updated_id;
end;
$$;

create or replace function private.scheduling_conflicts(host_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with upcoming as (
    select j.id,j.scheduled_start,j.scheduled_end,j.appointment_type,
      coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Unnamed client') person_name,r.occupied,false request_outside_open
    from private.scheduling_host_reservations r
      join public.journey_appointments j on r.source = 'journey_appointments' and r.source_id = j.id
      join public.contacts c on j.contact_id = c.id
    where r.host_user_id = host_id and j.scheduled_start >= statement_timestamp()
    union all
    select k.id,k.scheduled_start,k.scheduled_end,'coaching_session',
      coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Unnamed client'),r.occupied,false
    from private.scheduling_host_reservations r
      join public.coaching_sessions k on r.source = 'coaching_sessions' and r.source_id = k.id
      join public.contacts c on k.contact_id = c.id
    where r.host_user_id = host_id and k.scheduled_start >= statement_timestamp()
    union all
    select b.id,b.starts_at,b.ends_at,b.purpose_title,b.client_name,
      case when b.request_expires_at is not null then r.occupied
        else tstzrange(coalesce(b.open_window_start,lower(r.occupied)),upper(r.occupied),'[)') end,
      b.request_expires_at is not null
    from private.scheduling_host_reservations r
      join public.scheduling_bookings b on r.source = 'scheduling_bookings' and r.source_id = b.id
    where r.host_user_id = host_id and b.starts_at >= statement_timestamp()
  )
  select coalesce(jsonb_agg(to_jsonb(u) - 'occupied' - 'request_outside_open' order by u.scheduled_start,u.id),'[]')
  from upcoming u where case when u.request_outside_open
    then private.scheduling_is_explicitly_closed(host_id,u.occupied)
    else not (private.scheduling_open_windows(host_id,lower(u.occupied),upper(u.occupied)) @> u.occupied) end
$$;

-- Internal helpers are not API entry points. Invoke the authorized private routines through the public invoker RPCs.
revoke all on function private.scheduling_request_timeout(),private.scheduling_active_host(uuid),
  private.scheduling_coach_bookers(uuid),private.scheduling_booker_is_enabled(uuid,uuid),
  private.scheduling_can_book_purpose(text[]),
  private.scheduling_booker_is_eligible(public.scheduling_purposes,uuid,text),private.scheduling_host_bookers(uuid),
  private.scheduling_is_explicitly_closed(uuid,tstzrange),
  private.scheduling_slots_for_actor(public.scheduling_purposes,timestamptz,timestamptz,uuid,boolean),
  private.scheduling_confirm_booking(public.scheduling_bookings,uuid,text[],jsonb,jsonb),
  private.scheduling_notify_request(public.scheduling_bookings,text),private.scheduling_decline_request(uuid,boolean),
  private.scheduling_expire_requests()
  from public,anon,authenticated;

grant execute on function private.scheduling_expire_requests() to service_role;

revoke all on function private.scheduling_list_requests(),private.scheduling_decide_request(uuid,boolean),
  private.scheduling_list_bookers(),private.scheduling_set_booker(uuid,boolean),
  public.rva_scheduling_list_requests(),public.rva_scheduling_decide_request(uuid,boolean),
  public.rva_scheduling_list_bookers(),public.rva_scheduling_set_booker(uuid,boolean) from public,anon,authenticated;

grant execute on function private.scheduling_list_requests(),private.scheduling_decide_request(uuid,boolean),
  private.scheduling_list_bookers(),private.scheduling_set_booker(uuid,boolean),
  public.rva_scheduling_list_requests(),public.rva_scheduling_decide_request(uuid,boolean),
  public.rva_scheduling_list_bookers(),public.rva_scheduling_set_booker(uuid,boolean) to authenticated;

commit;
~~~

## supabase/rollbacks/20261130202000_d10_booking_policy.sql

[Verified source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/rollbacks/20261130202000_d10_booking_policy.sql)

~~~sql
-- Revert the D10 frontend before running this rollback. The Round 12 scheduler remains installed.
-- Resolve outstanding D10 requests or purpose role changes through the scheduler before retrying a blocked rollback.
begin;

lock table public.scheduling_purposes, public.scheduling_bookings, private.scheduling_request_payloads,
  private.scheduling_booking_policy, private.scheduling_booker_preferences,
  public.member_notifications, public.notification_delivery_jobs, public.push_delivery_jobs
  in access exclusive mode;

do $guard$
begin
  if exists (select 1 from private.scheduling_request_payloads)
     or exists (select 1 from public.scheduling_bookings
       where status = 'requested' and request_expires_at is not null) then
    raise exception 'D10_ROLLBACK_PENDING_REQUESTS: Resolve outstanding D10 requests before rollback.';
  end if;
  if exists (select 1 from public.scheduling_purposes where 'client' = any(bookable_by)) then
    raise exception 'D10_ROLLBACK_CLIENT_PURPOSES: Review call purposes that allow clients to book before rollback.';
  end if;
end;
$guard$;

do $unschedule$
begin
  if to_regclass('cron.job') is not null then
    if exists (
      select 1 from cron.job where jobname = 'rva-d10-expire-booking-requests'
        and command = 'select private.scheduling_expire_requests()'
    ) then
      perform cron.unschedule('rva-d10-expire-booking-requests');
    end if;
  end if;
end;
$unschedule$;

-- The private archive retains D10 history and configuration. Push tokens are excluded.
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
begin
  insert into private.scheduling_rollback_archive(archive_id,source,record)
  select batch,'d10:booking_policy',to_jsonb(p) from private.scheduling_booking_policy p
  union all
  select batch,'d10:booker_preferences',to_jsonb(p) from private.scheduling_booker_preferences p
  union all
  select batch,'d10:terminal_request',to_jsonb(b) from public.scheduling_bookings b
  where b.status in ('declined','auto_declined')
  union all
  select batch,'d10:kept_booking_metadata',jsonb_build_object('id',b.id,
    'request_expires_at',b.request_expires_at,'open_window_start',b.open_window_start)
  from public.scheduling_bookings b where b.status not in ('declined','auto_declined')
    and (b.request_expires_at is not null or b.open_window_start is not null)
  union all
  select batch,'d10:request_notification',to_jsonb(n) from public.member_notifications n
  where n.source_type = 'scheduling_booking_request'
  union all
  select batch,'d10:request_delivery_job',to_jsonb(d) from public.notification_delivery_jobs d
  join public.member_notifications n on n.id = d.notification_id
  where n.source_type = 'scheduling_booking_request'
  union all
  select batch,'d10:request_or_tokenless_push_job',to_jsonb(d) - 'push_token'
  from public.push_delivery_jobs d join public.member_notifications n on n.id = d.notification_id
  where n.source_type = 'scheduling_booking_request' or d.push_token is null;
end;
$archive$;

-- Round 12 has no terminal request statuses. Archived requests are removed from the live scheduler.
-- Confirmed bookings, reservations, calendar entries, participants, and follow-up tasks remain.
delete from public.member_notifications where source_type = 'scheduling_booking_request';
delete from public.scheduling_bookings where status in ('declined','auto_declined');
delete from public.push_delivery_jobs where push_token is null;

drop policy scheduling_request_notifications_recipient on public.member_notifications;
alter table public.push_delivery_jobs
  drop constraint push_delivery_jobs_token_or_blocked,
  alter column push_token set not null;

-- Restore the prior function bodies and preserve their existing grants.

create or replace function private.scheduling_hosts_for(purpose public.scheduling_purposes, selected_host uuid)
returns table(user_id uuid, display_name text, host_type text, time_zone text)
language sql stable security definer set search_path = '' as $$
  select h.user_id,coalesce(nullif(btrim(s.display_name),''),'Scheduling host'),h.host_type,h.time_zone
  from public.scheduling_hosts h join public.staff_access s using (user_id)
  where h.active and s.status = 'active' and s.onboarding_status = 'complete'
    and (selected_host is null or h.user_id = selected_host)
    and case when cardinality(purpose.eligible_host_ids) = 0 then h.host_type = 'founder'
             else h.user_id = any(purpose.eligible_host_ids) end
$$;

create or replace function private.scheduling_under_daily_limit(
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

create or replace function private.scheduling_slots(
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

create or replace function private.scheduling_access()
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('advocate',private.scheduling_is_advocate(),'configure',private.scheduling_can_configure())
$$;

create or replace function private.scheduling_list_purposes()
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

create or replace function private.scheduling_list_slots(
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

create or replace function private.scheduling_booking(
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

create or replace function private.scheduling_conflicts(host_id uuid)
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


drop function public.rva_scheduling_list_requests();
drop function public.rva_scheduling_decide_request(uuid,boolean);
drop function public.rva_scheduling_list_bookers();
drop function public.rva_scheduling_set_booker(uuid,boolean);

drop function private.scheduling_list_requests();
drop function private.scheduling_decide_request(uuid,boolean);
drop function private.scheduling_expire_requests();
drop function private.scheduling_decline_request(uuid,boolean);
drop function private.scheduling_list_bookers();
drop function private.scheduling_set_booker(uuid,boolean);
drop function private.scheduling_confirm_booking(public.scheduling_bookings,uuid,text[],jsonb,jsonb);
drop function private.scheduling_notify_request(public.scheduling_bookings,text);
drop function private.scheduling_slots_for_actor(public.scheduling_purposes,timestamptz,timestamptz,uuid,boolean);
drop function private.scheduling_is_explicitly_closed(uuid,tstzrange);
drop function private.scheduling_booker_is_eligible(public.scheduling_purposes,uuid,text);
drop function private.scheduling_can_book_purpose(text[]);
drop function private.scheduling_host_bookers(uuid);
drop function private.scheduling_coach_bookers(uuid);
drop function private.scheduling_booker_is_enabled(uuid,uuid);
drop function private.scheduling_active_host(uuid);
drop function private.scheduling_request_timeout();

drop table private.scheduling_request_payloads;
drop table private.scheduling_booker_preferences;
drop table private.scheduling_booking_policy;
drop index public.scheduling_bookings_due_requests;
alter table public.scheduling_bookings
  drop constraint scheduling_bookings_status_check,
  add constraint scheduling_bookings_status_check
    check (status in ('requested','scheduled','completed','no_show','cancelled')),
  drop column request_expires_at,
  drop column open_window_start;

alter table public.scheduling_purposes
  drop constraint scheduling_purposes_bookable_by_check,
  add constraint scheduling_purposes_bookable_by_check check (
    cardinality(bookable_by) > 0 and bookable_by <@ array['advocate','founder','admin','coach']::text[]
  );

commit;
~~~

## supabase/migrations/20261130211614_d10_team_scheduling_hosts.sql

[Verified source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/migrations/20261130211614_d10_team_scheduling_hosts.sql)

~~~sql
begin;

-- Scheduling capability remains an explicit assignment to active, onboarded staff.
alter table public.scheduling_hosts
  add column require_booker_approval boolean not null default false,
  drop constraint scheduling_hosts_host_type_check,
  add constraint scheduling_hosts_host_type_check check (host_type in ('founder','coach','team')),
  add constraint scheduling_team_hosts_require_approval check (host_type <> 'team' or require_booker_approval);

create or replace function private.scheduling_booker_is_enabled(p_host uuid, p_booker uuid)
returns boolean language sql stable set search_path = '' as $$
  select coalesce(b.enabled,not h.require_booker_approval)
    and (h.host_type <> 'team' or exists (
      select 1 from private.scheduling_host_bookers(p_host) roster where roster.user_id = p_booker
    ))
  from public.scheduling_hosts h
  left join private.scheduling_booker_preferences b
    on b.host_user_id = h.user_id and b.booker_user_id = p_booker
  where h.user_id = p_host
$$;

create or replace function private.scheduling_host_bookers(p_host uuid)
returns table(user_id uuid,display_name text) language sql stable set search_path = '' as $$
  select b.user_id,coalesce(b.display_name,'Booker')
  from private.scheduling_coach_bookers(p_host) b
  where exists (select 1 from public.scheduling_hosts h where h.user_id = p_host and h.host_type = 'coach')
    and not exists (select 1 from public.scheduling_hosts h where h.user_id = b.user_id and h.host_type = 'founder' and h.active)
  union
  select a.user_id,a.display_name
  from private.project_task_advocates(p_host,true) a
  where exists (select 1 from public.scheduling_hosts h where h.user_id = p_host and h.host_type = 'founder')
  union
  select s.user_id,coalesce(nullif(btrim(s.display_name),''),'Staff member')
  from public.staff_access s
  where s.user_id <> p_host and s.status = 'active' and s.onboarding_status = 'complete'
    and (s.role in ('owner','admin','coach') or exists (
      select 1 from public.scheduling_hosts h where h.user_id = s.user_id and h.host_type = 'founder' and h.active
    ))
    and exists (select 1 from public.scheduling_hosts h where h.user_id = p_host and h.host_type = 'founder')
  union
  select b.booker_user_id,coalesce(nullif(btrim(s.display_name),''),a.display_name,'Staff member')
  from public.scheduling_hosts h
  join private.scheduling_booker_preferences b on b.host_user_id = h.user_id
  left join public.staff_access s on s.user_id = b.booker_user_id and s.status = 'active' and s.onboarding_status = 'complete'
  left join private.project_task_advocates(p_host,true) a on a.user_id = b.booker_user_id
  where h.user_id = p_host and h.host_type = 'team' and b.booker_user_id <> p_host
    and (s.user_id is not null or a.user_id is not null)
$$;

create or replace function private.scheduling_hosts_for(purpose public.scheduling_purposes,selected_host uuid)
returns table(user_id uuid, display_name text, host_type text, time_zone text)
language sql stable security definer set search_path = '' as $$
  select h.user_id,coalesce(nullif(btrim(s.display_name),''),'Scheduling host'),h.host_type,h.time_zone
  from public.scheduling_hosts h join public.staff_access s using (user_id)
  where h.active and s.status = 'active' and s.onboarding_status = 'complete'
    and (selected_host is null or h.user_id = selected_host)
    and case when cardinality(purpose.eligible_host_ids) = 0 then h.host_type = 'founder'
      else h.user_id = any(purpose.eligible_host_ids) end
$$;

commit;
~~~

## supabase/rollbacks/20261130211614_d10_team_scheduling_hosts.sql

[Verified source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/rollbacks/20261130211614_d10_team_scheduling_hosts.sql)

~~~sql
begin;

lock table public.scheduling_hosts in access exclusive mode;
do $$
begin
  if exists (select 1 from public.scheduling_hosts where host_type = 'team' or require_booker_approval) then
    raise exception 'D10_TEAM_ROLLBACK_CONFIGURED_HOSTS: Retire team host capabilities and review opt-in booker policies before rollback.';
  end if;
end;
$$;

create or replace function private.scheduling_booker_is_enabled(p_host uuid, p_booker uuid)
returns boolean language sql stable set search_path = '' as $$
  select coalesce((select enabled from private.scheduling_booker_preferences
    where host_user_id = p_host and booker_user_id = p_booker),true)
$$;

create or replace function private.scheduling_host_bookers(p_host uuid)
returns table(user_id uuid,display_name text) language sql stable set search_path = '' as $$
  select b.user_id,coalesce(b.display_name,'Booker')
  from private.scheduling_coach_bookers(p_host) b
  where exists (select 1 from public.scheduling_hosts h where h.user_id = p_host and h.host_type = 'coach')
    and not exists (select 1 from public.scheduling_hosts h where h.user_id = b.user_id and h.host_type = 'founder' and h.active)
  union
  select a.user_id,a.display_name
  from private.project_task_advocates(p_host,true) a
  where exists (select 1 from public.scheduling_hosts h where h.user_id = p_host and h.host_type = 'founder')
  union
  select s.user_id,coalesce(nullif(btrim(s.display_name),''),'Staff member')
  from public.staff_access s
  where s.user_id <> p_host and s.status = 'active' and s.onboarding_status = 'complete'
    and (s.role in ('owner','admin','coach') or exists (
      select 1 from public.scheduling_hosts h where h.user_id = s.user_id and h.host_type = 'founder' and h.active
    ))
    and exists (select 1 from public.scheduling_hosts h where h.user_id = p_host and h.host_type = 'founder')
$$;

create or replace function private.scheduling_hosts_for(purpose public.scheduling_purposes,selected_host uuid)
returns table(user_id uuid, display_name text, host_type text, time_zone text)
language sql stable security definer set search_path = '' as $$
  select h.user_id,coalesce(nullif(btrim(s.display_name),''),'Scheduling host'),h.host_type,h.time_zone
  from public.scheduling_hosts h join public.staff_access s using (user_id)
  where h.active and s.status = 'active' and s.onboarding_status = 'complete'
    and (selected_host is null or h.user_id = selected_host)
    and (cardinality(purpose.eligible_host_ids) = 0 or h.user_id = any(purpose.eligible_host_ids))
$$;

alter table public.scheduling_hosts
  drop constraint scheduling_team_hosts_require_approval,
  drop constraint scheduling_hosts_host_type_check,
  add constraint scheduling_hosts_host_type_check check (host_type in ('founder','coach')),
  drop column require_booker_approval;

commit;
~~~

## supabase/migrations/20261130224709_d10_advocate_team_hosts.sql

[Verified source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/migrations/20261130224709_d10_advocate_team_hosts.sql)

~~~sql
begin;

-- Keep the original staff cascade and require a separate, explicit team-host
-- assignment for an approved Health Advocate without a staff account.
alter table public.scheduling_hosts
  drop constraint scheduling_hosts_user_id_fkey,
  add column identity_kind text not null default 'staff',
  add column staff_identity_id uuid generated always as (
    case when identity_kind = 'staff' then user_id end
  ) stored,
  add constraint scheduling_hosts_identity_kind_check
    check (identity_kind = 'staff' or (identity_kind = 'advocate' and host_type = 'team')),
  add constraint scheduling_hosts_user_id_fkey
    foreign key (user_id) references auth.users(id) on delete cascade,
  add constraint scheduling_hosts_staff_identity_id_fkey
    foreign key (staff_identity_id) references public.staff_access(user_id) on delete cascade;

-- This directory is used only inside the existing scoped scheduling functions.
-- Managed deployments reuse the current Health Advocate authority and the
-- fixture builds reuse the active scheduling advocate registry.
create function private.scheduling_rostered_hosts(p_host uuid)
returns table(user_id uuid,display_name text,host_type text,time_zone text)
language sql stable set search_path = '' as $$
  with advocate_hosts as materialized (
    select h.user_id,h.host_type,h.time_zone
    from public.scheduling_hosts h
    where h.active and h.identity_kind = 'advocate'
      and (p_host is null or h.user_id = p_host)
  ), current_advocates as (
    select directory.user_id,min(directory.display_name) as display_name
    from private.project_task_advocates(p_host,true) directory
    where (p_host is null or directory.user_id = p_host)
      and exists (select 1 from advocate_hosts)
    group by directory.user_id
  )
  select h.user_id,coalesce(nullif(btrim(s.display_name),''),'Scheduling host'),h.host_type,h.time_zone
  from public.scheduling_hosts h join public.staff_access s on s.user_id = h.staff_identity_id
  where h.active and s.status = 'active' and s.onboarding_status = 'complete'
    and (p_host is null or h.user_id = p_host)
  union all
  select h.user_id,a.display_name,h.host_type,h.time_zone
  from advocate_hosts h join current_advocates a using (user_id)
$$;

revoke all on function private.scheduling_rostered_hosts(uuid) from public,anon,authenticated;

create or replace function private.scheduling_active_host(p_host uuid)
returns boolean language sql stable set search_path = '' as $$
  select p_host is not null and exists (select 1 from private.scheduling_rostered_hosts(p_host))
$$;

create or replace function private.scheduling_open_windows(host_id uuid, lower_at timestamptz, upper_at timestamptz)
returns tstzmultirange language sql stable security definer set search_path = '' as $$
  with host as (
    select h.time_zone from private.scheduling_rostered_hosts(host_id) h
    where host_id is not null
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

create or replace function private.scheduling_hosts_for(purpose public.scheduling_purposes,selected_host uuid)
returns table(user_id uuid, display_name text, host_type text, time_zone text)
language sql stable security definer set search_path = '' as $$
  select h.user_id,h.display_name,h.host_type,h.time_zone
  from private.scheduling_rostered_hosts(selected_host) h
  where case when cardinality(purpose.eligible_host_ids) = 0 then h.host_type = 'founder'
      else h.user_id = any(purpose.eligible_host_ids) end
$$;

create or replace function private.scheduling_get_config()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.scheduling_can_configure() then
    raise exception 'SCHEDULING_CONFIGURATION_FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'hosts',(
      select coalesce(jsonb_agg(jsonb_build_object(
        'user_id',h.user_id,'display_name',h.display_name,'host_type',h.host_type,'time_zone',h.time_zone,
        'can_edit',private.scheduling_can_edit_host(h.user_id)
      ) order by h.display_name,h.user_id),'[]')
      from private.scheduling_rostered_hosts(null) h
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

-- Keep the confirmed, request and reminder links usable for non-staff hosts.
-- The push queue receives the same link when its existing AFTER INSERT trigger runs.
create function private.scheduling_route_advocate_host_notice()
returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.scheduling_hosts h
    where h.user_id = new.user_id and h.identity_kind = 'advocate'
  ) and not exists (
    select 1 from public.staff_access s
    where s.user_id = new.user_id and s.status = 'active' and s.onboarding_status = 'complete'
  ) then
    new.link_url := '/portal/scheduling.html';
  end if;
  return new;
end;
$$;

revoke all on function private.scheduling_route_advocate_host_notice() from public,anon,authenticated;

create trigger scheduling_route_advocate_host_notice
before insert on public.member_notifications
for each row when (
  new.link_url = '/portal/#calendar' and new.source_type in (
    'scheduling_booking','scheduling_booking_request','scheduling_booking_reminder'
  )
)
execute function private.scheduling_route_advocate_host_notice();

commit;
~~~

## supabase/rollbacks/20261130224709_d10_advocate_team_hosts.sql

[Verified source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/rollbacks/20261130224709_d10_advocate_team_hosts.sql)

~~~sql
begin;

lock table public.scheduling_hosts in access exclusive mode;
do $$
begin
  if exists (select 1 from public.scheduling_hosts where identity_kind = 'advocate') then
    raise exception 'D10_ADVOCATE_TEAM_ROLLBACK_CONFIGURED_HOSTS: Review and retire scheduling-only team host assignments before rollback.';
  end if;
end;
$$;

drop trigger scheduling_route_advocate_host_notice on public.member_notifications;
drop function private.scheduling_route_advocate_host_notice();

create or replace function private.scheduling_active_host(p_host uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.scheduling_hosts h join public.staff_access s using (user_id)
    where h.user_id = p_host and h.active and s.status = 'active' and s.onboarding_status = 'complete'
  )
$$;

create or replace function private.scheduling_open_windows(host_id uuid, lower_at timestamptz, upper_at timestamptz)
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

create or replace function private.scheduling_hosts_for(purpose public.scheduling_purposes,selected_host uuid)
returns table(user_id uuid, display_name text, host_type text, time_zone text)
language sql stable security definer set search_path = '' as $$
  select h.user_id,coalesce(nullif(btrim(s.display_name),''),'Scheduling host'),h.host_type,h.time_zone
  from public.scheduling_hosts h join public.staff_access s using (user_id)
  where h.active and s.status = 'active' and s.onboarding_status = 'complete'
    and (selected_host is null or h.user_id = selected_host)
    and case when cardinality(purpose.eligible_host_ids) = 0 then h.host_type = 'founder'
      else h.user_id = any(purpose.eligible_host_ids) end
$$;

create or replace function private.scheduling_get_config()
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

drop function private.scheduling_rostered_hosts(uuid);

alter table public.scheduling_hosts
  drop constraint scheduling_hosts_staff_identity_id_fkey,
  drop constraint scheduling_hosts_identity_kind_check,
  drop constraint scheduling_hosts_user_id_fkey,
  drop column staff_identity_id,
  drop column identity_kind,
  add constraint scheduling_hosts_user_id_fkey
    foreign key (user_id) references public.staff_access(user_id) on delete cascade;

commit;
~~~

## supabase/migrations/20261201001949_d10_request_outcome_links.sql

[Verified source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/migrations/20261201001949_d10_request_outcome_links.sql)

~~~sql
begin;

-- Return a declined or expired request's booker to the same host and purpose.
-- The booking page resolves both identifiers through the signed-in catalog.
create or replace function private.scheduling_notify_request(booking public.scheduling_bookings,p_event text)
returns void language sql set search_path = '' as $$
  insert into public.member_notifications(user_id,notification_type,title,body,link_url,source_type,source_id)
  select
    case when p_event = 'scheduling_booking_request' then booking.host_user_id else booking.advocate_user_id end,
    p_event,
    case p_event when 'scheduling_booking_request' then 'New booking request'
      when 'scheduling_booking_declined' then 'Booking request declined'
      else 'Booking request expired' end,
    case when p_event = 'scheduling_booking_request'
      then 'Review your pending ' || booking.purpose_title || ' request.'
      else 'Pick an available time in the host''s open blocks.' end,
    case when p_event = 'scheduling_booking_request' then '/portal/#calendar'
      when exists (select 1 from public.staff_access s where s.user_id = booking.advocate_user_id
        and s.status = 'active' and s.onboarding_status = 'complete')
        then format('/portal/?open=1&purpose=%s&host=%s#calendar',booking.purpose_id,booking.host_user_id)
      else format('/portal/scheduling.html?open=1&purpose=%s&host=%s',booking.purpose_id,booking.host_user_id) end,
    'scheduling_booking_request',booking.id
  on conflict (user_id,notification_type,source_type,source_id) where source_id is not null do nothing
$$;

commit;
~~~

## supabase/rollbacks/20261201001949_d10_request_outcome_links.sql

[Verified source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/rollbacks/20261201001949_d10_request_outcome_links.sql)

~~~sql
begin;

create or replace function private.scheduling_notify_request(booking public.scheduling_bookings,p_event text)
returns void language sql set search_path = '' as $$
  insert into public.member_notifications(user_id,notification_type,title,body,link_url,source_type,source_id)
  select
    case when p_event = 'scheduling_booking_request' then booking.host_user_id else booking.advocate_user_id end,
    p_event,
    case p_event when 'scheduling_booking_request' then 'New booking request'
      when 'scheduling_booking_declined' then 'Booking request declined'
      else 'Booking request expired' end,
    case when p_event = 'scheduling_booking_request'
      then 'Review your pending ' || booking.purpose_title || ' request.'
      else 'Pick an available time in the host''s open blocks.' end,
    case when p_event = 'scheduling_booking_request' then '/portal/#calendar'
      when exists (select 1 from public.staff_access s where s.user_id = booking.advocate_user_id
        and s.status = 'active' and s.onboarding_status = 'complete') then '/portal/?open=1#calendar'
      else '/portal/scheduling.html?open=1' end,
    'scheduling_booking_request',booking.id
  on conflict (user_id,notification_type,source_type,source_id) where source_id is not null do nothing
$$;

commit;
~~~

## supabase/migrations/20261201073914_d10a_booking_request_timeout.sql

[Verified source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/supabase/migrations/20261201073914_d10a_booking_request_timeout.sql)

~~~sql
begin;

alter table private.scheduling_booking_policy
  add column request_auto_decline_minutes_before_d10a integer;

update private.scheduling_booking_policy
set request_auto_decline_minutes_before_d10a = request_auto_decline_minutes,
    request_auto_decline_minutes = 45
where singleton;

insert into private.scheduling_booking_policy (singleton, request_auto_decline_minutes)
values (true, 45)
on conflict (singleton) do nothing;

alter table private.scheduling_booking_policy
  alter column request_auto_decline_minutes set default 45,
  alter column request_auto_decline_minutes set not null,
  add constraint scheduling_booking_policy_d10a_timeout
    check (request_auto_decline_minutes = 45);

commit;
~~~

## supabase/rollbacks/20261201073914_d10a_booking_request_timeout.sql

[Verified source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/supabase/rollbacks/20261201073914_d10a_booking_request_timeout.sql)

~~~sql
begin;

alter table private.scheduling_booking_policy
  drop constraint scheduling_booking_policy_d10a_timeout,
  alter column request_auto_decline_minutes drop not null,
  alter column request_auto_decline_minutes drop default;

update private.scheduling_booking_policy
set request_auto_decline_minutes = request_auto_decline_minutes_before_d10a
where singleton;

alter table private.scheduling_booking_policy
  drop column request_auto_decline_minutes_before_d10a;

commit;
~~~

## supabase/migrations/20261201074308_scheduling_window_booking_controls.sql

[Verified source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/supabase/migrations/20261201074308_scheduling_window_booking_controls.sql)

~~~sql
begin;

alter table public.staff_availability_rules
  add column max_bookings integer check (max_bookings between 1 and 288),
  add column buffer_before_minutes integer check (buffer_before_minutes between 0 and 480),
  add column buffer_after_minutes integer check (buffer_after_minutes between 0 and 480),
  add column minimum_notice_minutes integer check (minimum_notice_minutes between 0 and 129600),
  add column booking_horizon_days integer check (booking_horizon_days between 1 and 366);

alter table public.staff_availability_exceptions
  add column time_zone text check (private.scheduling_valid_zone(time_zone) or time_zone is null),
  add column max_bookings integer check (max_bookings between 1 and 288),
  add column buffer_before_minutes integer check (buffer_before_minutes between 0 and 480),
  add column buffer_after_minutes integer check (buffer_after_minutes between 0 and 480),
  add column minimum_notice_minutes integer check (minimum_notice_minutes between 0 and 129600),
  add column booking_horizon_days integer check (booking_horizon_days between 1 and 366),
  add constraint staff_availability_closure_has_no_booking_controls
    check (exception_type <> 'unavailable' or
      (max_bookings,buffer_before_minutes,buffer_after_minutes,minimum_notice_minutes,booking_horizon_days) is null);

-- Retain each configured window's own limits and original occurrence for capacity.
-- Unconfigured spans keep the established merged availability behavior.
create function private.scheduling_open_window_options(
  host_id uuid, lower_at timestamptz, upper_at timestamptz
) returns table (
  opened tstzrange, occurrence tstzrange, time_zone text,
  max_bookings integer, buffer_before_minutes integer, buffer_after_minutes integer,
  minimum_notice_minutes integer, booking_horizon_days integer, priority integer, window_id uuid
) language sql stable set search_path = '' as $$
  with host as (
    select h.time_zone from private.scheduling_rostered_hosts(host_id) h
    where host_id is not null
  ), source_exceptions as materialized (
    select e.*, coalesce(e.time_zone,h.time_zone) as effective_zone
    from public.staff_availability_exceptions e cross join host h
    where e.user_id = host_id
      and e.starts_at < upper_at + interval '1 day' and e.ends_at > lower_at - interval '1 day'
  ), exception_ranges as (
    select
      coalesce(range_agg(tstzrange(e.starts_at,e.ends_at,'[)')) filter (
        where e.exception_type = 'unavailable'
      ),'{}'::tstzmultirange) closed,
      coalesce(range_agg(tstzrange(e.starts_at,e.ends_at,'[)')) filter (
        where e.exception_type in ('available','override') and (
          e.time_zone is not null or e.max_bookings is not null or e.buffer_before_minutes is not null
          or e.buffer_after_minutes is not null or e.minimum_notice_minutes is not null
          or e.booking_horizon_days is not null)
      ),'{}'::tstzmultirange) configured
    from source_exceptions e
  ), override_days as (
    select coalesce(range_agg(tstzrange(
      d.local_day at time zone e.effective_zone,
      (d.local_day + interval '1 day') at time zone e.effective_zone,'[)'
    )),'{}'::tstzmultirange) removed
    from source_exceptions e cross join lateral generate_series(
      (e.starts_at at time zone e.effective_zone)::date::timestamp,
      ((e.ends_at - interval '1 microsecond') at time zone e.effective_zone)::date::timestamp,
      interval '1 day'
    ) d(local_day)
    where e.exception_type = 'override'
  ), customized as materialized (
    select part.opened,w.occurrence,r.time_zone,r.max_bookings,r.buffer_before_minutes,
      r.buffer_after_minutes,r.minimum_notice_minutes,r.booking_horizon_days,1 priority,r.id window_id
    from public.staff_availability_rules r cross join host
    cross join exception_ranges x cross join override_days o
    cross join lateral generate_series(
      (lower_at at time zone r.time_zone)::date::timestamp,
      (upper_at at time zone r.time_zone)::date::timestamp,
      interval '1 day'
    ) d(local_day)
    cross join lateral unnest(private.scheduling_wall_window(
      d.local_day::date,r.start_time,r.end_time,r.time_zone
    )) w(occurrence)
    cross join lateral unnest(tstzmultirange(w.occurrence) - o.removed - x.closed - x.configured) part(opened)
    where r.user_id = host_id and r.active
      and extract(dow from d.local_day) = r.day_of_week
      and (r.effective_from is null or d.local_day::date >= r.effective_from)
      and (r.effective_until is null or d.local_day::date <= r.effective_until)
      and (r.max_bookings is not null or r.buffer_before_minutes is not null or r.buffer_after_minutes is not null
        or r.minimum_notice_minutes is not null or r.booking_horizon_days is not null)
    union all
    select part.opened,w.occurrence,e.effective_zone,e.max_bookings,e.buffer_before_minutes,
      e.buffer_after_minutes,e.minimum_notice_minutes,e.booking_horizon_days,0,e.id
    from source_exceptions e cross join exception_ranges x
    cross join lateral (select tstzrange(e.starts_at,e.ends_at,'[)') occurrence) w
    cross join lateral unnest(tstzmultirange(w.occurrence) - x.closed) part(opened)
    where e.exception_type in ('available','override') and (
      e.time_zone is not null or e.max_bookings is not null or e.buffer_before_minutes is not null
      or e.buffer_after_minutes is not null or e.minimum_notice_minutes is not null
      or e.booking_horizon_days is not null)
  )
  select c.* from customized c
  union all
  select legacy.opened,legacy.opened,host.time_zone,null,null,null,null,null,2,null
  from host
  cross join lateral unnest(
    private.scheduling_open_windows(host_id,lower_at,upper_at)
    - coalesce((select range_agg(c.opened) from customized c),'{}'::tstzmultirange)
  ) legacy(opened)
$$;

create function private.scheduling_window_under_capacity(
  host_id uuid, occurrence tstzrange, max_bookings integer, existing_start timestamptz default null
) returns boolean language sql stable set search_path = '' as $$
  select max_bookings is null or (
    select count(distinct r.logical_booking) < max_bookings
    from private.scheduling_host_reservations r
    left join public.scheduling_bookings b on r.source = 'scheduling_bookings' and r.source_id = b.id
    where r.host_user_id = host_id
      and r.occupied && occurrence
      and coalesce(b.starts_at,lower(r.occupied)) <@ occurrence
      and (existing_start is null or coalesce(b.starts_at,lower(r.occupied)) < existing_start)
  )
$$;

-- Both the listing and the reservation use the same minute-grid and buffer rules.
create function private.scheduling_slot_windows(
  purpose public.scheduling_purposes, host_id uuid, lower_at timestamptz, upper_at timestamptz
) returns table (
  opened tstzrange, occurrence tstzrange, time_zone text, max_bookings integer,
  configured_before interval, occupied_before interval, occupied_after interval,
  minimum_notice interval, booking_horizon interval, priority integer, window_id uuid
) language sql stable set search_path = '' as $$
  select w.opened,w.occurrence,w.time_zone,w.max_bookings,
    make_interval(mins => coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes)),
    make_interval(mins => greatest(purpose.duration_minutes,
      coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes))),
    make_interval(mins => coalesce(w.buffer_after_minutes,purpose.buffer_after_minutes)),
    make_interval(mins => coalesce(w.minimum_notice_minutes,purpose.minimum_notice_minutes)),
    make_interval(days => coalesce(w.booking_horizon_days,purpose.booking_horizon_days)),
    w.priority,w.window_id
  from private.scheduling_open_window_options(host_id,lower_at,upper_at) w
$$;

revoke all on function
  private.scheduling_open_window_options(uuid,timestamptz,timestamptz),
  private.scheduling_window_under_capacity(uuid,tstzrange,integer,timestamptz),
  private.scheduling_slot_windows(public.scheduling_purposes,uuid,timestamptz,timestamptz)
from public,anon,authenticated;

create or replace function private.scheduling_slots_for_actor(
  purpose public.scheduling_purposes,range_start timestamptz,range_end timestamptz,
  selected_host uuid,preview_advocate boolean
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  prep interval := make_interval(mins => greatest(purpose.duration_minutes,purpose.buffer_before_minutes));
  after_slot interval := make_interval(mins => purpose.buffer_after_minutes);
  duration interval := make_interval(mins => purpose.duration_minutes);
  now_at timestamptz := statement_timestamp();
  request_minutes integer := private.scheduling_request_timeout();
  request_horizon timestamptz := now_at + make_interval(days => purpose.booking_horizon_days);
  earliest_request timestamptz := greatest(range_start,
    now_at + make_interval(mins => purpose.minimum_notice_minutes),
    now_at + make_interval(mins => request_minutes) + prep);
  result jsonb;
begin
  if range_start is null or range_end is null or range_end <= range_start
     or range_end - range_start > interval '62 days' or not isfinite(range_start) or not isfinite(range_end) then
    raise exception 'INVALID_BOOKING_RANGE' using errcode = '22023';
  end if;
  if range_start >= now_at + interval '366 days' then return '[]'::jsonb; end if;

  with eligible_hosts as materialized (
    select h.*
    from private.scheduling_hosts_for(purpose,selected_host) h
    where (preview_advocate and h.host_type = 'founder')
      or (not preview_advocate and private.scheduling_booker_is_eligible(purpose,h.user_id,h.host_type))
  ), instant_candidates as (
    select h.user_id,h.display_name,w.time_zone,h.time_zone host_zone,slot.at,
      w.priority,w.window_id,w.occurrence,w.max_bookings,
      tstzrange(slot.at - w.occupied_before,slot.at + duration + w.occupied_after,'[)') occupied
    from eligible_hosts h
    cross join lateral private.scheduling_slot_windows(purpose,h.user_id,range_start - interval '1 day',
      least(range_end,now_at + interval '366 days') + interval '1 day') w
    cross join lateral (
      select lower(w.opened) + w.configured_before as first_slot,
        greatest(range_start,now_at + w.minimum_notice,now_at + w.occupied_before) as earliest
    ) limits
    cross join lateral generate_series(
      limits.first_slot + greatest(0,ceil(extract(epoch from (limits.earliest - limits.first_slot)) / 900)) * interval '15 minutes',
      least(range_end,now_at + w.booking_horizon,upper(w.opened) - w.occupied_after) - duration,
      interval '15 minutes'
    ) slot(at)
  ), instant_slots as (
    select distinct on (c.user_id,c.at)
      c.user_id host_user_id,c.display_name host_name,c.at starts_at,c.at + duration ends_at,c.time_zone,'instant'::text booking_mode
    from instant_candidates c
    where not private.scheduling_is_explicitly_closed(c.user_id,c.occupied)
      and not exists (
        select 1 from private.scheduling_host_reservations r where r.host_user_id = c.user_id and r.occupied && c.occupied
      )
      and private.scheduling_under_daily_limit(purpose,c.user_id,c.at,c.host_zone)
      and private.scheduling_window_under_capacity(c.user_id,c.occurrence,c.max_bookings)
    order by c.user_id,c.at,c.priority,lower(c.occurrence),upper(c.occurrence),c.window_id
  ), request_hosts as materialized (
    select h.*,private.scheduling_open_windows(h.user_id,now_at - prep,request_horizon + after_slot) opened
    from eligible_hosts h
    where request_minutes is not null and earliest_request < least(range_end,request_horizon)
  ), request_slots as (
    select h.user_id host_user_id,h.display_name host_name,slot.at starts_at,slot.at + duration ends_at,h.time_zone,'request'::text booking_mode
    from request_hosts h
    cross join lateral generate_series(
      date_bin(interval '15 minutes',earliest_request + interval '15 minutes' - interval '1 microsecond','1970-01-01 UTC'::timestamptz),
      least(range_end,request_horizon) - duration,interval '15 minutes'
    ) slot(at)
    cross join lateral (select tstzrange(slot.at - prep,slot.at + duration + after_slot,'[)') occupied) span
    where h.opened && tstzrange(now_at,request_horizon,'[)')
      and not (h.opened && tstzrange(slot.at,slot.at + duration + after_slot,'[)'))
      and not private.scheduling_is_explicitly_closed(h.user_id,span.occupied)
      and not exists (
        select 1 from private.scheduling_host_reservations r where r.host_user_id = h.user_id and r.occupied && span.occupied
      )
      and private.scheduling_under_daily_limit(purpose,h.user_id,slot.at,h.time_zone)
  )
  select coalesce(jsonb_agg(to_jsonb(slots) order by starts_at,host_name,host_user_id),'[]'::jsonb)
  into result
  from (select * from instant_slots union all select * from request_slots) slots;
  return result;
end;
$$;

create or replace function private.scheduling_open_windows(host_id uuid, lower_at timestamptz, upper_at timestamptz)
returns tstzmultirange language sql stable security definer set search_path = '' as $$
  with host as (
    select h.time_zone from private.scheduling_rostered_hosts(host_id) h
    where host_id is not null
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
    select e.*,coalesce(e.time_zone,host.time_zone) effective_zone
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
      local_day at time zone effective_zone,(local_day + interval '1 day') at time zone effective_zone,'[)'
    )),'{}'::tstzmultirange) removed
    from exceptions cross join lateral generate_series(
      (starts_at at time zone effective_zone)::date::timestamp,
      ((ends_at - interval '1 microsecond') at time zone effective_zone)::date::timestamp,
      interval '1 day'
    ) d(local_day)
    where exception_type = 'override'
  )
  select ((weekly.opened - overridden_days.removed) + corrections.added) - corrections.closed
  from weekly cross join corrections cross join overridden_days
$$;


create or replace function private.scheduling_booking(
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
  configured_start timestamptz;
  window_slot record;
  booking_time_zone text;
  request_window integer;
  expires_at timestamptz;
  current_time_at timestamptz;
  constraint_name text;
begin
  -- Lock the purpose, then the host, in the same order as configuration changes.
  perform pg_advisory_xact_lock_shared(127941,hashtext(p_purpose_id::text));
  perform pg_advisory_xact_lock(127942,hashtext(p_host_user_id::text));

  select * into purpose from public.scheduling_purposes p
  where p.id = p_purpose_id and p.active and (private.scheduling_can_book_purpose(p.bookable_by) or
    (private.scheduling_is_founder() and exists (select 1
      from private.scheduling_hosts_for(p,p_host_user_id) h where h.host_type = 'coach')));
  if actor is null or not found then
    raise exception 'PURPOSE_UNAVAILABLE' using errcode = '42501';
  end if;
  if p_starts_at is null or not isfinite(p_starts_at) then
    raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
  end if;
  select * into host from private.scheduling_hosts_for(purpose,p_host_user_id) h;
  if p_host_user_id is null or not found then
    raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
  end if;
  if not private.scheduling_booker_is_eligible(purpose,host.user_id,host.host_type) then
    raise exception 'BOOKER_INELIGIBLE' using errcode = '42501';
  end if;
  booking_end := p_starts_at + make_interval(mins => purpose.duration_minutes);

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

  current_time_at := clock_timestamp();
  booking_time_zone := host.time_zone;
  select w.time_zone, span.configured_start, lower(span.occupied) busy_start, upper(span.occupied) busy_end,
    p_starts_at >= statement_timestamp() + w.minimum_notice notice_ok,
    booking_end <= statement_timestamp() + w.booking_horizon
      and lower(span.occupied) >= current_time_at
      and not private.scheduling_is_explicitly_closed(host.user_id,span.occupied) time_ok,
    private.scheduling_window_under_capacity(host.user_id,w.occurrence,w.max_bookings)
      and not exists (
        select 1 from private.scheduling_host_reservations r
        where r.host_user_id = host.user_id and r.occupied && span.occupied
      ) capacity_ok
  into window_slot
  from private.scheduling_slot_windows(purpose,host.user_id,p_starts_at - interval '1 day',
    booking_end + interval '1 day') w
  cross join lateral (
    select p_starts_at - w.configured_before configured_start,
      tstzrange(p_starts_at - w.occupied_before,booking_end + w.occupied_after,'[)') occupied
  ) span
  where w.opened @> tstzrange(span.configured_start,upper(span.occupied),'[)')
    and mod(extract(epoch from (span.configured_start - lower(w.opened))),900) = 0
  order by notice_ok desc,time_ok desc,capacity_ok desc,w.priority,lower(w.occurrence),upper(w.occurrence),w.window_id
  limit 1;

  if found then
    if not window_slot.notice_ok then
      raise exception 'MINIMUM_NOTICE' using errcode = '22023';
    end if;
    if not window_slot.time_ok then
      raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
    end if;
    if not window_slot.capacity_ok then
      raise exception 'SLOT_TAKEN' using errcode = '23P01';
    end if;
    configured_start := window_slot.configured_start;
    busy_start := window_slot.busy_start;
    busy_end := window_slot.busy_end;
    booking_time_zone := window_slot.time_zone;
  else
    request_window := private.scheduling_request_timeout();
    expires_at := current_time_at + make_interval(mins => request_window);
    configured_start := p_starts_at - make_interval(mins => purpose.buffer_before_minutes);
    busy_start := p_starts_at - make_interval(mins => greatest(purpose.duration_minutes,purpose.buffer_before_minutes));
    busy_end := booking_end + make_interval(mins => purpose.buffer_after_minutes);
    if p_starts_at < statement_timestamp() + make_interval(mins => purpose.minimum_notice_minutes) then
      raise exception 'MINIMUM_NOTICE' using errcode = '22023';
    end if;
    if booking_end > statement_timestamp() + make_interval(days => purpose.booking_horizon_days)
       or busy_start < current_time_at
       or private.scheduling_is_explicitly_closed(host.user_id,tstzrange(busy_start,busy_end,'[)')) then
      raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
    end if;
    if exists (
      select 1 from private.scheduling_host_reservations r
      where r.host_user_id = host.user_id and r.occupied && tstzrange(busy_start,busy_end,'[)')
    ) then
      raise exception 'SLOT_TAKEN' using errcode = '23P01';
    end if;
    if request_window is null or busy_start < expires_at
      or date_bin(interval '15 minutes',p_starts_at,'1970-01-01 UTC'::timestamptz) <> p_starts_at
      or private.scheduling_open_windows(host.user_id,p_starts_at,busy_end) && tstzrange(p_starts_at,busy_end,'[)')
      or not (private.scheduling_open_windows(host.user_id,current_time_at,
        current_time_at + make_interval(days => purpose.booking_horizon_days))
        && tstzrange(current_time_at,current_time_at + make_interval(days => purpose.booking_horizon_days),'[)')) then
      raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
    end if;
  end if;

  if not private.scheduling_under_daily_limit(purpose,host.user_id,p_starts_at,host.time_zone) then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
  end if;

  -- Link only an active account matched to the verified signed-in client or to the booker's verified referral.
  select ca.user_id into client_user
  from public.referral_profiles rp
  join public.referrals ref on ref.referrer_contact_id = rp.contact_id
  join public.contacts c on c.id = ref.referred_contact_id
  join public.client_access ca on ca.contact_id = c.id
  join auth.users u on u.id = ca.user_id
  where rp.user_id = actor and rp.status = 'active' and ca.status = 'active' and lower(c.email) = client_address
    and lower(u.email) = client_address and u.email_confirmed_at is not null
  order by ca.user_id limit 1;
  if client_user is null and private.scheduling_can_book_purpose(array['client']) then
    select ca.user_id into client_user
    from public.client_access ca join auth.users u on u.id = ca.user_id
    where ca.user_id = actor and ca.status = 'active' and u.email_confirmed_at is not null
      and lower(u.email) = client_address;
  end if;

  insert into public.scheduling_bookings(
    purpose_id,purpose_title,host_user_id,host_name,advocate_user_id,starts_at,ends_at,occupied_start,occupied_end,
    time_zone,client_name,client_email,location,meeting_url,notes,answers,status,open_window_start,request_expires_at
  ) values (
    purpose.id,purpose.title,host.user_id,host.display_name,actor,p_starts_at,booking_end,busy_start,busy_end,
    booking_time_zone,client_display_name,client_address,
    case when expires_at is null then purpose.location end,case when expires_at is null then purpose.meeting_url end,
    booking_notes,booking_answers,case when expires_at is null then 'scheduled' else 'requested' end,
    configured_start,expires_at
  ) returning * into booking;

  if expires_at is null then
    perform private.scheduling_confirm_booking(booking,client_user,purpose.required_participants,
      purpose.follow_up_tasks,purpose.reminders);
  else
    insert into private.scheduling_request_payloads(booking_id,client_user_id,required_participants,
      follow_up_tasks,reminders,location,meeting_url)
    values (booking.id,client_user,purpose.required_participants,purpose.follow_up_tasks,purpose.reminders,
      purpose.location,purpose.meeting_url);
    perform private.scheduling_notify_request(booking,'scheduling_booking_request');
  end if;

  return jsonb_build_object(
    'id',booking.id,'host_user_id',booking.host_user_id,'host_name',booking.host_name,
    'starts_at',booking.starts_at,'ends_at',booking.ends_at,'status',booking.status,
    'location',booking.location,'meeting_url',booking.meeting_url,'request_expires_at',booking.request_expires_at
  );
exception when exclusion_violation then
  get stacked diagnostics constraint_name = CONSTRAINT_NAME;
  if constraint_name = 'scheduling_host_no_overlap' then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
  end if;
  raise;
end;
$$;

create or replace function private.scheduling_set_availability(host_id uuid, change jsonb)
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

  for rule_entry in select item.raw,r.*
    from jsonb_array_elements(coalesce(change->'rules','[]'::jsonb)) item(raw)
    cross join lateral jsonb_to_record(item.raw) as r(
      id uuid,day_of_week integer,start_time time,end_time time,time_zone text,active boolean,effective_from date,effective_until date,
      max_bookings integer,buffer_before_minutes integer,buffer_after_minutes integer,minimum_notice_minutes integer,booking_horizon_days integer
    ) loop
    if not private.scheduling_valid_zone(rule_entry.time_zone) then
      raise exception 'INVALID_TIME_ZONE' using errcode = '22023';
    end if;
    if rule_entry.id is null then
      insert into public.staff_availability_rules(
        user_id,day_of_week,start_time,end_time,time_zone,active,effective_from,effective_until,created_by,
        max_bookings,buffer_before_minutes,buffer_after_minutes,minimum_notice_minutes,booking_horizon_days
      ) values (
        host_id,rule_entry.day_of_week,rule_entry.start_time,rule_entry.end_time,rule_entry.time_zone,
        coalesce(rule_entry.active,true),rule_entry.effective_from,rule_entry.effective_until,private.scheduling_actor(),
        rule_entry.max_bookings,rule_entry.buffer_before_minutes,rule_entry.buffer_after_minutes,
        rule_entry.minimum_notice_minutes,rule_entry.booking_horizon_days
      );
    else
      update public.staff_availability_rules r
      set day_of_week=rule_entry.day_of_week,start_time=rule_entry.start_time,end_time=rule_entry.end_time,time_zone=rule_entry.time_zone,
          active=coalesce(rule_entry.active,true),effective_from=rule_entry.effective_from,effective_until=rule_entry.effective_until,
          max_bookings=case when rule_entry.raw ? 'max_bookings'
            then rule_entry.max_bookings else r.max_bookings end,
          buffer_before_minutes=case when rule_entry.raw ? 'buffer_before_minutes'
            then rule_entry.buffer_before_minutes else r.buffer_before_minutes end,
          buffer_after_minutes=case when rule_entry.raw ? 'buffer_after_minutes'
            then rule_entry.buffer_after_minutes else r.buffer_after_minutes end,
          minimum_notice_minutes=case when rule_entry.raw ? 'minimum_notice_minutes'
            then rule_entry.minimum_notice_minutes else r.minimum_notice_minutes end,
          booking_horizon_days=case when rule_entry.raw ? 'booking_horizon_days'
            then rule_entry.booking_horizon_days else r.booking_horizon_days end,
          updated_at=clock_timestamp()
      where r.id = rule_entry.id and r.user_id = host_id;
      if not found then raise exception 'AVAILABILITY_RULE_NOT_FOUND' using errcode = '22023'; end if;
    end if;
  end loop;

  for exception_entry in select item.raw,e.*
    from jsonb_array_elements(coalesce(change->'exceptions','[]'::jsonb)) item(raw)
    cross join lateral jsonb_to_record(item.raw) as e(
      id uuid,starts_at timestamptz,ends_at timestamptz,exception_type text,reason text,time_zone text,
      max_bookings integer,buffer_before_minutes integer,buffer_after_minutes integer,minimum_notice_minutes integer,booking_horizon_days integer
    ) loop
    if exception_entry.starts_at is null or exception_entry.ends_at is null
       or not isfinite(exception_entry.starts_at) or not isfinite(exception_entry.ends_at)
       or exception_entry.ends_at - exception_entry.starts_at > interval '366 days'
       or char_length(exception_entry.reason) > 1000
       or (exception_entry.time_zone is not null and not private.scheduling_valid_zone(exception_entry.time_zone)) then
      raise exception 'INVALID_AVAILABILITY_EXCEPTION' using errcode = '22023';
    end if;
    if exception_entry.id is null then
      insert into public.staff_availability_exceptions(
        user_id,starts_at,ends_at,exception_type,reason,created_by,time_zone,
        max_bookings,buffer_before_minutes,buffer_after_minutes,minimum_notice_minutes,booking_horizon_days
      ) values (
        host_id,exception_entry.starts_at,exception_entry.ends_at,exception_entry.exception_type,
        nullif(btrim(exception_entry.reason),''),private.scheduling_actor(),exception_entry.time_zone,
        case when exception_entry.exception_type <> 'unavailable' then exception_entry.max_bookings end,
        case when exception_entry.exception_type <> 'unavailable' then exception_entry.buffer_before_minutes end,
        case when exception_entry.exception_type <> 'unavailable' then exception_entry.buffer_after_minutes end,
        case when exception_entry.exception_type <> 'unavailable' then exception_entry.minimum_notice_minutes end,
        case when exception_entry.exception_type <> 'unavailable' then exception_entry.booking_horizon_days end
      );
    else
      update public.staff_availability_exceptions e
      set starts_at=exception_entry.starts_at,ends_at=exception_entry.ends_at,exception_type=exception_entry.exception_type,
          reason=nullif(btrim(exception_entry.reason),''),
          time_zone=case when exception_entry.raw ? 'time_zone' then exception_entry.time_zone else e.time_zone end,
          max_bookings=case when exception_entry.exception_type = 'unavailable' then null
            when exception_entry.raw ? 'max_bookings' then exception_entry.max_bookings else e.max_bookings end,
          buffer_before_minutes=case when exception_entry.exception_type = 'unavailable' then null
            when exception_entry.raw ? 'buffer_before_minutes' then exception_entry.buffer_before_minutes else e.buffer_before_minutes end,
          buffer_after_minutes=case when exception_entry.exception_type = 'unavailable' then null
            when exception_entry.raw ? 'buffer_after_minutes' then exception_entry.buffer_after_minutes else e.buffer_after_minutes end,
          minimum_notice_minutes=case when exception_entry.exception_type = 'unavailable' then null
            when exception_entry.raw ? 'minimum_notice_minutes' then exception_entry.minimum_notice_minutes else e.minimum_notice_minutes end,
          booking_horizon_days=case when exception_entry.exception_type = 'unavailable' then null
            when exception_entry.raw ? 'booking_horizon_days' then exception_entry.booking_horizon_days else e.booking_horizon_days end
      where e.id = exception_entry.id and e.user_id = host_id;
      if not found then raise exception 'AVAILABILITY_EXCEPTION_NOT_FOUND' using errcode = '22023'; end if;
    end if;
  end loop;
end;
$$;

-- Preserve the existing time/status of every already-booked meeting. The configuration
-- edit collects newly affected names before it asks the founder to confirm.
create or replace function private.scheduling_conflicts(host_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with upcoming as (
    select j.id,j.scheduled_start,j.scheduled_end,j.appointment_type,
      coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Unnamed client') person_name,
      r.occupied,'journey_appointments'::text source,null::uuid purpose_id,null::timestamptz created_at
    from private.scheduling_host_reservations r
      join public.journey_appointments j on r.source = 'journey_appointments' and r.source_id = j.id
      join public.contacts c on j.contact_id = c.id
    where r.host_user_id = host_id and j.scheduled_start >= statement_timestamp()
    union all
    select k.id,k.scheduled_start,k.scheduled_end,'coaching_session',
      coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Unnamed client'),
      r.occupied,'coaching_sessions',null,null
    from private.scheduling_host_reservations r
      join public.coaching_sessions k on r.source = 'coaching_sessions' and r.source_id = k.id
      join public.contacts c on k.contact_id = c.id
    where r.host_user_id = host_id and k.scheduled_start >= statement_timestamp()
    union all
    select b.id,b.starts_at,b.ends_at,b.purpose_title,b.client_name,r.occupied,
      case when b.request_expires_at is not null then 'request' else 'scheduling_bookings' end,
      b.purpose_id,b.created_at
    from private.scheduling_host_reservations r
      join public.scheduling_bookings b on r.source = 'scheduling_bookings' and r.source_id = b.id
    where r.host_user_id = host_id and b.starts_at >= statement_timestamp()
  )
  select coalesce(jsonb_agg(to_jsonb(u) - 'occupied' - 'source' - 'purpose_id' - 'created_at'
    order by u.scheduled_start,u.id),'[]')
  from upcoming u
  where case u.source
    when 'request' then private.scheduling_is_explicitly_closed(host_id,u.occupied)
    when 'scheduling_bookings' then not exists (
      select 1
      from public.scheduling_purposes p
      cross join lateral private.scheduling_slot_windows(p,host_id,u.scheduled_start - interval '1 day',
        u.scheduled_end + interval '1 day') w
      cross join lateral (select tstzrange(u.scheduled_start - w.occupied_before,
        u.scheduled_end + w.occupied_after,'[)') occupied) span
      where p.id = u.purpose_id
        and w.opened @> tstzrange(u.scheduled_start - w.configured_before,upper(span.occupied),'[)')
        and not private.scheduling_is_explicitly_closed(host_id,span.occupied)
        and w.minimum_notice <= u.scheduled_start - u.created_at
        and u.scheduled_end <= u.created_at + w.booking_horizon
        and private.scheduling_window_under_capacity(host_id,w.occurrence,w.max_bookings,u.scheduled_start)
        and not exists (
          select 1 from private.scheduling_host_reservations r where r.host_user_id = host_id
            and not (r.source = 'scheduling_bookings' and r.source_id = u.id)
            and r.occupied && span.occupied
        )
    )
    else not (private.scheduling_open_windows(host_id,lower(u.occupied),upper(u.occupied)) @> u.occupied)
  end
$$;

commit;
~~~

## supabase/rollbacks/20261201074308_scheduling_window_booking_controls.sql

[Verified source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/supabase/rollbacks/20261201074308_scheduling_window_booking_controls.sql)

~~~sql
begin;

-- Do not erase founder settings during a downgrade. Export or migrate the
-- configured windows before using this rollback.
do $$
begin
  if exists (
    select 1 from public.staff_availability_rules
    where max_bookings is not null or buffer_before_minutes is not null or buffer_after_minutes is not null
       or minimum_notice_minutes is not null or booking_horizon_days is not null
  ) or exists (
    select 1 from public.staff_availability_exceptions
    where time_zone is not null or max_bookings is not null or buffer_before_minutes is not null
       or buffer_after_minutes is not null or minimum_notice_minutes is not null or booking_horizon_days is not null
  ) then
    raise exception 'SCHEDULING_WINDOW_ROLLBACK_CONFIGURED_WINDOWS';
  end if;
end;
$$;

create or replace function private.scheduling_conflicts(host_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with upcoming as (
    select j.id,j.scheduled_start,j.scheduled_end,j.appointment_type,
      coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Unnamed client') person_name,r.occupied,false request_outside_open
    from private.scheduling_host_reservations r
      join public.journey_appointments j on r.source = 'journey_appointments' and r.source_id = j.id
      join public.contacts c on j.contact_id = c.id
    where r.host_user_id = host_id and j.scheduled_start >= statement_timestamp()
    union all
    select k.id,k.scheduled_start,k.scheduled_end,'coaching_session',
      coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Unnamed client'),r.occupied,false
    from private.scheduling_host_reservations r
      join public.coaching_sessions k on r.source = 'coaching_sessions' and r.source_id = k.id
      join public.contacts c on k.contact_id = c.id
    where r.host_user_id = host_id and k.scheduled_start >= statement_timestamp()
    union all
    select b.id,b.starts_at,b.ends_at,b.purpose_title,b.client_name,
      case when b.request_expires_at is not null then r.occupied
        else tstzrange(coalesce(b.open_window_start,lower(r.occupied)),upper(r.occupied),'[)') end,
      b.request_expires_at is not null
    from private.scheduling_host_reservations r
      join public.scheduling_bookings b on r.source = 'scheduling_bookings' and r.source_id = b.id
    where r.host_user_id = host_id and b.starts_at >= statement_timestamp()
  )
  select coalesce(jsonb_agg(to_jsonb(u) - 'occupied' - 'request_outside_open' order by u.scheduled_start,u.id),'[]')
  from upcoming u where case when u.request_outside_open
    then private.scheduling_is_explicitly_closed(host_id,u.occupied)
    else not (private.scheduling_open_windows(host_id,lower(u.occupied),upper(u.occupied)) @> u.occupied) end
$$;

create or replace function private.scheduling_booking(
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
  configured_start timestamptz;
  open_windows tstzmultirange;
  request_window integer;
  expires_at timestamptz;
  current_time_at timestamptz;
  constraint_name text;
begin
  -- Lock the purpose, then the host, in the same order as configuration changes.
  perform pg_advisory_xact_lock_shared(127941,hashtext(p_purpose_id::text));
  perform pg_advisory_xact_lock(127942,hashtext(p_host_user_id::text));

  select * into purpose from public.scheduling_purposes p
  where p.id = p_purpose_id and p.active and (private.scheduling_can_book_purpose(p.bookable_by) or
    (private.scheduling_is_founder() and exists (select 1
      from private.scheduling_hosts_for(p,p_host_user_id) h where h.host_type = 'coach')));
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
  if not private.scheduling_booker_is_eligible(purpose,host.user_id,host.host_type) then
    raise exception 'BOOKER_INELIGIBLE' using errcode = '42501';
  end if;
  booking_end := p_starts_at + make_interval(mins => purpose.duration_minutes);
  configured_start := p_starts_at - make_interval(mins => purpose.buffer_before_minutes);
  busy_start := p_starts_at - make_interval(mins => greatest(purpose.duration_minutes,purpose.buffer_before_minutes));
  busy_end := booking_end + make_interval(mins => purpose.buffer_after_minutes);
  if booking_end > statement_timestamp() + make_interval(days => purpose.booking_horizon_days)
     or busy_start < clock_timestamp()
     or private.scheduling_is_explicitly_closed(host.user_id,tstzrange(busy_start,busy_end,'[)')) then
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
  open_windows := private.scheduling_open_windows(host.user_id,configured_start,busy_end);
  if not exists (
    select 1 from unnest(open_windows) w(opened)
    where w.opened @> tstzrange(configured_start,busy_end,'[)')
      and mod(extract(epoch from (configured_start - lower(w.opened))),900) = 0
  ) then
    request_window := private.scheduling_request_timeout();
    current_time_at := clock_timestamp();
    expires_at := current_time_at + make_interval(mins => request_window);
    if request_window is null or busy_start < expires_at
      or date_bin(interval '15 minutes',p_starts_at,'1970-01-01 UTC'::timestamptz) <> p_starts_at
      or open_windows && tstzrange(p_starts_at,busy_end,'[)')
      or not (private.scheduling_open_windows(host.user_id,current_time_at,
        current_time_at + make_interval(days => purpose.booking_horizon_days))
        && tstzrange(current_time_at,current_time_at + make_interval(days => purpose.booking_horizon_days),'[)')) then
      raise exception 'FOUNDER_UNAVAILABLE' using errcode = '22023';
    end if;
  end if;

  -- Link only an active account matched to the verified signed-in client or to the booker's verified referral.
  select ca.user_id into client_user
  from public.referral_profiles rp
  join public.referrals ref on ref.referrer_contact_id = rp.contact_id
  join public.contacts c on c.id = ref.referred_contact_id
  join public.client_access ca on ca.contact_id = c.id
  join auth.users u on u.id = ca.user_id
  where rp.user_id = actor and rp.status = 'active' and ca.status = 'active' and lower(c.email) = client_address
    and lower(u.email) = client_address and u.email_confirmed_at is not null
  order by ca.user_id limit 1;
  if client_user is null and private.scheduling_can_book_purpose(array['client']) then
    select ca.user_id into client_user
    from public.client_access ca join auth.users u on u.id = ca.user_id
    where ca.user_id = actor and ca.status = 'active' and u.email_confirmed_at is not null
      and lower(u.email) = client_address;
  end if;

  insert into public.scheduling_bookings(
    purpose_id,purpose_title,host_user_id,host_name,advocate_user_id,starts_at,ends_at,occupied_start,occupied_end,
    time_zone,client_name,client_email,location,meeting_url,notes,answers,status,open_window_start,request_expires_at
  ) values (
    purpose.id,purpose.title,host.user_id,host.display_name,actor,p_starts_at,booking_end,busy_start,busy_end,
    host.time_zone,client_display_name,client_address,
    case when expires_at is null then purpose.location end,case when expires_at is null then purpose.meeting_url end,
    booking_notes,booking_answers,case when expires_at is null then 'scheduled' else 'requested' end,
    configured_start,expires_at
  ) returning * into booking;

  if expires_at is null then
    perform private.scheduling_confirm_booking(booking,client_user,purpose.required_participants,
      purpose.follow_up_tasks,purpose.reminders);
  else
    insert into private.scheduling_request_payloads(booking_id,client_user_id,required_participants,
      follow_up_tasks,reminders,location,meeting_url)
    values (booking.id,client_user,purpose.required_participants,purpose.follow_up_tasks,purpose.reminders,
      purpose.location,purpose.meeting_url);
    perform private.scheduling_notify_request(booking,'scheduling_booking_request');
  end if;

  return jsonb_build_object(
    'id',booking.id,'host_user_id',booking.host_user_id,'host_name',booking.host_name,
    'starts_at',booking.starts_at,'ends_at',booking.ends_at,'status',booking.status,
    'location',booking.location,'meeting_url',booking.meeting_url,'request_expires_at',booking.request_expires_at
  );
exception when exclusion_violation then
  get stacked diagnostics constraint_name = CONSTRAINT_NAME;
  if constraint_name = 'scheduling_host_no_overlap' then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
  end if;
  raise;
end;
$$;

create or replace function private.scheduling_slots_for_actor(
  purpose public.scheduling_purposes,range_start timestamptz,range_end timestamptz,
  selected_host uuid,preview_advocate boolean
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  before_slot interval := make_interval(mins => purpose.buffer_before_minutes);
  prep interval := make_interval(mins => greatest(purpose.duration_minutes,purpose.buffer_before_minutes));
  after_slot interval := make_interval(mins => purpose.buffer_after_minutes);
  duration interval := make_interval(mins => purpose.duration_minutes);
  earliest timestamptz := greatest(range_start,statement_timestamp() + make_interval(mins => purpose.minimum_notice_minutes));
  horizon timestamptz := statement_timestamp() + make_interval(days => purpose.booking_horizon_days);
  latest timestamptz := least(range_end,horizon);
  request_minutes integer := private.scheduling_request_timeout();
  now_at timestamptz := statement_timestamp();
  first_request timestamptz := greatest(earliest,now_at + make_interval(mins => request_minutes) + prep);
  result jsonb;
begin
  if range_start is null or range_end is null or range_end <= range_start
     or range_end - range_start > interval '62 days' or not isfinite(range_start) or not isfinite(range_end) then
    raise exception 'INVALID_BOOKING_RANGE' using errcode = '22023';
  end if;
  if latest <= earliest then return '[]'::jsonb; end if;

  with eligible_hosts as materialized (
    select h.*,private.scheduling_open_windows(h.user_id,
      case when request_minutes is null then earliest - before_slot else now_at - prep end,
      case when request_minutes is null then latest + after_slot else horizon + after_slot end) as opened
    from private.scheduling_hosts_for(purpose,selected_host) h
    where (preview_advocate and h.host_type = 'founder')
      or (not preview_advocate and private.scheduling_booker_is_eligible(purpose,h.user_id,h.host_type))
  ), candidates as (
    select h.user_id,h.display_name,h.time_zone,slot.at,'instant'::text booking_mode
    from eligible_hosts h cross join lateral unnest(h.opened) w(opened)
    cross join lateral (
      select lower(w.opened) + before_slot as first_slot,upper(w.opened) - duration - after_slot as last_slot
    ) window_limits
    cross join lateral generate_series(
      window_limits.first_slot + greatest(0,ceil(extract(epoch from (earliest - window_limits.first_slot)) / 900)) * interval '15 minutes',
      least(latest - duration,window_limits.last_slot),interval '15 minutes'
    ) slot(at)
    union all
    select h.user_id,h.display_name,h.time_zone,slot.at,'request'::text
    from eligible_hosts h cross join lateral generate_series(
      date_bin(interval '15 minutes',first_request + interval '15 minutes' - interval '1 microsecond','1970-01-01 UTC'::timestamptz),
      latest - duration,interval '15 minutes'
    ) slot(at)
    where request_minutes is not null
      and h.opened && tstzrange(now_at,horizon,'[)')
      and not (h.opened && tstzrange(slot.at,slot.at + duration + after_slot,'[)'))
  )
  select coalesce(jsonb_agg(to_jsonb(slots) order by starts_at,host_name,host_user_id),'[]'::jsonb)
  into result
  from (
    select c.user_id host_user_id,c.display_name host_name,c.at starts_at,c.at + duration ends_at,c.time_zone,c.booking_mode
    from candidates c
    where c.at - prep >= now_at
      and not private.scheduling_is_explicitly_closed(c.user_id,tstzrange(c.at - prep,c.at + duration + after_slot,'[)'))
      and not exists (
      select 1 from private.scheduling_host_reservations r where r.host_user_id = c.user_id
        and r.occupied && tstzrange(c.at - prep,c.at + duration + after_slot,'[)')
    )
    and private.scheduling_under_daily_limit(purpose,c.user_id,c.at,c.time_zone)
  ) slots;
  return result;
end;
$$;

create or replace function private.scheduling_set_availability(host_id uuid, change jsonb)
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

drop function private.scheduling_slot_windows(public.scheduling_purposes,uuid,timestamptz,timestamptz);
drop function private.scheduling_window_under_capacity(uuid,tstzrange,integer,timestamptz);
drop function private.scheduling_open_window_options(uuid,timestamptz,timestamptz);

alter table public.staff_availability_exceptions
  drop constraint staff_availability_closure_has_no_booking_controls,
  drop column time_zone,
  drop column max_bookings,
  drop column buffer_before_minutes,
  drop column buffer_after_minutes,
  drop column minimum_notice_minutes,
  drop column booking_horizon_days;

alter table public.staff_availability_rules
  drop column max_bookings,
  drop column buffer_before_minutes,
  drop column buffer_after_minutes,
  drop column minimum_notice_minutes,
  drop column booking_horizon_days;

create or replace function private.scheduling_open_windows(host_id uuid, lower_at timestamptz, upper_at timestamptz)
returns tstzmultirange language sql stable security definer set search_path = '' as $$
  with host as (
    select h.time_zone from private.scheduling_rostered_hosts(host_id) h
    where host_id is not null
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

commit;
~~~

## supabase/migrations/20261201075104_scheduling_meet_and_greet_default.sql

[Verified source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/supabase/migrations/20261201075104_scheduling_meet_and_greet_default.sql)

~~~sql
begin;

-- Retain exactly the default this migration adjusted for a reversible release.
create table private.scheduling_meet_and_greet_seed_rollback (
  purpose_id uuid primary key,
  migration_audit_time timestamptz
);
revoke all on private.scheduling_meet_and_greet_seed_rollback from public,anon,authenticated;

lock table public.scheduling_purposes in share row exclusive mode;

with adjusted as (
  update public.scheduling_purposes p
  set duration_minutes = 15, updated_at = clock_timestamp()
  where p.purpose_key = 'meet_and_greet' and p.duration_minutes = 20
    and exists (
      select 1 from public.scheduling_config_audit a
      where a.configuration = 'scheduling_purposes' and a.record_id = p.id and a.operation = 'INSERT'
        and a.actor_user_id is null
        and a.new_value->>'purpose_key' = 'meet_and_greet'
        and a.new_value->>'duration_minutes' = '20'
    )
    and not exists (
      select 1 from public.scheduling_config_audit a
      where a.configuration = 'scheduling_purposes' and a.record_id = p.id and a.operation = 'UPDATE'
        and a.actor_user_id is not null
        and a.previous_value->>'duration_minutes' is distinct from a.new_value->>'duration_minutes'
    )
  returning p.id
)
insert into private.scheduling_meet_and_greet_seed_rollback (purpose_id)
select id from adjusted;

update private.scheduling_meet_and_greet_seed_rollback saved
set migration_audit_time = (
  select max(a.occurred_at)
  from public.scheduling_config_audit a
  where a.configuration = 'scheduling_purposes' and a.record_id = saved.purpose_id
    and a.operation = 'UPDATE'
    and a.previous_value->>'duration_minutes' = '20' and a.new_value->>'duration_minutes' = '15'
);

alter table private.scheduling_meet_and_greet_seed_rollback
  alter column migration_audit_time set not null;

commit;
~~~

## supabase/rollbacks/20261201075104_scheduling_meet_and_greet_default.sql

[Verified source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/supabase/rollbacks/20261201075104_scheduling_meet_and_greet_default.sql)

~~~sql
begin;

lock table public.scheduling_purposes in share row exclusive mode;

update public.scheduling_purposes p
set duration_minutes = 20, updated_at = clock_timestamp()
from private.scheduling_meet_and_greet_seed_rollback saved
where p.id = saved.purpose_id and p.purpose_key = 'meet_and_greet' and p.duration_minutes = 15
  and not exists (
    select 1 from public.scheduling_config_audit a
    where a.configuration = 'scheduling_purposes' and a.record_id = p.id and a.operation = 'UPDATE'
      and a.occurred_at > saved.migration_audit_time
      and a.previous_value->>'duration_minutes' is distinct from a.new_value->>'duration_minutes'
  );

drop table private.scheduling_meet_and_greet_seed_rollback;

commit;
~~~
