# Nutrition review · Items 20–22

This change extends the member diary and summary at `/member/nutrition/` and `/member/nutrition/summary/`. The separate enrollment center is untouched.

## Member paths

1. Open **Home → More → Nutrition → Add water**, enter mL or US fluid ounces and choose **Done**. The diary date controls the entry. A US fluid ounce converts to 29.5735295625 mL. The hydration display treats one gram of water as one mL. The diary, summary and trend reads share the existing `water_g` nutrient total, including water from other foods.
2. Under **Search foods**, search for water and choose **Plain water**. The serving is 100 mL. Two and a half servings add 250 mL. FoodData Central results keep recorded water and the other measured catalog values when members review the serving and add it. Existing catalog foods and recipes continue through the published-source checks. Unmeasured water in other products stays unknown.
3. Open **All nutrients** below Daily Nutrition in the diary or in **View Nutrition Summary**. The catalog includes 101 active nutrients on TEST. Search by nutrient name or category. Measured zero and unreported intake display separately.
4. Choose **Save a meal**, select a food, recipe or manual entry, choose a slot and set the servings. Pick **Save for any day** or **Repeat on selected weekdays** and select at least one weekday. Saving creates a personal suggestion without changing daily intake. On a matching day choose **Add to diary**. **Forget meal** removes the suggestion and preserves previous entries.

## Database boundary

The additive [migration](../../supabase/environment-migrations/client-nutrition/20261214173644_nutrition_water_and_saved_meals.sql) depends on the deployed client nutrition schema. This schema includes the `private.client_nutrition_membership()` access gate, `public.nutrition_diary_items`, the published-source writer and the active nutrient catalog. The older recovered production baseline lacks the complete diary. Check these dependencies and the target migration history before any separately authorized release.

Saved meals stay in a private table with RLS and no direct client grants. Every new RPC uses the existing membership gate. Template reads, deletion and use match both the derived contact and authenticated creator. Weekday matching is checked again in SQL. Logging a published recipe or food rechecks current availability. The new snapshot writer validates nutrient keys and quantities server-side and accepts a unique request identifier. These self-reported values never modify the shared food catalog. Earlier diary deployments use `get_my_client_nutrition_access`. The member page switches to this contract only when PostgREST reports the other function missing.

## Local regression checks

- `node --test tests/nutrition-review.cjs` exercises the browser module with synthetic responses, including missing data, retention of small measured values, US fluid ounce conversion, a search result without a live provider, duplicate-submit locking, access changes and scheduling.
- `node tests/nutrition-review-db.cjs` uses `@electric-sql/pglite@0.6.3` in NODE_PATH to run the migration and [SQL assertions](../../tests/nutrition-review.sql) against a disposable database. The harness supplies local stand-ins for the pre-existing access gate and recipe writer. These checks are separate from hosted acceptance.
