# Appointment changes and client records

[December 29 TEST migration and signed-in evidence](test/README.md) cover the branch with #459 and #460 already installed. The original loopback walk below used the standalone migration.

## Scope

Staff can open **Details** in Team Calendar, then **Edit** or **Reschedule**. The client name opens the full staff record. People keeps the quick contact drawer for clicks elsewhere on a row. Both name links use a contact UUID and return to the originating workspace.

Edits preserve the original ID and the client. Standalone consultations and application interviews can change type. A linked journey step owns its type, and a coaching session owns an entitlement reservation in a separate table. Neither can be reclassified safely as an independent hold. The dialog explains these limits. Coaching sessions and converted requests appear as a single slot.

Members with active access can propose a time in **Coaching > Appointments** or **Next Appointment**. The existing slot stays booked until a coach accepts the current request. Another proposal replaces the pending one. Changing the original start or ending an appointment clears its proposal. Reassignment moves the proposal to the new coach.

## Data and access

[The migration](../../../supabase/migrations/20261228185445_calendar_changes.sql) adds location data and a single pending request per appointment. Staff save with the appointment version they read. The database locks the appointment, checks role, contact scope and capacity, and updates the existing row. Member requests are limited to the signed-in member’s upcoming appointments. Acceptance takes the request ID and uses the saved time and duration. Active request replacements, invalid staff assignments, stale edits and capacity failures are covered in [the database suite](../../../tests/backend/calendar-changes.test.cjs).

Bookings and changes share the same notice trigger for active, claimed client accounts and eligible assigned staff. It retires old links, reminders and queued delivery jobs. Fresh notices use the existing channel preferences. The coach notice uses the staff account and never takes the client’s SMS destination. The member booking list and Team Calendar read the recipient's own notices. External delivery was disabled in TEST.

The member page and its message excerpt helper build on the Coaching files from [draft #434 at 860cf7b](https://github.com/eaglevisiondigital/revitalizedacademy/tree/860cf7b5700d270d311e64767cf91685fbc5e047/member/coaching). Main linked to that route but omitted the files from the checkout. Keep the reschedule controls and appointment list when reconciling the two drafts. This change leaves both messaging inboxes alone.

## Signed-in local TEST walk

Chromium used isolated browser contexts with real password forms, Supabase Auth, PostgREST and a disposable PostgreSQL 17 database. The [calendar fixture](../../../tests/backend/team-calendar-fixture.sql) and [member fixture](../../../tests/backend/calendar-changes-fixture.sql) supply synthetic users. The latter isolates billing eligibility on loopback. Tests use the actual authorization checks, views, triggers and RPCs. The browser loaded the checked-in pages with the pinned SDK served locally. Unrelated archived assets and optional primary coach and conversation endpoints were unavailable.

| Step | Result | Evidence |
| --- | --- | --- |
| Edit and reassign | PASS | The [owner](02-edit.jpg) changed a phone consultation to an application interview with Calendar coach, TEST Room 2 and a Zoom URL. |
| Reschedule in place | PASS | Calendar coach changed January 11 at 10:00 UTC to [January 12 at 14:30 UTC](05-saved-on-reload.jpg). The reloaded appointment kept its original ID. |
| Booking notices | PASS | [Coach](06-coach-notice.jpg) and [member](07-member-notice.jpg) saw the same time. The database queued both email jobs. |
| Request a new time | PASS | The [member proposal](08-pending.jpg) left January 12 booked. The [coach accepted](09-coach-request.jpg) January 13 at 16:00 UTC. The [reloaded member page](11-member-accepted.jpg) showed the new time. |
| People and Calendar | PASS | [People](12a-people-source.jpg) and [Calendar](13a-calendar-source.jpg) opened the [same full record](12b-people-record.jpg). An owner repeated both checks for [a second client](15b-calendar-record.jpg) and checked the name inside the detail dialog. |

[The signed-in receipt](signed-in.json) records the original booking, edits, proposal, acceptance, notices, queued emails and five identity checks. Each click was checked against the requested contact UUID, returned database ID, full name and email. The review used synthetic accounts only. No remote migration or publication was performed.
