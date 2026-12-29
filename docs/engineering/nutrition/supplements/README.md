# Finding supplements in RVA Nutrition

December 29, 2026 · [Draft #472](https://github.com/eaglevisiondigital/revitalizedacademy/pull/472) · [Hosted TEST diary](https://deploy-preview-472--revitalizedacademy.netlify.app/member/nutrition/)

The signed-in member test saved a protein smoothie for Breakfast and a greens drink for Lunch. Both entries and their nutrients survived a reload. The test removed its two entries and signed out. DT has the draft for grading. No merge or production release.

[See both entries after reload](07-after-reload.png) · [See the day totals](08-totals.png) · [Browser run](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/52595704617) · [Requests and saved values](run.json)

## What the app searched

The [member diary](../../../../member/nutrition/diary.js) searches RVA's Food Library through Supabase `search_my_nutrition_foods`, personal foods when available, and **USDA FoodData Central**. The [lookup function](../../../../netlify/lib/member-food-lookup.cjs) returns [imported USDA matches](../../../../netlify/lib/usda-reference.cjs) first. If there are any, that lookup stops there. Otherwise, when configured, it searches FoodData Central and requests the full records for up to ten results. Hosted TEST reads the imported USDA foods through `search_my_usda_foods`. The [staff search](../../../../portal/portal-food-database.js) defaults to Foundation, SR Legacy and Survey (FNDDS) foods and offers Branded products separately. The diary's Supplements meal slot groups entries. It supplies no product data.

The [13 signed-in TEST searches](coverage.json) measured the results members could find before this change. The RVA library returned no matches for the supplement searches. The USDA results varied.

| Search | What TEST returned |
| --- | --- |
| Pure Protein | The first result was the Lemon Cake bar, FDC 728426. |
| Pure Protein whey | The 15 results included other powders and bars. The brand's Rich Chocolate whey was missing. |
| Optimum Nutrition | 14 results, including a whey powder drink mix, FDC 584245. |
| greens drink | Mostly tea. A Vega greens drink mix appeared in tenth place. |
| NuMedica and creatine | Each returned zero results from both sources. |
| collagen | 15 USDA matches, including collagen peptides. |

These results show partial coverage on TEST. A missing result here doesn't rule out a label elsewhere in USDA's full database.

## Why the app uses a small catalog

| Candidate | What we checked | Decision |
| --- | --- | --- |
| [USDA FoodData Central](https://fdc.nal.usda.gov/faq/) | Branded foods and the searches above | Keep it for foods. Its current results miss requested kinds of supplements. |
| [NIH Dietary Supplement Label Database](https://dsld.od.nih.gov/api-guide) | Product search, individual labels and bulk downloads | Use specific labels as source material. Flavors, older formulations, serving units and missing nutrients need review before an entry can be used in a recipe. |
| [Open Food Facts](https://openfoodfacts.github.io/openfoodfacts-server/api/) | Community product data, search limits and ODbL reuse terms | Coverage depends on contributions. Search limits make frequent lookups difficult, and combining records requires license review. |
| [Nutritionix](https://developer.nutritionix.com/docs/v2) | Branded instant search and item details | An account and commercial terms would add a dependency. Coverage of the coaches' exact products remains unverified. |

The comparison used documentation and individual labels. Only the existing RVA and USDA searches were measured on TEST. The [shared catalog](../../../../data/supplements.json) works with existing serving sizes, nutrient keys and recipe calculations. Search runs in the browser alongside normal food search. No new third party receives search terms. No new API key, migration or access grant is needed.

## Products and Justyn's list

The starter set contains 18 NIH labels across 15 brands. Five are protein powders, four are greens drinks and nine cover other products including collagen, fiber, creatine, electrolytes, amino acids and vitamin C. **Justyn's exact seed list is still missing.** His [category request](https://app.basecamp.com/6255808/buckets/48467554/chats/10192565480@10635479378) mentions supplements. It doesn't identify specific brands, flavors or serving sizes. The starter products are examples selected for testing.

To add a product, copy one row in [data/supplements.json](../../../../data/supplements.json). Use one row per formulation. Match the actual package and flavor to the cited label.

1. Give it a unique, stable `id` such as `dsld-337368`. Set `brand`, `name` including flavor, `category`, optional `aliases` and the HTTPS `source`. Use the existing categories Protein powder, Greens drink or Supplement.
2. Enter `serving_size`, `serving_unit` and `grams_per_serving` for the **whole** label serving. Enter `nutrition` for that same amount. For example, Pure Protein lists one 41.2 g scoop with `energy_kcal` 160, `protein_g` 25, `carbohydrate_g` 9, `fat_g` 2.5 and `sodium_mg` 200.
3. Use the existing nutrient keys and units. Omit missing values. Enter zero only when the label states zero. The member recipe includes a nutrient in its total only when every ingredient supplies it.
4. Run `node --test tests/supplements.cjs tests/coach-supplements.cjs` and rebuild the TEST preview. Adding rows requires no application code changes.

## What members and coaches can do

Members can search by brand, product, flavor or alias, or browse supplements under **Add Food or Recipe**. In **Create recipe**, search for each ingredient, choose label servings, grams or ounces, set the number of servings and add a portion to a meal. On this TEST project the private recipe library RPC is missing (`PGRST202`). The diary stores the named serving, nutrition and a short ingredient note. Reopening individual ingredients for editing requires that library. Other errors, including permission denials, keep their normal behavior.

Coaches with existing content access can open **Content Library → Recipes → Build Recipe → Search Food Database**. Search by brand or choose **Supplements** and search with an empty box to browse. **Use this supplement** creates or reuses an inactive food in the current methodology. The coach can use it in the recipe and include that recipe in a meal. No food is published by selecting it. [Coach tests](../../../../tests/coach-supplements.cjs) exercise the controls and serving calculations. A signed-in TEST coach had the necessary permission and could read the relevant tables. A hosted coach save remains unproven.

## What the hosted browser did

The [browser test](../../../../tests/supplements/walk.cjs) ran against the [TEST preview](https://deploy-preview-472--revitalizedacademy.netlify.app/member/nutrition/) on December 29 at 19:24 UTC. It verified commit [9f24495](https://github.com/eaglevisiondigital/revitalizedacademy/commit/9f244955228795c21a7e644fbc84cc0f78250f1c) and TEST project `ferlxtisjxdvkjkgkqiy`. Later test and documentation changes left the product code and data unchanged.

| Step | Result | Evidence |
| --- | --- | --- |
| 1. Open the diary and sign in | The sign-in gate appeared. The synthetic member authenticated with HTTP 200 and started with an empty day and 101 nutrient keys. | [Session and requests](run.json) |
| 2. Create a recipe and search for Pure Protein whey | [100% Whey, Rich Chocolate](https://dsld.od.nih.gov/label/337368) showed 160 kcal, 25 g protein, 9 g carbs, 2.5 g fat and 200 mg sodium per 41.2 g scoop. | [Result](01-powder.png) · [One scoop in the recipe](02-one-scoop.png) |
| 3. Add 100 g of USDA Fuji apple, FDC 1750340 | One serving of Protein smoothie totaled 218.2 kcal, 25.15 g protein, 24.65 g carbs and 2.66 g fat. | [Ingredients and calculation](03-smoothie.png) |
| 4. Add the smoothie to Breakfast | The diary saved the serving and both ingredient names. The save returned HTTP 200, request `01a2c343-53ef-7622-b077-45573be23677`. | [Breakfast](04-breakfast.png) |
| 5. Search for NuMedica Power Greens | [Power Greens, Refreshing Mint](https://dsld.od.nih.gov/label/323678) showed 45 kcal, 1 g protein, 9 g carbs, 1 g fat, 1 g fiber and 15 mg sodium per 10 g scoop. | [Result](05-greens.png) |
| 6. Add one scoop to Lunch | The diary saved the brand, product and label serving. The save returned HTTP 200, request `01a2c343-5752-758a-9e88-1ac70cb19c7f`. | [Portion](06-lunch-portion.png) · [Saved lunch](07-after-reload.png) |
| 7. Reload the day | Both entry IDs and values matched. The day showed 263.2 kcal, 26.15 g protein, 33.65 g carbs and 3.66 g fat. | [Both meals](07-after-reload.png) · [Totals](08-totals.png) |
| 8. Clean up and sign out | Both deletes returned HTTP 200. The reloaded diary was empty. Sign-out returned HTTP 204. | [Cleanup and sign-out](run.json) |

## Review notes

The focused suite passed 33 tests and the syntax check passed 247 JavaScript files. Separate older checks have known limitations. The standalone member nutrition test refers to a removed file. The food database comparison expects the unchanged production bundle to match TEST. The beta runtime suite had the same ten failures on the base and branch. The production bundle was left alone.

[PR #465](https://github.com/eaglevisiondigital/revitalizedacademy/pull/465) later merged on December 30. [The follow-up checks](round-2/README.md) cover the combined food search and private recipe edits. The requested SOUL.md file wasn't available for a direct copy check.
