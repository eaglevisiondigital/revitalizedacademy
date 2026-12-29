# Dec 28 founder items | Draft #470

[Hosted TEST preview](https://deploy-preview-470--revitalizedacademy.netlify.app/) · [Browser run](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/52442995748) · [Receipts and individual results](evidence/run.json)

The browser verified the preview commit `5b705113f652dbad41772f2804cf0e523d3eec84`, staging project `ferlxtisjxdvkjkgkqiy` and synthetic payments. The application and SQL match the graded commit `aa5c5699`. Two separate browser contexts signed in with confirmed synthetic identities and signed out. The run took place on Dec 28 at 9:42 pm Chicago time. Its overall result is red because the previous week did not load.

## Missed weekly check-in | FAIL on shared TEST

The synthetic member had no Dec 21 to 27 check-in. The current form for Dec 28 to Jan 3 opened with status `not_started`. The [only two choices](evidence/01-week-toggle.png) were This week and Last week. Selecting Last week called `get_my_previous_weekly_progress_checkin` and returned HTTP 404, `PGRST202`, request `01a2bfe4-a53c-7302-bdc5-f273ee5997d1`. [The error appeared on the selected week](evidence/02-last-week-unavailable.png). The current form still opened. There were zero submission requests. The coach saw only the existing Nov 30, Dec 7 and Dec 14 records. See the [member log](evidence/member.json) and [coach log](evidence/coach.json).

The Supabase installation request did not complete. An independent [migration ledger read](evidence/ledger.json) found neither version `20261228201116` nor a migration named `previous_weekly_checkin`. Both prior weekly migrations were present. No ledger row was inserted manually. The pending [migration](../../../supabase/environment-migrations/member-app/20261228201116_previous_weekly_checkin.sql) has SHA-256 `1827e173f46b18cc9d6f1c8c1a977cf89a367e181f0e2500ac11ff7dfb24f749`.

To finish on shared TEST, check the ledger again before installing this one migration. Verify the recorded version and name, then repeat the signed-in submission and reload. Confirm the same entry appears in member history and coach review under the prior Monday, that the current week remains open, and that dates two weeks back are rejected. Keep the draft unmerged and member release held.

### What passed in isolation

[All 11 PostgreSQL checks](evidence/db-final.txt) passed on the disposable local cluster. The server calculates the previous Monday by member time zone. It rejects stale dates and dates outside that week, protects existing answers and handles retries. The late entry keeps its actual submission time. Its linked readings use noon on the prior Sunday in the member time zone so the readings appear in that week. Member and coach checks confirmed the previous dates, answers, history and one review task. These checks cannot establish a shared TEST save.

## P.A.T.H.S. removal | PASS on the signed-in surfaces tested

- [Member Roadmap](evidence/roadmap.png) loaded with HTTP 200. This account had no released report or visible journey. [Member Today](evidence/member-mission.png) displayed the existing 40-day mission. All four milestones were opened, including 16 saved habits.
- The assigned coach opened the [three-week coaching review](evidence/07-coach-history.png) and [portal mission](evidence/coach-mission.png). All 20 stored mission fields were checked. Neither the member surfaces nor the visible coach portal contained the retired heading or group of steps.
- Separate in-memory checks on the signed-in pages passed a marked six-row legacy example through the hosted member renderer and the portal copy filter. The heading and six rows disappeared. The tracker, unrelated text and independent step stayed. A card containing only the retired section returned empty. The input hash stayed identical. See `memberLegacyFixture` and `portalLegacyFixture` in the [run results](evidence/run.json).
- The [before](evidence/before.json) and [after](evidence/after.json) snapshots compare SHA-256 of sorted-key JSON from the same authenticated member and assigned coach. All seven results matched, including three saved check-ins, two habit records, one contact journey and the mission. The runner separately checked the full check-in rows in browser order. No report, approval or release was written.

The legacy example was synthetic and loaded in memory. There was no live old report on this account. The synthetic owner lacked an active private Founder case grant. The restricted version editor and both plan views were checked with [a held local fixture](../../../tests/founder-queue.cjs). The original plan stayed in the editor, the interactive and plain-text views omitted the regimen, and all 40 days remained. No private Founder case was opened on shared TEST.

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

### Verification scope

The [hosted runner at the tested revision](https://github.com/eaglevisiondigital/revitalizedacademy/tree/5b705113f652dbad41772f2804cf0e523d3eec84/tests/dec28) checked the preview receipt before and after each role. The temporary job was limited to this draft and used one-use synthetic sign-ins. No sign-in material is included here.

The [regression gate](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/52440222810) passed. The focused run passed 103 tests across member Roadmap, Today, weekly check-in, coach review, Founder queue, reports and preview configuration. A separate optional logout test still flags the pre-existing `portal.js` cache version mismatch on base `a102882`. This draft leaves that unrelated script and its cache key unchanged.
