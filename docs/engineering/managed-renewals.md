# Managed CAD renewal and retry release

## Boundaries

This draft covers recurring collection for the four managed Canadian schedules. The amounts are CA$99 monthly, CA$267 each three months, CA$474 each six months and CA$828 each twelve months. Existing enrollment and coaching workers have separate authority. No customer data, permissions, outbound payment, mail, scheduled activation or historical backfill is included here.

## Release order

1. Review [the managed setup](managed-cad-collection.md), the independent CAD verification and the branded payment outbox first. A merchant setting alone cannot verify a credential. Require separate evidence of the published checkout, correct live binding, original, signed receiver, Query access, ledger, receipt delivery and reversal readiness.
2. Keep collection off. After separate release approval and before any new due cycle, apply the reviewed supplemental script `scripts/billing/managed-cad-renewals.sql` once after the base managed schema. It grants only the server role access to the renewal claim. It creates no scheduling permissions. The RPC calls the ordinary command and rechecks dates, consent timing, one invoice, attempt and installment in the same transaction.
3. Leave the existing collection switch and all new switches unset. The existing five-minute function registration is unchanged. Its due branch exits before claiming any work unless both `RVA_MANAGED_RENEWALS_ENABLED` and `RVA_MANAGED_RENEWAL_SCHEDULE_ENABLED` are explicitly true. The authenticated Financial retry route separately requires both `RVA_MANAGED_RENEWALS_ENABLED` and `RVA_MANAGED_RETRY_ENABLED`. Both paths still require the original collection switch, exact deployment, project, mode and merchant pins, verified CAD configuration and a single independent, unexpired permit. Never rely on the merchant pin as proof of account ownership.
4. Any subsequent activation needs independent authorization. The worker takes one eligible due schedule at most. A retry requires the assigned Financial user, the same invoice and installment and a separately approved failed attempt. No automatic retries. No caller controls the price or vault. A contradictory event, missed cycle, expired permit or ambiguous provider outcome requires reconciliation. Never issue another original or replace a permit to clear an ambiguous outcome.
5. To stop future dispatch, turn off the independent switches. Leave in-flight attempts, previous permits and webhook processing intact. Reconcile the original attempt before taking any further action.

## Verification

The static preview contains only an offline summary at `/renewals-proof.json` and an explanatory page. The post-build check compares the summary on the immutable preview with the local result and checks its commit against the PR. Both function directories are empty. The build uses a clean environment, synthetic credentials, injected transports and a socket guard. It cannot establish an actual charge or delivery.

Run `env -i PATH="$PATH" node scripts/staging/managed-renewals/preview.cjs` for the same isolated checks. Run `node scripts/test-payment-database.cjs tests/backend/managed-cad-collection.test.cjs` only on the disposable loopback PostgreSQL 17 test cluster. The suite exercises four plan intervals, missed dates, conflicting evidence, replay protection and paired ledger and receipt behavior. Signed eligibility and provider events are simulated. No actual agreement is signed.

The hosted checks exercise the server and the page handler with in-memory HTTP requests. Run the separate eight browser interaction checks with `node --test tests/managed-cad-page.test.mjs` in a local checkout with development dependencies. Both suites are required for review.

The hosted checks exercise the server and the page handler with in-memory HTTP requests. Run the separate eight browser interaction checks with `node --test tests/managed-cad-page.test.mjs` in a local checkout with development dependencies. Both suites are required for review.
