# Portal login contrast

The shared staff sign-in header now places the existing approved dark logo on cream (`#F7F3E9`). The footer uses `#FCFBF5` on the existing emerald gradient. Both rules apply only inside `#auth-view`.

| Chromium viewport | Before | After | Pixels changed outside the logo link and footer |
| --- | --- | --- | --- |
| Desktop · 1440 × 900 | [Original](before-1440.png) | [Fixed](after-1440.png) | 0 |
| Mobile · 390 × 844 | [Original](before-390.png) | [Fixed](after-390.png) | 0 |

The badge, login card, copy, fields and buttons match pixel for pixel. The logo image kept its position and width of 215 px on desktop and 190 px on mobile.

## Contrast

| Comparison | Desktop | Mobile |
| --- | --- | --- |
| Dark wordmark and shield outline against their background | 1.46–1.52:1 → **15.34:1** | 1.40–1.48:1 → **15.34:1** |
| Lowest sampled footer contrast | 2.49:1 → **9.95:1** | 2.38:1 → **9.54:1** |

Ratios use sRGB relative luminance. The wordmark sample uses solid `#1D1C1C` pixels, excluding antialiased edges, against the original gradient at opposite corners of the image and the new cream background. The green `#336633` detail measures **6.13:1** on cream. The footer comparison uses the computed text color (formerly `#718078`) and the lightest pixel sampled along the top and bottom edges of its line box. Even at the lightest gradient endpoint (`#0B5136`), the new footer measures **9.03:1**.

## Authentication and entry screens

Checked at both widths in a local browser. No credentials, reset requests or form submissions were needed.

| Screen or state | Result |
| --- | --- |
| `/portal/` sign-in, Forgot your password with blank email, expired invitation | Fixed. The same logo and footer remain visible during validation. |
| `/portal/?setup=staff` and signed-out `/portal/?workspace=affiliate` | Fixed. Both use the shared staff header. |
| Portal session restoration, invitation and recovery password setup, pending staff access and unavailable Advocate Office | Fixed. Local session fixtures exercised each card inside the same header and footer. |
| `/portal/password-reset.html` and `/member/password-reset.html` | Approved icon on white in both reset forms. |
| `/member/` and `/member/onboarding/`, including invitation, enrollment, account creation entry and inline recovery | Dark logo already on cream. |
| `/member/activate/` and `/member/intake/` | Dark logo already on cream. |
| `/journey/`, `/plans.html`, `/enroll.html`, `/health-profile.html` and `/enrollment-thank-you.html` | Dark logo on light backgrounds. |
| `/account.html`, `/admin.html` and `/portal/health-hope-live.html` | Existing light header or card. Health & Hope Live uses the approved icon on mobile. |
| `/member/app/`, `/member/roadmap/` and `/member/program-library/` | Dark logo on an off-white access card. |
| `/member/events/`, `/member/files/`, `/member/messages/`, `/member/nutrition/` and `/member/nutrition/summary/` | Existing cream headers. |
| Member account, habits, courses, community, challenges, recipes and recipe detail | No dark logo on the signed-out entry screen. |

## Verification

Playwright captured the signed-out page in Chromium 156 using a local copy of the public static files from release #343, with local configuration and backend requests blocked. The original portal auth markup and styles matched `8eb8a08`. Only the built `css/review-standard.css` differed between captures. The two pre-existing missing recipe-ingestion files on the public page do not style the sign-in screen.

Both runs kept `/assets/images/revitalized-logo-dark-approved-v69.png` intact. The published file is 945 × 285. The repository's local build supplies 700 × 211 at that path. The same comparison on the local build measured **15.01:1** for the wordmark and found zero changed pixels outside the two intended areas.

`node tests/portal-dashboard-switcher-browser.cjs` now checks the decoded logo, its source, its cream background and the footer color after sign-out and reload. It caught the transparent background on the original release and passed at 320, 390, 768 and 1440 px with the fix. The local build, main suite, portal tests and JavaScript checks passed. The office-recovery suite passed 99 checks and skipped two that require the full locked deployment snapshot.
