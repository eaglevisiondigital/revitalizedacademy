# LOCAL private recipe edit

**PASS locally. Hosted sign-in remains unproven by this run.** On January 1, 2027 at 03:01 UTC, Chromium opened the member diary at a 390 × 844 viewport with a simulated session. Playwright intercepted all requests. PGlite ran the private library SQL and recipe edit migration under the authenticated role with the synthetic fixture member. No hosted services were used.

| Step | Result |
| --- | --- |
| [Build the recipe](LOCAL-member-01-ingredients.png) | One scoop of Pure Protein 100% Whey, Rich Chocolate plus four tablespoons of Vital Proteins Collagen Peptides, Chocolate. |
| [Save](LOCAL-member-02-saved.png) | The library returned 68.2 g per serving with 250 kcal, 43 g protein, 13 g carbs and 3.5 g fat. |
| [Reopen](LOCAL-member-03-reopened.png) | Both ingredient names, source labels, quantities and serving weights returned. |
| [Change the whey to half a scoop](LOCAL-member-04-half-scoop.png) | The collagen stayed at four tablespoons. The editor recalculated the nutrition. |
| [Save again and reload](LOCAL-member-05-after-reload.png) | The same recipe ID returned 47.6 g per serving with 170 kcal, 30.5 g protein, 8.5 g carbs and 2.25 g fat. |
| [Open the saved recipe again](LOCAL-member-06-reopened-after-reload.png) | The editor still showed half a scoop, the unchanged collagen and the updated nutrition. |
| [Check cleanup](LOCAL-member-edit.json) | The test deleted its own recipe. The private library and diary had zero rows. |

The [local receipt](LOCAL-member-edit.json) includes recipe ID `6bc49a34-a626-461a-8ee6-3b3093a6bfed`, ingredients and database results. The response statuses represent intercepted local requests.

## Reproduce

Run from the repository root with Playwright, PGlite and Chromium installed. Set `RVA_CHROMIUM_PATH` if Chromium is in a custom location.

```sh
RVA_LOCAL_RECIPE_EVIDENCE=/tmp/rva-local-recipe node --test tests/supplements/local-edit.cjs
```
