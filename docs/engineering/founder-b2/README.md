# B2 · Enrollment questions

**Preview** — RVA B2 local, Chromium at 390 × 844 and 1440 × 960. The [browser check](../../../tests/founder-enrollment-browser.cjs) builds a temporary copy of the relevant public files. Playwright intercepts every request at `http://127.0.0.1:4172`. The comparison uses [48d0a0d](https://github.com/eaglevisiondigital/revitalizedacademy/commit/48d0a0d3059b3a5a099b7fbee091875a9bbc12aa) and this branch. All records are synthetic.

| Screen | 390 px | Desktop |
|---|---|---|
| Member intake, first page | [Before](basic-before-390.png) · [After](basic-after-390.png) | [Before](basic-before-1440.png) · [After](basic-after-1440.png) |
| After saving Basic Info and measurements, then reloading | [Before](resume-before-390.png) · [After](resume-after-390.png) | [Before](resume-before-1440.png) · [After](resume-after-1440.png) |
| Secure Journey, first page | [Before](journey-before-390.png) · [After](journey-after-390.png) | [Before](journey-before-1440.png) · [After](journey-after-1440.png) |

## What changed

The four original MK4 questions were still in the question bank. On a fresh member profile they shared a page with height and weight. After saving, the section disappeared from the list of remaining questions. An old completion marker could also hide unanswered questions. The separate Journey form started with lead questions. Both enrollment routes put Discovery Profile first.

- **Member Home → Complete your profile → Basic Info** (`/member/intake/`) now groups birthday, immediate family names, shipping address and emergency contact on their own page. Measurements retain their own step. After reload, expand **Basic Info** to review saved answers or choose **Edit saved answers** to change them. Missing basics stay editable even if an older profile was marked complete.
- **Health Diagnostic** now comes before **Discovery Profile** in the editor, the guided intake, coach review and Member Home’s next step. Stable answer keys preserve the original question mapping, including all twelve diagnostic ratings.
- **Journey → Onboarding Questionnaire** (`/health-profile.html`) starts at Basic Info. New saves resume by question key. Older numeric bookmarks resume at the first unvisited section, using stored answers to avoid skipping the diagnostic. Existing lead responses stay on file. Neither intake route submits lead answers. The Vitality assessment and initial lead capture are unchanged.

## Verification

All 16 focused tests passed, including missing-link recovery, a stale completion marker and coach review. The member browser check uses the Supabase browser library with synthetic authentication and routes profile operations to the actual RPCs in disposable PGlite. The repository’s [fixture](../../../tests/member-profile-score-db.cjs) substitutes the external MK4 store and access dependencies. The check saves and reloads all four answers, checks the next page against the database summary, then edits the emergency contact. It also checks completion, stale markers, and protection of previous lead responses. Journey uses local API responses and simulates per-key saves, including an old Discovery-first draft.

Run from the repository root with Playwright and `@electric-sql/pglite@0.6.3` available on `NODE_PATH`. The browser defaults to `/usr/bin/chromium`. Set `CHROMIUM_PATH` to override it.

```sh
node --test tests/founder-enrollment.cjs tests/member-profile-score.cjs tests/health-questions.cjs
RVA_B2_SCREENSHOTS=docs/engineering/founder-b2 node tests/founder-enrollment-browser.cjs
```

## Release boundary

The [forward migration](../../../supabase/environment-migrations/member-profile/20261215170248_enrolled_profile_order.sql) updates the existing review function in place. It checks for the expected section list and completion expression and preserves access checks and grants. It ran only in the disposable fixture. No hosted account, provider, data or deployment was changed. A separate release would require verifying the target MK4 function, applying the reviewed migration and including `health-profile.html`, `js/health-profile107-bridge.js` and `js/health-profile91-engine.js` in the release overlay. Production packaging remains locked. Hosted sign-in, Journey delivery and remote persistence remain untested.
