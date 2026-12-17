# Founder review proof · 17 December 2026

**Done in an isolated local preview.** Playwright 1.62.1 drove Chromium 156.0.8078.79 against a loopback-only HTTP server with two distinct synthetic Founder sessions. Justyn used a 1360 × 1024 viewport and Elle used a 390 × 844 viewport. Each reviewed a single saved revision and could approve or hold it. The October 14 Founder decisions, “Coach review and approval workflow”, item 6, authorize either Founder.

**Unproven on the hosted portal.** This exercise used temporary test grants and disposable PostgreSQL via PGlite 0.6.3. It establishes no access for real accounts and does not deploy a portal, sign-in method, live grant store, review endpoint or issuance worker. The preview uses the checked-in fictional B2.1 cognitive arithmetic case and existing example copy. Those values cannot be applied to David or used as V4 calibration. No real member input, real sign-in, hosted data, mail, release or publication was involved.

## Observed results

| Action | Approval prerequisite | Issued member result |
| --- | --- | --- |
| Open with no decision | Locked | Empty |
| Elle holds | Locked | Empty |
| Justyn submits a stale approval | Rejected, remains locked | Empty |
| Justyn reopens and approves, then reloads | Met | Empty |
| Justyn holds | Locked | Empty |
| Elle reopens and approves | Met | Empty |
| Elle holds | Locked | Empty |

The browser verified all 13 exact score values and each score’s four source hashes. It checked the summary, stage, strengths, priorities, 12 Driver interpretations, 12 explanations, every next step, both plan phases and all four reviews. Server-rendered pages use private no-store responses. Work ended on hold and the disposable database closed.

The server bound each decision to the verified actor, grant, report, revision, document hash, input digest, calibration digest, timestamp and prior sequence. The test read back five ordered events and checked that approval metadata matched the latest decision. The independent server guard `hasCurrentFounderApproval` locked the report and latest revision, then checked the contact, workflow, revision, document, plan, source, calibration, current approval event, approval time and named approver’s current grant. It rejected eight mismatched targets, a stale earlier approval after reapproval, a revoked, expired or read-only approver grant, changed approval time, a missing approval and a newer draft version. The negative database tests used rolled-back changes to synthetic fixtures. No browser flag authorized this check.

The December 15 migration’s actual `private.client_roadmap_issued_results` function returned SQL null throughout. The preview only checked whether the Founder prerequisite had been met. It never tried to issue a report.

Anonymous, member and unrelated staff access failed. Denials also covered foreign report IDs, changed revision or digest, cross-session and cross-origin requests, actor override, release requests, stale views, read-only grants, revocation and expiry. Database checks denied direct authenticated access to the four private tables and rejected changed document, plan or calibration bytes. Four separate decision tests passed, including changed permissions during a read and missing or substituted writes.

## Reproduce from PR #392’s branch

Run with Node 24.22.3 and the versions above. Place Playwright and `@electric-sql/pglite` on `NODE_PATH`. The optional `RVA_V4_SCREENSHOTS` points to a private evidence directory. No hosted credentials are required.

```sh
node --test tests/v4-founder-review.cjs
node tests/founder-v4-preview.cjs
```

Review logic is in `scripts/backend/v4-founder-review.cjs`. The test route and database live only under `tests/`. They use the Roadmap section of `supabase/migrations/20261215015537_restore_hhl_registrants_and_roadmap_results.sql` and `tests/fixtures/v4-cited-draft.cjs`. No production or TEST schema was changed.

## Synthetic screenshots

[Entire report](report.png) · [Desktop approval](justyn-approve.png) · [Desktop hold](justyn-hold.png) · [Mobile approval](elle-approve.png) · [Mobile hold](elle-hold.png)

The separate desktop and mobile approvals concern the same revision. The final mobile hold locked it again. These pictures contain no session credentials or real report data. Exact figures come from the pre-existing fictional B2.1 case.
