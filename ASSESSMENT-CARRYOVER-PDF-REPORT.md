# RVA-PILOT-ASSESSMENT-1

Local investigation of Justyn Oliver’s December 30 report. Base `ba322411427b4b00ae1caf3fc9cf1dccff8ecec8`, branch `codex/rva-assessment-carryover-pdf`. All examples use synthetic data.

**Result.** I reproduced and fixed two defects in the MK4 coach review at `/member/intake/?coach`. The review can now fill missing matches from a linked Roadmap and print the entire assessment. The checkout has a read-only coach review, a member editor and a coaching-plan upload. I could not identify a separate coach data-entry form or full-assessment PDF generator corresponding to the report. The original client, PDF and exact route were unavailable. These findings apply to the code path tested here.

## 1. Roadmap carryover

### Storage and read path

1. In [js/vitality-resume.js](js/vitality-resume.js), `capture()` collects controls by field name, including checked state, values and pathway. `flush()` saves the versioned snapshot before finalization. [The resume handler](supabase/functions/vitality-resume/handler.ts) validates the save, dispatches the final form and calls `finish_final` after successful delivery.
2. [private.vitality_resume_command](supabase/migrations/20261008192530_vitality_start_delivery_reliability.sql#L147) saves the snapshot in `private.vitality_assessment_drafts`. Lines 156–164 retain the snapshot and mark the draft and associated `public.workflow_records` row completed.
3. In [member/intake/intake.js](member/intake/intake.js), `start()` gets accessible clients and `show()` calls `rpc('read',target)` through `review_member_profile`. [private.review_member_profile](supabase/environment-migrations/member-profile/20261214173540_member_profile_starting_score.sql#L78) checks staff scope and active membership, delegates to `private.mk4_intake`, checks the source against the contact, completed workflow and user, and augments `carried` with qualifying supplements and priorities. Ordinary member reads remove raw Roadmap fields. [Guided member reads](supabase/environment-migrations/member-profile/20261214201050_member_health_questions.sql#L258) can include in-progress history and are a separate contract.

### Break and fix

At the base, `show()` returned directly to `review()` for coaches. That function looked only at `record.answers` and `record.carried` when populating MK4 questions. It showed `record.roadmap` separately. An answer present only there appeared beside **Unanswered** in the corresponding diagnostic section. Only guided `editor()` called [RVAHealthGuide.matches](member/intake/health-guide.js). The existing SQL wrapper already supplies some matches, so the reproduction deliberately tests an incomplete `carried` projection.

The coach now uses the same matcher on the selected client's linked response before rendering. The ordinary editor also uses it when a linked Roadmap is supplied. Existing persisted and carried keys win. The matcher rejects malformed single answers, blanks and declines. It retains the established mappings for symptoms (health3), supported bowel frequencies (health93), affirmative supplement details (health67), and three to five priorities (discovery10). A single 90-day goal stays separate. No inference from similar questions, new scoring, additional fetch, or write on review. Editor saves keep the original revision and source.

**Limit.** The deployed definition of `private.mk4_intake` is absent. [The local substitute](tests/member-profile-score-db.cjs#L52) rejects targeted reads. I could not verify the real source lookup, recreate a missing link, or confirm a coach edit/save workflow. If the server omits both the link or matching fields and the carried answer, the browser still cannot reconstruct that response. No new coach write permissions were introduced.

## 2. Assessment PDF

At the base, `review()` created closed HTML details groups with summary headings and definition lists. The browser printed only the headings of closed groups. [intake.css](member/intake/intake.css) had no print rules to address this. Opening the groups on screen revealed the missing content. I reproduced omissions in Chromium. I did not reproduce a separate character encoding defect.

The new **Print assessment / Save as PDF** action invokes native printing. Both the button and browser print use the same review DOM. The print events temporarily open closed disclosures and restore their previous state. Print styling keeps the selected client label, hides navigation, the client picker and plan controls, and allows long answers to wrap and paginate. [The intake page](member/intake/index.html) references refreshed asset versions.

`plan()` transfers a separately uploaded coaching plan. [netlify/lib/roadmap-processing.cjs](netlify/lib/roadmap-processing.cjs) accepts an optional renderer for a different Roadmap document. Neither generates this MK4 review. I left both paths unchanged.

## Local verification

Before application edits, both offline browser cases failed. The diagnostic symptoms row read **Unanswered** despite a supplied linked value. With only Earlier responses open, 442 heading, prompt or value entries were absent from extracted PDF text. After the fix both cases passed. The strengthened check walks all 450 review entries in order, including duplicates, zero, accented and multiline text, and a long answer. It checks restored disclosure state, the print button and switching to a second client.

Run `node tests/assessment-carryover-pdf.cjs` with Playwright on NODE_PATH, Chromium installed (or CHROMIUM_PATH set), and Poppler pdftotext available. The browser runs offline with intercepted HTML and an in-memory SDK. No PDF is retained.

| Check | Local result |
| --- | --- |
| Offline Chromium coach and PDF regressions | 0/2 before, 2/2 after |
| `node tests/member-intake-versions.cjs` | 7/7 including two new cases for revision-safe saves, missing links and malformed answers |
| `node tests/health-questions.cjs` | 5/5 |
| `node tests/member-profile-score-db.cjs` | 1 fixture script passed with cached PGlite 0.6.4, including access denials, profile matches and guided saves |
| `npm test` pretest | 9 output tests, 7 source tests and 1 founder queue file passed |
| `npm test` main suite | 34/36 files passed on the first run, including assessment-person, vitality-resume, founder-enrollment and member-profile-score. Both remaining files passed on retry, 16/16 tests. |
| `npm run check:js` | 248 files passed with local subprocess support |
| `npm run test:backend` | 0 tests started. Missing offline RepDB prerequisites. |
| `git diff --check` | Passed |

The general backend runner calls `scripts/prepare-repdb.cjs` before opening a disposable database. Its pinned dataset and license were absent. To prevent a hosted fetch I temporarily placed an empty directory at the missing dataset path, which stopped preparation with EISDIR. This also interfered with the recursive payment file scan. I removed the temporary directories. The sandbox denied synchronous Node subprocesses used by syntax and release checks. After cleanup and with subprocess support, `node --test --test-isolation=none tests/nmi-release-lock.cjs tests/release-338-assets.cjs` passed. The main suite was not rerun in full a second time.

## Security and next step

No change to access checks, RLS, grants, migrations, public intake, or records. No hosted requests, remote database work, push, merge, deployment or founder contact for this assignment. The coach still uses the scoped profile RPC. The PDF contains private answers and the selected client's label, so it should be handled as a health record. Only the local browser print path was verified.

To confirm the exact founder workflow, obtain the matching application revision and route, the source for the deployed MK4 lookup, and a synthetic example of the original export. Compare the linked source and carried keys with that workflow before considering any change to permissions or stored records.
