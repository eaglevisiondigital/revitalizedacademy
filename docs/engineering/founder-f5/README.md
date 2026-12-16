# F5 · Weekly check-ins and task assignment

## Using the Work Desk

Open **Coaching → Coach Work Desk**. Choose **Weekly check-in** to start a reminder for yourself. The shortcut preselects the staff recipient, weekly repeat and today’s weekday. Check or edit the title, recipient and weekday, then choose a start date and time. The form shows the first due date and time zone. Save Task creates the first occurrence. Completing it schedules the next one. Stop repeating leaves the current task open.

Use **Team Work → Assign** beside the task to give it to another eligible teammate. The dialog explains whether future occurrences will follow the assignment. Task History records the handoff. Use **Take It** to claim the task yourself.

**Privacy.** Staff can see the title in Team Work, so keep sensitive details in the client record. Choosing **Client** in Create Task deliberately puts the task in the member’s Messages. Those tasks remain with the client. Assigning a staff task never changes who owns a contact.

## What changed

The release at `48d0a0d` already included weekly scheduling, Take It, Assign and assignment history from #343. The new shortcut keeps a coach’s weekly check-in on the staff side by default. It disappears while a draft is open and respects management permissions. The Assign button now identifies the dialog it opens to assistive technology. No new database objects or grants.

## RVA Founder F5 local preview

The [Chromium test](../../../tests/backend/founder-work-browser.cjs) loads the Work Desk markup, styles and script. A local adapter supplies the staff identity and connects the page directly to the existing PostgreSQL views and functions under the authenticated role. Each test uses synthetic staff and rolls back. Hosted sign-in, PostgREST and live accounts are outside this check.

| Viewport | Original form | Shortcut | Weekly reminder | Assign | Following week |
|---|---|---|---|---|---|
| 390 × 844 | [Before](proof/390-before.png) | [Open](proof/390-shortcut.png) | [After](proof/390-after.png) | [Dialog](proof/390-assign.png) | [Team Work](proof/390-next.png) |
| 1440 × 960 | [Before](proof/1440-before.png) | [Open](proof/1440-shortcut.png) | [After](proof/1440-after.png) | [Dialog](proof/1440-assign.png) | [Team Work](proof/1440-next.png) |

The test enters Monday, March 12, 2035 as the earliest date and selects Tuesday at 9 AM in America/Chicago. The first due date is March 13. Alex Testgarden assigns the reminder to Morgan Testgarden and completes the first occurrence. Reopening Team Work shows one open check-in due March 20 at 9 AM, still assigned to Morgan. The test verifies Task History and queries the successor directly. Both viewport widths are checked for horizontal overflow.

The [PostgreSQL race test](../../../tests/backend/work-desk-concurrency.test.cjs) confirmed that simultaneous handoffs and completions committed one assignment and one weekly successor. Seven focused tests cover weekly creation, cancellation, UI permissions, stale assignments, assignment history, staff and member task boundaries, and a failed confirmation. For this run, both database tests ran individually in separate disposable copies of the local schema. Rerun from the repository root. The database command uses the [local backend gate](../../../supabase/SOURCE_RECOVERY.md), Playwright and Chromium. The comparison also needs commit `48d0a0d` in Git history.

```sh
node --test --test-name-pattern='Work Desk|Check-in shortcut|Weekly check-in|Assign|assign' tests/coaching-review.cjs
RVA_CHROMIUM_EXECUTABLE=/usr/bin/chromium RVA_WORK_DESK_PROOF=docs/engineering/founder-f5/proof npm run test:backend
```
