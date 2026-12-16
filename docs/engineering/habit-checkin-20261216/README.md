# Habit edit and check-in · December 16

**Partial proof.** Chromium ran the candidate tracker from `219e7fd` and staff coaching from `c3a99e9` on localhost, connected to the isolated hosted TEST project. The member used the migrated-member access and check-in functions from the [existing TEST build](../../../scripts/build-justyn-preview.cjs). The reader was `get_my_habit_progress`. These checks do not establish production access, a paid membership or a hosted frontend result.

The synthetic owner created one daily habit for an assigned synthetic member, Morgan Testgarden, then used **Edit habit** to change the target from one walk to two. The member signed in separately, saw the new target and completed it once. The check ran December 16 from 11:15:01 to 11:15:17 UTC with the browser set to America/Chicago.

| Step | Result |
|---|---|
| Owner creates the daily habit | One insert, HTTP 201 |
| Owner edits that assignment | One `edit_coaching_habit` call, HTTP 200 |
| [Before the check-in](before.png) | 2 walks daily, 0 of 1 complete, 0-day streak, Level 0 |
| Member checks in | One `review_sync_my_habit_checkin` call, HTTP 200. The tracker showed a 1-day streak and Level 1. |
| [After a full page reload](reload.png) | 1 of 1 complete, 1-day streak, Level 1 and one completed entry in the weekly history |

The [separate retry regression](../../../tests/member-habit-checkin.cjs) simulates a failed response while the tab redraws. It checks the visible button and reuse of the request key. The hosted TEST check above exercised the success path only.
