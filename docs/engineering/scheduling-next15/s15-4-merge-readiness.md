# S15-4 · MODE L · PR #160 merge readiness and preview publication

**MODE L: NOT PRODUCTION READY**. The exact candidate has no published Deploy Preview. Hosted scheduling acceptance stands at **0/18 carried and 0/24 total**, with all 24 steps unrun.

| Item | Required evidence surface | Actual evidence surface |
| --- | --- | --- |
| Draft, live refs, mergeability and Actions status | GitHub | Live PR metadata, branch and comparison refs, and exact-candidate Actions records |
| Merge comparison and standing suites | LOCAL | Local comparison and the original five suite results at the same commit and tree |
| Preview publication, historical failure and origin identity | Netlify provider | Site-scoped deploy records |
| Candidate marker and direct Supabase availability | HOSTED PREVIEW | Marker fetch gated by exact-candidate publication. The direct Supabase route probe reached the CONNECT gate. |
| Build environment binding | Netlify provider and LOCAL | The provider receipt exposes no binding state. The tracked candidate config names the required variable. |

## PR #160 against current main

GitHub PR metadata returned the following fields. [Draft PR #160][pr]

```json
{"state":"open","draft":true,"merged":false,"mergeable":true,"base":"main","base_sha":"79debed92925b920f9052d9c522a796bbf929223","head":"codex/rva-r12-6","head_sha":"93be693f7890cf553fb70293ca43dcef34361ead","merge_commit_sha":"18dcd66181b7578791d6327e08201fec1a2afe77"}
```

`git ls-remote origin refs/heads/main refs/pull/160/head refs/pull/160/merge` returned the live target, candidate and GitHub comparison refs.

```text
1c685b61afc511e24e4e410a9ade2608c8790c0c	refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead	refs/pull/160/head
18dcd66181b7578791d6327e08201fec1a2afe77	refs/pull/160/merge
```

The connector's `base_sha` equals the local common ancestor from `git merge-base 1c685b61afc511e24e4e410a9ade2608c8790c0c 93be693f7890cf553fb70293ca43dcef34361ead`, which returned `79debed92925b920f9052d9c522a796bbf929223`. The fetched GitHub comparison commit resolves the actual target and candidate used in the mergeability check. `git show -s --format='%H %P %T' refs/remotes/origin/pr-160-sn15-4-comparison` returned the following comparison commit, live main parent, candidate parent and comparison tree. [GitHub comparison commit][comparison]

```text
18dcd66181b7578791d6327e08201fec1a2afe77 1c685b61afc511e24e4e410a9ade2608c8790c0c 93be693f7890cf553fb70293ca43dcef34361ead fb2fc22e7fbe12ed4470ef09f8993f87c0a0a84f
```

`git merge-tree --write-tree 1c685b61afc511e24e4e410a9ade2608c8790c0c 93be693f7890cf553fb70293ca43dcef34361ead` exited `0` with tree `fb2fc22e7fbe12ed4470ef09f8993f87c0a0a84f`. `git diff --exit-code 93be693f7890cf553fb70293ca43dcef34361ead 18dcd66181b7578791d6327e08201fec1a2afe77 -- . ':!docs'` exited `0` with empty output. The candidate is conflict-free against current main. [Draft PR #160][pr]

## Standing suites on the unchanged candidate

`git show -s --format='%H %T' HEAD` returned `93be693f7890cf553fb70293ca43dcef34361ead 453c3099beaba796ef7c94e0b80878cb7a4ad490`. Next14 carried the original Next12 LOCAL runs at this candidate. On December 1, 2026, Next15 independently ran the five standing suites from the same clean candidate. Every command exited `0`. [Next14 record][next14] · [Original Next12 execution][next12]

The database and rollback ran in separate disposable containers with loopback bindings `127.0.0.1:25441` and `127.0.0.1:25442`, using `pgvector/pgvector@sha256:feb68f4f15446397d8cac7f4fe48fe4586de83160d1fc48b46283312d1a33966`. Both version probes returned `17.10 (Debian 17.10-1.pgdg12+1)|0.8.2`. A local `psql` wrapper used the corresponding container client and read-only fixture mount. The dependency install `npm ci --ignore-scripts` reported `added 53 packages in 3s`.

| Suite | Executed command | Quoted output |
| --- | --- | --- |
| Database | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25441 TZ=America/Chicago npm run test:backend` | `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 148868.47434`, `Restored live baseline + forward migrations into an empty local database.` |
| Focused frontend | `TZ=America/Chicago npm run test:scheduling` | `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 211726.163595` |
| Edge | `npx --yes --package=deno@2.9.6 deno test --allow-env --frozen --config supabase/functions/deno.json tests/edge/` | `running 16 tests from ./tests/edge/production_client_lifecycle_test.ts`, `running 24 tests from ./tests/edge/vitality_resume_test.ts`, `ok \| 40 passed \| 0 failed (202ms)`. Ignored cases `0`. |
| Assessment | `node --test tests/assessment-person.cjs` | `ℹ tests 20`, `ℹ pass 20`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 222794.646689` |
| Rollback | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25442 RVA_TEST_FILE=round12-scheduling-rules.test.cjs RVA_TEST_SCHEDULING_ROLLBACK=1 TZ=America/Chicago npm run test:backend` | `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 36549.258952`, `✔ rollback in a populated local database archives Round 12 records and restores legacy configuration (119.952199ms)` |

The live exact-head `github_fetch_commit_workflow_runs` call returned these fields. The job-step readback returned `"status":"completed","conclusion":"success"` for the scheduling and backend suites, build, JavaScript and Deno checks, and the assessment pathway check. [Regression job][regression] · [Assessment job][assessment]

```json
{"workflow_runs":[{"id":46602393299,"name":"Assessment regression checks","status":"completed","conclusion":"success"},{"id":46602393204,"name":"Backend and public regression gate","status":"completed","conclusion":"success"}]}
```

The candidate satisfies the conflict-free and standing-suite criteria. S15-6 owns putting the consolidated Next15 proof state on the draft PR and verifying the readback to fulfill the remaining merge-ready criterion. The preview publication remains independently gated. [Draft PR #160][pr]

## Preview publication

The exact-candidate GitHub combined status returned this Netlify context. [Draft PR #160][pr]

```json
{"statuses":[{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}]}
```

S15-2's live site-scoped Netlify provider readback returned these exact-candidate fields. [Exact candidate deploy][deploy]

```json
{"id":"6b0e7d6e8dbb5c8f46eb8ffa","build_id":"6b0e7d6e8dbb5c8f46eb8ff8","review_id":160,"branch":"codex/rva-r12-6","commit_ref":"93be693f7890cf553fb70293ca43dcef34361ead","context":"deploy-preview","state":"error","published_at":null,"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2"}
```

Publication closes as **unpublished at the exact candidate head**. The `/scheduling-build.json` fetch awaits publication. The build receipt gives the failed stage and exit code. The Netlify project maintainer owns the build-transcript record gap for the failed command and first exception in build `6b0e7d6e8dbb5c8f46eb8ff8`. [Exact candidate deploy][deploy]

The S15-1 predecessor record carries the same stage-level closing for older candidate `dfc7290`. A fresh site-scoped provider readback corroborated it. The Netlify project maintainer owns the failed command and first exception in build `6b0de8fe8b8f006bc8804f53`. [Historical deploy][historical] · [Next14 record][next14]

```json
{"id":"6b0de8fe8b8f006bc8804f55","build_id":"6b0de8fe8b8f006bc8804f53","review_id":160,"commit_ref":"dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c","context":"deploy-preview","state":"error","published_at":null,"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2"}
```

The site-scoped provider record for the designated immutable origin `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` returned these identity fields. [Origin deploy receipt][origin]

```json
{"id":"6b0c1f0ebd18819b88c1e767","review_id":92,"commit_ref":"af1070f8b969960141b0183fce98e1b403f8b9b2","context":"deploy-preview","state":"ready","published_at":null}
```

The predecessor closing carries the owner and clearing action in this form. “Scheduling Release Engineering owns reconciling and recording the approved immutable origin and matching marker once the actual PR #160 candidate publishes.” [Next14 record][next14]

S15-2's direct HOSTED PREVIEW route probe of `https://ferlxtisjxdvkjkgkqiy.supabase.co/` exited `56` with the following output. The Managed Cloud Environment admin owns restoring the approved direct route and verifying an origin response.

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000 CONNECT 403
```

## David's action-board item 11

The preview Supabase project's publishable key is the Deploy Previews build variable `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The tracked candidate build command is `command = "node scripts/build-scheduling-preview.cjs"` under `[context.deploy-preview]`. The staging config reads `supabaseKey:env.RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The live deploy receipt exposes no build binding state. Next14's team name-only check returned `No env var found matching key` for this name and its project read returned `isError: true`. David's item 11 remains **diagnosed-and-owned**, with the steps DT delivered on December 1, 2026. [Candidate build config][config] · [Candidate staging config][staging] · [Next14 record][next14]

> 1. Open the revitalizedacademy project in Netlify.
> 2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
> 3. Rebuild the PR #160 deploy preview.
> 4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[comparison]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/18dcd66181b7578791d6327e08201fec1a2afe77
[next12]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b81c280fa64e6932738a8cada5670229aff64a6f/docs/engineering/scheduling-next12/s12-4-merge-readiness.md
[next14]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/41754e5ce737f9d46e5cd2ea9f367bfdc7e81ad1/docs/engineering/scheduling-next14/s14-4-merge-readiness.md
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393204/job/142486620484
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393299/job/142486621126
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[historical]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55
[origin]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767
[config]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/netlify.toml
[staging]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/scripts/staging/config.cjs
