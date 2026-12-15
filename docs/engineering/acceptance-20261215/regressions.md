# Supplementary regression results

[Acceptance overview](README.md)

These are first-run counts from 83 additional Node suites on the baseline, separate from the project commands. The 180 failed assertions and 14 skips require investigation. They are not a count of live defects. Several older tests expect replaced markup, unavailable private build files or incomplete identity fixtures. Reruns are recorded separately to preserve the first result.

| Area | Suite | Tests | Passed | Failed | Skipped | First run limitation | Separate diagnostic retry |
|---|---|---|---|---|---|---|---|
| staff | tests/portal-account-entry.cjs | 3 | 3 | 0 | 0 |  |  |
| staff | tests/post-logout-module-guards.cjs | 5 | 5 | 0 | 0 |  |  |
| staff | tests/staff-email-reconciliation.cjs | 7 | 7 | 0 | 0 |  |  |
| staff | tests/staff-session-runtime.cjs | 12 | 12 | 0 | 0 |  |  |
| staff | tests/staff-onboarding-agreements.cjs | 2 | 2 | 0 | 0 |  |  |
| staff | tests/recovered-staff-onboarding.cjs | 1 | 0 | 0 | 1 | Private locked source missing. Skipped cases supplied no evidence. |  |
| member | tests/member-password-recovery.cjs | 4 | 1 | 3 | 0 | Fixture could not attach a listener to expected markup. |  |
| member | tests/member-session-runtime.cjs | 6 | 0 | 6 | 0 | Fixture could not attach a listener to expected markup. |  |
| member | tests/member-state-isolation.cjs | 2 | 0 | 2 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| member | tests/production-client-lifecycle.cjs | 26 | 26 | 0 | 0 |  |  |
| member | tests/onboarding-lifecycle.cjs | 10 | 0 | 10 | 0 | Auth fixture lacks onAuthStateChange. |  |
| member | tests/onboarding-privacy-center.cjs | 5 | 1 | 4 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| member | tests/enrollment-329-isolation.cjs | 3 | 3 | 0 | 0 |  |  |
| advocate | tests/advocate-share-review.test.mjs | 6 | 6 | 0 | 0 |  |  |
| advocate | tests/affiliate-friday-office.test.mjs | 8 | 8 | 0 | 0 |  |  |
| advocate | tests/affiliate-friday-referral.test.mjs | 4 | 4 | 0 | 0 |  |  |
| advocate | tests/affiliate-office-client.test.mjs | 9 | 9 | 0 | 0 |  |  |
| advocate | tests/referral-social-share.test.mjs | 9 | 9 | 0 | 0 |  |  |
| advocate | tests/recovered-referral-repair.test.mjs | 14 | 1 | 0 | 13 | Private locked source missing. Skipped cases supplied no evidence. |  |
| coach | tests/coaching-review.cjs | 9 | 9 | 0 | 0 |  |  |
| coach | tests/coaching-vnext.cjs | 4 | 1 | 3 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| coach | tests/coach-nutrition-review.cjs | 22 | 22 | 0 | 0 |  |  |
| coach | tests/team-calendar.cjs | 4 | 4 | 0 | 0 |  |  |
| coach | tests/session-booking.cjs | 4 | 4 | 0 | 0 |  |  |
| coach | tests/calendar-vnext.cjs | 4 | 1 | 3 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| coach | tests/challenge-detail.cjs | 5 | 5 | 0 | 0 |  |  |
| coach | tests/habit-coaching.cjs | 6 | 6 | 0 | 0 |  |  |
| coach | tests/habit-library.cjs | 2 | 2 | 0 | 0 |  |  |
| coach | tests/reports-review.cjs | 4 | 4 | 0 | 0 |  |  |
| content | tests/content-builder-nutrition-fitness.cjs | 9 | 9 | 0 | 0 |  |  |
| content | tests/content-sync.cjs | 8 | 7 | 1 | 0 | First run lacked a locked release build. | 8 pass, 0 fail with local source paths. No locked build. |
| content | tests/course-integration.cjs | 1 | 0 | 1 | 0 | Older course-workspace.js dependency missing. |  |
| content | tests/course-module-edit.cjs | 4 | 4 | 0 | 0 |  |  |
| content | tests/course-workspace.cjs | 1 | 0 | 1 | 0 | Older course-workspace.js dependency missing. |  |
| content | tests/production-durable-content.cjs | 11 | 1 | 10 | 0 | First run lacked a locked release build. | 7 pass, 4 fail with local source paths. No locked build. |
| content | tests/fooddata.cjs | 11 | 10 | 1 | 0 | First run lacked a locked release build. | 11 pass, 0 fail with local source paths. No locked build. |
| content | tests/repdb-exercise-library.cjs | 16 | 14 | 2 | 0 | First run lacked a locked release build. | 16 pass, 0 fail with local source paths. No locked build. |
| content | tests/health-hope-review.test.mjs | 7 | 7 | 0 | 0 |  |  |
| content | tests/recipe-instructions.cjs | 4 | 4 | 0 | 0 |  |  |
| content | tests/recipe-meal-types-recovery.cjs | 6 | 6 | 0 | 0 |  |  |
| content | tests/recipe-calculation-integrity.cjs | 4 | 4 | 0 | 0 |  |  |
| content | tests/recipe-builder-calculation.cjs | 7 | 7 | 0 | 0 |  |  |
| content | tests/nutrition-engine-catalog.cjs | 6 | 6 | 0 | 0 |  |  |
| home | tests/member-dashboard-resilience.cjs | 4 | 0 | 4 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| home | tests/member-deferred-destructuring.cjs | 2 | 1 | 1 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| home | tests/member-deferred-modules.cjs | 3 | 0 | 3 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| home | tests/member-document-upload.cjs | 3 | 3 | 0 | 0 |  |  |
| home | tests/member-first-network-wave.cjs | 2 | 0 | 2 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| home | tests/member-first-screen.cjs | 3 | 0 | 3 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| home | tests/member-habit-checkin.cjs | 4 | 0 | 4 | 0 | Fixture could not attach a listener to expected markup. |  |
| home | tests/member-health-progress.cjs | 52 | 0 | 52 | 0 | Fixture could not attach a listener to expected markup. |  |
| home | tests/member-journey-deferred.cjs | 2 | 0 | 2 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| home | tests/member-message-attachment-upload.cjs | 3 | 3 | 0 | 0 |  |  |
| home | tests/member-message-idempotency.cjs | 4 | 0 | 4 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| home | tests/member-nutrition.cjs | 1 | 0 | 1 | 0 | Older member-nutrition.js dependency missing. |  |
| home | tests/member-profile-score.cjs | 7 | 7 | 0 | 0 |  |  |
| home | tests/member-support.cjs | 5 | 5 | 0 | 0 |  |  |
| client | tests/family-vnext.cjs | 4 | 1 | 3 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| client | tests/goal-habit-idempotency.cjs | 3 | 0 | 3 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| client | tests/health-mission.cjs | 3 | 3 | 0 | 0 |  |  |
| client | tests/health-questions.cjs | 5 | 5 | 0 | 0 |  |  |
| client | tests/health-trends-vnext.cjs | 4 | 1 | 3 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| client | tests/home-vnext-progressive.cjs | 3 | 0 | 3 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| client | tests/home-vnext.cjs | 5 | 2 | 3 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| client | tests/notification-routing-vnext.cjs | 4 | 2 | 2 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| client | tests/notification-settings-vnext.cjs | 4 | 1 | 3 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| client | tests/privacy-center-vnext.cjs | 5 | 1 | 4 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| client | tests/privacy-export-download.cjs | 3 | 0 | 3 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| client | tests/progress-checkin-idempotency.cjs | 5 | 0 | 5 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| client | tests/progress-photo-upload.cjs | 4 | 4 | 0 | 0 |  |  |
| client | tests/progress-photos-vnext.cjs | 6 | 2 | 4 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| client | tests/progress-vnext.cjs | 5 | 1 | 4 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| client | tests/vnext-refresh-state.cjs | 2 | 0 | 2 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| client | tests/nutrition-review.cjs | 7 | 7 | 0 | 0 |  |  |
| client | tests/nutrition-targets-trends-runtime.cjs | 102 | 102 | 0 | 0 |  |  |
| client | tests/nutrition-targets-trends.cjs | 4 | 4 | 0 | 0 |  |  |
| public | tests/ask-revitalized-feedback.cjs | 4 | 0 | 4 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| public | tests/beta-core-runtime.cjs | 23 | 13 | 10 | 0 | Legacy or additional assertion failed. Current hosted impact remains unverified. |  |
| public | tests/current-regression.cjs | 11 | 10 | 1 | 0 | Held member assets differ from historical a5da4ab. |  |
| public | tests/environment.cjs | 32 | 32 | 0 | 0 |  |  |
| public | tests/vitality-assessment-review.cjs | 10 | 10 | 0 | 0 |  |  |
| public | tests/justyn-basecamp-preview.cjs | 2 | 2 | 0 | 0 |  |  |
| public | tests/justyn-round2-preview.cjs | 3 | 3 | 0 | 0 |  |  |
