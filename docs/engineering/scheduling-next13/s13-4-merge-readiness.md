# S13-4 · MODE L · PR #160 merge readiness and preview publication

MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder.

## Evidence surfaces

| Item | Required surface | Evidence surface |
| --- | --- | --- |
| Draft state, candidate, live base and mergeability | GitHub | Live PR metadata, refs and comparison commit |
| Candidate comparison and five standing suites | LOCAL | Fresh comparison and the identified exact-head S12-4 run |
| Candidate CI | GitHub | Exact-head Actions runs and direct job step readbacks |
| Preview publication and origin association | Netlify provider | Three deploys read within the revitalizedacademy project |
| Build marker and scheduling acceptance | HOSTED PREVIEW | Publication gate closed, so the conditional marker read and all 24 steps remain unrun |
| Preview Supabase route | HOSTED PREVIEW | S13-2 direct gate probe |

## PR #160 against live main

GitHub `github_get_pr_info` returned these current fields. [Draft PR #160][pr]

```json
{"state":"open","draft":true,"merged":false,"mergeable":true,"base":"main","base_sha":"79debed92925b920f9052d9c522a796bbf929223","head":"codex/rva-r12-6","head_sha":"93be693f7890cf553fb70293ca43dcef34361ead","merge_commit_sha":"18dcd66181b7578791d6327e08201fec1a2afe77","updated_at":"2026-12-01T10:01:40Z"}
```

`git ls-remote origin refs/heads/codex/rva-r12-6 refs/heads/main refs/pull/160/head refs/pull/160/merge` returned:

```text
93be693f7890cf553fb70293ca43dcef34361ead	refs/heads/codex/rva-r12-6
1c685b61afc511e24e4e410a9ade2608c8790c0c	refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead	refs/pull/160/head
18dcd66181b7578791d6327e08201fec1a2afe77	refs/pull/160/merge
```

`git merge-base origin/main origin/pr-160` returned `79debed92925b920f9052d9c522a796bbf929223`, which equals the connector's `base_sha` field. Fetching `refs/pull/160/merge` into `refs/remotes/origin/pr-160-comparison` and running `git show -s --format='%H %P %T' origin/pr-160-comparison` established that GitHub compared live main and the candidate as the two parents:

```text
18dcd66181b7578791d6327e08201fec1a2afe77 1c685b61afc511e24e4e410a9ade2608c8790c0c 93be693f7890cf553fb70293ca43dcef34361ead fb2fc22e7fbe12ed4470ef09f8993f87c0a0a84f
```

`git merge-tree --write-tree origin/main origin/pr-160` exited `0` and returned the same tree, `fb2fc22e7fbe12ed4470ef09f8993f87c0a0a84f`. `git diff --exit-code origin/pr-160 origin/pr-160-comparison -- . ':!docs'` exited `0` with empty output. `git show -s --format='%H %T' origin/pr-160` returned `93be693f7890cf553fb70293ca43dcef34361ead 453c3099beaba796ef7c94e0b80878cb7a4ad490`. [GitHub comparison commit][comparison]

## Standing suites on the unchanged candidate

The PR head is unchanged from Next12. The following five LOCAL commands and outputs are carried from S12-4's run and S12-6's consolidation on candidate `93be693f7890cf553fb70293ca43dcef34361ead` and tree `453c3099beaba796ef7c94e0b80878cb7a4ad490`. Each command exited `0` in the S12-4 candidate worktree. The database and rollback commands used separate isolated loopback PostgreSQL 17.10 instances with pgvector 0.8.2. [Next12 execution record][checks] · [Next12 consolidation][next12]

| Suite | S12-4 command | Quoted output |
| --- | --- | --- |
| Database | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25441 TZ=America/Chicago npm run test:backend` | `Restored live baseline + forward migrations into an empty local database.` `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 165039.231381` |
| Focused frontend | `TZ=America/Chicago npm run test:scheduling` | `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 219709.060292` |
| Edge | `deno test --allow-env --frozen --cached-only --config supabase/functions/deno.json tests/edge/` | `ok \| 40 passed \| 0 failed (561ms)`. Ignored: 0. |
| Assessment | `node --test tests/assessment-person.cjs` | `ℹ tests 20`, `ℹ pass 20`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 227688.349147` |
| Rollback | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25442 RVA_TEST_FILE=round12-scheduling-rules.test.cjs RVA_TEST_SCHEDULING_ROLLBACK=1 TZ=America/Chicago npm run test:backend` | `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 61094.280576`. `✔ rollback in a populated local database archives Round 12 records and restores legacy configuration` |

A fresh `github_fetch_commit_workflow_runs` read on the candidate returned `46602393204 Backend and public regression gate: completed, success` and `46602393299 Assessment regression checks: completed, success`. `github_fetch_workflow_job_steps` returned `status: completed` and `conclusion: success` for `Run npm run test:scheduling`, `Run npm run test:backend`, `Run npm run build:production-vitality`, tracked JS syntax, frozen Deno check and frozen Deno Edge tests in job `142486620484`, and `Verify lead capture, all sections, and conditional pathways` in job `142486621126`. [Regression job][regression] · [Assessment job][assessment]

GitHub confirms the open draft is conflict-free against live main, and the five standing suites are green on the exact head. S13-6 owns posting and verifying this round's MODE L proof on the draft description, the last criterion for the bundle's merge-ready state. [Draft PR #160][pr]

## Exact-head Netlify publication

GitHub `github_get_commit_combined_status` on the candidate returned the following separate status:

```json
{"statuses":[{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}]}
```

Netlify's site-scoped `get_deploy_for_site` returned these exact-head receipt fields. [Exact-head deploy][deploy]

```json
{"id":"6b0e7d6e8dbb5c8f46eb8ffa","site_id":"ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06","build_id":"6b0e7d6e8dbb5c8f46eb8ff8","review_id":160,"branch":"codex/rva-r12-6","commit_ref":"93be693f7890cf553fb70293ca43dcef34361ead","context":"deploy-preview","state":"error","published_at":null,"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2","updated_at":"2026-12-01T07:55:38.871Z","summary":{"status":"unavailable","messages":[]}}
```

The exact candidate is unpublished. `/scheduling-build.json` awaits a published deploy at this head. The exact failed command and first exception are a build-transcript record gap for build `6b0e7d6e8dbb5c8f46eb8ff8`, owned by the Netlify project maintainer. The receipt gives the failing stage and exit number. [Exact-head deploy][deploy] · [Next12 binding evidence][checks]

The historical failure for `dfc7290` stands closed with the same stage-level evidence and the corresponding build-transcript gap. The fresh site-scoped read returned the fields below. The Netlify project maintainer owns the exact failed command and first exception for build `6b0de8fe8b8f006bc8804f53`. [Historical deploy][historical] · [Next12 historical evidence][checks]

```json
{"id":"6b0de8fe8b8f006bc8804f55","build_id":"6b0de8fe8b8f006bc8804f53","review_id":160,"commit_ref":"dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c","context":"deploy-preview","state":"error","published_at":null,"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2"}
```

## Preview-origin mismatch

The current site-scoped deploy read for the bundle's designated immutable origin, `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`, returned the following scheduling-relevant identity fields:

```json
{"id":"6b0c1f0ebd18819b88c1e767","review_id":92,"commit_ref":"af1070f8b969960141b0183fce98e1b403f8b9b2","context":"deploy-preview","state":"ready","published_at":null}
```

Next12's consolidation records the owner and clearing action: “Scheduling Release Engineering owns reconciling and recording the approved immutable origin and matching marker once the actual PR #160 candidate publishes.” The record gap remains open for PR #160. [Origin deploy receipt][origin] · [Next12 consolidation][next12]

## Preview publishable key and direct database route

The preview Supabase project's publishable key is the Netlify Deploy Previews build binding `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The candidate source read returned `command = "node scripts/build-scheduling-preview.cjs"` in `netlify.toml` and `supabaseKey:env.RVA_R12_PREVIEW_PUBLISHABLE_KEY` in `scripts/staging/config.cjs`. The live deploy record exposes the stage error and `published_at: null`. S12-4's name-only read recorded `{"listed":38,"matches":[]}` at the project and `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY` at the team. Its separate Codex runtime by-name read recorded `ready`. [Candidate Netlify config][config] · [Candidate staging config][staging] · [Next12 binding evidence][checks]

David's action-board item 11 remains diagnosed-and-owned as established in Next12, with DT's packaged steps delivered December 1, 2026:

> 1. Open the revitalizedacademy project in Netlify.
> 2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
> 3. Rebuild the PR #160 deploy preview.
> 4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

S13-2 used `curl -sS --max-time 20 -o /dev/null -w '%{http_code}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co` on the HOSTED PREVIEW route and returned exit `56`. The Managed Cloud Environment admin owns restoring the direct route and verifying an origin response.

```text
curl: (56) CONNECT tunnel failed, response 403
000
```

Hosted acceptance remains `0/24`, all 24 steps unrun.

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[comparison]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/18dcd66181b7578791d6327e08201fec1a2afe77
[checks]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b81c280fa64e6932738a8cada5670229aff64a6f/docs/engineering/scheduling-next12/s12-4-merge-readiness.md
[next12]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/dedf5a59adb74759035ddb5ecf2eeb65ad9313b9/docs/engineering/scheduling-next12/s12-6-consolidation.md
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[historical]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55
[origin]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393204/job/142486620484
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393299/job/142486621126
[config]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/netlify.toml
[staging]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/scripts/staging/config.cjs
