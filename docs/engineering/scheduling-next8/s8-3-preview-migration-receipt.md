# S8-3 preview migration receipt (MODE B)

**Diagnosed-and-owned.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the pending provider receipts, current ledger and index read-back, and three preview fixture results. Read-only connector discovery omits the exact project. The managed environment has no verified preview-bound database writer. The R12-2 and R12-5 migration owners hold the separate concurrent appointments index source gap. The index-backed part of S8-2 step 10 remains open. [Ordered migration SQL and rollbacks](s8-3-production-migration-set.md)

## Starting state from S8-1

S8-1 verified `codex/rva-sn7-3` at `63ecec19842a1a6502d84b27d9c9f7d121e273d6` on GitHub and PR #160 opening at `8755969591c92029a16731f534ec76ed5a2ab50b`. S7-3 issued the following closing. [S7-3 closing](https://github.com/eaglevisiondigital/revitalizedacademy/blob/63ecec19842a1a6502d84b27d9c9f7d121e273d6/docs/engineering/scheduling-next7/s7-3-preview-migration-receipt.md)

> **Diagnosed-and-owned.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the pending preview migration receipt. The current connector discovery omits the exact preview project and this environment exposes no verified preview-bound writer. The R12-2 and R12-5 migration owners hold the independent concurrent appointments index source gap. Provider apply receipts, current migration ledger and index read-backs, the duplicate rejection, and both control inserts remain open. S7-2 step 10 has no index-backed evidence. [Ordered migration SQL and paired rollbacks](s7-3-production-migration-set.md)

## Pinned source discrepancy

The two outstanding pinned Round 12 files are `20261130051859_round12_scheduling_rules.sql` from `codex/rva-r12-2` at `c1c145e86c85a0009953d14ab35e5499dd7f8426` and `20261130051918_round12_calendar_and_project_tasks.sql` from `codex/rva-r12-5` at `587eb30c69e5c8189d77ccf33a1cca61ba704f8e`, in that order. The package quotes the complete forwards and their same-name paired rollbacks and records the byte comparisons. The rules file creates scheduling configuration and booking RPCs, auditing, and host reservations, including the exact exclusion constraint and error mapping below. [Pinned rules SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/migrations/20261130051859_round12_scheduling_rules.sql#L137)

~~~sql
  constraint scheduling_host_no_overlap exclude using gist (
    host_user_id with =, occupied with &&, logical_booking with <>
  )
~~~

~~~sql
  if constraint_name = 'scheduling_host_no_overlap' then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
~~~

The calendar and tasks file begins its schema changes with the following statement. It adds scheduling calendar and status methods and project-task storage with scoped methods. [Pinned calendar and tasks SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/587eb30c69e5c8189d77ccf33a1cca61ba704f8e/supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql#L5)

~~~sql
alter table public.scheduling_bookings add column if not exists status_note text;
~~~

The Round 8 charter separately calls for dropping the existing index and creating a unique index concurrently on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL`. The current comparison confirms the prior pinned-file discrepancy. The recorded GiST reservation constraint operates on a different table with different keys. The following `git grep -i -l -E` covered the 50 GitHub-verified R12, follow-up, and scheduling Next through Next7 branch heads. It searched concurrent create/drop DDL and appointments table references. The 28 scheduling documents matched by path contain descriptions, standing gaps, and run instructions. [Prior S5-3 identification and source gap](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bde0626dd89680db6a2ca6f31e8c7e8332a29b58/docs/engineering/scheduling-next5/s5-3-migration-receipt.md#exact-migration-set-and-source-gap) · [S7-3 source search](https://github.com/eaglevisiondigital/revitalizedacademy/blob/63ecec19842a1a6502d84b27d9c9f7d121e273d6/docs/engineering/scheduling-next7/s7-3-preview-migration-receipt.md#pinned-sql-and-concurrent-index-source)

~~~text
migration_and_rollback_ddl: heads=50 exit=1 stdout_bytes=0 stderr_bytes=0 distinct_files=0
scheduling_records: heads=50 exit=0 stdout_bytes=2923 stderr_bytes=0 distinct_files=28
~~~

S6-6 recorded the comparison verbatim below. The eight files were four forwards plus four rollbacks. S7-6 compared the same eight plus a separate scheduling-only host pair against `8755969`. S8-3 reproduces and quotes the ten-file check in its ordered package. The available baseline is packaged SQL and the Git sources. Preview apply receipts are still pending. [S6-6 comparison](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3b38b7bf94506f5f58b637699f500edcc4a988e3/docs/engineering/scheduling-next6/release-package.md) · [S7-6 comparison](https://github.com/eaglevisiondigital/revitalizedacademy/blob/497bf0b93d8ab8819ab3bb549f73cb2de4b389c7/docs/engineering/scheduling-next7/release-package.md)

> The full six S6-3 SQL fences were compared character for character, including trailing newlines, against the candidate. The two S5-5 team-host Git blobs were compared against the candidate with the same byte check. The comparison baseline is the packaged SQL. The preview provider application and ledger remain unverified.

~~~text
8/8 exact matches, including trailing newlines
~~~

S7-3 recorded the gap as follows.

> **Named record gap:** the approved old index name, exact `DROP`, complete concurrent replacement SQL, migration filename or version, and paired rollback are absent from the inspected branches and packages. The R12-2 and R12-5 migration owners hold the source and must supply it or reconcile the separate index criterion with the shipped exclusion constraint. The evidence leaves open whether the underlying discrepancy originated in the record, in a file, or in packaging. The historical SF-2 catalog response `"configured_project_ref":null` and `"appointments":null,"appointment_indexes":[]` had no verified preview binding.

The approved predecessor index name, exact `DROP`, complete concurrent replacement SQL, migration filename or version, execution order and paired rollback should exist in the R12-2 or R12-5 migration sources or their approved handoff. The expanded Round 8 search leaves that gap and its owner standing. [S7-3 standing gap](https://github.com/eaglevisiondigital/revitalizedacademy/blob/63ecec19842a1a6502d84b27d9c9f7d121e273d6/docs/engineering/scheduling-next7/s7-3-preview-migration-receipt.md#pinned-sql-and-concurrent-index-source) · [Historical catalog](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md#read-only-ledger-and-catalog-output)

## Provider route and current evidence

The R12 acceptance record quotes both managed applications and the last subsequent read-back. The Round 12 engineer holds the exact missing invocation. The preview Supabase administrator holds provider activity. [R12 acceptance record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/acceptance-record.md)

> Two managed applications of the pinned rules migration to `ferlxtisjxdvkjkgkqiy` ended when the execution runtime reset before returning a provider receipt. The subsequent read-back at 1:49 a.m. CST on November 30 found the same 213 ledger entries ending at `20261128142526`. Both Round 12 tables and both configuration/task RPCs were absent. The dependent calendar and task migration awaits the rules migration.

SF-2 used the connected Supabase identity and called `get_project`, then `list_branches`, targeting the exact preview ref. The first call failed to resolve it for that connector identity and the second reported missing permission. S5-3 discovery recorded `{"projects_returned":12,"exact_preview_ref_present":false}`. [SF-2 provider preflight](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md#managed-preview-route-and-receipt-state) · [S5-3 discovery](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bde0626dd89680db6a2ca6f31e8c7e8332a29b58/docs/engineering/scheduling-next5/s5-3-migration-receipt.md#managed-apply-route)

~~~json
{"error":{"name":"NotFoundException","message":"Project not found"}}
{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}
~~~

S8-3 performed read-only project discovery and environment inspection. Values of credentials were excluded. The project and environment projections and local tool check returned these results.

~~~text
{"projects_returned":12,"exact_preview_ref_present":false}
{"observations_current":true,"network_policy":{"mode":"restricted","state":"enforced","allowed_hosts":[],"preview_supabase_host_effective":false},"secrets":0,"runtime_variables":0,"outbound_identities":0}
supabase_cli_present=False
psql_cli_present=False
preview_connection_environment_variable_names=[]
~~~

S8-2 owns the only preview-host probe. Its opening probe against `ferlxtisjxdvkjkgkqiy.supabase.co` returned the following.

~~~text
HTTP/1.1 403 Forbidden
curl: (56) CONNECT tunnel failed, response 403
~~~

An authorized dashboard SQL Editor or direct or session-mode PostgreSQL writer bound to the exact project would be a distinct route. No project-scoped credentials or writer were available in current discovery. The old management route was left untouched. Preview applies, a fresh provider ledger/index read-back and the three live fixture assertions did not run. The Round 12 read-back is historical evidence only.

## Standing single clearing action

The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the unchanged S7-3 action. S7-3 carries it verbatim from S6-3, which quotes the S5-3 package. The quote below preserves its source wording, including the preflight, ordered full SQL and rollbacks, committed provider responses, history actions and result requirements. The concurrent index phase still depends on the approved source named above. [Standing action and SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/db32760575189a08b1c9758a03c299ff4fdfa8b3/docs/engineering/scheduling-next6/s6-3-preview-migration-receipt.md#standing-clearing-action-for-the-holder-of-working-preview-access) · [Current byte-verified SQL and rollbacks](s8-3-production-migration-set.md)

~~~~text
Open the Supabase dashboard SQL Editor for project `ferlxtisjxdvkjkgkqiy` and verify the selected project ref. Run the preflight below and reconcile missing ledger rows with installed objects before applying SQL. For versions confirmed unapplied, run the full byte-verified SQL of `20261130051859_round12_scheduling_rules.sql` first and `20261130051918_round12_calendar_and_project_tasks.sql` second in separate executions. Capture the exact provider response for each file and confirm the execution committed. The SQL Editor execution does not itself register the files in Supabase migration history. From a checkout with the exact files, use the same preview project's database URL from **Connect** to synchronize the ledger only for versions successfully committed through SQL Editor. Capture each repair response and read the rows back from the provider. The ledger alone cannot establish that the SQL ran. The separate D10 dependency follows the pinned pair, with its own receipt and job read-back. [Preview project SQL Editor](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/sql/new) · [Full SQL and paired rollbacks](s5-3-production-migration-set.md) · [Supabase migration history repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)

~~~bash
supabase migration repair 20261130051859 --status applied --db-url "$RVA_PREVIEW_DB_URL"
supabase migration repair 20261130051918 --status applied --db-url "$RVA_PREVIEW_DB_URL"
~~~

Once the migration owners provide the approved concurrent appointments index file, follow its approved sequencing on that same preview project's direct or session-mode connection. Run `CREATE UNIQUE INDEX CONCURRENTLY` as a standalone autocommit statement. The index migration cannot run inside a transaction block. Confirm its index is valid before registering the associated migration version. [PostgreSQL CREATE INDEX](https://www.postgresql.org/docs/current/sql-createindex.html#SQL-CREATEINDEX-CONCURRENTLY)

Return the exact provider and ledger responses, the index definition with uniqueness, columns, predicate and validity, and three isolated preview-fixture results. Capture the provider rejection of a second active row at the same `start_at` and `client_id`. Capture the success of the same key with its earlier row soft-deleted and the success of a different client at the same `start_at`. Use a savepoint to contain the expected rejection and roll back the fixture data. Use the package's separate D10 read-back for the candidate dependency.

~~~sql
select version, name
from supabase_migrations.schema_migrations
where version in ('20261130051859', '20261130051918')
order by version;

select to_regclass('public.scheduling_bookings') as scheduling_bookings,
       to_regclass('public.project_tasks') as project_tasks,
       to_regclass('public.appointments') as appointments;

select indexes.schemaname, indexes.tablename, indexes.indexname,
       indexes.indexdef, catalog.indisunique, catalog.indisvalid
from pg_indexes as indexes
join pg_namespace as namespaces on namespaces.nspname = indexes.schemaname
join pg_class as relation on relation.relnamespace = namespaces.oid
  and relation.relname = indexes.indexname
join pg_index as catalog on catalog.indexrelid = relation.oid
where indexes.schemaname = 'public' and indexes.tablename = 'appointments'
order by indexes.indexname;
~~~
~~~~

## S8-5 candidate dependency

PR #160 advanced to `629210135fc51db2b51797ad941467c0ddf90326`. The carried pinned SQL and rollbacks and the three existing D10 pairs matched the opening candidate byte for byte. The new `20261201001949_d10_request_outcome_links.sql` forward and rollback matched S8-5’s code commit `629210135fc51db2b51797ad941467c0ddf90326`. The preview Supabase access holder also owns the independent provider receipt and ledger read-back for this newly added D10 forward. After its dependencies stand applied, the holder uses the verified preview project and the same committed-response and history procedure above to apply and read back version `20261201001949`. Its local evidence does not establish live apply or the requested concurrent appointments index. [Closing-candidate comparison](s8-3-production-migration-set.md#closing-candidate-byte-comparison)
