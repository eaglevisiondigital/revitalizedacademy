# Managed renewal rehearsal for TEST preview #350

Collection is disabled in this build. The server has no approved cycle. Request bodies, URLs, environment variables and scheduler events cannot enable it. Initial checkout and invoice handling use their existing paths.

## Run offline

Run `node --test tests/billing-renewal.cjs` with the repository dependencies installed. The tests prohibit global fetch and supply fake TEST bindings, synthetic account reports, a local claim response and fictitious stored references. They exercise the actual HTTP handlers for `run-due`, `staff-charge-due` and `staff-retry` and the scheduled collector. Each stops at the outbound boundary. A simulated ambiguous response records review. Separate offline scenarios exercise a simulated decline and matching or mismatched verification.

For the database test set `RVA_TEST_POSTGRES_BIN` to the directory containing PostgreSQL 17 executables with pgvector installed. Run `node --test tests/billing-renewal-db.cjs`. It creates a disposable cluster with a private Unix socket and no TCP listener. It restores the audited repository payment fixtures, models the preview installation guards and uses the real subscription and outcome commands. The tests cover missing evidence, wrong prices, access denial, due selection, duplicate pickup, the first decline and one authorized retry. No hosted project is contacted.

## Scope and evidence

The TEST collector checks the isolated preview, TEST account and commissioned processor profiles before the claim. The worker requires the existing private authorization and an empty request body. Staff authorization requires the existing confirmed session and the database enforces contact scope and financial privileges.

The proposed service-only claim function locks the exact schedule and checks the original saved reference, transaction, signed event, ledger and consent. A worker or staff due claim requires zero attempts in the cycle. A retry requires the exact prior failed attempt and no other attempt in that cycle. The ordinary billing command still owns pricing, eligibility, plan changes and locking. A mismatched result rolls the claim back. The provider receives only the stored reference and initial transaction for the approved amount. A new sale requires its own matching Query. An uncertain outcome stops collection for review. Never resubmit to recover a missing response.

The hourly Netlify entry belongs only to the billing preview functions directory. Netlify runs schedules automatically on published deployments. The TEST entry rejects all published deployments, so the schedule declaration cannot establish automatic execution on an unpublished preview. A separately approved TEST scheduler would need an isolated authenticated invocation and independent timing evidence.

Before hosted use, review and install the database guard on the isolated TEST branch only and obtain approval for one exact action, subscription, original attempt, cycle, CAD amount, expiration and any prior decline. No such approval is encoded here. Confirmation requires one matched provider event, one original and posting, a paid cycle invoice, verified next due date, and independent receipt evidence. A private receipt capture cannot prove inbox delivery. Never include private references or authorization material in reports.
