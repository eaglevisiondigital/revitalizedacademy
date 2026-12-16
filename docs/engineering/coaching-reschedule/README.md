# Reschedule a coaching meeting

In the client record, open **Coaching Sessions**, find the scheduled meeting and choose **Reschedule**. Changing the start moves the end by the original duration. Adjust the end if needed, then choose **Save new time**. **Discard changes** returns to the session without saving. Times use the staff member’s browser time zone.

## Local verification

Chromium exercised the actual booking, editing and Team Calendar scripts against loopback PostgREST 13.0.7 and a disposable PostgreSQL 17.12 database. The test supplies a signed synthetic coach and a client entry point. Hosted authentication and production were outside this local test.

| Check | Observed result |
| --- | --- |
| [Edit at 390 px](390-edit.png) | The scheduled March 12, 2035 meeting at 2 PM Central moved to March 13 at 3 PM. The end followed to 3:30 PM. |
| [Client reload at 1440 px](1440-rescheduled.png) | One session retained its ID, coach, client, format, agenda and meeting link. |
| [Calendar reload at 390 px](390-rescheduled-calendar.png) | The moved meeting appeared once with both times and the original link. |
| Database checks at both widths | One original insert, one update, one session, one calendar row and one Work Desk prep task due March 12 at 3 PM Central. |

The [unit tests](../../../tests/session-booking.cjs) cover duplicate submission, stale edits, lost confirmation, revoked permissions, switching clients and preserving the booking draft and private note selection. The [SQL tests](../../../tests/backend/team-calendar.sql) exercise capacity checks, the member write boundary and completed prep tasks. Run `node --test tests/session-booking.cjs tests/habit-coaching.cjs tests/release-338-assets.cjs` and `npm run test:backend`. The [browser runner](../../../tests/session-booking-browser.cjs) uses the [existing local booking setup](../founder-b3/README.md#reproduce).

## Release considerations

The authenticated portal updates only the start, end and update timestamp. It checks the original session ID, contact, coach, scheduled status, times and update timestamp. The existing database policies and capacity trigger apply. If the request times out the portal checks the same session once. It never makes a replacement booking.

The existing Work Desk trigger could add a reminder when the calculated prep time moved by five minutes or more. The [forward migration](../../../supabase/migrations/20261216105501_reschedule_coaching_prep.sql) moves a uniquely matched open system task in the same transaction. Historical tasks lack a session foreign key. The trigger checks client, coach, transaction timestamp and system task details, and skips ambiguous, missing or completed matches. These may require manual review. There is no backfill.

For a separately authorized release, reconcile the migration ledger, verify the existing trigger definition and release the trigger fix before the portal assets. The portal uses the existing release allowlist and reconciliation step. The migration has only been exercised in a disposable local database. No production deployment or provider change is included.
