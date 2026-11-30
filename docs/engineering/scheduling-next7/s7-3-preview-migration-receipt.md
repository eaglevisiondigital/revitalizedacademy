# S7-3 preview migration receipt — Mode B

**Diagnosed-and-owned.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the pending preview migration receipt. The current connector discovery omits the exact preview project and this environment exposes no verified preview-bound writer. The R12-2 and R12-5 migration owners hold the independent concurrent appointments index source gap. Provider apply receipts, current migration ledger and index read-backs, the duplicate rejection, and both control inserts remain open. S7-2 step 10 has no index-backed evidence. [Ordered migration SQL and paired rollbacks](s7-3-production-migration-set.md)

## S7-1 starting state

S7-1 verified `codex/rva-sn6-3` at `db32760575189a08b1c9758a03c299ff4fdfa8b3` on GitHub. The S6-3 closing reads verbatim. [S6-3 preview migration receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/db32760575189a08b1c9758a03c299ff4fdfa8b3/docs/engineering/scheduling-next6/s6-3-preview-migration-receipt.md)

> **Diagnosed-and-owned.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the pending provider receipt. The connector account cannot resolve or manage the exact preview ref, and the managed environment exposes no verified preview database writer. The R12-2 and R12-5 migration owners hold the separate concurrent index source gap. No provider apply, fresh ledger or index read-back, or preview fixture check ran. S6-2's step 10 has no index-backed proof from this handoff.

## Pinned SQL and concurrent index source

S7-3 verified PR #160 opened at `c4cf9e2de0fdebdf7c96e09adf4dec761b48697a`. The pinned files match the ordered originals from R12-2 and R12-5, the full S5-3 and S6-3 SQL blocks, and the candidate. The first forward creates scheduling configuration, booking RPCs, auditing, and host reservations. Its exact GiST exclusion constraint and error mapping are quoted below. [R12-2 pinned rules SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/migrations/20261130051859_round12_scheduling_rules.sql#L128)

~~~sql
  constraint scheduling_host_no_overlap exclude using gist (
    host_user_id with =, occupied with &&, logical_booking with <>
  )
~~~

~~~sql
  if constraint_name = 'scheduling_host_no_overlap' then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
~~~

The second forward begins with the following change, then installs scheduling calendar and status methods, project-task storage, and its scoped access methods. [R12-5 pinned calendar and tasks SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/587eb30c69e5c8189d77ccf33a1cca61ba704f8e/supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql)

~~~sql
alter table public.scheduling_bookings add column if not exists status_note text;
~~~

The charter calls for dropping the existing index and running `CREATE UNIQUE INDEX CONCURRENTLY` on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL`. Neither pinned file contains that operation. S7-3 searched all 44 GitHub-verified scheduling branch heads from R12, follow-up, and next through next6. The migration and rollback search covered `CREATE` and `DROP` concurrent index DDL, named `public.appointments` references, and `CREATE TABLE appointments`. The expanded search found descriptions and run instructions in scheduling records. The matched documents preserve the absence of the approved executable index migration. [S5-3 pinned discrepancy](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bde0626dd89680db6a2ca6f31e8c7e8332a29b58/docs/engineering/scheduling-next5/s5-3-migration-receipt.md#exact-migration-set-and-source-gap) · [S6-3 source gap](https://github.com/eaglevisiondigital/revitalizedacademy/blob/db32760575189a08b1c9758a03c299ff4fdfa8b3/docs/engineering/scheduling-next6/s6-3-preview-migration-receipt.md#pinned-files-and-index-source-gap)

~~~text
migration_and_rollback_ddl: heads=44 exit=1 stdout_bytes=0 stderr_bytes=0
preview_release_related_file_content: heads=44 exit=0 stdout_bytes=26425 stderr_bytes=0
~~~

S6-3 described its six-file byte comparison as follows. [S6-3 production migration set](https://github.com/eaglevisiondigital/revitalizedacademy/blob/db32760575189a08b1c9758a03c299ff4fdfa8b3/docs/engineering/scheduling-next6/s6-3-production-migration-set.md#byte-comparison)

> Each SQL block below matched the complete Git blob from its pinned source, the exact S5-3 package SQL block at `bde0626dd89680db6a2ca6f31e8c7e8332a29b58`, and PR #160 opening candidate `dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c`, including the final newline. The output records Git blob IDs and SHA-256 digests. No provider apply receipt was available for comparison.

S6-6 separately included two team-host files, for eight files total. Its closing comparison reads as follows. [S6-6 release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3b38b7bf94506f5f58b637699f500edcc4a988e3/docs/engineering/scheduling-next6/release-package.md)

> The full six S6-3 SQL fences were compared character for character, including trailing newlines, against the candidate. The two S5-5 team-host Git blobs were compared against the candidate with the same byte check. The comparison baseline is the packaged SQL. The preview provider application and ledger remain unverified.

~~~text
8/8 exact matches, including trailing newlines
~~~

The comparisons account for four forward files and four rollbacks. Matching their bytes confirms what was packaged, and each source preserves the concurrent index gap. **Named record gap:** the approved old index name, exact `DROP`, complete concurrent replacement SQL, migration filename or version, and paired rollback are absent from the inspected branches and packages. The R12-2 and R12-5 migration owners hold the source and must supply it or reconcile the separate index criterion with the shipped exclusion constraint. The evidence leaves open whether the underlying discrepancy originated in the record, in a file, or in packaging. The historical SF-2 catalog response `"configured_project_ref":null` and `"appointments":null,"appointment_indexes":[]` had no verified preview binding. [SF-2 historical catalog](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md#read-only-ledger-and-catalog-output) · [Full S7-3 SQL and byte comparison](s7-3-production-migration-set.md)

## Provider route

The Round 12 acceptance record quotes the prior managed application attempt and read-back. The Round 12 engineer holds the exact missing invocation and the preview Supabase administrator holds provider activity. [R12 acceptance record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/acceptance-record.md)

> Two managed applications of the pinned rules migration to `ferlxtisjxdvkjkgkqiy` ended when the execution runtime reset before returning a provider receipt. The subsequent read-back at 1:49 a.m. CST on November 30 found the same 213 ledger entries ending at `20261128142526`. Both Round 12 tables and both configuration/task RPCs were absent. The dependent calendar and task migration awaits the rules migration.

SF-2 addressed the same project ref with authenticated Supabase MCP `get_project` and `list_branches`, in that order. The connector identity could neither resolve the ref nor perform the management operation. Its responses leave the current preview database state open. S5-3 and S6-3 each recorded `{"projects_returned":12,"exact_preview_ref_present":false}`. [SF-2 provider preflight](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md#managed-preview-route-and-receipt-state) · [S5-3 discovery](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bde0626dd89680db6a2ca6f31e8c7e8332a29b58/docs/engineering/scheduling-next5/s5-3-migration-receipt.md#managed-apply-route)

~~~json
{"error":{"name":"NotFoundException","message":"Project not found"}}
{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}
~~~

S7-3 ran read-only connector discovery and checked the managed environment configuration and installed clients. The projections are below. S7-2 owns the round's only preview-host probes. The blocked apply route remained untouched. [S7-2 branch](https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn7-2)

~~~json
{"projects_returned":12,"exact_preview_ref_present":false}
{"observations_current":true,"network_policy":{"mode":"restricted","state":"enforced","allowed_hosts":[],"preview_supabase_host_effective":false},"secrets":0,"runtime_variables":0,"outbound_identities":0}
{"preview_specific_environment_variable_names":[],"supabase_cli":false,"psql":false}
~~~

S7-2 returned the following lines for `ferlxtisjxdvkjkgkqiy.supabase.co`.

~~~text
HTTP/1.1 403 Forbidden
curl: (56) CONNECT tunnel failed, response 403
~~~

A preview-authorized dashboard SQL Editor session or a direct or session-mode PostgreSQL writer would be a different route. The current results expose neither for this project. No preview migration, provider read-back, or live fixture assertion ran in S7-3. No production test or migration ran.

## Standing single clearing action

The **holder of working Supabase access to `ferlxtisjxdvkjkgkqiy`** owns the exact clearing action in S6-3, which remains standing verbatim at the linked anchor. It specifies the project SQL Editor, preflight, exact order and SQL, provider response, migration-history registration and read-back, index definition and validity, and all three fixture results. The authoritative concurrent index source remains a prerequisite for its index phase. The S7-3 package supplies the byte-matched full SQL and rollbacks and carries the separate D10 candidate files from S6-6. The two pinned receipt files and their procedure are unchanged. [S6-3 standing clearing action](https://github.com/eaglevisiondigital/revitalizedacademy/blob/db32760575189a08b1c9758a03c299ff4fdfa8b3/docs/engineering/scheduling-next6/s6-3-preview-migration-receipt.md#standing-clearing-action-for-the-holder-of-working-preview-access) · [S7-3 release SQL](s7-3-production-migration-set.md)
