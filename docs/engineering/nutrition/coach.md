# Coach diary and client goals

[Integration audit](audit.md) · [Meals](../../../portal/portal-coach-meals.js) · [Shared review](../../../portal/portal-nutrition-review.js) · [Target resolver](../../../supabase/environment-migrations/client-nutrition/20261216001621_nutrition_target_sources.sql)

## Local walkthrough

The [browser test](../../../tests/coach-meals-browser.cjs) mounts the two sections from the locked portal HTML with the portal styles and current review scripts. It uses a synthetic client, simulated RPC responses and a blocked network. At 390 × 844 and 1440 × 960, the walkthrough exercises these steps.

1. Open **Meals** for the client. Keep the plan distinct from intake. Planned oats appear above the logged lunch and water. Expand **All nutrients** for the day and a single item. The catalog has 102 entries including taurine. Search for zinc and confirm the measured 0 mg. Iron and taurine show **No data**. General calorie references leave the target blank.
2. Read the protein target inherited from the assigned program. The logged 60 g represents 60% of 100 g. Enter 120 g and choose **Save Override**. The refreshed comparison reads 50%. Select an earlier logged day to inspect the 90 g dinner. With override permission removed, check that target controls are read only.
3. Close Meals. Open the same contact's **Review Nutrition** with override access. Confirm 120 g on the original day. Across the two logged days, the average of 75 g is 62.5% of the current goal. Choose **Clear override**. The underlying 100 g program goal returns. Check the earlier diary from this view as well.
4. Close the contact. The private results must clear. Check both viewport widths for horizontal overflow.

The separate [interaction tests](../../../tests/coach-meals.cjs) exercise adding a previously unconfigured micronutrient via **Add nutrient target**, saving only minimum and maximum, rejecting empty and out-of-order input, and retaining a 30-day selection on date change. They cover denied access, late responses, permission refresh, preservation of estimate notes, macro percentages and retrying a custom programmed meal with the same request ID.

## Interpreting the numbers

- The item panel reads the stored nutrient snapshot. Its quantity has already been applied. The daily aggregate sums reported numeric amounts. A missing value stays unknown. A daily amount is marked partial when another food lacks its measurement. A plain water entry does not imply missing protein. Forecasts and planned meals do not count as intake.
- Set energy in kcal and the three macro goals in grams. The split shows the approximate energy shares of protein, carbohydrate and fat using 4, 4 and 9 kcal/g. It requires all three values and positive combined energy. Food energy remains the reported value. The current three gram goals determine the target split.
- A percentage compares measured intake with a positive current goal. An explicit zero target uses a text comparison. Range checks include the boundaries. The 7- and 30-day windows end on the selected date. The logged count includes every distinct diary date in that interval. Each nutrient average and range count uses only days with that numeric measurement, including recorded zeros. Partial totals can understate intake. There is no history of prior targets in the diary contract, so past days are compared with current goals.
- The existing Wellness template assignment connects an active meal plan to its methodology. Current coach overrides take priority over program goals, then member and system settings. The current program depends on the active plan as of the database date. A general reference never fills the coach editor or contributes to adherence. **Clear override** deactivates the coach entry and reloads the underlying configuration. Reopen the review after assigning a new program.

## Authorization and release checks

The contact Meals entry point comes from the locked coach workspace. Its care-team RPC `coach_get_client_meals` must authorize the contact and selected day before either secondary read. A denied response stops there. The existing `coach_add_client_meal` route still requires programming eligibility. Only published recipes from published methodologies are offered with the custom meal option.

The separate drawer gets the day from `admin_get_client_nutrition_day`. Both views read effective goals and trends through the existing scoped admin RPCs. Review requires private health access. Both UIs additionally require `plan.override` for writes through the existing set and clear RPCs. The client-side checks supplement the RPCs' staff and contact checks. Closing the workspace or changing client invalidates pending work. The two instances share an empty template and have separate request state.

Before release, verify the destination has the [Track 3 diary](https://github.com/eaglevisiondigital/revitalizedacademy/blob/113d4e2/supabase/migrations/20261204143336_client_migration_nutrition.sql), [effective targets](https://github.com/eaglevisiondigital/revitalizedacademy/blob/113d4e2/supabase/migrations/20261210111800_member_nutrition_manual_and_defaults.sql) and [care-team meal programming](https://github.com/eaglevisiondigital/revitalizedacademy/blob/acf0e0b0a5946e2c2c4b378a06cb7800656bceb0/supabase/migrations/20261211161327_coach_meal_programming.sql) contracts. These links provide historical definitions for comparison. Avoid replaying historical migrations. The forward environment migration preserves the existing resolver signature and source order. It fixes the case where an all-null override could inherit a generic amount under the coach's name. The [PGlite test](../../../tests/coach-nutrition-sources.cjs) exercises this migration against reduced local dependencies, including another client, an expired plan and revoked direct execution.

No hosted database, live account, real meal assignment or hosted access policy was tested. After authorized publication, verify with eligible test accounts that a member's saved diary appears in both coach views, an assigned template drives effective goals, a saved override reaches the member after reload, and a staff account outside the care team cannot read Meals.

## Reproduction

Run from the repository root with the project dependencies available. The database test also needs `@electric-sql/pglite@0.6.3`. The browser test needs Playwright and Chromium. It reads the locked host assets from `production-dist` or `RVA_COACH_ASSET_ROOT`. Set `RVA_CHROMIUM_EXECUTABLE` to use a system browser. Set `RVA_COACH_PROOF` to an existing local directory to capture screenshots.

```sh
node --test tests/coach-meals.cjs tests/coach-nutrition-review.cjs tests/nutrition-targets-trends-runtime.cjs tests/nutrition-targets-trends.cjs
node --test tests/coach-nutrition-sources.cjs
node --test tests/coach-meals-browser.cjs
```
