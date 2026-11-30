# Scheduling Next Round 4 release package

**MODE B: NOT PRODUCTION READY**

The candidate is draft PR #160 at `7185799141ed9b76cad8f8d315f46e65b07c6b83`. Its GitHub Actions passed and the candidate has zero source conflicts. The hosted booking proof, preview migration receipt, exact-head Deploy Preview publication, and native app delivery remain open. The release sequence below records the steps for a future authorized release once the proof is complete. [PR #160][pr] · [Exact-head checks][s4-4]

## Verified handoff records

GitHub returned the following branch heads via `git ls-remote --heads origin 'refs/heads/codex/rva-sn4-*'`. Each evidence link pins the verified commit.

| Handoff | Branch | GitHub head | Evidence |
| --- | --- | --- | --- |
| S4-1 | `codex/rva-sn4-1` | `03f6ad36a88324f5698a91bb5fb7330839049307` | [Prior finish and opening candidate][s4-1] |
| S4-2 | `codex/rva-sn4-2` | `ce0f19f236486658ea05475b41d52ddefe2f6e07` | [Exact probes, mode and allowlist action][s4-2] |
| S4-3 | `codex/rva-sn4-3` | `a298b34bc8bb8530c23c5bcb973546d1925eb1e7` | [Preview receipt close and owner action][s4-3] · [Four full SQL files][sql] |
| S4-4 | `codex/rva-sn4-4` | `472a33184c5ae4c587867752519663a3e68ebd65` | [PR, checks, preview provider record and PR body read-back][s4-4] |
| S4-5 | `codex/rva-sn4-5` | `b1bc55e5afb806e78dc1ed675df54e7ca08ba65d` | [Policy opening assessment][s4-5-open] · [Closing table, tests, code and rollback][s4-5] |

## Round 3 establishment

S4-1 verified all five prior heads and recovered their disposition from GitHub. Round 3 issued a Mode B verdict, recorded all 18 hosted steps as `FAIL (not run)`, and left the preview migration receipt diagnosed-and-owned. S3-3 recorded “Neither migration was submitted.” The prior PR head `b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1` had zero conflicts and passed both Actions reruns. Its Netlify Deploy Preview `6b0dbeff3a693f25d01bec26` returned `state: error` and `published_at: null`. S4-1 also recovered the Round 3 release package and original David action. The historical retired-spelling metadata lookup returned `Failed to fetch API: 404`, while the recorded historical HTTPS probe for that spelling returned `CONNECT tunnel failed, response 403`. The original Round 3 task page returned `Domain forbidden`. The original reply and exact task metadata remain source gaps held by the task submitter and courier sweep owner respectively. [Establishment with original source quotations][s4-1]

The historical check counts are reconciled. Round 3 reported DB 266, focused frontend 113, Edge 40, and assessment 20 with zero failures. The 540 frontend passes and 27 skips in R12 came from broad `node --test tests/*.cjs`. Round 3's narrower `npm run test:scheduling` selected 12 files. On the final candidate, five D10 cases lifted the focused frontend result to 118 and eight D10 cases lifted the database result to 274. Edge and assessment remained at 40 and 20. [Opening reconciliation][s4-1] · [Exact-head count reconciliation][s4-4]

## Opening network evidence

S4-2 concluded “MODE B, hosted work CANNOT run now.” It sent one opening HTTPS HEAD request to each of the following three hosts. Each returned exit 56 with these exact lines. [Archived probes and effective allowlist][s4-2]

- `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`
- `6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app`
- `ferlxtisjxdvkjkgkqiy.supabase.co`

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
```

The effective environment reported `"observations_current": true`, `"state": "enforced"`, and `"allowed_hosts": []`. None of the targets appeared in `effective_allowed_hosts`. Booking acceptance ran 0 of 18 steps. D10 hosted checks also remain unrun. [S4-2][s4-2] · [S4-5 hosted acceptance][s4-5]

## Closing evidence and owners

| Item | Closing state |
| --- | --- |
| Hosted booking and D10 preview proof | OPEN. S4-2 recorded “Mode B hosted booking acceptance has 0 of 18 steps executed” after the enforced Cloud proxy denied all three requests. David owns the allowlist below. The scheduling engineer owns performing and recording all hosted booking and D10 steps when the preview is available. [Probes and owner][s4-2] · [D10 hosted acceptance][s4-5] |
| Preview migration receipt | Diagnosed-and-owned by the holder of working Supabase access to `ferlxtisjxdvkjkgkqiy`. The old route reported `Project not found` and `MCP error -32600: You do not have permission to perform this action`. This round's authenticated discovery returned `{"error":false,"projects_returned":12,"exact_preview_ref_present":false}`. The owner uses the preview SQL Editor to reconcile the ledger, applies any missing verified forward files in order in separate executions, and returns provider responses and ledger and index read-backs plus the duplicate rejection and two controls. Those receipts and hosted controls are outstanding. The R12-2 and R12-5 migration owners hold the separate gap for the approved `public.appointments` concurrent index SQL and rollback, or reconciliation of that criterion with the shipped exclusion constraint. [Exact owner action and queries][s4-3] |
| PR #160 merge-ready state and preview publication | Source and CI closed. GitHub returned `draft: true`, `mergeable: true`, and `candidate versus merge ref diff: exit 0` for the exact candidate. Preview publication is diagnosed-and-owned by the Netlify project maintainer. Netlify reports `state: error`, `published_at: null`, and `Failed during stage 'building site': Build script returned non-zero exit code: 2` for exact-head deploy `6b0ddcec123336343cb6a012`. Both scopes lack `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The maintainer owns capturing the full build log, configuring that input in Deploy Preview Builds for the preview project, and returning a published receipt tied to the candidate SHA and `/scheduling-build.json`. [Closing checks and exact PR body read-back][s4-4] · [Successor deploy][deploy] |
| Allowlist | Diagnosed-and-owned by David. The active policy returned `"allowed_hosts": []` and the three probes returned `CONNECT tunnel failed, response 403`. The engineering environment verifies the published setting with a fresh probe. [S4-2][s4-2] |
| D10 policy completeness | OPEN. The native app platform maintainer owns the unproven push dispatcher or receiving path. The Supabase scheduler operator owns a receipt for the deployed expiry job before the production timeout is enabled. David and Justyn hold the unset publication-time timeout value of 30, 45 or 60 minutes. The table below carries the local proof. [S4-5][s4-5] |
| Edge suite residual | Closed in exact-tree GitHub CI with frozen all-functions type check `conclusion: success` and `40 passed`, `0 failed`. The Codex environment networking administrator holds the separate local JSR manifest dependency gap. [Exact-tree regression][regression] · [Local origin of the gap][s4-4] |
| R12 seeded purpose edit and ambiguous SQL residual | Behavior closed. The seeded `three_way_call` edit preserved its ID in the fixture and the earlier exact-tree run returned `✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (232.439814ms)`. Final exact-tree DB gate recorded `ℹ pass 274`, `ℹ fail 0`. The R12-2 and R12-6 owners hold the original issue-level failure records. [Establishment][s4-1] · [Final exact-tree gate][regression] |
| R12 blank form defaults and database validation residual | Behavior closed. Final exact-tree CI returned `✔ a minimal purpose and default reminder follow database field constraints (175.051187ms)` and `✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (939.705887ms)`. S4-4 recovered the field correction and regression test in `d912f04b23f26f5fc94a31e1c6326b813c0a07b2` and the real-PostgreSQL UI harness in `01463bf04a134fd002166818e78051e5698f56ca`. The R12-3 and R12-6 owners hold the original first-run failure output. [Closing evidence][s4-4] · [Final exact-tree gate][regression] |

The final workflow checked out merge SHA `08aa9e5f5ccbaae40397c5e0199fa3b7be3e0642`, whose tree matches the candidate. The regression job returned `conclusion: success` for frontend 118/0, DB 274/0 and Edge `ok | 40 passed | 0 failed (96ms)`. The assessment job returned `conclusion: success`, `# pass 20`, `# fail 0`. GitHub's separate Netlify context returned `state: failure`. S4-4 verified the full PR description read-back at `2026-11-30T20:34:08Z`. [Regression job][regression] · [Assessment job][assessment] · [PR evidence][s4-4]

## D10 policy evidence

The opening assessment found that instant bookings already existed. Request mode, approval and decline, request notifications, and configurable expiry were absent. The existing booker-role checks and prep buffer were partial. The S4-5 table below carries the closing results and quoted test evidence. S4-5 used disposable fixtures with 30 and 45 minute timeout values. Hosted D10 acceptance is still open in Mode B. [Opening assessment][s4-5-open] · [Closing evidence][s4-5]

| Policy element | Closing state | Evidence |
| --- | --- | --- |
| Instant booking inside open blocks | EXISTS | Founders configure their own windows and authorized admins configure coach windows for provisioned hosts. `D10 accepts instant booking inside a host open block without a configured request deadline`. [S4-5][s4-5] |
| Pending request outside open hours | BUILT THIS ROUND | `D10 request stays separate until its host approves, then generates one calendar entry and follow-up`. [S4-5][s4-5] |
| Host approval or decline and booker status | BUILT THIS ROUND | `D10 manual decline returns the slot and creates no calendar entry or follow-up` and `booker sees approval and expiry and can return to open slots for the affected host`. [S4-5][s4-5] |
| Website and app push notification | OPEN | `D10 new request creates one private website notice and routes push only to the host’s registered device` verifies the website notice and device-targeted job. Transport to a device remains open with the native app platform maintainer. [S4-5][s4-5] |
| Scheduled, configurable auto-decline | BUILT THIS ROUND | `D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability`. Local tests invoke the SQL expiry function. The managed `rva-d10-expire-booking-requests` job still needs its registration receipt. [S4-5][s4-5] |
| Coach structure, own host control, and Justyn/Elle exception | BUILT THIS ROUND | An active host can change their own booker list, with an audit entry. Booker access still requires the purpose permission. The founder/admin availability configuration gate remains as recorded above. `D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders` and `D10 grants a client an allowed call after verified membership and a current coach assignment`. [S4-5][s4-5] |
| Matching-length prep buffer | BUILT THIS ROUND | `D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot`. The engine preserves any explicitly longer buffer. [S4-5][s4-5] |
| Auto-decline production minutes | OPEN | David and Justyn own selection of 30, 45 or 60 for `private.scheduling_booking_policy.request_auto_decline_minutes`. The setting remains null. [S4-5][s4-5] |

The manual call-or-text follow-up remains a team practice. [S4-5][s4-5]

## Verified production migration set

The two S4-3 migration files and both rollbacks are available with full SQL at the pinned source. This consolidation extracted each named fenced SQL block from the S4-3 Git object and compared it with `git show 7185799141ed9b76cad8f8d315f46e65b07c6b83:<path>` byte for byte. The preview receipt remains open, so the comparison uses the packaged versions. [Four full SQL files][sql] · [Migration receipt][s4-3]

| Apply order | Forward SQL | Paired rollback |
| --- | --- | --- |
| 1 | [`20261130051859_round12_scheduling_rules.sql`][rules] | [`20261130051859_round12_scheduling_rules.sql`][rules-down] |
| 2 | [`20261130051918_round12_calendar_and_project_tasks.sql`][calendar] | [`20261130051918_round12_calendar_and_project_tasks.sql`][calendar-down] |
| 3, D10 supplement | [`20261130202000_d10_booking_policy.sql`][d10] | [`20261130202000_d10_booking_policy.sql`][d10-down] |

```text
S4-3 SQL package blob 642e51652fc4f77f6161440d7b5db7638fe9f26b
MATCH supabase/migrations/20261130051859_round12_scheduling_rules.sql bytes=59281 SHA-256=6b9e36ed313e0cbf0c346ae19fbc7cdf4cf9195b4d2d3900c81c74599400a3d2
MATCH supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql bytes=12898 SHA-256=557a2fb85e73ae982c8dbee7b48a881e651948f92c316fb3d568d856eaa6c5d7
MATCH supabase/rollbacks/20261130051859_round12_scheduling_rules.sql bytes=8983 SHA-256=e239d244399ce203b3cacc62c3aa74f901dfaad9002a7d98d90f8882a7294fdc
MATCH supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql bytes=1342 SHA-256=b0ac93898db019a98ac31ef53d129f9b629a019d7006fd8e66600cd8532e5997
4/4 SQL fences matched the final candidate byte for byte.
D10 supabase/migrations/20261130202000_d10_booking_policy.sql bytes=43802 SHA-256=57e76c67ce173f852c33f1c8892ddeb8f46d46eede96e19690bd630330ce0e1e
D10 supabase/rollbacks/20261130202000_d10_booking_policy.sql bytes=23665 SHA-256=a1ad92f805e7dded0389e5ae22c647f5e2665fb9f51f058ced51db4e64cac6c1
```

For an authorized rollback, restore the prior compatible frontend and review the recovery point and post-release records. Run D10 down first, then calendar and project tasks, then scheduling rules. The populated rehearsal returned `ℹ pass 12`, `ℹ fail 0`. D10 down guards against outstanding requests and client-enabled purposes, preserves confirmed bookings, and archives terminal request history. Follow the reviewed guard and data recovery actions before any retry. [S4-5 rollback evidence][s4-5] · [Round 12 recovery instructions][r12-recovery]

## Ordered production release

These steps begin after the open proof above is closed for the exact candidate. The future publish authorization is a standing release decision. The November 29, 2026 11:11 p.m. Central build approval and the November 30 D10 policy decision are already recorded. The timeout value is a publish-time configuration. The Codex allowlist Publish action is separate environment configuration. [Prior release package][prior-release] · [D10 record][s4-5] · [Allowlist evidence][s4-2]

1. **David's production publish word.** David gives the standing final release authorization once the proof is closed. This is the sole action for David at a ready verdict. The Netlify production maintainer confirms the previous working deploy and recovery point and holds automatic production publishing until migration receipts are confirmed.
2. **Merge PR #160.** The authorized release maintainer verifies the exact tested candidate against current main, merges the reviewed PR and records the merge SHA and corresponding tested tree. [Draft PR #160][pr]
3. **Apply production migrations and capture the receipt.** The holder of working production Supabase access verifies the restore point and expected project `voalfpxiyznnqfcqcymd`. Apply the verified scheduling rules and calendar/project-tasks SQL in order, followed by D10. Capture provider responses, migration IDs, checksums, ledger read-back and the approved double-booking protection. When approved concurrent index SQL is available, follow its approved DROP and creation order and execute `CREATE UNIQUE INDEX CONCURRENTLY` as standalone autocommit on a direct or session-mode connection. PostgreSQL prohibits this statement inside a transaction block. Capture the index definition and validity. The two packaged Round 12 forwards are transactional. [Exact SQL package][sql] · [Index source gap][s4-3] · [D10 supplement][s4-5]
4. **Deploy to production.** The Netlify production maintainer deploys the recorded merge after validating the production migration receipts and records the production deploy ID and serving source SHA.
5. **Set the production auto-decline window.** The release configuration operator records the active `rva-d10-expire-booking-requests` scheduler job receipt and sets `private.scheduling_booking_policy.request_auto_decline_minutes` to David and Justyn's value of 30, 45, or 60 minutes. The value is unset in the reviewed migration. [D10 configuration evidence][s4-5]
6. **Perform and record post-release verification.** The release verification operator collects the following results from the authorized performers.
   - **Founder configuration smoke check.** The founders verify their scheduling settings, availability and call purpose views.
   - **One real booking path check.** The founders themselves complete one real booking path and record the visible result.
   - **One request-mode booking and approval check.** A founder and an authorized booker record the pending state and host notification, then approve the request and confirm its calendar and work outcomes.
   - **Double-booking rejection check.** The release verification operator and founders record the approved conflict scenario's rejection and verify a single surviving booking.
   - **Audit log check.** The authorized audit operator verifies the expected configuration event and actor.

## David list

**Publish the Codex environment allowlist.** [S4-2 exact action][s4-2]

> 1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
> 2. Open Public internet access.
> 3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm these two entries are present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app and 6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app (note the double hyphen in each, between the hash and revitalizedacademy; and note the second host begins 6b0dbeff, with an e after the b: an entry spelled 6b0dbff3a693f25d01bec26--revitalizedacademy.netlify.app, if present, is the retired misspelling, returns 404, and does not satisfy this step).
> 4. Click Publish, not Save draft; a saved draft does not take effect.
> 5. Confirm the settings page shows the published state with both entries listed.
>
> Verify afterward with a fresh probe from the engineer environment returning a status line instead of CONNECT 403, quoted, as the next round's first action.

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[s4-1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/03f6ad36a88324f5698a91bb5fb7330839049307/docs/engineering/scheduling-next4/s4-1-establishment.md
[s4-2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ce0f19f236486658ea05475b41d52ddefe2f6e07/docs/engineering/scheduling-next4/hosted-booking-proof.md
[s4-3]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/a298b34bc8bb8530c23c5bcb973546d1925eb1e7/docs/engineering/scheduling-next4/s4-3-preview-migration-receipt.md
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/a298b34bc8bb8530c23c5bcb973546d1925eb1e7/docs/engineering/scheduling-next4/s4-3-production-migration-set.md
[s4-4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/472a33184c5ae4c587867752519663a3e68ebd65/docs/engineering/scheduling-next4/s4-4-pr160.md
[s4-5-open]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b1bc55e5afb806e78dc1ed675df54e7ca08ba65d/docs/engineering/scheduling-next4/s4-5-established.md
[s4-5]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b1bc55e5afb806e78dc1ed675df54e7ca08ba65d/docs/engineering/scheduling-next4/s4-5.md
[rules]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7185799141ed9b76cad8f8d315f46e65b07c6b83/supabase/migrations/20261130051859_round12_scheduling_rules.sql
[rules-down]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7185799141ed9b76cad8f8d315f46e65b07c6b83/supabase/rollbacks/20261130051859_round12_scheduling_rules.sql
[calendar]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7185799141ed9b76cad8f8d315f46e65b07c6b83/supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql
[calendar-down]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7185799141ed9b76cad8f8d315f46e65b07c6b83/supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql
[d10]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7185799141ed9b76cad8f8d315f46e65b07c6b83/supabase/migrations/20261130202000_d10_booking_policy.sql
[d10-down]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7185799141ed9b76cad8f8d315f46e65b07c6b83/supabase/rollbacks/20261130202000_d10_booking_policy.sql
[r12-recovery]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7185799141ed9b76cad8f8d315f46e65b07c6b83/docs/engineering/scheduling-round12/release-package.md
[prior-release]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ba72ac687c5f2c98f7efc11dfdceff1ce5ba604c/docs/rva-scheduling-next3/release-package.md
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0ddcec123336343cb6a012
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46506875237/job/142159383531
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46506876352/job/142159387548
