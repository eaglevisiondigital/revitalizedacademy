# Round 9 social share cards

This branch was independently developed and tested from Round 8 Advocate Office [PR #124 at `4c780069278bd3130d33d7883a6f0f4876ea73dd`](https://github.com/eaglevisiondigital/revitalizedacademy/pull/124). That line contains the recovered Office and referral function sources from [PR #92 at `af1070f8b969960141b0183fce98e1b403f8b9b2`](https://github.com/eaglevisiondigital/revitalizedacademy/pull/92). The final draft is based on R9-9 [PR #136 at `5b0ecdd8890f705d13afdcaf2ea6b530e7be9c35`](https://github.com/eaglevisiondigital/revitalizedacademy/pull/136) because both changes edit the referral handler. The combined handler resolves one approved landing and uses it for issued, retained and rejected touches. The RPC receives its existing destination enum and the issued cookie is unchanged. Unsupported destination keys fall back to the existing website target.

## Current hosted audit

On November 29, 2026, each of the nine public destination/page URLs in the table below was fetched with `facebookexternalhit/1.1` and `Twitterbot/1.0`. Separate probes used the isolated Health & Hope URL and the verified Round 8 preview host for the planned product and feature routes. All 24 HTML requests and 22 independent fetches of the planned isolated PNG URLs returned:

```text
curl: (56) CONNECT tunnel failed, response 403
origin=000 connect=403 content_type=
curl_exit=56
```

No origin HTML, metadata, image bytes, or crawler card could be read from those requests. Hosted baseline tags remain unestablished on all these pages. In the tracked baseline HTML for the nine public page routes, the six requested tags were absent. The base tree lacks `health-hope-live.html`; the Health & Hope source comparison uses [`codex/health-hope-live` at `42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9/health-hope-live.html), which had its regular description and canonical link. The locked API-uploaded runtime HTML has no tracked Git source. Treat the source findings as independent from hosted behavior.

## Candidate behavior and catalog

- [Share item catalog](../config/social-share.json) uses explicit public paths, approved raster assets and the approved wordmark. The [build template](../scripts/build-social-share.cjs) uses the Health & Hope dark green, cream and gold values, the approved `revitalized-logo-dark-approved-v69.png`, and “Live Longer. Live Better.” The Roadmap image uses the original published sample's embedded WebP. The approved founders PNG replaced a checked-in approved JPEG that the decoder rejected. Entries without item art use their own title and approved logo treatment.
- The build produces one reusable PNG per item. Link issuance selects the item and creates its personal share HTML URL and card reference automatically. Any newly approved public item added to the catalog receives its own card at build time. PNGs are stable per item and shared between personal links. Generating a different referral does not rerender image bytes.
- The preview catalog inspection confirmed `links.issue` accepts `destination_path` and recognizes `/`, `/health-hope-live` and `/consult.html`. The validated response carries `referral_code`, `destination_path` and `url`. The [Office handler](../netlify/functions/affiliate-friday-office.mjs) supports those existing calls and an additive `share_item` field for approved public items. The current link-issue caller receives the personal share page in its existing `url` field, plus the card and direct referral URL. Database authorization and attribution still run through the existing RPCs.
- [The public share function](../netlify/functions/social-share.mjs) serves full HTML metadata before scripts, with an ordinary same-origin link for navigation. Personal links preserve their validated code in `og:url` and the canonical URL and use `private, no-store`. The image URL stays the same for all advocates sharing that item. Browsers follow the continuation through R9-9's `/r/` touch route. The metadata request itself does not record a touch. No caller-supplied destination URLs or image URLs are accepted.
- Eight tracked direct source pages get their metadata in the publish build. [The narrow Health & Hope edge handler](../netlify/edge-functions/health-hope-social.ts) adds tags to the existing HTML response while preserving the deployed page body. It needs the real Health & Hope site artifact and generated assets during staged deployment. The current frozen isolated upload has neither the added middleware nor the generated cards verified.
- The recovered repository does not contain the actual Share Center client bundle or a definitive live list of all items the advocates share. Existing three destination calls have matching candidate cards through their existing API. Product and feature issuance works from the authenticated API. The live Share Center picker for additional items remains unverified.
- The catalog includes the public Holistic Foundations membership and Longevity Matrix feature. An approved public course landing URL/artwork, a published public product path for gated or private products, and a complete list of additional approved public shares are unestablished. No private course player, payment or roadmap-resume page is exposed by this candidate.

## Crawler evidence on the candidate

The local loopback test served the built files, invoked the candidate share function, and ran the Health & Hope edge handler against the historical public HTML. It made 40 HTML GETs across 20 route cases, followed by 40 image GETs. Both crawler user agents got the same six requested tags, HTTP `200` `text/html` for HTML, and HTTP `200` `image/png` at `1200×630` for the image. No JavaScript was executed. The table transcribes the anonymous direct-page cases and the two item-only share routes. All 11 also passed the personal share route with a synthetic code. The origin below is the configured isolated preview origin in local execution, not a live response.

| Route and item | `og:title` | `og:description` | `og:url` | `og:image` | `og:type` · `twitter:card` |
| --- | --- | --- | --- | --- | --- |
| `/` | `ReVitalized Academy` | `Get a clearer picture of your health with personalized longevity coaching, education, and practical support.` | `https://rva-affiliate-friday-20261124.netlify.app/` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/website.png` | `website · summary_large_image` |
| `/health-hope-live` | `Health & Hope Live \| ReVitalized Academy` | `Real stories, practical insights, and fresh encouragement. Join the free live conversation on Thursdays.` | `https://rva-affiliate-friday-20261124.netlify.app/health-hope-live` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/health-hope-live.png` | `website · summary_large_image` |
| `/consult.html` | `Free Vitality Roadmap \| ReVitalized Academy` | `Start your free assessment to understand your health across the 12 Drivers of Health.` | `https://rva-affiliate-friday-20261124.netlify.app/consult.html` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/vitality-roadmap.png` | `website · summary_large_image` |
| `/founders.html` | `Our Founders \| ReVitalized Academy` | `Meet the founders of ReVitalized Academy and learn what led them to longevity-focused health coaching.` | `https://rva-affiliate-friday-20261124.netlify.app/founders.html` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/founders.png` | `website · summary_large_image` |
| `/families.html` | `Family Health \| ReVitalized Academy` | `Explore healthier habits, a family longevity roadmap, and support for kids, teens, parents, and grandparents.` | `https://rva-affiliate-friday-20261124.netlify.app/families.html` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/family-health.png` | `website · summary_large_image` |
| `/stories.html` | `Client Stories \| ReVitalized Academy` | `Hear ReVitalized Academy clients describe their experiences with personalized health coaching.` | `https://rva-affiliate-friday-20261124.netlify.app/stories.html` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/client-stories.png` | `website · summary_large_image` |
| `/free-help.html` | `Free Help & Resources \| ReVitalized Academy` | `Find videos, articles, podcasts, and practical education to help you better understand your health.` | `https://rva-affiliate-friday-20261124.netlify.app/free-help.html` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/free-help.png` | `website · summary_large_image` |
| `/plans.html` | `Coaching Programs \| ReVitalized Academy` | `Compare ReVitalized Academy programs to find the kind of support that fits your needs.` | `https://rva-affiliate-friday-20261124.netlify.app/plans.html` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/programs.png` | `website · summary_large_image` |
| `/enroll.html` | `Start Your Journey \| ReVitalized Academy` | `Explore your first step with ReVitalized Academy and choose the kind of support you want.` | `https://rva-affiliate-friday-20261124.netlify.app/enroll.html` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/start-your-journey.png` | `website · summary_large_image` |
| `/share/longevity-matrix?ref=RVA-0000000000` | `The ReVitalized Longevity Matrix \| ReVitalized Academy` | `Explore the four focus areas of the ReVitalized Longevity Matrix.` | `https://rva-affiliate-friday-20261124.netlify.app/share/longevity-matrix?ref=RVA-0000000000` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/longevity-matrix.png` | `website · summary_large_image` |
| `/share/holistic-foundations?ref=RVA-0000000000` | `Holistic Foundations \| ReVitalized Academy` | `A self-paced ReVitalized Academy membership with education, tools, and family access.` | `https://rva-affiliate-friday-20261124.netlify.app/share/holistic-foundations?ref=RVA-0000000000` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/holistic-foundations.png` | `website · summary_large_image` |

The combined local tests ran with:

```sh
DEPLOY_PRIME_URL=https://rva-affiliate-friday-20261124.netlify.app npm run build:production-vitality
node --test tests/social-share.test.mjs tests/affiliate-friday-office.test.mjs tests/affiliate-friday-referral.test.mjs
```

```text
"files":407
"socialCards":11
✔ both crawler agents receive complete, distinct server HTML for every catalog item
✔ personal share canonical and cache behavior keep consecutive referrals distinct
✔ build emits distinct 1200x630 PNGs and injects HTML tags in published pages
✔ Health & Hope overlay replaces stale metadata and preserves registration markup
✔ ordinary Share Center issuance returns item card while preserving backend RPC inputs
✔ issued, retained and rejected referrals use the same allowlisted item landing
tests 35
pass 35
fail 0
```

The combined routing check exercises `/plans.html#holistic-foundations` with an issued cookie, with retained attribution, and with an upstream denial. Each case returns 303 to that anchored page. The denial has no cookie, and an unrecognized destination redirects to `/` without reaching the touch RPC. The destination anchors and nonblank sample artwork were also checked.

## Hosted acceptance sequence

Pin a ready immutable preview containing the verified R9-9 and R9-10 changes, the generated assets, the Health & Hope page and its edge rule. Confirm the preview project and permitted synthetic account before issuing a personal link through Share Center. Run the following checks in sequence on the exact immutable origin:

1. For each direct path above and every generated `/share/<item>` URL, fetch the HTML twice using `curl -sS -L -A 'facebookexternalhit/1.1'` and `curl -sS -L -A 'Twitterbot/1.0'`. Save status, content type and the six tags above. Confirm that the public referral code in a personal link is preserved in `og:url`.
2. For each absolute `og:image` value, fetch with both agents, record HTTP status and content type, and run `identify -format '%wx%h %m\n'` on the response bytes. Expect `1200x630 PNG`. Require each item's own filename.
3. Open each synthetic personal link as a visitor. Verify continuation to the correct page or anchored item and the existing touch behavior on the isolated project. Use two issued links to confirm the personal URL, canonical and cache remain separate.
4. In the same preview, repeat through the actual Share Center controls for all three current destinations and each newly available public category. Record a missing selector, unavailable approved page, or unapproved artwork by item.

```text
Social share hosted crawler verification; R9-10; origin HTML and image requests stopped at proxy CONNECT 403 and no immutable preview with the new functions and PNGs is verified
Full Health & Hope live-page metadata and Share Center item selection; R9-10; frozen site upload and live client bundle are missing from the repository source, so its edge binding and expanded item picking require a compatible isolated deploy and client source
Public course and additional item cards; R9-10; a verified approved public course route and the complete additional shared-item catalog are unavailable
```
