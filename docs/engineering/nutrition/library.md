# Personal foods and recipes

The diary keeps custom foods, recipes and favorites private to the member. A saved item can be reused in another recipe. **Quick add** logs one serving to the selected meal. **Adjust portion** opens the existing portion editor. Removing an item from the library leaves previous diary entries intact.

## Local walkthrough

[Label form](library/label-390.png) · [Recipe preview](library/recipe-390.png) · [Copied diary](library/copied-390.png)

1. Open the diary on December 15, 2026. Enter the fixture barcode `036000291452` and choose **Create custom food from label**. The local provider returns no match. This code exercises the fallback only and has no asserted product association.
2. Save Banana with a 100 g serving. Enter 89 kcal, 1.09 g protein and 0 g lactose from [USDA 173944](https://fdc.nal.usda.gov/food-details/173944/nutrients). Leave other fields blank. Look up `00036000291452` and verify that the private food appears.
3. Choose **Create recipe**. Name it Fruit salad and enter two servings made. Add one serving of Banana and 150 g of [Fuji apple, USDA 1750340](https://fdc.nal.usda.gov/food-details/1750340/nutrients). Open **Whole recipe and per serving**. Calories per serving are `(89 + 1.5 × 58.20306) / 2 = 88.152295`. Protein rounds to 0.656328 g. Lactose is zero. Water is incomplete because the custom food omits it. The server recalculates the recipe from its ingredients and preserves only complete totals.
4. Save the recipe. Verify that the diary is still empty. In **My foods and recipes**, quick add Fruit salad to breakfast. Reload, open **Recent**, mark the entry as a favorite and quick add the favorite to lunch.
5. On December 16, copy breakfast from December 15. On December 17, copy the entire December 15 diary. Confirm one entry on the first destination and both meal groups on the second. Copying appends to existing entries.
6. Use **Adjust portion** to save 1.5 servings of Fruit salad for any day. December 17 still has two entries. On December 18, log the saved meal. Verify a serving-based snapshot and 0.984492 g protein.

## Reproduction and scope

Run the [UI tests](../../../tests/personal-foods.cjs) and [Chromium walkthrough](../../../tests/personal-foods-browser.cjs) from the repository root. The latter needs Playwright and PGlite in the Node module path. The local run used Playwright 1.62.1 and `@electric-sql/pglite` 0.6.3.

```sh
node --test tests/personal-foods.cjs
CHROMIUM_PATH=/usr/bin/chromium RVA_MEAL_PROOF=/tmp/library-proof node --test tests/personal-foods-browser.cjs
```

Chromium used 390 × 844 and 1440 × 1000 viewports. The screenshots show the mobile controls. The browser test loads the production HTML and scripts, runs the library, snapshot, copy and saved-meal migrations in an isolated local database, and checks the persisted rows. Authentication, the hosted day read contract and provider responses are fixtures. Nutrient inputs come from [recorded USDA rows](../../../tests/fixtures/usda-foods.json). Hosted sign-in, camera scanning and live provider calls remain unverified here.
