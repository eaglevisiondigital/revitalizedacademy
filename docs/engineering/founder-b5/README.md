# B5 · Recipe instructions

**Preview** · Founder B5, offline Chromium at `founder-b5.test`. Playwright intercepts every request. Member identity and RPC responses are simulated. The staff check opens the actual Recipe Builder in isolation with a synthetic content manager. This is local development evidence only.

## Why the method disappeared

A nutrition import cleared `recipes.instructions` and retained a previous copy on the recipe. The [existing recovery](../../../supabase/migrations/20261214201137_preserve_recipe_instructions.sql) from #342 restores eligible published methods and protects them from a repeat blank import. Member recipe detail already shows saved instructions, but a long ingredient list can push them below the fold on phones. The staff **Build Recipe** window omitted the field entirely, even for recipes with a saved method.

Both mobile member views now offer **Jump to instructions** above the ingredient checklist when a method exists. The button scrolls inside the current view and focuses the heading. **Content Library → Recipes → Build Recipe** reads and displays the same saved text above the ingredients. Staff still change directions through **Edit**. The builder retains its `learning.manage` gate.

## Proof on Raw Tomato Soup

The member comparison uses a disposable PostgreSQL database (PGlite) with a synthetic published row. Before shows the empty post-import field on `48d0a0d`. After shows the same row following recovery with the existing SQL. Both views display both steps. The 138-character method reconstructed from each rendered list matches the [prior verified method hash](../justyn-basecamp/proof/recipes.json). All 12 ingredient checkboxes and nutrition remain visible. The builder comparison holds the method present on both sides to isolate the display bug.

| Surface | 390 × 844 | 1440 × 1000 |
| --- | --- | --- |
| Member library dialog | [Before](dialog-before-390.png) · [Shortcut](dialog-top-after-390.png) · [After](dialog-after-390.png) | [Before](dialog-before-1440.png) · [After](dialog-after-1440.png) |
| Member standalone page | [Before](detail-before-390.png) · [Shortcut](detail-top-after-390.png) · [After](detail-after-390.png) | [Before](detail-before-1440.png) · [After](detail-after-1440.png) |
| Staff builder | [Before](builder-before-390.png) · [After](builder-after-390.png) | [Before](builder-before-1440.png) · [After](builder-after-1440.png) |

All 18 focused tests passed, including text safety, denied access, sign-out cleanup, recovery eligibility, blank reimports, keyboard focus and on-screen visibility. The JavaScript syntax check passed for 196 files.

## Reproduce

Run with project dependencies, Playwright and `@electric-sql/pglite@0.6.3` available to Node. The browser test reads the baseline from Git. Set `RVA_CHROMIUM_EXECUTABLE` to a local Chromium binary if needed. Omit `RVA_RECIPE_SHOTS` to run without writing images.

```sh
node --test tests/recipe-instructions.cjs tests/recipe-instructions-db.cjs tests/recipe-calculation-integrity.cjs tests/recipe-builder-calculation.cjs
RVA_RECIPE_SHOTS=docs/engineering/founder-b5 node --test tests/recipe-instructions-browser.cjs
```

## Boundaries

No production data, remote migration, deployment, or change to the locked release package. The prior [editorial inventory](../justyn-basecamp/recipe-review.md) identified 48 recovery candidates, including 25 with ingredient-count changes, and 78 without usable source directions. Raw Tomato Soup is one of the 25. Its saved wording is verified here. Editorial review of quantities, ingredients and yield remains open. No directions were generated. A release would also need to include the updated staff builder in its locked asset inventory.
