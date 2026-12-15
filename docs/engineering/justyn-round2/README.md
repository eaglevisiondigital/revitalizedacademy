# Justyn Basecamp Round 2 · signed-in TEST review

**All five items passed on hosted TEST.** [Draft #343](https://github.com/eaglevisiondigital/revitalizedacademy/pull/343) targets [#342](https://github.com/eaglevisiondigital/revitalizedacademy/pull/342) at `cba8fbb`, which contains [#338](https://github.com/eaglevisiondigital/revitalizedacademy/pull/338) at `8359afb`. The stack remains unmerged and on hold for David. No production deployment or database changes.

| Item | Observed result | Screenshots |
|---|---|---|
| 1 · Schedule coaching | HTTP 201 and confirmation in **748 ms**. Exactly one session on the refreshed calendar. | [Before](proof/01-before.png) · [Confirmed](proof/01-saved.png) · [Client reloaded](proof/01-reloaded.png) · [Calendar](proof/01-calendar.png) |
| 2 · Edit a challenge | The published challenge retained its new title, dates, goal and type on reload. | [Original](proof/02-before.png) · [Edit](proof/02-edit.png) · [Reopened](proof/02-reopened.png) |
| 2 · Record progress | The member added 2,500 steps, corrected the entry to 4,000 and reloaded at 40%. | [Detail](proof/02-detail.png) · [Added](proof/02-added.png) · [Corrected](proof/02-updated.png) · [Reloaded](proof/02-refreshed.png) |
| 3 · Quick Actions | All six shortcuts sit above both Follow-Up and Tasks. | [Signed-in dashboard](proof/03-dashboard.png) |
| 4 · Weekly tasks | Completing Tuesday, December 15 left one open occurrence for Tuesday, December 22 at 9 AM Central. | [Create](proof/04-create.png) · [First occurrence](proof/04-first.png) · [Next after reload](proof/04-next.png) |
| 5 · Assign and reassign | Both team members appeared immediately after selection. Task History retained the actor and previous assignee. | [Pick](proof/05-assigned-choice.png) · [Assigned](proof/05-assigned.png) · [Pick again](proof/05-reassigned-choice.png) · [Reassigned](proof/05-reassigned.png) · [History](proof/05-history.png) |

## 1. Scheduling and capacity

Alex Testgarden, the signed-in owner and assigned coach, opened Rowan Testgarden’s record in the [TEST portal](https://6b2091ed96f0f7c2f90e7868--revitalizedacademy.netlify.app/portal/). In **Coaching Sessions**, Alex chose Dec 15, 2026, 2–2:30 PM Central, Zoom/video, a synthetic custom meeting URL and an agenda. The browser checked the returned coach, client, times, URL and agenda, the success message and the enabled submit button. After a full reload it found one matching appointment. After reloading [Team Calendar](https://6b2091ed96f0f7c2f90e7868--revitalizedacademy.netlify.app/portal/#calendar), selecting Dec 15 and clicking Refresh, it found the same session once. A TEST database read confirmed one booking, one calendar row and one preparation task. [Booking receipt](proof/booking.json)

**What caused the spinner?** The publicly served handler read `event.currentTarget.reset()` after awaiting the insert. In a local DOM reproduction using that handler with a successful simulated insert, the event target had cleared. The reset threw `Cannot read properties of null (reading 'reset')`. The status stayed at “Scheduling session...” and no refresh ran. The sampled script’s SHA-256 was `e2f42f2282bf47785155629e42541d293ef5e27317a51c769094218328726af7`. This reproduces a failure path. The outcome of Justyn’s historical production request remains unknown.

**Capacity finding.** The hosted owner had an existing settings row with no limits. A separate [PostgreSQL regression](../../../tests/backend/team-calendar.sql) required a completely absent settings row and verified the direct insert, calendar and prep task. The [form regression](../../../tests/session-booking.cjs) exercised the literal “capacity not configured” label. That state allows the write. The existing explicit limit checks still reject over-capacity bookings.

The inherited code already captured the form before awaiting. Round 2 also bounds the write and confirmation to 15 seconds, cancels a stalled request, retains the draft on failure and restores the button. An identical retry in the same open record reuses its request ID. A duplicate response is reconciled under the caller’s read permissions against that ID, contact and creator. A confirmed row appears without waiting for a dashboard refresh.

## 2. Challenge editing and progress

Alex opened [Content Library](https://6b2091ed96f0f7c2f90e7868--revitalizedacademy.netlify.app/portal/#content-library) → Challenges, created and published **Walking challenge · TEST 662902**, then selected **Edit**. Alex changed the title to **10k Steps Challenge · TEST 662902**, Dec 12–19 to Dec 14–21, 5,000 to 10,000 steps and Metric to Custom. After saving and reloading, Alex reopened the published record and checked all five fields. Staff editing uses the existing `learning.manage` permission.

Alex enrolled Rowan from the client record. Rowan signed in separately, opened [Challenges](https://6b2091ed96f0f7c2f90e7868--revitalizedacademy.netlify.app/member/challenges/) → Challenge Detail and used **Add progress**, then **Update progress**. The screen went from 0% to 25% to 40%. After reloading, the entry and the total both showed 4,000. A correction replaces that member’s manual entry for the current UTC day and goal. For metrics, compatible tracked activity also counts. Manual entries stay separate from health records. [Challenge receipt](proof/challenges.json)

## 3. Dashboard placement

On the [Operations Dashboard](https://6b2091ed96f0f7c2f90e7868--revitalizedacademy.netlify.app/portal/#dashboard), Alex saw Add Person, People Directory, Journey Pipeline, Team Calendar, Messages and Billing & Agreements. At 1,480 pixels wide, the lower edge of Quick Actions was 18 pixels above the top of each widget. [Dashboard receipt](proof/dashboard.json)

## 4. Weekly work

Alex selected Coaching → [Coach Work Desk](https://6b20931efdb2d331521365d7--revitalizedacademy.netlify.app/portal/#coaching) → Team Work → Create Task. **Tuesday check-in · TEST 952106** was general work, set to Weekly on Tuesday at 9 AM in America/Chicago. It appeared in 375 ms. Alex clicked **Complete** and reloaded Team Work. There was one open occurrence of that task, due seven days later. The row ending in **698312** belongs to the earlier timeout check described below.

The schedule uses the creator’s browser time zone, preserves local time across daylight saving changes and skips missed weeks. Completion creates one successor. **Stop repeating** leaves the current occurrence open. [Work Desk receipt](proof/tasks.json)

## 5. Assignment and history

On the December 22 occurrence Alex selected **Assign** beside **Take It**, chose Fictional Preview Owner, then reassigned the task to Synthetic RVA Preview 301 Owner. The displayed name changed after each save without reloading. After reload the second assignee persisted. **Task History** showed the completion and both handoffs by Alex, including the prior recipient. A separate TEST query confirmed the two attribution records.

Staff need active `crm.view` and `crm.manage` access. Assigning contact work requires the recipient to have access to the contact already. Assignment keeps contact ownership unchanged. Future weekly tasks inherit the current eligible assignee. Client-only work remains with the client. [Work Desk receipt](proof/tasks.json)

## Evidence and scope

The [hosted Chromium runner](../../../scripts/staging/justyn-round2/runner.cjs) checked the deploy receipt and runtime before using the isolated TEST project `ferlxtisjxdvkjkgkqiy` with synthetic payments. Each sign-in used a one-time TEST link, verified HTTP 200 and matched the expected user. The 20 original PNGs were checked against the SHA-256 digests in the four JSON receipts. Private contact details and enrollment IDs are excluded from the review. The temporary branch-scoped build input was removed and its absence verified. Synthetic review data remains on TEST.

| Walkthrough | Immutable Netlify preview | Capture commit |
|---|---|---|
| 1–3 | [Staff](https://6b2091ed96f0f7c2f90e7868--revitalizedacademy.netlify.app/portal/) · [Member](https://6b2091ed96f0f7c2f90e7868--revitalizedacademy.netlify.app/member/) · [Build](https://6b2091ed96f0f7c2f90e7868--revitalizedacademy.netlify.app/justyn-preview-build.json) | [c70c969](https://github.com/eaglevisiondigital/revitalizedacademy/commit/c70c96926c85ed01bba3f83bee625a1248620f80) |
| 4–5 | [Coaching](https://6b20931efdb2d331521365d7--revitalizedacademy.netlify.app/portal/#coaching) · [Build](https://6b20931efdb2d331521365d7--revitalizedacademy.netlify.app/justyn-preview-build.json) | [e7403c0](https://github.com/eaglevisiondigital/revitalizedacademy/commit/e7403c0a67dafd6b30d938164df8d54a738a20bb) |

Each origin requires its own TEST session. The second capture changed only the task walkthrough. The subsequent [build correction](https://github.com/eaglevisiondigital/revitalizedacademy/commit/e2cdeaa077db87dc7d010469b2e60062e1bea9a5) produced byte-identical preview portal HTML. The branch was never retargeted to main. Both deploys are unpublished.

## Checks and failures

| Check | Result |
|---|---|
| `npm test` | 108 passed |
| `npm run check:js` | 189 files passed |
| Focused browser logic, permissions, challenge database and preview guards | 58 passed, including the PGlite 0.6.3 database test |
| `npm run test:backend` | 468 passed across 27 files, no skips. Disposable PostgreSQL 17.12 with pgvector 0.8.2. Includes race tests for competing assignments and duplicate completions. |
| Native challenge smoke test | Passed on a disposable database with the `first_challenge_complete` catalog fixture present in TEST. The first bare fixture lacked that referenced row and raised a foreign key error. |
| `npm run test:office-recovery` | 104 passed, 2 skipped because the full locked snapshot was unavailable. Both affected asset checks passed after the preview version fix. |
| Local Deno | JSR manifest retrieval failed. With only the edge runtime declaration mapped to the repository’s local type file, 24 entrypoints checked and 78 tests passed. See the [GitHub gate](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/49435876482) for the original frozen commands. |
| TEST build | 272 assets. The local build scan found no private test files or administrative credentials in the output. |

The focused tests overlap other suites. Counts are per run.

* **Preview setup.** The normal PR alias was unavailable for the stacked comparison. The original guard rejected a draft lacking a review ID. The builder now also verifies this branch’s immutable deploy URL against the Netlify deploy ID, site, staging context, project and commit. The runner uses a dedicated private receipt bucket.
* **Task confirmation.** The first run navigated and reloaded in rapid succession. Three background reads timed out, and the save exceeded the 15-second UI deadline. The UI advised refreshing Team Work. A database check found one saved task ending in 698312. The repeat walkthrough used the Coaching menu, waited for initial reads to settle and created a distinct task ending in 952106. It exercised completion, both handoffs and reload without changing the application timeout. A slow response can still leave an unconfirmed save. Check Team Work before retrying.
* **Office recovery.** Two CI assertions caught a shared script version change. The correction restores the expected version 182 in the source markup and sets the Round 2 version inside the TEST builder. The original assertions are unchanged.

## Changed files and release hold

[Full file diff against #342](https://github.com/eaglevisiondigital/revitalizedacademy/pull/343/files) · [Implementation and test file index](files.md) · [Assessment checks](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/49435876586)

The staff changes are in `portal/index.html`, `portal-coaching.js`, `portal-programs.js`, `portal-challenges.js`, `portal-shell.js` and `portal-work-desk.js` / `.css`. The member changes cover Challenges, Community, the More menu and shared page assets. The branch lacked several member dependencies. They were recovered from the reviewed Netlify snapshot `6b201cd4ca32d2a4538c57fa`. The rest of the changes cover migrations, tests, the isolated preview builder and evidence.

| Migration source | Verified TEST ledger version | Scope |
|---|---|---|
| [Weekly work and assignment](../../../supabase/migrations/20261214232120_weekly_work_and_assignment.sql) | `20261215005821` | Extends the #338 Work Desk |
| [Challenge detail and progress](../../../supabase/environment-migrations/member-app/20261214232415_challenge_detail_progress.sql) | `20261215005825` | Requires the member app schema, existing membership checks and achievement catalog |
| [Challenge fixture adapter](../../../scripts/staging/justyn-round2/20261214232437_challenge_detail_test_adapter.sql) | `20261215005828` | **TEST only. Never ship.** Limited to the two synthetic migrated members already supported by #338. |

The hosted member proof used that migration fixture. Paid enrollment and live founder accounts remain unverified. The optional sample challenge service is absent in TEST. The walkthrough used a real published challenge created in TEST. Anonymous execution and direct writes to private progress and assignment history remain restricted.

Before any separately authorized release, reconcile the real migration ledgers and locked asset baseline, exercise a paid member and retain the prerequisites of [#338](../justyn-review/README.md) and [#342](../justyn-basecamp/integration.md). Keep the TEST adapters, browser runner and preview directory out of production.
