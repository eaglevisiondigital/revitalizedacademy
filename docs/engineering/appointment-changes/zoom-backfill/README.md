# Existing Zoom bookings on RVA TEST

**The local rollback proof passed. Hosted TEST remains unproven.** On January 1, 2027 at 07:34 UTC, RVA TEST Auth and REST returned HTTP 522. The request IDs were `01a2d02b-465e-72f7-808d-074cae1f1b5a` and `01a2d02b-465e-7838-ab8b-819848c914b7`. The migration ledger also timed out. No hosted count is available.

## Results for DT

The [redacted local receipt](local-evidence.json) covers the original synthetic pair from the [#487 signed-in proof](https://github.com/eaglevisiondigital/revitalizedacademy/blob/4c8e7c10159fc928b477ff51beba2940e406fcc5/docs/engineering/appointment-changes/zoom-defaults/signed-in-local.json). The coach had a saved personal room. Both booking rows were blank before the fix for new appointments was installed.

| Stage | Result on the local TEST calendar replay |
| --- | --- |
| Read-only count | One appointment and its linked coaching session qualified. These are two records for one booking. |
| Temporary update | Both stored URLs matched the assigned coach's personal room on fresh reads. A repeat scan found zero eligible records. |
| Notice impact | The existing triggers created four replacement notices and four delivery jobs inside the transaction. |
| Rollback | The booking and queue snapshots matched the originals. A separate read found the same two blank rows and identical plan fingerprint. |

**Decision for David.** A committed update with these triggers could notify clients, coaches and secondary recipients again. Decide whether any approved repair should reissue notices and whether to include past appointments still marked scheduled. This draft provides a rehearsal only. No delivery jobs from the rehearsal persist.

## Eligibility

The [selector](../../../../scripts/appointments/zoom-candidates.sql) reads both source tables because the calendar can hide an appointment behind a linked session. Counts are per row. It considers scheduled Zoom bookings with a finite start time and a null or whitespace-only URL, including standalone calendar sessions. The report counts past scheduled rows separately. Cancelled sessions are ignored. A session with no format can inherit Zoom from its linked appointment.

Only the assigned coach's personal room is eligible. An existing nonblank link is never overwritten. A missing room is counted separately. Mismatched clients or coaches, multiple active sessions, conflicting URLs and mixed formats or statuses are held for review. The link uses the actual appointment ID. A reschedule can legitimately change the session time.

## Hosted TEST procedure

1. Target Supabase TEST `ferlxtisjxdvkjkgkqiy` only. Verify the #467 compatibility ledger entry and the [#487 population migration](https://github.com/eaglevisiondigital/revitalizedacademy/pull/487) named `coach_zoom_booking_defaults`. The backfill is independent of the default migration list.
2. Run `node scripts/appointments/zoom-backfill.cjs` to print a read-only query. Execute the printed SQL on TEST. Record the counts and the returned plan fingerprint. This command makes no connection.
3. Run `node scripts/appointments/zoom-backfill.cjs --prove <plan>` with that fingerprint. Send the entire generated SQL as one TEST `execute_sql` call. A stale plan aborts. All updates, temporary objects and ordinary notice effects occur in an inner PostgreSQL transaction that always rolls back. The proof compares booking and queue state again before returning counts. There is no commit mode.
4. Repeat the dry run independently and compare counts and fingerprint. Zero candidates alone cannot establish a positive proof. If no rows qualify, rehearse a synthetic legacy pair in an isolated rollback transaction and report the fixture separately from the unmodified count. Withhold meeting links and credentials.

The [database regression](../../../../tests/backend/zoom-backfill.test.cjs) runs in `npm run test:backend` and can also run on the [combined TEST calendar fixture](../../../../tests/backend/calendar-compat/README.md). It tests a changed plan, unrelated clients and coaches, protected links, non-Zoom bookings, absent rooms, single and linked sessions, repeat selection and full restoration of bookings, notices, delivery jobs, tasks and coaching credits.
