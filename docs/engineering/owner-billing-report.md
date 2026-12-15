# Owner billing report · December 15, 2026

**Review only.** The candidate adds **Reports → Executive Pulse → Owner billing report**. Select an inclusive UTC range of 1–366 days and choose **Run report**. The owner sees incoming amounts, refunds, voids and net ledger activity separately for each currency. The two online breakdowns explain the same total. Adding the breakdowns together would double count transactions.

## What the numbers mean

- The report uses successful online ledger entries on their individual event dates. A refund this month reduces this month’s net even if the original charge came earlier. A void cancels a charge. Only refunds are presented as returned funds. Failed reversals and entries under review are counted separately and contribute no money to the totals.
- Provisional totals exclude entries marked as test data. Other test activity or reversals performed outside the portal can still require reconciliation. Verify settlement before using any amount as revenue.
- Online channel follows the linked invoice, payment product or membership. Referral source comes from the payment request’s recorded category. An empty value stays **Unrecorded**. Other free text stays **Unclassified**. The report never guesses a source from the current client record.
- Manual receipts show payments and refunds still recorded, grouped by date received. This excludes mirrored processor activity, waivers, adjustments, withdrawn receipts and separately tracked external schedules. Manual totals stay separate from online activity.

## Missing evidence and data

| Report | Remaining work |
| --- | --- |
| Money in and out | Reconcile the provisional ledger with actual settlements, test activity and reversals. Costs, disbursements and fees require separate evidence. |
| Batch totals | Supply settlement batches with payment membership, close time, currency and results. Grouping by transaction date cannot establish a batch. |
| Tax summary | Capture the tax amount and jurisdiction on each sale and reversal. Price alone cannot establish either. |
| Revenue by source | Reconcile the online totals above and record verified categories on requests without one. |
| Revenue by advocate | Bind each billed event to an authoritative advocate attribution and carry it through reversals. Assessment and event referrals alone do not establish payment credit. |

## Controls and validation

The public read function runs with invoker privileges. Its private, fixed-search-path helper checks the authenticated active owner, all-contact scope, CRM read, Analytics read, Finance read and Finance management permissions. If a contact falls outside scope, the report rejects the whole request. The response contains aggregates and fixed labels only. No new direct table permissions, browser storage, exports or write paths were added. Session reset, changed dates and permission changes invalidate previous results.

Local checks on the review branch from `7404378` included the following.

- `npm run test:payments:database -- tests/backend/owner-billing-report.test.cjs` passed four tests against disposable PostgreSQL 17.12. No external payment request occurred. The historical receipt fixture temporarily suspends one write hold within a rolled-back local transaction, then restores it before the report runs.
- `node --test tests/reports-review.cjs tests/post-logout-module-guards.cjs tests/release-338-assets.cjs` passed 16 tests, including owner and nonowner screens, late responses, withdrawn permissions and locked build assembly with fixture inputs.
- `npm run test:payments` passed 46 checks. Local Chromium exercised the isolated report panel and session reset at 1366, 390 and 320 pixels with synthetic data.

The forward migration `20261215130500_owner_billing_report.sql` has only run in disposable local PostgreSQL. Hosted TEST and genuine owner acceptance remain unproven. Before a separately authorized release, reconcile the target schema, verify access denials with independent role accounts, compare individual currencies and reporting windows to approved TEST fixtures, and verify an owner can use Reports. No merge, hosted migration or deployment occurred.
