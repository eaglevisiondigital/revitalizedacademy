# December 26 coach changes

These changes require a TEST preview. No grants or synthetic accounts are included in the migrations. An active staff role alone does not grant access to any new data.

## Changes and checks

| Item | Implementation | Local checks |
| --- | --- | --- |
| 1 | The Team Calendar and the client's Coaching panel share an editor. Scheduled appointments retain their IDs, client, coach, session number and history. A click on a client name opens their contact drawer. Details remains available by button or card. | Both appointment types, same-ID edit, stale revision rejection, preserved duration, contact navigation, permission loss and read-only mode. |
| 2 | An owner or admin with staff and coaching management and full contact scope may share a coach's calendar and active roster with a named staff seat. Shared views show names, types and times only. Managers can switch the active primary client's coach. | Synthetic owner, assigned coach, second coach and member. Verified grant, use, revoke, denied member and delegated writes, assignment synchronization, stale update rejection and direct update guard. |
| 5 | A scoped coach with completion visibility can change the current milestone, including non-negotiable habits, focus areas and recommendations. The client sees the saved guidance. Each change records the previous wording privately. Existing check-in credit stays attached to the same habit ID. | Editing after a check-in, retained credit, member readback, stale version, elapsed stage, unauthorized actor, oversized field and start-date rejection. |

For item 2 the team is the active client roster of the named coach. The grant confers no other permissions. Existing CRM and coaching access are independent. The staff member needs active onboarding, contact scope and both contact and coaching read access. Assignment uses the established membership and conversation triggers. Existing appointments and previously assigned work stay with their booked staff. Health history does not become visible through sharing.

## TEST prerequisites

Review the TEST ledger first. Only the forward calendar migration belongs to the main migration track. The active mission migration belongs to the optional member-app track after the released multiline and member local day migrations. It checks the deployed snapshot and editor definitions and stops if either differs. Never replay the recovered baseline or load the local fixtures into a hosted environment.

* `supabase/migrations/20261226144145_scoped_coach_calendar.sql`
* `supabase/environment-migrations/member-app/20261226144147_active_health_mission.sql`

Use an isolated staging preview with synthetic mode and Supabase project `ferlxtisjxdvkjkgkqiy`. Record the preview URL, deployed commit, role, time and request IDs for each walk. Exclude credentials, personal data and private meeting links from evidence.

## Hosted acceptance

Use separate signed-in contexts for a synthetic owner, an assigned coach with health completion access, and a second scoped coach. Use a dedicated synthetic primary client with an active mission and a single scheduled Phone session with the first coach on the chosen date. Use separate test clients if running the items out of order. A successful local test never satisfies this walk.

1. **Item 5.** As assigned coach, open Calendar, choose the appointment date and click the client name. Confirm the client in the drawer. Open Manage Coaching and expand 40 Day Health Mission. On the current milestone change one non-negotiable, Focus areas and Recommendations. Save, reload, reopen and check all three fields. Confirm the start date, previously checked habit ID and check-in count are unchanged and the earlier milestone remains locked.
2. **Item 2.** As owner, open Calendar, then Shared calendars and teams. Choose the first coach and second staff seat. Confirm the grant. As the second coach, open the same date and expand Shared calendars and teams. Confirm the synthetic client in both the roster and schedule. Revoke the grant as owner, then refresh as the second coach and confirm the shared section is empty. As owner, click the client's name, open Manage Coaching and change Primary coach to the second coach. Confirm and check the new Assignment in the drawer. Reopen the client, restore the first coach and check again.
3. **Item 1.** As assigned coach, open Calendar and choose the existing appointment. Use Edit or reschedule to change Phone to In person and save. Reopen, choose another time and save. Reload and verify the new time and format on the same appointment ID. Click the client's name and verify the correct contact drawer opens. Check the coaching panel can also open that booking.

The Playwright helper `tests/coach-acceptance-hosted.cjs` exports a function accepting `{base,login,fixture,save,item}`. The private TEST runner provides `login(key)` returning an already signed-in Playwright page, and `save(name,png)` to save cropped synthetic screenshots outside the repository. The fixture supplies `owner`, `coach` and `delegate` with synthetic `id`, `name` and `email`, `member` with `contact`, `name` and `email`, `mission` with its ID and `appointment` with `id`, `start` and `next` as local datetimes at minute precision. Run 5 and 2 before 1 on a shared fixture. The appointment and mission edits persist on the disposable TEST fixture. Inspect any interrupted grant or reassignment before retrying. The helper records successful HTTP responses and screenshot times only when the steps run.
