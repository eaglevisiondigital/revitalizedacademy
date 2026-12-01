# S10-4 — MODE A — PR #160 and preview publication

## Evidence surfaces

| Item | Required surface |
| --- | --- |
| Draft, head, status checks and provider mergeability | GitHub |
| Conflict test of the pinned head against current main and standing regression suite | Local, with GitHub Actions independently identified |
| Runtime key presence and guarded-build controls | Local |
| Preview build key binding, build result and candidate publication | Netlify provider and hosted preview |
| Production release baseline identifier and lock | Netlify production deploy metadata |

## GitHub opening state and conflict check

The GitHub connector returned the following for PR #160. A separate `git ls-remote origin refs/heads/main refs/pull/160/head refs/pull/160/merge` established the live default branch and the stored comparison ref.

```text
state: open
draft: true
merged: false
mergeable: true
head: codex/rva-r12-6
head_sha: 629210135fc51db2b51797ad941467c0ddf90326
base: main
base_sha in PR metadata: 79debed92925b920f9052d9c522a796bbf929223
merge_commit_sha: ccb3a7ac4ae98be46759e8b9c503a548d5d6eba4

1c685b61afc511e24e4e410a9ade2608c8790c0c	refs/heads/main
629210135fc51db2b51797ad941467c0ddf90326	refs/pull/160/head
ccb3a7ac4ae98be46759e8b9c503a548d5d6eba4	refs/pull/160/merge
```

The stored GitHub merge ref had parents `79debed92925b920f9052d9c522a796bbf929223 629210135fc51db2b51797ad941467c0ddf90326` and tree `1e69162ae56b8213e742f61b8d4a8dea1528b051`, identical to the opening candidate tree. Local `git merge-tree --write-tree 1c685b61afc511e24e4e410a9ade2608c8790c0c 629210135fc51db2b51797ad941467c0ddf90326` exited 0 and returned `124137ab5c50df8189646ed2e40e4e9404886927`. A comparison against that tree with `git diff --quiet HEAD 124137ab5c50df8189646ed2e40e4e9404886927 -- . ':!docs'` exited 0. The actual current-base difference was confined to documentation. [Draft PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [Opening candidate](https://github.com/eaglevisiondigital/revitalizedacademy/commit/629210135fc51db2b51797ad941467c0ddf90326)

## Preview publishable key and failed publication

The enforced Cloud readback returned `{"environment_variable":"RVA_R12_PREVIEW_PUBLISHABLE_KEY","optional":false,"state":"ready"}`. A by-name shell check returned `RVA_R12_PREVIEW_PUBLISHABLE_KEY: present`. David's Codex environment entry and Publish action is satisfied. The guarded preview build read the binding without printing the value. With the same local PR #160 inputs, the invocation of `scripts/build-scheduling-preview.cjs` first removed the binding from its environment for the negative control and then used the existing binding for the positive control. Both used a private temporary output directory that was removed after the run.

```text
without runtime binding: Missing RVA configuration: supabaseKey
with runtime binding: { files: 251, projectRef: 'ferlxtisjxdvkjkgkqiy' }
{"head":"629210135fc51db2b51797ad941467c0ddf90326","projectRef":"ferlxtisjxdvkjkgkqiy"}
```

The Netlify site and inherited team binding are separate. Exact-name filtered provider reads returned:

```text
Site (revitalizedacademy): {"listed":38,"matches":[]}
Team: No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY
```

The preview script expects the Supabase preview project's publishable key in `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. Netlify `[context.deploy-preview]` calls `node scripts/build-scheduling-preview.cjs` before publishing `preview-dist`. The provider's Deploy Preview Builds context must supply that key. The authenticated Cloud shell held the key by name and had no Netlify CLI credential binding or readable CLI config. The Netlify connector's site variable writer requires the literal value as a tool input. David or the authorized Netlify project admin owns the scoped provider binding.

1. In Netlify, open **Projects → revitalizedacademy → Project configuration → Environment variables**.
2. In Supabase, open **PREVIEW** project `ferlxtisjxdvkjkgkqiy` → **Project Settings → API Keys** and use that project's enabled **Publishable key**. Keep the value within the provider dashboards.
3. Add `RVA_R12_PREVIEW_PUBLISHABLE_KEY` on the Netlify site with the **Builds** scope and a value only for **Deploy Previews** (`deploy-preview`). Save the variable.
4. Return only the by-name readback showing the variable, **Deploy Previews**, and **Builds**.
5. Rebuild PR #160 with the changed input and return a successful exact-head Netlify deploy record plus the HTTP response and `/scheduling-build.json` for that published deployment. Match the head and preview project before S10-2 uses the surface.

[Netlify project environment](https://app.netlify.com/projects/revitalizedacademy/configuration/env) · [S9-4 carried key package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5508c8690fb8114a862539a620037462fcd41704/docs/engineering/scheduling-next9/s9-4-merge-readiness.md)

Authenticated Netlify deployment reads returned these records. All three had `context: deploy-preview`, `review_id: 160` and `branch: codex/rva-r12-6`. GitHub's opening status read also returned `netlify/revitalizedacademy/deploy-preview: failure` for exact head `6292101`.

```text
commit_ref: 629210135fc51db2b51797ad941467c0ddf90326
id: 6b0e1351a188bf3730108d1c
build_id: 6b0e1351a188bf3730108d1a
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

commit_ref: dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c
id: 6b0de8fe8b8f006bc8804f55
build_id: 6b0de8fe8b8f006bc8804f53
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
summary: {"status":"unavailable","messages":[]}
```

Opening and older publication are **diagnosed and owned** by the Netlify project maintainer. The provider output proves each unpublished state. Local paired controls diagnose the missing provider binding. The exact failed command and first exception from the provider build transcripts remain a record gap for the Netlify maintainer, who can open the three build IDs above in the provider dashboard. The changed-input rebuild and receipt in steps 3–5 close preview publication. [Opening deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e1351a188bf3730108d1c) · [Next6 deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0df2c967179585fa087737) · [Next5 deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55)

S10-2's [gate record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3749c8ee33ee297a5f273d051a21929f8112a2c5/docs/engineering/scheduling-next10/s10-2-hosted-gate.md) quotes the full enforced list and every probe. The corrected historical Netlify probes returned `HTTP/2 200` and `HTTP/2 500` respectively after `HTTP/1.1 200 OK` CONNECT. The preview Supabase probe returned `HTTP/1.1 403 Forbidden` and `curl: (56) CONNECT tunnel failed, response 403`. A separate `GET /scheduling-build.json` at the first corrected host using `curl -sS --connect-timeout 8 --max-time 15` returned `http=404 connect=200 exit=0`. The marker parser reported `No valid scheduling build marker in the response`. Hosted booking acceptance is blocked pending exact-head publication, with the preview Supabase transport independently blocked.

## Production baseline readback

Netlify project metadata returned the current deploy as `{"state":"current","currentDeploy":{"id":"6b08f18e7db6bef5873e5d1e","state":"ready"}}`. The deploy metadata returned `context: production`, `branch: main`, `published_at: 2026-11-27T03:02:06.229Z` (November 26 at 21:02:06.229 CST) and `locked: true`. [Current locked deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e)

## Opening candidate regression rerun

Executed in a clean worktree pinned to `629210135fc51db2b51797ad941467c0ddf90326`. The database used a dedicated loopback instance of the GitHub workflow image `pgvector/pgvector:0.8.2-pg17` and `psql 17.10`. Node was `v24.22.3`, Deno `2.9.6`. All execution was local.

| Check | Command | Quoted output |
| --- | --- | --- |
| Database | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25404 npm run test:backend` | `ℹ tests 280`, `ℹ pass 280`, `ℹ fail 0`, `ℹ skipped 0` |
| Focused frontend | `npm run test:scheduling` | `ℹ tests 123`, `ℹ pass 123`, `ℹ fail 0`, `ℹ skipped 0` |
| Edge tests | `deno test --allow-env --frozen --config supabase/functions/deno.json tests/edge/` | `ok \| 40 passed \| 0 failed (430ms)`, no ignored cases |
| Assessment | `node --test tests/assessment-person.cjs` | `ℹ tests 20`, `ℹ pass 20`, `ℹ fail 0`, `ℹ skipped 0` |
| Rollback | `RVA_TEST_FILE=round12-scheduling-rules.test.cjs RVA_TEST_SCHEDULING_ROLLBACK=1 npm run test:backend` against the same loopback instance | `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, `ℹ skipped 0` |
| Offline static build | `npm run build:production-vitality` | `{"files":402,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd"}` |
| Tracked JS syntax | `git ls-files -z -- 'portal/*.js' 'scripts/*.cjs' 'scripts/staging/*.cjs' 'js/*.js' \| xargs -0 -n 1 node --check` | `tracked JavaScript syntax checks exit 0` |

The local all-functions type check, `deno check --frozen --cached-only --config supabase/functions/deno.json supabase/functions/*/index.ts`, exited 1 while resolving the JSR manifest. A separate default-route diagnostic, `curl -sSI --max-time 12 https://jsr.io/@supabase/functions-js/meta.json`, returned `curl: (56) CONNECT tunnel failed, response 403` and `HTTP/1.1 403 Forbidden`. The required package was absent from the local Deno cache. The candidate's GitHub workflow is the authorized runner for this check. At the opening exact candidate GitHub returned assessment run `46544701717` and backend regression run `46544701707`, both `status: completed` and `conclusion: success`. Regression job `142292234191` returned `status: completed` and `conclusion: success` for `Run npx --yes --package=deno@2.9.6 deno check --frozen --config supabase/functions/deno.json supabase/functions/*/index.ts`. [Regression run](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46544701707) · [Assessment run](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46544701717)

## D10-A interim check and fixture repair

Testing interim D10-A-only commit `708b6a3ba7e1c82f614f32c610d3cb1386580ed0` with the same local commands returned `ℹ pass 279`, `ℹ fail 1`, `ℹ skipped 0` for the database, with 123/0/0 focused frontend, 40/0/0 Edge, 20/0/0 assessment, and 14/0/0 rollback. The failed database case was `founder scheduling screen persists synthetic setup with the actual scheduling RPCs` at `tests/backend/round12-founder-ui.test.cjs:177`. Its expected conflict list was `/Jordan SQL Fixture/` and the actual list was `''`.

Installing the ruled 45-minute timeout made request slots visible in the draft preview. The fixture selected `preview.slots[0]`, which could now be outside open hours. The fix selects the Justyn fixture's first `booking_mode === 'instant'` slot and requires the booking to return `status === 'scheduled'` before the edit. The focused confirmation, `RVA_TEST_FILE=round12-founder-ui.test.cjs npm run test:backend` on that interim checkout with only the fixed fixture, returned `The warning named Jordan SQL Fixture. Confirmation saved the availability change while preserving the booked time and status.` and `ℹ pass 1`, `ℹ fail 0`, `ℹ skipped 0`. The repaired fixture rides the successor code. [Interim D10-A commit](https://github.com/eaglevisiondigital/revitalizedacademy/commit/708b6a3ba7e1c82f614f32c610d3cb1386580ed0)

## Successor preflight

The S10-5 code-only successor at `93be693f7890cf553fb70293ca43dcef34361ead` contains the 45-minute production configuration, the per-window scheduling controls, the default 15-minute Meet and Greet for the unchanged historical seed, and the repaired founder fixture. The GitHub S10-5 branch returned that code commit before its evidence commit. `git merge-base --is-ancestor 629210135fc51db2b51797ad941467c0ddf90326 93be693f7890cf553fb70293ca43dcef34361ead` and `git diff --check 629210135fc51db2b51797ad941467c0ddf90326 93be693f7890cf553fb70293ca43dcef34361ead` both exited 0. `git merge-tree --write-tree 1c685b61afc511e24e4e410a9ade2608c8790c0c 93be693f7890cf553fb70293ca43dcef34361ead` exited 0 and returned tree `fb2fc22e7fbe12ed4470ef09f8993f87c0a0a84f`. [Successor code](https://github.com/eaglevisiondigital/revitalizedacademy/commit/93be693f7890cf553fb70293ca43dcef34361ead)

The same paired **local** guard controls ran from the successor's clean code checkout. Its private output directory was removed.

```text
without runtime binding: Missing RVA configuration: supabaseKey
with runtime binding: { files: 251, projectRef: 'ferlxtisjxdvkjkgkqiy' }
{"head":"93be693f7890cf553fb70293ca43dcef34361ead","projectRef":"ferlxtisjxdvkjkgkqiy"}
```

The existing PR branch advanced via a normal fast-forward, `git push origin HEAD:refs/heads/codex/rva-r12-6`. GitHub accepted `6292101..93be693  HEAD -> codex/rva-r12-6`. Provider readback returned draft, open, unmerged and mergeable. Independent GitHub ref readback and fetched merge-tree parents provide the current comparison even while the PR connector's `base_sha` field still shows the original base.

```text
93be693f7890cf553fb70293ca43dcef34361ead  refs/heads/codex/rva-r12-6
93be693f7890cf553fb70293ca43dcef34361ead  refs/pull/160/head
18dcd66181b7578791d6327e08201fec1a2afe77  refs/pull/160/merge
1c685b61afc511e24e4e410a9ade2608c8790c0c  refs/heads/main

18dcd66181b7578791d6327e08201fec1a2afe77 parents:
1c685b61afc511e24e4e410a9ade2608c8790c0c 93be693f7890cf553fb70293ca43dcef34361ead
tree: fb2fc22e7fbe12ed4470ef09f8993f87c0a0a84f
```

GitHub returned `netlify/revitalizedacademy/deploy-preview: failure` on the successor. Netlify enqueued a preview when the PR branch advanced, despite the commit-level `[skip netlify]` marker. No manual retry was triggered. Exact successor Netlify provider readback:

```text
commit_ref: 93be693f7890cf553fb70293ca43dcef34361ead
id: 6b0e7d6e8dbb5c8f46eb8ffa
build_id: 6b0e7d6e8dbb5c8f46eb8ff8
context: deploy-preview
review_id: 160
branch: codex/rva-r12-6
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
summary: {"status":"unavailable","messages":[]}
```

The changed-input Netlify binding and exact-head preview receipt remain diagnosed and owned, with the staged action above. The detailed failed command and first exception for successor build `6b0e7d6e8dbb5c8f46eb8ff8` remain with the Netlify project maintainer. After the preview build, Netlify project metadata still returned production deploy `6b08f18e7db6bef5873e5d1e` as `state: current` with the deploy `state: ready`. [Exact-head Netlify record](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa)

## Successor regression rerun

The local suite used the same isolated loopback database image and pinned runner versions. All checks in this table ran in the clean code checkout at `93be693f7890cf553fb70293ca43dcef34361ead`. A comparison against the GitHub comparison tree with `git diff --quiet HEAD 18dcd66181b7578791d6327e08201fec1a2afe77 -- . ':!docs'` exited 0.

| Check | Command | Quoted output |
| --- | --- | --- |
| Database | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25404 npm run test:backend` | `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0` |
| Focused frontend | `npm run test:scheduling` | `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0` |
| Edge tests | `deno test --allow-env --frozen --cached-only --config supabase/functions/deno.json tests/edge/` | `ok \| 40 passed \| 0 failed (298ms)`, no ignored cases |
| Assessment | `node --test tests/assessment-person.cjs` | `ℹ tests 20`, `ℹ pass 20`, `ℹ fail 0`, `ℹ skipped 0` |
| Rollback | `RVA_TEST_FILE=round12-scheduling-rules.test.cjs RVA_TEST_SCHEDULING_ROLLBACK=1 npm run test:backend` against the same loopback instance | `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, `ℹ skipped 0` |
| Offline static build | `npm run build:production-vitality` | `{"files":402,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd"}` |
| Tracked JS syntax | `git ls-files -z -- 'portal/*.js' 'scripts/*.cjs' 'scripts/staging/*.cjs' 'js/*.js' \| xargs -0 -n 1 node --check` | exit `0` |

The database rerun includes both per-window policy cases, and its founder-round-trip case returned success with the repaired fixture. Two additional database cases and one additional frontend case account for the increases from the opening suite. The rollback rehearsal retained 14 cases and expanded the populated restoration case for the new migration set.

GitHub Actions closed the exact successor checks. Provider readback for head `93be693f7890cf553fb70293ca43dcef34361ead` returned:

```text
46602393204 Backend and public regression gate: status: completed, conclusion: success
46602393299 Assessment regression checks: status: completed, conclusion: success
142486620484 Run npm run test:scheduling: status: completed, conclusion: success
142486620484 Run npm run test:backend: status: completed, conclusion: success
142486620484 Run npm run build:production-vitality: status: completed, conclusion: success
142486620484 Run git ls-files -z -- 'portal/*.js' 'scripts/*.cjs' 'scripts/staging/*.cjs' 'js/*.js' | xargs -0 -n 1 node --check: status: completed, conclusion: success
142486620484 Run npx --yes --package=deno@2.9.6 deno check --frozen --config supabase/functions/deno.json supabase/functions/*/index.ts: status: completed, conclusion: success
142486620484 Run npx --yes --package=deno@2.9.6 deno test --allow-env --frozen --config supabase/functions/deno.json tests/edge/: status: completed, conclusion: success
142486621126 Verify lead capture, all sections, and conditional pathways: status: completed, conclusion: success
```

[Exact successor regression job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393204/job/142486620484) · [Exact successor assessment job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393299/job/142486621126)

**S10-4 closing, MODE A.** GitHub verified the draft successor as conflict-free against live main and its required code checks passed. The Netlify Deploy Preview check failed. Preview publication remains diagnosed and owned by the Netlify project maintainer, with the preview-only Builds binding and exact-head publication receipt outstanding. S10-6 records that proof state on the draft PR. The handoff leaves the merge readiness gate open on preview publication.
