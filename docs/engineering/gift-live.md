# CAD gift checkout and redemption

This branch adds a member page at `/api/gifts/` and four same-origin POST routes. It includes two SQL candidates outside the automatic migration directory. Both the release and payment controls must allow the exact deployment. The default state is closed. There is no automatic install or live acceptance claim.

## What a member can do after release

* Buy a CA$10 to CA$1,000 card in one payment, in cents. Buyer and recipient must have distinct, verified, nonstaff, active Canadian member accounts with matching contact addresses and an eligible province. The existing Canadian rule excludes Québec. Changing the recipient or amount clears the consent checkbox.
* Use a personal code to pay a sent, unpaid, one-time CAD invoice in full. An unused balance remains on the same card. This route does not support enrollment, mixed tender, payment-method storage, renewals, or staff operations.
* The buyer receives a branded purchase receipt. The recipient receives a separate branded notice with the code and redemption address. Neither message is an authorization to charge again.

## Controls and accounting

The member routes get the user from Auth and send only server-selected fields to the restricted RPC. The database verifies account, email, contact, active access and country again. Requests use a maximum of 12 purchase steps or 12 redemption attempts per account in 15 minutes. A payment intent must have explicit consent. The unique checkout nonce, single pending order per buyer and five-minute same-recipient duplicate guard precede the provider call.

A dedicated custom one-time payment request owns each sale attempt. The original order uses a random UUID. The private code is derived from that ID with a separate server-only key. Only the digest and last four characters enter storage. Never log a code, payment token, raw provider payload or signing secret. The synchronous response can bind a transaction ID. It cannot issue credit.

Only signed gift sale events at `/api/payments/nmi-webhook` enter this path. The server checks live merchant and CAD processor configuration against a bounded, read-only XML report. It then requires an exact independent transaction report, including a successful settlement action for a completed sale. Posting, webhook matching, one cash ledger entry, one stored-value credit and both notice jobs commit together. Duplicate events may finish unclaimed messages. A send with no acknowledgment keeps its claim for manual reconciliation. A provider acceptance ID is not inbox proof.

Redemption locks the order and the recipient invoice. The stored-value debit, installment, request, invoice and reconciliation update atomically. The invoice projection includes the applied value without recording new cash. Any mismatch in the reviewed cash ledger source aborts installation. The attempt guard prevents ordinary card operations against a redeemed installment and blocks generic reversals of dedicated gift sales.

## Private release checks

1. Review the deployed schema and capabilities against `scripts/billing/gift-live.sql`, then `scripts/billing/gift-workflow.sql`. They are forward-only candidates. The latter expects the new seven-argument reserve function in the former. Verify access restrictions, the non-gift receipt sender's gift exclusion, and the original cash projection before release. Neither browser role may call `public.rva_gift_service`.
2. Require production's existing payment, verified mail, service, authentication and live merchant bindings. Supply a dedicated random 32-byte secret encoded as lowercase hex in `RVA_GIFT_CODE_KEY`. Keep that secret stable for pending deliveries. The release marker is `RVA_GIFT_RELEASE=gift-cad-v1`. No fallback to a TEST account or another environment is supported.
3. On the reviewed deployment, verify the canonical host, payment assets, confirmation status, signed routing, member sign-in, provider status and actual protected reversal capability before exposing purchases. The private `gift_release` row starts disabled. It requires the exact published Netlify deployment ID and SHA-256 of the UTF-8 hex key string. Every new deployment requires a new pin. Runtime site, deployment context and publication status come from Netlify invocation metadata. Conflicting environment values fail closed.
4. Resolve any open order or delivery before changing deployments or keys. A rejected, missing or conflicting processor response retains the pending claim for review. A duplicate original is never an appropriate recovery. Protect all prior balances and receipts.
5. Keep live purchases held until there is a separately verified original-card reversal path for unspent gifts, with a freeze, independent report and matching signed event. The current adapter explicitly blocks ordinary gift reversals. No live proof charge may be left outstanding. Confirm the actual production report shape, successful signed postings, delivery of each notice in its own inbox and a matching member redemption on the released host.

## Offline verification

Run these as separate commands. The backend suites each restore a disposable PostgreSQL 17 database. They must not target any hosted project.

```sh
npm run test:payments
node --test tests/gift-workflow.test.mjs
node scripts/test-payment-database.cjs tests/backend/gift-live.test.cjs
node scripts/test-payment-database.cjs tests/backend/gift-workflow.test.cjs
```

The workflow suite uses the HTTP and signed webhook handlers and real schema triggers with simulated Auth, card gateway, independent Query and mail transports. Its CA$10.01 sale is a local fixture. The two invoice debits are CA$10.00 and CA$0.01. The end balance is zero and the single cash posting remains CA$10.01. No email, charge, or refund leaves the test process.
