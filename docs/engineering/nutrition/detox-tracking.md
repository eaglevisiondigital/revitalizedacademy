# Member tracking review for draft #465

[Detox Markers Tracking](https://deploy-preview-465--revitalizedacademy.netlify.app/member/detox/) · [Meal Plans](https://deploy-preview-465--revitalizedacademy.netlify.app/member/nutrition/) · [Search foods](https://deploy-preview-465--revitalizedacademy.netlify.app/member/nutrition/#food-search)

The draft uses the TEST project `ferlxtisjxdvkjkgkqiy` and synthetic payment mode. It includes no production release. Check `tracking-build.json` against the draft head before reviewing the preview.

## Justyn Oliver's Detox material

On December 23, Justyn [linked the specification](https://app.basecamp.com/6255808/buckets/48467554/chats/10192565480@10635460607) for daily logging and a check-in on joining and throughout the program. The source is [Detox Markers Tracking](https://app.basecamp.com/6255808/buckets/48467554/documents/10635458537). The earlier [Drainage Markers Assessment](https://app.basecamp.com/6255808/buckets/48467554/uploads/10206463639) includes a follow-up at the next coaching session.

| Item | At 652f2715 | Changes for founder review |
| --- | --- | --- |
| Daily bowel movements | Seven Bristol types, three timing choices, a five-position ease slider starting in the middle and optional notes | Added the requested poop emoji and +1. Save records one event. The repeated form in the document uses this same action. |
| Daily urination | Five colors from clear to brownish orange, four ease choices and optional notes | Added the toilet emoji and +1. Save records one event. |
| First and repeat assessments | All 47 questions and 141 answer choices, saved by date. Each path shows 43 questions. | Added the purpose, 1 to 3 week instructions, a color key, visible A/B/C labels, direct links and a result as each section is completed. |
| Grading and guidance | Saved summary, flag rules and some coaching guidance | Restored all three actions for each of seven sections, the worsening-symptoms caution, final reflection and a prompt to discuss pace and a Holistic Clarity topic at the next coaching session. |
| [My Program](https://app.basecamp.com/6255808/buckets/48467554/documents/10627457463) | Assigned Detox guides and the tracker used separate pages. The shortcut opened the course library. | The shortcut opens tracking directly. Assigned guides remain available under their existing permissions. Related intake answers now include supplements and previous detox experience. |
| [Logging supplements](https://app.basecamp.com/6255808/buckets/48467554/chats/10192565480@10617955403) | The diary supported supplement entries. | The tracker opens the dated Supplements search and lists those entries from the same diary. |
| [Progress history](https://app.basecamp.com/6255808/buckets/48467554/chats/10192565480@10628732096) and [bowel log placement](https://app.basecamp.com/6255808/buckets/48467554/chats/10192565480@10628751705) | Frequency graphs on Detox and an extra bowel editor on Meal Plans | Added a seven-day history card near nutrition adherence in Progress Metrics and removed the Meal Plans editor. Progress still supports the shared bowel log. |

The seven sections cover colon, kidneys, liver and bile, lymphatic, glymphatic, reproductive (one of two paths) and lungs. Specific C flags override the majority. A C on a question about the usual colon pattern counts as consistent over the review period. The source leaves split votes open. This draft uses Yellow without a flag or majority, with the rule visible in the results. Any Red section makes the overall result Red. These are coaching prompts. They cannot diagnose a condition, establish whether a pathway is open or confirm that a detox is safe.

## What the numbers mean

The Daily Detox score gives one point per logged bowel movement or urination on the selected date. Its two targets are one bowel movement per meal logged in Nutrition and two urinations per liter of the daily water goal. Foods in the same meal count together. Water and supplement entries do not count as meals. The score uses the goal even if no water has been logged. A general water reference is labeled when the diary supplies one. If the diary is unavailable, the tracker keeps showing the counts without inventing targets. The graph period does not change the daily score. The Drainage Markers Assessment keeps its separate grading rules.

The date uses the diary's Chicago calendar. Daily shows four six-hour windows. Weekly shows seven days. Monthly covers thirty days in five six-day groups. Annual covers twelve calendar months through the selected date. The denominator reflects only the days covered so far.

Water, fiber, protein and energy come from the same member's diary for the selected dates. The longer ranges also show totals under each bar group with data. Empty measurements stay blank. Zero is a recorded value. On multi-day views each nutrient has a count of the days with a measurement.

**Can food explain a change in the score?** You can compare the entries over time on the page. More frequent logging alone will raise the score. Meals may be missing, and the graph cannot establish a cause. Studying a relationship would require repeated, consistently recorded days, an agreed outcome such as stool consistency or event frequency, and attention to timing, missed days, medication and other influences. The page makes no prediction or treatment recommendation.

## Search and reuse

Choose a meal category and save a serving. Saving leaves the diary untouched. Tapping the saved meal adds it to that day's diary. The search view accepts foods and brands, shows matching results inside the selected category and lets the member log a serving directly or choose its portion first. Favorites includes available saved meals where the separate library is unavailable. Processing filters use food names. Check the ingredients on the package for details.

The TEST table now contains 355,000 distinct USDA FDC IDs. The [#430 reference set](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7878a1f/docs/engineering/nutrition/food-search/README.md) supplied 11,373 records. Another 343,627 branded records came from the [pinned mirror](usda-sources.md). The total includes 395 Foundation, 7,793 SR Legacy and 346,812 branded records. USDA can publish several releases of a product under different IDs.

The import selected additional branded IDs in ascending order, excluding the existing set and requiring a usable name, brand and measured energy of 0 to 1,000 kcal per 100 g. The repository importer normalized 4,339,622 nutrient values and 297,314 gram portions. The existing import function inserted all additional IDs in 3,437 batches. It left existing records intact. The SHA-256 of the comma-separated ID list in numeric order matched between the source and TEST at `19202422d7b64a0791b098c1fe0241b54835a74ae94baa166f84e680cde7ac05`.

At 355,000 records, browsing Vegetables & Fruits, Meat & Animal Products and Processed without a search term exceeded the TEST database timeout. The `usda_foods_category_page_order` index matches the sort order for that empty term. The query can stop once it has the requested page and one lookahead record. The index leaves the food contents, result ordering, timeout and access rules unchanged.

### Paid member and catalog verification

The dedicated preview workflow uses the existing paid TEST diary fixture for Progress. It checks the member's paid status, creates temporary markers including a repeated event and one outside the seven-day period, and compares the Metrics card to the dated Weekly graph. It checks each daily count and the score, removes only its own entries and verifies the original weekly totals.

The workflow uses a disposable member for the expanded catalog. It checks all 11 food categories with an empty search term. It searches for Tutturosso Italian diced tomatoes (#344605) by name and Jalanvina apricot jam (#356535) by brand. Both IDs came from the new set. It checks the USDA results across two pages, applies category filters, and verifies that one serving of jam saves to Lunch and can be removed after a reload. The default serving is 100 g. The source also provides a 15 g label portion.

### Separate local scale check

[Search results and timings](tracking-scale.json) record the same member browse function on PostgreSQL 17.12. The local table contained the 11,373 TEST foods and 343,627 additional branded records from the [pinned USDA mirror](usda-sources.md), for 355,000 distinct FDC IDs. The extra records retained measured energy, names, brands, barcodes and publication dates. They omitted portions and other nutrients. The hosted import used the same IDs with the full normalized nutrient and portion data available in the source.

Fuji and Treecrisp matched. A brand outside the smaller set, Jalanvina, returned apricot jam #356535. Fish & Seafood returned pollock and Vegetables & Fruits returned kale. Treecrisp matched the produce filter and disappeared under seafood. Pagination and the anonymous and inactive account denials passed. These timings describe local search costs only.

## Schema and checks

- The existing TEST marker schema corresponds to `20261226144224_member_detox_markers.sql`. Keep the installed copy. The bowel records also appear in the prior history view. Urination and additional observations are private.
- The reference schema, member browse RPC and category index use `20261216001235_usda_reference_foods.sql`, `20261228004839_member_food_browse.sql` and `20261228203403_usda_category_page_order.sql`. The TEST graph read in `20261228055438_member_detox_nutrition.sql` uses the diary membership check and restricts rows to the signed-in author and contact. It was installed directly on TEST. Check the actual functions before reconciling any migration ledger.
- Use the backend regression workflow and run `node --test tests/{personal-foods-browser,member-detox,food-browse-db,detox-markers-db,personal-foods,member-bowel-logging,nutrition-review,learn-articles,member-program-library,member-progress-accuracy}.cjs` with Playwright, Chromium and PGlite available. The browser and SQL tests include late responses, sign-out, ownership, missing data and date boundaries.
- The draft-only Actions job checks the deployed SHA, TEST configuration and signed-out gates. A signed-in run also needs an operator's public Ed25519 key in the `Tracking-Review-Key` commit trailer. The operator verifies the run, head, attempt and ephemeral X25519 recipient published by that job. The one-use TEST review follows the #459 workflow. The operator sends an EdDSA-signed, ECDH-ES encrypted review over TEST Realtime for the exact run, with two fresh synthetic diary members, the designated read-only synthetic intake member, the paid TEST diary member and two private receipt uploads. No administrator key goes to the browser or job.
- The walk uses December 27, 2026 in separate Chromium contexts. It checks the intake against the signed-in response, saves a lunch, quick-adds twice, tests name, brand and categories, adds a third serving, logs both markers and checks every chart bucket. It compares the four diary nutrient sums against all four periods while the other account remains empty. After deletion it reloads both pages, checks supplement logging and the Detox shortcut, and submits a Green check-in, a Red edit and a Yellow repeat. It checks both paths, previous answers and member separation before signing out. Panel screenshots omit fixed navigation so it cannot obscure content. The viewport capture retains the navigation.
- Keep the receipt and screenshots outside the repository. Remove only the disposable members and their test data after the review. Leave the designated intake fixture unchanged. For rollback, withdraw the draft preview and retire only the new browse and graph functions if no other TEST consumers need them. Preserve diary records and the shared reference schema.
