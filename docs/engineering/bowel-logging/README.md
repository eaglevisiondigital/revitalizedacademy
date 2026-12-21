# Bowel movement logging

**Draft verification · December 21, 2026.** The browser walk used two synthetic hosted TEST accounts. The new entries lived in an isolated PostgreSQL 17 database. The hosted TEST migration and a fully hosted walk remain unverified.

## Browser evidence

Chromium loaded the branch build on loopback. The member and the assigned coach used separate sessions. The [selected request results](walk.json) identify the source of each response. The same entry ID appears on creation, edit, reload and coach review.

| Step | Observed result |
| --- | --- |
| [Save](01-saved.png) | On December 21, **Log now** saved one entry at 13:58 Chicago time. Type and note were empty. |
| [Edit](02-edit.png) | The member changed the time to 08:15, selected Bristol type 4 and added “TEST diary walk”. The database retained the original ID. |
| [History](03-history.png) | December 20 was empty. Returning to December 21 and reloading showed the edited entry. Both the 7-day and 30-day counts were 1. |
| [Coach review](04-coach.png) | The assigned coach opened **Review Nutrition → Bowel movements** in the contact drawer. The date, member time, type and note matched. The panel had no edit or delete controls. |
| [Delete](05-deleted.png) | The member confirmed deletion. The database returned no row and both counts fell to zero. [Reopening coach review](06-coach-empty.png) also returned no entries. |

## Verification boundary

- Hosted TEST handled sign-in, the existing diary, staff access and the nutrition review day. The member app used its existing nutrition access fallback after the contact lookup returned 404. Some unrelated content and library requests were unavailable. The walk blocked unrelated mutations and closed both sessions.
- The browser harness mapped the verified TEST identities and contact to synthetic fixtures for the four new RPCs only. A local PostgREST 12.2.12 server handled those HTTP requests using separate authenticated member and coach identities. The [migration](../../../supabase/environment-migrations/member-app/20261221183943_bowel_logging.sql) ran on the disposable database. The older repository fixture uses a test-only adapter from the nutrition membership lookup to its existing member access function.
- Six additional local HTTP checks ran while the entry existed. Another member saw zero rows and received 403 on the coach RPC. Coach save, delete and direct update each returned 403. Anonymous history returned 401. The row stayed unchanged.
- The hosted migration confirmation expired. No hosted migration, release or production change took place. The complete locked release assets were unavailable. The separate Meals surface has automated coverage, while the signed-in browser evidence covers the contact drawer.

## Access and date rules

**Log now** uses the device's current date and time, even while browsing history. **Add details** starts on the selected diary date. Counts include the selected date and the preceding 6 or 29 calendar days. Each entry counts separately. Coaches see the time the member entered.

Members use the diary access check and may change only their own rows. The server derives ownership. RLS requires an active coaching assignment, active member access and the existing scoped private health permissions for coach reads. Known minors and dependents without a recorded age are excluded from coach review. No staff permission defaults change.

## Repository checks

| Command | Result |
| --- | --- |
| `npm test` | 271 passed, including 5 member and 7 coach feature tests |
| `npm run test:backend` | 518 passed across 36 runs, including 18 logging and RLS tests |
| `npm run test:office-recovery` | 99 passed, 2 skipped for missing locked assets |
| `npm run check:js` | 221 files passed |
| `npm run build` | 399 files in the local build |

The member and coach tests also passed in a 34-test run with the existing nutrition review tests after the mobile label adjustment. Deno checked 24 Edge entry points and passed 78 tests using a temporary local mapping to the repository's runtime declarations. The standard frozen command could not fetch the JSR package manifest. No Edge code or package lock changed.

## Remaining verification

On an authorized isolated TEST deployment with the migration installed, repeat the five steps above with synthetic accounts and all four new RPCs pointed directly at hosted TEST. Confirm that the same row survives reload, that an unassigned staff account cannot read it, and that deletion clears both views. Keep production untouched.
