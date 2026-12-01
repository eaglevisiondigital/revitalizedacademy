# S9-3 preview migration receipt (MODE B)

**Diagnosed-and-owned.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the pending provider receipts, current ledger and index read-back, and three preview fixture results. The current connector identity cannot discover the project. The R12-2 and R12-5 migration owners hold the separate approved concurrent appointments index source gap. The index-backed part of S9-2 step 10 remains unproven. [Byte-verified migration SQL and rollbacks](s9-3-production-migration-set.md)

## Starting state established by S9-1

S9-1 verified `codex/rva-sn8-3` at `72ec7da0bb5fb8fa237a05ade67703c57b475869` and PR #160 opening at `629210135fc51db2b51797ad941467c0ddf90326`. The prior task's direct record is an S9-1 record gap. The verified branch records the following closing. [S8-3 preview receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-preview-migration-receipt.md)

> **Diagnosed-and-owned.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the pending provider receipts, current ledger and index read-back, and three preview fixture results. Read-only connector discovery omits the exact project. The managed environment has no verified preview-bound database writer. The R12-2 and R12-5 migration owners hold the separate concurrent appointments index source gap. The index-backed part of S8-2 step 10 remains open.

## Pinned sources and the concurrent index gap

The two outstanding receipt files remain `20261130051859_round12_scheduling_rules.sql` from `codex/rva-r12-2` at `c1c145e86c85a0009953d14ab35e5499dd7f8426`, followed by `20261130051918_round12_calendar_and_project_tasks.sql` from `codex/rva-r12-5` at `587eb30c69e5c8189d77ccf33a1cca61ba704f8e`. The complete forward SQL and same-name rollbacks are quoted in the migration set. [Full SQL and execution order](s9-3-production-migration-set.md)

The rules file defines the GiST reservation constraint on `private.scheduling_host_reservations` and maps that constraint's error to `SLOT_TAKEN`. [Pinned rules constraint](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/migrations/20261130051859_round12_scheduling_rules.sql#L125-L140) · [Pinned error mapping](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/migrations/20261130051859_round12_scheduling_rules.sql#L723-L728)

~~~sql
  constraint scheduling_host_no_overlap exclude using gist (
    host_user_id with =, occupied with &&, logical_booking with <>
  )
~~~

~~~sql
  if constraint_name = 'scheduling_host_no_overlap' then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
~~~

The calendar and tasks file adds calendar and status methods and project-task storage. Its initial schema changes read as follows. [Pinned calendar and tasks SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/587eb30c69e5c8189d77ccf33a1cca61ba704f8e/supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql#L5-L6)

~~~sql
alter table public.scheduling_bookings add column if not exists status_note text;
create index if not exists scheduling_bookings_calendar_idx on public.scheduling_bookings (starts_at, id);
~~~

Both pinned files operate on different relations or keys from the separately chartered `CREATE UNIQUE INDEX CONCURRENTLY` on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL`. A new search checked distinct migration and rollback blobs at all 56 GitHub-verified scheduling refs for concurrent unique creation, concurrent drop and the appointments column pair, allowing whitespace and newlines between tokens. The complete approved concurrent-index migration remains unidentified. [S8-3 prior search and pinned sources](https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-preview-migration-receipt.md#pinned-source-discrepancy)

~~~text
Scheduling refs: 56; distinct migration and rollback SQL blobs: 63; statement/column-pair matches: 0
~~~

S8-3 verified the original pinned Git blobs and all carried release files. S8-3 gives the following S6-6 comparison verbatim and identifies its eight files as four forwards and four rollbacks. The comparison confirms agreement across packaged and repository sources. It supplies no provider apply receipt or concurrent-index source. [S6-6 release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3b38b7bf94506f5f58b637699f500edcc4a988e3/docs/engineering/scheduling-next6/release-package.md) · [S8-3 package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-production-migration-set.md#closing-candidate-byte-comparison)

> The full six S6-3 SQL fences were compared character for character, including trailing newlines, against the candidate. The two S5-5 team-host Git blobs were compared against the candidate with the same byte check. The comparison baseline is the packaged SQL. The preview provider application and ledger remain unverified.

~~~text
8/8 exact matches, including trailing newlines
~~~

This round's comparison independently reproduced the following against the opening candidate. [Per-file checks and full SQL](s9-3-production-migration-set.md#round-9-byte-comparison)

~~~text
R12 original blobs and full S8-3 SQL fences: 4/4 exact byte matches, including final newlines
S8-3 packaged byte counts and SHA-256 digests: 12/12 matches
S8-3 opening candidate blobs: 10/10 exact byte matches, including final newlines
~~~

S8-3 carries the following prior closing verbatim. The current files and search support carrying it forward. [S8-3 pinned source discrepancy](https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-preview-migration-receipt.md#pinned-source-discrepancy)

> **Named record gap:** the approved old index name, exact `DROP`, complete concurrent replacement SQL, migration filename or version, and paired rollback are absent from the inspected branches and packages. The R12-2 and R12-5 migration owners hold the source and must supply it or reconcile the separate index criterion with the shipped exclusion constraint. The evidence leaves open whether the underlying discrepancy originated in the record, in a file, or in packaging. The historical SF-2 catalog response `"configured_project_ref":null` and `"appointments":null,"appointment_indexes":[]` had no verified preview binding.

The approved execution order for the separate index migration also remains absent. The migration owners hold it with the missing SQL and rollback. The byte comparisons cover the package contents as issued, so they cannot decide whether a recording, source-file, or packaging error caused the original discrepancy.

## Provider route and current evidence

The R12 acceptance record describes both attempts, the provider state, and the ledger read-back. The R12 engineer holds the missing exact invocation. The preview Supabase administrator holds provider activity. [R12 acceptance record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/acceptance-record.md)

> Two managed applications of the pinned rules migration to `ferlxtisjxdvkjkgkqiy` ended when the execution runtime reset before returning a provider receipt. The subsequent read-back at 1:49 a.m. CST on November 30 found the same 213 ledger entries ending at `20261128142526`. Both Round 12 tables and both configuration/task RPCs were absent. The dependent calendar and task migration awaits the rules migration.

The follow-up called `get_project` and `list_branches` for the exact preview project with the connected Supabase identity. The responses establish that the connector could not resolve that ref and lacked permission to list its branches. S5-3 discovery recorded `{"projects_returned":12,"exact_preview_ref_present":false}`. [SF-2 route record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md#managed-preview-route-and-receipt-state) · [S5-3 discovery](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bde0626dd89680db6a2ca6f31e8c7e8332a29b58/docs/engineering/scheduling-next5/s5-3-migration-receipt.md#managed-apply-route)

~~~json
{"error":{"name":"NotFoundException","message":"Project not found"}}
{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}
~~~

Current read-only project discovery and local binary and variable-name checks returned the following. S9-2 owns the only probe of `ferlxtisjxdvkjkgkqiy.supabase.co` and reported `"allowed_hosts": []` and `curl: (56) CONNECT tunnel failed, response 403`. The hosted environment status listed zero configured secrets, runtime variables and outbound identities. No preview-bound database writer was established. [S8-3 historical route evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-preview-migration-receipt.md#provider-route-and-current-evidence)

~~~text
{"projects_returned":12,"exact_preview_ref_present":false}
supabase_cli_present=False
psql_cli_present=False
preview_connection_environment_variable_names=[]
~~~

The original management route was not retried. The preview applies, provider receipts, current ledger and index read-backs, same-client duplicate rejection and both control insert results remain open. The R12 ledger result is historical. S9-2 step 10 has no index-backed evidence.

## Standing single clearing action

The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the unchanged, verbatim S8-3 package under “Standing single clearing action”. It gives the precise dashboard SQL Editor location, the numbered migration versions in order, the provider commit responses, history repair commands, ledger and catalog read-back queries, and the three isolated fixture outcomes. The R12-2 and R12-5 migration owners must supply the approved index source before the index phase. The approved `CREATE UNIQUE INDEX CONCURRENTLY` statement runs by itself in autocommit on the verified preview connection because it cannot run inside a transaction block. The four D10 dependency pairs remain in the release set and need their own receipt read-back. [Standing package verbatim](https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-preview-migration-receipt.md#standing-single-clearing-action) · [Preview project SQL Editor](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/sql/new) · [Ordered SQL and paired rollbacks](s9-3-production-migration-set.md)
