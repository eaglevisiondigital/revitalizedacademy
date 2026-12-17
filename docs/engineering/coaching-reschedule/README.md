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

## December 16 hosted TEST readback

The new editor ran locally at commit `c3a99e9` with the isolated **hosted TEST** database and authentication. A second, fresh signed-in staff session on the existing [Netlify preview #301](https://deploy-preview-301--revitalizedacademy.netlify.app/portal/) read back the result without asset overrides. That earlier preview does not contain the new editor. A hosted click on the new control remains unverified.

Alex Testgarden created one synthetic 30-minute booking for Rowan Testgarden at 11 AM Central, then changed the start to noon. The original insert returned 201. The edit issued one PATCH and returned 200 for the same ID. Fresh reads showed no row at 11 AM, one at noon, one matching calendar entry and one matching preparation task. The client already had another meeting. Their total stayed at two after the edit. No migration ran on TEST. This same-day move was within 24 hours, so the independent local cross-day test above covers the trigger change.

| Candidate on localhost | Independent hosted readback |
| --- | --- |
| [Before](test-project/01-before.png) · [Edit](test-project/02-edit.png) · [Saved](test-project/03-saved.png) | [Client session after reload](test-project/06-hosted-session.png) |
| [Session after reload](test-project/04-reloaded.png) · [Team Calendar](test-project/05-calendar.png) | [Team Calendar after reload](test-project/07-hosted-calendar.png) |

The [test receipt](test-project/receipt.json) includes timestamps, synthetic row ID, counts, source hash and image hashes. The first calendar navigation timed out. Fresh read-only sessions verified the calendar without any additional booking or edit.
