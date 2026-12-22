# PR #420 · Chicago time and TEST verification

## Signed-in hosted TEST walk · December 22, 2026

[Netlify deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b2ab2033adf6fcfa29e8b30) · [Tested commit 2935703](https://github.com/eaglevisiondigital/revitalizedacademy/commit/2935703322ec1b9d5cd983649b4f08d0d14fec39) · [Progress](https://6b2ab2033adf6fcfa29e8b30--revitalizedacademy.netlify.app/member/progress/?section=program) · [Intake](https://6b2ab2033adf6fcfa29e8b30--revitalizedacademy.netlify.app/member/intake/)

Chromium opened the deployed pages at 390 × 844 in America/Chicago. Two isolated browser sessions used single-use sign-ins for different synthetic TEST members. Intake requires a separate eligible member. The browser called the TEST backend directly.

| Hosted check | Grade | Observed result |
| --- | --- | --- |
| Member bowel history | **PASS** | Progress returned 200. Saving “TEST 420 2935703” showed “Entry saved.” Reload preserved “11:23 · Bristol type 4” and “Dec 22 · 1 entry · 1 in 7 days · 1 in 30 days”. |
| Delete and reload | **PASS** | The confirmed delete returned 200 for that same entry. “Entry deleted.” appeared. After reload, the row was absent and the summary read “Dec 22 · 0 entries · 0 in 7 days · 0 in 30 days”. |
| America/Chicago times | **PASS** | At 17:23:50 UTC on December 22, Chicago time was 11:23 CST. The unedited form, both TEST reads containing the row, and the rendered history before and after reload all showed 11:23. |
| Intake without a 404 | **PASS** | `/member/intake/` returned 200 and showed “Complete your profile” and “Profile complete”. Both `review_member_profile` and `my_client_files` returned 200. No answers were submitted. |

The earlier preview omitted the intake page. The build now includes the member intake files and shared questionnaire catalog. The [independent route check](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/51122083778/job/157870089744) reproduced the old 404 and verified both corrected routes. The signed-in walk recorded no HTTP errors and made no optional height lookup.

| Request | ID |
| --- | --- |
| Netlify Progress | `01MAFCFNBBTGDG9X0HCZGF383R` |
| Save | `01a29ec7-e5d3-70a4-a39f-30b4427c9f69` |
| History after reload | `01a29ec7-e9d4-791e-a377-25bfc06b49bb` |
| Delete | `01a29ec7-ea9c-75e0-9b1d-2dd42aa46be5` |
| Empty history after reload | `01a29ec7-ee9f-7fbf-ad91-c459b13c2bc8` |
| Netlify intake | `01MAFCFW4BF2SVB63RS02AJ8BC` |

Both sign-outs returned HTTP 204. The temporary Netlify secret and private TEST upload were removed. An independent check at 17:25:46 UTC found zero remaining sessions from this run, zero remaining entries for the synthetic author, and zero temporary uploads for this run. Screenshots and the full receipt are private. PR #420 remains a draft. No merge or production changes.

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

## Earlier local browser check against hosted TEST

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
