# S14-4 · MODE L · PR #160 merge readiness and preview publication

MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder.

## Evidence surfaces

| Item | Required surface | Evidence |
| --- | --- | --- |
| Draft state, live base, candidate and mergeability | GitHub | Live PR metadata, refs and GitHub comparison commit |
| Merge comparison and the standing suites | LOCAL | The comparison against the live base and the original S12-4 execution at the unchanged candidate head |
| Candidate Actions checks | GitHub | Latest provider readback for the candidate and the successful job steps |
| Preview publication and origin identity | Netlify deploy records | Site-scoped receipts for the exact candidate, the historical failed candidate and the designated origin |
| Build marker and scheduling acceptance | HOSTED PREVIEW | The publication prerequisite for a marker fetch is unmet |
| Preview database route | HOSTED PREVIEW | Direct S14-2 gate probe |

## PR #160 against live main

The fresh GitHub PR response supplied these fields. [Draft PR #160][pr]

```json
{"state":"open","draft":true,"merged":false,"mergeable":true,"base":"main","base_sha":"79debed92925b920f9052d9c522a796bbf929223","head":"codex/rva-r12-6","head_sha":"93be693f7890cf553fb70293ca43dcef34361ead","merge_commit_sha":"18dcd66181b7578791d6327e08201fec1a2afe77"}
```

`git ls-remote origin refs/heads/main refs/heads/codex/rva-r12-6 refs/pull/160/head refs/pull/160/merge` returned:

```text
93be693f7890cf553fb70293ca43dcef34361ead	refs/heads/codex/rva-r12-6
1c685b61afc511e24e4e410a9ade2608c8790c0c	refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead	refs/pull/160/head
18dcd66181b7578791d6327e08201fec1a2afe77	refs/pull/160/merge
```

The connector's `base_sha` equals the merge base returned by `git merge-base 1c685b61afc511e24e4e410a9ade2608c8790c0c 93be693f7890cf553fb70293ca43dcef34361ead`: `79debed92925b920f9052d9c522a796bbf929223`. To pin the actual comparison, `git fetch --no-write-fetch-head --no-tags origin refs/pull/160/merge:refs/remotes/origin/pr-160-sn14-4-comparison` and `git show -s --format='%H %P %T' refs/remotes/origin/pr-160-sn14-4-comparison` returned the comparison, live-main parent, candidate parent and tree in that order. [GitHub comparison commit][comparison]

```text
18dcd66181b7578791d6327e08201fec1a2afe77 1c685b61afc511e24e4e410a9ade2608c8790c0c 93be693f7890cf553fb70293ca43dcef34361ead fb2fc22e7fbe12ed4470ef09f8993f87c0a0a84f
```

For the same two parents, `git merge-tree --write-tree 1c685b61afc511e24e4e410a9ade2608c8790c0c 93be693f7890cf553fb70293ca43dcef34361ead` exited `0` and printed `fb2fc22e7fbe12ed4470ef09f8993f87c0a0a84f`. The draft is conflict-free against live main. [Draft PR #160][pr]

## Standing suites on the unchanged head

`git show -s --format='%H %T' 93be693f7890cf553fb70293ca43dcef34361ead` returned `93be693f7890cf553fb70293ca43dcef34361ead 453c3099beaba796ef7c94e0b80878cb7a4ad490`. Both identifiers match S12-4's executed candidate and S13-4's and S13-6's carried evidence. The five LOCAL commands below ran in the S12-4 candidate worktree and exited `0`. The database and rollback used separate loopback PostgreSQL 17.10 instances with pgvector 0.8.2. S14-4 carries the exact-head execution because the head is unchanged. [Original Next12 execution][checks] · [Next13 carry-forward][prior]

| Suite | Command | Quoted output |
| --- | --- | --- |
| Database | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25441 TZ=America/Chicago npm run test:backend` | `Restored live baseline + forward migrations into an empty local database.` `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 165039.231381` |
| Focused frontend | `TZ=America/Chicago npm run test:scheduling` | `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 219709.060292` |
| Edge | `deno test --allow-env --frozen --cached-only --config supabase/functions/deno.json tests/edge/` | `ok \| 40 passed \| 0 failed (561ms)`. Ignored: 0. |
| Assessment | `node --test tests/assessment-person.cjs` | `ℹ tests 20`, `ℹ pass 20`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 227688.349147` |
| Rollback | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25442 RVA_TEST_FILE=round12-scheduling-rules.test.cjs RVA_TEST_SCHEDULING_ROLLBACK=1 TZ=America/Chicago npm run test:backend` | `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 61094.280576`. `✔ rollback in a populated local database archives Round 12 records and restores legacy configuration`. |

The live `github_fetch_commit_workflow_runs` request for the exact head returned the following run fields. [Regression job][regression] · [Assessment job][assessment]

```json
{"workflow_runs":[{"id":46602393299,"name":"Assessment regression checks","status":"completed","conclusion":"success"},{"id":46602393204,"name":"Backend and public regression gate","status":"completed","conclusion":"success"}]}
```

The fresh `github_fetch_workflow_job_steps` read returned `"status":"completed","conclusion":"success"` for `Run npm run test:scheduling`, `Run npm run test:backend`, `Run npm run build:production-vitality`, tracked JavaScript syntax, frozen Deno type checks and frozen Deno Edge tests in job `142486620484`, and `Verify lead capture, all sections, and conditional pathways` in job `142486621126`. [Regression job][regression] · [Assessment job][assessment]

The draft meets the conflict-free and exact-head standing-check criteria. The remaining merge-ready criterion is posting the Next14 proof state on the draft PR. S14-6 owns that update and its verification. The live Netlify status is a separate publication gate and appears below. [Draft PR #160][pr]

## Preview publication

GitHub `github_get_commit_combined_status` returned this status on the exact candidate. [Draft PR #160][pr]

```json
{"statuses":[{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}]}
```

The live site-scoped Netlify `get_deploy_for_site` returned these exact-head receipt fields. S14-2 verified the same PR/head at the gate. [Exact-head deploy][deploy]

```json
{"id":"6b0e7d6e8dbb5c8f46eb8ffa","site_id":"ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06","build_id":"6b0e7d6e8dbb5c8f46eb8ff8","review_id":160,"branch":"codex/rva-r12-6","commit_ref":"93be693f7890cf553fb70293ca43dcef34361ead","context":"deploy-preview","state":"error","published_at":null,"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2","updated_at":"2026-12-01T07:55:38.871Z","summary":{"status":"unavailable","messages":[]}}
```

The publication closes as unpublished at the exact head. The conditional `/scheduling-build.json` fetch awaits publication. The live deploy record shows the stage and exit number. The exact failed command and first exception remain a build-transcript record gap for build `6b0e7d6e8dbb5c8f46eb8ff8`, owned by the Netlify project maintainer. [Exact-head deploy][deploy] · [Next13 closing][prior]

A fresh site-scoped receipt corroborated the S14-1 starting state for the older `dfc7290` failure. The historical closing remains recorded at stage level. The Netlify project maintainer owns the build-transcript record gap for the exact failed command and first exception in build `6b0de8fe8b8f006bc8804f53`. [Historical deploy][historical] · [Next13 closing][prior]

```json
{"id":"6b0de8fe8b8f006bc8804f55","build_id":"6b0de8fe8b8f006bc8804f53","review_id":160,"commit_ref":"dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c","context":"deploy-preview","state":"error","published_at":null,"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2"}
```

## Preview-origin mismatch

The live site-scoped deploy record for the designated immutable origin `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` returned these identity fields. [Origin deploy receipt][origin]

```json
{"id":"6b0c1f0ebd18819b88c1e767","review_id":92,"commit_ref":"af1070f8b969960141b0183fce98e1b403f8b9b2","context":"deploy-preview","state":"ready","published_at":null}
```

S13-4 carried the issue in these words: “Scheduling Release Engineering owns reconciling and recording the approved immutable origin and matching marker once the actual PR #160 candidate publishes.” That owner and clearing action stand. [Next13 closing][prior] · [Next12 consolidation][next12]

## Preview publishable key and direct database route

The preview Supabase project's publishable key is the build-environment variable `RVA_R12_PREVIEW_PUBLISHABLE_KEY` for Netlify Deploy Previews. The LOCAL candidate source grep of `netlify.toml` returned `8:  command = "node scripts/build-scheduling-preview.cjs"`. The grep of `scripts/staging/config.cjs` matched `supabaseKey:env.RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The live deploy receipt has no variable-binding field. The Next14 team connector's by-name match returned `No env var found matching key` for `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The Next14 site connector list returned `isError: true`; the current site build binding therefore remains unverified at the provider. S14-1's source record carries S12-4's earlier name-only readings `{"listed":38,"matches":[]}` at the project and `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY` at the team. The separate Codex runtime binding was `ready` by name. [Candidate Netlify config][config] · [Candidate staging config][staging] · [Next12 binding evidence][checks]

The item stays diagnosed-and-owned by David, action-board item 11. DT delivered the steps December 1, 2026. The bundle's exact packaged action is:

> 1. Open the revitalizedacademy project in Netlify.
> 2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
> 3. Rebuild the PR #160 deploy preview.
> 4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

S14-2 used the following direct HOSTED PREVIEW route probe:

```sh
curl --silent --show-error --max-time 20 --output /dev/null --write-out 'HTTP %{http_code}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co/
```

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000
```

The Managed Cloud Environment admin separately owns restoring the approved direct route and verifying an origin response. Hosted acceptance stands at 0/24, 0/18 carried, with all 24 steps unrun. [S14-2 gate record][gate]

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[comparison]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/18dcd66181b7578791d6327e08201fec1a2afe77
[checks]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b81c280fa64e6932738a8cada5670229aff64a6f/docs/engineering/scheduling-next12/s12-4-merge-readiness.md
[prior]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f8ccf5545077a04f5b53d57be7de91efa1827eda/docs/engineering/scheduling-next13/s13-4-merge-readiness.md
[next12]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/dedf5a59adb74759035ddb5ecf2eeb65ad9313b9/docs/engineering/scheduling-next12/s12-6-consolidation.md
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[historical]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55
[origin]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393204/job/142486620484
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393299/job/142486621126
[config]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/netlify.toml
[staging]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/scripts/staging/config.cjs
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6a24cb23e48450ffc5272ba4f975b7767acf6989/docs/engineering/scheduling-next14/s14-2-gate.md
