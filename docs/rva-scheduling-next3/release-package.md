# ReVitalized Academy scheduling release package

**MODE B: NOT PRODUCTION READY**

The release candidate is draft PR #160 at `b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1`, based on `main` at `79debed92925b920f9052d9c522a796bbf929223`. David's build approval is recorded for November 29, 2026 at 11:11 p.m. CST. His standing production authorization follows completion of the hosted proof and other release gates. [PR #160][pr] · [GitHub closing evidence][s4]

## Verified handoff records

| Handoff branch | GitHub head | Evidence |
| --- | --- | --- |
| `codex/rva-sn3-1` | `673d59cb7d4fc5fcc57a91361dc87a46fa49f847` | The five Round 2 heads match. The prior package records the prior verdict, 18 unrun hosted checks, absent migration receipts and the failed preview. The original task returned `HTTP/2 403`. The task submitter holds the original reply and metadata. The sweep record owner holds the still-unspecified R12 discrepancy. [Establishment][s1] |
| `codex/rva-sn3-2` | `2d6a504c2128b4ef3bb0170127b5aa4be6f594ca` | Four proxy denials, the enforced runtime policy, and the diagnosed-and-owned closing. [Probes and certified mode][s2] |
| `codex/rva-sn3-3` | `ca16b67c40c5229a62e14ae4ab44bb45ed1bfff4` | Two pinned migrations and rollbacks, the diagnosed-and-owned preview receipt, and the concurrent index source gap. [Receipt and owner action][s3] · [Exact forward and rollback SQL][sql] |
| `codex/rva-sn3-4` | `757b8eca50edb75eeedd768219d50a26b0fa55b6` | Zero conflicts, two successful exact-head Actions reruns, current Mode B PR proof statement, and the diagnosed-and-owned Netlify failure. [Checks, PR closing read-back, and provider evidence][s4] |

### Probe evidence

> MODE B, hosted work CANNOT run now.

The earlier scheduling preview, the bundle-spelled candidate host, the candidate permalink confirmed by Netlify, and the preview Supabase endpoint each returned these lines and curl exit 56. The management status returned `observations_current: true`, `mode: restricted`, `state: enforced` and `allowed_hosts: []`. [Full host-by-host probe capture][s2]

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
```

The two exact entries from the bundle are quoted under David's action. The prior record and Netlify identify the candidate permalink as `6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app`. Netlify's metadata lookup for the bundle's `6b0dbff3a693f25d01bec26` returned `Failed to fetch API: 404`. The verified candidate permalink and preview Supabase API fall outside the quoted entries and both returned CONNECT 403. The scheduling engineer owns checking reachability and exact-head publication and preview-project binding before any hosted proof resumes. [Candidate identity][s1] · [Probe evidence][s2] · [Netlify provider evidence][s4]

## Closing state

| Carried item | Closing state and owner |
| --- | --- |
| Hosted booking proof | **Diagnosed-and-owned.** All 18 steps are `FAIL (not run)`. David owns environment allowlist publication, the Netlify project maintainer owns exact-head preview publication, and the scheduling engineer owns the fixture proof and per-step evidence. Step 10 also needs the preview Supabase access holder's index-backed evidence. [S3-2][s2] · [S3-3][s3] · [S3-4][s4] |
| Preview migration receipt | **Diagnosed-and-owned.** Current discovery returned `{"error":false,"projects_returned":12,"exact_preview_ref_present":false}` and the historical route returned `Project not found` and `MCP error -32600: You do not have permission to perform this action`. The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the two provider receipts, ledger, index validity and definition read-back, duplicate rejection, and both controls. The R12-2 and R12-5 migration owners hold the missing approved `public.appointments` index change and rollback, or reconciliation of its acceptance criterion with the shipped reservation constraint. The Round 12 engineer and Supabase project administrator hold the historical invocation and provider-side trace, respectively. [S3-3 clearing action and receipt queries][s3] |
| PR #160 merge-ready state and preview build | **Open.** GitHub reports `mergeable: true` with zero conflicts and both exact-head Actions reruns completed successfully. Netlify reports `state: error`, `published_at: null`, and `Failed during stage 'building site': Build script returned non-zero exit code: 2`. The Netlify project maintainer owns the historical build-log gap, restoring the required Deploy Preview Builds binding `RVA_R12_PREVIEW_PUBLISHABLE_KEY`, and returning a published candidate receipt. The scheduling engineer owns rereading the resulting GitHub and preview evidence. [S3-4][s4] |
| Allowlist state | **Diagnosed-and-owned.** The active policy returned `allowed_hosts: []`. David owns the quoted publication action. The scheduling engineer owns the fresh HTTPS status lines and confirmation that the intended candidate and preview database are reachable. [S3-2][s2] |
| Edge suite residual | **Closed in exact-head CI.** Frozen all-functions type check returned `conclusion: success` and testing returned `ok \| 40 passed \| 0 failed (139ms)`. The Codex environment networking administrator owns the separate local JSR manifest egress gap before another local attempt. [Historical gap][s1] · [Current rerun][regression] |
| R12 seeded purpose edit and ambiguous SQL | **Behavior closed in exact-head CI.** The rerun logged `✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (232.439814ms)`. The fixture edits seeded `three_way_call` and checks its ID remains the same. The R12-2 and R12-6 owners hold the original failure output and issue-level fix and rerun links. [Historical gap][s1] · [Current rerun][regression] |
| R12 blank form defaults and database validation | **Behavior closed in exact-head CI.** The rerun logged `✔ a minimal purpose and default reminder follow database field constraints (349.494413ms)` and `✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1895.835075ms)`. The R12-3 and R12-6 owners hold the original failure output and issue-level closure. [Historical gap][s1] · [Current rerun][regression] |

The two GitHub Actions reruns checked out merge ref `c5856c2c5534a52ced2e4dcb4f55a9a2788aa464`, whose tree matches the candidate. The assessment job reported `# pass 20`, `# fail 0`, `# skipped 0`. The regression job reported frontend `ℹ pass 113`, `ℹ fail 0`, `ℹ skipped 0` and database `ℹ pass 266`, `ℹ fail 0`, `ℹ skipped 0`. The database total matches R12 and Scheduling Next. The focused frontend workflow runs 12 files on the reconciled tree, accounting for the scope difference from R12's broader 540 passes and 27 skips. The separate Netlify commit status returned `state: failure`. GitHub read back the PR's Mode B description at `2026-11-30T19:47:09Z`. [S3-4][s4] · [Regression rerun][regression] · [Assessment rerun][assessment]

## David's current action

**Publish the Codex environment allowlist.** The exact S3-2 action and verification follow. [S3-2][s2]

> 1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
> 2. Open Public internet access.
> 3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm these two entries are present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app and 6b0dbff3a693f25d01bec26--revitalizedacademy.netlify.app (note the double hyphen in each, between the hash and revitalizedacademy).
> 4. Click Publish, not Save draft; a saved draft does not take effect.
> 5. Confirm the settings page shows the published state with both entries listed.
>
> Verification afterward is “a fresh probe from the engineer environment returning a status line instead of CONNECT 403, quoted, as the next round's first action.”

## Verified production migration set

The S3-3 package contains the full SQL of each forward and rollback file. S3-5 checked the package blob against GitHub and compared all four quoted SQL blocks to the corresponding candidate blobs. Preview apply receipts remain open. [Pinned SQL package][sql] · [Preview receipt][s3]

| Apply order | Forward SQL | Paired rollback SQL |
| --- | --- | --- |
| 1 | [`supabase/migrations/20261130051859_round12_scheduling_rules.sql`][migration1] | [`supabase/rollbacks/20261130051859_round12_scheduling_rules.sql`][rollback1] |
| 2 | [`supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql`][migration2] | [`supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql`][rollback2] |

```text
GitHub SQL package blob ffda82d6c63938550c315cdbb8c4f27c43be5187 matched the bytes read.
MATCH supabase/migrations/20261130051859_round12_scheduling_rules.sql bytes=59281 sha256=6b9e36ed313e0cbf0c346ae19fbc7cdf4cf9195b4d2d3900c81c74599400a3d2
MATCH supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql bytes=12898 sha256=557a2fb85e73ae982c8dbee7b48a881e651948f92c316fb3d568d856eaa6c5d7
MATCH supabase/rollbacks/20261130051859_round12_scheduling_rules.sql bytes=8983 sha256=e239d244399ce203b3cacc62c3aa74f901dfaad9002a7d98d90f8882a7294fdc
MATCH supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql bytes=1342 sha256=b0ac93898db019a98ac31ef53d129f9b629a019d7006fd8e66600cd8532e5997
4 SQL blocks match the candidate byte for byte.
```

Both pinned forward files run in transactions. An authorized rollback applies the calendar and project tasks rollback first and then the scheduling rules rollback, after review of the recovery point and compatibility of the frontend. The approved concurrent index SQL and rollback remain a source gap. [S3-3 production package][sql]

## Ordered future production release

This sequence is gated on closed evidence for the exact candidate, including successful hosted booking proof and preview publication. The sequence records the standing authorization and the release operators' responsibilities. [Prior release procedure][prior] · [Round 3 proof state][pr]

1. **Production publish word — David.** Give the standing final authorization when the candidate's evidence is complete. The Netlify production maintainer confirms the previous deployment and recovery point and holds automatic production publishing before the merge so step 3 precedes step 4.
2. **Merge PR #160 — authorized release maintainer.** Verify the authorized candidate and current base, merge the reviewed PR, and record the merge SHA and corresponding tested tree. [PR #160][pr]
3. **Production migration apply — holder of working production Supabase access.** On `voalfpxiyznnqfcqcymd`, run the verified scheduling rules migration first and the calendar and project tasks migration second. Capture exact provider receipts, ledger read-back, and the approved protection. Once the owners reconcile the index source, execute any approved `CREATE UNIQUE INDEX CONCURRENTLY` statement separately in autocommit and follow the approved file's order for the drop. The index migration cannot run inside a transaction block. Capture the valid index definition and corresponding receipt. [Verified SQL and rollback package][sql]
4. **Production deployment — Netlify production maintainer.** Publish the recorded merge after verification of the production migration receipts. Record the deploy ID and serving source SHA.
5. **Post-release verification — release verification operator.** Collect the results of all four checks.
   - **Founder configuration smoke check.** The founders verify scheduling settings, availability and call-purpose behavior through their authorized views.
   - **One real booking path check.** The founders themselves complete one real booking path and record its visible result.
   - **Double-booking rejection check.** The release verification operator and founders check the approved conflict case and verify a single surviving booking.
   - **Audit log check.** The authorized audit operator verifies the expected configuration event and recorded actor.

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[s1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/673d59cb7d4fc5fcc57a91361dc87a46fa49f847/docs/engineering/scheduling-next3/s3-1-establishment.md
[s2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2d6a504c2128b4ef3bb0170127b5aa4be6f594ca/docs/rva-scheduling-next3/s3-2.md
[s3]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ca16b67c40c5229a62e14ae4ab44bb45ed1bfff4/docs/rva-scheduling-next3/s3-3-preview-migration-receipt.md
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ca16b67c40c5229a62e14ae4ab44bb45ed1bfff4/docs/rva-scheduling-next3/s3-3-production-migration-set.md
[s4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/757b8eca50edb75eeedd768219d50a26b0fa55b6/docs/rva-scheduling-next3/s3-4.md
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46483666446/job/142128883340
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46483666417/job/142128927374
[prior]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ddbdd69b59a1b7f309909609256158433c8e10b8/docs/engineering/scheduling-next2/release-package.md#ordered-future-production-release
[migration1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1/supabase/migrations/20261130051859_round12_scheduling_rules.sql
[migration2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1/supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql
[rollback1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1/supabase/rollbacks/20261130051859_round12_scheduling_rules.sql
[rollback2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1/supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql
