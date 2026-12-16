# Owner billing report · December 15, 2026

**Review only.** The candidate adds **Reports → Executive Pulse → Owner billing report**. The reports use existing records and introduce no payment action. Hosted TEST and genuine owner acceptance remain outstanding.

## Reading the reports

- **Members by plan** opens a separate, current roster. Each active, paused or pending membership appears once under its program and linked plan. Enrollment payment and subscription states appear independently. A missing subscription does not establish nonpayment. Closing this list clears names. The date filter and CSV operate only on the ledger.
- **Run report** accepts an inclusive UTC range of 1–366 days. The tax preparation summary reports gross in, refunds, voids or reversals and net separately by currency. Income category, purchased plan, lead source, online versus manual and daily breakdowns explain the same period total. Adding the different breakdowns together would double count activity.
- **Transaction ledger** retains individual charges, refunds and voids on their event dates, including refunds of earlier charges. Failed reversals and entries under review stay visible with zero net. A void cancels a charge. Refunds represent returned funds.
- **Export ledger CSV** requests a fresh report with a server-side export check. The file gives each event in integer cents with UTC time, event, status, recorded amount, signed net, category, purchased plan and lead source. The file excludes names, payment identifiers, references and free-form notes. It quotes spreadsheet formulas as text.

## Coverage and limitations

The summary includes successful online events and recorded manual receipts, refunds and reversals. It excludes designated test entries, mirrored processor receipts, waivers, adjustments and separately tracked external schedules. A withdrawn manual entry remains visible at zero net on its receipt date. An external reversal missing from the ledger or unmarked test activity could still affect reported totals. Reconcile the ledger before recognizing revenue.

- **Category** uses invoice, payment product or membership evidence. An unclassified item stays visible. This grouping does not infer a chart of accounts from invoice descriptions.
- **Purchased plan** uses the plan linked to the request or manual enrollment. A payment without a link stays unassigned. Coaching memberships have their own group.
- **Lead source** uses the recorded standard answer on the contact, never a free-text payment note. Missing values appear as Unrecorded. A later correction to a contact’s answer can affect the grouping of earlier activity.
- **Distinct clients** counts people represented by successful or recorded entries within each group. One person can appear in several groups. The separate roster counts current memberships.
- **Daily totals** keep online and manual books separate. Settlement reconciliation needs authoritative batch membership, close times and results.
- **Revenue by advocate** needs a verified connection from the payment to an advocate, preserved across reversals. Event and assessment referrals alone cannot establish payment credit.
- **Tax preparation** covers gross, refunds, voids and net with the transaction history behind those figures. Calculating tax liability would require separately recorded taxes and jurisdiction.

## Controls and validation

Public read functions run with invoker privileges. Their private, fixed-search-path helpers check authenticated active owner status, all-contact scope, CRM read, Analytics read, Finance read and Finance management. The ledger rejects incomplete contact scope. A CSV also requires `people.export`. The named roster checks contact access and returns only display names, program, plan and recorded statuses. No new direct table permissions, browser storage or write paths were added. Session reset and permission changes invalidate pending responses. Date changes clear previous results.

Local checks on the review branch from `7404378` included the following.

- `npm run test:payments:database -- tests/backend/owner-billing-report.test.cjs` exercised the migration and seven cases against disposable PostgreSQL 17.12. No external payment request occurred. The historical manual receipt fixture temporarily suspends one write hold within a rolled-back local transaction and restores it before the report runs.
- `node --test tests/reports-review.cjs tests/post-logout-module-guards.cjs tests/release-338-assets.cjs` exercised 19 cases including owner and nonowner screens, late responses, changed permissions, CSV safety and locked build assembly with fixture inputs.
- Local Chromium exercised the isolated report panel, member list, ledger, CSV download and session reset at 1366, 390 and 320 pixels with synthetic data. The downloaded CSV retained separate reversal entries and excluded member names.

The forward migration `20261215130500_owner_billing_report.sql` has only run in disposable local PostgreSQL. Before a separately authorized release, reconcile the target schema, verify access denials with independent role accounts, compare each currency and date range to approved TEST fixtures, and verify an owner can use Reports. No merge, hosted migration or deployment occurred.
