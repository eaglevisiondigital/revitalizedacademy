# S7-4 · PR #160 merge readiness · MODE B

## Opening state

GitHub's PR metadata and the remote refs reported the following. The synthetic merge has the two expected parents and the same tree as the candidate. `git diff --exit-code HEAD 96a88a120a5c3ee0125657848856547233189fd3` returned exit `0`. Conflict count was zero. [Draft PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [Opening head](https://github.com/eaglevisiondigital/revitalizedacademy/commit/c4cf9e2de0fdebdf7c96e09adf4dec761b48697a)

```text
state: open
draft: true
merged: false
base: main
base_sha: 79debed92925b920f9052d9c522a796bbf929223
head: codex/rva-r12-6
head_sha: c4cf9e2de0fdebdf7c96e09adf4dec761b48697a
mergeable: true
merge_commit_sha: 96a88a120a5c3ee0125657848856547233189fd3
head and merge tree: 75ce2f353bd9cce6d7e769a1972e29300427298e
```

GitHub's PR-triggered workflow metadata returned `status: completed` and `conclusion: success` for the regression and assessment jobs. The separate commit status returned `netlify/revitalizedacademy/deploy-preview: failure`. Re-reading the opening logs yielded the following at the synthetic merge ref. No unchanged check was rerun. [Regression job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46523220015/job/142217279269) · [Assessment job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46523219757/job/142217277846)

```text
HEAD is now at 96a88a1 Merge c4cf9e2de0fdebdf7c96e09adf4dec761b48697a into 79debed92925b920f9052d9c522a796bbf929223
Focused frontend
✔ an authorized host can manage their bookers in the restricted scheduling workspace (39.37384ms)
✔ a minimal purpose and default reminder follow database field constraints (250.085703ms)
ℹ tests 120
ℹ pass 120
ℹ fail 0
ℹ skipped 0
Database
✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1228.121214ms)
ℹ tests 277
ℹ pass 277
ℹ fail 0
ℹ skipped 0
Edge
ok | 40 passed | 0 failed (104ms)
Assessment
# tests 20
# pass 20
# fail 0
# skipped 0
```

## Preview publishable key · diagnosed and owned

The exact site is `revitalizedacademy` (`ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06`), PR #160 Netlify **Deploy Preview** context with the **Builds** scope. The build declares `command = "node scripts/build-scheduling-preview.cjs"` under `[context.deploy-preview]`. Its configuration explicitly passes `supabaseKey:env.RVA_R12_PREVIEW_PUBLISHABLE_KEY` to browser configuration for `https://ferlxtisjxdvkjkgkqiy.supabase.co`, with `paymentMode:'synthetic'`. The resolver allows the publishable client value class or an anon JWT matching the configured project and errors with `Missing RVA configuration: supabaseKey` when the binding is missing. The preview script calls that resolver before writing the artifact and emits the client configuration for browser use. Supply the enabled publishable client key belonging to the preview project itself. [Deploy command](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c4cf9e2de0fdebdf7c96e09adf4dec761b48697a/netlify.toml#L7-L12) · [Input binding](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c4cf9e2de0fdebdf7c96e09adf4dec761b48697a/scripts/staging/config.cjs#L34-L40) · [Key validation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c4cf9e2de0fdebdf7c96e09adf4dec761b48697a/js/environment.js#L12-L26) · [Artifact writer](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c4cf9e2de0fdebdf7c96e09adf4dec761b48697a/scripts/build-scheduling-preview.cjs#L17-L27)

The authenticated Netlify site listing returned 38 names and zero exact matches. The named team-scope lookup returned the quoted error below. S7-3's authenticated Supabase project discovery returned 12 accessible projects and no exact match for the preview ref. That left the available Netlify configuration route without a verifiable value from the preview project. The approved preview binding was neither available in the selected environment's configured secrets nor listed by Netlify. [Netlify site configuration](https://app.netlify.com/projects/revitalizedacademy/configuration/env) · [Preview project API Keys](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/settings/api-keys)

```text
Site environment variables: {"listed":38,"matches":[]}
Team environment variable: No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY
Supabase project discovery: {"projects_returned":12,"exact_preview_ref_present":false}
```

**Owner and clearing action.** The holder of Netlify admin access to `revitalizedacademy` supplies the approved preview-project publishable client key with the following steps. Publication is separately verified using the same change.

1. In Netlify, open **Projects → revitalizedacademy → Project configuration → Environment variables**.
2. In Supabase, open project `ferlxtisjxdvkjkgkqiy` → **Project Settings → API Keys** and use that project's enabled **Publishable key**. Keep the value within the provider dashboards.
3. Add `RVA_R12_PREVIEW_PUBLISHABLE_KEY` on the Netlify site with the **Builds** scope and a value only for **Deploy Previews** (`deploy-preview`). Save the variable.
4. Return only the by-name read-back showing `RVA_R12_PREVIEW_PUBLISHABLE_KEY`, **Deploy Previews**, and **Builds**. Trigger a new Deploy Preview build of PR #160 after the configuration change and return the successful provider deployment record for the current candidate SHA, plus `/scheduling-build.json` showing that SHA and preview project `ferlxtisjxdvkjkgkqiy`.

## Opening and older Deploy Preview failures

The authenticated Netlify API independently returned this metadata for both deployments on site `revitalizedacademy` in context `deploy-preview`, PR `160`, branch `codex/rva-r12-6`. Both were unpublished. The retrieved provider summary identifies the stage and exit code. It does not contain the first exception or the executed command. The absent build-log lines remain a named record gap with the Netlify project maintainer, who holds the detailed logs for the two build IDs. The scoped missing binding is separately proven by the site and team lookup and the candidate's build configuration. [Older deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55) · [Opening deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0df2c967179585fa087737)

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
```

S6-4 carried S5-4's exact closing for the older failure. The preview configuration remained identical between the older failure's head and the opening head as `git diff --exit-code dfc7290 c4cf9e2 -- netlify.toml scripts/build-scheduling-preview.cjs scripts/staging/config.cjs js/environment.js` returned exit `0`. The detailed exception is still absent from the provider evidence. [S5-4 closing](https://github.com/eaglevisiondigital/revitalizedacademy/blob/2bcac3d1/docs/engineering/scheduling-next5/s5-4-merge-readiness.md) · [S6-4 closing](https://github.com/eaglevisiondigital/revitalizedacademy/blob/4fa8e15c64a154f587e1ca589471ed645bc62fbb/docs/engineering/scheduling-next6/s6-4-merge-readiness.md)

> **Diagnosed and owned.** The Netlify project maintainer opens the failed deploy's build log, captures the exact failed command and exception, and supplies the approved publishable client input for the preview Supabase project under `RVA_R12_PREVIEW_PUBLISHABLE_KEY` in the site's Deploy Preview Builds context. The maintainer rebuilds PR #160 with that changed input and returns the successful provider publication and `/scheduling-build.json` for the candidate SHA and preview project. The guarded preview build requires this scoped provider configuration.

The correctly spelled historical permalink `6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app` belongs to PR #160 deploy `6b0dbeff3a693f25d01bec26` at `b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1`. Netlify recorded `state: error` and `published_at: null` for that deploy. The host is one of the allowlist probe targets. A hosted proof needs a published immutable URL at the candidate SHA. [Historical permalink metadata](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dbeff3a693f25d01bec26)

## Suite reconciliation through opening

| Suite | R12 | Next4 | Next5 | Next6 and S7 opening | Reconciliation |
| --- | ---: | ---: | ---: | ---: | --- |
| Database | 266 pass, 0 fail | 274 pass | 277 pass | 277 pass | Eight additional pinned D10 cases by Next4 and three more by Next5 for provisioned team hosts, meeting lengths, and explicit coach approval. The Next6 change touched only the standalone session, its HTML loader, and its test. |
| Frontend | 540 pass, 0 fail, 27 skipped | 118 focused pass | 119 focused pass | 120 focused pass | R12 used `node --test tests/*.cjs`. Next4 onward used the 12-file `npm run test:scheduling` selection. Next5 added an editable-template test and extended an existing window case to Saturday. Next6 added the standalone host booker-control case. |
| Edge | Initial residual carried to follow-up | 40 pass | 40 pass | 40 pass | Same frozen test suite. The all-functions Edge type check returned `conclusion: success` on the S7 opening candidate. |
| Assessment | Separate workflow | 20 pass | 20 pass | 20 pass | Same standalone suite. |
| Rollback rehearsal | Separate control | 12 pass | 13 pass | 13 recorded pass at unchanged inputs | Next5 added the explicit active booker-policy rollback guard. Next6 kept the inputs byte-identical, with no separate rerun. |

[R12 acceptance](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796/docs/engineering/scheduling-round12/acceptance-record.md) · [Next5 policy and rollback](https://github.com/eaglevisiondigital/revitalizedacademy/blob/9487dcbfd48c68650379927e3238252d6df6f1d6/docs/engineering/scheduling-next5/s5-5-booking-policy.md) · [Next6 comparison](https://github.com/eaglevisiondigital/revitalizedacademy/compare/dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c...c4cf9e2de0fdebdf7c96e09adf4dec761b48697a)
