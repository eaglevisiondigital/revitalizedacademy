# S12-3 preview migration receipt

**MODE L: NOT PRODUCTION READY.** The direct preview database route is diagnosed-and-owned. The known forward set and paired rollbacks are byte-verified and prepared. The separate approved `public.appointments` index source remains a named record gap.

| Item | Required evidence surface | Result surface |
| --- | --- | --- |
| Ordered SQL, historical pinned sources and rollback package | LOCAL, from Git blobs at GitHub-verified revisions | LOCAL, nine forward files and nine paired rollbacks |
| Preview migration commits, ledger, index catalog and fixture controls | HOSTED PREVIEW on `ferlxtisjxdvkjkgkqiy` | HOSTED PREVIEW transport gate evidence |
| Shipped scheduling exclusion and fixture controls | LOCAL, disposable PostgreSQL restored from the pinned CI fixture and exact candidate forwards | LOCAL, 5 pass / 0 fail / 0 skip |
| Production SQL preparation | LOCAL, from the same verified source blobs | LOCAL, packaged and unapplied |

## Starting state and current preview route

S11-3 closed with zero hosted applies and zero provider receipts. Its prior local database proof recorded `4 pass, 0 fail, 0 skip` using the shipped exclusion. The historical SF-2 response showed 213 migration rows through `20261128142526`, empty matching versions and no preview binding. Its catalog response included `"configured_project_ref":null` and `"appointments":null,"appointment_indexes":[]`. This historic response is carried at its original scope. [Next11 opening state](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a1022a1b40e5aa3c845a32ad813b9967ed50b41f/docs/engineering/scheduling-next11/s11-3-preview-migration-receipt.md) · [SF-2 receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md)

S12-2's direct probe used the following command. [Current gate evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/rva-sn12-2/docs/engineering/scheduling-next12/s12-2-gate.md)

~~~sh
curl --silent --show-error --max-time 20 --output /dev/null --write-out 'http_code=%{http_code}\nhttp_connect=%{http_connect}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co
~~~

It exited `56` with:

~~~text
curl: (56) CONNECT tunnel failed, response 403
http_code=000
http_connect=403
~~~

S12-2 also verified Netlify deploy `6b0e7d6e8dbb5c8f46eb8ffa` for PR #160 and exact candidate `93be693f7890cf553fb70293ca43dcef34361ead`. The provider returned `"state":"error"`, `"published_at":null`, and `"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2"`. The required matching build receipt was unavailable. [Netlify deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa)

**Hosted preview result.** Applies executed 0, provider receipts 0, ledger and catalog reads 0, database fixture runs 0. The Managed Cloud Environment administrator owns restoring the exact direct Supabase route. S12-2 step 10 has zero provider-backed evidence. Its fallback applies after exact-head publication: record a hosted application `SLOT_TAKEN` if observed and carry the index-backed portion as route-blocked with the same owner until S12-3's provider receipt closes.

## Forward set and pinned-source reconciliation

The originals named by SF-2 are the first two prepared versions in dependency order:

1. `20261130051859_round12_scheduling_rules.sql`, R12-2 at `c1c145e86c85a0009953d14ab35e5499dd7f8426`.
2. `20261130051918_round12_calendar_and_project_tasks.sql`, R12-5 at `587eb30c69e5c8189d77ccf33a1cca61ba704f8e`.

The seven candidate dependencies and both originals are quoted in full in the ordered package, each with its paired rollback. The GitHub refs and local comparisons identify the full known set. [Full SQL and rollback package](s12-3-production-migration-set.md)

~~~sh
git ls-remote origin refs/heads/main refs/heads/codex/rva-r12-2 refs/heads/codex/rva-r12-5 refs/heads/codex/rva-r12-6 refs/pull/160/head refs/heads/codex/rva-sn11-3
~~~

~~~text
c1c145e86c85a0009953d14ab35e5499dd7f8426	refs/heads/codex/rva-r12-2
587eb30c69e5c8189d77ccf33a1cca61ba704f8e	refs/heads/codex/rva-r12-5
93be693f7890cf553fb70293ca43dcef34361ead	refs/heads/codex/rva-r12-6
a1022a1b40e5aa3c845a32ad813b9967ed50b41f	refs/heads/codex/rva-sn11-3
1c685b61afc511e24e4e410a9ade2608c8790c0c	refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead	refs/pull/160/head
~~~

`git diff --name-status <main> <candidate> -- supabase/migrations supabase/rollbacks` and `git cat-file blob <revision>:<path>` supplied the data for the fresh byte comparison. The quoted comparison includes the final newline of each SQL file and checks the independent index criterion separately.

~~~text
Candidate/main SQL diff: 9 forward additions, 9 rollback additions
Next10 package: 18/18 bodies match candidate Git blobs, including final newlines
Next11 package: 18/18 bodies match candidate Git blobs, including final newlines
Pinned R12-2 and R12-5 forward and rollback blobs: 4/4 exact bytes
Candidate package bodies containing the independent concurrent public.appointments index: 0/18
Next12 package: 18/18 bodies match candidate Git blobs, including final newlines
~~~

The prior historical digest reconciliation of `12/12` stands alongside the current comparison. [Next10 package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/faacc08cdef436e3c8ea07f925c8e00ac3a36d04/docs/engineering/scheduling-next10/s10-3-production-migration-set.md)

R12-2's shipped exclusion is attached to `private.scheduling_host_reservations`. The current booking RPC maps its constraint failure to `SLOT_TAKEN` and `23P01`. [Pinned R12-2 SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/migrations/20261130051859_round12_scheduling_rules.sql#L130-L140) · [Current RPC SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/supabase/migrations/20261201074308_scheduling_window_booking_controls.sql#L453-L458)

~~~sql
  constraint scheduling_host_no_overlap exclude using gist (
    host_user_id with =, occupied with &&, logical_booking with <>
  )
~~~

~~~sql
  if constraint_name = 'scheduling_host_no_overlap' then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
~~~

R12-5 ships this index for scheduled booking display. [Pinned R12-5 SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/587eb30c69e5c8189d77ccf33a1cca61ba704f8e/supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql#L5-L6)

~~~sql
create index if not exists scheduling_bookings_calendar_idx on public.scheduling_bookings (starts_at, id);
~~~

The separate historic criterion is `CREATE UNIQUE INDEX CONCURRENTLY` on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL`. The exact executable SQL has no approved source in the inspected refs. S11-3's closing remains:

> **Named record gap:** the approved old index name, exact `DROP`, complete concurrent replacement SQL, migration filename or version, and paired rollback are absent from the inspected branches and packages. The R12-2 and R12-5 migration owners hold the source and must supply it or reconcile the separate index criterion with the shipped exclusion constraint. The evidence leaves open whether the underlying discrepancy originated in the record, in a file, or in packaging. The historical SF-2 catalog response `"configured_project_ref":null` and `"appointments":null,"appointment_indexes":[]` had no verified preview binding.

The closing record belongs in an approved migration and paired rollback on the R12-2 or R12-5 line, or in the line's written reconciliation endorsed by those owners. [Prior source gap](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a1022a1b40e5aa3c845a32ad813b9967ed50b41f/docs/engineering/scheduling-next11/s11-3-preview-migration-receipt.md#exact-forward-set-and-source-discrepancy)

## Local booking controls

A new disposable PostgreSQL instance used the CI image and its internal socket with networking disabled. The pinned fixture at `afed8496a80338aa81476397c75654c30f923e5a` supplied the test platform SQL, baseline and prior migration chain. The execution overlaid all nine exact candidate forward blobs from `git cat-file blob`. Each overlay matched the candidate checkout with `cmp`. The restore passed platform SQL, baseline SQL and version-sorted migrations to `psql -X -U postgres -v ON_ERROR_STOP=1 -d sn12_fixture` with one `-f` per file. [Candidate fixture assembly](https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/scripts/backend/run-scheduling-regression.sh) · [CI PostgreSQL image](https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/.github/workflows/backend-regression.yml)

~~~text
candidate_forward_blob_overlays=9
restore_file_count=46
restore_exit=0
network=none published_ports={}
pgvector/pgvector@sha256:feb68f4f15446397d8cac7f4fe48fe4586de83160d1fc48b46283312d1a33966
~~~

The fresh case starts with a pending request and checks conflicts from a second scheduled booking, a one-minute occupied-range overlap and the host scoping boundary. The [fixture SQL](#local-fixture-sql) uses reserved example email addresses and rolls back every fixture. The container was removed after the run.

~~~sh
docker exec -i rva-sn12-3-pg psql -X -U postgres -v ON_ERROR_STOP=1 -d sn12_fixture -f - < double-booking.sql
~~~

Exit `0`, **5 pass / 0 fail / 0 skip**, with psql table padding trimmed:

~~~text
Null display is "<NULL>".
         server_version          | separately_chartered_table | shipped_booking_table
---------------------------------+----------------------------+-----------------------
 17.10 (Debian 17.10-1.pgdg12+1) | <NULL>                     | scheduling_bookings
(1 row)

          conname           |                                     definition                                      | index_method | indisvalid | indisexclusion
----------------------------+-------------------------------------------------------------------------------------+--------------+------------+----------------
 scheduling_host_no_overlap | EXCLUDE USING gist (host_user_id WITH =, occupied WITH &&, logical_booking WITH <>) | gist         | t          | t
(1 row)

BEGIN
INSERT 0 3
CREATE FUNCTION
psql:<stdin>:96: NOTICE:  SETUP pending request accepted and holds its reservation: 00000000-0000-4000-8000-000000001211
psql:<stdin>:96: NOTICE:  PASS same slot against pending request rejected: SQLSTATE 23P01, constraint scheduling_host_no_overlap, database message "conflicting key value violates exclusion constraint "scheduling_host_no_overlap""
psql:<stdin>:96: NOTICE:  PASS one-minute occupied-time overlap rejected: SQLSTATE 23P01, constraint scheduling_host_no_overlap
psql:<stdin>:96: NOTICE:  PASS rejected inserts left no duplicate: bookings 1, reservations 1, both proposed ids absent
psql:<stdin>:96: NOTICE:  PASS same time on a different host accepted: 00000000-0000-4000-8000-000000001214
psql:<stdin>:96: NOTICE:  PASS same-host touching occupied ranges accepted: 00000000-0000-4000-8000-000000001215
DO
ROLLBACK
 fixture_bookings | fixture_reservations
------------------+----------------------
                0 |                    0
(1 row)

~~~

## Single clearing action and provider receipt form

**Diagnosed-and-owned by Managed Cloud Environment administration.** Restore the approved direct HTTPS route to `ferlxtisjxdvkjkgkqiy.supabase.co`, publish the managed configuration and verify the enforced rule returns an origin response. The authorized preview Supabase administrator then confirms the exact preview project, checks its migration ledger and installed objects, applies only confirmed-unapplied versions one by one in [dependency order](s12-3-production-migration-set.md#apply-and-rollback-order), and returns one committed provider receipt per version. If SQL Editor applies a version without a ledger row, return the committed SQL result and the provider migration-history repair result. Resolve the approved index source with the migration owners for its phase. Execute any approved concurrent create in standalone autocommit and document the resulting catalog status. Perform the duplicate and non-conflicting controls in a rolled-back preview fixture transaction and retain the rejection SQLSTATE, index or constraint name, and post-conflict counts. [Standing preview receipt sequence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-preview-migration-receipt.md#standing-single-clearing-action) · [Supabase migration history repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)

| Receipt section | Required read-back |
| --- | --- |
| Per-file provider execution | Preview project ref; version and filename; exact candidate SHA-256; provider execution ID and UTC timestamp; verbatim provider response, commit confirmation and ledger result |
| Installed objects | Table, index name and definition, uniqueness, validity, exclusion flag and predicate; D10 45-minute setting and active job name, cadence and command |
| Database fixtures | Original insert, same-slot conflict with SQLSTATE, non-conflicting insert, row count after rejection and after rollback; if the approved index uses the recorded soft-delete predicate, accepted same-key insert after soft deletion and different-client insert at same start |

For read-back, run the following SQL after checking schema availability for the specific version. These fields preserve the standing receipt form.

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

The production set and all nine paired rollbacks are prepared for the separately authorized production switch-over and remain unapplied. [Production migration and rollback package](s12-3-production-migration-set.md)

## Local fixture SQL

~~~sql
\pset null '<NULL>'

select current_setting('server_version') as server_version,
       to_regclass('public.appointments') as separately_chartered_table,
       to_regclass('public.scheduling_bookings') as shipped_booking_table;

select c.conname, pg_get_constraintdef(c.oid) as definition,
       am.amname as index_method, i.indisvalid, i.indisexclusion
from pg_constraint c
join pg_index i on i.indexrelid = c.conindid
join pg_class index_relation on index_relation.oid = c.conindid
join pg_am am on am.oid = index_relation.relam
where c.conrelid = 'private.scheduling_host_reservations'::regclass
  and c.conname = 'scheduling_host_no_overlap';

begin;
insert into auth.users(id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-000000001201', 's12-host-a@example.invalid', now()),
  ('00000000-0000-4000-8000-000000001202', 's12-host-b@example.invalid', now()),
  ('00000000-0000-4000-8000-000000001203', 's12-booker@example.invalid', now());

create function pg_temp.insert_s12_booking(
  fixture_id uuid, host_id uuid, start_time timestamptz, booking_status text
) returns uuid language sql as $$
  insert into public.scheduling_bookings (
    id, purpose_id, purpose_title, host_user_id, host_name, advocate_user_id,
    starts_at, ends_at, occupied_start, occupied_end, time_zone, status,
    client_name, client_email, request_expires_at
  )
  select fixture_id, purpose.id, purpose.title, host_id, 'S12 synthetic host',
         '00000000-0000-4000-8000-000000001203', start_time,
         start_time + interval '30 minutes', start_time - interval '30 minutes',
         start_time + interval '30 minutes', 'UTC', booking_status,
         fixture_id::text, 's12-client@example.invalid',
         case when booking_status = 'requested' then statement_timestamp() + interval '45 minutes' end
  from public.scheduling_purposes purpose
  where purpose.purpose_key = 'three_way_call'
  returning id;
$$;

do $$
declare
  host_a constant uuid := '00000000-0000-4000-8000-000000001201';
  host_b constant uuid := '00000000-0000-4000-8000-000000001202';
  request_id constant uuid := '00000000-0000-4000-8000-000000001211';
  same_slot_id constant uuid := '00000000-0000-4000-8000-000000001212';
  prep_conflict_id constant uuid := '00000000-0000-4000-8000-000000001213';
  other_host_id constant uuid := '00000000-0000-4000-8000-000000001214';
  boundary_id constant uuid := '00000000-0000-4000-8000-000000001215';
  booking_start constant timestamptz := date_trunc('day', transaction_timestamp()) + interval '14 days 15 hours';
  violating_constraint text;
  error_detail text;
  booking_count integer;
  reservation_count integer;
begin
  assert pg_temp.insert_s12_booking(request_id, host_a, booking_start, 'requested') = request_id;
  assert exists (select from private.scheduling_host_reservations where source_id = request_id);
  raise notice 'SETUP pending request accepted and holds its reservation: %', request_id;

  begin
    perform pg_temp.insert_s12_booking(same_slot_id, host_a, booking_start, 'scheduled');
    raise exception 'Expected the same-slot booking to be rejected';
  exception when exclusion_violation then
    get stacked diagnostics violating_constraint = constraint_name, error_detail = message_text;
    assert sqlstate = '23P01' and violating_constraint = 'scheduling_host_no_overlap';
    raise notice 'PASS same slot against pending request rejected: SQLSTATE %, constraint %, database message "%"',
      sqlstate, violating_constraint, error_detail;
  end;

  begin
    perform pg_temp.insert_s12_booking(prep_conflict_id, host_a, booking_start + interval '59 minutes', 'scheduled');
    raise exception 'Expected the prep-buffer conflict to be rejected';
  exception when exclusion_violation then
    get stacked diagnostics violating_constraint = constraint_name;
    assert sqlstate = '23P01' and violating_constraint = 'scheduling_host_no_overlap';
    raise notice 'PASS one-minute occupied-time overlap rejected: SQLSTATE %, constraint %', sqlstate, violating_constraint;
  end;

  select count(*) into booking_count from public.scheduling_bookings
    where id in (request_id, same_slot_id, prep_conflict_id);
  select count(*) into reservation_count from private.scheduling_host_reservations
    where source = 'scheduling_bookings' and source_id in (request_id, same_slot_id, prep_conflict_id);
  assert booking_count = 1 and reservation_count = 1;
  assert not exists (select from public.scheduling_bookings where id in (same_slot_id, prep_conflict_id));
  assert not exists (select from private.scheduling_host_reservations where source_id in (same_slot_id, prep_conflict_id));
  raise notice 'PASS rejected inserts left no duplicate: bookings %, reservations %, both proposed ids absent',
    booking_count, reservation_count;

  assert pg_temp.insert_s12_booking(other_host_id, host_b, booking_start, 'scheduled') = other_host_id;
  assert exists (select from private.scheduling_host_reservations where source_id = other_host_id and host_user_id = host_b);
  raise notice 'PASS same time on a different host accepted: %', other_host_id;

  assert pg_temp.insert_s12_booking(boundary_id, host_a, booking_start + interval '60 minutes', 'scheduled') = boundary_id;
  assert exists (select from private.scheduling_host_reservations where source_id = boundary_id and host_user_id = host_a);
  raise notice 'PASS same-host touching occupied ranges accepted: %', boundary_id;
end $$;
rollback;

select
  (select count(*) from public.scheduling_bookings where host_user_id in
   ('00000000-0000-4000-8000-000000001201', '00000000-0000-4000-8000-000000001202')) as fixture_bookings,
  (select count(*) from private.scheduling_host_reservations where host_user_id in
   ('00000000-0000-4000-8000-000000001201', '00000000-0000-4000-8000-000000001202')) as fixture_reservations;
~~~
