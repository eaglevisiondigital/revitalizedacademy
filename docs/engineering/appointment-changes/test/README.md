# Appointment reconciliation on RVA TEST

On December 29, 2026, Supabase installed the [compatibility migration](../../../../supabase/environment-migrations/rva-test/20261229133157_test_calendar_changes_compat.sql) on TEST `ferlxtisjxdvkjkgkqiy`. The [ledger comparison](migration-receipt.json) found all 389 original entries unchanged and one new entry, `20261229133157_test_calendar_changes_compat`. The SQL filename follows the version assigned by Supabase.

This branch already had the scoped edit function from #459 and the series, secondary email and prep-task mapping from #460. The [resulting schema](schema-after.json) retains both edit signatures and all five original series and recipient fields. The three new staff calendar fields follow those five fields. The member view excludes the secondary email. The installed file is a TEST-specific alternative to the standalone migration. Do not run both on this database.

## Signed-in walk

Chromium served the application built from `c810a8c` on loopback with hosted TEST Auth, PostgREST and PostgreSQL. The [receipt](walk.json) records script hashes, synthetic identity checks, Supabase request IDs, click destinations and sign-outs. The app used separate staff and member browser contexts. No mock API responses or payment operations were used.

The member's primary coach could view the calendar but received HTTP 403 on scheduling. Alex Testgarden, an existing synthetic owner, booked the consultation and served as its appointment coach. The member was Preview Paid Fixture, an existing synthetic account with active access. No role, enrollment, primary coach or access rules were changed to enable the walk.

| Check | Result | Evidence |
| --- | --- | --- |
| Edit | PASS | The [phone consultation](01-original.png) changed to [Zoom and RVA TEST Room 467](02-edit.png). Both were present [after reload](03-edited-reload.png). |
| Reschedule | PASS | [January 19 at 17:00 UTC moved to January 20 at 18:30 UTC](04-move.png). [Reload](05-saved.png) confirmed the new time and original ID. |
| Member Zoom | PASS | The [member](06-member-zoom.png) saw the changed booking, its notice and Join Zoom meeting. The member view returned HTTP 200 for the same appointment ID. |
| Coach Zoom | PASS | The [staff Meeting link](07-coach-zoom.png) and the member link both opened the exact saved Zoom URL, including its query string. |
| Calendar client name | PASS | The [calendar name](05-calendar-name.png) opened the [full record](06-calendar-record.png) for the expected contact. |
| People client name | PASS | The [directory name](07-people-name.png) opened the [same full record](08-people-record.png) with Back to People. |

Booking `8989a1bb-12ff-443e-9e55-133abe7fef09` remains scheduled for January 20, 2027 from 18:30 to 19:30 UTC. All three writes returned this ID. The browser intercepted both Zoom navigations before any external traffic. The record also showed an unrelated password-reset status warning. Contact ID, name, email and return route matched on both visits.

The [local replay](local-checks.txt) checked six existing calendar rows, two three-occurrence series, notifications and the original #467 tests. See [replay instructions](../../../../tests/backend/calendar-compat/README.md). No #434 shared files changed. There was no deployment, production migration, payment or merge.
