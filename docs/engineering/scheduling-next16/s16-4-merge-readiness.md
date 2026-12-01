# S16-4 · MODE L · PR #160 merge readiness and preview publication

**MODE L: NOT PRODUCTION READY**. The exact-candidate preview is unpublished. Hosted scheduling acceptance stands at **0/18 carried and 0/24 total**, with all 24 steps unrun.

| Item | Required evidence surface | Actual evidence surface |
| --- | --- | --- |
| Live candidate, target, conflict state and branch protection | GitHub | PR and branch metadata, remote refs and the GitHub comparison commit |
| Standing checks and rollback rehearsal | LOCAL and GitHub Actions | Next15's local execution on the unchanged candidate. Current Actions metadata and decoded logs for the same candidate and comparison. |
| Round proof state in the draft description | GitHub | S16-6 owns the Next16 description update and readback. The opening readback showed the Next15 proof section. |
| Preview publication, origin identity and failure record | Netlify provider and HOSTED PREVIEW | S16-2's opening deploy metadata and deployment listing. The matching build marker awaits publication. Next15's provider records establish the historical failure and origin mismatch. |
| Preview build key and database route | LOCAL, Netlify provider and HOSTED PREVIEW | Exact-candidate tracked build configuration, S16-2's provider receipt and direct route probe, and the predecessor binding record |

## PR #160 against current main

`GET /repos/eaglevisiondigital/revitalizedacademy/pulls/160` via the GitHub connector returned these fields. [Draft PR #160][pr]

```json
{"state":"open","draft":true,"merged":false,"mergeable":true,"mergeable_state":"unstable","base":{"ref":"main","sha":"79debed92925b920f9052d9c522a796bbf929223"},"head":{"ref":"codex/rva-r12-6","sha":"93be693f7890cf553fb70293ca43dcef34361ead"},"merge_commit_sha":"18dcd66181b7578791d6327e08201fec1a2afe77"}
```

`git ls-remote origin refs/heads/main refs/heads/codex/rva-r12-6 refs/pull/160/head refs/pull/160/merge` returned the live branch and comparison refs. [GitHub comparison commit][comparison]

```text
93be693f7890cf553fb70293ca43dcef34361ead	refs/heads/codex/rva-r12-6
1c685b61afc511e24e4e410a9ade2608c8790c0c	refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead	refs/pull/160/head
18dcd66181b7578791d6327e08201fec1a2afe77	refs/pull/160/merge
```

`git show -s --format='%H %P %T' refs/remotes/origin/pr160-merge` returned the GitHub comparison SHA, both parents in order and the tree. `git merge-base refs/remotes/origin/main HEAD` returned `79debed92925b920f9052d9c522a796bbf929223`, the common ancestor shown as `base.sha` in the PR response. PR #160 is conflict-free against live `main` at `1c685b61afc511e24e4e410a9ade2608c8790c0c`. [GitHub comparison commit][comparison]

```text
18dcd66181b7578791d6327e08201fec1a2afe77 1c685b61afc511e24e4e410a9ade2608c8790c0c 93be693f7890cf553fb70293ca43dcef34361ead fb2fc22e7fbe12ed4470ef09f8993f87c0a0a84f
```

`GET /repos/eaglevisiondigital/revitalizedacademy/branches/main` exposed the branch-protection fields below. `GET /repos/eaglevisiondigital/revitalizedacademy/rulesets?includes_parents=true` returned `[]`. The dedicated `GET /repos/eaglevisiondigital/revitalizedacademy/branches/main/protection/required_status_checks` returned `403` and `Resource not accessible by integration`. The detailed administrative readback remains unavailable to this connection. [Branch metadata][branch] · [Rulesets][rulesets]

```json
{"name":"main","sha":"1c685b61afc511e24e4e410a9ade2608c8790c0c","protected":false,"protection":{"enabled":false,"required_status_checks":{"enforcement_level":"off","contexts":[],"checks":[]}}}
```

## Standing suites on the unchanged candidate

`git show -s --format='%H %T' HEAD` returned `93be693f7890cf553fb70293ca43dcef34361ead 453c3099beaba796ef7c94e0b80878cb7a4ad490`. Next15 captured the exact same SHA and tree for its five local runs. These are carried executions, each with exit `0`. [Next15 commands and output][next15]

| Suite | Next15 command | Quoted LOCAL output | Pass / fail / skip |
| --- | --- | --- | --- |
| Database | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25441 TZ=America/Chicago npm run test:backend` | `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 148868.47434`, `Restored live baseline + forward migrations into an empty local database.` | 282 / 0 / 0 |
| Scheduling frontend | `TZ=America/Chicago npm run test:scheduling` | `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 211726.163595` | 124 / 0 / 0 |
| Edge | `npx --yes --package=deno@2.9.6 deno test --allow-env --frozen --config supabase/functions/deno.json tests/edge/` | `running 16 tests from ./tests/edge/production_client_lifecycle_test.ts`, `running 24 tests from ./tests/edge/vitality_resume_test.ts`, `ok \| 40 passed \| 0 failed (202ms)` | 40 / 0 / 0 |
| Assessment | `node --test tests/assessment-person.cjs` | `ℹ tests 20`, `ℹ pass 20`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 222794.646689` | 20 / 0 / 0 |
| Rollback | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25442 RVA_TEST_FILE=round12-scheduling-rules.test.cjs RVA_TEST_SCHEDULING_ROLLBACK=1 TZ=America/Chicago npm run test:backend` | `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 36549.258952`, `✔ rollback in a populated local database archives Round 12 records and restores legacy configuration (119.952199ms)` | 14 / 0 / 0 |

`github_fetch_commit_workflow_runs` on `93be693f7890cf553fb70293ca43dcef34361ead` returned these runs. Both `github_fetch_workflow_job_logs` readbacks reported `18dcd66181b7578791d6327e08201fec1a2afe77` after `git log -1 --format=%H`. Next15's comparison captured `git diff --exit-code 93be693f7890cf553fb70293ca43dcef34361ead 18dcd66181b7578791d6327e08201fec1a2afe77 -- . ':!docs'` at exit `0` with empty output. The checkout, scheduling, backend, build, JavaScript, Deno and assessment job steps all returned `"status":"completed","conclusion":"success"`. [Regression job][regression] · [Assessment job][assessment] · [Next15 comparison][next15]

```json
{"workflow_runs":[{"id":46602393299,"name":"Assessment regression checks","status":"completed","conclusion":"success"},{"id":46602393204,"name":"Backend and public regression gate","status":"completed","conclusion":"success"}]}
```

| GitHub Actions execution | Command | Quoted log output |
| --- | --- | --- |
| Regression job `142486620484` | `npm run test:scheduling` | `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0` |
| Regression job `142486620484` | `npm run test:backend` | `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0` |
| Regression job `142486620484` | `npx --yes --package=deno@2.9.6 deno test --allow-env --frozen --config supabase/functions/deno.json tests/edge/` | `ok \| 40 passed \| 0 failed (134ms)` |
| Assessment job `142486621126` | `NODE_PATH="$RUNNER_TEMP/assessment-tests/node_modules" node --test tests/assessment-person.cjs` | `# tests 20`, `# pass 20`, `# fail 0`, `# skipped 0` |

The conflict-free and green standing-suite criteria are verified. S16-6's Next16 proof section and draft description readback complete the bundle's merge-ready criteria. GitHub currently reports `mergeable_state: unstable` and a failing Netlify preview status. [Draft PR #160][pr]

## Preview publication and origin mismatch

`github_get_commit_combined_status` on the exact candidate returned the following context. [Exact deploy][deploy]

```json
{"statuses":[{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}]}
```

S16-2's opening Netlify deploy readback gives these exact-candidate fields. Its deployment listing reported `deployUrl: null` and `hasActiveDeploys: false`. The provider response exposes no variable-binding field. Publication closes as **unpublished at the exact candidate head**, and the `/scheduling-build.json` fetch awaits publication. The Netlify project maintainer owns obtaining the failed command and first exception in the build transcript for `6b0e7d6e8dbb5c8f46eb8ff8`. [S16-2 gate record][gate] · [Exact deploy][deploy]

```json
{"id":"6b0e7d6e8dbb5c8f46eb8ffa","build_id":"6b0e7d6e8dbb5c8f46eb8ff8","review_id":160,"branch":"codex/rva-r12-6","commit_ref":"93be693f7890cf553fb70293ca43dcef34361ead","context":"deploy-preview","state":"error","published_at":null,"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2"}
```

The historical `dfc7290` closing is carried from the site-scoped provider receipt quoted by S15-4. The Netlify project maintainer owns the build-transcript gap for the failed command and first exception in `6b0de8fe8b8f006bc8804f53`. [Next15 closing][next15] · [Historical deploy][historical]

```json
{"id":"6b0de8fe8b8f006bc8804f55","build_id":"6b0de8fe8b8f006bc8804f53","review_id":160,"commit_ref":"dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c","context":"deploy-preview","state":"error","published_at":null,"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2"}
```

Next15 recorded this provider identity for the designated immutable origin `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`. Its closing stands as quoted. “Scheduling Release Engineering owns reconciling and recording the approved immutable origin and matching marker once the actual PR #160 candidate publishes.” [Next15 origin closing][next15] · [Origin deploy receipt][origin]

```json
{"id":"6b0c1f0ebd18819b88c1e767","review_id":92,"commit_ref":"af1070f8b969960141b0183fce98e1b403f8b9b2","context":"deploy-preview","state":"ready","published_at":null}
```

S16-2's direct HOSTED PREVIEW probe of `https://ferlxtisjxdvkjkgkqiy.supabase.co/` exited `56` with this output. The Managed Cloud Environment admin owns restoring the approved direct route and verifying an origin response. [S16-2 gate record][gate]

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000 CONNECT 403
```

## David's action-board item 11

The exact-candidate tracked configuration names the preview Supabase project's publishable key as `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. `rg -n 'context.deploy-preview|build-scheduling-preview|RVA_R12_PREVIEW_PUBLISHABLE_KEY' netlify.toml scripts/staging/config.cjs scripts/build-scheduling-preview.cjs` returned the following relevant fields. Next15 carried Next14's team name-only lookup, `No env var found matching key`, and project lookup, `isError: true`. The opening deploy response leaves its binding state unverified. David's action-board item 11 remains **diagnosed-and-owned** in the packaged form below. [Candidate Netlify config][config] · [Candidate staging config][staging] · [Next15 binding record][next15]

```text
netlify.toml:7:[context.deploy-preview]
netlify.toml:8:  command = "node scripts/build-scheduling-preview.cjs"
scripts/staging/config.cjs:39:   supabaseKey:env.RVA_R12_PREVIEW_PUBLISHABLE_KEY, appOrigin:preview, paymentMode:'synthetic', fallbackOrigins:schedulingDeployOrigins(env)});
```

> 1. Open the revitalizedacademy project in Netlify.
> 2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
> 3. Rebuild the PR #160 deploy preview.
> 4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[comparison]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/18dcd66181b7578791d6327e08201fec1a2afe77
[branch]: https://api.github.com/repos/eaglevisiondigital/revitalizedacademy/branches/main
[rulesets]: https://api.github.com/repos/eaglevisiondigital/revitalizedacademy/rulesets?includes_parents=true
[next15]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/28952da7c0bcec3f3e222aeddb64f4c30bcc305a/docs/engineering/scheduling-next15/s15-4-merge-readiness.md
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393204/job/142486620484
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393299/job/142486621126
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6667c6ea516cb7df0d7855b636ec05a8f25682c2/docs/engineering/scheduling-next16/s16-2-gate.md
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[historical]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55
[origin]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767
[config]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/netlify.toml
[staging]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/scripts/staging/config.cjs
