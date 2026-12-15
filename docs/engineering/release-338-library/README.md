# Program Library · hosted TEST

[Open the captured build](https://6b20a2e891c73e2165d2df39--revitalizedacademy.netlify.app/member/program-library/) · [Netlify deployment](https://app.netlify.com/projects/revitalizedacademy/deploys/6b20a2e891c73e2165d2df39) · [Browser receipt](receipt.json)

A signed-in synthetic TEST member saw **Longevity Matrix · TEST** at 50% with **Weekly check-in** as the next activity. The course's first lesson, Small steps, was completed through the TEST lesson RPC. The type filters and search appeared below the resume card. Workouts hid the course in the list and kept resume visible. Courses restored it. Continue course opened the expected second lesson.

| Capture | Resume bottom | Browse top | Horizontal overflow |
|---|---:|---:|---|
| [Desktop, 1280 × 900](desktop.png) | 532.36 px | 558.75 px | None |
| [Mobile, 390 × 844](mobile.png) | 589.61 px | 616 px | None |

The [hosted check](../../../scripts/staging/library-preview/index.js) ran on Netlify after deployment at 02:16 UTC on 2026-12-15. It verified the immutable build marker and runtime config for [01aa102](https://github.com/eaglevisiondigital/revitalizedacademy/commit/01aa102401002b652c88dc4b545d8e843e1a5ab6), then used Chromium against that origin and the TEST project `ferlxtisjxdvkjkgkqiy`. No course or workout responses were mocked. The receipt records the successful RPCs, measured positions and verified screenshot hashes.

Opening the preview requires an authorized TEST session. The temporary branch-scoped credential was removed after capture. The [preview builder](../../../scripts/staging/library-preview/build.cjs) packages only the review routes, uses #338's migrated-member gate and supplies a read-only lesson view for TEST's older API. This account has no workout entitlement. The release uses the original member gate, real course and workout APIs and the existing locked lesson player. No production login or purchase was exercised.

![Desktop view of the member course above the browse controls](desktop.png)

![Mobile view with the same order](mobile.png)
