# Member navigation review

[Justyn Oliver’s category architecture](https://app.basecamp.com/6255808/buckets/48467554/documents/10627457463) · December 21, 2026

This draft carries [#416](https://github.com/eaglevisiondigital/revitalizedacademy/pull/416) at `2b6bbfb` onto `main` at `5ecbd94`. The shared member dock now owns the drawer, section buttons and More. The [isolated preview](../../../scripts/staging/navigation-shell/build.cjs) loads the same member files with the clearly labeled, read-only sample account from the spike. Sign-in, network requests, form submissions and writes are disabled in that preview.

Use Menu at the top left. Choosing a section always opens its first button, including when you choose the current section again. More contains only buttons after the fourth. Learn and Advisor use the full row for three and two buttons respectively. Account, notifications, billing, help, staff return and the additional member pages remain in the drawer. Sign out on Home uses the original handler.

## Review images

| Dashboard drawer | My Program default | My Program overflow |
| --- | --- | --- |
| [![Drawer with the five sections in order](drawer.png)](drawer.png) | [![Program progress with four tracking cards](program.png)](program.png) | [![More showing Habits then Recipes](overflow.png)](overflow.png) |

## Destinations and preview walk

Paths below start at `/member/`. A pass means the button opened the stated screen and the correct section stayed selected. **Mapped, not built** identifies requested features without a matching screen or data source. The preview checks navigation and rendered content. It cannot verify live data, saving or delivery.

| Section | Button in order | Opens | Existing screen and limits | Walk |
| --- | --- | --- | --- | --- |
| Dashboard | Today | `app/` | Info for Today shows existing streak, level, 40-day mission milestones when assigned, habits and the latest notification titles. Three fixed links open Habits, Nutrition and Workouts. V4 score, usage ranking and personal pins are mapped, not built. | Pass |
| Dashboard | Coaching | `coaching/` | Coach, next appointment and recent messages. The full mission, day 40 target and habits remain on Today. A combined coaching view is mapped, not built. | Pass |
| Dashboard | Progress | `progress/` | Existing 30-day trends, metrics, check-ins and photos. V4 score causes and highlighted wins are mapped, not built. | Pass |
| Dashboard | My Files | `files/` | Existing shared client files. Reports and assessments are available here only when shared as files. | Pass |
| Dashboard | Messaging via More | `messages/` | Coach conversations. Live group chat is mapped, not built. Community discussions remain under Groups. | Pass |
| My Program | Progress | `progress/?section=program` | Opens the existing Overview with four quick links and a seven-day summary of scheduled habits and meal adherence. Metrics still labels the separate workout count as 30 days. | Pass |
| My Program | Nutrition | `nutrition/` | Meal plans, hydration, targets and food diary. | Pass |
| My Program | Detox | `program-library/` | Mapped, not built. The existing program library lists assigned courses and plans. There is no dedicated detox protocol or tracker. | Pass |
| My Program | Workouts | `workouts/` | Existing workout library, assigned workouts and completion history. | Pass |
| My Program | Habits via More | `habits/` | Habit Tracker, check-ins, streak and weekly history. | Pass |
| My Program | Recipes via More | `recipes/` | Recipe search, meal filters and instructions. | Pass |
| Community | Feed | `community/` | Feed, discussions and pinned announcements. Wins already has a separate tab. A seven-day featured carousel is mapped, not built. | Pass |
| Community | Family Hub | `family/` | Household, children and calendar under existing family access rules. The sample shows the unlinked household state. | Pass |
| Community | Events | `events/` | Upcoming classes and events in the member schedule. | Pass |
| Community | Challenges | `community/?tab=challenges` | Existing challenge cards and links to details. No new leaderboard or rewards system. | Pass |
| Community | Groups via More | `community/?tab=groups` | The member’s group list and discussions. | Pass |
| Learn | My Courses | `courses/?view=mine` | Courses in progress, completed and available. A summary of coach highlights is mapped, not built. | Pass |
| Learn | Core Content | `courses/?view=resources` | Mapped, not built. Assigned resources are available. There is no member-specific coach pin collection. | Pass |
| Learn | Library | `courses/` | Existing library, articles and resources. The catalog sets `?view=library`. Unified search across all content and saved posts is mapped, not built. | Pass |
| Advisor | AI Health Advisor | `ai-coach/` | Existing Advisor and its availability notice. The composer remains disabled. Personalized prompts and generated answers are mapped, not built. | Pass |
| Advisor | Conversation History | `ai-coach/?action=history` | Opens the member’s question history, with an empty state when needed. Answers and explanations are mapped, not built. No new premium restriction. | Pass |

Conversation History is visible to every member who can open Advisor. Existing account and Advisor access checks still apply. The dashboard uses the member-scoped notifications view and links only to the inbox. It makes no assumption about the sender.

### My Program quick tracking

| Card | Destination | Walk |
| --- | --- | --- |
| Water | Opens Add water and focuses the empty amount field. | Pass |
| Meal | Focuses the food or recipe picker, with food search as a fallback. | Pass |
| Workout | Opens the featured workout details. When there is no assignment the member stays on Workouts. | Pass |
| Bowel movement | Opens Record a measurement on the existing daily Progress screen. The Bristol selector starts blank. Dedicated logging is pending the separate bowel PR. | Pass |

No quick link saves an entry. The weekly view uses the same member-scoped Progress read with a seven-day period. It displays only available counts and uses the existing unavailable and unassigned states.

## Reproducing the walk

With Node, the repository dependencies, Playwright and Chromium installed, run the following from the repository root. The local review number below is a build fixture. The asset helper reads only public static files and verifies missing assets against the locked inventory. The browser fulfills requests from the generated files, with external requests blocked.

```sh
NODE_USE_ENV_PROXY=1 node <<'NODE'
const { build } = require('./scripts/build-site.cjs');
const review = '9999';
const env = {
  NETLIFY: 'true', CONTEXT: 'deploy-preview', SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
  HEAD: 'codex/rva-navigation-full-20261221', REVIEW_ID: review,
  COMMIT_REF: require('node:child_process').execSync('git rev-parse HEAD').toString().trim(),
  DEPLOY_PRIME_URL: 'https://deploy-preview-' + review + '--revitalizedacademy.netlify.app',
};
build(env).then(console.log);
NODE
node --test tests/navigation-shell-browser.cjs
npm test
npm run check:js
```

Set `RVA_CHROMIUM_EXECUTABLE` if Chromium is outside `/usr/bin/chromium`. Set `RVA_NAV_PROOF` to a directory to capture the three phone screenshots. The [browser checks](../../../tests/navigation-shell-browser.cjs) exercise each default from the drawer at 320, 390 and 1440 pixels, then click the buttons at 390 pixels. They also cover reselecting a section, keyboard dismissal, focus return, in-page filters, access gates, history restoration, sign-out and the previous member URLs.

No production change, merge, database change or function change. Enrollment, agreements, payments and pricing are unchanged.
