# S9-1 · Scheduling Next Round 8 establishment · MODE B

The engineering verdict committed by S8-6 was **MODE B: NOT PRODUCTION READY**. The current engineer bundle’s sweep record dates the submission to November 30, 2026 at 18:14 CST, records a 65,838-byte attachment, and gives the closing time as 18:30 CST, worked duration as 17m 35s and completed agent count as six. GitHub establishes the branches and closing engineering evidence below.

**Named record gap.** The direct Codex task page for `6b0e1154-2750-83e9-8dfc-b88f99fe5004` returned HTTP `403` on a read-only request. The tool catalog exposes no prior Codex task transcript endpoint. The standalone task final reply, original bundle size, source-only timestamps, duration, agent count, and the direct 16:24 CST exchange about Publish are held by the task submitter and DT as courier sweep owner. The committed engineering verdict and handoff details are independently established below. The time on the committed first-action probe is independently quoted. [Task page][task8] · [Committed release package][s8-6]

## The six GitHub handoff heads and committed outcomes

`git ls-remote origin 'refs/heads/codex/rva-sn8-*'` confirmed all six full SHAs. S8-6's rows for S8-1 through S8-5 are quoted below. The S8-6 branch itself supplies its own closing.

| Handoff and branch | GitHub-verified head | Closing evidence |
| --- | --- | --- |
| S8-1 · `codex/rva-sn8-1` | `2d8150dd4cfc24596050816067aab6e7198c43e0` | Re-read all six Round 7 branch heads, historical probe, migration, key and preview state, D10 table, release package and count reconciliation. The prior task transcript remains a named gap. [Establishment][s8-1] |
| S8-2 · `codex/rva-sn8-2` | `c6acbdcc141775add328e18b30c49d52d14d46d4` | Three opening probes returned `curl: (56) CONNECT tunnel failed, response 403`. Hosted proof stands at 0/18. The one-pass package preserves all 18 ordered checks and pins the closing candidate and deployment. [Opening probe][probe] · [One-pass verification][s8-2] |
| S8-3 · `codex/rva-sn8-3` | `72ec7da0bb5fb8fa237a05ade67703c57b475869` | Project discovery returned `{"projects_returned":12,"exact_preview_ref_present":false}`. The managed preview receipt and approved concurrent index source remain open. All twelve candidate forward and rollback files match the packaged sources. [Receipt][s8-3] · [SQL][sql] |
| S8-4 · `codex/rva-sn8-4` | `4fafcc4286c7f6cb9e4c74eba3b3ac68f2ed059f` | Both changed-candidate Actions workflows returned `conclusion: success`. Netlify returned `state: error` and `published_at: null` on the exact head. The GitHub PR description read-back matched in full. [Merge readiness][s8-4] |
| S8-5 · `codex/rva-sn8-5` | `cf327e19f84986bc40129f59e029bd3dffe01444` | `6292101` restores the declined or expired request's original host and purpose when opening eligible instant slots. Targeted database, frontend and rollback checks reported 14, 15 and 14 passes, respectively, with zero failures or skips. [Policy and tests][s8-5] |
| S8-6 · `codex/rva-sn8-6` | `6f7a443fd26de9bfd400078dd0b35a48f130fdaa` | Consolidated Round 8 proof and release steps in the committed release package. Its opening verdict was **MODE B: NOT PRODUCTION READY**. [Release package][s8-6] |

## Round 9 PR #160 opening

GitHub's authenticated pull-request snapshot returned the fields below. The independent remote refs for `main`, `codex/rva-r12-6`, `refs/pull/160/head`, and `refs/pull/160/merge` agreed. The merge ref's parents were the listed base and head in that order and its tree matched the candidate tree. GitHub's `mergeable: true` identifies zero conflicting paths at this opening revision. [PR #160][pr] · [Candidate][candidate]

```text
state: open
draft: true
merged: false
mergeable: true
base: main
base_sha: 79debed92925b920f9052d9c522a796bbf929223
head: codex/rva-r12-6
head_sha: 629210135fc51db2b51797ad941467c0ddf90326
merge_commit_sha: ccb3a7ac4ae98be46759e8b9c503a548d5d6eba4
head and merge tree: 1e69162ae56b8213e742f61b8d4a8dea1528b051
```

The authenticated Actions re-read returned `status: completed`, `conclusion: success` on both PR workflows. Both job logs identify merge ref `ccb3a7ac4ae98be46759e8b9c503a548d5d6eba4`. The regression steps covering the focused scheduling frontend, database, offline static build, tracked JavaScript syntax, frozen all-functions Edge type check and frozen Edge tests each returned `conclusion: success`. GitHub's exact-head combined status returned `netlify/revitalizedacademy/deploy-preview: failure`. The Netlify deploy inventory item referenced by that status returned the closing-state metadata reproduced under “Preview publication” below. [Regression][regression] · [Assessment][assessment] · [Netlify exact-head deploy][deploy]

## S8-2 · First-action proof and one-pass artifact

The prior S8-2 probe opens with the following verbatim mode sentence and three command results. Its first-action record names the corrected second host and no requests to the retired spelling.

MODE B, hosted work CANNOT run now.

The settings were treated as possibly published before the probe. On November 30, 2026 at 18:14:58 CST, the first round action sent one `curl --head --silent --show-error --max-time 15` request to the HTTPS root of each host below. Each command exited 56. The HTTP lines came from the CONNECT proxy.

### `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`

```text
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 00:14:58 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403
```

### `6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app`

```text
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 00:14:58 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403
```

### `ferlxtisjxdvkjkgkqiy.supabase.co`

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 00:14:58 GMT
server: envoy
connection: close
```

Codex Cloud reported current observations and an enforced restricted network policy with an empty custom list. All three probe hosts were absent from the effective allowlist. The relevant provider fields follow.

```text
{
  "environment_id": "ccarenv_b64_Y2NhcmVudl8wMDMwN2MxY2RjMTQ4MTkxYjNjYzZlODg5ZjA3NDk2NA",
  "spec_revision": "1",
  "observed_spec_revision": "1",
  "observations_current": true,
  "network_policy": {
    "mode": "restricted",
    "state": "enforced",
    "allowed_hosts": [],
    "presets": [
      "package_managers"
    ],
```

The quoted provider object continues with the expanded effective list in the original. The verbatim custom allowlist line is `"allowed_hosts": [],`. All three probe hosts were absent from the effective list. [Probe and full policy JSON][probe]

S8-2 closed on the following text. Its single artifact on the verified S8-2 branch is `docs/engineering/scheduling-next8/s8-2-one-pass-hosted-verification.md`. Its standing Round 7 verification body, exact-candidate re-read, synthetic-only fixtures, ordered 18 steps, recorded outcomes and receipt and publication gates are all present. The following is its committed opening, followed by its exact David action. [One-pass artifact][s8-2]

**MODE B.** The Cloud environment’s enforced restricted outbound configuration blocks the hosted proof. All three first-action probes returned the CONNECT error quoted in the [Round 8 probe record][probe]. No hosted step ran or is claimed. The result is **0/18**. David owns the environment Publish action, re-issued verbatim under “David’s environment action” below, together with its one-probe verification.

The standing Round 7 package is reproduced byte for byte below. Its [original](https://github.com/eaglevisiondigital/revitalizedacademy/blob/1750e05c76c17225b7daa7afc0edb49a2a4358e6/docs/engineering/scheduling-next7/s7-2-one-pass-hosted-verification.md) contains the working link to the [Round 7 opening probe](https://github.com/eaglevisiondigital/revitalizedacademy/blob/debcdc4dd5ef3116100cf5ce30147316e79854fe/docs/engineering/scheduling-next7/s7-2-hosted-probe.md). Round 8 opened on the standing candidate and deploy. It advanced after the scoped S8-5 fix that returns declined requests to the original host’s open blocks. The gates below record the successor and identify the current owners. Use the standing fixture inputs, ordered 18 steps and run record below.

### David’s environment action, as issued in Round 8

1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
2. Open Public internet access.
3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm these two entries are present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app and 6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app (note the double hyphen in each, between the hash and revitalizedacademy; and note the second host begins 6b0dbeff, with an e after the b: an entry spelled 6b0dbff3a693f25d01bec26--revitalizedacademy.netlify.app, if present, is the retired misspelling, returns 404, and does not satisfy this step).
4. Click Publish, not Save draft; a saved draft does not take effect.
5. Confirm the settings page shows the published state with both entries listed.

Verify afterward with a fresh probe from the engineer environment returning a status line instead of CONNECT 403, quoted, as the next round's first action.

## S8-3 · Receipt, SQL and the pinned-file discrepancy

**Diagnosed-and-owned.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the pending provider receipts, current ledger and index read-back, and three preview fixture results. Read-only connector discovery omits the exact project. The managed environment has no verified preview-bound database writer. The R12-2 and R12-5 migration owners hold the separate concurrent appointments index source gap. The index-backed part of S8-2 step 10 remains open. [Ordered migration SQL and rollbacks][sql]

The two pinned, outstanding filenames are `20261130051859_round12_scheduling_rules.sql` from R12-2 `c1c145e86c85a0009953d14ab35e5499dd7f8426` and `20261130051918_round12_calendar_and_project_tasks.sql` from R12-5 `587eb30c69e5c8189d77ccf33a1cca61ba704f8e`, in that order. The full SQL and both same-named rollbacks are fenced on the S8-3 GitHub branch at its verified SHA. The artifact carries all four subsequent D10 dependency pairs, including the Round 8 request outcome link forward and rollback. [Full pinned scheduling rules SQL][rules] · [Full rules rollback][rules-back] · [Full pinned calendar and project tasks SQL][calendar] · [Full calendar and project tasks rollback][calendar-back] · [Complete ordered release set][sql]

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

The S8-3 package quotes this comparison at the Round 8 closing candidate. [S8-3 opening and closing byte comparisons][sql]

The five opening forward-and-rollback pairs at `8755969591c92029a16731f534ec76ed5a2ab50b` match the GitHub-verified PR #160 candidate `629210135fc51db2b51797ad941467c0ddf90326`. The S8-5 pair matches the raw files on its code commit `629210135fc51db2b51797ad941467c0ddf90326`, including their final newlines. The release comparison uses approved repository SQL as its baseline. The preview provider receipts remain open. [Closing candidate](https://github.com/eaglevisiondigital/revitalizedacademy/commit/629210135fc51db2b51797ad941467c0ddf90326) · [S8-5 source commit](https://github.com/eaglevisiondigital/revitalizedacademy/commit/629210135fc51db2b51797ad941467c0ddf90326)

~~~text
Opening-file comparison: 10/10 exact matches, including trailing newlines
MATCH supabase/migrations/20261201001949_d10_request_outcome_links.sql bytes=1592 blob=3532c14d80d9f86bc6115a4e5911a582e49386f7 SHA-256=538a7c92166a68bc6cbab51bd49f1461db14b9ef22e97e58ac28886db0ef5ce6
MATCH supabase/rollbacks/20261201001949_d10_request_outcome_links.sql bytes=1294 blob=92203f39c03beb0fcf5cb319d6822d6b303175b2 SHA-256=8ba1cf9dc45aa4491ae3be0e3798caffcf31552e563d7b81a78cc36b6abf39e2
S8-5 additive pair: 2/2 exact matches, including trailing newlines
S8-5 rollback restores the opening notification function signature and body byte for byte from supabase/migrations/20261130202000_d10_booking_policy.sql
~~~

The current catalog, provider receipts and the three fixture controls were open. S8-3 recorded `{"projects_returned":12,"exact_preview_ref_present":false}`, no preview-scoped writer, and the earlier provider results below. Round 12's most recent historical read-back showed 213 ledger entries ending at `20261128142526` and the Round 12 tables and RPCs absent. The exact managed apply invocation is a named gap held by the Round 12 engineer, and provider activity is held by the preview administrator. [S8-3 route and receipt source][s8-3]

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

The standing clearing action and receipt instructions follow. [Search, prior diagnosis and quoted constraint][s8-3]

The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the unchanged S7-3 action. S7-3 carries it verbatim from S6-3, which quotes the S5-3 package. The quote below preserves its source wording, including the preflight, ordered full SQL and rollbacks, committed provider responses, history actions and result requirements. The concurrent index phase still depends on the approved source named above. [Standing action and SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/db32760575189a08b1c9758a03c299ff4fdfa8b3/docs/engineering/scheduling-next6/s6-3-preview-migration-receipt.md#standing-clearing-action-for-the-holder-of-working-preview-access) · [Current byte-verified SQL and rollbacks][sql]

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

### S8-5 candidate dependency

PR #160 advanced to `629210135fc51db2b51797ad941467c0ddf90326`. The carried pinned SQL and rollbacks and the three existing D10 pairs matched the opening candidate byte for byte. The new `20261201001949_d10_request_outcome_links.sql` forward and rollback matched S8-5’s code commit `629210135fc51db2b51797ad941467c0ddf90326`. The preview Supabase access holder also owns the independent provider receipt and ledger read-back for this newly added D10 forward. After its dependencies stand applied, the holder uses the verified preview project and the same committed-response and history procedure above to apply and read back version `20261201001949`. Its local evidence does not establish live apply or the requested concurrent appointments index. [Closing-candidate comparison][s8-3-close-sql]

## S8-4 · Preview publishable key, provider state and publication

The next8 key item is diagnosed-and-owned by the holder of Netlify admin access on this site. The Site and team by-name read-backs were missing. The following prior-record quotations capture the intended value class, build, context, owner and complete step sequence. [S8-4 key record][s8-4]

> The exact site is `revitalizedacademy` (`ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06`), PR #160 Netlify **Deploy Preview** context with the **Builds** scope. The build declares `command = "node scripts/build-scheduling-preview.cjs"` under `[context.deploy-preview]`. Its configuration explicitly passes `supabaseKey:env.RVA_R12_PREVIEW_PUBLISHABLE_KEY` to browser configuration for `https://ferlxtisjxdvkjkgkqiy.supabase.co`, with `paymentMode:'synthetic'`. The resolver allows the publishable client value class or an anon JWT matching the configured project and errors with `Missing RVA configuration: supabaseKey` when the binding is missing. The preview script calls that resolver before writing the artifact and emits the client configuration for browser use. Supply the enabled publishable client key belonging to the preview project itself.

The current authenticated site listing and team lookup independently returned the same by-name result. The binding remains absent in both Netlify scopes. [Netlify site environment variables](https://app.netlify.com/projects/revitalizedacademy/configuration/env)

```text
Site environment variables: {"listed":38,"matches":[]}
Team environment variable: No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY
```

S7-4's standing package remains in force verbatim. [S7-4 owner and clearing action](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3b3f0ad78f58e20ce4acef40f3f041b9d3c2e54f/docs/engineering/scheduling-next7/s7-4-merge-readiness.md#preview-publishable-key--diagnosed-and-owned) · [Preview project API Keys](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/settings/api-keys)

> **Owner and clearing action.** The holder of Netlify admin access to `revitalizedacademy` supplies the approved preview-project publishable client key with the following steps. Publication is separately verified using the same change.
>
> 1. In Netlify, open **Projects → revitalizedacademy → Project configuration → Environment variables**.
> 2. In Supabase, open project `ferlxtisjxdvkjkgkqiy` → **Project Settings → API Keys** and use that project's enabled **Publishable key**. Keep the value within the provider dashboards.
> 3. Add `RVA_R12_PREVIEW_PUBLISHABLE_KEY` on the Netlify site with the **Builds** scope and a value only for **Deploy Previews** (`deploy-preview`). Save the variable.
> 4. Return only the by-name read-back showing `RVA_R12_PREVIEW_PUBLISHABLE_KEY`, **Deploy Previews**, and **Builds**.
>
> To close publication after that change, trigger a new Deploy Preview build of PR #160 and return the successful provider deployment record for the current candidate SHA, plus `/scheduling-build.json` showing that SHA and preview project `ferlxtisjxdvkjkgkqiy`.

### Preview publication

Netlify metadata was independently re-read through the management connector for all four deploy IDs. It confirmed the exact prior commit refs, deploy state, publication time and summary below. Metadata for the failed exact-head preview includes the immutable permalink below. The read-back is provider metadata for a previously failed build.

```text
commit_ref: dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c
id: 6b0de8fe8b8f006bc8804f55
build_id: 6b0de8fe8b8f006bc8804f53
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
summary: {"status":"unavailable","messages":[]}

commit_ref: c4cf9e2de0fdebdf7c96e09adf4dec761b48697a
id: 6b0df2c967179585fa087737
build_id: 6b0df2c967179585fa087735
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
summary: {"status":"unavailable","messages":[]}

commit_ref: 8755969591c92029a16731f534ec76ed5a2ab50b
id: 6b0dfe2ccfb85dae436c440e
build_id: 6b0dfe2ccfb85dae436c440c
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
summary: {"status":"unavailable","messages":[]}
```

The older failure's standing closing is carried as issued. `git diff --exit-code dfc7290 8755969 -- netlify.toml scripts/build-scheduling-preview.cjs scripts/staging/config.cjs js/environment.js` exited `0`. [S7-4 older failure closing](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3b3f0ad78f58e20ce4acef40f3f041b9d3c2e54f/docs/engineering/scheduling-next7/s7-4-merge-readiness.md#opening-and-older-deploy-preview-failures)

> **Diagnosed and owned.** The Netlify project maintainer opens the failed deploy's build log, captures the exact failed command and exception, and supplies the approved publishable client input for the preview Supabase project under `RVA_R12_PREVIEW_PUBLISHABLE_KEY` in the site's Deploy Preview Builds context. The maintainer rebuilds PR #160 with that changed input and returns the successful provider publication and `/scheduling-build.json` for the candidate SHA and preview project. The guarded preview build requires this scoped provider configuration.

```text
id: 6b0e1351a188bf3730108d1c
build_id: 6b0e1351a188bf3730108d1a
name: revitalizedacademy
context: deploy-preview
review_id: 160
commit_ref: 629210135fc51db2b51797ad941467c0ddf90326
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
summary: {"status":"unavailable","messages":[]}
links.permalink: https://6b0e1351a188bf3730108d1c--revitalizedacademy.netlify.app
```

**MODE B closing.** The draft has zero conflicts and remains unpublished. Merge-ready acceptance is open. The holder of Netlify admin access to `revitalizedacademy` owns the standing scoped-key package and the exact-head publication receipt. The exact failed command and first exception for build `6b0e1351a188bf3730108d1a` remain a named record gap held by the Netlify project maintainer. The changed-head build and the environment's hosted-access probe provide separate evidence. [Closing deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e1351a188bf3730108d1c)

The build log's exact first failed command and exception for the dfc7290, c4cf9e2, 8755969 and 6292101 builds remain a **named record gap** with the Netlify project maintainer. The provider summaries show the build stage and code, and the by-name output shows an absent required binding. The individual build log cause is recorded as unavailable. [Detailed-log gap and the closing][s8-4]

## S8-5 · D10 policy closing

The code commit was `629210135fc51db2b51797ad941467c0ddf90326`. S8-5 quoted the following table and local test records. The `20261201001949_d10_request_outcome_links.sql` forward and rollback are linked with their hashes, and the date-seeded local controls and rollback are attributed to that commit. [S8-5 policy record][s8-5] · [Code and tests][candidate]

### Closing policy-completeness table

| Element | Closing state | Evidence or clearing owner |
| --- | --- | --- |
| (a) Instant host open blocks | VERIFIED FROM S7-5 | `scheduling_slots_for_actor` and `scheduling_booking` stood on re-read. The changed code's local instant case passed in `643.379704ms`, with one calendar record and one follow-up. |
| (b) Pending outside-hours requests | VERIFIED FROM S7-5 | The local pending-to-confirmed case passed in `282.786919ms`. Pending produced zero calendar and to-do rows and approval produced one calendar entry and one booker follow-up. |
| (c) Host decision and booker state | BUILT THIS ROUND | `6292101` adds recovery selection from the notice to the existing request controls. DB manual decline passed in `518.771092ms`. Browser verified state changes and recovery to the selected host in `22.71998ms`, deep link routing in `45.425931ms`, and unavailable pair handling in `42.549937ms`. |
| (d) Website and native app notice | OPEN | Website notice and host-scoped queued push job passed locally in `32.396954ms`. The native app and push integration maintainer owns the approved app caller, provider dispatch, acknowledgment and actual host device receipt for the same preview request. The push queue contains delivery intent and supplies no native delivery receipt. |
| (e) Configurable scheduled expiry | BUILT THIS ROUND | `6292101` targets the expired request's original host and purpose. Local expiry proof passed in `288.455935ms` with a synthetic 45-minute deadline, an idempotent second expiry call, no booking effects and the exact scoped link. The managed job is registered by the existing per-minute migration path when pg_cron is available. The preview database access holder owns managed registration and firing evidence. |
| (f) Coach structure, host controls and founder exception | VERIFIED FROM S7-5 | Booking-time allow/deny, the host's toggle, verified client assignment, both founders' exception and tightened coach approval passed in `290.338272ms`, `355.099761ms` and `287.867578ms`. The opening host-only UI proof remains in S7-5. |
| (g) Matching-length prep for both modes | VERIFIED FROM S7-5 | The changed code's local 30-minute instant and 60-minute request case passed in `564.921977ms`. Both listing and submission blocked an occupied prep window. |
| (h1) Customizable meeting types | VERIFIED FROM S7-5 | The opening template editor case remains in S7-5. The changed code's 15-, 30- and 45-minute confirmation case passed in `849.99171ms`. |
| (h2) Bookable closers and tighter controls by tier | OPEN | The existing explicit site roster model demonstrated progressively narrower settings in local synthetic fixtures `2515.585459ms`, explicit advocate-host provisioning `918.585406ms` and current managed authority scoping `75.290543ms`. The scheduling owner and authorized staff access administrator own approval of the real roster, managed identity matches and person-by-person tier settings. The preview database access holder owns the applicable SQL receipts. |
| (h3) Monday–Saturday pattern | VERIFIED FROM S7-5 | The founder setup and relevant test source stood at the opening head. The S7-5 proof `✔ Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date (810.134733ms)` remains the record for the unchanged setup. |
| Production expiry minutes | OPEN | David and Justyn own choosing 30, 45 or 60 for `private.scheduling_booking_policy.request_auto_decline_minutes`. Local fixture values of 30 and 45 supplied test data. |

### Parts 2 and 3. Build and local proof

Commit `629210135fc51db2b51797ad941467c0ddf90326` makes manual decline and expiry notices open instant availability for the original host and call purpose. `scheduling_notify_request` supplies both IDs for the staff and restricted-workspace links. The booking page preselects the pair only when both occur together in the signed-in booker's existing catalog. A legacy generic link or an unavailable pair prompts for a new selection. The rejection cases verify zero slot API calls for unlisted targets. The approval and decline tests verify the existing calendar and follow-up side effects. The local synthetic tier test configures progressively narrower lists across a senior Health Advocate, manager, and executive, then checks both slot visibility and booking-time acceptance or refusal for each booker. The 20–30 minute manual call or text remains a trained team practice. [Code and tests](https://github.com/eaglevisiondigital/revitalizedacademy/commit/629210135fc51db2b51797ad941467c0ddf90326)

The supplemental migration and rollback are both named `20261201001949_d10_request_outcome_links.sql`. The forward SHA-256 is `538a7c92166a68bc6cbab51bd49f1461db14b9ef22e97e58ac28886db0ef5ce6`. The rollback SHA-256 is `8ba1cf9dc45aa4491ae3be0e3798caffcf31552e563d7b81a78cc36b6abf39e2`. Rollback restores the prior URL function and precedes the prior D10 rollbacks. The two pinned R12 pairs and three earlier D10 pairs retain their bytes. [Forward SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/migrations/20261201001949_d10_request_outcome_links.sql) · [Rollback SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/rollbacks/20261201001949_d10_request_outcome_links.sql)

`RVA_TEST_FILE=d10-scheduling-policy.test.cjs npm run test:backend`. This used the CI `pgvector/pgvector:0.8.2-pg17` image and the disposable loopback database fixture. The initial restore for this suite collided with concurrent rollback setup on the cluster-global `authenticated` role with `duplicate key value violates unique constraint "pg_authid_rolname_index"`. The completed rollback restore initialized the role, and the D10 suite below ran after that setup.

```text
Restored live baseline + forward migrations into an empty local database.
✔ D10 accepts instant booking inside a host open block without a configured request deadline (643.379704ms)
✔ D10 request stays separate until its host approves, then generates one calendar entry and follow-up (282.786919ms)
✔ D10 manual decline returns the slot and creates no calendar entry or follow-up (518.771092ms)
✔ D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability (288.455935ms)
✔ D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders (290.338272ms)
✔ D10 grants a client an allowed call after verified membership and a current coach assignment (355.099761ms)
✔ D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot (564.921977ms)
✔ D10 new request creates one private website notice and routes push only to the host’s registered device (32.396954ms)
✔ provisioned team hosts apply individual booker approval to host lists, slots and bookings (2363.839773ms)
✔ configured team host rosters can narrow across synthetic closer tiers (2515.585459ms)
✔ an explicitly provisioned Health Advocate can host without unrelated staff access (918.585406ms)
✔ scheduling-only host assignments follow current managed advocate authority and preserve staff cascade (75.290543ms)
✔ configured Meet and Greet and consultation lengths carry through slots and confirmed bookings (849.99171ms)
✔ explicit coach approval tightens booker scope and preserves the structural rule and founder access (287.867578ms)
ℹ tests 14
ℹ pass 14
ℹ fail 0
ℹ skipped 0
```

`TZ=America/Chicago node --test tests/advocate-booking.cjs`.

```text
✔ request-mode selection and receipt stay distinct from a confirmed appointment (36.899183ms)
✔ staff host receives a website request notice, can approve or decline, and can disable a structural booker (25.5005ms)
✔ booker sees approval and expiry and can return to open slots for the affected host (22.71998ms)
✔ expiry notification link opens the fresh booking page filtered to instant slots (21.879712ms)
✔ request outcome links select the original purpose and host and show only instant slots (45.425931ms)
✔ request outcome links for unlisted purposes or hosts wait for a new selection (42.549937ms)
ℹ tests 15
ℹ pass 15
ℹ fail 0
ℹ skipped 0
```

`RVA_TEST_SCHEDULING_ROLLBACK=1 RVA_TEST_FILE=round12-scheduling-rules.test.cjs npm run test:backend`. The populated-database case now restores the earlier URLs first, checks the restored function and proceeds through all previous rollbacks and archive guards.

```text
Restored live baseline + forward migrations into an empty local database.
✔ advocate host rollback preserves existing scheduling-only host assignments (32.213681ms)
✔ team scheduling rollback refuses to erase an active explicit booker policy (5.801733ms)
✔ rollback in a populated local database archives Round 12 records and restores legacy configuration (43.190613ms)
ℹ tests 14
ℹ pass 14
ℹ fail 0
ℹ skipped 0
```

### Part 4. Hosted proof

MODE B. The outside-hours request, website notification, host approval with resulting calendar entry and follow-up to-dos, and occupied prep-window check did not run on preview. Native device delivery and managed expiry registration and firing remain unverified.

## S8-6 · Release package, decision owners and residual proof

S8-6 closed in `docs/engineering/scheduling-next8/release-package.md` on branch `codex/rva-sn8-6` at `6f7a443fd26de9bfd400078dd0b35a48f130fdaa`. The package includes the proof-item ownership table, exact-candidate checks, the preview migration action and full ordered SQL set, the preview key package, the D10 table, the rollback set, the six ordered production release steps, and the David list. Its published GitHub record has this same verdict and these same outstanding proofs. The next8 David list re-issued the exact allowlist steps quoted above and the following timeout item. [Release package][s8-6]

**OPEN · Set the production auto-decline timeout.** David and Justyn own the choice of **30, 45, or 60 minutes** for the production value of `private.scheduling_booking_policy.request_auto_decline_minutes`. The configuration value is owed at publish time and remains unset. [D10 closing table][s8-5]

David approved the build at 23:11 CST on November 29, 2026. David relayed Justyn's D10 booking policy ruling on November 30, 2026. Justyn's November 30 scheduling inputs stand as his business input. The timeout is the remaining D10 production configuration choice. [Round 7 establishment][s8-1] · [D10 verification][s8-5]

### Carried Edge and local behavior residuals

S8-6 recorded these three acceptance rows, with Edge and the R12 product behavior closed at the previous exact candidate and the historical first-run evidence gaps retained with their owners.

| Proof item | Closing state and clearing owner |
| --- | --- |
| Edge suite residual | **CLOSED in exact-candidate CI.** The frozen all-functions type check returned `conclusion: success`. Edge returned `ok \| 40 passed \| 0 failed (103ms)`. The Codex networking administrator holds the supplemental local gap `JSR package manifest for '@supabase/functions-js' failed to load. Import 'https://jsr.io/@supabase/functions-js/meta.json' failed.` [Closing checks][s8-4] |
| R12 seeded purpose edit and ambiguous SQL residual | **Behavior CLOSED.** Exact-head CI returned `✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (187.905831ms)`. R12-2 and R12-6 owners hold historical first-run evidence and issue-level remediation. [Historical record][s8-1] · [Current regression][regression] |
| R12 blank form defaults and database validation residual | **Behavior CLOSED.** Exact-head CI returned `✔ a minimal purpose and default reminder follow database field constraints (295.312503ms)` and `✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1220.959677ms)`. R12-3 and R12-6 owners hold the historical first-run failure logs. [Historical record][s8-1] · [Current regression][regression] |

The exact CI job log independently returned the three quoted behavior test results below. The CI step for the frozen all-functions type check returned `conclusion: success`. The supplemental local JSR manifest error is still a Codex networking administrator gap. The seeded-purpose first-run evidence and historical ambiguous SQL issue-level remediation are held by R12-2 and R12-6. The form first-run logs are held by R12-3 and R12-6. [Exact regression output][regression] · [Prior evidence and owners][s8-6]

## Count reconciliation

The following exact-candidate GitHub job results were re-read at opening. S8-5 independently documented the separate 14-case rollback rehearsal in its branch. No tests were executed in S9-1.

```text
HEAD is now at ccb3a7a Merge 629210135fc51db2b51797ad941467c0ddf90326 into 79debed92925b920f9052d9c522a796bbf929223
Backend and public regression gate 46544701707, job 142292234191: status: completed, conclusion: success
Focused frontend
✔ a minimal purpose and default reminder follow database field constraints (295.312503ms)
ℹ tests 123
ℹ pass 123
ℹ fail 0
ℹ skipped 0
Database
✔ configured team host rosters can narrow across synthetic closer tiers (2333.158884ms)
✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (187.905831ms)
✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1220.959677ms)
ℹ tests 280
ℹ pass 280
ℹ fail 0
ℹ skipped 0
Edge
ok | 40 passed | 0 failed (103ms)
Assessment regression checks 46544701717, job 142292234342: status: completed, conclusion: success
# tests 20
# pass 20
# fail 0
# skipped 0
```

| Suite | R12 | Next4 | Next5 | Next6 | Next7 | Next8 | Reconciliation |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Database | 266 pass, 0 fail | 274 | 277 | 277 | 279 | 280 | The backend suite moved by +8 for pinned D10, +3 for provisioned host, meeting-length and explicit coach approval, +0 for the Next6 client-only fix, +2 for narrow host provisioning and manager authority, then +1 for the synthetic closer-tier case. |
| Frontend | 540 pass, 0 fail, 27 skipped | 118 | 119 | 120 | 121 | 123 | R12 used the broader `node --test tests/*.cjs` glob. Next4 through Next8 used the 12-file `npm run test:scheduling` suite. The focused suite added the editable-template check in Next5, standalone host booker controls in Next6, host-only workspace controls in Next7, and the two scoped recovery-link cases in Next8. |
| Edge | Historical all-functions type-check residual | 40 | 40 | 40 | 40 | 40 | Same frozen `tests/edge/` selector over Next4 through Next8. In Next8, the separate frozen all-functions type check ran green in CI. |
| Assessment | Separate workflow | 20 | 20 | 20 | 20 | 20 | Standalone assessment workflow held the same count. |
| Rollback | Separate local control | 12 | 13 | 13 carried | 14 | 14 | Next5 added the active booker policy guard. Next6 carried byte-identical inputs. Next7 added host-assignment preservation. Next8 extended the populated rollback case with notification URL function restoration and the count stayed at 14. |

Count reconciliation is supported by the exact/current source outputs, the previous suite-definition comparison, and the S8 source changes. [R12 acceptance](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796/docs/engineering/scheduling-round12/acceptance-record.md) · [S8-1 historical counts][s8-1] · [S8-4 exact comparison][s8-4] · [S8-5 rollback][s8-5] · [Regression][regression] · [Assessment][assessment]

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[candidate]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/629210135fc51db2b51797ad941467c0ddf90326
[task8]: https://chatgpt.com/codex/tasks/task_6b0e1154275083e98dfcb88f99fe5004
[s8-1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2d8150dd4cfc24596050816067aab6e7198c43e0/docs/engineering/scheduling-next8/s8-1-establishment.md
[probe]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/0110f26af6fc4e962df7b355dd322eca2d85a9f5/docs/engineering/scheduling-next8/s8-2-hosted-probe.md
[s8-2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c6acbdcc141775add328e18b30c49d52d14d46d4/docs/engineering/scheduling-next8/s8-2-one-pass-hosted-verification.md
[s8-3]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-preview-migration-receipt.md
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-production-migration-set.md
[s8-3-close-sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-production-migration-set.md#closing-candidate-byte-comparison
[s8-4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/4fafcc4286c7f6cb9e4c74eba3b3ac68f2ed059f/docs/engineering/scheduling-next8/s8-4-merge-readiness.md
[s8-5]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/cf327e19f84986bc40129f59e029bd3dffe01444/docs/engineering/scheduling-next8/s8-5-d10-booking-policy.md
[s8-6]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6f7a443fd26de9bfd400078dd0b35a48f130fdaa/docs/engineering/scheduling-next8/release-package.md
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46544701707/job/142292234191
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46544701717/job/142292234342
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e1351a188bf3730108d1c
[rules]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-production-migration-set.md#L52
[rules-back]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-production-migration-set.md#L1239
[calendar]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-production-migration-set.md#L1420
[calendar-back]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-production-migration-set.md#L1695
