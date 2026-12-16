# Work Desk nutrition signals

[Coach diary](coach.md) · [Portal logic](../../../portal/portal-coach-meals.js) · [Environment migration](../../../supabase/environment-migrations/client-nutrition/20261216002724_nutrition_diary_signals.sql)

Under **Coaching → Work Desk**, expand **Nutrition signals** above the open queue to review protein and water for clients in your care. The disclosure is available in My Work and Team Work. It shows the same authorized care team in both tabs. **Daily totals** gives the recorded quantities and dates behind a comparison. **Open Contact** opens the existing client record for a closer look in Meals. Refresh Work updates an open disclosure.

The comparison covers the previous seven completed calendar days in America/Chicago. The date window and counts describe diary records. A missing entry can understate intake. A value may include a member-confirmed estimate. No signal is a diagnosis. No action is assigned or sent automatically.

## Counting rules

- The private helper resolves the **current** coach, program, member or system goals. It compares each day to a positive minimum when present, otherwise to a positive target. It excludes general references, absent goals, zero-only and maximum-only settings. Historical target versions are unavailable.
- **Logged days** counts distinct diary dates in the window. **Measured days** counts the subset with a numeric, nonnegative amount for every relevant item for that nutrient. Zero is a valid measurement. Plain water affects the water comparison and does not supply a protein measurement. Unknown values, including numeric strings, exclude the affected nutrient for that day.
- **Below** means the sum of those stored amounts is strictly less than the applicable goal. The Work Desk displays a row only when at least one measured day is below it. There is no inferred shortfall for a missing day. Other days with complete data remain in the denominator and the evidence list.

## Access and release dependencies

The portal makes no nutrition request on initial Work Desk load. The separate read-only `coach_work_nutrition_signals()` RPC requires an active staff session with `crm.view`, `coaching.view` and `health.private.view`. It checks contact scope and care-team eligibility through the same `private.client_surface_staff_access` helper as Meals. This limits ordinary coaches to active assignments and excludes known minors and undated children or dependents. Active membership must pass `private.coaching_member_entitled`. A CRM task assignment grants no access here.

The RPC returns contact names and IDs with numeric goal summaries. It never returns meal names, notes, photos, audio or transcripts. The private `nutrition_diary_signals(uuid)` helper has no direct browser grant. Only separately authorized wrappers may invoke it. The panel clears on close, workspace, tab or client changes, permission refresh and staff access reset. The existing CRM task queries, totals, history and actions remain independent.

Before release, verify the [dashboard consent helper](https://github.com/eaglevisiondigital/revitalizedacademy/blob/4c52db71c4fb22b4805d04dc3d68e904098c27e0/supabase/migrations/20261205045203_client_dashboard_progress.sql), [Meals entitlement](https://github.com/eaglevisiondigital/revitalizedacademy/blob/acf0e0b0a5946e2c2c4b378a06cb7800656bceb0/supabase/migrations/20261211161327_coach_meal_programming.sql), diary tables and [target resolver](../../../supabase/environment-migrations/client-nutrition/20261216001621_nutrition_target_sources.sql) exist in the destination. The environment migration depends on those contracts. Verify the private helper before applying any later advisor wrapper. This review did not apply migrations to a hosted environment.

## Local walkthrough and tests

1. In the [offline Chromium walkthrough](../../../tests/work-signals-browser.cjs), a synthetic staff user initially has CRM and coaching access only. The disclosure stays hidden. After granting private health access, verify that opening it triggers the first request.
2. For the first client, inspect two of three measured protein days below the current coach goal of 90 g. Expand **Daily totals** and check 70, 65 and 100 g. For the second client, the program minimum is 2,000 g water. One of two measured days falls below it. The third logged date has no water measurement and is absent from the evidence.
3. Open the second contact and verify the selected ID and immediate cleanup. Trigger a permission refresh during a pending read. Switching tabs and resolving the old response must leave the disclosure empty. Both 390 and 1440 px checks include layout overflow.
4. The [PGlite test](../../../tests/work-signals-db.cjs) runs the actual resolver and summary functions with the existing staff, consent and entitlement checks against synthetic tables and session primitives. It covers owner, admin, assigned and unassigned coaches, missing permissions, contact scope, minors, suspended membership, source eligibility and daily math. [DOM tests](../../../tests/work-signals.cjs) cover late responses, session changes, malformed data and an explicit zero.

Run with the project's dependencies, PGlite, Playwright and Chromium available. `RVA_COACH_ASSET_ROOT` can point to the locked build instead of the default `production-dist`. `RVA_CHROMIUM_EXECUTABLE` selects a system browser. An existing directory in `RVA_WORK_SIGNALS_PROOF` receives screenshots.

```sh
node --test tests/work-signals.cjs tests/work-signals-db.cjs tests/work-signals-browser.cjs
```

The browser uses a mocked RPC. Real sign-in, production role assignments, contact access, hosted diary data and end-to-end behavior after publication remain unverified.
