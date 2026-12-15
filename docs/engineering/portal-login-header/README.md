# Staff portal sign-in header

The cream band and approved dark logo match Member Sign In pixel for pixel at both sizes. Compared with `7404378`, no pixels changed outside the new band and the old logo area in either staff capture. The STAFF PORTAL pill, card, form and footer stayed in place.

## Desktop · 1440 × 900

| Staff portal · 460px card | Member Sign In · 640px card |
| --- | --- |
| [![Staff sign-in with the full cream band and centered dark logo](staff-1440.png)](staff-1440.png) | [![Member sign-in reference on desktop](member-1440.png)](member-1440.png) |

## Mobile · 390 × 844

| Staff portal · 350px card | Member Sign In · 356px card |
| --- | --- |
| [![Staff sign-in with the original 20px side margins](staff-390.png)](staff-390.png) | [![Member sign-in reference on mobile](member-390.png)](member-390.png) |

## Contrast

| Foreground and background | Desktop | Mobile |
| --- | ---: | ---: |
| Dark wordmark `#1D1C1C` on cream `#F7F3E9` | 15.34:1 | 15.34:1 |
| Green detail `#336633` on cream | 6.13:1 | 6.13:1 |
| “ReVitalized Academy secure operations portal” in `#FCFBF5` on emerald | 9.95:1 | 9.41:1 |

Ratios use sRGB relative luminance. The logo samples use solid artwork pixels. The footer readings use the lightest pixels sampled along the top and bottom of its line box. Even against the lightest gradient endpoint, `#0B5136`, the footer measures 9.03:1.

Both pages use `/assets/images/revitalized-logo-dark-approved-v69.png`. The published image used in these captures is 945 × 285. The local build supplies a 700 × 211 image at the same path. Its wordmark measures 15.01:1 and its green detail 6.12:1 on cream. Both files are unchanged.

## Staff entry screens

| Screen or state | Result at both widths |
| --- | --- |
| `/portal/` | **Done.** Full-width header, centered logo, existing pill and narrow card. |
| Forgot your password? | **Done.** Empty-email validation and a simulated success message kept the header and card. |
| Expired invitation | **Done.** The sign-in error uses the same header. |
| `/portal/?setup=staff` | **Done.** Checked setup, expired link, return to sign-in and the password form with a simulated session. |
| Session restoration and restore failure | **Done.** Both use the shared header. |
| Invitation and recovery password forms | **Done.** Both use the shared header in the published portal scripts. The repository's recovery redirect also reached the separate reset page. |
| Pending staff access | **Done.** The access message uses the shared header. |
| `/portal/?workspace=affiliate` | **Done.** Signed-out entry and unavailable Advocate Office use the shared header. |
| `/portal/password-reset.html` | **Done, checked and unchanged.** Reset request, authenticator prompt and new password use a separate icon on a white card. |
| `/portal/health-hope-live.html` | **Done, checked and unchanged.** Its sign-in link leads to `/portal/`. |
| `/admin.html` and `/account.html` | **Done, checked and unchanged.** Separate legacy team and Journey account layouts. |
| `/member/` | **Done, reference only.** No member markup or styles changed. |

## Verification scope

Playwright ran locally in Chromium 156 with simulated sessions and backend traffic blocked. The captures use local copies of the published sign-in pages and their static assets. The original staff authentication section matched `7404378`. The candidate substitutes the built `#auth-view` section and `css/review-standard.css` only. The published member page supplies the reference because the repository's local member template predates that header.

The dashboard browser test passed 64 checks at 320, 390, 768 and 1440px. Keyboard checks covered short and landscape screens down to 320 × 568 and 844 × 390. The local build, main suite (131), portal suite (27) and JavaScript checks (195 files) passed. Office recovery passed 99 tests and skipped two requiring the complete locked deployment snapshot.

**Unproven on a hosted build.** No deployment, live sign-in, reset email or credential change was performed.
