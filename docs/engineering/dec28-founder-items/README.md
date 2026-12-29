# PR #470 | Dec 29 signed-in TEST results

| Acceptance item | Result | Finding |
| --- | --- | --- |
| Previous-week check-in | **PASS** | The missed week saved once. [TEST verification](dec29-marker/receipt.json) found the marker on the check-in, all ten progress entries and the submission activity. |
| P.A.T.H.S. removal | **PASS** | The member, coach and private Founder checks passed. The original six-row synthetic plan and its history stayed intact. |

[PR #470](https://github.com/eaglevisiondigital/revitalizedacademy/pull/470) remains a draft. The [hosted preview](https://deploy-preview-470--revitalizedacademy.netlify.app/) and the marker checks used synthetic accounts on RVA TEST `ferlxtisjxdvkjkgkqiy`. The only behavior change since `147fd370` is the database marker. No production change, merge or member release. The times below are UTC. The member's calendar used America/Chicago.

## Installation verified

The [before read](dec29/ledger-before.json) at 13:29 found 389 entries and no match by name or source version. The [source SQL](../../../supabase/environment-migrations/member-app/20261228201116_previous_weekly_checkin.sql) came from `aa5c5699`. Its SHA-256 was `1827e173f46b18cc9d6f1c8c1a977cf89a367e181f0e2500ac11ff7dfb24f749`.

Supabase applied the file under the name `previous_weekly_checkin`. It assigned ledger version **`20261229135358`**. The filename starts with `20261228201116`. The [after read](dec29/ledger-after.json) at 13:53 and [independent recheck](dec29/ledger-final.json) at 15:18 found exactly one matching migration. An unrelated calendar migration landed between the first two reads, accounting for the other entry in the new total of 391. Do not replay the SQL solely because the timestamps differ.

## 1. Missed weekly check-in

[Member requests and row checks](dec29/member.json) · [Coach verification](dec29/coach.json) · [Original inspection before the marker](dec29/stamp.json)

| Check | Observed result |
| --- | --- |
| Eligibility | Dec 21 to 27 was `not_started` with zero answers, no ID and no matching stored row. Dec 28 to Jan 3 was also open. Only [This week and Last week](dec29/01-week-toggle.png) were available. |
| Submission | The member opened [the missed week](dec29/01-missed-week.png), filled [20 answers](dec29/02-completed-week.png), switched weeks and returned without losing the draft. One click returned HTTP 200 and created one row. |
| Duplicate protection | An identical retry returned the same ID. A changed answer returned HTTP 409 with `23505`. Neither request changed any row. The [receipt after reload](dec29/05-last-week-after-reload.png) had no submit form. |
| Hard limit | A request for Dec 14, two Mondays back, returned HTTP 409 with `PT409`. Other weeks stayed unchanged and the current form remained open. |
| History | [Member history](dec29/06-weekly-ratings.png) showed one Dec 21 rating of 8/10. [Coach review](dec29/07-coach-review.png) showed the same ID, week and all 20 answers. |
| Backfill stamp | The [new TEST receipt](dec29-marker/receipt.json) shows `client_checkins.is_backfill = true` and `metadata.is_backfill = true` on every linked progress entry and the activity. |

### Explicit marker on RVA TEST

The [marker migration](../../../supabase/environment-migrations/member-app/20261229191001_weekly_checkin_backfill_marker.sql) sets the flag when the server submits a new or draft check-in. The two writers keep the existing `checkin_id` link. The [ledger before installation](dec29-marker/ledger-before.json) had 391 entries and no marker migration. The [after read](dec29-marker/ledger-after.json) and [final check](dec29-marker/ledger-final.json) had 392 entries and one `20261229192554_weekly_checkin_backfill_marker`. The source file starts with `20261229191001`. Its SHA-256 is `d192bd5021349465ece99a2eaf0cbeba27f4d8db0ffbe67f5d2a3d0071cac955`.

The original browser submission, `912eb5a9-ffe3-4d21-85a0-69b353993f13`, predates the marker. TEST permits only that synthetic member to use the weekly form. To leave the original receipt and the open current week intact, the [hosted SQL test](dec29-marker/hosted.sql) moved that receipt four weeks earlier inside a rollback-only transaction. It used the authenticated role with the original member and assigned coach identities. The member called the public submission functions with the original 20 synthetic answers. The coach read the resulting rows before rollback. These are database observations, separate from the earlier browser run.

| [Rows observed in the transaction](dec29-marker/receipt.json) | Missed week, Dec 21 to 27 | Current week, Dec 28 to Jan 3 |
| --- | --- | --- |
| Check-in | `482bd073-af36-482e-aeca-41f4a625c14e`, flag true | `27684b04-53a7-46fc-ab6e-1e59f7bab8ab`, flag false |
| Progress | 10 of 10 marked, all dated Dec 27 at noon Chicago time | 10 entries, no marker in metadata |
| Submission activity | One `weekly_checkin_submitted`, marked | One activity, no marker in metadata |
| Retry | Same receipt and links. Changed answers rejected with `23505`. | Same result. |

The transaction restored the original receipt and verified that neither test submission nor its links remained. Signed-in API checks [before](dec29-marker/signed-before.json) and [after](dec29-marker/signed-after.json) matched the [graded run](dec29/after.json) on all four original check-ins, comparing the original columns. The ten linked readings and activity also matched across both reads. Earlier check-ins retain a null flag for unknown history. Retrying the original submission left it unchanged. The member could not supply a flag in the answers (HTTP 400), change answers or go back two weeks (both HTTP 409). The current week stayed open. Both sessions signed out after each check.

[Local tests](dec29-marker/tests.txt) passed 13 database checks on PostgreSQL 17 and 32 member and coach checks. Coverage includes draft submission, review, retries and rollback.

## 2. P.A.T.H.S. removal

- The signed-in [member Roadmap](dec29/roadmap.png), [four Today milestones](dec29/member-mission.png), [coaching review](dec29/07-coach-review.png), visible portal and [20 coach mission fields](dec29/coach-mission.png) showed no retired regimen. The member had no issued report. A separate in-memory six-row example tested the signed-in member renderer and portal filter with unrelated text on both sides. [Browser results](dec29/run.json) include both input hashes and the retained text.
- The [private Founder check](dec29/founder.json) used a new, stored, synthetic proof case with release held. The source had the retired heading, six labelled rows and 40 days. The authorized owner opened the interactive and plain-text plans. Both contained zero retired rows and retained all 40 days and the surrounding control text. No replacement steps were added.
- Before and after reads matched for the original plan, full document, history, approval count and revision. The [final database check](dec29/case-check.json) confirmed a single original event, version 1, zero approvals, the original document hash and a held release. The temporary seat was expired and another owner sign-in confirmed the case was no longer accessible. The evidence excludes private plan text and screenshots.
- [Before](dec29/before.json) and [after](dec29/after.json) hashes matched for the original three check-ins, mission, habits, contact journey and Roadmap. The sole new weekly row increased the total from three to four.

### Run history

The [member and coach run](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/52549978348) verified preview `e871ed8`. Its first Founder attempt failed before reading a case because the test blocked the owner's own staff directory row. The [Founder-only rerun](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/52550433658) verified preview `779e818` and allowed only that owner's directory row. The private check passed. All sessions signed out. The [one-time browser scripts](https://github.com/eaglevisiondigital/revitalizedacademy/tree/779e81854801358552623a51fa1d79eafcbb922a/tests/dec28) are preserved at the tested revision. The temporary workflow was removed after the run.

The [Dec 28 records](evidence/) document the earlier missing endpoint and are superseded by these Dec 29 results.

### P.A.T.H.S. inventory

The exact screenshot heading was absent from the source and seeds on `a102882`. The V4 formatter built a related section from six labels supplied by rule `P16` and six lines of coaching text. The search covered dotted, plain and spaced spellings, generated rows and the group of Prayer, Affirmations, Training, Healthy foods, Supplements and Sleep. It did not establish which saved record produced the screenshot.

| Location | Change or reason for leaving it in place |
| --- | --- |
| V4 plan generator, `scripts/backend/v4_feedback.py` | Removed the rule reference, six inputs, heading and rows. The existing goal, tracker, 40 days and coach review stay. No replacement section. |
| Fictional examples, `scripts/backend/v4_lead_example.py` and `tests/synthetic_learning_run.py` | Removed the six example entries. Regression tests keep synthetic old rows to catch a recurrence. |
| V4 output and lead preview, `scripts/backend/v4_output.py` | Rejects the framework in authored plans, Driver recommendations and edited copy. Private questionnaire answers stay verbatim. |
| Member Roadmap, `member/roadmap/client-roadmap.js` | Hides affected report text, journey names and steps. An empty message disappears. The sent date and unrelated steps stay. |
| Journey link, `journey/journey107.js` | Filters the journey title, current step, step list, action label and note, and report message. The signed file link stays. Previously issued files were outside the source search. |
| Today, `member/app/health-mission.js` | Hides affected milestone targets and habits, including their accessible labels. Counts include only visible habits. |
| Founder review, `portal/v3-founder-review/saved-case.js` | Removes the old heading and hides the section in the interactive and plain-text plan views. The restricted editor and version history keep the original record for review. Member release remains held. |
| Inactive dashboard, `member/member110.js` | Displays a generic current step field and has no fixed regimen. The member entry page does not load this file. |
| Other dashboard habits, Habits, Progress, intake, workouts and nutrition | No built-in framework found. Independent habits, health questions, measurements and training content stay. |
| Vitality Advisor and the public assessment sample | No framework found. The Advisor on this branch shows saved questions with answer generation inactive. The public sample uses a fixed illustration. |
| `outreach.html` and `webinar.html` | The Prayer link and general list of health topics are unrelated to the six-step card. Both stay. |
| Separate [draft #424](https://github.com/eaglevisiondigital/revitalizedacademy/pull/424) | Its private TEST generator still requests the six entries in `v4-openai.cjs`, requires them in `v4-daily-plan.cjs` and displays them in `v4-founder-presentation.cjs`. Those files are absent from this branch. Remove that code before reusing the draft. |
