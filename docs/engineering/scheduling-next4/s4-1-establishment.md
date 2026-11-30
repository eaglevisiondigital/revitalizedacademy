# S4-1 · Scheduling Next Round 3 establishment

The Scheduling Next Round 4 mode is **MODE B**, determined by S4-2. This record establishes the prior round and the opening state of PR #160.

## 1. Prior verdict and handoffs

The prior release package opens with `**MODE B: NOT PRODUCTION READY**`. Its commit timestamp is `2026-11-30T13:50:34-06:00`. The Round 4 bundle attributes the November 30, 2026 finish at about 1:51 p.m. CST, duration of 11m 46s and five completed subagents to the courier sweep. The original task page returned the visible text `Domain forbidden` in the cloud browser. The task submitter holds the original final reply and task metadata. The courier sweep owner holds the exact submission and finish metadata. The verdict and handoff dispositions below come from the pinned GitHub records. [Prior task][task] · [Round 3 release package][s3-5]

`git ls-remote origin 'refs/heads/codex/rva-sn3-*'` returned the five full heads below. Each matches the prefix in the Round 4 bundle.

```text
673d59cb7d4fc5fcc57a91361dc87a46fa49f847	refs/heads/codex/rva-sn3-1
2d6a504c2128b4ef3bb0170127b5aa4be6f594ca	refs/heads/codex/rva-sn3-2
ca16b67c40c5229a62e14ae4ab44bb45ed1bfff4	refs/heads/codex/rva-sn3-3
757b8eca50edb75eeedd768219d50a26b0fa55b6	refs/heads/codex/rva-sn3-4
ba72ac687c5f2c98f7efc11dfdceff1ce5ba604c	refs/heads/codex/rva-sn3-5
```

| Handoff | Quoted outcome |
| --- | --- |
| S3-1 | “The five Round 2 heads match. The prior package records the prior verdict, 18 unrun hosted checks, absent migration receipts and the failed preview. The original task returned `HTTP/2 403`. The task submitter holds the original reply and metadata. The sweep record owner holds the still-unspecified R12 discrepancy.” This refers to the earlier Round 2 task. [Establishment][s3-1] · [Consolidation][s3-5] |
| S3-2 | “MODE B, hosted work CANNOT run now.” “All 18 hosted checks were recorded as FAIL (not run).” [Hosted scheduling proof][s3-2] |
| S3-3 | “The preview migration receipt is **diagnosed-and-owned** by the holder of working Supabase access to ferlxtisjxdvkjkgkqiy.” “Neither migration was submitted.” [Preview migration receipt][s3-3] |
| S3-4 | “Source conflicts are closed with zero conflicts and both exact-head Actions reruns pass. PR #160 remains draft and merge-ready acceptance remains open on the diagnosed-and-owned Netlify preview failure.” [PR acceptance][s3-4] |
| S3-5 | “MODE B: NOT PRODUCTION READY”. The package includes its verified handoff table, host probes, closing states and owners, David's one action, byte-verified forward and rollback migration set, and ordered future production release procedure. [Release package][s3-5] |

## 2. Round 3 probes

S3-2 concluded exactly “MODE B, hosted work CANNOT run now.” It recorded four host probes, including the retired spelling as historical evidence. The separate historical 404 was Netlify's deploy metadata lookup, quoted as `Failed to fetch API: 404`. The retired hostname's actual recorded HTTPS proxy response is below. [S3-2 probes][s3-2] · [S3-4 provider metadata][s3-4]

The three bundle-listed targets were probed from the engineer environment at 1:40 p.m. CST on November 30, 2026. S3-1 then supplied a different candidate permalink from the source record, which received the additional one-time probe specified in the bundle at 1:41 p.m. CST. Each probe used `curl --silent --show-error --head --connect-timeout 12 --max-time 20 https://HOST/`. The last line of each block records curl's exit code. Proxy response headers follow the curl error in the captured output.

`6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Mon, 30 Nov 2026 19:40:31 GMT
server: envoy
connection: close


[curl exit 56]
```

`6b0dbff3a693f25d01bec26--revitalizedacademy.netlify.app`

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Mon, 30 Nov 2026 19:40:31 GMT
server: envoy
connection: close


[curl exit 56]
```

`ferlxtisjxdvkjkgkqiy.supabase.co`

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Mon, 30 Nov 2026 19:40:31 GMT
server: envoy
connection: close


[curl exit 56]
```

`6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app`

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Mon, 30 Nov 2026 19:41:29 GMT
server: envoy
connection: close


[curl exit 56]
```

The Cloud Environment status matched the active runtime and returned these fields verbatim:

```json
{
  "observations_current": true,
  "network_policy": {
    "mode": "restricted",
    "state": "enforced",
    "allowed_hosts": [],
    "presets": ["package_managers"]
  }
}
```

The environment returned no entries for any of the four probed hosts in `effective_allowed_hosts`.

## 3. Round 3 migration disposition

> The preview migration receipt is **diagnosed-and-owned** by the holder of working Supabase access to ferlxtisjxdvkjkgkqiy. The authenticated connector cannot see this project and the environment has no authorized alternate writer. Neither migration was submitted. The provider apply receipts, preview ledger and index read-backs, duplicate rejection, and both insert controls remain unrun.

Both pinned filenames were established. The approved concurrent index and rollback were recorded as separate missing source artifacts assigned to the R12-2 and R12-5 migration owners. The shipped rules migration instead defines an exclusion constraint on `private.scheduling_host_reservations` and raises `SLOT_TAKEN` with `23P01`. S3-3 quotes these historical Supabase connector responses. [Migration receipt][s3-3] · [Exact forward and rollback SQL][s3-3-sql]

```json
{"error":{"name":"NotFoundException","message":"Project not found"}}
{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}
```

| Apply order | Forward SQL | Paired rollback |
| --- | --- | --- |
| 1 | `supabase/migrations/20261130051859_round12_scheduling_rules.sql` | `supabase/rollbacks/20261130051859_round12_scheduling_rules.sql` |
| 2 | `supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql` | `supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql` |

The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the action quoted from S3-3. The relative link in the quote resolves within the original record. [S3-3 original clearing action][s3-3] · [Packaged SQL][s3-3-sql]

> In the [Supabase dashboard SQL Editor for ferlxtisjxdvkjkgkqiy](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/sql/new), verify the project ref and read the receipt queries below before applying SQL. If a version is missing from the ledger, reconcile its installed objects before deciding whether it requires application. Run the full SQL of 20261130051859_round12_scheduling_rules.sql first and 20261130051918_round12_calendar_and_project_tasks.sql second as separate executions. Use the [byte-verified full SQL](s3-3-production-migration-set.md). Capture each exact provider result and verify each transaction committed. For versions applied through the SQL Editor, use the project's **Connect** database URL to synchronize the ledger with the successfully applied files and capture both repair responses. [Supabase migration history repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)
>
> ~~~bash
> supabase migration repair 20261130051859 --status applied --db-url "$RVA_PREVIEW_DB_URL"
> supabase migration repair 20261130051918 --status applied --db-url "$RVA_PREVIEW_DB_URL"
> ~~~
>
> If the migration owners supply the approved appointments index SQL and rollback, follow its approved ordering and run CREATE UNIQUE INDEX CONCURRENTLY as a standalone autocommit statement using the same project's direct or session-mode PostgreSQL connection. The index migration cannot run inside a transaction block. Read back the index definition and validity before registering an associated migration version.
>
> Return the exact provider responses, the ledger rows for both migration versions, and the catalog's index definition including uniqueness, indexed columns, predicate and validity. For the index-backed preview proof, return the exact rejection from a second active fixture row at the same start_at and client_id, plus successful results for the same key with a soft-deleted predecessor and a simultaneous row for a different client. These are receipt requirements for the owner, with no execution claimed.
>
> ### Receipt queries
>
> ```sql
> select version, name
> from supabase_migrations.schema_migrations
> where version in ('20261130051859', '20261130051918')
> order by version;
>
> select indexes.schemaname, indexes.tablename, indexes.indexname,
>        indexes.indexdef, catalog.indisvalid
> from pg_indexes as indexes
> join pg_namespace as schema on schema.nspname = indexes.schemaname
> join pg_class as relation on relation.relnamespace = schema.oid
>   and relation.relname = indexes.indexname
> join pg_index as catalog on catalog.indexrelid = relation.oid
> where indexes.schemaname = 'public' and indexes.tablename = 'appointments'
> order by indexes.indexname;
> ```

## 4. Round 3 hosted closing and historical David action

> The enforced Codex environment network configuration blocked the HTTPS tunnels to the preview endpoints. David owns publication of the environment allowlist. The quoted proxy errors above are the execution evidence. All 18 hosted checks were recorded as FAIL (not run). No hosted step was run and none is claimed.
>
> The bundle calls the second listed host the candidate preview host. S3-1 verified that S2-3 says, “The intended run target is the Netlify permalink for PR #160 at `b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1`, `6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app`.” The distinct permalink in that source and the preview Supabase endpoint both fail in the recorded probes and fall outside the two entries in the exact action below. A future live run requires an accessible published preview for the verified candidate head. [S2-3 source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/05bb3ef665a27e5137a9979b5663b18d060eef9e/docs/rva-scheduling-next2/s2-3.md)

The list below is the exact historical S3-2 action, also quoted by S3-5 as David's only item. The Round 4 action is recorded by S4-2 and uses the corrected candidate host. [S3-2 closing][s3-2] · [S3-5 David list][s3-5]

> 1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
> 2. Open Public internet access.
> 3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm these two entries are present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app and 6b0dbff3a693f25d01bec26--revitalizedacademy.netlify.app (note the double hyphen in each, between the hash and revitalizedacademy).
> 4. Click Publish, not Save draft; a saved draft does not take effect.
> 5. Confirm the settings page shows the published state with both entries listed.
>
> Verification afterward is “a fresh probe from the engineer environment returning a status line instead of CONNECT 403, quoted, as the next round's first action.”

## 5. Round 3 PR #160 and preview closing

S3-4's closing GitHub read-back is quoted below. [S3-4 closing evidence][s3-4]

```text
updated_at: 2026-11-30T19:47:09Z
state: open
draft: true
merged: false
base: main
base_sha: 79debed92925b920f9052d9c522a796bbf929223
head: codex/rva-r12-6
head_sha: b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1
mergeable: true
merge_commit_sha: c5856c2c5534a52ced2e4dcb4f55a9a2788aa464
Assessment regression checks 46483666417, rerun job 142128927374: status: completed, conclusion: success
Backend and public regression gate 46483666446, rerun job 142128883340: status: completed, conclusion: success
context: netlify/revitalizedacademy/deploy-preview
state: failure
```

The failure belonged to Deploy Preview `6b0dbeff3a693f25d01bec26`, build `6b0dbeff3a693f25d01bec24`, PR `160`, candidate `b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1`. S3-4 quotes `state: error`, `published_at: null`, and `Failed during stage 'building site': Build script returned non-zero exit code: 2`. The provider recorded the failure at 12:23 p.m. CST on November 30, 2026. S3-4 carried the following S2-4 root diagnosis verbatim. [S3-4 diagnosis and closing][s3-4] · [Netlify deploy][deploy]

> The reproduced cause is an absent required preview build input. The prior provider lookup supports it as the likely cause of this failed deploy. The provider log gap leaves the hosted exception unconfirmed. The guard is functioning as designed, and the local control produced an offline artifact.

The S3-4 provider checks found the named preview binding absent at site and team scope. The site lookup returned zero matches across 38 keys. The team lookup returned `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. Full build log and historical exception remained a named record gap. There is no successor publication in that record. S3-4 states this owner package. [S3-4 diagnosis and closing][s3-4]

> The Netlify project maintainer owns preview publication. Open the failed build log, capture the exact failing command and exception, and restore the confirmed missing or invalid preview build input in the Deploy Preview Builds context. The current binding to restore is `RVA_R12_PREVIEW_PUBLISHABLE_KEY` for preview project `ferlxtisjxdvkjkgkqiy`. Rebuild PR #160 and return a successful published Deploy Preview receipt tied to the candidate SHA and the matching preview project in `/scheduling-build.json`. Merge-ready acceptance is open until that receipt and the green Netlify status are recorded.

## 6. Round 3 release package

S3-5 committed `docs/rva-scheduling-next3/release-package.md` at `ba72ac687c5f2c98f7efc11dfdceff1ce5ba604c`. It used the verdict “MODE B: NOT PRODUCTION READY” and recorded David's sole action verbatim as quoted in section 4. Its verified migration set links both named forward files and paired rollbacks in apply order, and reports the comparison below. Its future steps assign final production authorization, candidate merge, migration apply with receipt, deployment and post-release verification. [S3-5 release package][s3-5]

```text
GitHub SQL package blob ffda82d6c63938550c315cdbb8c4f27c43be5187 matched the bytes read.
MATCH supabase/migrations/20261130051859_round12_scheduling_rules.sql bytes=59281 sha256=6b9e36ed313e0cbf0c346ae19fbc7cdf4cf9195b4d2d3900c81c74599400a3d2
MATCH supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql bytes=12898 sha256=557a2fb85e73ae982c8dbee7b48a881e651948f92c316fb3d568d856eaa6c5d7
MATCH supabase/rollbacks/20261130051859_round12_scheduling_rules.sql bytes=8983 sha256=e239d244399ce203b3cacc62c3aa74f901dfaad9002a7d98d90f8882a7294fdc
MATCH supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql bytes=1342 sha256=b0ac93898db019a98ac31ef53d129f9b629a019d7006fd8e66600cd8532e5997
4 SQL blocks match the candidate byte for byte.
```

## 7. Round 3 Edge and R12 local-acceptance residuals

The exact closing states below come from S3-5. The old local JSR egress and original issue-level failure or fix evidence remain named record gaps. [S3-5 closing states][s3-5] · [Regression output][regression]

| Carried item | Closing state and owner |
| --- | --- |
| Edge suite residual | **Closed in exact-head CI.** Frozen all-functions type check returned `conclusion: success` and testing returned `ok \| 40 passed \| 0 failed (139ms)`. The Codex environment networking administrator owns the separate local JSR manifest egress gap before another local attempt. [Historical gap][s3-1] · [Current rerun][regression] |
| R12 seeded purpose edit and ambiguous SQL | **Behavior closed in exact-head CI.** The rerun logged `✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (232.439814ms)`. The fixture edits seeded `three_way_call` and checks its ID remains the same. The R12-2 and R12-6 owners hold the original failure output and issue-level fix and rerun links. [Historical gap][s3-1] · [Current rerun][regression] |
| R12 blank form defaults and database validation | **Behavior closed in exact-head CI.** The rerun logged `✔ a minimal purpose and default reminder follow database field constraints (349.494413ms)` and `✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1895.835075ms)`. The R12-3 and R12-6 owners hold the original failure output and issue-level closure. [Historical gap][s3-1] · [Current rerun][regression] |

## 8. Check count reconciliation

The re-read GitHub jobs checked out the same merge tree and returned the following excerpts. The ANSI display escapes in the Edge line have been removed. [Regression output][regression] · [Assessment output][assessment]

```text
HEAD is now at c5856c2 Merge b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1 into 79debed92925b920f9052d9c522a796bbf929223
✔ a minimal purpose and default reminder follow database field constraints (349.494413ms)
ℹ tests 113
ℹ pass 113
ℹ fail 0
ℹ skipped 0
✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (232.439814ms)
✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1895.835075ms)
ℹ tests 266
ℹ pass 266
ℹ fail 0
ℹ skipped 0
ok | 40 passed | 0 failed (139ms)
```

```text
HEAD is now at c5856c2 Merge b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1 into 79debed92925b920f9052d9c522a796bbf929223
# tests 20
# pass 20
# fail 0
# skipped 0
```

| Suite | Round 3 result and comparison |
| --- | --- |
| Database | `npm run test:backend` at the reconciled candidate returned 266 passes, 0 failures, 0 skips. That matches the R12 combined backend finish and the earlier Scheduling Next opening reproduction reported by S3-4. |
| Frontend | `npm run test:scheduling` at the reconciled candidate returned 113 passes, 0 failures, 0 skips. It explicitly selects 12 scheduling and main-side regression files. At the historical R12 integrated source `09badf9d540b2453ebb2ae4af333f23fcec3f7de`, `npm test` ran `node --test tests/*.cjs`. The R12 record reports “`tests 567`, `pass 540`, `fail 0`, `skipped 27`.” The changed suite scope accounts for the 427 fewer passes and 27 fewer skips. The two counts are reconciled by their definitions. |
| Edge | The frozen `deno test` run against `tests/edge/` returned 40 passes, 0 failures. S3-4 records that the reconciled PR keeps main-side handlers and fixtures, while the previous opening suite ran 51 tests on the older tree. |
| Assessment | The separate Assessment regression checks workflow returned 20 passes, 0 failures, 0 skips. |

The earlier sweep's unspecified R12 discrepancy remains a separate record gap with the courier sweep owner. [R12 acceptance][r12] · [Historic test definition][historic-package] · [Current test definition][candidate-package] · [Current workflow][workflow] · [S3-4 count reconciliation][s3-4] · [Sweep gap][s3-1]

## Round 4 opening PR #160 state

GitHub re-read returned these selected fields from PR #160.

```json
{"number":160,"state":"open","merged":false,"mergeable":true,"draft":true,"base":"main","base_sha":"79debed92925b920f9052d9c522a796bbf929223","head":"codex/rva-r12-6","head_sha":"b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1","merge_commit_sha":"c5856c2c5534a52ced2e4dcb4f55a9a2788aa464","updated_at":"2026-11-30T19:47:09Z"}
```

GitHub advertised the current main, PR head and merge refs. The merge ref's parents match the published head and base and its tree matches the candidate. The merge-tree command returned one tree hash, zero conflicted paths and exit 0. The candidate-to-merge tree diff also exited 0. [PR #160][pr]

```text
79debed92925b920f9052d9c522a796bbf929223	refs/heads/main
b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1	refs/pull/160/head
c5856c2c5534a52ced2e4dcb4f55a9a2788aa464	refs/pull/160/merge
$ git show -s --format='%H%n%P%n%T' c5856c2c5534a52ced2e4dcb4f55a9a2788aa464
c5856c2c5534a52ced2e4dcb4f55a9a2788aa464
79debed92925b920f9052d9c522a796bbf929223 b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1
35b019460d80f0b9ffffd5e5ecd13125eff059f7
$ git merge-tree --write-tree --name-only 79debed92925b920f9052d9c522a796bbf929223 b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1
35b019460d80f0b9ffffd5e5ecd13125eff059f7
```

The two PR-triggered workflows and latest jobs still report success. The regression job reports `conclusion: success` for the focused frontend, DB, offline build, syntax, frozen Edge type-check and frozen Edge test steps. The re-read Netlify commit status is failure. [Regression job][regression] · [Assessment job][assessment] · [Netlify deploy][deploy]

```json
{"id":46483666446,"name":"Backend and public regression gate","status":"completed","conclusion":"success"}
{"id":46483666417,"name":"Assessment regression checks","status":"completed","conclusion":"success"}
{"id":142128883340,"name":"regression","status":"completed","conclusion":"success","run_id":46483666446}
{"id":142128927374,"name":"assessment","status":"completed","conclusion":"success","run_id":46483666417}
{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dbeff3a693f25d01bec26"}
```

Netlify re-read identifies the failed immutable deploy and its Deploy Preview alias for PR #160. The separate allowlist host points to a provider-ready Deploy Preview for PR #92. Its different PR and commit exclude it from exact-head preview evidence. These are provider metadata reads. [PR #160 Netlify deploy][deploy] · [PR #92 Netlify deploy][earlier-deploy]

```json
{"id":"6b0dbeff3a693f25d01bec26","build_id":"6b0dbeff3a693f25d01bec24","state":"error","branch":"codex/rva-r12-6","commit_ref":"b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1","context":"deploy-preview","review_id":160,"published_at":null,"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2","links":{"permalink":"https://6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app","alias":"https://deploy-preview-160--revitalizedacademy.netlify.app","branch":null},"updated_at":"2026-11-30T18:23:08.328Z"}
{"id":"6b0c1f0ebd18819b88c1e767","state":"ready","commit_ref":"af1070f8b969960141b0183fce98e1b403f8b9b2","context":"deploy-preview","review_id":92,"published_at":null}
```

[task]: https://chatgpt.com/codex/tasks/6b0dd107-3d68-83ea-b8e1-9aa7e3089011
[s3-1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/673d59cb7d4fc5fcc57a91361dc87a46fa49f847/docs/engineering/scheduling-next3/s3-1-establishment.md
[s3-2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2d6a504c2128b4ef3bb0170127b5aa4be6f594ca/docs/rva-scheduling-next3/s3-2.md
[s3-3]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ca16b67c40c5229a62e14ae4ab44bb45ed1bfff4/docs/rva-scheduling-next3/s3-3-preview-migration-receipt.md
[s3-3-sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ca16b67c40c5229a62e14ae4ab44bb45ed1bfff4/docs/rva-scheduling-next3/s3-3-production-migration-set.md
[s3-4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/757b8eca50edb75eeedd768219d50a26b0fa55b6/docs/rva-scheduling-next3/s3-4.md
[s3-5]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ba72ac687c5f2c98f7efc11dfdceff1ce5ba604c/docs/rva-scheduling-next3/release-package.md
[r12]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1/docs/engineering/scheduling-round12/acceptance-record.md
[historic-package]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/09badf9d540b2453ebb2ae4af333f23fcec3f7de/package.json
[candidate-package]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1/package.json
[workflow]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1/.github/workflows/backend-regression.yml
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46483666417/job/142128927374
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46483666446/job/142128883340
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dbeff3a693f25d01bec26
[earlier-deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767
[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
