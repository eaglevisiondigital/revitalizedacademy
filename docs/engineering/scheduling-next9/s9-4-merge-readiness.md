# S9-4 · PR #160 merge readiness · MODE B

## Opening GitHub state

GitHub reported zero merge conflicts on PR #160. The two commits in the GitHub merge ref were the reported base and head. Both trees were identical, and `git diff --exit-code HEAD refs/scheduling-next9/s9-4-pr160-merge` exited `0`. [Draft PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [Candidate](https://github.com/eaglevisiondigital/revitalizedacademy/commit/629210135fc51db2b51797ad941467c0ddf90326)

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
netlify/revitalizedacademy/deploy-preview: failure
```

## Preview publishable key · diagnosed and owned

S8-4 carried the following diagnosis and clearing action. The source and package below stand on read-back. The site and team scopes have no current by-name record. The key is an environment and account configuration issue. [S8-4 key closing](https://github.com/eaglevisiondigital/revitalizedacademy/blob/4fafcc4286c7f6cb9e4c74eba3b3ac68f2ed059f/docs/engineering/scheduling-next8/s8-4-merge-readiness.md#preview-publishable-key--diagnosed-and-owned) · [Netlify site environment variables](https://app.netlify.com/projects/revitalizedacademy/configuration/env)

```text
Site environment variables: {"listed":38,"matches":[]}
Team environment variable: No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY
```
> The exact site is `revitalizedacademy` (`ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06`), PR #160 Netlify **Deploy Preview** context with the **Builds** scope. The build declares `command = "node scripts/build-scheduling-preview.cjs"` under `[context.deploy-preview]`. Its configuration explicitly passes `supabaseKey:env.RVA_R12_PREVIEW_PUBLISHABLE_KEY` to browser configuration for `https://ferlxtisjxdvkjkgkqiy.supabase.co`, with `paymentMode:'synthetic'`. The resolver allows the publishable client value class or an anon JWT matching the configured project and errors with `Missing RVA configuration: supabaseKey` when the binding is missing. The preview script calls that resolver before writing the artifact and emits the client configuration for browser use. Supply the enabled publishable client key belonging to the preview project itself.

> **Owner and clearing action.** The holder of Netlify admin access to `revitalizedacademy` supplies the approved preview-project publishable client key with the following steps. Publication is separately verified using the same change.
>
> 1. In Netlify, open **Projects → revitalizedacademy → Project configuration → Environment variables**.
> 2. In Supabase, open project `ferlxtisjxdvkjkgkqiy` → **Project Settings → API Keys** and use that project's enabled **Publishable key**. Keep the value within the provider dashboards.
> 3. Add `RVA_R12_PREVIEW_PUBLISHABLE_KEY` on the Netlify site with the **Builds** scope and a value only for **Deploy Previews** (`deploy-preview`). Save the variable.
> 4. Return only the by-name read-back showing `RVA_R12_PREVIEW_PUBLISHABLE_KEY`, **Deploy Previews**, and **Builds**.
>
> To close publication after that change, trigger a new Deploy Preview build of PR #160 and return the successful provider deployment record for the current candidate SHA, plus `/scheduling-build.json` showing that SHA and preview project `ferlxtisjxdvkjkgkqiy`.


## Deploy Preview publication

Netlify's authenticated provider records independently returned the following. Each deploy is for `name: revitalizedacademy`, `context: deploy-preview`, `review_id: 160`, and `branch: codex/rva-r12-6`. GitHub reported `netlify/revitalizedacademy/deploy-preview: failure` for the opening head. [Current exact-head deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e1351a188bf3730108d1c) · [Next7 deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dfe2ccfb85dae436c440e) · [Next6 deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0df2c967179585fa087737) · [Older deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55)

```text
commit_ref: 629210135fc51db2b51797ad941467c0ddf90326
id: 6b0e1351a188bf3730108d1c
build_id: 6b0e1351a188bf3730108d1a
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
summary: {"status":"unavailable","messages":[]}

commit_ref: 8755969591c92029a16731f534ec76ed5a2ab50b
id: 6b0dfe2ccfb85dae436c440e
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2

commit_ref: c4cf9e2de0fdebdf7c96e09adf4dec761b48697a
id: 6b0df2c967179585fa087737
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2

commit_ref: dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c
id: 6b0de8fe8b8f006bc8804f55
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
```

The opening candidate's `git diff --exit-code dfc7290 HEAD -- netlify.toml scripts/build-scheduling-preview.cjs scripts/staging/config.cjs js/environment.js` exited `0`. S8-4's older failure closing stands verbatim. [S8-4 carried failure](https://github.com/eaglevisiondigital/revitalizedacademy/blob/4fafcc4286c7f6cb9e4c74eba3b3ac68f2ed059f/docs/engineering/scheduling-next8/s8-4-merge-readiness.md#opening-and-carried-deploy-preview-failures)

> **Diagnosed and owned.** The Netlify project maintainer opens the failed deploy's build log, captures the exact failed command and exception, and supplies the approved publishable client input for the preview Supabase project under `RVA_R12_PREVIEW_PUBLISHABLE_KEY` in the site's Deploy Preview Builds context. The maintainer rebuilds PR #160 with that changed input and returns the successful provider publication and `/scheduling-build.json` for the candidate SHA and preview project. The guarded preview build requires this scoped provider configuration.


The exact failed command and first detailed exception for build `6b0e1351a188bf3730108d1a` remain a named record gap with the Netlify project maintainer. The provider summary shows the stage and exit code. Unpublished status and the confirmed missing configuration are evidenced separately from S9-2's restricted network result. Publication remains diagnosed and owned under the standing key clearing action.

## Exact-candidate check evidence

The prior run applies to the opening candidate. Both PR-triggered GitHub Actions workflows returned `status: completed` and `conclusion: success`. On reread, the regression job's `npm run test:scheduling`, `npm run test:backend`, offline static build, tracked JavaScript syntax check, frozen all-functions Edge type check, and frozen Edge test steps each returned `conclusion: success`. GitHub confirmed the assessment workflow success independently. [Regression job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46544701707/job/142292234191) · [Assessment job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46544701717/job/142292234342)

```text
HEAD is now at ccb3a7a Merge 629210135fc51db2b51797ad941467c0ddf90326 into 79debed92925b920f9052d9c522a796bbf929223
Focused frontend
ℹ tests 123
ℹ pass 123
ℹ fail 0
ℹ skipped 0
Database
ℹ tests 280
ℹ pass 280
ℹ fail 0
ℹ skipped 0
Edge
ok | 40 passed | 0 failed (103ms)
Assessment
# tests 20
# pass 20
# fail 0
# skipped 0
```

| Suite | R12 | Next4 | Next5 | Next6 | Next7 | Next8 | Reconciliation |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Database | 266 | 274 | 277 | 277 | 279 | 280 | Next4 added eight pinned D10 cases. Next5 added three host provisioning, meeting lengths, and explicit coach approval cases. Next6 changed the standalone client. Next7 added two authority/provisioning cases. Next8 added the synthetic closer-tier roster case. |
| Frontend | 540 pass, 27 skipped | 118 | 119 | 120 | 121 | 123 | R12 ran `node --test tests/*.cjs`. Later rounds used the 12-file `npm run test:scheduling` selector in `package.json`. Next5 added an editable-template case, Next6 a standalone host booker control case, Next7 a restricted workspace approval and booker control case, and Next8 two request-outcome link cases. |
| Edge | Separate type-check residual | 40 | 40 | 40 | 40 | 40 | Frozen Edge test selector retained its count. Exact-candidate frozen all-functions type check also passed. |
| Assessment | Separate workflow | 20 | 20 | 20 | 20 | 20 | The independent test selector and count stayed the same. |
| Rollback | Separate local control | 12 | 13 | 13 carried | 14 | 14 | Next5 added an active booker policy guard. Next6 reused byte-identical inputs. Next7 added an existing host assignment preservation case. Next8 extended one populated case to restore the prior notification URL function. |

The latest carried rollback output is `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, and `ℹ skipped 0`. The regression job also passed the two carried R12 local controls. [R12 acceptance](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796/docs/engineering/scheduling-round12/acceptance-record.md) · [Prior suite reconciliation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/4fafcc4286c7f6cb9e4c74eba3b3ac68f2ed059f/docs/engineering/scheduling-next8/s8-4-merge-readiness.md#suite-reconciliation-at-opening) · [Prior closing exact-head checks and rollback](https://github.com/eaglevisiondigital/revitalizedacademy/blob/4fafcc4286c7f6cb9e4c74eba3b3ac68f2ed059f/docs/engineering/scheduling-next8/s8-4-merge-readiness.md#closing-exact-head-checks)
