# Member tracking review for draft #465

[Detox Markers Tracking](https://deploy-preview-465--revitalizedacademy.netlify.app/member/detox/) · [Meal Plans](https://deploy-preview-465--revitalizedacademy.netlify.app/member/nutrition/) · [Search foods](https://deploy-preview-465--revitalizedacademy.netlify.app/member/nutrition/#food-search)

The draft uses the TEST project `ferlxtisjxdvkjkgkqiy` and synthetic payment mode. It includes no production release. Check `tracking-build.json` against the draft head before reviewing the preview.

## What the numbers mean

Each day with a bowel movement logged earns one point. Each day with a urination logged earns one more. Repeat entries count on the graph. They do not earn extra points. This score measures logging coverage. It has no clinical interpretation.

The date uses the diary's Chicago calendar. Daily shows four six-hour windows. Weekly shows seven days. Monthly covers thirty days in five six-day groups. Annual covers twelve calendar months through the selected date. The denominator reflects only the days covered so far.

Water, fiber, protein and energy come from the same member's diary for the selected dates. The longer ranges also show totals under each bar group with data. Empty measurements stay blank. Zero is a recorded value. On multi-day views each nutrient has a count of the days with a measurement.

**Can food explain a change in the score?** You can compare the entries over time on the page. More frequent logging alone will raise the score. Meals may be missing, and the graph cannot establish a cause. Studying a relationship would require repeated, consistently recorded days, an agreed outcome such as stool consistency or event frequency, and attention to timing, missed days, medication and other influences. The page makes no prediction or treatment recommendation.

## Search and reuse

Choose a meal category and save a serving. Saving leaves the diary untouched. Tapping the saved meal adds it to that day's diary. The search view accepts foods and brands, shows matching results inside the selected category and lets the member log a serving directly or choose its portion first. Favorites includes available saved meals where the separate library is unavailable. Processing filters use food names. Check the ingredients on the package for details.

The TEST source uses the existing private USDA reference schema. Its 11,373 records come from [the #430 reference set](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7878a1f/docs/engineering/nutrition/food-search/README.md). The earlier 355,000-row test used a separate local timing sample with reduced data. The browse function queries the table directly, including new rows added to it. The smaller TEST set cannot establish behavior at full scale.

### Separate local scale check

[Search results and timings](tracking-scale.json) record the same member browse function on PostgreSQL 17.12. The local table contained the 11,373 TEST foods and 343,627 additional branded records from the [pinned USDA mirror](usda-sources.md), for 355,000 distinct FDC IDs. The extra records retained measured energy, names, brands, barcodes and publication dates. They omitted portions and other nutrients. They stayed outside TEST.

Fuji and Treecrisp matched. A brand outside the smaller set, Jalanvina, returned apricot jam #356535. Fish & Seafood returned pollock and Vegetables & Fruits returned kale. Treecrisp matched the produce filter and disappeared under seafood. Pagination and the anonymous and inactive account denials passed. These timings describe local search costs only.

## Schema and checks

- The existing TEST marker schema corresponds to `20261226144224_member_detox_markers.sql`. Keep the installed copy. The bowel records also appear in the prior history view. Urination and additional observations are private.
- The reference schema and member browse RPC use `20261216001235_usda_reference_foods.sql` and `20261228004839_member_food_browse.sql`. The TEST graph read in `20261228055438_member_detox_nutrition.sql` uses the diary membership check and restricts rows to the signed-in author and contact. It was installed directly on TEST. Check the actual functions before reconciling any migration ledger.
- Use the backend regression workflow and run `node --test tests/{personal-foods-browser,member-detox,food-browse-db,detox-markers-db,personal-foods,member-bowel-logging,nutrition-review,learn-articles,member-program-library}.cjs` with Playwright, Chromium and PGlite available. The browser and SQL tests include late responses, sign-out, ownership, missing data and date boundaries.
- The draft-only Actions job checks the deployed SHA, TEST configuration and signed-out gates. A signed-in run also needs an operator's public Ed25519 key in the `Tracking-Review-Key` commit trailer. The operator verifies the run, head, attempt and ephemeral X25519 recipient published by that job. The one-use TEST review follows the #459 workflow. The operator sends an EdDSA-signed, ECDH-ES encrypted review over TEST Realtime for the exact run, with two fresh synthetic diary members, the designated read-only synthetic intake member and two private receipt uploads. No administrator key goes to the browser or job.
- The walk uses December 27, 2026 in separate Chromium contexts. It checks the intake against the signed-in response, saves a lunch, quick-adds twice, tests name, brand and categories, adds a third serving, logs both markers and checks every chart bucket. It compares the four diary nutrient sums against all four periods while the other account remains empty. After deletion it reloads both pages and signs out. Panel screenshots omit fixed navigation so it cannot obscure content. The viewport capture retains the navigation.
- Keep the receipt and screenshots outside the repository. Remove only the disposable members and their test data after the review. Leave the designated intake fixture unchanged. For rollback, withdraw the draft preview and retire only the new browse and graph functions if no other TEST consumers need them. Preserve diary records and the shared reference schema.
