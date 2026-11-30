# S-2 preview migration receipt

## Identified migration sources

The pinned Round 12 migration branches are `codex/rva-r12-2` at `c1c145e86c85a0009953d14ab35e5499dd7f8426` and `codex/rva-r12-5` at `587eb30c69e5c8189d77ccf33a1cca61ba704f8e`. The SF-2 record names the files verbatim as `20261130051859_round12_scheduling_rules.sql` and `20261130051918_round12_calendar_and_project_tasks.sql`. Both forward files and their rollbacks match the integrated candidate `afed8496a80338aa81476397c75654c30f923e5a` and SF-2 `0628455e6cc522120757f9888dc8eeceba816cc6` byte for byte. [SF-2 naming and hashes](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-production-migration-set.md)

1. `supabase/migrations/20261130051859_round12_scheduling_rules.sql`
2. `supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql`

[Full forward and rollback SQL from the pinned Git blobs](s-2-migration-sql.md)

## Route diagnosis

The R12-6 acceptance record describes the earlier writes as follows:

> Two managed applications of the pinned rules migration to `ferlxtisjxdvkjkgkqiy` ended when the execution runtime reset before returning a provider receipt. The subsequent read-back at 1:49 a.m. CST on November 30 found the same 213 ledger entries ending at `20261128142526`. Both Round 12 tables and both configuration/task RPCs were absent. The dependent calendar and task migration awaits the rules migration.

The record identifies the managed route and exact project ref. Its exact write invocation and provider response are absent. SF-2 then preflighted the Supabase MCP management connector against the same ref, with no apply submitted. SF-2 recorded these exact provider responses:

```json
{"error":{"name":"NotFoundException","message":"Project not found"}}
{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}
```

The first response came from `get_project` and the second from `list_branches`. The SF-2 record also captures what the separately scoped catalog actually returned:

```json
[{"configured_project_ref":null,"appointments":null,"journey_appointments":"journey_appointments","scheduling_bookings":null,"scheduling_purposes":null,"scheduling_host_reservations":null,"project_tasks":null,"scheduling_config":null,"project_task_access":null,"history_rows":213,"latest_history_version":"20261128142526","queried_history_versions":[],"appointment_indexes":[]}]
```

The evidence for the earlier write invocation and any provider-side apply trace belongs in the Round 12 execution log and Supabase project activity, held respectively by the Round 12 engineer and the Supabase project administrator. [R12-6 managed attempts](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/acceptance-record.md) · [SF-2 provider and catalog record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md)

This round queried project metadata only through the management connector, using `get_project({"id":"ferlxtisjxdvkjkgkqiy"})`. The response was:

```json
{"error":{"name":"NotFoundException","message":"Project not found"}}
```

The connector's authenticated discovery listed 12 projects and the exact preview ref was absent. The current environment control plane returned the following selected fields:

```text
"observations_current":true
"mode":"restricted","state":"enforced","allowed_hosts":[]
"secrets":[],"runtime_variables":[],"outbound_identities":[]
```

The current connector cannot resolve the project in its scope. The historical permission response and current project discovery establish that this identity has no demonstrated management access to the exact preview ref. The earlier catalog had no identity binding in its returned row. A working project-scoped database credential or another authorized migration writer was unavailable in this environment. This round submitted no migration or test insert and obtained no provider receipt.

## Concurrent index source gap

Across both pinned forward files and the integrated candidate, searching for `CREATE UNIQUE INDEX CONCURRENTLY` and `public.appointments` found no match. The actual rules migration contains:

```sql
  constraint scheduling_host_no_overlap exclude using gist (
    host_user_id with =, occupied with &&, logical_booking with <>
  )
```

It installs the constraint on `private.scheduling_host_reservations`. The same migration maps the named constraint violation to:

```sql
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
```

The calendar and project tasks migration depends on `public.scheduling_bookings` from the rules migration. Its dependency fixes the two files' order. Neither source contains the old index name, the requested replacement index on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL`, or a rollback for that index. SF-2's earlier catalog also returned `"appointments":null,"appointment_indexes":[]` for the preview-addressed query. The authoritative index file and rollback belong in the R12-2 and R12-5 source record, held by the R12-2 and R12-5 migration owners. Those owners must provide the approved index SQL and rollback, or provide a reconciled acceptance specification for the host-reservation constraint. The index definition, conflicting insert rejection, soft-deleted-row control, and different-client control remain open.

## Packaged preview action

**Owner.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy`.

1. Open the [Supabase dashboard SQL Editor for project `ferlxtisjxdvkjkgkqiy`](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/sql/new). Verify the selected project ref and record the pre-apply ledger and catalog with the queries below. Have the R12-2 and R12-5 migration owners reconcile the concurrent index source gap before treating this package as the complete index-backed proof.
2. For the confirmed two-file scheduling set, run the [full SQL](s-2-migration-sql.md) of `20261130051859_round12_scheduling_rules.sql` first. Capture the exact provider result. Run `20261130051918_round12_calendar_and_project_tasks.sql` second after the first succeeds and capture the second provider result. Skip any version already present only after checking its installed state and corresponding SQL against the pinned version. If a run returns an ambiguous status, reconcile the ledger and installed objects before retrying.
3. If using the dashboard SQL Editor, confirm each exact SQL file committed successfully before registering that version using the Supabase CLI on the same preview database. From a checkout with the two exact files under `supabase/migrations`, run `supabase migration repair 20261130051859 --status applied --db-url "$RVA_PREVIEW_DB_URL"` for the rules file and `supabase migration repair 20261130051918 --status applied --db-url "$RVA_PREVIEW_DB_URL"` for the dependent file. `RVA_PREVIEW_DB_URL` comes from that project's dashboard **Connect** panel and stays private. Capture each repair output and the final ledger. The repair command registers already-applied SQL. [Supabase migration history repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)
4. The index migration cannot run inside a transaction block. If the owners supply the approved index change, run the approved `CREATE UNIQUE INDEX CONCURRENTLY` as a standalone autocommit statement over the preview project's direct or session pooler PostgreSQL connection from **Connect**. Follow the file's reviewed order for the preceding index drop. Use a separate PostgreSQL command for each nontransactional statement via `psql -X -v ON_ERROR_STOP=1 -c` and capture each provider result. Confirm the index is valid before recording its migration version as applied.
5. Return the two migration provider success responses and the `supabase_migrations.schema_migrations` output showing both versions present. Return the exact `pg_indexes` definition and its validity from the query below. For the index-backed acceptance, return the exact conflicting insert error and the successful outputs of both controls on isolated preview fixtures. Capture the conflicting active row and same-start inserts for the soft-deleted-row and different-client controls under the approved preview test procedure.

### Exact read-back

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

## Acceptance state

| Item | Evidence |
| --- | --- |
| Both identified filenames, complete forward SQL and rollbacks | Matched to R12-2, R12-5, R12-6 and SF-2 source blobs. [Exact SQL](s-2-migration-sql.md) |
| Preview provider receipts and applied ledger | Open with the holder of working Supabase access to `ferlxtisjxdvkjkgkqiy`. Project discovery failed and no apply was submitted. |
| Concurrent index source and rollback | Named record gap with R12-2 and R12-5 migration owners. The pinned set implements host-reservation exclusion. |
| Preview index definition, conflict rejection and both controls | Unrun. The access and source gaps block acceptance. |
| Production migration package | [S-2 production migration set](s-2-production-migration-set.md). |
