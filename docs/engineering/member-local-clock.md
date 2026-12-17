# Member calendar boundaries · December 16, 2026

The new calls use the browser's IANA time zone and the server's statement time. Midnight means the start of the next civil date in that zone, including 23 and 25 hour days. The browser chooses its zone, so travel or a device setting change can change the active date. A submitted day on a current-day form must match the server calculation. No connection-wide time zone changes are needed.

| Surface | Previous boundary | Candidate behavior |
| --- | --- | --- |
| 40-day mission and its checkboxes | Database date, normally UTC | Mission day, active 10-day milestone, completion and save eligibility roll together at local midnight. Day 40 stays active through its last local evening. |
| Habit streaks and routine logs | Streaks already checked the device zone. Routine entries used an explicit date. Mission entries used UTC. | Keep the date-based log and use the same day and duplicate rules for mission totals and streaks. |
| Nutrition diary, meals, water and targets | Logged dates were explicit. Active target selection used the database date. | Local midnight moves the active target window. A selected diary date remains selected. Stored amounts and dates stay intact. |
| Member Advisor | Last seven complete Chicago days | Last seven complete local days. The independent staff digest retains its Chicago reporting boundary. |
| Challenge entries, member and creator | UTC on the form and server | Local date for manual progress, eligibility and today's value. A stale entry or revision requires a refresh. |
| Dashboard plan, workouts, progress and weekly check-in | Callers already supplied a date or device zone | Keep those server contracts. |

Scheduled appointments, activity timestamps, upload validation and staff reports are separate from the member's daily reset. This change does not reschedule them.

## History and access

No historical row is rewritten or removed. For old UTC mission check-ins, the reader follows the existing streak calculation and uses the update instant in the viewing zone. A member's original zone for these rows was never recorded, so a historical local date cannot always be recovered exactly. Multiple entries on the same civil day count once. A new explicit check-in or undo takes precedence. The private `local_calendar` flag in the key lets a new local entry coexist with an older UTC entry carrying the same date.

A successful zoned check-in stores the latest IANA zone on that private mission for staff's view of today. Until then staff use UTC. Reads do not write a zone. No zone is returned in the mission response. A recorded milestone stays locked even when the member is ahead of UTC. The original access checks still run. The new public functions are invoker-only, granted to authenticated users. A stale day or revision on a new call returns HTTP 409 so a client can refresh without a transaction retry loop.

## Managed PostgreSQL compatibility

Each of the eight public invoker functions saves the previous browser zone, sets a transaction-local value and restores the previous value before returning. A failed call rolls back the setting with the statement or exception block. The only function-level setting is the empty search path. This avoids a custom function-level setting that managed PostgreSQL can reject.

The TEST ledger combined the three changes in `20261217134441`. Its habit reader targets synthetic accounts, with a later TEST-only adjustment in `20261217134732`. Keep the standard prerequisite hash and authorization checks in release SQL. Do not replay the combined ledger or the three files on an already migrated database.

## Verification and release

Run `npm run test:backend` against the isolated loopback PostgreSQL harness. The local-days test uses synthetic rows, a minimal member activation and diary fixture, and schema-only mission functions absent from the September baseline. It checks opposite sides of the date line, both Chicago daylight-saving changes, mission transitions, undo, duplicates, old UTC credit, stale writes, private access, wrong actors, challenge roles, Advisor history and target windows. A local PostgREST smoke test also checked named argument resolution and the 409 response. These tests do not establish hosted behavior.

For a separately approved release, reconcile the schema and ledger before applying the following in order and then releasing the corresponding web client.

1. `supabase/migrations/20261216155251_browser_local_day.sql`
2. `supabase/environment-migrations/member-app/20261216155252_member_local_days.sql`
3. `supabase/environment-migrations/client-nutrition/20261216155320_nutrition_local_days.sql`

Review the check-in key rebuild and table lock in a maintenance window. Function body checks abort each transaction if the expected schema has drifted. Reconcile differences before retrying. Verify PostgREST schema reload, permissions and a hosted cross-midnight check before grading.

To roll back the UI, keep the forward SQL and use the preserved old signatures. Restoring the former primary key after local check-ins requires a reviewed reconciliation of collisions. Do not drop local rows or the calendar flag as an automatic rollback.
