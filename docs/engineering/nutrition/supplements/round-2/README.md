# Supplement search and private recipe edits

January 1, 2027 · [Draft #472](https://github.com/eaglevisiondigital/revitalizedacademy/pull/472) · [TEST preview](https://deploy-preview-472--revitalizedacademy.netlify.app/member/nutrition/) · [Deployment and TEST responses](TEST-status.json)

| Check | Result | Evidence |
| --- | --- | --- |
| Combine #465 and #472 | **PASS** | [#465](https://github.com/eaglevisiondigital/revitalizedacademy/pull/465) had already merged on December 30 at 22:37 UTC. Its final commit is an ancestor of main. The conflict check returned zero and GitHub marked #472 mergeable. |
| Save and edit a private recipe locally | **PASS** | [Six browser steps and stored values](LOCAL-README.md). A simulated member session used the actual recipe SQL in PGlite. |
| Install and verify the RPCs on TEST | **FAIL** | Both the schema read and the migration ledger timed out. No migration ran. The hosted schema remains unknown. |
| Sign in on TEST and edit the recipe | **UNPROVEN** | Auth and the database API returned HTTP 522. The previous December 29 test proved diary entries, a separate operation. |
| Sign in as a coach and save a branded recipe for a client on TEST | **UNPROVEN** | The same outage prevented coach sign-in. No recipe or assignment was created on TEST in this round. |

## How the two searches work together

The existing 13 filters, favorites and USDA paging remain in place. Search by brand, flavor, product or alias. **Supplements** shows all 18 labels and keeps them out of unrelated food categories. The Detox shortcut opens that filter on the selected day. A quick add logs the label serving. Choosing the product name opens portion controls. **Save a meal** keeps the serving and its source.

Git evaluated [draft commit 5d25a59](https://github.com/eaglevisiondigital/revitalizedacademy/commit/5d25a5912a7411ebe9ed989de3726119fa41b25a) against [main at 9fc13f0](https://github.com/eaglevisiondigital/revitalizedacademy/commit/9fc13f064aeeaad0d66cca932b6cee7a15b6e0f9) with `git merge-tree --write-tree`. I checked out the resulting file tree in an isolated directory and ran [103 checks](combined-tests.txt). All passed. Neither branch moved during the check. The draft contains no merge commits since its base. Netlify built the draft with the TEST project and synthetic payments. No production files were published.

## What the member can edit

Open **My foods and recipes**, choose **Edit recipe**, adjust an ingredient and choose **Save changes**. The editor uses the original labels, amounts and nutrient values. The update checks the member and contact, locks the private row, checks for a newer edit and recalculates the totals. It keeps the same recipe ID and leaves past diary entries alone.

In the [local check](LOCAL-member-edit.json), one scoop of Pure Protein Rich Chocolate whey and four tablespoons of Vital Proteins Chocolate Collagen Peptides made one serving. Changing the whey to half a scoop changed the saved serving from 250 kcal, 43 g protein, 13 g carbs and 3.5 g fat to 170 kcal, 30.5 g protein, 8.5 g carbs and 2.25 g fat. The [saved card](LOCAL-member-05-after-reload.png) and [reopened editor](LOCAL-member-06-reopened-after-reload.png) showed the change after reload.

## Hosted checks still open

Read the TEST schema and migration history before applying anything. The [existing private library](../../../../../supabase/environment-migrations/client-nutrition/20261216001540_member_personal_foods.sql) supplies the tables, read, save and delete functions and serving math. It requires the existing membership, barcode, diary and saved meal functions. The [edit migration](../../../../../supabase/environment-migrations/client-nutrition/20270101011648_member_recipe_edit.sql) adds the owner-scoped update. Check for existing objects and reconcile any differences before installing missing pieces. The [database tests](../../../../../tests/member-recipe-edit-db.cjs) cover ownership, repeat requests, inactive access, stale changes and serving calculations.

The [member browser test](../../../../../tests/supplements/member-edit.cjs) checks both saves, reads back the recipe after reload and removes only its own entry. The [coach browser test](../../../../../tests/supplements/coach-walk.cjs) checks the synthetic coach's permissions and assignment, adds a label serving, verifies the linked client meal after reload and checks the member's plan. It archives the synthetic recipe and marks its meal skipped. A run must verify the TEST origin, project, synthetic identities and preview commit before writing.

DT grades the draft. Justyn's exact product list is still pending.
