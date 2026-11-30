# SF-1 · Round 12 establishment record

The opening GitHub snapshot below precedes any SF-1 changes. The base for this record is the observed integrated draft head `afed8496a80338aa81476397c75654c30f923e5a`. The task transcript and the committed release records have different provenance.

## Round 12 verdict and task transcript

> NOT PRODUCTION READY

The verdict is verbatim from [the R12-6 acceptance record at the GitHub-verified head](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/acceptance-record.md#verdict). [PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) says, “Integrates all six Round 12 handoffs from the verified PR #89 lineage” and “Hosted release proof is pending the exact preview's network, deployment and fixture inputs.” Its GitHub metadata was `"state":"open","merged":false,"mergeable":true,"draft":true` against `codex/rva-h09-availability-kanban` at `61c74e40c5eada1af0c095514f9d47a091c6267a`. Each of the six handoff heads is an ancestor of the integrated head. The advertised `main` was `79debed92925b920f9052d9c522a796bbf929223`, also identified in the [R12-6 release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/release-package.md#candidate-and-inputs). The committed acceptance record states, “No hosted Auth operation, fixture mutation, notification or production check was attempted.” Confirmation of all Round 12 production activity rests with the original task record.

**Record gap · original Codex transcript.** The supplied bundle identifies task `6b0d0660-8538-83ea-a790-69a69ee34018`, submitted November 29, 2026 at 23:15 CST, final reply November 30 at 01:51 CST, and elapsed time `2h 35m 49s`. These timing figures and any wording unique to the final reply remain bundle-reported. The Codex task surface returned HTTP 403, `Domain forbidden`. No original reply was attached or available through the connected tools. The original reply and timing are held in the Round 12 Codex task accessible to its submitter. The repository's final evidence commit records `2026-11-30 01:50:14 -0600` as its commit time. [Final evidence commit](https://github.com/eaglevisiondigital/revitalizedacademy/commit/afed8496a80338aa81476397c75654c30f923e5a)

## GitHub opening checks and refs

GitHub PR metadata, the advertised branch ref and `refs/pull/<number>/head` agreed for all six heads. All six PRs reported `"state":"open","merged":false,"draft":true`. The PR **Checks** pages supplied the full check inventory. GitHub labeled the jobs below `This job succeeded` or `This job failed`. The commit workflow connector lists pull-request-triggered runs only, so it returns a subset of these rows.

| Handoff | PR Checks | Branch head verified on GitHub | Checks and GitHub run IDs |
| --- | --- | --- | --- |
| R12-1 | [#156](https://github.com/eaglevisiondigital/revitalizedacademy/pull/156/checks) | `codex/rva-r12-1` · `3434b1df58b1847cef0cacca7f8709383ed00b69` | **2 succeeded / 0 failed.** Backend and public regression gate `46359244395`, `46359277804`. |
| R12-2 | [#159](https://github.com/eaglevisiondigital/revitalizedacademy/pull/159/checks) | `codex/rva-r12-2` · `c1c145e86c85a0009953d14ab35e5499dd7f8426` | **3 succeeded / 0 failed.** Backend and public regression gate `46360717375`, `46360723815`. Assessment regression checks `46360723826`. |
| R12-3 | [#157](https://github.com/eaglevisiondigital/revitalizedacademy/pull/157/checks) | `codex/rva-r12-3` · `01463bf04a134fd002166818e78051e5698f56ca` | **1 succeeded / 2 failed.** Assessment regression checks `46360600361` succeeded. Backend and public regression gate `46360593437`, `46360600360` failed. |
| R12-4 | [#155](https://github.com/eaglevisiondigital/revitalizedacademy/pull/155/checks) | `codex/rva-r12-4` · `93917f09f1c1753ae5f9cba08e1cd2e247349e61` | **3 succeeded / 0 failed.** Backend and public regression gate `46359621741`, `46359626478`. Assessment regression checks `46359626420`. |
| R12-5 | [#158](https://github.com/eaglevisiondigital/revitalizedacademy/pull/158/checks) | `codex/rva-r12-5` · `587eb30c69e5c8189d77ccf33a1cca61ba704f8e` | **1 succeeded / 2 failed.** Assessment regression checks `46369098832` succeeded. Backend and public regression gate `46369093148`, `46369098772` failed. The earlier `d0f1c6a964022d21c06582338c264c0052347d9d` is an ancestor. |
| R12-6 | [#160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160/checks) | `codex/rva-r12-6` · `afed8496a80338aa81476397c75654c30f923e5a` | **3 succeeded / 0 failed.** Backend and public regression gate `46376805539`, `46376813756`. Assessment regression checks `46376813709`. |

## Round 12 local execution evidence

| Item | Source and quoted result |
| --- | --- |
| R12-2 full PostgreSQL suite | R12-2 rules record at `c1c145e86c85a0009953d14ab35e5499dd7f8426` says “The full maintained PostgreSQL suite reported `253 tests`, `253 pass`, and `0 fail`.” Its focused run quotes `ℹ tests 12`, `ℹ pass 12`, `ℹ fail 0`. [Rules evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/docs/engineering/scheduling-round12/r12-2-rules.md#execution-evidence) |
| R12-6 integrated PostgreSQL | Final combined run at `09badf9d540b2453ebb2ae4af333f23fcec3f7de` with fixture isolation `587eb30c69e5c8189d77ccf33a1cca61ba704f8e`: `tests 266`, `pass 266`, `fail 0`, `skipped 0`. [Acceptance record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/acceptance-record.md#combined-database-and-release-port-results) |
| R12-6 integrated frontend | `TZ=America/Chicago npm test` reported `tests 567`, `pass 540`, `fail 0`, `skipped 27`. The record says the same 27 historical snapshot cases were skipped at the starting line. [Acceptance record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/acceptance-record.md#integrated-frontend-and-build) · [Candidate CI log](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46376813756/job/141706152782) |
| R12-6 populated rollback rehearsal | Rehearsal from `09badf9d540b2453ebb2ae4af333f23fcec3f7de` quotes `PASS forward order rules -> calendar and project tasks`, `PASS reverse rollback order calendar and project tasks -> rules`, `PASS legacy calendar/reminder function and original availability preserved`, `PASS private booking archive and owner-only project task retained`. [Acceptance record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/acceptance-record.md#populated-rollback-rehearsal) |
| R12-6 scoped production port | “The offline port from `57ce41a88b4645d1c7f046a61218f15b7c7df2f8` onto current main `79debed92925b920f9052d9c522a796bbf929223` built 401 files and passed 46 frontend regressions with zero failures.” The record supplies patch SHA-256 `b4bd74a5001736c10ac9e895ffd81dc3980c73e7917abc3ef6b715d203ad4b07`. [Acceptance record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/acceptance-record.md#combined-database-and-release-port-results) |

## Open proof at the end of Round 12

**Hosted execution · R12-6.** The [acceptance record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/acceptance-record.md#executed-local-and-boundary-evidence) gives the initial integrated candidate `7f1ba83ed21537762cdf2777f27163e9ee4ef142` and the PR #160 staging alias `https://deploy-preview-160--revitalizedacademy-staging.netlify.app` for this evidence:

```text
PRE-01 PASS plan=16 steps
NET-01 BOUNDARY first outbound request is GET /runtime-config.js from the exact preview origin; no request or sign-in made
NET-01 BLOCKED curl 56: CONNECT tunnel failed, response 403
```

The first two lines are from the local dry run and the third is from a separate transport request. The per-case record lists the delivered runtime binding as “Blocked at preview transport” and the remaining hosted rows as “No hosted result.” The final head's immutable deploy and runtime were unverified. The acceptance record separately says, “The opening catalog had zero eligible staff and Health Advocates. The supported Auth route and preview notification recipient controls could not be verified.” R12-6 owned those prerequisites. [Hosted rows and ownership](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/acceptance-record.md#hosted-evidence-status)

**Preview migration receipt · R12-2 and R12-5.** The [last committed R12-6 receipt entry](https://github.com/eaglevisiondigital/revitalizedacademy/commit/afed8496a80338aa81476397c75654c30f923e5a) says:

> Two managed applications of the pinned rules migration to `ferlxtisjxdvkjkgkqiy` ended when the execution runtime reset before returning a provider receipt. The subsequent read-back at 1:49 a.m. CST on November 30 found the same 213 ledger entries ending at `20261128142526`. Both Round 12 tables and both configuration/task RPCs were absent. The dependent calendar and task migration awaits the rules migration. Both forward files passed with their reversals in disposable PostgreSQL.

The source attributes both attempts to the pinned rules migration. It records no separate managed attempt for the dependent migration. The original provider responses are absent from the committed record. The [release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/release-package.md#migration-order-and-rollback) lists `supabase/migrations/20261130051859_round12_scheduling_rules.sql` followed by `supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql`, with matching filenames under `supabase/rollbacks/`. The bundle additionally specifies an index replacement with `CREATE UNIQUE INDEX CONCURRENTLY` on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL`. That operation was absent from the two branch SQL files and the committed acceptance record. The original source for that directive and the exact reviewed SQL remain a record gap for R12-2/R12-5 and SF-2. [Rules SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/migrations/20261130051859_round12_scheduling_rules.sql) · [Calendar and tasks SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/587eb30c69e5c8189d77ccf33a1cca61ba704f8e/supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql)

## Named residuals

| Item | Evidence and closure state at opening |
| --- | --- |
| Edge suite stopped at JSR dependency resolution | R12 ran `deno test --frozen --config supabase/functions/deno.json tests/edge/` and recorded `error: JSR package manifest for '@supabase/functions-js' failed to load`, “no suite result.” The R12 task-local attempt remained unclosed. GitHub subsequently ran the same frozen Edge suite on the integrated candidate using Deno 2.9.6 and logged `ok | 51 passed | 0 failed (343ms)` at 07:52:26 UTC. The candidate CI execution is evidenced. SF-4 owns the follow-up check. [Acceptance record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/acceptance-record.md#executed-local-and-boundary-evidence) · [Candidate CI log](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46376813756/job/141706152782) |
| Ambiguous SQL reference while editing a seeded purpose | The original failure detail and explicit linked fix/rerun were absent from the repository record. The acceptance record says “the authorized admin's purpose edit” passed. The corresponding test selects `three_way_call` and checks the seeded ID is returned after the update, alongside the matching audit. Candidate GitHub CI separately logged `✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (159.768713ms)`. This is passing local and CI evidence for that exercised path. An exact attribution to the earlier incident remains unclosed as a separately quoted task record, held by R12-2/R12-6. [Local result](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/acceptance-record.md#scheduling-permission-and-booking-transaction-cases) · [Test source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/09badf9d540b2453ebb2ae4af333f23fcec3f7de/tests/backend/r12-permissions.test.cjs#L245) · [Candidate CI log](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46376813756/job/141706152782) |
| Blank form defaults against DB validation | R12-3 commit `d912f04` adds defaults to the purpose inputs and changes how empty optional fields are handled. Integrated acceptance says the real UI loaded against disposable PostgreSQL and verified the first founder's purpose and recurring week and the second founder's limited window. The browser fixture exercises purpose save with the actual RPC and asserts `Call purpose saved.` and a blank optional description. Candidate GitHub CI logged `✔ a minimal purpose and default reminder follow database field constraints (147.454002ms)` and `✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1153.089322ms)`. The original failing validation output and an exact issue-level closure entry remain absent from the committed record, held by R12-3/R12-6. [Form diff](https://github.com/eaglevisiondigital/revitalizedacademy/commit/d912f04) · [Test source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/09badf9d540b2453ebb2ae4af333f23fcec3f7de/tests/backend/round12-founder-ui.test.cjs#L124) · [Local result](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/acceptance-record.md#integrated-frontend-and-build) · [Candidate CI log](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46376813756/job/141706152782) |

## Follow-up opening state

**SF-2.** R12's last recorded preview read-back is the 1:49 a.m. CST observation above, with both schema changes absent and no provider receipt. The candidate release record and each handoff branch identify the ordered files. The unique-index discrepancy is unresolved at opening. SF-2 owns current read-back, provider evidence and the production package files.

**SF-3.** The supplied bundle says an earlier approval left `allowed_hosts` empty and that on November 29, 2026 at 20:59 CST David added `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` in “Additional allowed domains” and confirmed “saved.” The original approval record, settings audit and publication confirmation were unavailable. The earlier platform-side explanation and saved entry are bundle-reported. The committed R12 acceptance record independently says its November 29 23:17 CST environment observation was restricted and enforced with custom allowed hosts empty.

Opening read-only cloud control plane fields in this follow-up:

```json
{
  "spec_revision": "1",
  "observed_spec_revision": "1",
  "observations_current": true,
  "mode": "restricted",
  "state": "enforced",
  "allowed_hosts": [],
  "presets": ["package_managers"]
}
```

Filtering the returned `effective_allowed_hosts` for Netlify or Supabase values returned `[]`. SF-3's read-only HEAD requests to both the bundle's host and `deploy-preview-160--revitalizedacademy-staging.netlify.app` exited 56:

```text
HTTP/1.1 403 Forbidden
curl: (56) CONNECT tunnel failed, response 403
```

Neither host was in effect at opening. SF-3's Netlify metadata read identified the bundle's immutable host as `review_id: 92`, `context: deploy-preview`, `commit_ref: af1070f8b969960141b0183fce98e1b403f8b9b2`, `state: ready`. The separate PR #160 staging alias is named in the committed R12 acceptance record. An immutable deploy matching `afed8496a80338aa81476397c75654c30f923e5a` remained unverified. [SF-3 opening observations](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bd41da9ac7436a1e092a33944379c9b176e266c2/docs/engineering/scheduling-followup/sf-3-hosted-proof.md)

**SF-4.** Drafts #157 and #158 opened this round with two failed Backend and public regression checks each. Draft #160 opened with all three checks successful and a GitHub base of `codex/rva-h09-availability-kanban`. Its GitHub mergeability was for that base. The release package records a 49-main-only / 417-H9-only divergence as the Round 12 starting ancestry and directs explicit reconciliation against current main. The separate main comparison and PR dispositions belong to SF-4. [Release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/release-package.md#candidate-and-inputs)
