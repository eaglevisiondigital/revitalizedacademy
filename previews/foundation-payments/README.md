# Foundation payments preview

Run `npm ci` and `bash previews/foundation-payments/test-local.sh` from the
checkout. The suite needs Docker and `pdftotext`. It starts and removes a
disposable PostgreSQL 17 container on a loopback port, creates synthetic
contacts and staff roles, loads the existing pricing seed and payment
authorization predicate, and exercises the preview operations against that database.
The permission and contact helpers beneath the existing predicate are fixture
implementations.

| Entry point | Caller and behavior |
| --- | --- |
| `foundation_preview.synthetic_event` | Preview DB owner. Accepts a normalized synthetic event with the billing reference, transaction identity, status, market, currency, amount and synthetic MID tag. |
| `foundation_preview.staff_create` | Authenticated staff with `finance.manage` and access to the contact. Use the same billing reference to retry a create. |
| `foundation_preview.staff_action` | Same write permission. Use `send` to queue an invoice and `mark-paid` to record a manual payment and queue its receipt. |
| `foundation_preview.staff_reconcile` | Authenticated staff with `finance.view` and access to the contact. Pass optional status, country, currency, MID and a descending invoice-number cursor. |
| `deliverNext(client, syntheticResend())` | Preview worker. Reuse the same synthetic adapter instance across retries and workers. It captures PDF attachments in memory. |

The draft uses the repository's Holistic Foundations 3-Month Commitment
price for each market. The amount is 8,900 minor units in USD for US and in
CAD for Canada outside Quebec. The preview uses `SYNTHETIC-US`, `SYNTHETIC-CA`
and `MANUAL` tags and a single sequence for all invoice and receipt numbers.
Sequences can have gaps after rollbacks. Each billing reference represents one
synthetic transaction or one manual invoice. A receipt documents a recorded
payment and remains linked to the invoice if its reconciliation status later
changes.

The schema is limited to the disposable `rva_foundation_preview` database.
These entry points are exercised directly in PostgreSQL. They are outside the
production migrations, API routes, and portal. The recipient domain is
`example.invalid`. The injected adapter does not make network calls.
Candidate-specific event mapping, staff portal integration and actual VAR-day
readiness require the sealed candidate and runbook review.
