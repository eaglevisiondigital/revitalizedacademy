# Member food search · December 23, 2026

[Draft #430](https://github.com/eaglevisiondigital/revitalizedacademy/pull/430) · [Before](https://6b2bafc08c7e49bceb4878c0--revitalizedacademy.netlify.app/before/) · [After](https://6b2bafc08c7e49bceb4878c0--revitalizedacademy.netlify.app/member/nutrition/) · [Hosted run](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/51320524093) · [Full result lists](hosted/results.json)

The first result for `eggs` changed from dried yolk to fresh whole egg. Both incomplete searches went from no matches to a full page. The same JIF product still leads its search, with five distinct choices in the first five slots.

| Before | After |
| --- | --- |
| <img src="hosted/before-greek-yog.png" width="282" alt="Before, greek yog returns no matches"> | <img src="hosted/after-greek-yog.png" width="282" alt="After, greek yog returns 15 matches led by plain Greek yogurt"> |

## Compare the hosted results

Open either preview. Wait for “11,373 USDA foods · Read only” and tap the magnifying glass in the top right. Enter a query and tap Search. The Before and After links load separate databases with the same rows. The first load of each version takes a few seconds.

Select a result below to open its original 390 × 844 screenshot. Long labels are shortened here. The last column counts displayed choices, capped at 15.

| Search | First before | First after | Before → after |
| --- | --- | --- | ---: |
| `banana` | [Overripe bananas](hosted/before-banana.png) | [Raw bananas](hosted/after-banana.png) | 15 → 15 |
| `eggs` | [Dried yolk](hosted/before-eggs.png) | [Fresh whole egg](hosted/after-eggs.png) | 15 → 15 |
| `brown rice` | [Brown rice flour](hosted/before-brown-rice.png) | [Long-grain brown rice](hosted/after-brown-rice.png) | 15 → 15 |
| `chicken bre` | [No matches](hosted/before-chicken-bre.png) | [Raw chicken breast](hosted/after-chicken-bre.png) | 0 → 15 |
| `greek yog` | [No matches](hosted/before-greek-yog.png) | [Plain nonfat Greek yogurt](hosted/after-greek-yog.png) | 0 → 15 |
| `oatmeal` | [Oatmeal cookies with raisins](hosted/before-oatmeal.png) | [Whole-grain steel-cut oats](hosted/after-oatmeal.png) | 15 → 15 |
| `pb` | [JIF PB&J strawberry cereal](hosted/before-pb.png) | [Creamy peanut butter](hosted/after-pb.png) | 4 → 15 |
| `jif peanut butter` | [JIF creamy peanut butter](hosted/before-jif-peanut-butter.png) | [JIF creamy peanut butter](hosted/after-jif-peanut-butter.png) | 15 → 15 |
| `chobani greek yogurt` | [Blueberry Greek yogurt](hosted/before-chobani-greek-yogurt.png) | [Chobani plain nonfat Greek yogurt](hosted/after-chobani-greek-yogurt.png) | 15 → 15 |
| `mountain high yoghurt` | [Mountain High plain yoghurt](hosted/before-mountain-high-yoghurt.png) | [Mountain High plain yoghurt](hosted/after-mountain-high-yoghurt.png) | 2 → 2 |
| `turkey` | [Raw ground turkey](hosted/before-turkey.png) | [Raw whole turkey meat](hosted/after-turkey.png) | 15 → 15 |
| `steak` | [Beef tenderloin steak](hosted/before-steak.png) | [Beef tenderloin steak](hosted/after-steak.png) | 15 → 15 |
| `apple` | [Gala apple](hosted/before-apple.png) | [Raw apple with skin](hosted/after-apple.png) | 15 → 15 |
| `zznomatch123` | [No matches](hosted/before-zznomatch123.png) | [No matches](hosted/after-zznomatch123.png) | 0 → 0 |

## What the walk covers

Chrome loaded the two pages on the [Netlify PR preview](https://deploy-preview-430--revitalizedacademy.netlify.app/member/nutrition/). The [test](../../../../tests/food-search-hosted.cjs) verified the commit, both SQL file hashes, the served diary scripts, Netlify request IDs, result limits and mobile page width. It also checked that the first result for each food had visible calories or macronutrients. It selected the first apple on each version and checked the USDA identifier and initial quantity. No diary entry was saved.

The [manifest](https://6b2bafc08c7e49bceb4878c0--revitalizedacademy.netlify.app/preview.json) ties the comparison to `39e4043`. The before version uses the diary and search function at `f7def17`. The earlier task ID `6b29505b` could not be located in the repository. The current merged USDA implementation is the baseline.

Read-only inspection found no imported USDA table on staging or TEST. TEST held only three active catalog entries. The [preview](../../../../scripts/staging/food-search/README.md) runs both SQL versions in browser-local PostgreSQL with a sample member, a local lookup adapter and a fixed subset of [public FoodData Central data](../usda-sources.md). It includes 395 Foundation, 7,793 SR Legacy and 3,185 Branded records selected for ordinary foods, brands and label revisions. The two routes select different footer tabs. The hosted comparison excludes real authentication, a hosted database, live USDA fallback, private foods and writes.

## Changes and safety

- The [migration](../../../../supabase/migrations/20261223105545_member_food_search.sql) replaces only the search function. It uses the existing English GIN index, keeps numeric and very short terms exact and accepts prefixes on longer terms. It matches common names, alternate spellings and inverted USDA headings before the 15-row limit. When two generic records have the same label, the entry with measured calories or macronutrients takes priority. No missing values are filled in.
- It gives plain foods priority for generic searches and an explicitly requested maker priority for brand searches. For identical branded labels it keeps the newest matching release per normalized barcode, then spreads same-name packages behind distinct choices. Exact barcode checks and per-100 g source data are preserved.
- The [diary](../../../../member/nutrition/diary.js) combines verified catalog and USDA results by relevance, preserves the reference function’s order and keeps unverified and personal results behind trusted matches.
- The local suite exercised membership denial, anonymous access, direct table restrictions, malformed inputs, source nutrients, portions, package revisions and GTIN validation. The function keeps the same signature and authenticated-only grant. No hosted migration, table change, data import, production deployment or merge took place.
- To back out the draft, revert the diary changes. If the function has been installed on an isolated copy, restore only the prior [search definition and grants](../../../../supabase/migrations/20261216001235_usda_reference_foods.sql) using `CREATE OR REPLACE FUNCTION`. Replaying the table migration is unnecessary.

## Separate 355,000-row local check

[Three measurements per query](scale-comparison.json) used PostgreSQL 17.12 over loopback, running the original and revised functions in both orders on the same isolated database. All 13 food searches produced the intended food or maker first. Their median times ranged from 5 to 280 ms after the change. The wider search costs more. For example, `apple` moved from 19 to 280 ms and the extra broad prefix `che` from 1 to 1,442 ms. These measurements are a local diagnostic. Hosted latency and full-catalog coverage remain unverified.

The timing sample includes the same 8,188 generic names plus 346,812 Branded records with nutrients, ordered by `(fdc_id * 2654435761) % 4294967296, fdc_id` before taking the sample. It keeps public IDs, names, brands, barcodes and dates. To isolate search costs it uses reduced nutrient data, a placeholder version, minimal metadata and no portions. Only the separate hosted fixture is used for the screenshot comparison.

Before any rollout, check broad-prefix latency and member access on a representative non-production database with full profiles and the real lookup service.

## Local checks

| Check | Result |
| --- | --- |
| `npm test` | 315 passed |
| `npm run test:backend` | 528 passed across 38 test files |
| Nutrition and browser tests below | 52 passed |
| Preview guard and member lookup checks below | 2 passed |
| `npm run check:js` | 233 files passed |
| `npm run test:office-recovery` | 99 passed, two skipped without the locked snapshot |

```sh
node --test tests/{usda-import,usda-lookup,nutrition-review,personal-foods,personal-foods-browser,meal-matches,meal-photo-review,meal-analysis,meal-photo}.cjs
node --test scripts/staging/food-search/guard.test.cjs
node --test --test-name-pattern='member lookup' tests/fooddata.cjs
```

The independent legacy `tests/member-nutrition.cjs` harness references `member/member-nutrition.js`, which is absent at the baseline. The current diary tests above run against the active member app. The local runner could not fetch the JSR manifest for the frozen Deno checks. The GitHub regression workflow runs those checks and the Edge tests.
