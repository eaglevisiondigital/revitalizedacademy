# Exercise library and fitness log

Draft for DT review, December 31, 2026. The screenshots below show a local Chromium walk with synthetic identities. Hosted acceptance is open.

**PROVISIONAL** rank and medal thresholds apply throughout this draft, including the screenshots. Engineering chose Bronze at 1 session, Silver at 5 and Gold at 10 for testing. The founders have not approved those values. Do not release them until the founders confirm or replace them.

## Acceptance

| Item | Hosted TEST | Local evidence |
| --- | --- | --- |
| Search and save a catalog exercise as a member or coach. Keep manual entry available. | UNPROVEN | PASS. The member filtered Strength, [searched for Dumbbell Bench Press](02-search.png), [saved it to My exercises](03-saved.png) and [added a private exercise](07-manual.png). The [coach saved the press](09-coach-saved.png) independently. |
| Use that saved exercise in a workout. Log walking and sports. | UNPROVEN | PASS. The member [built Upper body and core](04-builder.png) with 3 sets of 8 presses at 22.5 lb and 2 sets of 30 seconds of Plank. [History after reload](06-log.png) includes the workout, a 25 minute walk and 45 minutes of tennis. |
| Show workout and exercise tiers alongside ReVitalized badges. | UNPROVEN | PASS. [Before logging](01-before.png), the member had no fitness ranks. [After saving](05-after.png), the workout and both movements reached Bronze. [Progress](08-progress.png) shows First workout and First activity. [After four more press workouts](11-silver.png), the workout and press reached Silver, Plank stayed Bronze and Five workouts appeared. |
| Let the assigned coach review the client's log. | UNPROVEN | PASS. [View log](10-coach.png) shows the same exercises, sets, weight and durations as the member's history. Database tests also denied an unrelated coach and a former coach. |

Chromium loaded the staged member files at a 390 px viewport and the fitness sections of the coach portal at 760 px. The fixture supplied synthetic sessions, the staff shell and unrelated member data. The Supabase client sent requests through a local adapter to PostgreSQL 17 using the authenticated role and separate synthetic identities. The catalog reads, writes, history and medals used the actual migrations. The browser walk ended with a transaction rollback. The [request list](walk.json) records roles and function names. This walk does not verify hosted sign-in, PostgREST routing or the full portal session.

## Catalog source and behavior

The [catalog migration](../../../supabase/environment-migrations/member-app/20261231233956_fitness_library.sql) generates **3,311 distinct exercise names** on a clean database. The source is an original list of 86 common exercises plus 3,225 combinations of standard movements with compatible equipment, positions, grips, stances and other variations. The count includes variants. No external dataset, media or vendor API is required. Each row includes a movement type, primary muscle group, equipment and a default way to record it.

| Strength | Cardio | Mobility | Walking | Recovery |
| ---: | ---: | ---: | ---: | ---: |
| 3,038 | 147 | 76 | 30 | 20 |

The migration uses the shared exercise catalog. It skips matching names in the selected methodology, including drafts and archived entries. The number of new rows can therefore differ on an existing installation. The picker reads published entries in pages of 500. It searches names, categories, equipment, movement types and muscles and puts exact names first. Members and coaches can save shared references or add private exercises. Content authors can still create shared exercises in the Content Library and use the picker when programming a workout.

## How the draft calculates ranks and medals

The [journal migration](../../../supabase/environment-migrations/member-app/20261231234014_fitness_journal.sql) uses the provisional session counts above. A personal workout groups by its name, ignoring case and repeated spaces. A completed assigned workout groups by template ID. An exercise earns one credit per session, even when a member adds it twice for different loads. Free activities earn the first activity medal and do not count as workout sessions.

The draft adds First workout, Five workouts, Ten workouts and First activity to the existing achievement catalog. Saving the entry and awarding its medals happens in one transaction. The UI reads the existing member achievements through `my_achievements` in Workouts and Progress. Only personal workouts earn the three new workout medals. The coach view uses the existing assignment and private health permissions.

## Hosted TEST status

The only target was `ferlxtisjxdvkjkgkqiy`. Repeated requests to `/auth/v1/health` and `/rest/v1/exercise_catalog?select=id&limit=0` returned HTTP 522. The follow-up checks on January 1 UTC returned HTTP 522 again after 20.1 and 19.8 seconds. The read-only Supabase migration check returned `Failed to list database migrations: Connection terminated due to connection timeout`. A read-only SQL request also timed out. Neither migration ran on TEST. There is no hosted session or hosted result for this draft.

When TEST is reachable, check its ledger and schema against the member app track before installing the two pending migrations in timestamp order. Use a build pointed only at TEST and separate signed-in member and assigned coach sessions.

1. Capture the starting badges in Workouts, then choose Build a workout. Filter Strength, search for Dumbbell Bench Press and save it. Open My exercises and select it there.
2. Enter the sets, reps and weight above, then add Plank with its timed sets. Save the workout. Log Walking and Tennis with their durations. Reload and compare history.
3. Check Workouts and Progress for the new ranks and badges. To check the provisional thresholds on a fresh fixture, repeat the same workout name with just the press four times and compare the two Silver ranks with Plank.
4. From the coach Work Desk, save a catalog pick to My exercises. Open the assigned client and use View log. Compare entries with the member history. Check that a different coach cannot read them.

## Local checks

- `npm test` passed 472 tests. The 48 focused fitness, workout plan and published workout tests passed again after the search ordering change.
- `npm run test:backend` passed 612 tests on disposable PostgreSQL, including the [fitness tests](../../../tests/backend/fitness-journal.test.cjs) for access, validation, local dates, retries, concurrent saves and the provisional Gold threshold.
- `node --test tests/fitness-catalog.cjs` passed all three checks with `@electric-sql/pglite` 0.3.14 on `NODE_PATH`. The checks cover clean counts, selected combinations, tracking defaults and repeat imports.
- `npm run check:js` and the 437 file staging build passed. Office recovery passed 99 checks with two skipped. The release and preview checks passed 26 tests.
- The [legacy beta runtime comparison](#legacy-beta-runtime-comparison) lists the nine failures shared with the base commit.
- The frozen Vitality Edge check and its 24 tests passed. Five Edge test files passed 61 tests with type checking. The full frozen Edge check could not load the JSR manifest for `@supabase/functions-js`. Substituting the same npm version in a temporary import map introduced conflicting declarations. All 78 runtime tests passed with that map and type checking disabled. The full frozen Edge check remains unverified.

## Legacy beta runtime comparison

Run `node --test --test-reporter=tap tests/beta-core-runtime.cjs` on each revision. The original [base commit](https://github.com/eaglevisiondigital/revitalizedacademy/commit/9fc13f064aeeaad0d66cca932b6cee7a15b6e0f9) passed 13 of 23 tests. This draft passed 14 of 23. Neither run skipped any tests. All nine failures below matched by test name and error. The remaining base failure passed in the draft because the composition reset test now checks the specific dialog that it opens.

All line numbers refer to `tests/beta-core-runtime.cjs`. The two member detail tests share a loop on line 52.

| Base line | Draft line | Exact test name | Error on both revisions |
| ---: | ---: | --- | --- |
| 42 | [52](../../../tests/beta-core-runtime.cjs#L52) | beta member meal detail is usable, text-safe and cleared on reset | Missing `member/member-assigned-content.js` |
| 42 | [52](../../../tests/beta-core-runtime.cjs#L52) | beta member workout detail is usable, text-safe and cleared on reset | Missing `member/member-assigned-content.js` |
| 43 | [53](../../../tests/beta-core-runtime.cjs#L53) | beta member delayed assignment response cannot cross account transition | Missing `member/member-assigned-content.js` |
| 54 | [64](../../../tests/beta-core-runtime.cjs#L64) | beta staff logout clears identity and all private DOM before document restart | `listener is not a function` |
| 55 | [65](../../../tests/beta-core-runtime.cjs#L65) | beta staff account switch retires the old auth runtime without signing out the new identity | `listener is not a function` |
| 56 | [66](../../../tests/beta-core-runtime.cjs#L66) | beta delayed staff dashboard response cannot restore data after logout | `listener is not a function` |
| 57 | [67](../../../tests/beta-core-runtime.cjs#L67) | beta delayed staff access response is ignored after sign-out | `listener is not a function` |
| 58 | [68](../../../tests/beta-core-runtime.cjs#L68) | beta normal Sign Out button clears once and ignores the Auth callback during restart | Expected one reset, observed zero |
| 61 | [71](../../../tests/beta-core-runtime.cjs#L71) | beta permission refresh failure clears the previous authenticated staff document | `portal.createAuthenticatedTaskGuard is not a function` |

The first three cases read a file missing from both revisions. The six staff cases use the [same fixture](../../../tests/beta-core-runtime.cjs#L63). It omits `RVA_ENV.allowedOrigins`, so the [portal initialization](../../../portal/portal.js#L4-L16) exits before it sets up the authentication listener, logout handler or task guard.
