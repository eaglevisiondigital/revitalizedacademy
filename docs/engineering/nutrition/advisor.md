# Nutrition context in the existing AI Advisor

[Phone](signals/390-advisor.png) · [Desktop](signals/1440-advisor.png) · [Work Desk phone](signals/390-signals.png) · [Work Desk desktop](signals/1440-signals.png) · [Staff walkthrough and counting rules](work-signals.md)

The locked member page at `/member/ai-coach/` reads `get_my_ai_coach_chat`. The [historical contract](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bf742d7/supabase/migrations/20261205082821_client_ai_coach_chat.sql) requires full membership and an active Advisor entitlement. Its knowledge check also requires an active embedded chunk from an approved source. The chat deliberately has no generation path. Founder-source verification for Justyn and Elle remains a separate platform dependency.

The new disclosure gives members factual diary context in that existing surface. No questions, diary contents or inferences go to a model or staff message. The composer remains disabled. This delivers the factual context and coach signals. Personalized generated answers using that context remain unavailable until the platform's knowledge and answer contract supports them.

## Preview walkthrough

1. Open **AI Advisor** with the knowledge base unavailable. The existing history and unavailable status remain. There is no nutrition request or composer action.
2. In the synthetic fixture with approved knowledge but generation unavailable, expand **My last seven days of nutrition**. The app requests the summary only on expansion. The server rechecks knowledge availability and nutrition membership, derives the contact from the current session and accepts no client ID. Only the previous seven completed Central Time days are included.
3. Check the example of six logged days with three measured days per nutrient. One protein reading is below the current 50 g minimum. Two water readings are below the 1,800 g target. Missing data and general reference numbers create no signal. **Review my diary** opens the existing nutrition page.
4. Close and reopen. Sign out while a request is pending. No late result or question history may appear. Revoke the knowledge or nutrition grant and confirm that direct reads fail. A second account can receive only its own summary.
5. As an authorized coach, open **Work Desk → Nutrition signals**. Review daily totals and open the intended contact. A CRM-only account receives no diary records. These read-only signals do not create tasks or change counts.

Run `node --test tests/advisor-nutrition.cjs tests/work-signals*.cjs` with Playwright, Chromium and PGlite 0.6.3 available. Set `RVA_COACH_ASSET_ROOT` to the packaged site and `RVA_CHROMIUM_EXECUTABLE` to the browser. The tests use synthetic accounts, a local database and mocked browser RPCs. The Advisor JavaScript was recovered from the locked public build and extended without changing page styling.

Before an authorized release, reconcile both new Track 3 environment migrations in filename order, the active Advisor helper, paid-member access and the dashboard privacy rules with the actual project. Verify the knowledge gate, member isolation, client assignment, real diary read-back and permission revocation with hosted test accounts after publication. If approved knowledge is absent the disclosure stays hidden.
