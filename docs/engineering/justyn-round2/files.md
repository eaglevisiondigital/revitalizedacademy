# Round 2 files relative to PR #342

[Signed-in walkthroughs](README.md) · [Full diff including screenshots and documentation](https://github.com/eaglevisiondigital/revitalizedacademy/pull/343/files)

The 44 implementation, test and preview files are listed below. Review documentation also updates [CURRENT_BUILD_STATE.md](../../../CURRENT_BUILD_STATE.md) and adds this directory with the [20 screenshots and four receipts](proof/).

## Staff portal

- Modified [`portal/index.html`](../../../portal/index.html)
- Modified [`portal/portal-challenges.js`](../../../portal/portal-challenges.js)
- Modified [`portal/portal-coaching.js`](../../../portal/portal-coaching.js)
- Modified [`portal/portal-programs.js`](../../../portal/portal-programs.js)
- Modified [`portal/portal-shell.js`](../../../portal/portal-shell.js)
- Modified [`portal/portal-work-desk.css`](../../../portal/portal-work-desk.css)
- Modified [`portal/portal-work-desk.js`](../../../portal/portal-work-desk.js)

## Member experience

- Added [`member/challenges/index.html`](../../../member/challenges/index.html)
- Added [`member/challenges/page.mjs`](../../../member/challenges/page.mjs)
- Added [`member/community/actions.mjs`](../../../member/community/actions.mjs)
- Added [`member/community/board.css`](../../../member/community/board.css)
- Added [`member/community/challenges.css`](../../../member/community/challenges.css)
- Added [`member/community/challenges.mjs`](../../../member/community/challenges.mjs)
- Added [`member/community/feed-groups.mjs`](../../../member/community/feed-groups.mjs)
- Added [`member/community/index.html`](../../../member/community/index.html)
- Added [`member/community/page.mjs`](../../../member/community/page.mjs)
- Added [`member/community/sample-challenge.mjs`](../../../member/community/sample-challenge.mjs)
- Modified [`member/navigation/member-dock.js`](../../../member/navigation/member-dock.js)
- Added [`member/walkthrough-display/art/back.png`](../../../member/walkthrough-display/art/back.png)
- Added [`member/walkthrough-display/page.css`](../../../member/walkthrough-display/page.css)
- Added [`member/walkthrough-display/page.mjs`](../../../member/walkthrough-display/page.mjs)

## Database migrations

- Added [`supabase/environment-migrations/member-app/20261214232415_challenge_detail_progress.sql`](../../../supabase/environment-migrations/member-app/20261214232415_challenge_detail_progress.sql)
- Added [`supabase/migrations/20261214232120_weekly_work_and_assignment.sql`](../../../supabase/migrations/20261214232120_weekly_work_and_assignment.sql)

## TEST build and walkthroughs

- Modified [`netlify.toml`](../../../netlify.toml)
- Modified [`scripts/build-justyn-preview.cjs`](../../../scripts/build-justyn-preview.cjs)
- Modified [`scripts/staging/config.cjs`](../../../scripts/staging/config.cjs)
- Added [`scripts/staging/justyn-round2/20261214232437_challenge_detail_test_adapter.sql`](../../../scripts/staging/justyn-round2/20261214232437_challenge_detail_test_adapter.sql)
- Added [`scripts/staging/justyn-round2/acceptance.cjs`](../../../scripts/staging/justyn-round2/acceptance.cjs)
- Added [`scripts/staging/justyn-round2/booking.cjs`](../../../scripts/staging/justyn-round2/booking.cjs)
- Added [`scripts/staging/justyn-round2/challenges.cjs`](../../../scripts/staging/justyn-round2/challenges.cjs)
- Added [`scripts/staging/justyn-round2/dashboard.cjs`](../../../scripts/staging/justyn-round2/dashboard.cjs)
- Added [`scripts/staging/justyn-round2/index.js`](../../../scripts/staging/justyn-round2/index.js)
- Added [`scripts/staging/justyn-round2/manifest.yml`](../../../scripts/staging/justyn-round2/manifest.yml)
- Added [`scripts/staging/justyn-round2/package.json`](../../../scripts/staging/justyn-round2/package.json)
- Added [`scripts/staging/justyn-round2/runner.cjs`](../../../scripts/staging/justyn-round2/runner.cjs)
- Added [`scripts/staging/justyn-round2/tasks.cjs`](../../../scripts/staging/justyn-round2/tasks.cjs)

## Regression tests

- Modified [`tests/backend/coaching-review.sql`](../../../tests/backend/coaching-review.sql)
- Modified [`tests/backend/team-calendar.sql`](../../../tests/backend/team-calendar.sql)
- Added [`tests/backend/work-desk-concurrency.test.cjs`](../../../tests/backend/work-desk-concurrency.test.cjs)
- Added [`tests/challenge-detail-db.cjs`](../../../tests/challenge-detail-db.cjs)
- Added [`tests/challenge-detail.cjs`](../../../tests/challenge-detail.cjs)
- Modified [`tests/coaching-review.cjs`](../../../tests/coaching-review.cjs)
- Added [`tests/justyn-round2-preview.cjs`](../../../tests/justyn-round2-preview.cjs)
- Added [`tests/session-booking.cjs`](../../../tests/session-booking.cjs)
