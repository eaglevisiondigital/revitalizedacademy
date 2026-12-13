# Member shell · Final 3 review

**Ready for DT’s visual review.** The five requested screens pass the applicable color and background checks. The separate full-image match remains open. This change preserves the app’s existing typography, layout, assets, copy and controls.

[Open the candidate preview](https://6b1dfd365be9314c5f4715bf--revitalizedacademy.netlify.app/) · [Open the baseline preview](https://6b1dfb63d22a714dd4b49cfe--revitalizedacademy.netlify.app/) · [Browser results](checks.json)

Both Netlify drafts use identical synthetic data. Each comparison shows the baseline on the left and the candidate on the right at 390 × 846 CSS pixels. Each panel preserves the original 813 × 1763 screenshot pixels. The labels sit outside the captures.

| Screen and comparison | Color and decor grade | Review on the candidate |
| --- | --- | --- |
| [Home](home.png) | **PASS** | [Loading state](https://6b1dfd365be9314c5f4715bf--revitalizedacademy.netlify.app/member/app/?state=loading) with the centered approved dark logo, bell and dot, greeting, profile link, score track, cards and active Home tab. |
| [Community](community.png) | **PASS** | [Feed](https://6b1dfd365be9314c5f4715bf--revitalizedacademy.netlify.app/member/community/) with a cream title and tab band, composer, announcement, post and active Community tab. |
| [Learn](learn.png) | **PASS** | [Course library](https://6b1dfd365be9314c5f4715bf--revitalizedacademy.netlify.app/member/courses/) with the existing Courses title, featured artwork, course cards, progress and active Learn tab. |
| [AI Advisor](advisor.png) | **PASS** | [Conversation history](https://6b1dfd365be9314c5f4715bf--revitalizedacademy.netlify.app/member/ai-coach/) retains the existing unavailable state, composer and active AI Advisor tab. No model request runs. |
| [Profile](profile.png) | **PASS** | [Complete your profile](https://6b1dfd365be9314c5f4715bf--revitalizedacademy.netlify.app/member/intake/) retains its left-aligned approved logo, My account link and form. There is no dock on this screen. |

![Member Home before and after](home.png)

[Additional Home captures](states.png) show a [loaded score](https://6b1dfd365be9314c5f4715bf--revitalizedacademy.netlify.app/member/app/), expanded profile details and the avatar dialog. The initials and records are synthetic.

## Limits of the match

The grading references are the Dec 12 locked member standard and the supplied Final 3 image. **Home would fail a literal full-frame match.** At 390px the existing logo box is 38.59px high, the avatar is 56.55px across, and the system-font greeting is 22.62px at weight 740. The mockup specifies 42px, 84px and Noto Sans at 27.5px and weight 800. Changing those dimensions or the type would violate the color-only constraint. The dashboard also has its own loading copy and card spacing. No reference PNG pixel-equality claim is made.

Community, Learn and AI Advisor retain their title and back controls. Profile retains its existing header layout and standalone navigation. Adding logos, a bell or a dock to screens that lack them would change components. The member dashboard lives at `/member/app/`. The separate `/member/` Enrollment & Signature Center, onboarding, activation, password recovery and staff screens are outside this shell and unchanged. The Home access screen uses the same field with its existing logo on a light surface.

## What was checked

| Surface | Final 3 treatment |
| --- | --- |
| Header | `#F7F3E9` with a 1px lower rule at `rgba(18,59,38,.20)`. The Home logo is the existing 945 × 285 `assets/images/revitalized-logo-dark-approved-v69.png`. The bell, dot and expander use `#0B5A37`. |
| Field | Vertical `#0B5136` to `#073D27` gradient over `#073D27`. Body text uses `#F2F7F1`, Home headings white, the sub-line `#D7EDDD`, profile copy `#E4F1E7` and the underlined inline link `#A9E8C3`. |
| Gold | Three background motifs at 390 × 846. The 86px and 72px rings center at (356, 150) with .34 and .20 alpha. The 56px ring centers at (14, 706) with .28 alpha. The 120px cropped arc centers at (416, 873) with .22 alpha. All strokes use 1px `#C9A24B`. The opaque dock continues the arc. |
| Cards | `#FCFBF5` with 18px corners, 1px white edge at .25 alpha, shadows `0 2px 4px rgba(0,0,0,.18), 0 12px 26px rgba(0,0,0,.22)`, ink `#16281D`, headings `#123B26`, muted text `#6E7568` and dividers `#E7E1D2`. Inset paint supplies edges where a new physical border would move content. |
| Score and avatar | 17px mint `#BFE6CC` track with round ends, label and loading text `#77806F`. The app controls the filled angle. The avatar keeps its box with a translucent white edge and a `0 2px 10px rgba(0,0,0,.3)` shadow. |
| Dock | White top rule at .16 alpha, inactive `#A9C9B4`, active white over white at .14 alpha, 14px active corners and a white separator at .20 alpha. |

The [browser check](../../../tests/member-standard-browser.cjs) compares visible text, element rectangles, font settings, links, control types and disabled states. At 390px, 32 states cover all 26 member documents plus alternate states and the shared coach view. The five review screens also passed at 320, 430 and 768px. All 5,880 measured rectangles matched, with no horizontal overflow or page errors. The coach view retained its original foreground and background colors.

For each 390px review screen, the test saves the normal capture first. It then disables only the decorative background layers for a control capture. Every changed pixel must fall within 2 CSS pixels of an approved radius, allowing for antialiasing. No changed pixel fell inside the sampled cream bands or card interiors. The `gold` arrays in [checks.json](checks.json) count changed pixels in radius order 86, 72, 56, 120. Cards can obscure the rings. The reference’s historical 4,373-pixel count describes a different pair of renders.

## Screen and file map

The release archive contains newer member documents than the repository snapshot. The [builder](../../../scripts/prepare-member-standard.cjs) follows the existing checked overlay pattern. It verifies both input stylesheets and the approved logo against archive `6b1caeb7dbc033ccddb7f46e`, appends the listed CSS and verifies the output hashes. Only the two CSS files below change in the application. No HTML, JavaScript, artwork, routing, database or release configuration changes are needed.

| Member routes under `/member/` | Source files | CSS output |
| --- | --- | --- |
| `app/` including profile panels, `community/`, `challenges/`, `family/`, `courses/`, `courses/lesson/`, `ai-coach/` | [field.css](../../../member/standard/field.css), [shell.css](../../../member/standard/shell.css), [sections.css](../../../member/standard/sections.css) | `member/navigation/member-dock.css` |
| `account/` including Billing and Notifications, `ambassador/`, `ambassador/tasks/`, `coaching/`, `files/`, `habits/`, `help/`, `messages/`, `nutrition/`, `nutrition/summary/`, `program-library/`, `progress/`, `recipes/`, `recipes/detail/`, `refuel/`, `roadmap/`, `share-graphics/`, `workouts/` | The same three files above | `member/navigation/member-dock.css` |
| `intake/` for members | [field.css](../../../member/standard/field.css), [profile.css](../../../member/standard/profile.css) | `member/intake/intake.css` |

The 25 dock pages load the same stylesheet last. The separate intake stylesheet also serves coaches. The member selectors require the My account destination `/member/`. The coach view points to `/portal/` and keeps its original styles.

## Reproduction and release boundary

Both Netlify deployments reported `deploy-preview`, `ready` and `published_at: null`. All 137 files in each draft were downloaded and verified against Netlify’s file hashes. Only the two CSS files differ. Their candidate SHA-256 digests are below.

```text
746d9f5bb0f480128aaaac8af9c4459af59796e2c5d1b332479a74376dabd894  member/navigation/member-dock.css
f645f4a1f958bb57998c3e2abbd580e3ca35942803ba690ed5835b1101aa83aa  member/intake/intake.css
```

The preview packages share a synthetic SDK in place of the CDN SDK, an isolated same-origin configuration, fixture data, a test avatar and preview-only headers. They contain no real account credentials, functions or payment connections. The overlay excludes all fixture files. The workspace network policy excludes the new preview hostnames, so Chromium requested the preview routes through a Playwright adapter that fetched the original bytes from Netlify’s Deploy Files API, verified their hashes and applied the deployed headers. There was no local application fallback. Direct CDN routing and browser delivery still need DT’s review.

To repeat against the two pinned preview URLs, use Node 24 with Playwright 1.62.1, Chromium and Sharp 0.35.5 available. Set `RVA_CHROMIUM_EXECUTABLE` if using a system browser. The optional `--api` path uses a read-capable `NETLIFY_AUTH_TOKEN` from the shell.

```sh
node tests/member-standard-browser.cjs /tmp/rva-preview-review
node --use-env-proxy tests/member-standard-browser.cjs /tmp/rva-preview-api --api
```

To reproduce the CSS only, run `node scripts/prepare-member-standard.cjs STATIC_ARCHIVE NEW_OVERLAY` with the extracted archive and a fresh sibling directory. A changed input, different logo, existing destination or nested destination stops preparation. A future release would need to apply this overlay to the complete approved site archive. **Do not publish the overlay or the fixture packages as a site.** The production builder remains unchanged. DT review precedes any merge decision.
