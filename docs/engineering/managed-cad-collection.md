# Canadian managed collection

## Scope and release gates

This is the managed payer page, Financial assignment form, command and scheduled worker. No installation, customer activation, historical migration or actual payment is included. The legacy editable subscription table cannot grant a mandate. No synthetic grants, completed events, or scheduled payment permissions ship in this change.

1. Independently confirm the production project, published site, exact reviewed branch, function bindings, checkout availability, signed webhook receiver, reconciliation, reporting, branded receipt sender and verified payer flow. Require the production CAD catalog and agreement requirements, including the deployed price matching helper. The verified Canadian currency flag must be true for every claim and resume. A pending schedule can be saved without that flag. Never set the flag based on setup results. Confirm the active membership maps to its signed rendered content and a claimed, confirmed client.
2. Install the separately reviewed branded receipt outbox with managed membership and renewal labels first. Keep managed collection disabled. Review and apply `scripts/billing/managed-cad-collection.sql` manually once on the confirmed target. It creates only private, restricted schedules, cycle invoices, permits, validation and command functions, and conflict and signed-event triggers. No data backfill runs.
3. Keep `RVA_MANAGED_COLLECTION_ENABLED` unset unless separately authorized. Even when enabled, a collection requires an independent, expiring permission for one schedule, exact cycle, action and CAD cents. The private permit table is empty by default. No staff role, service RPC or HTTP endpoint can grant a permit. A grant must expire within 15 minutes and cannot be reused. A missed due date cannot initiate multiple catch-up payments.
4. Before any rollout, perform hosted verification with an eligible signed membership, real payer consent, the production receipt path and a reviewed reversal procedure. Local simulations do not count as hosted proof. Keep all historical subscriptions off this path.

## Separate schedule setup

The SQL release is a one-time manual install on a target where the managed objects are absent. Stop if any already exist. Verify the locked CAD catalog, the restricted agreement price helper and the branded outbox first. This change neither applies the SQL nor sets an environment variable.

The optional `RVA_MANAGED_SETUP_ENABLED` switch defaults off. In a separately approved setup window, keep collection off. Setup takes precedence if both switches are enabled. Before closing the window, verify collection is disabled. Only the published production runtime and its pinned database can use setup. The payment service, verified user, assigned Financial permission and signed membership rules still apply. No gateway credentials or collection permit are required to save an eligible pending schedule. Setup alone permits assignment, payer review, pausing and cancellation. It never exposes a card form, records consent, starts a cycle or resumes collections.

Retry a lost assignment response using the original membership and agreement with the same Financial account. Only an unchanged pending assignment can return its original schedule. A changed payer, region, price, agreement, assigning user or state requires review. No record is reassigned. Both a cycle invoice and its permission must match the saved schedule amount. The first mandate, authorization and confirmed posting are separate collection steps.

To close the setup window, turn setup off and redeploy the reviewed build with collection still disabled. Preserve schedules and audit history. Verify that no attempts, permissions or invoices were created during setup. A live collection release needs a separate review.

## Payer and staff pages

The production function serves `/membership-payments/` and its script at `/membership-payments/portal.js`. Both routes are outside the site’s `/pay/*` checkout rewrite. They reply with private, no-store caching, no referrer, no indexing, and a content security policy restricting the secure card script and hosted fields. Only the existing static CSS and card loader under `/pay/` are reused. The page has no personal data until a confirmed session is verified by the protected route. The assigned payer can open the page directly to discover a single active or pending schedule or follow a direct review link with the schedule ID in the fragment. The fragment alone grants no access. Dates use UTC. Only a pending schedule with a current permission displays card entry. Review requires two separate approvals before proceeding. Removing either closes the payment fields. Cancel stops future payments after a confirmation and never reverses past payments.

Financial staff can open `/membership-payments/#assign` after signing in through the staff portal. Enter the membership and signed agreement identifiers from the same assigned contact. The server enforces access, agreement and price checks. A successful assignment returns the member review link. No link is automatically sent. Do not include contact information or session data in the link.

## Requests and outcomes

The same-origin endpoint is `POST /api/payments/managed/:action` with a current bearer session. A Financial staff member with contact access uses `assign` with membership and agreement IDs. A payer reads `summary` and explicitly submits `start` with the displayed plan code, cents, interval in months, transient payment token, payment consent and separate saved-method consent. The schedule stays pending until the first claim. The payer can cancel. Authorized Financial staff can pause or resume. An in-flight attempt must be reconciled before making changes. No card, raw provider data or vault reference belongs in the client response.

The only recurring amounts in CAD are $99 monthly with a three-month minimum, $267 each three months, $474 each six months and $828 each twelve months. A single managed invoice covers one cycle. Its internal, already-expired payment request and one installment use the ordinary ledger and signed receipt path. The reference is `managed-cad:<schedule UUID>:<cycle>` starting at 1. The managed cycle and request identify the invoice without issuing a second staff invoice or shareable payment link.

On a published production deployment, the worker checks at five-minute intervals. It locks a maximum of one authorized due cycle, rechecks eligibility and previous payment evidence, and consumes its claim before submitting. Renewals require the original vault and initial transaction. Only a matching successful Query, signed webhook and ledger posting permit the schedule to advance. The due date uses calendar months from the initial payment in UTC. The worker never issues an automatic retry.

After a verified renewal decline with a permitted reason, a separate Financial `retry` must identify the failed attempt and hold a new permission. It reuses the invoice and installment, once. An ambiguous outcome, a declined first payment, a failed retry, conflicting proof or a stale multi-cycle schedule requires review. Do not issue a replacement permit or transaction to clear ambiguity. Inspect the existing attempt, signed events and ledger. A successful API response alone cannot establish payment.

## Isolated checks

- `node scripts/staging/managed-setup/build.cjs` runs the server and HTTP suites with synthetic inputs. The branch preview contains a static results page and `/managed-setup-checks.json` with aggregate counts and the source commit. The post-build check compares the summary on the immutable preview with the local result and checks its commit against the PR. It has no production function directory. It does not prove a hosted mutation.
- The disposable database tests install with currency verification off. For all four plans they verify replay, cross-agreement refusal, amount constraints, no consent or charge, blocked collection and cancellation. They use a local eligibility substitute only after proving the unsigned path fails.

- `node --test tests/managed-cad.test.mjs tests/managed-cad-page.test.mjs` uses mocked HTTP only.
- `node scripts/test-payment-database.cjs tests/backend/managed-cad-collection.test.cjs` uses disposable PostgreSQL 17. An unsigned membership is rejected first. The positive tests substitute only the signed-eligibility result in the rolled-back fixture. They simulate verified events through the restricted database command and never sign an agreement or call a gateway. With the branded receipt migration present they also assert exactly one membership and one renewal notice across duplicate webhooks.
- `npm run test:payments` checks the existing routes.

The preview runs the server, HTTP and browser interaction checks in one process with network connections blocked. A failed, cancelled or skipped test prevents the summary from being generated.

The Netlify branch context and the test runner select the same fixed review directory. Only the three static files are permitted there. The verifier reads the immutable URL and requires the exact commit and counts. A local run without a deploy ID uses its own output directory.
