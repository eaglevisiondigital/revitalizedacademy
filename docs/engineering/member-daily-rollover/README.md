# Member daily rollover · isolated preview

All three acceptance checks passed on synthetic records. The preview used the released Home and Habit Tracker scripts, Chromium 156 at 390 × 1100, Supabase JS 2.57.4 and a disposable PostgreSQL 17.12 database. The test controls both clocks and blocks external browser traffic. The session, HTTP transport, history query and unrelated widgets use fixtures. PostgreSQL runs the guarded migration, member and coach access checks, streak calculation, mission, habit writes and readbacks. This is local preview evidence. No hosted migration, deployment, member correction or merge occurred.

## What broke

The deployed Home sent a browser-local date to the dashboard. The mission read, milestone guards, start lock and check-in used the database’s UTC date. At 8 PM in Chicago on December 11, the database already saw December 12. A mission beginning December 11 displayed day 2 that evening, then day 2 again the next morning. The evening check occupied December 12’s key. An open tab also had no midnight refresh. The dashboard counted only days with **all** scheduled daily habits complete. Visits and the four separate mission checkboxes could leave a regular user at zero.

The database regression first reproduces day 2, a checked box and streak 0 with the original functions. Replaying the evening and morning against the new functions gives days 1 and 2, streaks 1 and 2 and an empty morning box with one completed day. The test uses the same original check-in throughout.

## Observed results

| Requirement | Result | Evidence |
| --- | --- | --- |
| Streak increases once per active day | PASS | The [evening visit](01-evening.png) showed 1. A [keyboard action after midnight](03-next-use.png) showed 2 before a new check-in. Reload stayed at 2. There were three distinct visit rows for December 9, 10 and 12. |
| Missed day | PASS | [December 11](05-missed.png) received no credit from an idle open page. [December 12](06-return.png) restarted at 1. The previous rule requires consecutive dates ending today with no grace period. The existing display caps at 30+. |
| Calendar mission | PASS | A December 9 start showed day 1 on December 9, [day 2 at midnight](02-midnight.png), day 3 on the missed date and day 4 on return. The day counter uses the local calendar date minus the start date plus one. A future start is upcoming, day 40 remains active, and day 41 is ended at 40. |
| Daily reset and history | PASS | Before midnight, Drink water was checked and Today’s Journey was 100%. At midnight all four mission inputs were unchecked, Drink water retained 1 of 10 days and Journey was 0%. [Habit Tracker](habits.png) showed 1/1 yesterday and 0/1 today. A delayed checked response from yesterday could not restore a mark. The only stored completion for each test habit remained on December 9. |

[Browser, overlay hashes, RPC dates and PostgreSQL readbacks](readbacks.json) include the reload and retained rows. The simulated boundary is December 10 at 06:00 UTC, midnight in America/Chicago. There was no page reload between the evening and midnight captures.

## Rules and historical records

- The first authenticated foreground visit to Home or Habit Tracker records the browser’s IANA zone. PostgreSQL supplies the instant and deduplicates by contact, user and calendar date. On an open page, an interaction can record use after midnight. The timer refreshes views without recording use. Time-zone changes update the active calendar. A member’s notification zone, then UTC, provides a fallback before a visit.
- Existing member-attributed app sessions and events, regular and mission check-ins, logged nutrition, workouts, progress, submitted check-ins, learning, messages and community activity contribute distinct dates on read. Unrelated users, assigned work and coach views cannot create visit credit. A visit to another route with no saved activity or session evidence cannot be reconstructed.
- The new mission key separates legacy UTC rows from local writes. The first observed zone projects an old row’s last update onto the local calendar. A local check or undo takes precedence. Competing old rows on one day resolve to the latest update. History only counts dates in the relevant milestone. Neither the migration nor the timer clears historical checks.
- No individual correction is expected for intact records. If a member still reports a discrepancy after release, compare the assigned start date, their actual historical zone and the original timestamps with the projected dates. The earlier upsert could have collapsed multiple actions into one row. Recover only independently evidenced actions under separate approval. A missing row or an assumed zone alone cannot prove a completion.

## Reproduce

Use Node 24, a disposable loopback PostgreSQL 17 cluster with a local postgres test administrator, Playwright and Chromium. The database test creates uniquely named databases and drops only those databases. Set `RVA_TEST_PGPORT` if the port differs from 55439. For browser proof, point `LOCKED` to the verified static tree of Netlify deploy `6b1dbe70b4c82cfb6f28643c` and `SDK` to the local `@supabase/supabase-js@2.57.4/dist/umd/supabase.js`. Set `CHROMIUM_PATH` if needed. Keep generated evidence and the overlay outside that tree.

```sh
npm ci --ignore-scripts
node --test tests/member-daily-rollover-db.cjs
node tests/member-daily-rollover-browser.cjs "$LOCKED" "$SDK" "$EVIDENCE"
node scripts/prepare-member-daily-rollover.cjs "$LOCKED" "$NEW_OVERLAY"
```

Nine database cases cover the pre-fix reproduction, gap, replay, partial activity, 30+ limit, spring DST, travel, legacy key collisions, stale check-in refusal, milestone transitions, coach access, invalid zones and member isolation. The ordinary repository suites passed 89 public tests and 447 backend tests. Office passed 104 with two older locked-snapshot cases skipped. All 126 JS syntax checks passed. JSR was unreachable. A temporary import map using the repository’s local runtime declarations allowed all 24 Deno entry points to check and 78 Edge tests to pass with the frozen lock. No dependency files changed.

## Release coordination

The base `d38ed72` omits the separately released member routes and Health Mission schema. The [forward migration](../../../supabase/environment-migrations/member-app/20261212235114_member_daily_rollover.sql) belongs only on the matching deployed schema. The shared preview has an older Home definition. Check function signatures, hashes and migration history on the approved target before release. Apply the migration transactionally before the client overlay. Preserve the full locked site, functions, redirects and headers. Never publish the overlay by itself.

The [builder](../../../scripts/prepare-member-daily-rollover.cjs) checks all five input digests. It applies the [behavior patch](../../../config/member-daily-rollover/serving.patch), bundles [the day observer](../../../member/member-day.js) into the two entry scripts, and changes only script versions in the HTML. The build refused changed inputs during testing. The shared Home and Habit Tracker assets must be reconciled with any newer member-shell or member-fix work before release. Keep the current navigation, layout and styling. If rollback is needed, revert serving assets first and preserve both key types and the compatible RPCs. Dropping the calendar marker would risk collisions.
