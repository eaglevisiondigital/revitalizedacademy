# Restore the original CL-12 photo connection

[Source audit](audit.md) · [Recovered estimator](https://github.com/eaglevisiondigital/revitalizedacademy/tree/1f56e18) · [Member review test](../../../tests/meal-photo-review.cjs)

This change ports the existing estimate route and browser module from CL-12 onto the production diary. The old preview sign-in controller, deploy rules and Edge secrets stay out of this build. The deployed Nutrition membership contract gates both availability and analysis. A missing RPC may use the same compatibility path as the current member controller. An access denial cannot trigger that fallback. Analysis never writes the diary.

## Evidence and preview walkthrough

1. With a synthetic member, open More → Nutrition → Add Food or Recipe. Without the binding, check that the page explains photo logging is not configured and the normal search and manual controls remain available.
2. With the provider mocked, choose a JPEG of a meal, select Home and enter preparation and oil details. Press Estimate nutrition. The authenticated Netlify function sends an image and the answers to the OpenAI Responses API with storage off. The browser re-encodes the image. No image goes into diary storage.
3. Review the 150 g Fuji apple matched to FoodData Central 1750340. Rename it Baked apple, choose Snacks and save. Reload that date. Confirm 87.3 kcal and the preparation note. A date change during authorization must discard the old request.
4. After a separately authorized owner publication, repeat with an eligible signed-in member and a real photo. Check an unmatched item, permission denial, diary reload and staff review. The static deploy-preview context alone cannot run production Functions.

Run `node --test tests/meal-photo.cjs tests/meal-photo-review.cjs tests/release-338-assets.cjs`. The hosted OpenAI and USDA calls, credentials, sign-in, and actual camera have not been tested. This first restoration retains the historical aggregate estimate and manual writer. The later reviews address individual edits, the reference database, richer logging and voice.
