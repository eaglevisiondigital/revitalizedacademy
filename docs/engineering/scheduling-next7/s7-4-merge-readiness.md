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
4. Return only the by-name read-back showing `RVA_R12_PREVIEW_PUBLISHABLE_KEY`, **Deploy Previews**, and **Builds**.

To close publication after that change, trigger a new Deploy Preview build of PR #160 and return the successful provider deployment record for the current candidate SHA, plus `/scheduling-build.json` showing that SHA and preview project `ferlxtisjxdvkjkgkqiy`.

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

## Closing candidate and preview

After S7-5 published its verified code head, the existing candidate branch advanced by a normal fast-forward from `c4cf9e2` to `8755969`. The included code commits are `4589e5c2a1c37dd36e4e8d1abe371dd50ab76def` for the restricted workspace and `8755969591c92029a16731f534ec76ed5a2ab50b` for authorized scheduling-only team hosts. Only those code commits entered the candidate. The GitHub remote read-back returned the pushed SHA. [Candidate diff](https://github.com/eaglevisiondigital/revitalizedacademy/compare/c4cf9e2de0fdebdf7c96e09adf4dec761b48697a...8755969591c92029a16731f534ec76ed5a2ab50b)

```text
8755969591c92029a16731f534ec76ed5a2ab50b	refs/heads/codex/rva-r12-6
state: open
draft: true
merged: false
base: main
base_sha: 79debed92925b920f9052d9c522a796bbf929223
head: codex/rva-r12-6
head_sha: 8755969591c92029a16731f534ec76ed5a2ab50b
mergeable: true
merge_commit_sha: 6f0efc0ffac2f6178d22602c9ac8f717f5370303
head and merge tree: 8ccaa12995e8debe1b8fa9f1df5161ef06953980
```

The synthetic merge parents are `79debed92925b920f9052d9c522a796bbf929223` and `8755969591c92029a16731f534ec76ed5a2ab50b`. The candidate and merge trees match. `git diff --exit-code 8755969 refs/scheduling-next7/s7-4-pr160-merge` returned exit `0`. Conflict count is zero.

The changed candidate triggered a new Netlify build through the existing PR integration. The candidate's preview build configuration and required binding are unchanged. `git diff --exit-code c4cf9e2 8755969 -- netlify.toml scripts/build-scheduling-preview.cjs scripts/staging/config.cjs js/environment.js` returned exit `0`. Exact-head GitHub status returned `netlify/revitalizedacademy/deploy-preview: failure`. The site-scoped Netlify API returned the following. The detailed first exception for this build remains a named record gap with the Netlify project maintainer. The scoped key package above is the clearing action for publication. [Closing deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dfe2ccfb85dae436c440e)

```text
id: 6b0dfe2ccfb85dae436c440e
build_id: 6b0dfe2ccfb85dae436c440c
name: revitalizedacademy
context: deploy-preview
review_id: 160
commit_ref: 8755969591c92029a16731f534ec76ed5a2ab50b
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
summary: {"status":"unavailable","messages":[]}
links.permalink: https://6b0dfe2ccfb85dae436c440e--revitalizedacademy.netlify.app
```

## Closing exact-head checks

The two PR-triggered workflows completed successfully for the changed head. The regression job passed focused scheduling, the backend suite, the offline static build, JavaScript syntax, the frozen all-functions Edge type check, and the frozen Edge tests. The separate assessment job completed its regression. The checkout lines identify the same synthetic merge, and the logs contain the outputs below. Both carried R12 local acceptance checks and the frozen Edge type check remain closed at the final head. [Regression job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46531341051/job/142245751651) · [Assessment job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46531340954/job/142245751574)

```text
HEAD is now at 6f0efc0 Merge 8755969591c92029a16731f534ec76ed5a2ab50b into 79debed92925b920f9052d9c522a796bbf929223
Backend and public regression gate 46531341051, job 142245751651: status: completed, conclusion: success
Focused frontend
✔ a host without booker access can approve requests and manage bookers in the restricted workspace (65.136955ms)
✔ a minimal purpose and default reminder follow database field constraints (168.896334ms)
ℹ tests 121
ℹ pass 121
ℹ fail 0
ℹ skipped 0
Database
✔ an explicitly provisioned Health Advocate can host without unrelated staff access (715.877635ms)
✔ scheduling-only host assignments follow current managed advocate authority and preserve staff cascade (76.850368ms)
✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1034.059635ms)
ℹ tests 279
ℹ pass 279
ℹ fail 0
ℹ skipped 0
Edge
ok | 40 passed | 0 failed (86ms)
Assessment regression checks 46531340954, job 142245751574: status: completed, conclusion: success
# tests 20
# pass 20
# fail 0
# skipped 0
```

The same focused frontend suite moved from 118 in Next4 to 119 in Next5, 120 in Next6, and 121 in Next7. The new case is the host-only workspace approval and booker-management check quoted above. The 540-pass, 27-skip R12 frontend result used the broader glob. The database suite moved from 266 in R12 to 274 in Next4, 277 in Next5 and Next6, and 279 in Next7. The two new cases cover explicit narrow host provisioning and its managed-advocate authority boundary. The separate rollback rehearsal moved from 12 in Next4 to 13 in Next5 and Next6, and 14 in Next7, adding the test that the corrective rollback preserves existing scheduling-only host assignments. S7-5's local rollback run returned `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, and `ℹ skipped 0`. Edge and assessment stayed at 40 and 20, respectively. [S7-5 local proof](https://github.com/eaglevisiondigital/revitalizedacademy/blob/2895a50fa5bcc72443a42bba2e70fe5bef4b4def/docs/engineering/scheduling-next7/s7-5-d10-booking-policy.md)

**MODE B closing.** PR #160 is draft, conflict-free, evidence-linked, and green on GitHub Actions. Merge-ready acceptance remains open because the exact-head Deploy Preview failed and is unpublished. The holder of Netlify admin access to `revitalizedacademy` owns the scoped input and publication receipt above. The detailed first exception is a record gap. [Draft PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [Exact-head deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dfe2ccfb85dae436c440e)

## Verified PR description

The Round 7 proof section was inserted after the original introduction. An independent GitHub read at `updated_at: 2026-11-30T22:56:45Z` returned an exact full-body match, `draft: true`, `merged: false`, `mergeable: true`, head `8755969591c92029a16731f534ec76ed5a2ab50b`, main `79debed92925b920f9052d9c522a796bbf929223`, and synthetic merge `6f0efc0ffac2f6178d22602c9ac8f717f5370303`. The re-read of the exact-head Netlify status returned `failure`. [Verified draft description](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160)

```markdown
### Scheduling Next Round 7 proof · MODE B

- **Hosted scheduling proof remains open.** Both corrected Netlify allowlist targets and the preview Supabase host returned `HTTP/1.1 403 Forbidden` and `curl: (56) CONNECT tunnel failed, response 403`. The 18 booking checks and live D10 proof did not run. David owns the Codex allowlist Publish action. [Opening probes](https://github.com/eaglevisiondigital/revitalizedacademy/blob/debcdc4dd5ef3116100cf5ce30147316e79854fe/docs/engineering/scheduling-next7/s7-2-hosted-probe.md) · [One-pass verification and exact Publish action](https://github.com/eaglevisiondigital/revitalizedacademy/blob/1750e05c76c17225b7daa7afc0edb49a2a4358e6/docs/engineering/scheduling-next7/s7-2-one-pass-hosted-verification.md)
- **Preview migration proof remains open.** The holder of working access to the preview Supabase project `ferlxtisjxdvkjkgkqiy` owns the apply receipts, ledger and index read-back, and double-booking controls. The Round 12 migration owners hold the approved concurrent index SQL and rollback source gap. The S7-5 additive forward and rollback pair has local evidence and still needs managed preview acceptance. [Receipt and ordered SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/63ecec19842a1a6502d84b27d9c9f7d121e273d6/docs/engineering/scheduling-next7/s7-3-preview-migration-receipt.md)
- **D10 local proof advanced.** The candidate enables the restricted request and booker controls for authorized scheduling-only hosts, including explicitly provisioned Health Advocates within current staff management authority. The policy remains open for native enrollment, approved provider dispatch and device delivery, and the approved closer roster, identity matches and per-person access tiers. Managed preview registration and firing of the expiry scheduler remain unverified. David and Justyn own the production expiry setting of 30, 45 or 60 minutes. [Reissued D10 policy table](https://github.com/eaglevisiondigital/revitalizedacademy/blob/2895a50fa5bcc72443a42bba2e70fe5bef4b4def/docs/engineering/scheduling-next7/s7-5-d10-booking-policy.md#closing-policy-completeness-table)
- **Source reconciliation and exact-candidate Actions are green.** GitHub reports `mergeable: true` with zero conflicts at `8755969591c92029a16731f534ec76ed5a2ab50b` against `main`. The two PR-triggered Actions workflows returned `conclusion: success`. The exact merge-ref logs report 279 database, 121 focused frontend, 40 Edge and 20 assessment passes, each with zero failures. The frozen all-functions Edge type check and the two carried R12 local controls passed. The separate rollback rehearsal passed 14 cases locally. [Regression job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46531341051/job/142245751651) · [Assessment job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46531340954/job/142245751574)
- **Merge-ready acceptance remains open on preview publication.** Exact-head Netlify deploy `6b0dfe2ccfb85dae436c440e` reports `state: error`, `published_at: null` and `Failed during stage 'building site': Build script returned non-zero exit code: 2`. The site and team scopes lacked the required `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The holder of Netlify admin access to `revitalizedacademy` owns the preview-only Builds binding and exact-head publication receipt. The provider's detailed first exception remains a record gap. [Key and merge-readiness evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5fa9c1ea21cb631ecc78a155f1fddf4cb2a6644e/docs/engineering/scheduling-next7/s7-4-merge-readiness.md) · [Exact-head deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dfe2ccfb85dae436c440e)
```
