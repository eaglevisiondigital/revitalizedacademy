# Wave 2 injury-adjusted workouts

The staff portal shows **Injury-adjusted workouts** in the existing client Wellness dialog when the environment is staging or local and the staff member has private health access. A coach with permission to manage health progress can record an injury or imbalance, choose the exercise catalog movement and muscle tags to avoid, and mark a restriction resolved. Resolved records retain their recording and resolution audit fields.

Suggestions use the existing published workout templates and their published exercise compositions. A workout moves to review when one of its exercises matches an active restriction. The reason names the exercise, matched catalog tags, and client restriction. A workout also needs review when a required tag or a published exercise is missing. Choosing a fitness program scopes the list to that program. Fitness program assignment continues through the existing coach action.

The private records use the shared Wave 2 contact and staff permissions. No client or anonymous access is granted. The migration follows `20261209090000_wave2_client_profile_access.sql`. Hosted validation belongs to the isolated Wave 2 staging target. Production remains held by David’s Release 1.0 gate.

## Verification

- The PostgreSQL backend test covers both example restrictions, program filtering, unpublished and untagged content, retries, resolution, access scope, and permission denial. It runs against the repository's disposable PostgreSQL test schema via `npm run test:backend`.
- Run the mobile portal and production visibility checks with `node --test tests/wave2-exercise-review-browser.cjs` using Playwright and an installed Chromium.
