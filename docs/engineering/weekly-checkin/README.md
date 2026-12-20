# RVA weekly check-in

**December 17, 2026** · [PR #393](https://github.com/eaglevisiondigital/revitalizedacademy/pull/393) · [Member preview](https://deploy-preview-393--revitalizedacademy.netlify.app/member/progress/) · [Coach preview](https://deploy-preview-393--revitalizedacademy.netlify.app/portal/) · [Pinned build](https://6b23e7be4dfea0c47a47fd9f--revitalizedacademy.netlify.app/)

## Production release

David Fowler approved production on December 17, 2026 at 20:56 CST. This supersedes the earlier TEST-only, draft and do-not-merge instructions. Release #393 first. Verify the published site while signed in before merging #395.

The two files match the recorded TEST statements byte for byte. Use the following versions in order. Apply each once, checking both name and SQL against the target ledger.

| Order | Migration | SHA-256 of SQL |
| --- | --- | --- |
| 1 | [20261217134100_rva_weekly_checkin.sql](../../../supabase/environment-migrations/member-app/20261217134100_rva_weekly_checkin.sql) | `312d5da846d536b3b4e95e8113fa80bd97aba930106ab736bc39aee9f00590a8` |
| 2 | [20261217134233_protect_weekly_answers.sql](../../../supabase/environment-migrations/member-app/20261217134233_protect_weekly_answers.sql) | `febca95a1293ae3bc3c3841c253c46c6ec0be3591e7ed51ca8aaeaecca703d7c` |

The first installs the 20-field template and the member submission functions. The second uses the new template metadata to protect submitted answers. Supabase identifies the TEST branch as `ferlxtisjxdvkjkgkqiy`. The production preflight on `voalfpxiyznnqfcqcymd` found 348 migration rows through `20261216114009` and no matches for any of the seven candidate versions.

### Superseded references

- `20251124000000` predates the first production entry (`20260923183431`). There is no corresponding PR file or TEST record.
- `20261216100000` falls between production entries `20261216022302` and `20261216113917`. It also lacks a PR file or TEST record. The origin of both references is unverified.
- `20261217000000_add_weekly_checkin_metrics.sql` does not exist at the reviewed head `132ef5f`. The weekly migration above includes the closing metrics.
- `20261217133643` and `20261217134150` were the respective filename prefixes at `132ef5f`. The files were renamed to match the TEST versions above without changing their SQL. Do not apply the old names separately.

## Historical TEST acceptance

The signed-in walk used Chromium on `http://127.0.0.1:4199`, built from [5292f77](https://github.com/eaglevisiondigital/revitalizedacademy/commit/5292f77669778c79e1d6838170e08aada1bf924c) with live TEST Supabase `ferlxtisjxdvkjkgkqiy`. The member and assigned coach had separate authenticated browser sessions. All health answers are synthetic. The same submission ID links the member receipt, SQL readback, reload and coach review.

**Submission** `3e163e54-7902-46e8-8766-0e29b19101d6` · Week of December 14–20, 2026 · America/Chicago

| Acceptance item | Status | Evidence |
| --- | --- | --- |
| Member opens the replacement, answers the 12 exact questions and closing metrics, then submits. The coach can see the saved answers. | **Done** in TEST | [Form](01-completed-form.png) · [Submit and receipt](submission.json) · [Stored row](stored.json) · [Coach review](07-coach-review.png) |
| Q10 retains a dated series across weeks. | **Done** in TEST | [Graph and table](04-history.png) show 5/10 on Nov 30, 7/10 on Dec 7 and 9/10 on Dec 14. The first two are seeded TEST history. The last came from the member submission. |
| Cognitive clarity and Stress appear alongside Energy in Metrics. | **Done** in TEST | Energy 8/10, Cognitive clarity 7/10 and Stress 3/10 on [mobile](03-metrics-mobile.png) and [desktop](06-metrics-desktop.png) after reload. |
| The previous form no longer presents. | **Done** in the signed-in TEST preview | [Rendered fields](opened.json) matched the bundle in order. Overview and Metrics shared one form. No legacy prompts or old form appeared. [Reload](reload.json) showed the [receipt](02-submitted.png) with zero weekly forms. |
| Production baseline captured before approval. | **Done** | [Read-only template check](environments.json) shows 14 original fields in production and 20 in TEST. [Deployment check](deployment.json) records the unchanged production deploy. |
| Repeat the walk on the hosted Netlify hostname. | **Unproven** | Netlify reported preview `6b23e7be4dfea0c47a47fd9f` ready for the tested commit. Cloud network access to both preview hostnames was blocked before page load. |

## Signed-in walk

All times below are UTC on December 17. The [filtered network record](network-submit.json) lists method, path, role, time and status without session material. The browser used the application's Supabase client to redeem TEST sign-in tokens for verified synthetic accounts. No sign-in emails were sent.

1. **14:17:26** · TEST verified the member session with HTTP 200. At 390 × 844, the member opened **Progress → Overview → Weekly check-in**. The weekly read returned HTTP 200 and `not_started`. The visible questions matched the 12 numbered lines of the supplied bundle character for character. The form contained 16 required inputs and four optional measurements.
2. **14:17:28** · The member filled all 20 inputs, switched to Metrics and back, then clicked **Submit weekly check-in** once. The [exact request and response](submission.json) show HTTP 200 and `submitted`. The [tall form capture](01-completed-form.png) includes the fixed mobile navigation over the sleep row. The submitted 7.5 hours are visible in Metrics and Coach review.
3. **14:17:29–31** · Progress refreshed and the browser reloaded the page. All 20 answers matched the receipt. The member opened Metrics, expanded the weekly card and inspected the Q10 graph and dated table, [measurements](05-measurements.png) and ratings. An independent [database read](stored.json) found one row for this contact, template and week, ten linked metric entries and one open weekly review task assigned to the coach.
4. **14:17:33–37** · TEST verified a separate Coach session with HTTP 200. The coach opened **Portal → member record → Manage Coaching → Weekly check-ins → Coach review**. The check-in read returned HTTP 200. The same ID, status, labels and 20 submitted values matched the [rendered review](review.json). The [full coach card](07-coach-review.png) was captured on a second read with a taller viewport. The submission remains available for review.
5. **Access check** · A [different signed-in TEST account](isolation.json) saw zero rows for this ID and received HTTP 403 from the weekly read function. An anonymous request received HTTP 401.

![RVA Coach review for the week of December 14](07-coach-review.png)

## Metric choices and coverage

Question 3 retains RVA’s 1–10 mood scale. Question 6 feeds Energy. The member entered 7.5 hours of Average Sleep, Cognitive clarity 7/10, Stress 3/10 and Bodyweight 165.25 lb. Optional measurements were waist 32.5, thigh 21, arm 12.25 and neck 14 inches. The member had no synced sleep for this week. Automated tests cover skipping manual sleep when a valid reading has synced for that member and week, including a sync arriving during entry. No physical wearable was used.

![Energy, Cognitive clarity, Stress and Sleep on Metrics](06-metrics-desktop.png)

![Question 10 series and weekly ratings](04-history.png)

## Implementation and verification

- [Progress](../../../member/progress/progress.js) and [coach review](../../../portal/portal-coaching.js) use the existing signed-in member and scoped coach paths. The [preview build](../../../scripts/staging/weekly-checkin/build.cjs) binds to TEST and excludes production functions and the legacy member form. Of 137 files compared between the loopback build and a local reproduction of the Netlify build, only the origin-specific runtime configuration differed. This comparison covers local artifacts. The hosted files could not be independently downloaded.
- TEST received [the weekly migration](../../../supabase/environment-migrations/member-app/20261217134100_rva_weekly_checkin.sql) and [the review guard](../../../supabase/environment-migrations/member-app/20261217134233_protect_weekly_answers.sql). TEST recorded versions `20261217134100` and `20261217134233` respectively. The migration archives prior field definitions, preserves previous answers and saves a submission and its metric entries in one transaction. Row-level security limits reads and direct writes. Reviewers can edit only the review fields.
- The full application suite passed 180/180. All 210 JavaScript files passed syntax checks.
- The focused run passed 59/59, including [member UI](../../../tests/member-weekly-checkin.cjs), [isolated database](../../../tests/weekly-checkin-db.cjs), [coach review](../../../tests/coaching-review.cjs) and [preview guards](../../../tests/weekly-checkin-preview.cjs). Tests cover validation, retry and concurrency, rollback, legacy records, smart sleep and access scope.
- PostgreSQL 17.12 passed 497/497 backend tests across 34 suites in UTC. An earlier America/Chicago run failed an unrelated CAD billing date assertion in [payments-v1.test.cjs](../../../tests/backend/payments-v1.test.cjs#L518). Billing code was unchanged.
- TEST lacks two intake and measurement helper functions. The existing member-scoped latest readings supplied all four measurements. Some unrelated portal content and staff requests returned access or availability errors in this static preview. All check-in reads, submission and coach review succeeded.
