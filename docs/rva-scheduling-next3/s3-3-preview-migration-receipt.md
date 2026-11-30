# S3-3 preview migration receipt — MODE B

The preview migration receipt is **diagnosed-and-owned** by the holder of working Supabase access to ferlxtisjxdvkjkgkqiy. The authenticated connector cannot see this project and the environment has no authorized alternate writer. Neither migration was submitted. The provider apply receipts, preview ledger and index read-backs, duplicate rejection, and both insert controls remain unrun.

## Starting state established by S3-1

S3-1 verified the previous handoff's GitHub head, 6e8b6d58481cd6af2ebbcb61ec7924913f4b33ab. Its disposition reads verbatim.

> The preview migration receipt is **diagnosed-and-owned** by the holder of working Supabase access to `ferlxtisjxdvkjkgkqiy`. Authenticated project discovery omitted that ref, the earlier management preflight failed for that ref, and this environment exposed no project-scoped credentials or authorized alternate writer. Neither migration was submitted. The provider responses, ledger read-back, index-definition query, competing active insert, soft-deleted-row control, and different-client control have no current execution evidence.

Its packaged action is quoted at the end of this handoff. [S2-2 preview receipt record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e8b6d58481cd6af2ebbcb61ec7924913f4b33ab/docs/rva-scheduling-next2/s2-2.md)

## Exact migration set

Apply the Round 12 scheduling rules migration before the calendar and project tasks migration. The second file references public.scheduling_bookings, which the first creates.

| Apply order | Migration | Paired rollback |
| --- | --- | --- |
| 1 | supabase/migrations/20261130051859_round12_scheduling_rules.sql | supabase/rollbacks/20261130051859_round12_scheduling_rules.sql |
| 2 | supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql | supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql |

The [production migration package](s3-3-production-migration-set.md) quotes the complete forward and rollback SQL byte for byte and carries the match output from the pinned Round 12 source, PR #160's opening head, the follow-up files, and the S2-2 package. [R12-2 source](https://github.com/eaglevisiondigital/revitalizedacademy/tree/c1c145e86c85a0009953d14ab35e5499dd7f8426) · [R12-5 source](https://github.com/eaglevisiondigital/revitalizedacademy/tree/587eb30c69e5c8189d77ccf33a1cca61ba704f8e) · [S2-2 exact SQL package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e8b6d58481cd6af2ebbcb61ec7924913f4b33ab/docs/rva-scheduling-next2/s2-2-production-migration-set.md)

## Managed apply route evidence

The Round 12 acceptance record describes the original route verbatim.

> Two managed applications of the pinned rules migration to `ferlxtisjxdvkjkgkqiy` ended when the execution runtime reset before returning a provider receipt. The subsequent read-back at 1:49 a.m. CST on November 30 found the same 213 ledger entries ending at `20261128142526`. Both Round 12 tables and both configuration/task RPCs were absent. The dependent calendar and task migration awaits the rules migration.

The exact invocation and provider-side apply traces remain record gaps. The Round 12 engineer holds the task execution records and the Supabase project administrator holds the project activity. [R12-6 acceptance record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/acceptance-record.md)

SF-2 recorded these exact responses from Supabase MCP get_project and list_branches for ferlxtisjxdvkjkgkqiy.

~~~json
{"error":{"name":"NotFoundException","message":"Project not found"}}
{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}
~~~

The management preflight lacks access to the exact preview ref. The project lookup error describes what the authorized connector identity can resolve. The separately scoped catalog result with `"configured_project_ref":null` cannot establish this project's installed state. The prior management route was left untouched. [SF-2 provider preflight](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md)

## Current access evidence

Current authenticated Supabase list_projects succeeded. These values are derived from the returned projects array, with unrelated projects omitted.

~~~json
{"error":false,"projects_returned":12,"exact_preview_ref_present":false}
~~~

The managed environment status reported these selected fields, with the preset domain lists omitted.

~~~json
{"observations_current":true,"network_policy":{"mode":"restricted","state":"enforced","allowed_hosts":[],"presets":["package_managers"]},"secrets":[],"runtime_variables":[],"outbound_identities":[]}
~~~

The resolved effective domain list excludes the preview API, Supabase dashboard, and direct database host. S3-2's first probe of the preview API produced the following exact errors, with curl exit 56.

~~~text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
~~~

The preview API probe observes tunnel access. A project-bound SQL Editor session or a direct or session-mode PostgreSQL connection with a verified preview writer would be a different apply route. The current discovery and environment evidence establish no such authorized route here.

## Concurrent appointments index source gap

The pinned R12-2, R12-5, and opening candidate migration and rollback trees contain neither the approved index replacement SQL nor its rollback. The following search returned exit 1 and zero bytes of output.

~~~text
git grep -ni -E 'create[[:space:]]+unique[[:space:]]+index[[:space:]]+concurrently|public\.appointments|create table[[:space:]]+appointments' c1c145e86c85a0009953d14ab35e5499dd7f8426 587eb30c69e5c8189d77ccf33a1cca61ba704f8e b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1 -- supabase/migrations supabase/rollbacks
exit=1 stdout_bytes=0 stderr_bytes=0
~~~

Both verified migrations use transactions and the rules migration defines this exclusion constraint on private.scheduling_host_reservations.

~~~sql
  constraint scheduling_host_no_overlap exclude using gist (
    host_user_id with =, occupied with &&, logical_booking with <>
  )
~~~

The same migration includes the exception below.

~~~sql
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
~~~

That SQL establishes the shipped exclusion-constraint design. The old index name, the approved DROP statement and concurrent partial unique index SQL for public.appointments (start_at, client_id) WHERE deleted_at IS NULL, and the paired rollback remain missing from the pinned migration sources. The R12-2 and R12-5 migration owners own supplying those artifacts or reconciling that acceptance criterion with the shipped design. The index definition, duplicate active-row rejection, and both controls lack preview execution evidence. [Rules migration](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/migrations/20261130051859_round12_scheduling_rules.sql)

## Clearing action for the preview project access owner

In the [Supabase dashboard SQL Editor for ferlxtisjxdvkjkgkqiy](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/sql/new), verify the project ref and read the receipt queries below before applying SQL. If a version is missing from the ledger, reconcile its installed objects before deciding whether it requires application. Run the full SQL of 20261130051859_round12_scheduling_rules.sql first and 20261130051918_round12_calendar_and_project_tasks.sql second as separate executions. Use the [byte-verified full SQL](s3-3-production-migration-set.md). Capture each exact provider result and verify each transaction committed. For versions applied through the SQL Editor, use the project's **Connect** database URL to synchronize the ledger with the successfully applied files and capture both repair responses. [Supabase migration history repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)

~~~bash
supabase migration repair 20261130051859 --status applied --db-url "$RVA_PREVIEW_DB_URL"
supabase migration repair 20261130051918 --status applied --db-url "$RVA_PREVIEW_DB_URL"
~~~

If the migration owners supply the approved appointments index SQL and rollback, follow its approved ordering and run CREATE UNIQUE INDEX CONCURRENTLY as a standalone autocommit statement using the same project's direct or session-mode PostgreSQL connection. The index migration cannot run inside a transaction block. Read back the index definition and validity before registering an associated migration version.

Return the exact provider responses, the ledger rows for both migration versions, and the catalog's index definition including uniqueness, indexed columns, predicate and validity. For the index-backed preview proof, return the exact rejection from a second active fixture row at the same start_at and client_id, plus successful results for the same key with a soft-deleted predecessor and a simultaneous row for a different client. These are receipt requirements for the owner, with no execution claimed.

### Receipt queries

```sql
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
```

## Previous clearing action, verbatim

**Owner.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy`.

> Open the [Supabase dashboard SQL Editor for `ferlxtisjxdvkjkgkqiy`](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/sql/new) and verify the selected project ref. Read the ledger and index catalog using the queries below. Run the full SQL of `20261130051859_round12_scheduling_rules.sql` first and `20261130051918_round12_calendar_and_project_tasks.sql` second, in separate executions. Capture both exact provider responses and verify each committed before marking its version applied. The [full SQL and rollback package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e8b6d58481cd6af2ebbcb61ec7924913f4b33ab/docs/rva-scheduling-next2/s2-2-production-migration-set.md) supplies the exact files. If a version already exists or an execution result is ambiguous, reconcile the ledger and installed objects before executing it again.
>
> If the SQL Editor was the apply route, register only successfully committed versions using the same preview project's database connection from **Connect**. From a checkout containing the exact files under `supabase/migrations`, use `supabase migration repair 20261130051859 --status applied --db-url "$RVA_PREVIEW_DB_URL"` and `supabase migration repair 20261130051918 --status applied --db-url "$RVA_PREVIEW_DB_URL"`, in that order. Keep the connection string private and capture both repair results. [Supabase migration history repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)
>
> Resolve the approved concurrent index SQL and rollback with the R12-2 and R12-5 migration owners before claiming index-backed proof. The index migration cannot run inside a transaction block. Run the approved `CREATE UNIQUE INDEX CONCURRENTLY` as a standalone autocommit statement over the same project's direct or session-mode PostgreSQL connection from **Connect**. Follow the approved file's order for the index drop. Run each nontransactional statement separately, for example with `psql -X -v ON_ERROR_STOP=1 -c`, and verify index validity before recording that version as applied.
>
> Return the two exact apply responses, the `supabase_migrations.schema_migrations` result showing versions `20261130051859` and `20261130051918`, and the `pg_indexes` result showing the valid unique index definition. Complete the index proof with isolated preview fixtures and quote the exact rejection for a second active row with the same `start_at` and `client_id`, the successful same-key insert when the conflicting row has `deleted_at` populated, and the successful same-time insert for a different client.

[S2-2 preview receipt record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e8b6d58481cd6af2ebbcb61ec7924913f4b33ab/docs/rva-scheduling-next2/s2-2.md)
