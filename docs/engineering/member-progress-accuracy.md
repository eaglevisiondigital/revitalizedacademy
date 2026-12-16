# Member Progress and assessment checks · December 15, 2026

The original sweep used `7404378`. This draft has been rebased onto `68b03f3`. Review only. No hosted deployment, database change, customer login or email.

## Member Progress · NOT DONE in production

The deployed `/member/progress/progress.js?v=7` was missing from the repository. The original commit `752c41b`, now `3be72da`, recovers the public script unchanged. Its SHA-256 is `77675481783750d36668df8caa9eb3666e41850b2841923a5d34f68ea225debe`. The follow-up commit places the corrected script in the static allowlist without modifying the locked input.

| Case | Starting behavior | Candidate |
| --- | --- | --- |
| One daily check-in complete, one weekly check-in due and missing | The Progress query counted 1 of 1. | It counts 1 of 2. The weekly schedule starts on the assignment date and repeats every seven days, matching the [Habit Tracker rule](../../supabase/migrations/20261214173521_coaching_habit_library.sql). |
| A previous day's check-in was below target, then a coach lowered the target | The Progress reader compared against the new target. | The saved target for that earlier check-in controls the outcome. |
| Habit or meal completion of 199 out of 200 | The deployed renderer rounded to 100%. | The displayed whole percentage stops at 99% until all are complete. The meter keeps exact counts. 2 of 2 still displays 100%. |
| One valid completed day and a second unreadable total | The unreadable day disappeared and the summary said 100%. | The habit summary reports the history as unavailable. |
| The dated check-in read failed | Home could fall back to a different roster for its percentage. | Home requires the current day's read. A verified empty list and unavailable data have distinct messages. |

The read-only function definitions for `get_my_client_progress`, `client_surface_progress` and `client_surface_daily_habits` show that the 30-day Progress query used only daily habits. [The migration](../../supabase/environment-migrations/member-app/20261215131034_progress_scheduled_habits.sql) changes only its habit aggregate. It preserves the invoker's contact guard, caller permissions, date bounds and row-level security. A private helper checks access before returning a historical outcome. It grants no table read. The install aborts on reader drift. Other callers of the daily-only helper keep their current behavior. Custom schedules, Health Mission check-ins and dates prior to a frequency change cannot be reconstructed from these fields.

### Evidence and limits

- Four isolated UI checks reproduced failures before the fix and passed afterward. Chromium replayed the retrieved public renderer with synthetic habit and meal counts. It showed 100% for 199 of 200. The branch showed 99%, 50% for 1 of 2 and 100% for 2 of 2.
- A disposable PostgreSQL 17.12 database exercised the schema-only Progress function retrieved read-only, fixture tables, a daily-only fixture helper and synthetic authorization rules. Before the migration, the active day had 1 of 1. Afterward, it had 1 of 2. Earlier target changes, paused and future assignments, another account's check-in, anonymous access, drift rejection and direct private table access were checked. Production roles and data were never impersonated.
- The current published site has no authenticated proof of this candidate. The reported 100% screen and originating record were unavailable. These defects are independently reproducible. Their relationship to the original observation remains unproven.
- A completed Vitality Assessment and outstanding Health Score questions describe different things. The Roadmap query reads a workflow's recorded completion. The guided intake also checks eligibility, conditional fields, additional profile details and missing responses. This change does not alter either status or calculate scores.

### Repeat the checks

```sh
node --test tests/member-progress-accuracy.cjs tests/habit-library.cjs tests/member-profile-score.cjs tests/health-questions.cjs tests/release-338-assets.cjs tests/nmi-release-lock.cjs
node --test --test-name-pattern='Multiple goals' tests/vitality-resume.cjs
RVA_TEST_PGPORT=55439 node --test tests/member-progress-db.cjs
```

The database test creates and removes its own database on the local test cluster. With `RVA_PROGRESS_READER` set to the matching schema-only `pg_get_functiondef` file for `private.client_surface_progress(uuid,integer,date,text,boolean)`, it verifies the source digest and applies the full guarded migration. Without that input it exercises the exact aggregate and helper against the fixture. Both paths check rejection of a changed function.

Hosted acceptance requires an approved TEST build and the matching member-app schema with the habit library. With an authorized TEST member, complete only a daily habit on a day with a weekly habit due. Check that Home and Habit Tracker agree. In Progress, verify both scheduled items count for the day. Finish the weekly item, refresh and confirm that the daily counts change to 2 of 2. Compare the full reporting period separately. Verify that a later target edit preserves earlier results. Repeat with assigned and unassigned staff using ordinary scoped accounts.

## Assessment · UNPROVEN for the exact Q11 and popup

The public form and its adult and child scripts were retrieved by GET. Chromium opened the public start flow over a GET-only transport. Choosing Other for the referral source revealed a required text field. Changing the source hid and cleared it. No contact form or message was submitted.

For the protected questions, an isolated Chromium replay of the public scripts accepted text for adult goals, hydration symptoms and child goal notes. Two symptoms opened two inline detail cards. Three goals remained selected and the fourth was rejected inline. A synthetic saved-draft regression restored both Other notes, the goals and the symptom cards. The guided member form uses conditional follow-ups after a save. The adult water-source Other option has no dedicated text field. The questions in this free assessment have no displayed Q11 identifier. Both numbered Discovery 11 and Diagnostic 11 in the [enrolled questionnaire](../../member/intake/questions.js) already use written answers.

The tested controls did not open a “More than 1” popup. The exact question, pathway, trigger and intended popup contents still need confirmation. A redacted screen or the question text and expected action would identify them. Any subsequent change should preserve the applicable option limit, exclusive responses, saved-draft restoration, coach summary, independent contact capture and private answer handling.
