# Foundations payment periods

The restored December scheduler added one month to the first billing anchor even when a request covered three, six or twelve months. The older summary also omitted the billing interval. This creates a risk of an early renewal or a blocked checkout on installations using that code. The current hosted implementation has not been verified.

The proposed `scripts/billing/foundations-renewals.sql` uses the period on the payment request for each calendar renewal and for the payer's summary. It keeps the historical first-payment prepayment election, the UTC anchor, failed-payment and hold behavior, and all previously issued dates. It is a review artifact for the interval-aware schema. Only the reviewed legacy scheduler and recognized summaries are supported. If the installed scheduler differs, reconcile its actual behavior and dates before release. Audit outstanding due dates separately before enabling automatic collections.

## PostgreSQL 17 evidence

The integrated test requires the separate [dual-market checkout](foundations-markets.md) change in the same working tree. The billing scripts are forward review artifacts. They have not run against a hosted system.

```text
node scripts/test-payment-database.cjs tests/backend/foundations-renewals.test.cjs
Restored the audited schema and 63 migrations on isolated PostgreSQL 17 (pgvector 0.8.0)
CAD and USD × monthly_99, 3_month, 6_month, annual
tests 9   pass 9   fail 0   skipped 0
```

Each of eight cases uses a synthetic local account, staff plan selection, a fixture agreement copy and an authenticated signature through the signing RPC. The test rejects early checkout, requires the signature before link issuance and proves no paid access until payment. A simulated first outcome is replayed and must produce one ledger row. The member gains full access. The next due date must match the first period, and the following one must match twice that period after a simulated renewal. The test uses the repository's request issuer and triggers, with a local catalog, a narrow route constraint and a stand-in for the missing hosted agreement mapping helper. All writes roll back. No hosted charge, email or account is involved.
