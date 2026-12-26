# Member tracking and food search

This draft covers items 3 and 4 from the December 26 round. The source for the marker forms and check-in is [Justyn's document](https://3.basecamp.com/6255808/buckets/48467554/documents/10635458537). The results below describe local checks. Hosted proof requires a repeat on the draft preview.

## Detox Markers

Open **My Program → Detox → Track detox markers**. The diary uses the member's local day. An open form stays on that day across midnight. The date picker can revisit earlier entries. The frequency graph groups counts by day, Monday-based week, calendar month or calendar year through the selected day. A missing entry means no recorded event.

The [forward migration](../../../supabase/environment-migrations/member-app/20261226144224_member_detox_markers.sql) belongs to the member-app track after bowel logging. Confirm the target is TEST, check its ledger and verify the existing private bowel membership and save functions before applying this file alone. No historical SQL needs to be replayed.

* Existing bowel entries stay in the shared diary. Time, Bristol type and note remain visible under its assigned-coach policy. Speed and ease are linked privately and deleted with the original entry.
* Urination and check-in records belong to the authenticated diary member. The new private tables have row security, no direct grants and no staff access. Calls derive the contact from the existing membership gate. Only the requested day's notes and the latest check-in through that date are returned alongside counts.
* The page shows recorded water and fiber alongside counts. These observations do not establish cause and effect. The page displays related intake answers under their existing keys and makes no changes to the questionnaire or Roadmap.
* Scores come from the seven-section check-in. Each assessment stores 43 choices, including one of two reproductive question sets. Editing replaces only the selected day's check-in. Daily bathroom counts do not change a score.
* The named red flags take priority. The check-in asks about the member's usual pattern over one to three weeks, so an answered C in the colon section is treated as consistent. A majority means more than half. If no majority or explicit red rule applies, the result says Mixed. Any red section overrides the overall majority. The colors are coaching prompts. No numeric or clinical grade is assigned.

## Nutrition

Choose a meal type under **Quick add**. **Search foods** can log a serving directly from the diary’s available foods and recipes. When the private template library is available, **Save a meal** keeps a serving there without logging it. Select the saved meal to add it to the chosen day. Scheduled templates appear on their selected weekdays only. The original amount editor, custom foods, recipes, photos and barcode entry remain available.

Use **Search foods** for the full-screen search. Enter a name or brand, then choose one of the 13 filters. Choose the result name to adjust the portion or **Quick add** to log one serving. Favorites come from the member's private library. The search respects explicit category labels. Where sources lack them, it uses word matches on returned food names. This is a browsing aid, not an ingredient analysis. Processing filters can miss products or match the wrong one. TEST uses its own authenticated USDA reference lookup where available. If online search fails, the browser still filters the foods and recipes returned with the diary. It never contacts another project’s food database. If the personal library cannot load, Favorites shows an unavailable message. If templates cannot load, the diary hides the actions that would try to save a meal.

## Verification

Run `node --test tests/member-detox-and-search.cjs tests/member-bowel-logging.cjs tests/nutrition-review.cjs tests/learn-articles.cjs tests/release-338-assets.cjs`. In the existing PGlite test environment run `node --test tests/detox-markers-db.cjs` for the new SQL, ownership, malformed inputs, cross-member denial, revocation, integration with the existing diary and deletion.

The [hosted walk functions](../../../tests/member-tracking-hosted.cjs) take a Playwright page already signed in as a synthetic TEST member and a private evidence directory. Check the preview receipt against the draft head first. The two functions run independently. Use a fresh test member or verify that no unrelated personal details are visible before capturing screenshots.

1. Run `detox(page, evidence)`. Log a Bristol type 4 event under three minutes. Log a relaxed, pale-yellow urination. Verify both after reload and open each frequency range. The walk deletes its own two events and reloads to verify cleanup.
2. Run `nutrition(page, evidence)`. Choose Lunch and find an existing catalog food or recipe under a specific category. Search for its name in that category and choose **Quick add**. Check the write’s source, slot and serving count. Reload, verify the exact entry under Lunch, remove only the row returned by that write and check a second reload. If the member has no categorized source, the walk stops before writing.

Keep proof scoped to these exact actions. The catalog walk checks member search and persistence. It makes no claim about personal foods, saved meals or hosted USDA coverage. A failed or interrupted walk needs a separate cleanup check for any entries it created.
