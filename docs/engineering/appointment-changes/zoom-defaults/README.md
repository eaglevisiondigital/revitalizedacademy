# Recurring Zoom links on new bookings

**Hosted RVA TEST is blocked.** The signed-in proof below used a local replay of the TEST calendar schema with #459, #460 and #467 compatibility. The [candidate migration](../../../../supabase/environment-migrations/rva-test/20270101062749_coach_zoom_booking_defaults.sql) is outside the default migration sequence. No hosted migration, backfill or production write occurred.

## What the check established

A synthetic coach saved a personal meeting link. A different synthetic staff account created a scheduled Zoom appointment. The coach created a coaching session referencing that appointment ID. Both requests omitted the meeting URL. After each creation, fresh reads compared the two stored fields with the coach's saved value without printing it. The check required an exact appointment ID, contact and coach match.

| Local check | Appointment URL | Linked session URL |
| --- | --- | --- |
| Original pair before installation | Absent | Absent |
| New pair after installation | Exact match | Exact match |
| Original pair after installation and new bookings | Still absent | Still absent |

The [signed-in API receipt](signed-in-local.json) records the IDs, comparisons and 30 HTTP results from local GoTrue and PostgREST. The coach and member each saw one calendar entry for the linked pair. A separate call to `schedule_calendar_appointment` with a null meeting URL stored the coach’s URL on the consultation. The first confirmation of an unscheduled request also populated the URL.

The [database regression](../../../../tests/backend/coach-zoom-defaults.test.cjs) exercises the candidate inside a rolled-back transaction. Its [TEST schema replay](calendar-replay.json) also verifies that rotating the coach's link before inserting a session preserves the original appointment URL. Phone calls, a coach without a link, personal versus group selection, explicit URLs, removal on edit, rescheduling, booking notices and an unrelated member are covered.

## Scope and backfill decision

- On first scheduling of a Zoom booking, the database looks up the assigned coach's personal row in `staff_zoom_links` if the caller supplies no meeting URL. An existing explicit link wins. An unscheduled request receives no link.
- For a new linked session, the matching Zoom appointment's stored URL takes precedence over the coach's current default. A scheduled standalone Zoom session can use the coach's default directly. The trigger runs with the caller's database privileges before the existing notice triggers.
- This change fills URL fields. The caller still provides `coaching_sessions.appointment_id` when linking a session. Booking a consultation does not create an extra coaching session, task or credit. The calendar booking RPC continues to create one row per occurrence. Inserting both records independently still runs each record's existing booking notices.
- The existing staff picker sends null for “No meeting link.” On a new Zoom booking, null now means use the saved personal room if available. The picker label is unchanged in this database-only draft. Staff can still supply a custom link or clear a saved link on edit.
- **A separate backfill is required for existing scheduled records.** Installation and subsequent changes to personal links leave those rows untouched. DT should decide the eligible dates and how to handle existing booking notices before any repair. Ordinary booking updates can regenerate notices. No repair is included.

## Verification boundary

The TEST branch `ferlxtisjxdvkjkgkqiy` returned HTTP 522 for both Auth health and a zero-row appointment query on January 1, 2027 at 06:33 UTC. Request IDs were `01a2cff3-7b80-79de-b0fd-66fe675bdcd9` and `01a2cff3-7b7f-779c-b96c-9ed4b4418199`. SQL and migration history reads timed out. The hosted check remains pending.

For local repetition, run `npm run test:backend` on the project's loopback PostgreSQL fixture. To test the combined calendar, start with the [compatibility replay](../../../../tests/backend/calendar-compat/README.md) after the compatibility SQL. Run `node --test tests/backend/coach-zoom-defaults.test.cjs` on that fixture. It installs the new triggers inside its own transaction and rolls back the fixture and triggers together.
