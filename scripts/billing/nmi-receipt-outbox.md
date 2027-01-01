# Branded payment receipts

The existing Netlify function `payment-worker.mts` runs once a minute. In production it claims one job from `nmi_receipt_command`. The RPC accepts only a claim without parameters or a completion with a current job ID, lease and sender acceptance ID. The worker cannot choose the payer, amount, currency or notice kind. It never submits payments, performs reversals or controls collection.

| Confirmed event | Message |
| --- | --- |
| Issued invoice with one matching full payment and ledger balance | Invoice payment receipt |
| First Canadian enrollment payment through a direct link at the approved plan price | Enrollment payment receipt |
| Approved one-time installment on a signed Canadian external-deposit agreement | Enrollment payment receipt for the amount received |
| Later monthly enrollment installment | Membership renewal receipt |
| Managed CAD request with reserved cycle reference | Membership payment receipt for cycle one and renewal receipt afterward |
| Successful refund or void with a matching negative posting | Refund receipt or void confirmation |
| Other eligible request | Payment receipt |

Both receipt entry points remain schedule-only. They require Netlify's invocation context to identify the production site and a published production deploy. Runtime settings for the site and context may be absent. Explicit settings must agree with the invocation. Headers, request bodies and user-provided URLs never supply this evidence.

Every new job needs a post-installation attempt, payment consent, a matching payer address, the linked live webhook and the corresponding successful ledger event. The hosted webhook handler verifies the raw signature before calling the restricted payment RPC. The database trusts this restricted service path. The inbox does not store a separate signature verification result. Never import unsigned events into it.

An external installment must match the issued one-time link, signed activation, current plan price and remaining approved amount at claim. The sale must match the verified event and ledger before any email. A managed cycle can queue early. It consumes no delivery attempt until its paid attempt and matching Query transaction are recorded. An absent managed schema holds only managed receipts.

At claim time the worker checks the evidence again. It holds the job on a changed contact, conflicting amount, missing confirmation or stale payment. A reversal in progress or already posted suppresses an unsent payment receipt. A failed reversal clears that hold. Gift orders and their reversals have a separate sender. Standalone coaching charges without a payment request use `coaching-receipt-worker.mts`.

## Release and evidence

1. Verify the target project and its active production origin. Check the installed ledger, request, invoice and signed webhook definitions against the migrations. Confirm that no outstanding legacy receipt jobs exist and that the generic receipt worker has retired. The sandbox path remains separate.
2. Deploy the matching code through review. Check the production site, billing configuration, signing key and email sender. The live worker returns unavailable until the database RPC is installed. It cannot fall back to a generic sender.
3. Apply `scripts/billing/nmi-receipt-outbox.sql` once in the authorized release. It grants only the restricted receipt command to the service role. It leaves billing terms, schedules, permissions for people, payment records and membership access unchanged. A new registry starts empty. Neither delayed historical webhooks nor reversals of pre-installation sales are eligible.
4. On an authorized payment verify one linked event, one ledger posting and one receipt job. A successful sender response must include an acceptance ID. The private outbox records that ID and the acceptance time. Confirm delivery separately with the corresponding inbox message. Verify reversal receipts against the matching negative posting. Never repeat a sale or reversal to recover an email.
5. On a failure, preserve the job and inspect the evidence. A lease expires after five minutes. All five permitted attempts use the same mail idempotency key and stop 23 hours after enqueue. Do not replace a job ID, clear a lease or resubmit an ambiguous send. Pause dispatch and reconcile outstanding jobs before any worker rollback.

For staff-issued Canadian Foundations invoices, the first payment generates an invoice receipt. Later installments generate renewal receipts. Each requires a matching signed or waived enrollment, an invoice already issued when the sale was claimed, and a verified payment for the approved amount. A changed invoice or mismatched first-installment ledger blocks dispatch.

The same SQL supports a fresh installation and a single upgrade from the previously reviewed receipt functions. Drain outstanding jobs before upgrading. The upgrade checks the installed definitions, preserves the existing ledger and queue, and leaves historical claims without an invoice binding. Previously missed receipts require separate reconciliation. Do not replay historical events to send them.

The following read-only count is suitable for a private release check after installation. It reveals no recipient or transaction identifier.

```sql
SELECT kind, count(*) AS jobs,
       count(*) FILTER (WHERE sent_at IS NOT NULL AND nmi_dispatch_id IS NOT NULL) AS accepted,
       count(*) FILTER (WHERE sent_at IS NULL AND cancelled_at IS NULL AND
                               (attempts >= 5 OR created_at <= now() - interval '23 hours')) AS review
FROM private.payment_receipt_outbox
WHERE nmi_attempt_id IS NOT NULL
GROUP BY kind ORDER BY kind;
```

## Offline verification

Run `npm run test:payments` and `node scripts/test-payment-database.cjs tests/backend/nmi-receipt-outbox.test.cjs tests/backend/nmi-coaching-receipts.test.cjs` with disposable PostgreSQL 17. The tests exercise the scheduled entry point, synthetic ledgers, local signatures and fake HTTP. They send no payments or external mail and do not prove inbox delivery.
