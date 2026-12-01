# S11-3 preview migration receipt

**MODE L · Preview receipt diagnosed-and-owned.** Managed Cloud Environment administration owns restoration of the HTTPS route to preview Supabase project `ferlxtisjxdvkjkgkqiy`. The authorized preview Supabase administrator owns the resulting migration provider receipts, ledger and catalog read-back, and rolled-back database controls. The R12-2 and R12-5 migration owners own the independent concurrent-index SQL gap. [Full ordered forward SQL and paired rollbacks](s11-3-production-migration-set.md)

| Item | Required evidence surface | Result surface |
| --- | --- | --- |
| SQL inventory, candidate and pinned-source comparisons | LOCAL Git blobs at GitHub-verified revisions | LOCAL |
| Provider commits, ledger and index data, and database controls | HOSTED PREVIEW on `ferlxtisjxdvkjkgkqiy` | HOSTED PREVIEW transport gate evidence only |
| Shipped scheduling exclusion and database controls | LOCAL PostgreSQL initialized from the exact migration set | LOCAL |
| Production set and paired rollbacks | LOCAL Git blobs and reviewed package | LOCAL, prepared and unapplied |

## Opening record and current provider route

S10-3 carried zero hosted applies, provider receipts and preview database fixture executions. Its historical provider ledger read-back had 213 entries through `20261128142526` as of 01:49 CST on November 30, 2026. The two older connector responses were `{"error":{"name":"NotFoundException","message":"Project not found"}}` and `{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}`. S10-3 quoted its direct probe as `curl: (56) CONNECT tunnel failed, response 403`, `http=000 connect=403 redirect= exit=56`, and `HTTP/1.1 403 Forbidden`. [Next10 receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/faacc08cdef436e3c8ea07f925c8e00ac3a36d04/docs/engineering/scheduling-next10/s10-3-preview-migration-receipt.md)

S11-2's opening gate ran the following direct provider route check. [Verified S11-2 gate record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6330a5bab064eeeab498fa807b98bab4deaf0d41/docs/engineering/scheduling-next11/s11-2-gate.md)

~~~sh
curl --silent --show-error --head --max-time 12 --output /dev/null --write-out 'HTTP %{http_code}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co
~~~

The command exited 56 and returned:

~~~text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000
~~~

The route failed at CONNECT. The gate also recorded Netlify deploy `6b0e7d6e8dbb5c8f46eb8ffa` for PR #160 at `93be693f7890cf553fb70293ca43dcef34361ead`, with `"state":"error"` and `"published_at":null`. The build receipt is unavailable for the unpublished candidate.

| Preview item | Current receipt state |
| --- | --- |
| Commits and migration ledger rows for all nine prepared versions | Applies executed 0, apply failures 0, provider receipts 0. Ledger read-back awaits route restoration. |
| Provider index catalog and preview fixture controls | Catalog and fixture runs executed 0. Exact index phase also depends on the approved source record below. |
| S11-2 proof step 10 | Hosted index-backed portion route-blocked. If the published application subsequently returns `SLOT_TAKEN`, quote that evidence separately and carry the database portion as blocked until its provider receipt closes. |

S11-3 used the S11-2 probe as the current route evidence. There were no additional hosted database calls or database mutations.

## Exact forward set and source discrepancy

`git ls-remote origin refs/heads/main refs/heads/codex/rva-r12-2 refs/heads/codex/rva-r12-5 refs/heads/codex/rva-r12-6 refs/pull/160/head` returned the candidate and pinned source refs below.

~~~text
c1c145e86c85a0009953d14ab35e5499dd7f8426	refs/heads/codex/rva-r12-2
587eb30c69e5c8189d77ccf33a1cca61ba704f8e	refs/heads/codex/rva-r12-5
93be693f7890cf553fb70293ca43dcef34361ead	refs/heads/codex/rva-r12-6
1c685b61afc511e24e4e410a9ade2608c8790c0c	refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead	refs/pull/160/head
~~~

The two pinned forward files are `20261130051859_round12_scheduling_rules.sql` from R12-2, then `20261130051918_round12_calendar_and_project_tasks.sql` from R12-5. The seven candidate dependencies follow in version order. The [full ordered package](s11-3-production-migration-set.md) gives the executable SQL and each paired rollback in full. The package verification command compared all candidate/main SQL changes and measured the SQL bytes as follows.

~~~text
Current main-to-candidate diff: 9 additions in migrations, 9 additions in rollbacks
Next10 complete SQL bodies against candidate blobs: 18/18 exact bytes, including final newlines
Current complete SQL bodies against candidate blobs: 18/18 exact bytes, including final newlines
Pinned R12-2 and R12-5 forward and rollback blobs: 4/4 exact bytes
Package bodies matching the separate concurrent public.appointments index criterion: 0/18
~~~

R12-2's shipped booking exclusion and error mapping use the following SQL. [Pinned rules migration](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/migrations/20261130051859_round12_scheduling_rules.sql#L130-L140) · [Current booking RPC mapping](https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/supabase/migrations/20261201074308_scheduling_window_booking_controls.sql#L453-L458)

~~~sql
constraint scheduling_host_no_overlap exclude using gist (
  host_user_id with =, occupied with &&, logical_booking with <>
)
~~~

~~~sql
if constraint_name = 'scheduling_host_no_overlap' then
  raise exception 'SLOT_TAKEN' using errcode = '23P01';
~~~

R12-5's calendar migration defines the following index. [Pinned calendar migration](https://github.com/eaglevisiondigital/revitalizedacademy/blob/587eb30c69e5c8189d77ccf33a1cca61ba704f8e/supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql#L5-L6)

~~~sql
create index if not exists scheduling_bookings_calendar_idx on public.scheduling_bookings (starts_at, id);
~~~

The historical criterion remains `CREATE UNIQUE INDEX CONCURRENTLY` on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL`. The exact executable DDL is missing. S10-3's named source gap is carried verbatim. An approved scheduling migration with its rollback, or the migration owners' written reconciliation of the criterion with the shipped exclusion, is the closing record. [Next10 pinned source gap](https://github.com/eaglevisiondigital/revitalizedacademy/blob/faacc08cdef436e3c8ea07f925c8e00ac3a36d04/docs/engineering/scheduling-next10/s10-3-preview-migration-receipt.md#pinned-sql-discrepancy)

> **Named record gap:** the approved old index name, exact `DROP`, complete concurrent replacement SQL, migration filename or version, and paired rollback are absent from the inspected branches and packages. The R12-2 and R12-5 migration owners hold the source and must supply it or reconcile the separate index criterion with the shipped exclusion constraint. The evidence leaves open whether the underlying discrepancy originated in the record, in a file, or in packaging. The historical SF-2 catalog response `"configured_project_ref":null` and `"appointments":null,"appointment_indexes":[]` had no verified preview binding.

The check-count reconciliation remains resolved for the prior candidate. S10-6 consolidated `282/0/0 database`, `124/0/0 focused frontend`, `40/0/0 Edge`, `20/0/0 assessment`, and `14/0/0 rollback`. It carried `18/18` candidate package blobs, `12/12` historical digests and `4/4` pinned originals alongside the independent index gap. S11-3's direct local fixture below is a distinct run. [Next10 consolidation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a2142dc256b3964edbcd044381d580dc91f8abb2/docs/engineering/scheduling-next10/s10-6-consolidation.md)

## Local database control evidence

The exact CI PostgreSQL image ran with a loopback listener. The run restored `tests/backend/platform.sql`, the baseline, and the migration chain from fixture `afed8496a80338aa81476397c75654c30f923e5a`, then overlaid each of the nine candidate forwards directly from the Git blobs of `93be693f7890cf553fb70293ca43dcef34361ead`. It restored platform SQL, baseline and all migration files in ascending order with `psql -X -v ON_ERROR_STOP=1 --dbname "$database"` and one `-f` argument per file. It ran `psql -X -v ON_ERROR_STOP=1 --dbname "$database" -f double-booking.sql` against that disposable database and dropped the database afterward. The [local fixture query](#local-fixture-query) is quoted below.

The result was **4 pass, 0 fail, 0 skip** for the shipped database constraint. The catalog query returned:

~~~text
         server_version          | separately_chartered_table | shipped_booking_table
---------------------------------+----------------------------+-----------------------
 17.10 (Debian 17.10-1.pgdg12+1) | <NULL>                     | scheduling_bookings

          conname           |                                     definition                                      | index_method | indisvalid | indisexclusion
----------------------------+-------------------------------------------------------------------------------------+--------------+------------+----------------
 scheduling_host_no_overlap | EXCLUDE USING gist (host_user_id WITH =, occupied WITH &&, logical_booking WITH <>) | gist         | t          | t
~~~

~~~text
NOTICE:  SETUP original insert accepted: 00000000-0000-4000-8000-000000001003
NOTICE:  PASS duplicate attempt rejected: SQLSTATE 23P01, constraint scheduling_host_no_overlap, database message "conflicting key value violates exclusion constraint "scheduling_host_no_overlap""
NOTICE:  PASS duplicate left no row: same-slot bookings 1, reservations 1, conflicting fixture absent
NOTICE:  PASS touching non-conflicting slot accepted: 00000000-0000-4000-8000-000000001005
NOTICE:  PASS released slot accepted after cancellation: 00000000-0000-4000-8000-000000001006
DO
ROLLBACK
 fixture_rows_after_rollback
-----------------------------
                           0
(1 row)
~~~

The tested table was `public.scheduling_bookings`. Its booking trigger maintained the valid exclusion index on `private.scheduling_host_reservations`. The historical `public.appointments` table was absent from the local catalog. Its separate same-client, same-start and soft-delete controls remain tied to the missing approved index source and the hosted database route.

## Single clearing action and receipt form

Managed Cloud Environment administration restores the approved direct HTTPS route for `ferlxtisjxdvkjkgkqiy.supabase.co`, publishes the managed configuration, and verifies the enforced rule and an origin response. After direct connectivity is verified, the authorized preview Supabase administrator runs and returns the full preview receipt. Use the exact preview project and confirm its project ref before touching the ledger. Reconcile the state of the installed objects with the ledger, apply only confirmed-unapplied forward blobs separately in the [listed order](s11-3-production-migration-set.md#apply-and-rollback-order), and capture the committed provider result. If SQL Editor executed the file without recording it in migration history, use Supabase's history repair procedure for the committed version and return both responses. The migration owners supply or reconcile the approved concurrent index and rollback before its phase. An approved concurrent create executes in standalone autocommit. The catalog and rolled-back fixture results accompany the provider receipts. [Standing preview procedure](https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-preview-migration-receipt.md#standing-single-clearing-action) · [Supabase migration history repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)

For each file, record the project ref, version and filename, candidate digest, provider execution ID and UTC timestamp, verbatim execution result, commit confirmation, and verbatim ledger and relevant installed-object read-back. Record the index name, definition, uniqueness/validity flags, and predicate separately. Record the expected conflict with its SQLSTATE and constraint or index name, the admitted non-conflicting controls, and the row count after the conflict and after rollback. If the approved index uses the historical soft-delete predicate, document the same-key insert accepted after soft deletion and a different-client insert accepted at the same start. Keep the rejection inside a savepoint and roll back all fixtures. Include the D10 configured timeout and active job read-back.

~~~sql
select version, name
from supabase_migrations.schema_migrations
where version in (
  '20261130051859', '20261130051918', '20261130202000', '20261130211614',
  '20261130224709', '20261201001949', '20261201073914', '20261201074308', '20261201075104'
)
order by version;

select to_regclass('public.appointments'), to_regclass('public.scheduling_bookings'),
       to_regclass('private.scheduling_host_reservations'), to_regclass('cron.job');

select table_relation.oid::regclass as table_name, index_relation.relname as index_name,
       pg_get_indexdef(i.indexrelid) as index_definition,
       i.indisunique, i.indisvalid, i.indisexclusion
from pg_index i
join pg_class table_relation on table_relation.oid = i.indrelid
join pg_class index_relation on index_relation.oid = i.indexrelid
where table_relation.oid in (
  to_regclass('public.appointments'), to_regclass('private.scheduling_host_reservations')
)
order by table_name, index_name;

select request_auto_decline_minutes
from private.scheduling_booking_policy
where singleton;

select jobname, schedule, active, command
from cron.job
where jobname = 'rva-d10-expire-booking-requests';
~~~

The D10 policy and job queries follow installed-object confirmation. The production set and its rollbacks are prepared for the separately authorized switch-over and remain unapplied. [Production migration package](s11-3-production-migration-set.md)

## Local fixture query

~~~sql
\pset null '<NULL>'
select current_setting('server_version') as server_version,
       to_regclass('public.appointments') as separately_chartered_table,
       to_regclass('public.scheduling_bookings') as shipped_booking_table;
select c.conname, pg_get_constraintdef(c.oid) as definition, am.amname as index_method, i.indisvalid, i.indisexclusion
from pg_constraint c
join pg_index i on i.indexrelid = c.conindid
join pg_class index_relation on index_relation.oid = i.indexrelid
join pg_am am on am.oid = index_relation.relam
where c.conrelid = 'private.scheduling_host_reservations'::regclass
  and c.conname = 'scheduling_host_no_overlap';

begin;
insert into auth.users(id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-000000001001', 's11-host@example.invalid', now()),
  ('00000000-0000-4000-8000-000000001002', 's11-booker@example.invalid', now());

create function pg_temp.insert_s11_booking(fixture_id uuid, offset_minutes integer, booking_status text)
returns uuid language sql as $$
  with slot as (
    select date_trunc('day', transaction_timestamp()) + interval '14 days 15 hours'
        + make_interval(mins => offset_minutes) as starts_at
  )
  insert into public.scheduling_bookings (
    id, purpose_id, purpose_title, host_user_id, host_name, advocate_user_id,
    starts_at, ends_at, occupied_start, occupied_end, time_zone, status, client_name, client_email
  )
  select fixture_id, purpose.id, purpose.title,
         '00000000-0000-4000-8000-000000001001', 'S11 synthetic host',
         '00000000-0000-4000-8000-000000001002',
         slot.starts_at, slot.starts_at + interval '30 minutes',
         slot.starts_at, slot.starts_at + interval '30 minutes',
         'UTC', booking_status, fixture_id::text, 's11-client@example.invalid'
  from public.scheduling_purposes purpose cross join slot
  where purpose.purpose_key = 'three_way_call'
  returning id;
$$;

do $$
declare
  first_id constant uuid := '00000000-0000-4000-8000-000000001003';
  conflict_id constant uuid := '00000000-0000-4000-8000-000000001004';
  boundary_id constant uuid := '00000000-0000-4000-8000-000000001005';
  replacement_id constant uuid := '00000000-0000-4000-8000-000000001006';
  violating_constraint text;
  error_detail text;
  original_start timestamptz;
  booking_count integer;
  reservation_count integer;
begin
  assert pg_temp.insert_s11_booking(first_id, 0, 'scheduled') = first_id, 'Initial booking was not accepted';
  select starts_at into strict original_start from public.scheduling_bookings where id = first_id;
  raise notice 'SETUP original insert accepted: %', first_id;
  begin
    perform pg_temp.insert_s11_booking(conflict_id, 0, 'scheduled');
    raise exception 'Expected the overlapping insert to be rejected';
  exception when exclusion_violation then
    get stacked diagnostics violating_constraint = constraint_name, error_detail = message_text;
    assert sqlstate = '23P01' and violating_constraint = 'scheduling_host_no_overlap';
    raise notice 'PASS duplicate attempt rejected: SQLSTATE %, constraint %, database message "%"', sqlstate, violating_constraint, error_detail;
  end;
  select count(*) into booking_count from public.scheduling_bookings
    where host_user_id = '00000000-0000-4000-8000-000000001001' and starts_at = original_start;
  select count(*) into reservation_count from private.scheduling_host_reservations
    where source = 'scheduling_bookings' and source_id in (first_id, conflict_id);
  assert booking_count = 1 and reservation_count = 1;
  assert not exists (select from public.scheduling_bookings where id = conflict_id);
  raise notice 'PASS duplicate left no row: same-slot bookings %, reservations %, conflicting fixture absent', booking_count, reservation_count;
  assert pg_temp.insert_s11_booking(boundary_id, 30, 'scheduled') = boundary_id, 'Boundary insert was refused';
  raise notice 'PASS touching non-conflicting slot accepted: %', boundary_id;
  update public.scheduling_bookings set status = 'cancelled' where id = first_id;
  assert not exists (select from private.scheduling_host_reservations where source = 'scheduling_bookings' and source_id = first_id);
  assert pg_temp.insert_s11_booking(replacement_id, 0, 'scheduled') = replacement_id, 'Released slot was still blocked';
  raise notice 'PASS released slot accepted after cancellation: %', replacement_id;
end $$;
rollback;

select count(*) as fixture_rows_after_rollback
from public.scheduling_bookings
where host_user_id = '00000000-0000-4000-8000-000000001001';
~~~
