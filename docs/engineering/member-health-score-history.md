# Health Score history | Draft #465

From Member Home, tap the Health Score. In either Progress overview, tap the score or open **About your score** and select **View full history and influences**. All three routes lead to [Health Score](https://deploy-preview-465--revitalizedacademy.netlify.app/member/health-score/). This change leaves the Detox tracker as it was at `04bd6959`.

## What the numbers mean

- **Recorded Health Score.** Home reads the latest member score from the dated dashboard. The new view loads every visible `revitalized_health_score` record in `wellness_score_snapshots` through the same UTC cutoff. It reads in pages with an exact count, breaks time ties by ID, and fails visibly if the count changes or rows repeat. The table shows every measurement, including unchanged and same-day scores. A change compares two consecutive readings. There is no stored contract that explains the cause of each change.
- **Starting score.** When there is no reading, the existing [profile reader](member-profile-score.md) can supply a released Vitality Roadmap score or a coach assignment. A starting score without a measurement date stays separate from the dated series.
- **Lifestyle estimate.** The existing [TEST engine](https://github.com/eaglevisiondigital/revitalizedacademy/blob/db02c2b5acf773cc6af3839dfd270db536b03e57/supabase/environment-migrations/wave2-preview/20261210115000_wave2_lifestyle_score_movement.sql) supplies the current estimate through `get_my_wave2_score_movement`. The service refreshes its own daily estimate. Only synthetic staging and local builds request it. Its current configuration uses temporary weights. This page neither changes a weight nor writes a recorded Health Score.
- **Point changes.** Each included factor shows its signed contribution since the assessment and the difference from the previous calculation. Changes and adjustments must reconcile to the difference in total scores. Configuration changes, recalibrations, limits and expired signals are handled separately. Disabled and missing inputs get no cards. A measured zero is visible. The API gives a current breakdown only. The page never assigns today’s effects to older readings.
- **Detox.** The score service has no input for the marker log, the logging score or the Drainage check-in. The detail page links to four dated weeks of the member’s actual logging history and explains the distinction. Repeated events of one kind on one day earn one logging point. No Detox weight was invented.

## Scope

Paid access, the signed-in dashboard contact and row-level security govern the full read. The page accepts no contact ID. Sign-out, account changes and page caching clear the view. In the isolated tracking build only, the existing server-authorized migration fixtures can see a score summary through the TEST dashboard. This separate view never mounts the paid Progress workspace. The TEST dashboard supplies daily closing scores, so this account sees dated changes only. It cannot distinguish two readings on one day. The normal paid route reads the full timeline.

The preview weights currently cover nutrition logging, meal plan adherence, habit completion, daily tasks, assigned workouts, weekly check-ins, sleep-range nights, weight, BMI, systolic and diastolic pressure, waist, body fat, lean mass, symptom severity, completed Roadmap steps and on-time reassessment. The issued Roadmap sets the baseline. No food nutrient or individual meal is assigned Health Score points. These preview inputs do not establish what caused a change in a recorded score.

## Verification

Run `node --test tests/health-score.cjs tests/health-movement.cjs` for paging, signed changes, incomplete responses, access and session tests. The guarded tracking workflow accepts the `Tracking-Review-Walk: health-score` trailer for the signed-in score walk. Without it the original Detox and nutrition walk remains selected. The score walk compares two distinct synthetic members, checks both entry points, verifies saved food, marker and habit activity, and compares every displayed factor to the signed-in server response. A paid account without an assessment must show no inferred contributions.

No new migration, score calculation, release or production change.
