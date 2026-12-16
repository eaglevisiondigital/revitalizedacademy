# Team Work task details

The Work Desk rendered the task title as plain text. Only the individual shortcut buttons had click handlers. The title now opens a native dialog with Enter or Space. Clicking anywhere else on the card opens the same dialog. Open Contact, Take It, Assign, Complete and Stop repeating keep their own actions.

## Evidence and preview walkthrough

Use an isolated preview with two eligible staff accounts and a synthetic linked follow-up. The [Chromium test](../../../tests/backend/founder-work-browser.cjs) uses the portal Work Desk, a simulated signed-in staff session and a local PostgreSQL connection in the authenticated role. The test recreates the page after each save and checks the saved row independently. Both viewport sizes use America/Chicago.

1. As Alex Testgarden, open **Coaching → Work Desk → Team Work**. Click the body of **Call about intake**. Confirm that the contact is Rowan Testgarden, status is Open, assignee is Alex Testgarden, and the due time is March 13, 2035 at 9 AM. Notes should read “Confirm the preferred call time.”
2. Choose **Morgan Testgarden** under Assigned to. Change the due date to March 14, 2035 at 3:30 PM and select **Save changes**. Reload Team Work. Focus the task title and press Enter. Confirm that Morgan and the new time persisted. The database row is still open and its due time is 20:30 UTC.
3. Select **Mark complete**. Reload Team Work and verify that the task has left the open list. Under **Task History**, find both the handoff to Morgan and the completion by Alex. The same row should retain Morgan, its edited due time and the completed status.
4. For hosted re-proof, also verify that the dialog’s contact button and the card’s Open Contact shortcut open the intended record. Confirm the follow-up appears completed there. Hosted sign-in and PostgREST require a separate check after the owner publishes.

The local walkthrough passed at both sizes. These screenshots use synthetic records.

| Viewport | Open task | Reload after save | History after completion |
|---|---|---|---|
| 390 × 844 | [Original](proof/390-detail.png) | [Edited](proof/390-detail-saved.png) | [History](proof/390-detail-history.png) |
| 1440 × 960 | [Original](proof/1440-detail.png) | [Edited](proof/1440-detail-saved.png) | [History](proof/1440-detail-history.png) |

## Access and release

The [forward migration](../../../supabase/migrations/20261216000038_save_work_desk_task.sql) adds a single public save command backed by a private function. It depends on the existing weekly work and assignment migration. Reconcile the target migration ledger and apply this new command before publishing the two Work Desk assets in a separately authorized release. Roll back the assets first if needed. No table changes or backfill.

- Staff need CRM view access. Editing requires CRM manage access and the relevant contact scope. The existing row security policy controls the task’s instructions. Notes are read-only and stay out of the member API.
- Save and Mark complete both include the current edits. The command locks the open row and compares the original assignee and due time. If either changed, refresh before retrying. Task assignment uses the existing scoped recipient checks and assignment history. It leaves contact and journey ownership intact.
- A client task stays assigned to its client. A weekly due edit moves the current occurrence and retains the recurring weekday, local time and time zone. Future occurrences follow the chosen assignee. History shows completed tasks read-only.

## Local reproduction

The [database gate](../../../supabase/SOURCE_RECOVERY.md) requires disposable loopback PostgreSQL 17 with pgvector. The browser run also needs Playwright, Chromium and commit `48d0a0d` for the pre-existing weekly reminder comparison. Choose a temporary screenshot directory outside the publish tree.

```sh
node --test tests/coaching-review.cjs
RVA_CHROMIUM_EXECUTABLE=/usr/bin/chromium RVA_WORK_DESK_PROOF=/tmp/rva-team-proof npm run test:backend
```

The [UI checks](../../../tests/coaching-review.cjs) cover isolated shortcut clicks, safely rendered notes, role boundaries, sign-out during a read, duplicate submits, stale data and timestamp precision. The [database checks](../../../tests/backend/coaching-review.sql) exercise assignment and activity history, contact scope, denied recipients, client-only tasks, stale updates, completion attribution and recurring tasks.
