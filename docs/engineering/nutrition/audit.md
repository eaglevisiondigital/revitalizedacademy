# Member nutrition integration audit

Reviewed production source `2f0ddd89c8623caf12483a9ede7b15d22ecebabd`, relevant branch history and release records on December 15, 2026. The owner’s signed-in walk and variable inventory describe the live site. This review did not use a member session, read production records, retrieve credentials or make hosted changes.

## How the photo path was disconnected

| Evidence | Behavior |
| --- | --- |
| [FoodData authoring](../../FOODDATA_CENTRAL_V1_2026-10-07.md), `cfd9e75` | Staff can search USDA FoodData Central and import selected records. Nothing automatically copies the full USDA releases. FoodData Central accepts text and identifiers. It cannot identify foods in images. |
| [#286](https://github.com/eaglevisiondigital/revitalizedacademy/pull/286) and [#287](https://github.com/eaglevisiondigital/revitalizedacademy/pull/287) | The first voice draft queued individual exact names from on-device speech for review. The food diary branch supported search and typed or scanned barcodes. Its isolated hosted report confirms typed barcode persistence, without a physical scan. |
| [#291](https://github.com/eaglevisiondigital/revitalizedacademy/pull/291), `ed5d195`, and [#302](https://github.com/eaglevisiondigital/revitalizedacademy/pull/302), [preview report](https://github.com/eaglevisiondigital/revitalizedacademy/blob/9f0ecfc/CURRENT_BUILD_STATE.md) | The first CL-12 implementation used Supabase Edge Function `meal-photo-analysis`, an OpenAI Responses vision model and the tagged-client access RPC. It offered camera/file, restaurant and oil context, review and retry. The isolated authenticated probe returned **503 provider_not_configured**. The historical Supabase project’s Edge Functions → Secrets were `RVA_MEAL_PHOTO_ANALYSIS_ENABLED=true`, `RVA_MEAL_PHOTO_OPENAI_API_KEY` and `RVA_MEAL_PHOTO_OPENAI_MODEL`. These belonged to the earlier preview only. |
| [#312](https://github.com/eaglevisiondigital/revitalizedacademy/pull/312), `21f4a2d`, `a252640`, `113d4e2` | Track 3 replaced the Edge provider with a capability-only proxy forwarding the bearer without an image. Netlify served USDA search/GTIN and an unsupported-photo response. The December 10 corrective release removed the photo panel. |
| `7951680` and `4629ed2` | The old tagged-client check blocked 16 of 17 eligible members in the release audit. Production lookup switched to the same nutrition entitlement as the diary. The coach review script was restored. This fixed a separate authorization mismatch. |
| [#325](https://github.com/eaglevisiondigital/revitalizedacademy/pull/325), [candidate and evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/1f56e18/CURRENT_BUILD_STATE.md) | `member/client-meal-photo.js` and `netlify/lib/meal-photo-estimate.cjs` reconnect the existing authenticated Netlify route to OpenAI Responses for food names and grams. USDA supplies nutrients. The candidate checks availability, collects preparation answers, requires member review and uses the manual diary RPC. It was tested with fixtures. Its production overlay was never incorporated into main. |
| `0f9987b` through `2f0ddd8` | Main retained the earlier lookup and capability-only handler. The photo request body is ignored, and configured USDA yields **422 provider_capability_unsupported**. The UI has no meal photo control. Adding an OpenAI secret alone cannot repair the code. No evidence establishes that a real photo was successfully analyzed on production. |

## Where the key belongs

**Netlify → revitalizedacademy → Project configuration → Environment variables → Add variable**. Use production context, Functions scope and secret handling. The #325 route uses `OPENAI_API_KEY`, optional `OPENAI_MODEL` (default `gpt-4.1-mini`) and `USDA_FDC_API_KEY`. The owner’s December 15 inventory found the USDA key and no OpenAI variable. After code review, the owner needs a fresh publication for runtime bindings to take effect.

The existing staff food service uses `RVA_FOOD_DATABASE_SUPABASE_URL`, `RVA_FOOD_DATABASE_SUPABASE_ANON_KEY`, and `RVA_FOOD_DATABASE_SUPABASE_SERVICE_ROLE_KEY` on that same Netlify project. Its database is the application’s environment-matched Supabase project. Member requests must retain their own bearer and membership checks. No second provider account or new public key is required.

`portal/portal-shell.js` routes Nutrition to methodology/content and Foods to the authoring workspace. `portal/index.html` offers account settings and wearable integrations. Neither stores the meal key. The separate recipe extraction code in `supabase/functions/recipe-import/handler.ts` and local Studio configuration in `supabase/config.toml` do not control member meal photos.

### Item B · Source audit before changes on `main` at `2f0ddd8`

The signed-in member diary already had a manual path from search to save and read-back. Photo analysis and multi-food voice logging were missing. The owner’s paused account could not verify the member flow on production.

| File on the base branch | Finding |
| --- | --- |
| `member/app/index.html`, `member/navigation/member-dock.js` | **More → Nutrition** links to `/member/nutrition/`. The route is labeled **Meal Plans** and contains **Add Food or Recipe**. No separate “Log a Meal” tab was found in this source. |
| `member/nutrition/index.html`, `nutrition.js` | Mounts the diary after Supabase user and nutrition access checks. It tries `get_my_client_nutrition_access` only when `get_my_client_nutrition_contact` is missing (`PGRST202`). Sign-out or account change clears the view. |
| `member/nutrition/diary.js` | Searches `search_my_nutrition_foods` and `/.netlify/functions/member-food-lookup` independently. Catalog foods and recipes use `log_my_client_nutrition_item`, custom foods use `log_my_client_manual_nutrition`, and USDA results use `log_my_client_nutrition_snapshot`. Saving reloads `get_my_client_nutrition` for that date. Local-only speech recognition sent one transcript to ordinary food search. It did not parse foods or quantities. |
| `member/nutrition/member-barcode-scanner.js` | Camera access was for barcodes only. There was no meal image picker or vision request. |
| `netlify/functions/member-food-lookup.mjs`, `netlify/lib/member-food-lookup.cjs` | The member Function checked the session against a site-specific RPC. Production required the contact RPC without the page’s missing-function fallback. It handled search and barcodes through USDA. |
| `netlify/lib/usda-fdc.cjs`, `netlify/lib/fooddata.cjs` | The server uses `USDA_FDC_API_KEY` for FoodData Central search and details, then normalizes measured nutrients per 100 g. |
| `netlify/functions/meal-photo-analysis.mjs` | Delegated to a capability stub in `member-food-lookup.cjs`. It ignored the body and returned HTTP 422 when USDA was configured. No OpenAI call or transcription existed. |
| `netlify/lib/food-database-service.cjs` | `RVA_FOOD_DATABASE_SUPABASE_*` supports a staff-only authoring flow. Its privileged import and refresh RPC is unsuitable for member searches. |
| `supabase/environment-migrations/client-nutrition/20261214173644_nutrition_water_and_saved_meals.sql` | The snapshot writer checks membership, validates nutrient keys and bounds, scales by quantity, and deduplicates identical retries by request ID. It writes personal diary rows independently of catalog activation. |
| `config/release-338-public-files.json`, `netlify.toml` | Production includes the member diary and uses `netlify/functions`. Ordinary deploy previews disable Functions, so a static preview alone cannot prove hosted analysis. |

**Why the seven foods show INACTIVE.** `portal/portal-programs.js` reads `food_catalog.active`, creates custom foods with the flag off, and provides **Activate** to authorized managers. The USDA import in `supabase/migrations/20261007072413_food_source_unchanged_refresh_audit.sql` also creates inactive rows. The **ReVitalized Approved** flag is separate. The member policy in `20261006164158_production_durable_content.sql` requires an active food under a published methodology. Inactive rows are therefore excluded from member catalog choices. They do not block manual logging or USDA snapshots. Staff can review the serving and nutrition values, publish the methodology and activate eligible foods. No production rows were inspected or changed, so the origin of each of the seven is unverified.

Baseline checks with synthetic data passed on Node 24.22.3. `node --test tests/nutrition-review.cjs` passed 7/7 and `node --test --test-name-pattern="member lookup" tests/fooddata.cjs` passed 1/1. They covered the existing diary, local voice search and USDA lookup. They did not exercise a real camera, a microphone or hosted AI.

The [prior inventory](https://github.com/eaglevisiondigital/revitalizedacademy/blob/1f56e18/CURRENT_BUILD_STATE.md) recorded all seven under the draft Living Diet methodology. Six had verified nutrition, one had a barcode. The owner observed the same inactive count on December 15. Do not publish a draft diet or invent composition to make a counter change.

## Restore first, then close the gaps

1. Restore CL-12 on its existing Netlify URL with preparation and oil context, nutrition entitlement, review, retry and no photo storage. Preserve food search, manual and barcode paths, hydration and saved meals. Make missing configuration visible. Verify the production bindings after owner publication.
2. The existing staff import is selective. Add a repeatable Foundation, SR Legacy and Branded import with source IDs, units, portions, GTINs and provenance. Keep imported search independent of draft content. Prove actual counts and ten source comparisons separately from hosted counts.
3. Fill member gaps in ranked verified search, recents, favorites, barcode fallback to custom labels, full custom foods, recipe math, previous meal/day copy, quick add, weights and household portions. Reuse the dated diary, meal groups, 101-key nutrient catalog, plain water and full tracked snapshots. Label missing values, partial panels and source limitations.
4. Check effective member and contact Meals targets, coach edits, program defaults, macro split, nutrient-level intake vs goal, logged days and adherence. Distinguish reference data from assigned targets. Preserve private-health and override permissions.
5. Improve photo review with individual editable portions, verified matches first, explicit estimates only when unmatched, and multi-food voice transcription and review. The current on-device search does not parse portions. Preserve existing AI Advisor knowledge restrictions and route approved diary signals to scoped Work Desk staff. The release history describes a history-only Advisor with generation unavailable. Do not send private diaries to a separate unapproved model.

## Evidence and walkthrough

At the base revision, open More → Nutrition with an eligible member, inspect Add Food or Recipe, and check search, typed barcode and manual entry. The camera control is barcode-only. A paused owner account is not a substitute for a member. For staff, compare Content Library → Foods and the contact’s Meals review. Inspect the two historical handler revisions and main side-by-side with `git show 1f56e18:netlify/lib/meal-photo-estimate.cjs` and `git show 2f0ddd8:netlify/lib/member-food-lookup.cjs`. This is a source audit. Import counts, source checks, nutrient math, workflows and hosted re-proof belong to the implementation reviews.
