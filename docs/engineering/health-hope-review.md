# Health & Hope Live and member Events

## Staff and member paths

- **#2 and #15**. Sign in with event access, open **Health & Hope Live → Event Operations**, then select the number under **Registered**. The directory shows guests in the current staff member’s contact scope. Change **Event and date** or search by contact details. **View session history** opens the guest’s retained registrations across dates, even when the directory is filtered. Escape and Close return focus to the originating button.
- **#16**. A manager chooses **Event Operations → Edit session**, enters the speaker and story or topic, supplies a reason and saves. The session revision check and schedule change run in the same transaction as the speaker update. Use only copy approved for the public schedule. The event cards, registration page, guest history, member schedule and upcoming registration emails can show this text.
- **#28**. A manager opens **Scheduling → Group classes**, sets a start time in Eastern time, duration, repetition, optional final date and publication status. A member signs in and opens **Events** in the dock. This view combines published classes with published, unexpired Health & Hope sessions for the next eight weeks. Weekly occurrences follow Eastern calendar dates. Member reads exclude guest lists and joining details.
- **#3**. A recipient follows the private registration email link and chooses **Check in and join Zoom**. Staff can review the resulting count and source under **Verified Attendance → View session history**.

## Attendance and release boundaries

The new signal is an **email link check-in**. The existing signed Zoom webhook requires supported registrant and occurrence identifiers. The staff-managed shared Zoom URL cannot establish participant identity. An email check-in shows that someone with the private link used the button. Only Zoom join evidence or a host review can confirm actual presence. Earlier direct Zoom links cannot be backfilled.

A GET or email prefetch records nothing. The signed per-job link travels in the URL fragment. The confirmation page clears the fragment and uses a same-origin POST. The database checks the delivered job, registration, current published session revision, privacy hold and time window from 30 minutes before start to session end. Repeat clicks count once per registration and start time. A host-reviewed no-show takes precedence over a click, and a verified join supersedes it. Deletion of the registration cascades to its check-in.

The [environment migration](../../supabase/environment-migrations/hhl-preview/20261214173518_hhl_guest_sessions.sql) depends on the deployed HHL guest, privacy, delivery and [registrant](../../supabase/environment-migrations/hhl-preview/20261204014249_hhl_staff_registrants.sql) contracts, pgcrypto in the extensions schema and the current member gate. Verify migration history against that environment before any separately approved release. Deploy database changes before enabling the corresponding server and browser assets. Existing notification, registration and Zoom release controls remain in effect.

The isolated review handler uses an intercepted confirmation for a synthetic recipient, checks in through the same database function and stops before leaving the preview. The test mailbox and synthetic migrated-client access checks are preview-only. The normal member page and RPC retain the full member access gate. The review does not send external mail or open a Zoom meeting.

## Local verification

Run `node --test tests/health-hope-review.test.mjs tests/staff-session-runtime.cjs`. The browser and handler tests use synthetic sessions and intercept all outbound calls. With `@electric-sql/pglite@0.6.3` available in `NODE_PATH`, run `node tests/health-hope-review-db.cjs`. This disposable database supplies the older HHL contracts and exercises the migration, scoped reads, registration deletion, recurring dates and link checks.
