# S6-3 preview migration receipt — Mode B

**Diagnosed-and-owned.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the pending provider receipt. The connector account cannot resolve or manage the exact preview ref, and the managed environment exposes no verified preview database writer. The R12-2 and R12-5 migration owners hold the separate concurrent index source gap. No provider apply, fresh ledger or index read-back, or preview fixture check ran. S6-2's step 10 has no index-backed proof from this handoff.

## Established S5-3 closing

S6-1 traced the following to verified S5-3 head `bde0626dd89680db6a2ca6f31e8c7e8332a29b58`. The closing stands verbatim below. [S5-3 preview receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bde0626dd89680db6a2ca6f31e8c7e8332a29b58/docs/engineering/scheduling-next5/s5-3-migration-receipt.md)

~~~~text
The preview migration receipt is diagnosed-and-owned by **the holder of working Supabase access to `ferlxtisjxdvkjkgkqiy`**. The authenticated connector does not list the exact preview project. This environment has no verified preview-bound database writer. No migration, provider ledger read-back, index catalog read-back, or fixture insert was executed in this round. The independent source gap for the concurrent appointments index remains with the R12-2 and R12-5 migration owners.
~~~~

## Pinned files and index source gap

The [S6-3 production migration set](s6-3-production-migration-set.md) quotes both forward SQL files and their paired rollbacks in full. The pinned apply order is `20261130051859_round12_scheduling_rules.sql` from R12-2 at `c1c145e86c85a0009953d14ab35e5499dd7f8426`, followed by `20261130051918_round12_calendar_and_project_tasks.sql` from R12-5 at `587eb30c69e5c8189d77ccf33a1cca61ba704f8e`. The packaged bytes match the sources, S5-3's full quoted SQL, and the opening PR #160 candidate `dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c`. The package includes the separately dependent `20261130202000_d10_booking_policy.sql` and its rollback.

The rules migration creates scheduling tables, configuration and booking RPCs, audit data, and a host reservation constraint. It defines this protection in `private.scheduling_host_reservations` and translates the exclusion violation in its booking RPC. [Pinned rules SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/migrations/20261130051859_round12_scheduling_rules.sql#L128)

~~~sql
  constraint scheduling_host_no_overlap exclude using gist (
    host_user_id with =, occupied with &&, logical_booking with <>
  )
~~~

~~~sql
  if constraint_name = 'scheduling_host_no_overlap' then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
~~~

The calendar and project tasks migration begins by altering the dependent scheduling table, then adds calendar and status methods and `public.project_tasks` and its access methods. [Pinned calendar and tasks SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/587eb30c69e5c8189d77ccf33a1cca61ba704f8e/supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql)

~~~sql
alter table public.scheduling_bookings add column if not exists status_note text;
~~~

The attachment's index acceptance criterion concerns a different relation and key. The visible requirement is to drop an existing index and run `CREATE UNIQUE INDEX CONCURRENTLY` on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL`. The renewed source search covered the 38 remote scheduling handoff heads from R12 through S5, limited to migration and rollback trees. The exact opening candidate was included.

~~~text
Scheduling branch heads searched: 38
git grep -ni -E 'create[[:space:]]+unique[[:space:]]+index[[:space:]]+concurrently|public\.appointments|create table[[:space:]]+appointments' <38 verified scheduling heads> -- supabase/migrations supabase/rollbacks
DDL source search exit=1 stdout_bytes=0 stderr_bytes=0
~~~

SF-2's preview-addressed catalog read returned `"configured_project_ref":null` and `"appointments":null,"appointment_indexes":[]`. It shows what the route returned with that ref supplied. It lacks a verified binding to the preview database and is historical. [SF-2 catalog record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md#read-only-ledger-and-catalog-output)

**Named record gap.** The approved old index name, exact `DROP` and replacement SQL, filename or version, and rollback should be traceable to the R12-2 and R12-5 migration sources or to an approval record held by their migration owners. The two pinned files preserve a different acceptance mechanism, and the search found no third file containing the requested index. The available sources cannot determine whether the underlying discrepancy originated in the record, in the files, or in packaging. The R12-2 and R12-5 migration owners must supply the approved index migration and rollback or reconcile the index criterion with the shipped reservation constraint. S6-3 could establish neither an authoritative executable index migration nor any of its three live controls.

## Provider route and current access

Round 12 recorded the last preview apply attempt and comparison as follows. Its exact apply invocation remains a source gap held by the Round 12 engineer, with the preview Supabase administrator holding provider activity records. [R12 acceptance record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/acceptance-record.md)

> Two managed applications of the pinned rules migration to `ferlxtisjxdvkjkgkqiy` ended when the execution runtime reset before returning a provider receipt. The subsequent read-back at 1:49 a.m. CST on November 30 found the same 213 ledger entries ending at `20261128142526`. Both Round 12 tables and both configuration/task RPCs were absent. The dependent calendar and task migration awaits the rules migration.

The later authenticated Supabase MCP management calls `get_project` and `list_branches`, each addressed to `ferlxtisjxdvkjkgkqiy`, returned the following. These responses establish the connector identity's inability to resolve or manage the supplied preview ref. The actual project and present ledger state require a preview-bound provider read. [SF-2 provider preflight](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md#managed-preview-route-and-receipt-state)

~~~json
{"error":{"name":"NotFoundException","message":"Project not found"}}
{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}
~~~

S6 `list_projects` discovery succeeded, projected to exact ref match and project count. The current managed environment status projection shows its restricted policy and the absence of runtime credentials or outbound identities. Discovery and status inspection were read-only. The previously blocked apply was left untouched.

~~~json
{"projects_returned":12,"exact_preview_ref_present":false}
{"observations_current":true,"network_policy":{"mode":"restricted","state":"enforced","allowed_hosts":[],"presets":["package_managers"],"preview_supabase_host_effective":false},"secrets":0,"runtime_variables":0,"outbound_identities":0}
~~~

~~~text
supabase: not installed on PATH
psql: not installed on PATH
~~~

S6-2's one in-environment preview Supabase probe to `ferlxtisjxdvkjkgkqiy.supabase.co` returned the following lines, with curl exit 56.

~~~text
HTTP/1.1 403 Forbidden
curl: (56) CONNECT tunnel failed, response 403
~~~

A verified dashboard SQL Editor session or an authorized direct or session-mode PostgreSQL connection to the exact preview ref would be a different route. The connector response and managed environment bindings exposed neither to this handoff. The migration ledger, schema and three insert results remain open. The production project received no test or migration traffic.

## Standing clearing action for the holder of working preview access

S5-3's clearing action stands unchanged. The SQL and rollback link in this verbatim excerpt points to the prior package, re-verified against the current opening candidate in the [S6-3 production set](s6-3-production-migration-set.md). [Original clearing action](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bde0626dd89680db6a2ca6f31e8c7e8332a29b58/docs/engineering/scheduling-next5/s5-3-migration-receipt.md#single-clearing-action-for-the-owner-of-preview-supabase-access)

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
