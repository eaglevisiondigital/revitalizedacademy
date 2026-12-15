# B3 · Coaching session confirmation

## What happened

[The older handler](https://github.com/eaglevisiondigital/revitalizedacademy/blob/97799e7/portal/portal-coaching.js#L881-L921) read `event.currentTarget` after the insert finished. The browser had already cleared it, so resetting the form threw and left “Scheduling session…” on screen. [The earlier investigation](../justyn-round2/README.md#1-scheduling-and-capacity) reproduced that failure. Commit `6698bab` already captured the form and bounded the wait. We cannot infer whether Justyn’s original request committed.

The remaining failure is a dropped write response. Even on `48d0a0d`, a saved session could appear to be missing until the coach checked Team Calendar or retried. The form now reserves three seconds of the original 15-second limit for a read by request ID, contact and creator under the same staff permissions. A matching scheduled session confirms the booking without a second write. A failed or mismatched read retains the draft and re-enables the button. An unchanged retry in the same open record keeps the request ID.

## Local preview

**RVA Founder B3** uses the portal coaching and calendar scripts, HTML and CSS in Chromium, Supabase JS 2.57.4, PostgREST 13.0.7 and disposable PostgreSQL 17.12. The runner restores all 44 migrations in a fresh database, clears synthetic booking and prep rows between cases and uses the shared [Team Calendar fixture](../../../tests/backend/team-calendar-fixture.sql). The signed, short-lived test identity belongs to the assigned coach. The harness supplies the already signed-in portal shell, contact selection and dashboard callback. The database enforces permissions. The run excludes hosted Auth, email, external Zoom services, production and real client records.

For the comparison, Playwright forwards the booking request, checks the database response, then withholds that response from the page. Both versions use the same fault and the same appointment. The normal case delivers the response unchanged.

| Viewport | Base with lost response | Recovered | Normal response | Calendar after reload |
|---|---|---|---|---|
| 390 × 844 | [Before](proof/390-before.png) | [After](proof/390-after.png) | [Saved](proof/390-normal.png) | [Calendar](proof/390-calendar.png) |
| 1440 × 960 | [Before](proof/1440-before.png) | [After](proof/1440-after.png) | [Saved](proof/1440-normal.png) | [Calendar](proof/1440-calendar.png) |

## Checks

The [browser receipt](proof/receipt.json) records the results of the comparison. The assigned coach booked a Zoom session for Rowan Testgarden on March 12, 2035, from 2 to 2:30 PM in America/Chicago. The script verified the meeting URL, agenda, staff identity and duration, then reloaded the client record and refreshed the calendar. Each run produced one HTTP 201, one session, one calendar entry and one Work Desk prep task. On the dropped-response path the base displayed an unconfirmed save. The updated form showed the saved session automatically after one lookup. Ordinary responses took no extra query.

The timing measures the Playwright click through the visible status, including browser scheduling under concurrent load. The 12 + 3 second budgets apply to the network operations. An overloaded browser can observe the status later. The **17 passing focused tests** include duplicate clicks, rejected inserts, a stalled read, contact changes, missing read access, an unconfirmed retry, habit visibility and the release builder. The [calendar SQL regression](../../../tests/backend/team-calendar.sql) passed in the restored database, including limits and contact authorization.

## Reproduce

Use a disposable loopback PostgreSQL 17 cluster with the extensions from [source recovery](../../../supabase/SOURCE_RECOVERY.md), PostgREST 13 on PATH, Playwright and Chromium. Run from the repository root after installing dependencies. The test creates and drops its own databases, defaults to PostgreSQL port 55439 and binds PostgREST to loopback port 55463. Set `RVA_TEST_PGPORT` and `RVA_POSTGREST_PORT` if needed. Setting `RVA_BOOKING_PROOF` also runs the comparison against Git commit `48d0a0d`.

```sh
node --test tests/session-booking.cjs tests/habit-coaching.cjs tests/release-338-assets.cjs
RVA_CHROMIUM_EXECUTABLE=/usr/bin/chromium RVA_BOOKING_PROOF=docs/engineering/founder-b3/proof \
  node tests/session-booking-browser.cjs
```
