# S11-4 · MODE L · PR #160 and preview publication

## Evidence surfaces

| Item | Required surface | Actual surface |
| --- | --- | --- |
| Draft status, candidate head, current base, mergeability and CI | GitHub | GitHub PR metadata, live refs, Actions jobs |
| Candidate tree comparison, test suites and rollback rehearsal | LOCAL | Clean exact-head checkout and isolated loopback databases |
| Preview deploy state and build variable presence | Netlify provider | Exact PR status, deploy metadata, site and team name readbacks |
| Matching `/scheduling-build.json` | HOSTED PREVIEW | Blocked by unpublished deploy |

## GitHub candidate

`github_get_pr_info` returned `state: open`, `draft: true`, `merged: false`, `mergeable: true`, `head: codex/rva-r12-6`, `head_sha: 93be693f7890cf553fb70293ca43dcef34361ead` and `merge_commit_sha: 18dcd66181b7578791d6327e08201fec1a2afe77`. `git ls-remote origin refs/heads/main refs/heads/codex/rva-r12-6 refs/pull/160/head refs/pull/160/merge` returned:

```text
93be693f7890cf553fb70293ca43dcef34361ead  refs/heads/codex/rva-r12-6
1c685b61afc511e24e4e410a9ade2608c8790c0c  refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead  refs/pull/160/head
18dcd66181b7578791d6327e08201fec1a2afe77  refs/pull/160/merge
```

The connector's `base_sha` was `79debed92925b920f9052d9c522a796bbf929223`. The live comparison ref reconciles the discrepancy. `git show -s --format='%H %P %T' 18dcd66181b7578791d6327e08201fec1a2afe77` returned:

```text
18dcd66181b7578791d6327e08201fec1a2afe77 1c685b61afc511e24e4e410a9ade2608c8790c0c 93be693f7890cf553fb70293ca43dcef34361ead fb2fc22e7fbe12ed4470ef09f8993f87c0a0a84f
```

`git merge-tree --write-tree 1c685b61afc511e24e4e410a9ade2608c8790c0c 93be693f7890cf553fb70293ca43dcef34361ead` returned `fb2fc22e7fbe12ed4470ef09f8993f87c0a0a84f`, exit `0`. `git diff --exit-code 93be693f7890cf553fb70293ca43dcef34361ead 18dcd66181b7578791d6327e08201fec1a2afe77 -- . ':!docs'` returned no diff, exit `0`. This was an in-memory tree comparison. [Draft PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160)

## Exact-head preview and David's action-board item 11

MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder.

`netlify_deploy_get_deploy` for the deploy referenced by the exact-head GitHub status returned these fields:

```json
{"id":"6b0e7d6e8dbb5c8f46eb8ffa","build_id":"6b0e7d6e8dbb5c8f46eb8ff8","review_id":160,"branch":"codex/rva-r12-6","commit_ref":"93be693f7890cf553fb70293ca43dcef34361ead","context":"deploy-preview","state":"error","published_at":null,"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2"}
```

`github_get_commit_combined_status` returned `netlify/revitalizedacademy/deploy-preview` state `failure`, targeting the same deploy. The unpublished record leaves `/scheduling-build.json` unavailable at this head. S11-2's direct preview Supabase gate check returned `curl: (56) CONNECT tunnel failed, response 403` and `HTTP 000` for `ferlxtisjxdvkjkgkqiy.supabase.co`. Managed Cloud Environment administration owns restoring the exact preview database route. [Exact-head deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa)

The exact-name provider filter of `netlify_project_manage_env_vars` returned site `{"listed":38,"matches":[]}`. The exact-name provider call `netlify_team_get_team_env_vars` returned `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The Cloud environment's by-name runtime binding is `ready`. The deploy record provides the build-stage exit code, and the Netlify readbacks establish the absent preview binding. `netlify.toml` invokes `node scripts/build-scheduling-preview.cjs` under `[context.deploy-preview]`. `scripts/staging/config.cjs` reads `env.RVA_R12_PREVIEW_PUBLISHABLE_KEY` for that preview build. The build transcript's exact failed command and first exception remain with the Netlify project maintainer under build `6b0e7d6e8dbb5c8f46eb8ff8`. [Project environment](https://app.netlify.com/projects/revitalizedacademy/configuration/env)

The older `dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c` publication remains diagnosed and owned by the Netlify project maintainer. A fresh `netlify_deploy_get_deploy` returned `id: 6b0de8fe8b8f006bc8804f55`, `build_id: 6b0de8fe8b8f006bc8804f53`, `context: deploy-preview`, `review_id: 160`, `state: error`, `published_at: null`, `error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2`. Its exact failed command and first exception are likewise held in that build transcript. [Older deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55) · [S10-4 source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7b58101ecc8b0c343eb09ce3d3e5bc4049827e46/docs/engineering/scheduling-next10/s10-4-merge-readiness.md)

The preview Supabase project's publishable key binding and publication close diagnosed and owned by David, action-board item 11, steps delivered December 1. The packaged action from the bundle is:

> 1. Open the revitalizedacademy project in Netlify.
> 2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
> 3. Rebuild the PR #160 deploy preview.
> 4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

Parent consolidation's Netlify read independently returned baseline deploy `6b08f18e7db6bef5873e5d1e`, `state: ready`, `published_at: 2026-11-27T03:02:06.229Z` (November 26 at 21:02 CST), `locked: true`, `context: production`, `branch: main`. [Locked baseline](https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e)

## Exact-candidate test results

The fresh checkout identified `93be693f7890cf553fb70293ca43dcef34361ead 453c3099beaba796ef7c94e0b80878cb7a4ad490` with `git show -s --format='%H %T' HEAD`. The tracked candidate was clean at test time. `npm ci --ignore-scripts` added 53 packages under Node `v24.22.3`. The Edge runner was Deno `2.9.6`. The database services used the CI image `pgvector/pgvector:0.8.2-pg17`, image digest `sha256:feb68f4f15446397d8cac7f4fe48fe4586de83160d1fc48b46283312d1a33966`. Local database readback gave `PostgreSQL 17.10`, available vector extension `0.8.2`, and client `psql (PostgreSQL) 17.12`.

All five required checks exited `0`. Counts are pass, fail and skip respectively. The full database and rollback environments both used `RVA_TEST_PGHOST=127.0.0.1`, the synthetic loopback fixture authentication and `TZ=America/Chicago`.

| Check | Required and actual surface | Command | Quoted output |
| --- | --- | --- | --- |
| Database | LOCAL | `RVA_TEST_PGPORT=25411 npm run test:backend` | `Restored live baseline + forward migrations into an empty local database.` `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0` |
| Focused frontend | LOCAL | `TZ=America/Chicago npm run test:scheduling` | `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0` |
| Edge | LOCAL | `deno test --allow-env --frozen --cached-only --config supabase/functions/deno.json tests/edge/` | `ok \| 40 passed \| 0 failed (140ms)`, zero ignored cases |
| Assessment | LOCAL | `node --test tests/assessment-person.cjs` | `ℹ tests 20`, `ℹ pass 20`, `ℹ fail 0`, `ℹ skipped 0` |
| Rollback | LOCAL | `RVA_TEST_PGPORT=25414 RVA_TEST_FILE=round12-scheduling-rules.test.cjs RVA_TEST_SCHEDULING_ROLLBACK=1 npm run test:backend` | `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, `ℹ skipped 0`, and `✔ rollback in a populated local database archives Round 12 records and restores legacy configuration` |

The first rollback launch had shared the PostgreSQL instance with the full database restore. The pinned synthetic platform bootstrap has a check-then-create for the cluster-wide `authenticated` role. Concurrent bootstraps raced, and the rollback launch exited before tests with `ERROR: duplicate key value violates unique constraint "pg_authid_rolname_index"`, `DETAIL: Key (rolname)=(authenticated) already exists.` The test infrastructure issue was diagnosed and fixed by restoring the rollback fixture on a separate instance of the same pinned image. Its independent result is the 14/0/0 run above.

The supplemental frozen all-functions type check `deno check --frozen --config supabase/functions/deno.json supabase/functions/*/index.ts` exited `1` locally with `error: JSR package manifest for '@supabase/functions-js' failed to load. Import 'https://jsr.io/@supabase/functions-js/meta.json' failed.` The direct dependency diagnostic `curl -sSI --max-time 12 https://jsr.io/@supabase/functions-js/meta.json` exited `56` and returned `HTTP/1.1 403 Forbidden` and `curl: (56) CONNECT tunnel failed, response 403`. The local dependency access issue is diagnosed and owned by the managed environment, and the standing exact-head GitHub runner supplies the supplemental type-check evidence. The fresh local Edge test suite above used the cached dependencies it requires and passed.

The exact-head `github_fetch_commit_workflow_runs` and `github_fetch_workflow_job_steps` readbacks returned:

```text
46602393204 Backend and public regression gate: status=completed conclusion=success
142486620484 Run npm run test:scheduling: status=completed conclusion=success
142486620484 Run npm run test:backend: status=completed conclusion=success
142486620484 Run npm run build:production-vitality: status=completed conclusion=success
142486620484 Run git ls-files -z -- 'portal/*.js' 'scripts/*.cjs' 'scripts/staging/*.cjs' 'js/*.js' | xargs -0 -n 1 node --check: status=completed conclusion=success
142486620484 Run npx --yes --package=deno@2.9.6 deno check --frozen --config supabase/functions/deno.json supabase/functions/*/index.ts: status=completed conclusion=success
142486620484 Run npx --yes --package=deno@2.9.6 deno test --allow-env --frozen --config supabase/functions/deno.json tests/edge/: status=completed conclusion=success
46602393299 Assessment regression checks: status=completed conclusion=success
142486621126 Verify lead capture, all sections, and conditional pathways: status=completed conclusion=success
```

A fresh local tracked JavaScript syntax check with the same `git ls-files … | xargs` command exited `0`. [Regression job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393204/job/142486620484) · [Assessment job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393299/job/142486621126)

## Closing

**MODE L.** The exact draft candidate is conflict-free against current main, with green standing code checks and a clean rollback rehearsal. S11-6 owns stating the round's proof record on the draft PR to complete the bundle's merge-readiness record. The separate Netlify publication check is `failure`, so hosted scheduling acceptance remains at 0/24 and the production switch-over awaits its required evidence. The handoff branch contains only this evidence record.
