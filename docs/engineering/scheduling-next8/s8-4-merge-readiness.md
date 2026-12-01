# S8-4 · PR #160 merge readiness · MODE B

## Opening GitHub state

GitHub confirmed that PR #160 is an open draft with zero merge conflicts. The GitHub merge ref has the expected two parents and the same tree as the candidate. `git diff --exit-code 8755969 refs/scheduling-next8/s8-4-pr160-merge` exited `0`. [Draft PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [Opening candidate](https://github.com/eaglevisiondigital/revitalizedacademy/commit/8755969591c92029a16731f534ec76ed5a2ab50b)

```text
state: open
draft: true
merged: false
mergeable: true
base: main
base_sha: 79debed92925b920f9052d9c522a796bbf929223
head: codex/rva-r12-6
head_sha: 8755969591c92029a16731f534ec76ed5a2ab50b
merge_commit_sha: 6f0efc0ffac2f6178d22602c9ac8f717f5370303
head and merge tree: 8ccaa12995e8debe1b8fa9f1df5161ef06953980
```

GitHub's two PR-triggered Actions workflows returned `status: completed`, `conclusion: success`. The separate exact-head commit status returned `netlify/revitalizedacademy/deploy-preview: failure`. The re-read job logs returned the following on the synthetic merge ref. [Regression job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46531341051/job/142245751651) · [Assessment job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46531340954/job/142245751574) · [Deploy Preview failure](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dfe2ccfb85dae436c440e)

```text
HEAD is now at 6f0efc0 Merge 8755969591c92029a16731f534ec76ed5a2ab50b into 79debed92925b920f9052d9c522a796bbf929223
Focused frontend
ℹ tests 121
ℹ pass 121
ℹ fail 0
ℹ skipped 0
Database
ℹ tests 279
ℹ pass 279
ℹ fail 0
ℹ skipped 0
Edge
ok | 40 passed | 0 failed (86ms)
Assessment
# tests 20
# pass 20
# fail 0
# skipped 0
```

## Preview publishable key · diagnosed and owned

S7-4 established the value class and site as follows. [S7-4 key closing](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3b3f0ad78f58e20ce4acef40f3f041b9d3c2e54f/docs/engineering/scheduling-next7/s7-4-merge-readiness.md#preview-publishable-key--diagnosed-and-owned)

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

## Opening and carried Deploy Preview failures

Netlify independently returned the following provider fields for PR #160. Each deploy is on `revitalizedacademy`, `context: deploy-preview`, `review_id: 160`, and `branch: codex/rva-r12-6`. The detailed failed command and first exception remain a named record gap with the Netlify project maintainer for the build IDs below. The scoped missing binding is a confirmed Netlify configuration issue. The provider summary establishes the failure stage and exit code. [Older deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55) · [Next6 deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0df2c967179585fa087737) · [Next7 and opening deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dfe2ccfb85dae436c440e)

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

## Suite reconciliation at opening

| Suite | R12 | Next4 | Next5 | Next6 | Next7 and Next8 opening | Source of change |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Database | 266 pass, 0 fail | 274 pass | 277 pass | 277 pass | 279 pass | Next4 added eight pinned D10 cases. Next5 added provisioned hosts, meeting lengths, and explicit coach approval. Next6 changed the standalone client and test. Next7 added two database cases covering narrow Health Advocate host provisioning and the manager authority boundary. |
| Frontend | 540 pass, 0 fail, 27 skipped | 118 pass | 119 pass | 120 pass | 121 pass | R12 used `node --test tests/*.cjs`. Later rounds used the 12-file `npm run test:scheduling` suite. Next5 added the editable-template case. Next6 added the standalone host booker control case. Next7 added the host-only restricted workspace approval and booker control case. |
| Edge tests | Historical all-functions type check issue | 40 pass | 40 pass | 40 pass | 40 pass | The frozen suite retained the same selector and count. The all-functions frozen type check was green on the exact match to the opening candidate tree. |
| Assessment | Separate workflow | 20 pass | 20 pass | 20 pass | 20 pass | The separate assessment suite retained the same count. |
| Rollback rehearsal | Separate local control | 12 pass | 13 pass | 13 pass carried | 14 pass carried | Next5 added the guard for active booker policy. Next6 retained byte-identical inputs. Next7 added the guard that its corrective rollback preserves existing scheduling-only host assignments. |

The Next7 rollback rehearsal was a separate local result, `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, and `ℹ skipped 0`. The exact opening Actions outputs were re-read. The round made no identical repeat to obtain another result on that head. [R12 acceptance](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796/docs/engineering/scheduling-round12/acceptance-record.md) · [S7-4 suite reconciliation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3b3f0ad78f58e20ce4acef40f3f041b9d3c2e54f/docs/engineering/scheduling-next7/s7-4-merge-readiness.md#closing-exact-head-checks) · [S7-5 rollback proof](https://github.com/eaglevisiondigital/revitalizedacademy/blob/2895a50fa5bcc72443a42bba2e70fe5bef4b4def/docs/engineering/scheduling-next7/s7-5-d10-booking-policy.md)

## Closing candidate and Deploy Preview

PR #160 advanced by fast-forward to S8-5's declined and expired request return-link fix. `main` remained at the opening revision. GitHub's merge ref has the exact candidate and main as parents. The candidate and merge trees matched, and `git diff --exit-code refs/scheduling-next8/s8-4-closing-candidate refs/scheduling-next8/s8-4-pr160-closing-merge` exited `0`. [Candidate change](https://github.com/eaglevisiondigital/revitalizedacademy/compare/8755969591c92029a16731f534ec76ed5a2ab50b...629210135fc51db2b51797ad941467c0ddf90326) · [Draft PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160)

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

The changed candidate triggered an automatic Deploy Preview through the standing PR integration. `git diff --exit-code 8755969 6292101 -- netlify.toml scripts/build-scheduling-preview.cjs scripts/staging/config.cjs js/environment.js` exited `0`. Netlify's site-scoped API returned the following. The GitHub exact-head commit status returned `netlify/revitalizedacademy/deploy-preview: failure`. [Closing deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e1351a188bf3730108d1c)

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

## Closing exact-head checks

GitHub ran both PR workflows automatically on the changed candidate. Both jobs checked out `ccb3a7a`. The regression workflow's focused frontend, database, offline static build, tracked JavaScript syntax, frozen all-functions Edge type check, and frozen Edge tests all returned `conclusion: success`. The standalone assessment workflow returned the same conclusion. [Regression job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46544701707/job/142292234191) · [Assessment job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46544701717/job/142292234342)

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

The same focused frontend selector added two request-outcome link cases, moving from 121 to 123. The same database selector added the synthetic closer-tier roster case, moving from 279 to 280. Edge and assessment held at 40 and 20. The populated local rollback case gained a step to restore the prior notification URL function, leaving the separate rollback count at `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, and `ℹ skipped 0`. The frozen Edge type check and both carried R12 behavior checks passed on the closing GitHub candidate. A supplemental Cloud-local Edge run hit the standing JSR manifest access gap with `JSR package manifest for '@supabase/functions-js' failed to load. Import 'https://jsr.io/@supabase/functions-js/meta.json' failed.` The Codex networking administrator owns that local access gap. [Changed test files](https://github.com/eaglevisiondigital/revitalizedacademy/commit/629210135fc51db2b51797ad941467c0ddf90326) · [S8-5 local test and rollback output](https://github.com/eaglevisiondigital/revitalizedacademy/blob/cf327e19f84986bc40129f59e029bd3dffe01444/docs/engineering/scheduling-next8/s8-5-d10-booking-policy.md) · [Exact-head regression](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46544701707/job/142292234191)

## Verified PR description

The new Round 8 section follows the original introduction and precedes the unchanged Round 7 and earlier sections. An independent GitHub read returned an exact full-body match, `updated_at: 2026-12-01T00:26:16Z`, `state: open`, `draft: true`, `merged: false`, `mergeable: true`, head `629210135fc51db2b51797ad941467c0ddf90326`, base `79debed92925b920f9052d9c522a796bbf929223`, and synthetic merge `ccb3a7ac4ae98be46759e8b9c503a548d5d6eba4`. A separate exact-head re-read confirmed the Netlify status `failure`. [Verified draft description](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160)

```markdown
### Scheduling Next Round 8 proof · MODE B

- **Hosted scheduling proof remains open at 0/18.** The two corrected Netlify allowlist targets and the preview Supabase host each returned `HTTP/1.1 403 Forbidden` and `curl: (56) CONNECT tunnel failed, response 403`. David owns the Codex allowlist Publish action. Hosted booking and D10 policy verification are pending. [Probe](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0110f26af6fc4e962df7b355dd322eca2d85a9f5/docs/engineering/scheduling-next8/s8-2-hosted-probe.md) · [One-pass verification and exact Publish action](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c6acbdcc141775add328e18b30c49d52d14d46d4/docs/engineering/scheduling-next8/s8-2-one-pass-hosted-verification.md)
- **Preview migration proof remains open.** The holder of working access to preview Supabase project `ferlxtisjxdvkjkgkqiy` owns the apply receipts, ledger and index read-back, and double-booking controls. The R12-2 and R12-5 migration owners hold the approved concurrent index SQL and rollback source gap. The Round 8 request outcome link migration and rollback are packaged, with managed preview acceptance pending. [Receipt and ordered SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-preview-migration-receipt.md)
- **D10 local proof advanced.** Candidate `629210135fc51db2b51797ad941467c0ddf90326` returns bookers with declined or expired requests to the original host's open blocks for the same purpose when eligibility still holds. Native app enrollment, approved provider dispatch and device delivery, the authorized closer roster and access-tier mappings, and managed preview expiry scheduler firing remain open. David and Justyn own the production expiry setting of 30, 45, or 60 minutes. [Policy evidence and completeness table](https://github.com/eaglevisiondigital/revitalizedacademy/blob/cf327e19f84986bc40129f59e029bd3dffe01444/docs/engineering/scheduling-next8/s8-5-d10-booking-policy.md#closing-policy-completeness-table)
- **Source reconciliation and changed-candidate Actions.** GitHub reports `mergeable: true` with zero conflicts against current `main`. Both PR-triggered Actions workflows returned `conclusion: success`. The exact merge-ref logs report 280 database, 123 focused frontend, 40 Edge, and 20 assessment passes, each with zero failures. The frozen all-functions Edge type check and both carried Round 12 local controls passed. The separate rollback rehearsal passed 14 cases locally. [Regression job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46544701707/job/142292234191) · [Assessment job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46544701717/job/142292234342)
- **Merge-ready acceptance remains open on preview publication.** Exact-head Netlify deploy `6b0e1351a188bf3730108d1c` returned `state: error`, `published_at: null`, and `Failed during stage 'building site': Build script returned non-zero exit code: 2`. The site and shared lookup still show the required `RVA_R12_PREVIEW_PUBLISHABLE_KEY` absent. The holder of Netlify admin access to `revitalizedacademy` owns the Deploy Preview Builds binding and exact-head publication receipt. The detailed first exception remains a record gap with the Netlify project maintainer. [Key package and merge readiness](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/rva-sn8-4/docs/engineering/scheduling-next8/s8-4-merge-readiness.md) · [Exact-head deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e1351a188bf3730108d1c)
- **Round 7 source record.** GitHub branch and release records were established. The direct prior task page returned HTTP 403, leaving its exact timing, agent count, and verbatim final reply as named gaps. [Round 7 establishment](https://github.com/eaglevisiondigital/revitalizedacademy/blob/2d8150dd4cfc24596050816067aab6e7198c43e0/docs/engineering/scheduling-next8/s8-1-establishment.md)
```
