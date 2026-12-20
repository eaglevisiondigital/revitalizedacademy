# Cancel one Health & Hope Live session

In **Health & Hope Live → Event Operations**, find the date and choose **Cancel session**. Check the Eastern date and time, enter the reason and choose **Confirm cancellation**. **Keep session** and Escape leave the schedule alone. Canceled dates stay under **Other Sessions**. The registered guest count still opens the list for that date.

## What already existed

Health & Hope Live has one weekly schedule. Each Thursday has a row in `private.hhl_sessions`. The original Thursday identifies the slot even if the start moves. Each registration points to that row. Each reminder belongs to a registration and a session revision. The weekly scheduler preserves a canceled date.

The old editor put Canceled in a status menu. The new button uses the saved session ID, revision, start, close, meeting identifiers and public note. An unsaved form cannot change the date in the cancellation email. Existing dates use the card action. A Thursday that has no row yet can still be skipped in Scheduling, with a separate date confirmation.

The staff route passes the signed-in user's token to `hhl_event_operations('session-save', …)`. The existing database checks require active Owner or Admin staff access, complete or waived onboarding, and CRM view and management permissions. This series has no separate owner column. The existing operation locks the session, checks the revision, stops old pending and leased jobs, queues cancellation notices, marks confirmed and pending registrations canceled and records the reason. No migration or permission change is needed.

## What guests see

Eligible guests receive a cancellation email with the date and Eastern time, a link to choose another free session and no joining link. For the test date, the subject is “Health & Hope Live canceled for Thursday, January 14, 2027 at 6:30 PM EST”. The email never includes the staff reason. Event consent, delivery blocks, privacy holds and notification settings still apply. An old registration link shows that the selected session is unavailable. No other date is selected for the guest.

## December 20, 2026 verification

The production check was read-only. The December 24 and December 31 occurrences were published for 6:30 PM Eastern. Each had zero registrations and zero reminders. Staging was checked for identity only. No release or real cancellation took place.

The [browser results](browser.json) and [database checks](evidence.json) cover **TEST Health & Hope Live | Owner cancellation | 20261220** on isolated TEST `ferlxtisjxdvkjkgkqiy`. All three dates start at 6:30 PM Eastern and close registration at 6:15 PM.

| Thursday in 2027 | Before | After |
| --- | --- | --- |
| January 7 | Published, one confirmed registration, one pending reminder | Unchanged |
| January 14 | Published, two confirmed registrations, one pending reminder and one leased reminder | Canceled, both registrations kept as canceled, both reminders canceled, neither leased, two cancellation emails queued |
| January 21 | Published, one confirmed registration, one pending reminder | Unchanged |

1. Chromium ran the candidate files and local application handler against TEST Auth and the hosted staff RPC. The review filtered the staff list to the three synthetic dates. Dismissing the [confirmation](dialog.png) sent no write.
2. A signed-in member sent the same cancellation request as the owner. TEST denied it with HTTP 403 and SQLSTATE 42501. The owner read back a published session at revision 1.
3. The signed-in owner confirmed January 14. TEST returned HTTP 200. The [refreshed cards](sessions.png) and a separate database read showed revision 2 and one owner audit entry. Both neighboring dates matched their original session, registration and job records. The comparison excludes state from registration hashes and status, revision and update time from the session's core hash.
4. The signed-out picker offered [all three dates before](before-picker.png) and [only January 7 and 21 afterward](after-picker.png). TEST keeps public registration off and its public RPC returns at most one date when enabled. For this check, the picker received the results of the production schedule selection run against TEST rows with registration assumed open. The hosted public endpoint itself returned an empty list. A separate TEST registration attempt with the gate open inside a rolled-back database block failed with `session_unavailable`.
5. Staff history reported cancellation. Joining information was denied. A synthetic admin passed the permission check and the database rejected the stale original revision. The successful cancellation used the owner account. TEST delivery remained off. No external email or Zoom action was attempted.

Run `node --test tests/health-hope-review.test.mjs` for the local regression checks. These cover the confirmation, permission failures, stale revisions, canceled history, picker and mail copy. They need no hosted credentials.
