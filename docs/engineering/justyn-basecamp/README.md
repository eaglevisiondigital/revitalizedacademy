# Justyn’s December 14 fixes · TEST acceptance

**4 of 4 passed** on [Netlify preview 342](https://deploy-preview-342--revitalizedacademy.netlify.app). [Draft PR #342](https://github.com/eaglevisiondigital/revitalizedacademy/pull/342) extends [#338](https://github.com/eaglevisiondigital/revitalizedacademy/pull/338) at `8359afb`. No production release or merge.

On December 14, 2026, Chromium signed in to TEST with one-time Supabase links for Alex Testgarden (Owner) and Rowan Testgarden (member). The browser verified each Auth response and expected user ID. The member has #338’s scoped synthetic migration access. Real paid enrollment was outside this check. Each receipt records the preview, source commit, role, UTC time, route and SHA-256 of each original PNG.

| Item | Acceptance | Evidence |
|---|---|---|
| 1 · Course Builder | Published module changes survived reload in both views. | [Builder after save](proof/01-saved.png) · [Member after reload](proof/01-member.png) |
| 2 · Recipes | All three saved methods matched the archived text in both recipe views. | [Sauerkraut](proof/02-sauerkraut-page.png) · [Raw Tomato Soup](proof/02-raw-tomato-soup-page.png) · [Veggie Broth](proof/02-veggie-broth-page.png) |
| 3 · 40 Day Health Mission | 20 of 20 fields grew, saved and reopened without clipping. | [Expanded](proof/03-expanded.png) · [Reopened](proof/03-reopened.png) |
| 4 · Health Score | 145 Roadmap and 209 intake answers saved. The existing score remained 81. | [Button](proof/04-questions.png) · [Completed](proof/04-complete.png) · [After](proof/04-after.png) |

## 1. Edit an existing module

Alex opened [Content Library](https://deploy-preview-342--revitalizedacademy.netlify.app/portal/#content-library) → Courses → Longevity Matrix · TEST → Build Course → Edit Module. Alex changed “Evening routine” to “Daily routine”, changed the description to “Map your current routine.” and moved it from order 3 to 1. After saving, closing and reopening the course, the builder showed the new values. Rowan reopened [My Courses](https://deploy-preview-342--revitalizedacademy.netlify.app/member/courses/?view=mine) and saw the revised module first, with “Small steps” still attached and published. The catalog shows titles and order. Descriptions stay in the builder.

[Member before](proof/01-before-member.png) · [Open existing fields](proof/01-edit.png) · [Saved](proof/01-saved.png) · [Reopened builder](proof/01-reopened.png) · [Member after](proof/01-member.png) · [Receipt](proof/modules.json)

## 2. Restore recipe instructions

The Cronometer import cleared the current method and retained the prior text in an import snapshot on the same recipe. The existing member page hid empty methods and called saved ones “Preparation”. The repair restores verified same-row text and labels the section **Instructions**. A repeat nutrition import cannot clear a saved method by passing a blank value.

Rowan used Member Home → More → [Recipes](https://deploy-preview-342--revitalizedacademy.netlify.app/member/recipes/), searched each title, opened its dialog and visited its standalone URL. Each synthetic copy began with an empty method and the published recipe text in its import snapshot. The browser checked the title, ingredient count, section order and method digest on both surfaces.

| Recipe | Dialog | Page | Method length |
|---|---|---|---:|
| Sauerkraut | [Open](proof/02-sauerkraut-dialog.png) | [Open](proof/02-sauerkraut-page.png) | 503 |
| Raw Tomato Soup | [Open](proof/02-raw-tomato-soup-dialog.png) | [Open](proof/02-raw-tomato-soup-page.png) | 138 |
| Veggie Broth | [Open](proof/02-veggie-broth-dialog.png) | [Open](proof/02-veggie-broth-page.png) | 325 |

[Receipt with six text comparisons](proof/recipes.json) · [Recovery scope and ingredient review](recipe-review.md)

**Before release**, reconcile ingredient quantities and serving yields. A read-only inventory found 48 recoverable methods, including 25 with different ingredient counts. The other 78 published recipes have no substantive saved method. No replacement recipes or instructions were generated.

## 3. Expand and retain all Mission fields

Alex opened [People](https://deploy-preview-342--revitalizedacademy.netlify.app/portal/#people) → Directory → Jordan QA family311208 → Manage Coaching → 40 Day Health Mission. Alex entered four multiline targets of 307–321 characters for days 10, 20, 30 and 40, plus 16 habits of 112–129 characters. The limits are now 2,000 characters per target and 1,000 per habit. The old limits were 240 and 100.

The Day 10 target grew from 60 to 165 pixels. The first habit grew from 60 to 102 pixels. The save and both reads returned HTTP 200. After closing both dialogs, reloading and finding the client again, the browser compared all 20 values and the date with the inputs. All line breaks survived. No field required horizontal or vertical scrolling.

[Before](proof/03-before.png) · [Expanded](proof/03-expanded.png) · [Saved](proof/03-saved.png) · [Reopened](proof/03-reopened.png) · [Receipt with every field height](proof/mission.json)

## 4. Collect missing Health Score answers

Rowan opened [Member Home](https://deploy-preview-342--revitalizedacademy.netlify.app/member/app/) and selected **Answer the questions needed for your Health Score**. This member already had an issued TEST score of 81 and a Roadmap with only five saved answers. The button led to the [guided profile](https://deploy-preview-342--revitalizedacademy.netlify.app/member/intake/?health-score). Completed answers did not reappear, including height and the two carried Diagnostic answers. Selecting “Dry mouth” exposed three follow-ups. A reload in each phase resumed at the first remaining question.

1. [Score and button](proof/04-questions.png) → [Roadmap consent](proof/04-roadmap.png) → [Resume after save](proof/04-roadmap-resume.png) → [Conditional questions](proof/04-followup.png)
2. [Intake](proof/04-intake.png) → [Resume after save](proof/04-intake-resume.png) → [Question 3 already answered](proof/04-matched.png) → [Final question 133](proof/04-final-input.png)
3. [Completion](proof/04-complete.png) → [Return to Home](proof/04-after.png) · [Receipt with every field key](proof/health.json)

The browser recorded 145 distinct Roadmap and 209 distinct intake fields. A fresh authenticated read confirmed 150 Roadmap fields including the five prior answers, 210 saved profile fields including height, a complete profile and no remaining questions. The button disappeared. The same released score of 81 remained visible. This fixture is now complete, so reopening it shows the after state.

**Connection to #338.** Item 26 already guided members to missing profile inputs. The button extends that path with verified adult self-assessment history, conditionally applicable Roadmap prompts, the existing enrolled MK4 editor and any remaining or skipped dashboard questions. Proxy and child histories stay separate. Prospect-only lead questions and photo uploads are excluded. The guide supports an empty history as well as a partial one. Empty history, skipped measurements, wearable details and account isolation have separate automated coverage. The hosted member used the standalone MK4 configuration with a partial history.

Item 27 still supplies the authorized starting score. A released Roadmap score takes precedence over an assigned starting score. An existing measured score is preserved. **New calculation remains off until Justyn verifies V4 and it is tested and running.** The guide saves missing answers for that integration. It does not issue a Roadmap, change a prior submission or calculate a score.

## Evidence and release boundaries

- [Application walkthrough commit](https://github.com/eaglevisiondigital/revitalizedacademy/commit/ec1cbf3f12253b6b69de6b6aa36ef10270b939d3) · [Netlify deployment](https://app.netlify.com/projects/revitalizedacademy/deploys/6b20515e546329a3724e83d4) · [Backend and public checks](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/49385151599) · [Assessment checks](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/49385151823)
- [Mission recapture commit](https://github.com/eaglevisiondigital/revitalizedacademy/commit/d5648cfede571e891f03e647fabab6114112a663) · [Netlify deployment](https://app.netlify.com/projects/revitalizedacademy/deploys/6b205211ed2f6384ee19365a). This repeat used the same application and captured the entire Mission panel so background contact masks could not obscure any fields. The changes between captures affect only the runner and its guard tests.
- [Implementation, migrations, tests and release notes](integration.md). The preview uses synthetic payments and TEST project `ferlxtisjxdvkjkgkqiy`. The one-time build input was removed. No production deployment, production database changes, password resets or outbound messages.
