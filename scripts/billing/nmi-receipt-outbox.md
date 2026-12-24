# Payment receipt outbox

This manual, one-time script adds receipts for newly claimed live card payments linked to a payment request. It covers initial purchases, later enrollment installments and their matching voids and refunds. The existing worker claims one job per minute. It retries an expired claim after five minutes, up to five attempts and only during the first 23 hours. It uses the same message idempotency key for every attempt.

## Release order

1. Verify the target project, origin and active payment mode independently. Compare the installed payment functions to the migrations. The restricted webhook RPC must apply the outcome and link its inbox row only after a successful ledger projection. The service command must return the complete outbox row and the related request. Review any outstanding receipts before installing.
2. Release the reviewed worker first. Verify that the deployed webhook handler authenticates the signature against the raw body and rejects the wrong environment. The database trusts this restricted service path. Its inbox does not store an independent cryptographic verification result.
3. Apply `scripts/billing/nmi-receipt-outbox.sql` once in an authorized release. The script refuses a pending backlog or existing installation. It creates no historical jobs and changes no client access, membership, collection schedule, gateway settings or payment status.
4. On the first authorized payment, verify one matching ledger entry, one linked webhook, a single outbox job, and a branded receipt in the intended inbox. A sent timestamp records acceptance by the email service. Inbox delivery needs a separate matching message. For a reversal, verify a distinct notice and negative posting. Never replay a charge to recover a receipt.

## Limits

- The receipt registry is empty at installation. A delayed webhook or a reversal on a pre-installation payment cannot create a job. The worker rejects unbound historical jobs and changes to the request, contact, email, amount, currency or notice kind.
- Gift purchases and gift reversals use their dedicated notice service. Standalone coaching membership attempts without a payment request need a separate sender. Neither is claimed by this script.
- The script does not enable a new payment option or change reversal eligibility. An unmatched webhook, mode mismatch, missing consent or absent successful ledger projection cannot produce a receipt.
- Before rolling the worker back, pause receipt dispatch and reconcile outstanding jobs. An older worker cannot safely interpret reversal jobs.

## Offline verification

Run `node scripts/test-payment-database.cjs tests/backend/nmi-receipt-outbox.test.cjs` against disposable PostgreSQL 17 and `node --test tests/billing-mail-production.cjs`. The tests use synthetic records, local signature fixtures and fake HTTP. No external payment or email is sent.
