# S5-3 preview migration receipt — Mode B

The preview migration receipt is diagnosed-and-owned by **the holder of working Supabase access to `ferlxtisjxdvkjkgkqiy`**. The authenticated connector does not list the exact preview project. This environment has no verified preview-bound database writer. No migration, provider ledger read-back, index catalog read-back, or fixture insert was executed in this round. The independent source gap for the concurrent appointments index remains with the R12-2 and R12-5 migration owners.

## State established by S5-1

S5-1 verified the S4-3 closing at GitHub head `a298b34bc8bb8530c23c5bcb973546d1925eb1e7`. Its disposition reads verbatim.

~~~~text
The preview migration receipt is diagnosed-and-owned by **the holder of working Supabase access to `ferlxtisjxdvkjkgkqiy`**. This round confirmed that the authenticated connector does not list the exact preview project and that this environment has no available authorized alternate writer. Both forward SQL files and paired rollbacks are byte-verified in the [production migration set](s4-3-production-migration-set.md). Provider apply receipts, preview ledger and index read-backs, and the three preview insert checks remain open.
~~~~

S4-3 packaged the following clearing action verbatim. Its relative package reference points to the [S4-3 migration set](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a298b34bc8bb8530c23c5bcb973546d1925eb1e7/docs/engineering/scheduling-next4/s4-3-production-migration-set.md).

~~~~text
Open the Supabase dashboard SQL Editor for project `ferlxtisjxdvkjkgkqiy` and verify the selected project ref. Run the receipt queries below as a preflight. Reconcile missing ledger rows with installed objects before applying any SQL. If unapplied, run the exact [full SQL](s4-3-production-migration-set.md) of `20261130051859_round12_scheduling_rules.sql` first and `20261130051918_round12_calendar_and_project_tasks.sql` second in separate executions. Capture each provider response and confirm each transaction committed. [Preview SQL Editor](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/sql/new)

For migrations committed through the SQL Editor, synchronize the ledger with the verified successful versions from a checkout containing the exact files. Use the same preview project's database URL from **Connect**. Run the corresponding repair commands only for successfully committed versions and capture each repair response. [Supabase migration history repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)

~~~bash
supabase migration repair 20261130051859 --status applied --db-url "$RVA_PREVIEW_DB_URL"
supabase migration repair 20261130051918 --status applied --db-url "$RVA_PREVIEW_DB_URL"
~~~

When the migration owners supply the approved index migration and rollback, follow its approved drop and creation order. Use the same preview project's direct or session-mode PostgreSQL connection and run `CREATE UNIQUE INDEX CONCURRENTLY` as a standalone autocommit statement. The index migration cannot run inside a transaction block. Read back its definition and validity before recording the associated migration version.

Return both exact provider apply responses, the two migration ledger rows, and the index catalog result showing its name, uniqueness, columns, predicate, and validity. On isolated preview fixtures, return the exact rejection of a second active row at the same `start_at` and `client_id` and the quoted success of both controls: the same key after soft-deletion of its conflicting row, and a different client at the same `start_at`.
~~~~

[S4-3 receipt and original clearing action](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a298b34bc8bb8530c23c5bcb973546d1925eb1e7/docs/engineering/scheduling-next4/s4-3-preview-migration-receipt.md#clearing-action-for-the-holder-of-working-preview-supabase-access)

## Managed apply route

The Round 12 acceptance record, quoted by S4-3, reports the last known provider-ledger observation.

> Two managed applications of the pinned rules migration to `ferlxtisjxdvkjkgkqiy` ended when the execution runtime reset before returning a provider receipt. The subsequent read-back at 1:49 a.m. CST on November 30 found the same 213 ledger entries ending at `20261128142526`. Both Round 12 tables and both configuration/task RPCs were absent. The dependent calendar and task migration awaits the rules migration.

The Round 12 engineer owns the missing exact managed invocation. The preview Supabase administrator owns provider activity records. [Round 12 acceptance record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/acceptance-record.md)

SF-2 then used the authenticated Supabase MCP management route, `get_project` and `list_branches` in this order, on the exact preview ref. The responses establish that this connector identity could neither resolve the project nor perform the management operation. The responses leave the project's actual existence and migration state open from this identity.

~~~json
{"error":{"name":"NotFoundException","message":"Project not found"}}
{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}
~~~

[SF-2 provider preflight](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md)

The current authenticated Supabase `list_projects` response was projected to its count and exact preview-ref match. No project contents or keys were requested.

~~~json
{"projects_returned":12,"exact_preview_ref_present":false}
~~~

The current managed environment status projection returned the following. The preview Supabase host was absent from the effective host list.

~~~json
{"observations_current":true,"network_policy":{"mode":"restricted","state":"enforced","allowed_hosts":[],"presets":["package_managers"]},"secrets":0,"runtime_variables":0,"outbound_identities":0}
~~~

S5-2's only preview Supabase probe returned these lines.

~~~text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
~~~

The environment has neither Supabase CLI nor `psql` on `PATH` and exposed no preview database connection binding. A preview-authorized dashboard SQL Editor or direct/session-mode PostgreSQL writer would be a different route. The available project discovery and environment observations supplied neither one. The previously blocked managed apply was left untouched.

## Exact migration set and source gap

The two pinned forward files in scope and their paired rollbacks are quoted in full, byte-verified, and ordered in the [S5-3 production migration set](s5-3-production-migration-set.md). The first is `20261130051859_round12_scheduling_rules.sql` and the second is `20261130051918_round12_calendar_and_project_tasks.sql`. The current candidate also has the separately tracked, dependent `20261130202000_d10_booking_policy.sql` and rollback. Its ledger, scheduler job and provider receipt remain unverified on preview.

The source check searched the named R12, follow-up, S4-3 and candidate migration and rollback trees. The checker returned exit 1 with empty stdout and stderr.

~~~text
git grep -ni -E 'create[[:space:]]+unique[[:space:]]+index[[:space:]]+concurrently|public\.appointments|create table[[:space:]]+appointments' c1c145e 587eb30 0628455e a298b34b 7185799 -- supabase/migrations supabase/rollbacks
exit=1 stdout_bytes=0 stderr_bytes=0
~~~

The R12-2 rules file creates the GiST exclusion constraint `scheduling_host_no_overlap` on `private.scheduling_host_reservations`. The candidate uses that constraint to map overlapping host reservations to `SLOT_TAKEN`. The bundle's independent acceptance check concerns the unique active-client key on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL`. The approved old index name, exact DROP and replacement statements, migration filename/version, and rollback are still missing from these sources. The R12-2 and R12-5 migration owners must supply the approved files or reconcile the acceptance criterion against the shipped constraint. The live index-backed checks remain open. [R12-2 rules](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/migrations/20261130051859_round12_scheduling_rules.sql#L137) · [S4-3 source gap](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a298b34bc8bb8530c23c5bcb973546d1925eb1e7/docs/engineering/scheduling-next4/s4-3-preview-migration-receipt.md#exact-sql-and-appointments-index-source-gap)

## Single clearing action for the owner of preview Supabase access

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
