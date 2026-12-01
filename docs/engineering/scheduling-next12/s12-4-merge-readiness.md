# S12-4 · MODE L · PR #160 and preview publication

MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder.

## Evidence surfaces

| Item | Required surface | Actual surface |
| --- | --- | --- |
| Draft, exact head, current base, conflicts and check status | GitHub | GitHub PR and check records, live PR and branch refs |
| Tree comparison and five candidate suites | LOCAL | Clean candidate tree, local runners and two isolated loopback databases |
| Exact-head publication and build binding | Netlify provider | PR-linked deploy and project and team binding metadata |
| Candidate receipt | HOSTED PREVIEW | Exact-head publication is required before reading `/scheduling-build.json` |
| Preview database route | HOSTED PREVIEW | Direct gate probe from the executing environment |

## GitHub candidate

`github_get_pr_info` returned `state: open`, `draft: true`, `merged: false`, `mergeable: true`, `head_sha: 93be693f7890cf553fb70293ca43dcef34361ead` and `merge_commit_sha: 18dcd66181b7578791d6327e08201fec1a2afe77`. `git ls-remote origin refs/heads/main refs/heads/codex/rva-r12-6 refs/pull/160/head refs/pull/160/merge` returned:

```text
93be693f7890cf553fb70293ca43dcef34361ead	refs/heads/codex/rva-r12-6
1c685b61afc511e24e4e410a9ade2608c8790c0c	refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead	refs/pull/160/head
18dcd66181b7578791d6327e08201fec1a2afe77	refs/pull/160/merge
```

The connector's `base_sha: 79debed92925b920f9052d9c522a796bbf929223` differs from live `main`. The fetched GitHub comparison ref resolves the base used in the mergeability check. Its commit, parents and tree from `git show -s --format='%H %P %T' 18dcd66181b7578791d6327e08201fec1a2afe77` were:

```text
18dcd66181b7578791d6327e08201fec1a2afe77 1c685b61afc511e24e4e410a9ade2608c8790c0c 93be693f7890cf553fb70293ca43dcef34361ead fb2fc22e7fbe12ed4470ef09f8993f87c0a0a84f
```

`git merge-tree --write-tree 1c685b61afc511e24e4e410a9ade2608c8790c0c 93be693f7890cf553fb70293ca43dcef34361ead` exited `0` and returned the same tree, `fb2fc22e7fbe12ed4470ef09f8993f87c0a0a84f`. `git diff --exit-code 93be693f7890cf553fb70293ca43dcef34361ead 18dcd66181b7578791d6327e08201fec1a2afe77 -- . ':!docs'` exited `0` with no output. The local operation computed a comparison tree. [Draft PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160)

## Publication and David’s action-board item 11

`github_get_commit_combined_status` associated the exact candidate with this deploy:

```json
{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}
```

The site-scoped Netlify call for `6b0e7d6e8dbb5c8f46eb8ffa` returned these publication fields:

```json
{"id":"6b0e7d6e8dbb5c8f46eb8ffa","build_id":"6b0e7d6e8dbb5c8f46eb8ff8","review_id":160,"branch":"codex/rva-r12-6","commit_ref":"93be693f7890cf553fb70293ca43dcef34361ead","context":"deploy-preview","state":"error","published_at":null,"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2","updated_at":"2026-12-01T07:55:38.871Z","summary":{"status":"unavailable","messages":[]}}
```

The live candidate is unpublished. The conditional build receipt read awaits publication on the tested head. S12-2's provider metadata also ties designated historical origin deploy `6b0c1f0ebd18819b88c1e767` to review `92`. Release Engineering owns recording the published, source-bound deploy and reconciling the designated host with that receipt. [Exact-head deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa)

The fresh site-level filter returned `{"listed":38,"matches":[]}`. The round's team-level lookup returned `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The separate Codex runtime shows the by-name binding `ready`. The provider deploy receipt contains the build stage and exit number. The exact failed command and first exception are a build-transcript record gap held by the Netlify project maintainer for build `6b0e7d6e8dbb5c8f46eb8ff8`. The candidate's `netlify.toml` reads `command = "node scripts/build-scheduling-preview.cjs"` in `[context.deploy-preview]`. The preview branch of `scripts/staging/config.cjs` reads `supabaseKey:env.RVA_R12_PREVIEW_PUBLISHABLE_KEY` for that build. [Project environment](https://app.netlify.com/projects/revitalizedacademy/configuration/env) · [Candidate build config](https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/netlify.toml)

The Netlify build binding for the preview Supabase project's publishable key closes diagnosed-and-owned by David, action-board item 11, with steps delivered December 1, 2026. The packaged action is:

> 1. Open the revitalizedacademy project in Netlify.
> 2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
> 3. Rebuild the PR #160 deploy preview.
> 4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

The scoped historical read corroborates Next11's `dfc7290` closure. It returned the following. The Netlify project maintainer owns the exact failed command and first exception in build `6b0de8fe8b8f006bc8804f53`. [Historical deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55) · [Next11 evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/17231f25cea7e8d79014310e5307c743c25a0e32/docs/engineering/scheduling-next11/s11-4-merge-readiness.md)

```json
{"id":"6b0de8fe8b8f006bc8804f55","build_id":"6b0de8fe8b8f006bc8804f53","review_id":160,"commit_ref":"dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c","context":"deploy-preview","state":"error","published_at":null,"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2"}
```

S12-2's separate direct probe of `https://ferlxtisjxdvkjkgkqiy.supabase.co` exited `56` and recorded:

```text
curl: (56) CONNECT tunnel failed, response 403
http_code=000
http_connect=403
```

The Managed Cloud Environment administrator owns restoring the direct preview database route. Hosting and database gates leave scheduling acceptance at 0/24, with all 24 hosted steps unrun.

## Exact-candidate suites

`git status --porcelain=v1` was empty before testing. `git show -s --format='%H %T' HEAD` returned `93be693f7890cf553fb70293ca43dcef34361ead 453c3099beaba796ef7c94e0b80878cb7a4ad490`. Node was `v24.22.3`. `npm ci --ignore-scripts` exited `0` and reported `added 53 packages in 1s`. The Deno runner reported `deno 2.9.6 (stable, release, x86_64-unknown-linux-gnu)`.

Both database runs used the CI image `pgvector/pgvector:0.8.2-pg17` with digest `sha256:feb68f4f15446397d8cac7f4fe48fe4586de83160d1fc48b46283312d1a33966`. The query for the PostgreSQL server version and available vector extension returned `17.10 (Debian 17.10-1.pgdg12+1)|0.8.2`. The container client reported `psql (PostgreSQL) 17.10 (Debian 17.10-1.pgdg12+1)`. A private `psql` wrapper selected the matching disposable database container and ran its client on the same read-only copy of the runner's fixture directory. The backend and rollback suites each used separate local fixture directories, separate PostgreSQL processes, synthetic loopback database authentication and `TZ=America/Chicago`.

All five commands exited `0`. The commands below ran in the candidate worktree.

| Suite | Surface | Command | Quoted output |
| --- | --- | --- | --- |
| Database | LOCAL | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25441 TZ=America/Chicago npm run test:backend` | `Restored live baseline + forward migrations into an empty local database.` `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 165039.231381` |
| Focused frontend | LOCAL | `TZ=America/Chicago npm run test:scheduling` | `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 219709.060292` |
| Edge | LOCAL | `deno test --allow-env --frozen --cached-only --config supabase/functions/deno.json tests/edge/` | `ok \| 40 passed \| 0 failed (561ms)`. Skipped or ignored cases: 0. |
| Assessment | LOCAL | `node --test tests/assessment-person.cjs` | `ℹ tests 20`, `ℹ pass 20`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 227688.349147` |
| Rollback | LOCAL | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25442 RVA_TEST_FILE=round12-scheduling-rules.test.cjs RVA_TEST_SCHEDULING_ROLLBACK=1 TZ=America/Chicago npm run test:backend` | `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 61094.280576`. `✔ rollback in a populated local database archives Round 12 records and restores legacy configuration`. |

## GitHub Actions and merge-readiness closure

`github_fetch_commit_workflow_runs` returned `46602393204 Backend and public regression gate: completed, success` and `46602393299 Assessment regression checks: completed, success`. `github_fetch_workflow_job_steps` returned these exact-head named steps, each `status: completed` and `conclusion: success`:

- Job `142486620484` — `Run npm run test:scheduling`, `Run npm run test:backend`, `Run npm run build:production-vitality`, tracked JavaScript syntax check, frozen Deno type check and frozen Deno Edge tests. [Regression job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393204/job/142486620484)
- Job `142486621126` — `Verify lead capture, all sections, and conditional pathways`. [Assessment job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393299/job/142486621126)

The local tracked JavaScript syntax check `git ls-files -z -- 'portal/*.js' 'scripts/*.cjs' 'scripts/staging/*.cjs' 'js/*.js' | xargs -0 -n 1 node --check` exited `0` with empty output.

The exact draft candidate is conflict-free against current `main` and the five standing checks passed. S12-6 owns posting the Mode L proof state to the draft description, the final requirement for the bundle's merge-readiness record. GitHub's separate Netlify status remains `failure`, and the exact-head deploy remains unpublished. The Netlify build binding, direct preview database route, and hosted proof remain open under the owners named above.
