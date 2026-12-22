# PR #420 · Chicago time and TEST verification

## Chicago time passed

[Before and after output](chicago.txt) includes the original failure, measured offsets, database and Node time zones, and the successful rerun.

With both `TZ` and `PGTZ` set to `America/Chicago`, the original CAD prepayment assertion failed in a disposable PostgreSQL 17.12 cluster. Adding three months in the caller’s time zone crossed a daylight saving change. The [enrollment trigger](../../../../supabase/migrations/20261208135642_production_cad_initial_enrollment_prepayment.sql#L172) performs calendar arithmetic in UTC. The test now checks that contract explicitly, leaving the session in Chicago. Two fixed cases also compare the trigger result with independently specified dates across spring and fall. Billing code is unchanged.

The [member-day test](../../../../tests/backend/local-days.test.cjs) now uses the database session’s actual time zone. The [browser test](../../../../tests/member-local-day.cjs) reads the diary on December 15, stays there at 00:00 UTC, then reads December 16 once at 06:00 UTC, Chicago midnight. It uses a controlled browser clock.

```text
TZ=America/Chicago PGTZ=America/Chicago
Node v24.22.3 IANA zone America/Chicago
ℹ America/Chicago spring and fall midnight boundaries passed in PostgreSQL zone America/Chicago
✔ CAD prepayment charges $267 once and does not draw from the vault until the fourth month (174.353846ms)
✔ CAD prepayment preserves the billing instant across the America/Chicago spring clock change (89.50389ms)
✔ CAD prepayment preserves the billing instant across the America/Chicago fall clock change (91.890495ms)
✔ Progress bowel history advances at America/Chicago midnight and ignores UTC midnight (2520.273527ms)
✔ date-only trend labels retain exact SQL day in Chicago, DST and positive-offset zones (1840.839242ms)
```

| Check run in America/Chicago | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Full disposable PostgreSQL suite | 521 | 0 | 0 |
| Full frontend suite | 302 | 0 | 0 |
| Focused browser and member tests | 153 | 0 | 0 |
| Preview and environment tests | 37 | 0 | 0 |
| Navigation browser tests | 4 | 0 | 0 |
| Office recovery | 99 | 0 | 2 |

The focused checks overlap the full suites. Two Office checks require the unavailable locked deployment archive. All 228 JavaScript files passed syntax checks.

[GitHub regression for the application commit](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/50964556203) independently passed, including the frozen Deno type check and 78 edge tests. The [assessment job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/50964556041) passed 20 tests that also run in the frontend suite. The PostgreSQL session in CI used Etc/UTC. The Chicago results above come from the local run.

## Intake request cleared from the diary

The authenticated [TEST response and catalog check](intake.txt) establish why the old request failed. PostgREST returned HTTP 404 with code `PGRST202` because TEST has no signature of `public.get_my_intake_body_measurements`. The [optional intake module](../../member-profile-score.md#L16) provides height where installed. The [existing server guard](../../../../supabase/environment-migrations/member-profile/20261214173540_member_profile_starting_score.sql#L136) checks whether the function exists.

Overview, Photos and Bowel log no longer request intake height. Only Metrics requests it, once per mounted member view. On this TEST branch, opening Metrics can still produce that specific 404. Metrics omits the unavailable height card and keeps the other measurement controls working. [Three regressions](../../../../tests/member-progress-accuracy.cjs) cover the request count, the optional fallback and stale results after navigation or sign-out. No database changes were needed.

## TEST frontend

[Draft preview](https://deploy-preview-420--revitalizedacademy.netlify.app/member/progress/?section=program) · [Netlify deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b29f09392fdd9886a796d30) · [Preview source](https://github.com/eaglevisiondigital/revitalizedacademy/commit/f18285a7768ecac3f7d4c7b8d0f485929883106c)

Netlify reported the deploy preview ready for PR #420. Its member build is bound to the isolated Supabase TEST branch `ferlxtisjxdvkjkgkqiy` with synthetic payments and no deployed functions. The signed-in walk on this hosted origin remains unverified. The workspace network blocked direct access to the preview. The post-deploy runner had no sign-in grant. No account credential was committed or sent to the preview.

### Separate local browser check against hosted TEST

[Loopback browser receipt](loopback-check.json) for [bc2230d](https://github.com/eaglevisiondigital/revitalizedacademy/commit/bc2230d4e09fb6794c6260a19d24c26d69c981bf). Chromium used a local frontend with a synthetic signed-in member and real TEST data. All seven diary requests returned HTTP 200. The run recorded zero intake requests and zero HTTP errors.

| Step on the local frontend | Observed history | Day / 7 days / 30 days |
| --- | --- | --- |
| Open from Quick track | Empty | 0 / 0 / 0 |
| Save | “Entry saved.” and “08:15 · Bristol type 4” | 1 / 1 / 1 |
| Reload | Same entry and note “TEST 420 bc2230d” | 1 / 1 / 1 |
| Confirm deletion | “Entry deleted.” and empty history | 0 / 0 / 0 |
| Reload | Empty | 0 / 0 / 0 |

The user session signed out. A separate TEST query found zero rows for the synthetic author.

Draft only. No merge, production change or production database change.
