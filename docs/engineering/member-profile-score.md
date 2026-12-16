# Member profile and starting score · Items 18, 25, 26 and 27

## Member paths

- On **Member Home → Complete your profile**, save a measurement. The next unanswered step takes its place. Expand the remaining details to choose another step. The editor and coaching plan stay in this card.
- Open **Continue to Basic Info**. The enrolled profile skips the prospect questionnaire and hides answered fields during normal completion. Review linked answers under **answers from your Vitality Roadmap**. Choose **Edit saved answers** for earlier profile responses.
- When **Health Score** has no current or starting score, the available action depends on the member's records. Start or resume the assessment, jump to an unrecorded measurement, or message the coach while awaiting a result. Completing a measurement alone does not generate a score.
- A current score stays in the main display. The starting score and its source remain visible alongside it. Without a current score, the main display shows the starting score, including zero.

## Staff path

Open **People → client record → Starting score**. A permitted coach can assign a number from 0 through 100 with up to two decimal places. The record and Member Home both identify a coach assignment. A released Roadmap score takes priority at the next read and makes the assignment form read-only. The database retains the assignment history and rejects stale revisions and changes once a Roadmap score exists.

## Data and deployment

The [migration](../../supabase/environment-migrations/member-profile/20261214173540_member_profile_starting_score.sql) extends the deployed profile and Roadmap services. Check for the existing MK4 profile contract (`private.mk4_intake`, `private.mk4_profiles`), assessment and permission helpers, and the approved result reader `private.client_roadmap_issued_results(uuid,uuid,uuid)` before a separately authorized release. Some earlier checkouts lack these services. The optional dashboard intake module supplies measurements where available. Workspaces with only the MK4 editor store height and weight in its existing fields.

- Member access, staff visibility, validation and revisions follow the existing intake contract. A coach needs an active assignment, private health access, coaching management and health progress management to assign a score. The history table has row-level security enabled and no direct client grants.
- A verified adult self-assessment can carry over matching responses. Examples include symptoms, reported bowel frequency, supplement details and a complete set of three to five health priorities. A single 90-day goal only completes the corresponding dashboard goal step. Earlier prospect responses are preserved.
- Starting scores come from the approved, released result for the same contact and completed workflow with a sent report. No formula is inferred from a draft, completion percentage or raw assessment answers. A completed questionnaire awaiting release can have a temporary coach assignment. Starting scores leave the current wellness score and report unchanged.

## Local checks

- `node --test tests/member-profile-score.cjs` exercises profile progression, score guidance, linked responses, source precedence and clearing the selected record.
- `node tests/member-profile-score-db.cjs` uses `@electric-sql/pglite@0.6.3` on `NODE_PATH`. It runs the migration against a disposable database with local substitutes for external profile and issuance dependencies. It covers access boundaries, stale writes, input validation, completion without prospect questions and automatic replacement. Hosted acceptance uses separate signed-in accounts.
