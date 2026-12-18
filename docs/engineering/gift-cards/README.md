# Virtual gift cards · draft #403

**TEST preview only.** This review does not authorize a production migration, release, live payment or change to the NMI provider. The preview uses the existing NMI checkout and signed billing webhook. Gift value stays in the Academy ledger. No other payment service is involved.

## Acceptance evidence

| Bundle item | Result and evidence |
| --- | --- |
| 1. Purchase, confirmation and both emails | [Chromium and PostgreSQL](purchase.md) recorded one CAD 267 card after two concurrent signed TEST notifications and replay. Invalid signatures, declined and abandoned orders issued nothing. Simulated transport captured a recipient message and buyer receipt. Hosted merchant confirmation and actual inbox delivery are still open. |
| 2. Public balance | [Mobile balance lookup](balance-cad.png) showed CAD 267 and Active. The response projects only amount, currency and status. The page posts the code in the request body. |
| 3. Enrollment split | [Trace B](settlement.md) used CAD 100 in gift value and CAD 167 in simulated NMI payment for a CAD 267 enrollment. Paid access succeeded. The ledger references the enrollment. |
| 4. Carry-forward and exhaustion | [Trace A](settlement.md) used CAD 89 of CAD 100 at enrollment without a card charge. A CAD 30 invoice took the remaining CAD 11 and CAD 19 via simulated NMI. The balance became zero and the status `fully_redeemed`. |
| 5. Concurrency and replay | [Two checkout sessions](../../../tests/backend/payments-v1.test.cjs) competed for one gift. One succeeded. [Ledger tests](../../../tests/backend/gift-card-ledger.test.cjs) cover double-spend denial, stale resend, retry, rollback and reuse after exhaustion. |
| 6. Currency enforcement | [Checkout tests](../../../tests/gift-card-redemption.cjs) cover the user message. The database rejects the other currency before a payment attempt. |
| 7. Staff authorization | [Staff walkthrough](staff.md) covers manual issue, search, ledger, resend and void with synthetic actors and reasons. A member received HTTP 403. |
| 8. CAD and USD | [Local purchase tests](../../../tests/backend/gift-card-purchase.test.cjs) use the merchant TEST request format for CAD and the NMI sandbox adapter for USD. The existing hosted merchant TEST path allows CAD only. The draft does not enable USD processing or convert currencies. |
| 9. Release and checks | [The exact public file list](../../../config/release-338-public-files.json) covers both new assets and existing files. [Preview tests](../../../tests/gift-card-preview.test.mjs) exercise the unpublished origin, TEST project, runtime and payment guards. See the draft for current CI status. |

A single payment cannot have both a positive card charge and unused gift credit under the specified maximum-credit rule. The two traces cover those outcomes separately. [Member redemption](redemption.md) explains the payment link and confirmation.

## Deployment boundaries

The build requires the exact review, branch, site and isolated Supabase project in [the preview scope](../../../config/gift-card-preview.json). The server independently verifies the unpublished deploy, origin allowlist, NMI sandbox mode, TEST recipients and verified staff identity where applicable. It rejects production and never takes a payment if a gift was requested but no gift quote can be verified. The preview uses the existing public payment signing and tokenization flow. Provider keys, merchant configuration and processor settings remain with David.

The forward migrations are `20261218183313_gift_card_ledger`, `20261218183329_gift_card_checkout` and `20261218183330_gift_card_purchase`, in that order. Reconcile migration names and versions before applying anything. Never replay a recorded migration. The checkout migration delegates to the installed NMI controls and supports the isolated TEST branch’s itemized invoice checks. All card and ledger tables are private, with RLS and no direct client access. The balance, staff, purchase and checkout functions are restricted to server calls.

Purchase codes have 80 bits of entropy. A server-side HMAC over a unique order reference allows a delivery retry to reproduce the same credential without saving the plaintext. The database stores a SHA-256 digest and last four characters. Only the recipient message contains the redeemable code. A staff resend rotates it. An active payment hold blocks rotation, void and another checkout. A confirmed decline releases the hold. An uncertain NMI response keeps it pending until reconciliation. A fully gift-funded monthly enrollment creates no vault and requires a payment method for future installments.

## Remaining hosted checks

On an approved unpublished TEST deployment, verify that the existing billing origin allowlist includes the review alias and that the TEST merchant sends signed sale events to `/api/payments/nmi-webhook`. Use authorized test recipients only. Confirm both inboxes, verify the three checkout amounts in the ledger, and repeat member and staff access checks. Never put a code, private payment link, authorization token or payment credential in evidence. Keep the draft unmerged until the separate release decision.
