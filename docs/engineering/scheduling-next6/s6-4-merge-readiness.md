# S6-4 · PR #160 merge readiness · MODE B

## Opening state

GitHub's PR metadata and `git ls-remote` returned the same draft candidate, base and synthetic merge ref.

```text
state: open
draft: true
merged: false
base: main
base_sha: 79debed92925b920f9052d9c522a796bbf929223
head: codex/rva-r12-6
head_sha: dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c
mergeable: true
merge_commit_sha: ab1aba7259fdcd13e6e1ef073d408e6f6233c99c
```

GitHub's merge ref has both expected parents. Its tree and the candidate's tree are identical, and `git diff --exit-code HEAD refs/scheduling-next6/s6-4-pr160-merge` exited `0`. Conflict count was zero. [PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [Opening candidate](https://github.com/eaglevisiondigital/revitalizedacademy/commit/dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c)

```text
$ git show -s --format='%H%n%P%n%T' refs/scheduling-next6/s6-4-pr160-merge
ab1aba7259fdcd13e6e1ef073d408e6f6233c99c
79debed92925b920f9052d9c522a796bbf929223 dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c
f52938aa657218918b72db17ffd0339be9f20083
$ git show -s --format='%H%n%T' HEAD
dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c
f52938aa657218918b72db17ffd0339be9f20083
```

GitHub's recorded PR-triggered workflows both returned `status: completed` and `conclusion: success`. Job logs identify that exact merge ref and give the following counts. The regression job records `conclusion: success` for offline static build, JavaScript syntax, frozen all-functions Edge type check, and frozen Edge tests. [Regression job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46515991598/job/142191594283) · [Assessment job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46515991609/job/142191599363)

```text
HEAD is now at ab1aba7 Merge dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c into 79debed92925b920f9052d9c522a796bbf929223
Focused frontend
ℹ tests 119
ℹ pass 119
ℹ fail 0
ℹ skipped 0
Database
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

Both R12 local acceptance controls appear in the exact merge-ref regression output. The exact initial failures remain the prior named record gap with the Round 12 test runner. [Regression job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46515991598/job/142191594283)

```text
✔ a minimal purpose and default reminder follow database field constraints (287.18903ms)
✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1292.355444ms)
```

## Netlify Deploy Preview

GitHub reports commit status `netlify/revitalizedacademy/deploy-preview: failure`. Its target's exact-candidate Netlify deployment metadata returned the following. The provider summary is limited to the failed stage and process exit code. [GitHub PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [Failed deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55)

```text
id: 6b0de8fe8b8f006bc8804f55
build_id: 6b0de8fe8b8f006bc8804f53
context: deploy-preview
review_id: 160
commit_ref: dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
summary: {"status":"unavailable","messages":[]}
deploy_ssl_url: https://deploy-preview-160--revitalizedacademy.netlify.app
links.permalink: https://6b0de8fe8b8f006bc8804f55--revitalizedacademy.netlify.app
```

### Proven preview configuration blocker

S5-4 closed the preview as diagnosed-and-owned. Its exact closing action stands:

> **Diagnosed and owned.** The Netlify project maintainer opens the failed deploy's build log, captures the exact failed command and exception, and supplies the approved publishable client input for the preview Supabase project under `RVA_R12_PREVIEW_PUBLISHABLE_KEY` in the site's Deploy Preview Builds context. The maintainer rebuilds PR #160 with that changed input and returns the successful provider publication and `/scheduling-build.json` for the candidate SHA and preview project. The guarded preview build requires this scoped provider configuration.

The provider's site environment listing returned 38 keys and zero matches for `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. Its team-level lookup returned `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The candidate's `netlify.toml` points its Deploy Preview to `node scripts/build-scheduling-preview.cjs`, whose isolated configuration binds `supabaseKey:env.RVA_R12_PREVIEW_PUBLISHABLE_KEY`. Git confirmed `git diff --exit-code 7185799 dfc7290 -- netlify.toml scripts/build-scheduling-preview.cjs scripts/staging/config.cjs js/environment.js` exited `0`. The existing S2-4 control carried in S5-4 reported `With input omitted: Error: Missing RVA configuration: supabaseKey` and `With synthetic fixture: { files: 250, projectRef: 'ferlxtisjxdvkjkgkqiy' }`. The missing input is a deterministic provider configuration blocker independent of the Codex allowlist. [S5-4 closing](https://github.com/eaglevisiondigital/revitalizedacademy/blob/2bcac3d1/docs/engineering/scheduling-next5/s5-4-merge-readiness.md) · [Preview build binding](https://github.com/eaglevisiondigital/revitalizedacademy/blob/dfc7290/scripts/staging/config.cjs)

**Named record gap.** S5-4 and the connector lack the provider's exact failed command and first exception. The Netlify project maintainer holds the detailed log for build `6b0de8fe8b8f006bc8804f53`. This environment's dashboard access returned `curl: (56) CONNECT tunnel failed, response 403` and the browser reported `net::ERR_TUNNEL_CONNECTION_FAILED`. The configured command and proven missing input above do not establish the first exception Netlify recorded. [Build detail](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55)

## Suite reconciliation

| Suite | R12 | Next4 | Next5 and S6 opening | Source for the difference |
| --- | ---: | ---: | ---: | --- |
| Database | 266 passes, 0 failures | 274 passes, 0 failures | 277 passes, 0 failures | Next4 added eight D10 cases to the pinned fixture. Next5 added three cases covering provisioned team hosts, meeting lengths and explicit coach approval. |
| Frontend | 540 passes, 0 failures, 27 skips | 118 passes, 0 failures | 119 passes, 0 failures | R12 ran `node --test tests/*.cjs`. Next4 and Next5 used the 12-file `npm run test:scheduling` selection. An editable meeting-template case accounts for +1 in Next5. An existing window test expanded to Saturday with no count change. |
| Edge | Prior residual was carried to scheduling follow-up | 40 passes, 0 failures | 40 passes, 0 failures | The frozen suite and all-functions type check pass on the opening candidate. |
| Assessment | Separate workflow | 20 passes, 0 failures | 20 passes, 0 failures | Same standalone suite. |
| Rollback rehearsal | Separate control | 12 passes, 0 failures | 13 passes, 0 failures | S5-5 added the `team scheduling rollback refuses to erase an active explicit booker policy` case. S5-5's populated local run returned `ℹ tests 13`, `ℹ pass 13`, `ℹ fail 0`, `ℹ skipped 0`. |

[Round 12 acceptance](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796/docs/engineering/scheduling-round12/acceptance-record.md) · [Next5 exact comparison](https://github.com/eaglevisiondigital/revitalizedacademy/compare/7185799141ed9b76cad8f8d315f46e65b07c6b83...dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c) · [Next5 rollback and exact proof](https://github.com/eaglevisiondigital/revitalizedacademy/blob/9487dcbfd48c68650379927e3238252d6df6f1d6/docs/engineering/scheduling-next5/s5-5-booking-policy.md)

## Closing candidate and preview

S6-5's authorized host-booker-control fix `c4cf9e2de0fdebdf7c96e09adf4dec761b48697a` has `dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c` as its only parent. The revised candidate advanced with a normal fast-forward. Its three changed files are `portal/scheduling-session.js`, `portal/scheduling.html` and `tests/rva-r12-scheduling-session.cjs`. This changed head independently triggered exact-candidate Actions and a Deploy Preview. No separate retry was requested. [Source change](https://github.com/eaglevisiondigital/revitalizedacademy/compare/dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c...c4cf9e2de0fdebdf7c96e09adf4dec761b48697a)

GitHub returned the candidate below and confirmed that the draft's base remains the opening main SHA. `git diff --exit-code HEAD refs/scheduling-next6/s6-4-pr160-final-merge` exited `0`, with the two expected merge parents and the same tree `75ce2f353bd9cce6d7e769a1972e29300427298e`. Conflict count is zero. [Updated draft](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160)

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
```

GitHub's exact-candidate commit status again reported `netlify/revitalizedacademy/deploy-preview: failure`. Netlify's independent record for the new candidate is below. The preview build command, preview config and required input binding have no source diff from the opening candidate. The Netlify project maintainer's standing scoped-input action applies to this head. The precise first exception and detailed log are still held by the Netlify project maintainer, now for both the opening and successor deployments. [Changed-head deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0df2c967179585fa087737)

```text
id: 6b0df2c967179585fa087737
build_id: 6b0df2c967179585fa087735
context: deploy-preview
review_id: 160
commit_ref: c4cf9e2de0fdebdf7c96e09adf4dec761b48697a
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
summary: {"status":"unavailable","messages":[]}
deploy_ssl_url: https://deploy-preview-160--revitalizedacademy.netlify.app
links.permalink: https://6b0df2c967179585fa087737--revitalizedacademy.netlify.app
```

The successor's site and team configuration read-backs still show 38 site keys, zero matches for the required binding, and `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY` at team level.

S6-5 ran the focused frontend at `c4cf9e2de0fdebdf7c96e09adf4dec761b48697a`. It reported `ℹ tests 120`, `ℹ pass 120`, `ℹ fail 0`, `ℹ skipped 0`. The new test is `an authorized host can manage their bookers in the restricted scheduling workspace`. The pure UI/session patch left the database and rollback suite inputs byte-identical, as `git diff --exit-code dfc7290 c4cf9e2 -- 'supabase/migrations/**' 'supabase/rollbacks/**' 'tests/backend/**' 'scripts/backend/**'` exited `0`. The separate rollback rehearsal remains S5-5's 13-of-13 evidence and was not rerun. [S6-5 verified local policy evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/f0a950ef0af8472b977a80b90645d9de960885ab/docs/engineering/scheduling-next6/s6-5-d10-booking-policy.md)

## Closing exact-head checks

Both Actions workflows completed successfully on the new head. GitHub's jobs record `conclusion: success` for focused scheduling `npm run test:scheduling`, backend `npm run test:backend`, offline production static build `npm run build:production-vitality`, JavaScript syntax, the frozen all-functions Edge type check, the frozen Edge suite, and the assessment regression. The offline static build is a CI artifact check. [Regression job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46523220015/job/142217279269) · [Assessment job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46523219757/job/142217277846)

```text
HEAD is now at 96a88a1 Merge c4cf9e2de0fdebdf7c96e09adf4dec761b48697a into 79debed92925b920f9052d9c522a796bbf929223
Backend and public regression gate 46523220015, job 142217279269: status: completed, conclusion: success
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
Assessment regression checks 46523219757, job 142217277846: status: completed, conclusion: success
# tests 20
# pass 20
# fail 0
# skipped 0
```

The closing count is 120 focused frontend, up one against Next5 and two against Next4. The new standalone session host-booker case explains the Round 6 increase. The editable templates case explains the Next5 increase. The R12 count is a different, broader frontend suite. Database 277, Edge 40 and assessment 20 each match Next5. The database total is three above Next4, and 11 above R12, using the case additions in the reconciliation above. The unchanged rollback suite carries the separate recorded 13 passes from Next5, one above Next4. [Final code delta](https://github.com/eaglevisiondigital/revitalizedacademy/compare/dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c...c4cf9e2de0fdebdf7c96e09adf4dec761b48697a)

**MODE B closing.** The PR is draft, conflict-free, evidence-linked and green on GitHub Actions. Merge-ready acceptance is open because its exact-candidate Deploy Preview failed and remains unpublished. Its detailed failure log remains a named gap and the Netlify project maintainer owns the scoped-input clearing action above. [Updated draft](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [Netlify successor](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0df2c967179585fa087737)

## Verified PR description

The Round 6 proof section below was inserted after the existing PR introduction, ahead of the unchanged prior-round record. An independent GitHub read returned an exact full-body match at `updated_at: 2026-11-30T22:07:51Z` and echoed `draft: true`, `mergeable: true`, `merged: false`, head `c4cf9e2de0fdebdf7c96e09adf4dec761b48697a`, base `79debed92925b920f9052d9c522a796bbf929223`, and merge ref `96a88a120a5c3ee0125657848856547233189fd3`. A separate reread still showed both Actions workflows successful and Netlify status `failure`. [Verified PR description](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160)

```markdown
### Scheduling Next Round 6 proof · MODE B

- **Hosted scheduling proof is open.** Both corrected Netlify allowlist targets and the preview Supabase host returned `HTTP/1.1 403 Forbidden` and `curl: (56) CONNECT tunnel failed, response 403`. The 18 booking checks and the hosted D10 policy steps did not run. David owns the Codex allowlist Publish action. [Probe and exact Publish action](https://github.com/eaglevisiondigital/revitalizedacademy/blob/384feb63a3eaa30d52c8ee77cd86ba16f6ee085e/docs/engineering/scheduling-next6/s6-2-hosted-booking-proof.md) · [One-pass verification package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/384feb63a3eaa30d52c8ee77cd86ba16f6ee085e/docs/engineering/scheduling-next6/s6-2-one-pass-hosted-verification.md)
- **Preview migration proof is open.** S6-3 verified the two pinned migration files and their paired rollbacks. The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the provider apply receipts, ledger and index read-back, and live double-booking controls. The R12-2 and R12-5 migration owners own the approved concurrent appointments index and rollback source gap. [Receipt evidence and standing clearing action](https://github.com/eaglevisiondigital/revitalizedacademy/blob/db32760575189a08b1c9758a03c299ff4fdfa8b3/docs/engineering/scheduling-next6/s6-3-preview-migration-receipt.md)
- **D10 local proof advanced.** The candidate preserves explicitly granted host booker-management controls in the standalone scheduling session. D10 policy-completeness remains open on native device push delivery, the authoritative closer roster and rank controls, and the hosted expiry scheduler receipt. David and Justyn own the production expiry setting of 30, 45, or 60 minutes. [Reissued D10 policy table](https://github.com/eaglevisiondigital/revitalizedacademy/blob/f0a950ef0af8472b977a80b90645d9de960885ab/docs/engineering/scheduling-next6/s6-5-d10-booking-policy.md)
- **GitHub source reconciliation and exact-candidate Actions are green.** GitHub reports `mergeable: true` with zero conflicts at `c4cf9e2de0fdebdf7c96e09adf4dec761b48697a` against `main`. Both PR-triggered workflows returned `conclusion: success`. The exact-candidate outputs record 277 database, 120 focused frontend, 40 Edge and 20 assessment passes with zero failures. The frozen all-functions Edge type check and both carried R12 local acceptance controls passed. The separate 13-case rollback proof from Next5 carries forward with its inputs unchanged. [Regression job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46523220015/job/142217279269) · [Assessment job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46523219757/job/142217277846)
- **Merge-ready acceptance remains open on preview publication.** Exact-head Netlify deploy `6b0df2c967179585fa087737` reports `state: error`, `published_at: null` and `Failed during stage 'building site': Build script returned non-zero exit code: 2`. The required `RVA_R12_PREVIEW_PUBLISHABLE_KEY` binding is absent from the site and team scopes. The Netlify project maintainer owns capturing the detailed log, supplying the approved preview-scoped input, and returning a successful exact-candidate publication receipt. [Merge-readiness evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/2a66a132b61ded485639eaa3fbc9ef6077e450ed/docs/engineering/scheduling-next6/s6-4-merge-readiness.md) · [Changed-head deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0df2c967179585fa087737)
```
