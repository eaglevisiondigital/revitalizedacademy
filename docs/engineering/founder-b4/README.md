# Challenge owners can log their own progress

**Preview** · RVA Founder B4, local Chromium at `/portal/#content-library` → **Challenges**. The test browser intercepts `rva-founder-b4.test` locally. These screenshots compare the shared base `48d0a0d` with this branch. No public URL, hosted sign-in, deployment or remote migration was used.

| Viewport | Base | Creator controls | Corrected entry | Reopened after editing |
|---|---|---|---|---|
| 390 × 844 | [Before](before-390.png) | [After](after-390.png) | [4,000 of 10,000](saved-390.png) | [4,000 of 8,000](reopened-390.png) |
| 1440 × 1000 | [Before](before-1440.png) | [After](after-1440.png) | [4,000 of 10,000](saved-1440.png) | [4,000 of 8,000](reopened-1440.png) |

## What changed

The existing Content Library had **Edit**. Progress required an active client enrollment, which creating a challenge never supplies. The challenge manager in a client’s record offered enrollment and creation but lacked an edit action.

* Open **My progress** beside **Edit** in the library, or beside **Edit challenge** in a client’s challenge manager. Both locations use the same editor. Changes to the definition affect the whole challenge.
* The creator can add or correct one private value per UTC day during the challenge. Totals follow the selected aggregation, metric and date range. A changed metric preserves the prior entries separately.
* Staff entries stay separate from client enrollments, points and health data. A creator who also participates as a client still uses Member → Challenges for that enrollment. Existing `learning.manage` rights continue to govern shared library edits. Only the active creator with this permission can read or write their staff entries. Clients retain their existing member progress controls.

## Verification

The [browser walkthrough](../../../tests/challenge-owner-browser.cjs) used synthetic staff identity and simulated unrelated portal services. The actual Supabase JS client sent challenge reads, updates and RPC calls to loopback PostgREST 13.0.7 backed by disposable PostgreSQL 17.12 with the repository baseline and forward migrations. At both widths the creator saved 2,500 steps (25%), corrected to 4,000 (40%), edited the published title and goal, and reopened the portal to see **Daily walks** at 50%. The database contained one daily entry. The staff reset removed the private dialog.

* [PostgreSQL authorization test](../../../tests/backend/challenge-owner.test.cjs) covers anonymous, client, other manager, inactive and explicit permission denial, creator spoofing, direct table access, stale writes, invalid values, changed goals, four aggregations and closed challenges. The new [migration](../../../supabase/migrations/20261215170243_challenge_owner_progress.sql) remains local.
* [DOM tests](../../../tests/challenge-detail.cjs) cover contact-drawer editing, a pending response across logout, double-submit suppression, stale revisions and existing client controls. The [member database regression](../../../tests/challenge-detail-db.cjs) checks household and individual isolation using the prior member migration on PGlite.
* For reproduction use Node with the project dependencies, Playwright, Chromium, PGlite 0.6.3, PostgREST and the disposable PostgreSQL setup documented in [source recovery](../../../supabase/SOURCE_RECOVERY.md). The browser runner requires the base commit locally. Run `node --test tests/challenge-detail.cjs tests/challenge-detail-db.cjs`, then `RVA_B4_PROOF=docs/engineering/founder-b4 node --test tests/challenge-owner-browser.cjs`. Set `RVA_CHROMIUM_EXECUTABLE` and `RVA_POSTGREST` for custom binary locations. The native test is part of `npm run test:backend` and was also run separately on the full disposable schema.

Hosted authentication, real accounts and production packaging remain outside this local acceptance. Any later rollout requires migration review and a coordinated portal update.
