# CAD gift checkout and redemption

This branch adds a member page at `/api/gifts/` and four member routes and two protected Financial routes. It includes two SQL candidates outside the automatic migration directory. Both the release and payment controls must allow the exact deployment. The default state is closed. There is no automatic install or live acceptance claim.

## Held installation and current evidence

No release SQL runs during a build. The two source files are assembled in order by a local, print-only tool. Inspect the exact output before a separately authorized installation.

```sh
node scripts/billing/gift-release.cjs --print-sql
```

The single transaction checks the application origin, payment mode, verified CAD configuration and existing objects before installing anything. Confirm the project independently first. If a previous or partial release exists, stop and compare it with the reviewed candidate. This package never drops or replaces gift data. The existing cash projection must match its reviewed digest. Before commit, the package checks private table protections, browser role denials, service RPC access, the payment guard and an empty, disabled release. There is no deployment pin or code secret in the initial release row. Do not run the underlying files separately.

Gift funding stays blocked when the independent account check cannot establish both numeric identities and the routing alias on the same active Canadian processor. A name or alias alone cannot establish numeric ownership. No new gateway request has been added. Missing or contradictory proof prevents creating a payment order. The purchase form also stays disabled when original-card reversal protection is held. A separately enabled redemption service can still honor an existing invoice without another cash transaction.

Before sending a gift code, recheck the recipient's original account and contact, verified address, province and active claimed membership. A duplicate event can resume unsent notices only for the recorded event and transaction. An uncertain delivery remains held. Redemption requires a recorded sender acceptance for the recipient and a current, sent, unreconciled invoice. Acceptance does not prove inbox delivery.

The branch preview runs the synthetic JavaScript suites with mocked services and blocks external sockets. Its static `/gift-acceptance.json` contains only totals, a fixed scope label and the source commit. Check that commit against the PR before using the preview. It exposes no payment function or member form. Tests of the full SQL package run separately on disposable PostgreSQL 17. Purchase, signed confirmation, redemption, branded inbox delivery and reversal readiness remain unproven in production.

## What a member can do after release

* Buy a CA$10 to CA$1,000 card in one payment, in cents. Buyer and recipient must have distinct, verified, nonstaff, active Canadian member accounts with matching contact addresses and an eligible province. The existing Canadian rule excludes Québec. Changing the recipient or amount clears the consent checkbox.
* Use a personal code to pay a sent, unpaid, one-time CAD invoice in full. An unused balance remains on the same card. This route does not support enrollment, mixed tender, payment-method storage, renewals, or staff operations.
* The buyer receives a branded purchase receipt. The recipient receives a separate branded notice with the code and redemption address. Neither message is an authorization to charge again.

## Controls and accounting

The member routes get the user from Auth and send only server-selected fields to the restricted RPC. The database verifies account, email, contact, active access and country again. Requests use a maximum of 12 purchase steps or 12 redemption attempts per account in 15 minutes. A payment intent must have explicit consent. The unique checkout nonce, single pending order per buyer and five-minute same-recipient duplicate guard precede the provider call.

A dedicated custom one-time payment request owns each sale attempt. The original order uses a random UUID. The private code is derived from that ID with a separate server-only key. Only the digest and last four characters enter storage. Never log a code, payment token, raw provider payload or signing secret. The synchronous response can bind a transaction ID. It cannot issue credit.

Only signed gift sale and reversal events at `/api/payments/nmi-webhook` enter this path. The server checks live merchant and CAD processor configuration against a bounded, read-only XML report. It then requires an exact independent transaction report, including a successful settlement action for a completed sale. Posting, webhook matching, one cash ledger entry, one stored-value credit and both notice jobs commit together. Duplicate events may finish unclaimed messages. A send with no acknowledgment keeps its claim for manual reconciliation. A provider acceptance ID is not inbox proof.

Redemption locks the order and the recipient invoice. The stored-value debit, installment, request, invoice and reconciliation update atomically. The invoice projection includes the applied value without recording new cash. Any mismatch in the reviewed cash ledger source aborts installation. The attempt guard prevents ordinary card operations against a redeemed installment and blocks generic reversals of dedicated gift sales.

## Original-card protection

`POST /api/gifts/staff-order` accepts an internal payment attempt UUID in `attempt`. It returns the order UUID, amount in cents, CAD currency and current status after verifying active, onboarded Financial authority for the specific purchaser. Both purchaser and recipient are excluded. There is no dedicated staff screen in this change.

`POST /api/gifts/staff-reverse` requires the verified Financial session, the exact order UUID in `id`, `kind` equal to `void` or `refund`, the full `cents` and `approved` set to true. The server obtains the original transaction, merchant, currency and processor privately. A void requires an unsettled sale. A refund requires a complete sale and a successful matching settlement action. Reject any partially spent balance, open redemption hold, unresolved notice, wrong amount, generic reversal or earlier reversal attempt.

The server freezes the entire card with exactly one preassigned reversal attempt before making a request. Only a matching signed event and fresh independent Query can post the reversal and send the branded buyer receipt. A void must show the same original sale plus its successful void. A refund must have a distinct transaction and explicit linkage to the original. Unknown response formats or missing evidence keep the freeze. Never retry an ambiguous submission. Reconcile it against the original, event, stored value and cash ledger first.

## Private release checks

1. Review the deployed schema against the combined installation candidate above. Verify access restrictions, the non-gift receipt sender's gift exclusion, and the original cash projection before release. Neither browser role may call `public.rva_gift_service`.
2. Require production's existing payment, verified mail, service, authentication and live merchant bindings. Supply a dedicated random 32-byte secret encoded as lowercase hex in `RVA_GIFT_CODE_KEY`. Keep that secret stable for pending deliveries. The release markers are `RVA_GIFT_RELEASE=gift-cad-v1` and `RVA_GIFT_REVERSALS=original-full-v1`. No fallback to a TEST account or another environment is supported.
3. On the reviewed deployment, verify the canonical host, payment assets, confirmation status, signed routing, member sign-in, provider status and actual protected reversal capability before exposing purchases. The private `gift_release` row starts disabled. Its separate `reversal_ready` flag must be true for protected reversals or new purchases. Retain the Canadian currency verification requirement. It requires the exact published Netlify deployment ID and SHA-256 of the UTF-8 hex key string. Every new deployment requires a new pin. Runtime site, deployment context and publication status come from Netlify invocation metadata. Conflicting environment values fail closed.
4. Resolve any open order or delivery before changing deployments or keys. A rejected, missing or conflicting processor response retains the pending claim for review. A duplicate original is never an appropriate recovery. Protect all prior balances and receipts.
5. Keep live purchases held until there is a separately verified original-card reversal path for unspent gifts, with a freeze, independent report and matching signed event. The current adapter explicitly blocks ordinary gift reversals. No live proof charge may be left outstanding. Confirm the actual production report shape, successful signed postings, delivery of each notice in its own inbox and a matching member redemption on the released host.

## Offline verification

The backend suites use separate rollback transactions in one disposable PostgreSQL 17 database. They must not target any hosted project.

```sh
npm run test:payments
node --test tests/gift-workflow.test.mjs
node scripts/test-payment-database.cjs tests/backend/gift-live.test.cjs tests/backend/gift-workflow.test.cjs
```

The workflow suite uses the HTTP and signed webhook handlers and real schema triggers with simulated Auth, card gateway, independent Query and mail transports. Its CA$10.01 sale is a local fixture. The two invoice debits are CA$10.00 and CA$0.01. The end balance is zero and the single cash posting remains CA$10.01. Separate cases reconcile a void and a full original-card refund against unused cards. Both finish with zero net cash, zero stored value and one branded buyer reversal notice. No email, charge, or refund leaves the test process.
