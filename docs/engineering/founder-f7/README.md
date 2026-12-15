# F7 · Edit a course module

Staff with learning management access can open **Help → Courses and Content → Edit a course module → Open Courses**. Choose **Build Course** on the appropriate course, then **Edit Module**. Change its title, description or order and choose **Save module**.

The existing #342 editor updates the module in place. The staff Help Center had guidance on creating lessons but no path to that editor. Searching for “How do I edit a module?” now returns a dedicated article. Its shortcut checks the current staff session and `learning.manage` again on click. Readers without this permission see the instructions only.

When a module changes position, the builder previously reset the Add Lesson dropdown to the first item. It now preserves the selected module ID so work in progress stays with the intended module. A staff access failure closes the editor and clears its contents.

## Local preview

Founder F7 runs in Chromium at the intercepted host `founder-f7.test`. The browser uses the portal HTML, styles, Help, navigation and Course Builder scripts. Staff sessions, article responses and course rows use disposable fixtures. No request reaches a hosted service.

| Check | 390 × 844 | 1440 × 1000 |
| --- | --- | --- |
| Help search at `48d0a0d` and new guide | [Before](help-before-390.png) · [After](help-after-390.png) | [Before](help-before-1440.png) · [After](help-after-1440.png) |
| New module and draft lesson, then saved edit and reopened course | [Before](builder-before-390.png) · [Save](saved-390.png) · [After](builder-after-390.png) | [Before](builder-before-1440.png) · [Save](saved-1440.png) · [After](builder-after-1440.png) |

The builder comparison follows one module before and after editing on this branch. The browser created **Evening routine**, added **Small steps**, renamed the module **Morning routine**, changed its description and moved it from order 3 to 1. Reopening the course showed the updated module and the same attached draft. One update was recorded. The separately selected lesson destination stayed **A steady start**.

## Local permissions check

The existing lifecycle policy permits either an active staff session or full member access. A separate module policy checks the learning permission, which can still be set by an old staff override. In the disposable PostgreSQL 17.12 database, an inactive coach with an active paid membership and a retained override changed one module before the fix.

The [forward migration](../../../supabase/migrations/20261215171936_active_course_module_authors.sql) adds restrictive insert and update policies only for course modules. Both use the existing content author check. Repeating the test left the published module readable but updated zero rows and denied creation. The owner still created and edited the module. Member, support, pending and inactive fixtures could not write. A stale save left the first change intact. The original lesson and its published status remained attached. No role grants, read policies or existing data changed.

## Checks

All 18 focused checks passed. The 15 DOM and Help service checks, one Chromium walkthrough and two database tests cover this workstream. The local browser fixture honors the Course Builder’s module-order query on reopen. Its original mock ignored ordering, so the first run redisplayed the creation order.

```sh
node --test tests/course-module-edit.cjs tests/staff-help-portal.cjs tests/staff-help-service.cjs
RVA_MODULE_SHOTS=docs/engineering/founder-f7 node --test tests/course-module-browser.cjs
```

The browser check needs Playwright on the Node module path and the base commit in Git. Use `RVA_CHROMIUM_EXECUTABLE` for a system Chromium binary. Omit `RVA_MODULE_SHOTS` to leave images unchanged.

The tests also exercise an existing published module, member course order, unchanged lessons and publication status, denied access, conflicting edits and duplicate positions. The two new PostgreSQL checks run in the disposable database harness (`npm run test:backend`). For this review the local database used the repository's platform fixture, historical schema and all 44 existing forward migrations. The focused run applied the new migration locally and selected the “only a learning manager” and “paid course reader” cases from `production-durable-content.test.cjs` and `production-client-lifecycle.test.cjs`. Hosted access was outside this check. A future release must package the updated staff Help and Course Builder assets. No remote changes were made.
