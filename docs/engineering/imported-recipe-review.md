# Imported recipe review · December 15, 2026

The 126 published recipes checked on December 15 have a Cronometer import marker. Of those, 48 have a saved method and 78 need source directions. The [December 14 list](justyn-basecamp/recipe-review.md) flagged 25 changed ingredient counts among the 48 with restored methods. Comparing every available earlier list gives 51 different counts, 23 equal counts and 52 without a comparable list. Equal counts cannot establish that the ingredients or quantities match.

## Staff experience

In Reusable Content → Recipes, a review notice identifies imports. Build Recipe displays whether a method exists, the current ingredient count and a comparison when the earlier list belongs to the same recipe. Amount-only text is insufficient. The editor preserves saved nutrition on ordinary edits. Ingredient and serving changes refresh the builder without asking for new calculations. Existing saved values may therefore be stale. No direction text or nutrition estimate is generated.

The hold follows the presence of the `cronometer_import` key in `nutrition_calculation_meta` across statuses. Unrelated recipes retain the existing calculator. Releasing the hold requires founder review and a separate code and database change. There is no browser switch.

## Server guarantee

Migration `20261215131142_hold_imported_recipe_calculation.sql` adds a private invoker trigger on `public.recipes`. An imported record cannot lose its marker or change its calculation timestamp. The current RPC updates ingredient snapshots and the final recipe in one transaction. Its final update violates the hold, which rolls back the ingredient updates too. This preserves the existing RPC and its access checks. No grants, recipe backfill or retroactive nutrition adjustment are included.

## Checks

- `node scripts/test-payment-database.cjs tests/backend/production-durable-content.test.cjs tests/backend/fooddata.test.cjs` passed 28 tests on disposable loopback PostgreSQL 17. The new case checks Owner, Admin and Coach calls, member denial, marker removal, rollback of snapshots, and a permitted editorial edit.
- `node --test tests/imported-recipe-review.cjs tests/recipe-builder-calculation.cjs tests/recipe-calculation-integrity.cjs tests/release-338-assets.cjs tests/staff-help-service.cjs` passed 25 tests.
- A local Chromium check loaded the candidate builder against simulated data matching the 126 observed title, method-presence and ingredient-count cases at 390 and 1440 px. Each width showed 78 missing methods, 51 count changes, 52 unavailable comparisons, zero calculator calls and zero horizontally overflowing dialogs. The test used presence flags and synthetic ingredient entries. It did not verify the underlying recipes editorially.

## Packaging limits

The public portal referenced two missing recipe ingestion assets. Their deployed URLs returned HTTP 404. No live recipe-import Edge function or draft table was identified. The review overlay removes only those missing asset references, leaves file uploads unavailable and points authorized editors to manual draft creation. It does not enable the separate import pipeline.

Run `node scripts/prepare-imported-recipe-review.cjs INPUT_TREE NEW_OVERLAY` on a reviewed static tree. It writes only the portal shell and two scripts, preserves existing shell changes, reconciles program editor sections using the locked release rules, and checks the existing builder digest. Review the resulting diff together with the updated staff-help seed and migration. Use the overlay with the complete matching build, never as a standalone release. The database guard must be in place before relying on the UI hold. Hosted TEST and signed-in verification are outstanding. No remote changes were made.
