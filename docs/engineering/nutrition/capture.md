# Reviewed photo and voice entries

[Original integration and key locations](audit.md) · [Restoration baseline](restore.md) · [Food data](usda-import.md) · [Member and coach review](logging.md)

Use **Netlify → revitalizedacademy → Project configuration → Environment variables → Add variable**. Select **Functions** scope, **Production** context and secret handling for `OPENAI_API_KEY`. The restored route still uses optional `OPENAI_MODEL` (default `gpt-4.1-mini`), `USDA_FDC_API_KEY` and the environment-matched food database. There is no second photo or voice integration to configure. The original Supabase Edge preview secrets do not enable this route.

## Member walkthrough

1. In **More → Nutrition → Add Food or Recipe**, choose **Log by photo** or **Log by voice**. With no key, both report that logging is not configured, before requesting media. Search and manual entry remain usable. The separate on-device voice search stays available on supported devices.
2. Choose or take a photo. Supply the origin, preparation, oil and optional notes. The browser re-encodes the image. **Analyze meal** sends it to the recovered Netlify endpoint. Review each proposed name, grams and nutrition, remove incorrect entries, edit the meal label or choose a different meal. The running totals update. No diary row exists until confirmation.
3. In the fixture, change the Fuji apple from 120 to 150 g. Breakfast uses FoodData Central 1750340, retaining the complete tracked profile. Confirm and reload. The stored energy is 87.30459 kcal. [Phone photo review](capture/photo-review-390.png) · [Desktop photo review](capture/photo-review-1440.png).
4. Record up to 60 seconds or choose a recording. The same Function transcribes with `gpt-4o-mini-transcribe` and sends the transcript to the existing Responses model. In the test, the providers return no comparable lentil stew. Review **AI estimate**, change the name to Lentil stew with herbs and save 200 g to lunch. The simulated estimate of 95 kcal per 100 g gives 190 kcal. [Phone voice review](capture/voice-review-390.png) · [Desktop voice review](capture/voice-review-1440.png).
5. Check both entries after reload. [Phone diary](capture/diary-390.png) · [Desktop diary](capture/diary-1440.png). On mobile the test drops the server response after the voice write, retries with the same request ID and verifies exactly two entries. Multi-item saves use the existing per-entry RPC. An interruption may leave some confirmed entries saved. Retry resumes at the first unconfirmed row. Cancel refreshes the diary.

## Data flow and test boundary

The server rechecks membership before reading uploads. The initial model call identifies foods and grams only. Each food is matched against eligible published RVA foods, the imported USDA reference, then comparable live USDA profiles. Name, preparation, brand and serving weight matter. Confirm all proposed matches. Estimates require a separate structured request containing only the names and indices of unmatched foods. An incomplete database search cannot authorize that fallback. A missing value on a matched record stays unknown. Source and edits are recorded with the entry. Correcting a label alone does not fetch another composition.

No raw recording, transcript or image is stored by the application or placed in a client log. Selected media and meal context are sent to OpenAI for processing. The Responses calls set `store: false`. Only confirmed food snapshots, source and meal notes enter the diary. The server does not pass the member bearer or diary to OpenAI. Ordinary usage limits apply. The function bounds the media, item count and duration of provider requests.

The local test used the packaged member code, Chromium at 390 and 1440 pixels, a generated JPEG and Chromium's simulated microphone, real snapshot SQL in PGlite and fixtures for the identity, day read, OpenAI and USDA providers. It establishes the route, confirmation, persistence and retry logic. No live recognition, hosted authorization, real account, camera, microphone or API key was tested.

Run `node --test tests/meal-*.cjs` with Playwright, Chromium and `@electric-sql/pglite@0.6.3` available. Set `RVA_MEAL_ASSET_ROOT` to the packaged site, `CHROMIUM_PATH` to the browser and optionally `MEAL_EVIDENCE_DIR` to a screenshot directory. After approved publication, repeat with an eligible test member, a real photo and recording, a known label and an unmatched food. Recheck the staff read-back and denied access. Netlify static deploy previews alone cannot establish hosted Function behavior.
