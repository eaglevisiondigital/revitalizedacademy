# Course player and mobile web app

## CL-5 signed lesson playback

The production catalog already links to `/member/courses/lesson/?enrollment=…&lesson=…`. The candidate preserves that route, the dock integration, and the existing paid-member lesson, progress, and personal-work RPCs. The teaching pane scrolls independently. The video stays to its left on desktop and above it at widths up to 700px.

The signer at `/.netlify/functions/course-playback` forwards the member bearer token and the selected enrollment and lesson to the production `get_my_member_course_lesson` RPC. It resolves the video ID from the authorized response and issues a no-store Bunny embed URL with a ten-minute expiry. Player.js restores the stored position and checkpoints it during playback and on pause. Existing written lessons and non-Bunny media retain their behavior.

### Production binding and acceptance

- Confirm the intended video has finished encoding in Bunny Stream library **Revitalized Academy** (838059). Keep the configured domains and CDN token authentication for `vz-f19810ae-101.b-cdn.net`. Enable **Embed View Token Authentication** and set its signing key in the production Netlify Functions environment as `RVA_BUNNY_STREAM_EMBED_TOKEN_KEY`. The embed signer uses Bunny's Stream embed token format.
- Use the existing published **Welcome To Holistic Clarity** row `688ffd09-fb0e-47c2-b307-1acbb28c41e3`. Store `https://iframe.mediadelivery.net/embed/838059/<BUNNY_VIDEO_GUID>` in its media URL field. Use the real Bunny GUID from DT's upload.
- Package the three files under `member/courses/lesson/`, the six files under `member/mobile/`, and the new Netlify function over the current verified production release. Main's historical static snapshot predates the live member catalog. Preserve all other static assets, function bundles, schedules, headers and redirects from the current release. Refresh the deploy ID immediately before publishing, since the Dec 10 tracks are shipping in parallel.
- Verify with an authorized production member enrolled in Holistic Clarity. Open the Welcome lesson, play past ten seconds, pause, and reload. Record the observed pause and resumed time. Scroll the lesson pane at desktop and mobile widths and check the fixed video. Verify a signed-out or unentitled account receives no signed URL.

On Dec 10 the production Enrollment module had no media bindings for **Welcome To Holistic Clarity**, **The 4 Cornerstones Of Your Success**, **The 4 Core Principles Of A Longevity Lifestyle**, **The Health Spectrum: Peace or Chaos**, **Your Health Bank**, **Course Support**, or **Supplies & Equipment**. This records the missing bindings for the module. Bunny upload status and whether each lesson is intended to have video remain unverified.

Local Chromium checks at 390px and 1440px used a fixture signed-in session and simulated Bunny Player.js events. The fixture restored 17 seconds, saved 42 seconds after pause, and restored 42 seconds on reload. The video bounds stayed fixed when the teaching pane scrolled. Signing tests exercised the exact library and CDN, request validation, authorization, missing key and expiration.


## Catalog and lesson thumbnails

The thumbnail candidate uses the existing Library and My Courses views and preserves the live course and trial access rules. Every course card uses its verified Academy photo or an Emerald shield tile. Every lesson row carries an image inside its existing same-origin lesson link. Mapped lessons prefer the signed Bunny thumbnail. The verified course photo and shield tile provide fallbacks if the video image is unavailable.

The catalog migration adds Bunny IDs to the existing enrollment-scoped course overview. The signer requests that same overview on behalf of the member and signs only the thumbnails returned by it. Production requires the Bunny **CDN token authentication key** in the Netlify Functions environment as `RVA_BUNNY_CDN_TOKEN_KEY`. This is separate from `RVA_BUNNY_STREAM_EMBED_TOKEN_KEY` for playback. Deploy the catalog files and its two WebP assets alongside the signer. Preserve the live Academy course photography and the rest of the locked release.

The production inventory has one published course, 86 published lessons and nine Bunny mappings. At 390px, the simulated member browser test decoded one course thumbnail in Library, one in My Courses and all 86 lesson thumbnails. Nine rows selected their video thumbnail path. Bunny image delivery and signed-in production coverage remain unverified.

## CL-31 mobile milestone

The milestone is an online, home-screen web app candidate at `/member/mobile/`. It supplies a standalone manifest, branded icons and install guidance. Its main menu uses Home, Community, Learn, and AI Advisor in that order. All four links use existing member routes on the same origin, and the entry offers a separate sign-in link. After signing in, an eligible member follows the existing authorization flow to their courses and lessons, where they can read the lesson, save answers and notes, and mark it complete. Bunny playback requires the CL-5 production binding. The app entry adds no cache or service worker for private data. Chromium verified the route, manifest and links locally. Installation and session continuity on physical iOS and Android devices remain open.

Store readiness requires a native packaging approach, signed iOS and Android builds, physical-device tests for sign-in and recovery, deep links and video, plus store privacy disclosures, listings, billing-policy review, beta distribution and store approval.
