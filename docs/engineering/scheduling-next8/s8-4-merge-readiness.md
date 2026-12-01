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
