# Existing Zoom bookings on RVA TEST

**Hosted TEST passed on January 2, 2027 at 07:38 UTC.** The [redacted receipt](hosted-test.json) records the aggregate reads, both rollback checks and the queue fingerprints for replacement TEST `bbpcaewczdovasqofhpo`. No backfill was committed.

## Hosted results for DT

| TEST population | Eligible records | Replacement notices | Delivery jobs added | Push jobs added |
| --- | ---: | ---: | ---: | ---: |
| Existing TEST bookings | 0 | 0 | 0 | 0 |
| One synthetic future appointment with a linked session | 2 | 4 | 4 | 0 |

The synthetic coach and member each qualified for a notice on both records. The four original booking notices and their four queued email jobs were already present before the rehearsal. The table counts only the additional notices and jobs created by filling the two blank links. Both links exactly matched the saved room and a repeat scan found zero eligible rows.

The inner rollback restored both empty links and the original queue. The outer rollback removed all synthetic data. A separate read found the same empty plan and the same five pre-existing notices, five delivery jobs and zero push jobs, with an identical queue fingerprint. No rehearsal jobs reached a dispatcher. This measures a single fixture under TEST settings. Production counts and recipient preferences were not inspected.

**David's decision remains open.** DT recommends limiting any future repair to upcoming bookings and suppressing replacement notices entirely. This proof measured the normal triggers with no suppression.

## Earlier local results

The [redacted local receipt](local-evidence.json) covers the original synthetic pair from the [#487 signed-in proof](https://github.com/eaglevisiondigital/revitalizedacademy/blob/4c8e7c10159fc928b477ff51beba2940e406fcc5/docs/engineering/appointment-changes/zoom-defaults/signed-in-local.json). The coach had a saved personal room. Both booking rows were blank before the fix for new appointments was installed.

| Stage | Result on the local TEST calendar replay |
| --- | --- |
| Read-only count | One appointment and its linked coaching session qualified. These are two records for one booking. |
| Temporary update | Both stored URLs matched the assigned coach's personal room on fresh reads. A repeat scan found zero eligible records. |
| Notice impact | The existing triggers created four replacement notices and four delivery jobs inside the transaction. |
| Rollback | The booking and queue snapshots matched the originals. A separate read found the same two blank rows and identical plan fingerprint. |

## Eligibility

The [selector](../../../../scripts/appointments/zoom-candidates.sql) reads both source tables because the calendar can hide an appointment behind a linked session. Counts are per row. It considers scheduled Zoom bookings with a finite start time and a null or whitespace-only URL, including standalone calendar sessions. The report counts past scheduled rows separately. Cancelled sessions are ignored. A session with no format can inherit Zoom from its linked appointment.

Only the assigned coach's personal room is eligible. An existing nonblank link is never overwritten. A missing room is counted separately. Mismatched clients or coaches, multiple active sessions, conflicting URLs and mixed formats or statuses are held for review. The link uses the actual appointment ID. A reschedule can legitimately change the session time.

## Hosted TEST procedure

1. Target Supabase TEST `bbpcaewczdovasqofhpo` only. Verify restore batch `20270102005026_rva_test_main_33f9112_restore_03` contains main's `20261228185445_calendar_changes.sql`. The [#487 population migration](https://github.com/eaglevisiondigital/revitalizedacademy/pull/487) is installed as `20270102073603_coach_zoom_booking_defaults`. Verify its ledger hash and enabled triggers. Do not apply a second calendar migration or reinstall #487. The rehearsal adds no permanent objects.
2. Run `node scripts/appointments/zoom-backfill.cjs` to print a read-only query. Execute the printed SQL on TEST. Record the counts and the returned plan fingerprint. This command makes no connection.
3. Run `node scripts/appointments/zoom-backfill.cjs --prove <plan>` with that fingerprint. Send the entire generated SQL as one TEST `execute_sql` call. A stale plan aborts. All updates, temporary objects and ordinary notice effects occur in an inner PostgreSQL transaction that always rolls back. The proof compares booking and queue state again before returning counts. There is no commit mode.
4. Repeat the dry run independently and compare counts and fingerprint. Zero candidates alone cannot establish a positive proof. If no rows qualify, rehearse a synthetic legacy pair in an isolated rollback transaction and report the fixture separately from the unmodified count. Withhold meeting links and credentials.

The [database regression](../../../../tests/backend/zoom-backfill.test.cjs) runs in `npm run test:backend` and can also run on the [combined TEST calendar fixture](../../../../tests/backend/calendar-compat/README.md). It tests a changed plan, unrelated clients and coaches, protected links, non-Zoom bookings, absent rooms, single and linked sessions, repeat selection and full restoration of bookings, notices, delivery jobs, tasks and coaching credits.
