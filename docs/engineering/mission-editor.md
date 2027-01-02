# Coaching and Founder review on TEST

## 40 Day Health Mission

### Ongoing edits on the member-local and schedule releases

The original member-local reader omitted the revision and the editor disabled every active field. Its writer also refused any block with a check-in. For either supported release, apply only `20270102031009_ongoing_health_mission_edits.sql` in the member-app directory after approval. It verifies both functions and the milestone guard. On the older release it adds the two coaching note fields and a restricted private edit log. On the schedule release it keeps those existing structures. Both paths replace only the private snapshot and writer. A different definition stops installation.

Open **People → client → Manage Coaching → Edit 40 Day Health Mission**. Change the current target, a habit with completions, focus areas and recommendations. Upcoming blocks without recorded progress can also be revised. Choose **Save Health Mission**, reopen and check the member dashboard. Confirm the new text, today's checkmark and the original completed-day total. Past habits and notes stay locked. The staff editor checks returned IDs, content and revision before reporting success.

Run `npm run test:backend` for a disposable PostgreSQL upgrade on Day 12 with three stored check-ins. The database test uses a synthetic active membership and exercises the coach and member RPCs, session grants, assignment and edit history. Run `node --test tests/active-mission-browser.cjs` with Playwright and Chromium for the separate two-width browser walk with synthetic responses. The schedule tests below now exercise the versioned upgrade too.

### Earlier schedule release

From People, open the assigned client, choose Manage Coaching and expand 40 Day Health Mission. While the mission is active, a coach can change the start date and the targets for Days 10, 20, 30 and 40. Day 40 is the end goal. The current ten-day milestone also has four non-negotiable habits, Focus areas and Recommendations. An elapsed milestone allows target corrections only.

Changing the start date previews the new day before saving. Day 40 falls 39 calendar days after the start. A date outside the active window can move the mission to Upcoming or Ended. An ended mission is locked. An upcoming mission with saved check-ins retains its date lock until Day 1. Check-ins stay with the same habit and calendar date, even if the new dates move the member into a different milestone. The member dashboard shows the start date and the selected target. Members keep the current habit check-in controls.

The member app migration `20261230090009_health_mission_schedule_targets.sql` checks both private function bodies against the existing TEST migration `20261227180520_active_health_mission`. Do not replay the earlier migration. The existing staff RPC checks assignments, current membership, coaching and private access. The browser submits all four milestones at one revision. The server checks that revision under the mission lock, including for date-only saves, and checks stage access against the original schedule. Reopen the client after a conflict.

The private edit log records the previous start date against the original current milestone and records the prior content for each changed target. Target-only writes leave habit rows alone. Dates, targets and history commit together. Upcoming missions keep their existing payload.

## Held V4 Roadmap

Open People, Vitality Assessments, Founder Roadmap review and the saved Roadmap. Choose Edit sections. Overview, each of the 12 Drivers and Recommendations have their own tabs. Use Save section or Undo changes before editing another field. The read-only heading identifies the Driver. Where present, submitted answers remain read-only and the coaching steps appear under Recommendations. That tab also shows the existing action plan when the edition has no standalone recommendations section.

The forward migration `20261228010101_held_roadmap_sections.sql` depends on the saved queue migration. The existing RPC checks the live sign-in, grant, held state, report binding and current revision under a case lock. It takes one section at a time. Each edit is stored privately against the source event and section. The server applies the exact ranges in reverse order when reading the document. The revision advances to reject stale saves. The version, decision rows and original history stay intact. An approval makes that version's sections read-only. The separate score and review-item forms still use the existing version workflow. Existing versions with ambiguous or missing headings stay readable without a whole-document edit fallback.

Remove the frontend entry point first if the feature must be paused. Retain the section table and enhanced read path. Reverting to old reads would hide saved edits. No production migration, notification, report release or approval is part of this work.

## Verification

Run `node --test tests/mission-editor-preview.cjs tests/health-mission.cjs tests/founder-queue.cjs tests/release-338-assets.cjs`. The standalone PostgreSQL tests in `tests/backend/held-roadmap-sections.cjs` describe their isolated PGlite setup. The TEST builder in `scripts/staging/mission-editor` packages only the review and member routes plus dependencies. Supply the TEST publishable key through the environment. Keep credentials, private text and account evidence outside the repository.

Run `node --test tests/backend/mission-schedule-targets.cjs` with the same PGlite setup for the active mission migration. The isolated fixture includes the preceding private function bodies, synthetic enrollment and staff permissions. Tests exercise each target independently, date-only and combined saves, stale revisions, rollback, access restrictions and preserved check-ins.

See [editable preview scope](mission-editor-preview.md).

## Mission verification, December 30 UTC

Supabase TEST recorded the member app migration as `20261230094516_health_mission_schedule_targets`. The Cloud proxy returned 403 for the Netlify preview host. Chromium served the branch build on loopback and authenticated the assigned coach and member in separate sessions against hosted TEST. Both synthetic sessions signed out.

1. The coach saved just the start date, moving November 27 to December 9, 2026. Both roles reloaded the same mission. Day 34 became Day 22 and Day 40 moved to January 17, 2027.
2. The coach saved four distinct targets in one submission. Both roles reloaded and displayed the same four values. Days 10 and 20 were past, Day 30 was current and the Day 40 end goal was still ahead.
3. The member had zero editing controls. Separate member calls with a valid revision attempted a date change and target changes. Both received HTTP 403 with SQLSTATE `42501`. After each denial both roles reloaded the unchanged mission and the coach revision stayed fixed.

Ten reads include the baseline pair. All sixteen habit identities, titles, notes and completion counts matched throughout. The two prior check-ins retained their original dates and timestamps. The database showed one new date entry and four target entries, all from the assigned coach.

All 40 focused UI and packaging tests, 28 overlapping local-day and UI tests, 13 mission database tests and 12 isolated section tests passed. The main suite passed 328 tests after pretests of 9, 7 and 15. Syntax checks passed on 248 files. The native PostgreSQL 17.12 suite passed 588 tests across 46 files with pgvector 0.8.2. Chromium also passed at 390 and 1440 pixels with native and fallback field sizing. No V4 record or production data was changed.

## Verification record, December 28 UTC

[Draft #462](https://github.com/eaglevisiondigital/revitalizedacademy/pull/462) started at main `a102882`. Netlify reported [deploy 6b31bd0880525530a33dc17f](https://app.netlify.com/projects/revitalizedacademy/deploys/6b31bd0880525530a33dc17f) ready for `7d25ce8` with no production publish. The Cloud network policy blocked navigation to the [Staff Portal preview](https://deploy-preview-462--revitalizedacademy.netlify.app/portal/) and [member preview](https://deploy-preview-462--revitalizedacademy.netlify.app/member/). Signed-in verification on that hostname is outstanding.

Supabase TEST recorded the new migration as `20261228023617_held_roadmap_sections`. Authenticated users had no direct access to the private edit table. The anonymous role could not call the RPC. The versioned queue and an existing proof-only report were already present. No production database was changed.

Chromium served the PR build on loopback and signed in to hosted Supabase TEST with three existing synthetic accounts. The assigned coach made three saves on Day 32 in UTC. Eight reads across the two roles and three audit records confirmed the same mission, the same habit IDs and the saved changes. Two previous check-ins remained. An ordinary member request to the staff writer returned 403 with SQL state `42501`. A separate check with Chicago as the browser zone saw Day 31 while the coach saw Day 32. Both fell in the same ten-day milestone. Clock behavior was unchanged.

The Founder walk verified all 14 tabs, 38 editable text fields and 12 submitted answer blocks. One Cellular Hydration insertion changed 61 bytes. A new sign-in verified the same saved text. All other sections and the plan matched their original bytes. The report stayed HELD at version 3 with zero approvals and the same three history entries. Its concurrency revision advanced from 3 to 4. Database checks found no edits on the non-proof report. Nothing was sent. The test sessions signed out.

The main test command passed 328 tests plus pretests, syntax checks covered 247 files, and the native database runner passed 588 tests on PostgreSQL 17.12 with pgvector 0.8.2. The focused UI and packaging run passed 35 tests. All 12 isolated PostgreSQL section tests passed. Counts overlap. The repository contains no SOUL.md. New copy uses direct language, and the added lines contain no em dashes.

Before grading, repeat the two walks in the hosted browser once its hostname is allowed. Use only current synthetic grants and a HELD proof copy. Confirm the preview build receipt before signing in. Do not repeat a write on an ambiguous response. Read back the saved record first.
