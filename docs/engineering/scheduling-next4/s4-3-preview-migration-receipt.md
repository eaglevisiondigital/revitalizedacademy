# S4-3 preview migration receipt — MODE B

The preview migration receipt is diagnosed-and-owned by **the holder of working Supabase access to `ferlxtisjxdvkjkgkqiy`**. This round confirmed that the authenticated connector does not list the exact preview project and that this environment has no available authorized alternate writer. Both forward SQL files and paired rollbacks are byte-verified in the [production migration set](s4-3-production-migration-set.md). Provider apply receipts, preview ledger and index read-backs, and the three preview insert checks remain open.

## S4-1 established starting state

S4-1 supplied the following S3-3 disposition from verified GitHub head `ca16b67c40c5229a62e14ae4ab44bb45ed1bfff4`.

> The preview migration receipt is **diagnosed-and-owned** by the holder of working Supabase access to ferlxtisjxdvkjkgkqiy. The authenticated connector cannot see this project and the environment has no authorized alternate writer. Neither migration was submitted. The provider apply receipts, preview ledger and index read-backs, duplicate rejection, and both insert controls remain unrun.

[S3-3 preview migration receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/ca16b67c40c5229a62e14ae4ab44bb45ed1bfff4/docs/rva-scheduling-next3/s3-3-preview-migration-receipt.md)

S3-3 packaged this action for the same owner. The receipt queries follow the corresponding action in this handoff.

~~~~text
In the [Supabase dashboard SQL Editor for ferlxtisjxdvkjkgkqiy](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/sql/new), verify the project ref and read the receipt queries below before applying SQL. If a version is missing from the ledger, reconcile its installed objects before deciding whether it requires application. Run the full SQL of 20261130051859_round12_scheduling_rules.sql first and 20261130051918_round12_calendar_and_project_tasks.sql second as separate executions. Use the [byte-verified full SQL](s3-3-production-migration-set.md). Capture each exact provider result and verify each transaction committed. For versions applied through the SQL Editor, use the project's **Connect** database URL to synchronize the ledger with the successfully applied files and capture both repair responses. [Supabase migration history repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)

~~~bash
supabase migration repair 20261130051859 --status applied --db-url "$RVA_PREVIEW_DB_URL"
supabase migration repair 20261130051918 --status applied --db-url "$RVA_PREVIEW_DB_URL"
~~~

If the migration owners supply the approved appointments index SQL and rollback, follow its approved ordering and run CREATE UNIQUE INDEX CONCURRENTLY as a standalone autocommit statement using the same project's direct or session-mode PostgreSQL connection. The index migration cannot run inside a transaction block. Read back the index definition and validity before registering an associated migration version.

Return the exact provider responses, the ledger rows for both migration versions, and the catalog's index definition including uniqueness, indexed columns, predicate and validity. For the index-backed preview proof, return the exact rejection from a second active fixture row at the same start_at and client_id, plus successful results for the same key with a soft-deleted predecessor and a simultaneous row for a different client. These are receipt requirements for the owner, with no execution claimed.
~~~~

[S3-3 clearing action](https://github.com/eaglevisiondigital/revitalizedacademy/blob/ca16b67c40c5229a62e14ae4ab44bb45ed1bfff4/docs/rva-scheduling-next3/s3-3-preview-migration-receipt.md#clearing-action-for-the-preview-project-access-owner)

## Managed apply route

The Round 12 record describes the original managed route and last confirmed catalog read-back.

> Two managed applications of the pinned rules migration to `ferlxtisjxdvkjkgkqiy` ended when the execution runtime reset before returning a provider receipt. The subsequent read-back at 1:49 a.m. CST on November 30 found the same 213 ledger entries ending at `20261128142526`. Both Round 12 tables and both configuration/task RPCs were absent. The dependent calendar and task migration awaits the rules migration.

The precise invocation and provider traces remain record gaps. The Round 12 engineer holds the task execution records and the preview project administrator holds the provider activity. [Round 12 acceptance record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/acceptance-record.md)

The SF-2 Supabase MCP management preflight for the exact preview ref returned the following, quoted in the order of the `get_project` and `list_branches` calls. The errors describe what that connector identity can resolve and access.

~~~json
{"error":{"name":"NotFoundException","message":"Project not found"}}
{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}
~~~

[SF-2 provider preflight](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md)

This round's authenticated Supabase `list_projects` succeeded. The following projection records the returned count and exact-match result, with unrelated projects omitted.

~~~json
{"error":false,"projects_returned":12,"exact_preview_ref_present":false}
~~~

This round's managed environment returned these selected fields. Its effective host list contains no Supabase hosts.

~~~json
{"observations_current":true,"network_policy":{"mode":"restricted","state":"enforced","allowed_hosts":[],"presets":["package_managers"]},"secrets":[],"runtime_variables":[],"outbound_identities":[]}
~~~

S4-2's opening HTTPS HEAD against `ferlxtisjxdvkjkgkqiy.supabase.co` returned exit 56 and these lines.

~~~text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
~~~

[S4-2 opening probe record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/ce0f19f236486658ea05475b41d52ddefe2f6e07/docs/engineering/scheduling-next4/hosted-booking-proof.md)

A verified preview-bound Supabase SQL Editor session or direct/session-mode PostgreSQL writer would provide a different apply route. Current discovery and environment evidence establish neither one. The old managed write path was left untouched. Preview apply, ledger and index read-back, duplicate rejection and both controls are unrun this round.

## Exact SQL and appointments index source gap

The full SQL is quoted in the [production migration set](s4-3-production-migration-set.md) in this order.

1. `supabase/migrations/20261130051859_round12_scheduling_rules.sql` from R12-2 at `c1c145e86c85a0009953d14ab35e5499dd7f8426`.
2. `supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql` from R12-5 at `587eb30c69e5c8189d77ccf33a1cca61ba704f8e`.

The pinned R12-2, R12-5, PR #160 and scheduling follow-up migration and rollback trees produced this search output.

~~~text
git grep -ni -E 'create[[:space:]]+unique[[:space:]]+index[[:space:]]+concurrently|public\.appointments|create table[[:space:]]+appointments' c1c145e86c85a0009953d14ab35e5499dd7f8426 587eb30c69e5c8189d77ccf33a1cca61ba704f8e b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1 0628455e6cc522120757f9888dc8eeceba816cc6 -- supabase/migrations supabase/rollbacks
exit=1 stdout_bytes=0 stderr_bytes=0
~~~

The rules file implements overlapping-host protection on `private.scheduling_host_reservations` with this exclusion constraint and exception.

~~~sql
  constraint scheduling_host_no_overlap exclude using gist (
    host_user_id with =, occupied with &&, logical_booking with <>
  )
~~~

~~~sql
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
~~~

The approved old index name, DROP statement, replacement `CREATE UNIQUE INDEX CONCURRENTLY` on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL`, migration version, and paired rollback remain missing from the named sources. The R12-2 and R12-5 migration owners own supplying those artifacts or reconciling the index-backed acceptance criterion with the shipped exclusion constraint. [Pinned scheduling rules](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/migrations/20261130051859_round12_scheduling_rules.sql#L137) · [S3-3 index source gap](https://github.com/eaglevisiondigital/revitalizedacademy/blob/ca16b67c40c5229a62e14ae4ab44bb45ed1bfff4/docs/rva-scheduling-next3/s3-3-preview-migration-receipt.md#concurrent-appointments-index-source-gap)

## Clearing action for the holder of working preview Supabase access

Open the Supabase dashboard SQL Editor for project `ferlxtisjxdvkjkgkqiy` and verify the selected project ref. Run the receipt queries below as a preflight. Reconcile missing ledger rows with installed objects before applying any SQL. If unapplied, run the exact [full SQL](s4-3-production-migration-set.md) of `20261130051859_round12_scheduling_rules.sql` first and `20261130051918_round12_calendar_and_project_tasks.sql` second in separate executions. Capture each provider response and confirm each transaction committed. [Preview SQL Editor](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/sql/new)

For migrations committed through the SQL Editor, synchronize the ledger with the verified successful versions from a checkout containing the exact files. Use the same preview project's database URL from **Connect**. Run the corresponding repair commands only for successfully committed versions and capture each repair response. [Supabase migration history repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)

~~~bash
supabase migration repair 20261130051859 --status applied --db-url "$RVA_PREVIEW_DB_URL"
supabase migration repair 20261130051918 --status applied --db-url "$RVA_PREVIEW_DB_URL"
~~~

When the migration owners supply the approved index migration and rollback, follow its approved drop and creation order. Use the same preview project's direct or session-mode PostgreSQL connection and run `CREATE UNIQUE INDEX CONCURRENTLY` as a standalone autocommit statement. The index migration cannot run inside a transaction block. Read back its definition and validity before recording the associated migration version.

Return both exact provider apply responses, the two migration ledger rows, and the index catalog result showing its name, uniqueness, columns, predicate, and validity. On isolated preview fixtures, return the exact rejection of a second active row at the same `start_at` and `client_id` and the quoted success of both controls: the same key after soft-deletion of its conflicting row, and a different client at the same `start_at`.

~~~sql
select version, name
from supabase_migrations.schema_migrations
where version in ('20261130051859', '20261130051918')
order by version;

select indexes.schemaname, indexes.tablename, indexes.indexname,
       indexes.indexdef, catalog.indisvalid
from pg_indexes as indexes
join pg_namespace as schema on schema.nspname = indexes.schemaname
join pg_class as relation on relation.relnamespace = schema.oid
  and relation.relname = indexes.indexname
join pg_index as catalog on catalog.indexrelid = relation.oid
where indexes.schemaname = 'public' and indexes.tablename = 'appointments'
order by indexes.indexname;
~~~
