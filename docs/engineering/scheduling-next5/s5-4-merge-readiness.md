# S5-4 · PR #160 merge-readiness evidence · MODE B

## Opening state

GitHub returned the following metadata for the draft.

```text
state: open
draft: true
merged: false
base: main
base_sha: 79debed92925b920f9052d9c522a796bbf929223
head: codex/rva-r12-6
head_sha: 7185799141ed9b76cad8f8d315f46e65b07c6b83
mergeable: true
merge_commit_sha: 08aa9e5f5ccbaae40397c5e0199fa3b7be3e0642
```

The advertised GitHub merge ref has the candidate and main as parents. It shares the candidate's tree, and `git diff --exit-code 7185799 refs/scheduling-next5/pr160-merge` exited 0. Conflict count is zero. [PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [Candidate commit](https://github.com/eaglevisiondigital/revitalizedacademy/commit/7185799141ed9b76cad8f8d315f46e65b07c6b83)

```text
$ git show -s --format='%H%n%P%n%T' refs/scheduling-next5/pr160-merge
08aa9e5f5ccbaae40397c5e0199fa3b7be3e0642
79debed92925b920f9052d9c522a796bbf929223 7185799141ed9b76cad8f8d315f46e65b07c6b83
a416af6feb3231882948cd11657c8edbe9a5fc5f
$ git show -s --format='%H%n%T' 7185799
7185799141ed9b76cad8f8d315f46e65b07c6b83
a416af6feb3231882948cd11657c8edbe9a5fc5f
```

## Preview publication

S4-4 recorded the following closing state.

> **Mode B closing.** PR #160 is draft, source-conflict-free and green on GitHub Actions. The exact-head Deploy Preview is unpublished and the preview publication acceptance remains open with the Netlify project maintainer. Hosted scheduling and migration proof and native app delivery remain open under the owners named above.

[S4-4 record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/472a3318/docs/engineering/scheduling-next4/s4-4-pr160.md)

Netlify re-confirmed its newest listed PR #160 deploy at opening. GitHub returned `context: netlify/revitalizedacademy/deploy-preview` and `state: failure` for the same candidate.

```text
id: 6b0ddcec123336343cb6a012
context: deploy-preview
review_id: 160
commit_ref: 7185799141ed9b76cad8f8d315f46e65b07c6b83
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
summary: {"status":"unavailable","messages":[]}
```

The first allowlist probe targets Netlify deploy `6b0c1f0ebd18819b88c1e767`, which belongs to PR #92 at `af1070f8b969960141b0183fce98e1b403f8b9b2`. The corrected second probe targets deploy `6b0dbeff3a693f25d01bec26`, which belongs to PR #160 at the earlier `b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1` and reports `state: error` and `published_at: null`. The provider records identify the current preview separately. [Exact opening deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0ddcec123336343cb6a012) · [First probe deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767) · [Second probe deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dbeff3a693f25d01bec26)

The Netlify site metadata returned 38 keys and zero matches for the scoped preview build input. The team lookup returned `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The candidate config hands that binding to the validator, whose missing-value error is `Missing RVA configuration: supabaseKey`. The Deploy Preview build selects the approved PR, immutable deploy URL, preview Supabase project and synthetic payment mode before writing an artifact. Those source files are identical at `b6aa796` and `7185799`. The absence of the required input is an independently verified blocker. The provider returned the failed stage summary. Its full build log and precise first exception remain a record gap held by the Netlify project maintainer. [Preview build command](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7185799/netlify.toml#L7-L12) · [Context guard](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7185799/scripts/build-scheduling-preview.cjs#L17-L27) · [Input binding](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7185799/scripts/staging/config.cjs#L34-L41)

The source diagnosis from S2-4 stands on its recorded control. S4-4 carried the diagnosis forward and the unchanged test was not rerun.

```text
With input omitted: Error: Missing RVA configuration: supabaseKey
With synthetic fixture: { files: 250, projectRef: 'ferlxtisjxdvkjkgkqiy' }
```

[S2-4 control and full log access gap](https://github.com/eaglevisiondigital/revitalizedacademy/blob/262e8d1b87a224ce695c05156f0e88209ea8ed1a/docs/rva-scheduling-next2/s2-4.md)

**Diagnosed and owned.** The Netlify project maintainer opens the failed deploy's build log, captures the exact failed command and exception, and supplies the approved publishable client input for the preview Supabase project under `RVA_R12_PREVIEW_PUBLISHABLE_KEY` in the site's Deploy Preview Builds context. The maintainer rebuilds PR #160 with that changed input and returns the successful provider publication and `/scheduling-build.json` for the candidate SHA and preview project. The guarded preview build requires this scoped provider configuration.

## Exact opening checks and count reconciliation

Both PR Actions workflows completed with `conclusion: success`. The regression and assessment checkout logs identify the same merge ref.

```text
HEAD is now at 08aa9e5 Merge 7185799141ed9b76cad8f8d315f46e65b07c6b83 into 79debed92925b920f9052d9c522a796bbf929223
Backend and public regression gate 46506875237, job 142159383531: status: completed, conclusion: success
Focused frontend
ℹ tests 118
ℹ pass 118
ℹ fail 0
ℹ skipped 0
Database
ℹ tests 274
ℹ pass 274
ℹ fail 0
ℹ skipped 0
Edge
ok | 40 passed | 0 failed (96ms)
Assessment regression checks 46506876352, job 142159387548: status: completed, conclusion: success
# tests 20
# pass 20
# fail 0
# skipped 0
```

The candidate's local static build check, JavaScript syntax, and frozen all-functions Edge type check returned `conclusion: success`. The Netlify commit status returned `failure`. [Regression job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46506875237/job/142159383531) · [Assessment job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46506876352/job/142159387548) · [Preview deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0ddcec123336343cb6a012)

| Suite | R12 | Next3 | Next4 and S5 opening | Reconciliation |
| --- | ---: | ---: | ---: | --- |
| Database | 266 | 266 | 274 | The candidate overlays eight cases from `tests/backend/d10-scheduling-policy.test.cjs` on the pinned fixture. |
| Frontend | 540 passes, 27 skips | 113 | 118 | R12 ran the broad `node --test tests/*.cjs`. The candidate uses the 12-file `npm run test:scheduling` selection. Four D10 tests in `tests/advocate-booking.cjs` and one in `tests/rva-r12-scheduling-session.cjs` explain the increase from Next3. |
| Edge | See S4-4 | 40 | 40 | The frozen Edge run and all-functions type check passed in exact-candidate CI. |
| Assessment | See S4-4 | 20 | 20 | The separate assessment job retained its suite and total. |

[R12 acceptance](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796/docs/engineering/scheduling-round12/acceptance-record.md) · [Suite commands](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7185799/package.json) · [Test changes](https://github.com/eaglevisiondigital/revitalizedacademy/compare/b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1...7185799141ed9b76cad8f8d315f46e65b07c6b83)

Exact-candidate GitHub logs also contain the two R12 local acceptance controls. The prior initial failing output remains a record gap held by the Round 12 test runner.

```text
✔ a minimal purpose and default reminder follow database field constraints (175.051187ms)
✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (939.705887ms)
```

[Minimal purpose commit](https://github.com/eaglevisiondigital/revitalizedacademy/commit/d912f04b23f26f5fc94a31e1c6326b813c0a07b2) · [Founder UI persistence commit](https://github.com/eaglevisiondigital/revitalizedacademy/commit/01463bf04a134fd002166818e78051e5698f56ca) · [Exact output](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46506875237/job/142159383531)

## Closing candidate and Deploy Preview

The candidate advanced by ordinary fast-forward to the two S5-5 source commits. The changed head triggered new pull-request checks and a new Deploy Preview. GitHub returned the following state.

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

The advertised merge ref again shares the candidate's tree, with both expected parents. The candidate diff command exited 0. Conflict count is zero. [Source comparison](https://github.com/eaglevisiondigital/revitalizedacademy/compare/7185799141ed9b76cad8f8d315f46e65b07c6b83...dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c) · [PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160)

```text
$ git show -s --format='%H%n%P%n%T' refs/scheduling-next5/pr160-merge
ab1aba7259fdcd13e6e1ef073d408e6f6233c99c
79debed92925b920f9052d9c522a796bbf929223 dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c
f52938aa657218918b72db17ffd0339be9f20083
$ git show -s --format='%H%n%T' dfc7290
dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c
f52938aa657218918b72db17ffd0339be9f20083
```

GitHub reports `context: netlify/revitalizedacademy/deploy-preview` and `state: failure` on the successor. Netlify reports the following exact candidate deploy. [Successor deploy record](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55)

```text
id: 6b0de8fe8b8f006bc8804f55
context: deploy-preview
review_id: 160
commit_ref: dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
summary: {"status":"unavailable","messages":[]}
```

The changed candidate preserves the guarded build and its required input. After the successor failure, the site lookup again returned 38 keys and zero matches, and the team lookup returned `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The Netlify project maintainer's scoped configuration action and exact-candidate publication receipt remain the clearing action above.

## Closing exact-head checks

Both new Actions workflows completed with `conclusion: success`. Both logs identify the successor merge ref.

```text
HEAD is now at ab1aba7 Merge dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c into 79debed92925b920f9052d9c522a796bbf929223
Backend and public regression gate 46515991598, job 142191594283: status: completed, conclusion: success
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
Assessment regression checks 46515991609, job 142191599363: status: completed, conclusion: success
# tests 20
# pass 20
# fail 0
# skipped 0
```

The offline static build, JavaScript syntax check, frozen all-functions Edge type check, and frozen Edge tests each returned `conclusion: success`. The run also returned `✔ a minimal purpose and default reminder follow database field constraints (287.18903ms)` and `✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1292.355444ms)`. [Successor regression job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46515991598/job/142191594283) · [Successor assessment job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46515991609/job/142191599363)

Three tests in `tests/backend/d10-scheduling-policy.test.cjs` raised the 274-pass Next4 database count to 277. They exercise provisioned team hosts, configured meeting lengths and explicit coach approval. The increase is 11 since Next3 and R12, comprising eight Next4 cases and three S5 cases. One new meeting-template test raised the 118-pass Next4 focused frontend count to 119, six above Next3. The existing weekly-window test expanded to Saturday without changing the count. The focused 12-file selection is 421 passes below R12's complete frontend run, which included 540 passes and 27 skips. Edge and assessment retained their Next3 and Next4 counts. S5-5 separately recorded a 13-of-13 rollback rehearsal on the local fixture, including one new guarded rollback case. [Successor test changes](https://github.com/eaglevisiondigital/revitalizedacademy/compare/7185799141ed9b76cad8f8d315f46e65b07c6b83...dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c) · [S5-5 local proof](https://github.com/eaglevisiondigital/revitalizedacademy/blob/9487dcbfd48c68650379927e3238252d6df6f1d6/docs/engineering/scheduling-next5/s5-5-booking-policy.md)

**Mode B closing.** PR #160 is draft, conflict-free and green on GitHub Actions. Merge-ready acceptance remains open on exact-candidate Deploy Preview publication.

## Closing PR proof statement

The proof section below was inserted above the prior-round sections. An independent GitHub read returned an exact full-body match at `updated_at: 2026-11-30T21:26:30Z`, with the closing GitHub head, base, draft, and merge metadata as quoted above. Both Actions workflows still report `conclusion: success`. The separate Netlify status still reports `state: failure`. [Verified PR description](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160)

```markdown
### Scheduling Next Round 5 proof · MODE B

- **Hosted scheduling proof remains open.** Both corrected Netlify allowlist targets and the preview Supabase host returned `curl: (56) CONNECT tunnel failed, response 403` and `HTTP/1.1 403 Forbidden` at the opening probe. The 18 booking steps and the D10 preview steps did not run. David owns publishing the two corrected Netlify host entries in the Codex environment. [Probe and exact Publish action](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a1f2f589e4acc35d1c1f6e4a1f6f5a1c2c1546a9/docs/engineering/scheduling-next5/s5-2-hosted-booking-proof.md)
- **Preview migration proof remains open.** The two pinned Round 12 migrations and rollbacks were matched byte for byte. The holder of working preview Supabase access owns the apply receipts, migration ledger and index read-back, and live double-booking controls. The R12-2 and R12-5 migration owners own the approved concurrent appointments index SQL and rollback source gap. [Receipt evidence and clearing action](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bde0626dd89680db6a2ca6f31e8c7e8332a29b58/docs/engineering/scheduling-next5/s5-3-migration-receipt.md)
- **D10 local evidence advanced.** The candidate adds editable meeting templates, verifies Monday–Saturday windows, and enforces explicit booker approval for provisioned team hosts and opt-in coaches. Native device delivery, approved closer and rank mappings, a hosted expiry-job receipt, and the production expiry value remain open with the owners in the policy table. The 13-case local rollback rehearsal passed. [D10 evidence, owners and supplementary migration](https://github.com/eaglevisiondigital/revitalizedacademy/blob/9487dcbfd48c68650379927e3238252d6df6f1d6/docs/engineering/scheduling-next5/s5-5-booking-policy.md)
- **Source reconciliation and exact-candidate Actions are green.** GitHub reports `mergeable: true` with zero conflicts at `dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c` against `main`. Both PR-triggered Actions workflows returned `conclusion: success`. The candidate produced 277 database, 119 focused frontend, 40 Edge and 20 assessment passes with zero failures. The frozen all-functions Edge type check passed. [Regression job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46515991598/job/142191594283) · [Assessment job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46515991609/job/142191599363)
- **Merge-ready acceptance remains open on preview publication.** Exact-head Netlify deploy `6b0de8fe8b8f006bc8804f55` reports `state: error`, `published_at: null` and `Failed during stage 'building site': Build script returned non-zero exit code: 2`. The required preview-build binding remains absent at the site and team scopes. The Netlify project maintainer owns capturing the precise failed command and exception, supplying the scoped preview input, and returning a successful publication receipt for the candidate SHA. [Merge-readiness evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/rva-sn5-4/docs/engineering/scheduling-next5/s5-4-merge-readiness.md) · [Successor deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55)
```
