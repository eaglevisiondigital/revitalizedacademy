# Bowel movement logging

**Hosted TEST passed on December 21, 2026.** [PR #418](https://github.com/eaglevisiondigital/revitalizedacademy/pull/418) remains a draft. Chromium ran the [application at d85dd36](https://github.com/eaglevisiondigital/revitalizedacademy/commit/d85dd36cc4b1c8a941480ab55ba0b8fcf9efd937) from a local build. Hosted Supabase TEST handled authentication, the diary, coach review and all four bowel RPCs. No frontend deployment, merge or production change occurred.

## Browser evidence

The synthetic member and assigned coach used separate sessions. All 15 bowel requests during the walk returned HTTP 200. The [request log](walk.json) includes Supabase request IDs and the results for the single synthetic entry `619fee46-9277-43ff-8312-2ac474ac462b`.

| Step | Observed result |
| --- | --- |
| [Save](01-saved.png) | One tap saved an entry at 14:50 Chicago time on December 21. The first read showed an empty type and note. |
| [Edit](02-edit.png) | The member changed the time to 08:15, selected Bristol type 4 and added “TEST 418 diary walk”. The ID stayed the same. |
| [History](03-history.png) | December 20 was empty. Returning to December 21 and reloading showed the edit and counts of 1 in 7 days and 1 in 30 days. |
| [Coach review](04-coach.png) | **Review Nutrition → Bowel movements** in the contact drawer showed the same entry with its edited time, type and note. The section was marked read-only and contained no edit or delete controls. |
| [Delete](05-deleted.png) | The member confirmed deletion. Both counts returned to zero and stayed zero after reload. [Reopening coach review](06-coach-empty.png) showed an empty day. An independent TEST database query found zero rows. |

## Migration and access checks

- Supabase recorded the [migration](../../../supabase/environment-migrations/member-app/20261221183943_bowel_logging.sql) as `20261221204806_bowel_logging` on the non-default TEST branch `ferlxtisjxdvkjkgkqiy`. The ledger SQL and the PR file share SHA-256 `cf546dfc81d872ade7436adfb5df3259cfd6549e92dc6c03bcd792f51814bd4d`. The ledger version is the hosted apply time. The source filename retains its original timestamp.
- The new table started empty with RLS enabled and three policies. The authenticated role lacked direct insert, update and delete privileges. Anonymous users lacked table read and RPC execute privileges. The Supabase security advisor reported no findings naming the new objects.
- A fresh coach session read the assigned synthetic contact’s empty day with HTTP 200. The same request for a different synthetic contact without that assignment returned HTTP 403 and SQLSTATE `42501`. The walk and follow-up sessions signed out successfully.
- The [earlier local run](https://github.com/eaglevisiondigital/revitalizedacademy/blob/d85dd36cc4b1c8a941480ab55ba0b8fcf9efd937/docs/engineering/bowel-logging/README.md) separately verified blocked coach writes. The hosted walk verified read-only controls and assignment enforcement.

## What the walk covered

The harness forwarded browser API requests to the pinned TEST origin using the respective users’ sessions. It relayed the original response bodies, blocked unrelated mutations and used the installed Supabase browser library. All four new RPCs used hosted data and the original TEST identities. The existing nutrition contact lookup returned 404 and the access fallback succeeded. Some unrelated library and portal resources were unavailable.

The signed-in screenshots cover the contact drawer. Automated tests cover the shared component in both the drawer and Meals. The full locked release build and a remotely deployed frontend were outside this walk.

## Date and access rules

**Log now** uses the device’s current date and time. **Add details** starts on the selected diary date. Counts include the selected day and the preceding 6 or 29 calendar days. Each entry counts separately. Coaches see the time entered by the member.

The server derives ownership. Members can change only their own rows. Coach reads require an active assignment, active member access and existing private health permissions. The policy excludes known minors and dependents without a recorded age. No staff permission defaults changed.

## Checks on the tested application commit

| Check | Result |
| --- | --- |
| Frontend | 271 passed, including 5 member and 7 coach feature tests |
| PostgreSQL | 518 passed, including 18 logging and RLS tests |
| Office recovery | 99 passed, 2 skipped for missing locked assets |
| JavaScript syntax | 221 files passed |
| Local build | 399 files |

The [regression job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/50886555248) passed both frozen Deno commands. The separate [assessment check](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/50886555251) passed.
