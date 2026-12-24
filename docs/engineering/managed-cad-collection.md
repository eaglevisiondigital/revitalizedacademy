# Canadian managed collection

## Scope and release gates

This is the managed command and scheduled worker. No installation, user interface, customer activation, historical migration or actual payment is included. The legacy editable subscription table cannot grant a mandate. No synthetic grants, completed events, or scheduled payment permissions ship in this change.

1. Independently confirm the production project, published site, exact reviewed branch, function bindings, checkout availability, signed webhook receiver, reconciliation, reporting, branded receipt sender and verified payer flow. Require the production CAD catalog and agreement requirements, including the deployed price matching helper. Confirm the active membership maps to its signed rendered content and a claimed, confirmed client.
2. Install the separately reviewed branded receipt outbox with managed membership and renewal labels first. Keep managed collection disabled. Review and apply `scripts/billing/managed-cad-collection.sql` manually once on the confirmed target. It creates only private, restricted schedules, cycle invoices, permits, validation and command functions, and conflict and signed-event triggers. No data backfill runs.
3. Keep `RVA_MANAGED_COLLECTION_ENABLED` unset unless separately authorized. Even when enabled, a collection requires an independent, expiring permission for one schedule, exact cycle, action and CAD cents. The private permit table is empty by default. No staff role, service RPC or HTTP endpoint can grant a permit. A grant must expire within 15 minutes and cannot be reused. A missed due date cannot initiate multiple catch-up payments.
4. Before any rollout, perform hosted verification with an eligible signed membership, real payer consent, the production receipt path and a reviewed reversal procedure. Local simulations do not count as hosted proof. Keep all historical subscriptions off this path.

## Requests and outcomes

The same-origin endpoint is `POST /api/payments/managed/:action` with a current bearer session. A Financial staff member with contact access uses `assign` with membership and agreement IDs. A payer reads `summary` and explicitly submits `start` with the displayed plan code, cents, interval in months, transient payment token, payment consent and separate saved-method consent. The schedule stays pending until the first claim. The payer can cancel. Authorized Financial staff can pause or resume. An in-flight attempt must be reconciled before making changes. No card, raw provider data or vault reference belongs in the client response.

The only recurring amounts in CAD are $99 monthly with a three-month minimum, $267 each three months, $474 each six months and $828 each twelve months. A single managed invoice covers one cycle. Its internal, already-expired payment request and one installment use the ordinary ledger and signed receipt path. The reference is `managed-cad:<schedule UUID>:<cycle>` starting at 1. The managed cycle and request identify the invoice without issuing a second staff invoice or shareable payment link.

On a published production deployment, the worker checks at five-minute intervals. It locks a maximum of one authorized due cycle, rechecks eligibility and previous payment evidence, and consumes its claim before submitting. Renewals require the original vault and initial transaction. Only a matching successful Query, signed webhook and ledger posting permit the schedule to advance. The due date uses calendar months from the initial payment in UTC. The worker never issues an automatic retry.

After a verified renewal decline with a permitted reason, a separate Financial `retry` must identify the failed attempt and hold a new permission. It reuses the invoice and installment, once. An ambiguous outcome, a declined first payment, a failed retry, conflicting proof or a stale multi-cycle schedule requires review. Do not issue a replacement permit or transaction to clear ambiguity. Inspect the existing attempt, signed events and ledger. A successful API response alone cannot establish payment.

## Isolated checks

- `node --test tests/managed-cad.test.mjs` uses mocked HTTP only.
- `node scripts/test-payment-database.cjs tests/backend/managed-cad-collection.test.cjs` uses disposable PostgreSQL 17. An unsigned membership is rejected first. The positive tests substitute only the signed-eligibility result in the rolled-back fixture. They simulate verified events through the restricted database command and never sign an agreement or call a gateway. With the branded receipt migration present they also assert exactly one membership and one renewal notice across duplicate webhooks.
- `npm run test:payments` checks the existing routes.
