# Billing preview for draft PR 336

This directory belongs only to the non-default Supabase branch `rva-nmi-billing-preview-336` with project ref `nqijwrtgnivvkocwqkmh`. Keep it out of the main migration path. It is based on the October 15 staging schema. The staging parent uses some of the same settings and functions. Verify the connector's **project ID and branch identity** independently before making any change. An inherited application setting cannot identify a clone.

## Preflight

Run [the read-only catalog check](../../../tests/preview/billing-336/catalog.sql) against the exact branch. Round 6 found 66 entries through `20261015134741`, one active Holistic Foundations mapping, and no payment requests, invoices, attempts or NMI ledger. Save the active mapping fingerprint to compare after each step. Stop and reconcile any changed history or partially installed schema before applying anything. Never replay the production lifecycle, reset the database or change the agreement mapping.

## Managed receipts on acceptance preview #350

After the #350 plan change and eligibility updates, apply `20261221001500_rva_350_managed_receipts.sql` only on the verified non-default branch. Check [the six synthetic cases](../../../tests/preview/billing-336/managed-receipts.sql) and run `node tests/billing-managed-receipts.cjs`. Expect two private captures per plan and zero retained fixtures. The RPC is service-only. Each lease rechecks the sandbox ledger and recipient allowlist. The receipt-only retry route uses the existing preview worker authorization. It never initiates a payment. Captures expire from processing after 23 hours or five claims. No email leaves the managed receipt transport. Existing request-linked invoice mail uses its own path.

### Receipt simulation protection on #350

After the managed receipt migration, use `20261221045600_rva_350_simulated_receipt_guard.sql` only on the verified non-default #350 TEST database. The reserved simulation reference or worker-capture marker on the subscription or membership identifies an ineligible original. The guard covers both context and claim. It preserves the invoice and recorded receipt. Ordinary sandbox purchases retain the existing eligibility checks.

Run the [read-only check](../../../tests/preview/billing-336/simulated-receipt-guard.sql) as one batch against the existing captured simulation. It checks both projections, three context denials and the installed claim guard and privileges. It submits no claim. No fixture seeding, reversal or provider lookup is part of the check. The preview exposes no standalone settlement endpoint.

## Order

There are two migration histories. Filename sorting across them produces the wrong order. Run the following files in sequence, checking the migration ledger and objects after each file. When the migration service assigns a new version, retain the source version in the migration name and record the returned version. Do not insert ledger rows manually.

| Step | Directory under supabase | File |
| --- | --- | --- |
| 1 | environment-migrations/billing-preview-336 | `20261214184259_rva_336_staging_billing_bridge.sql` |
| 2 | migrations | `20261214172825_rva_one_off_payments.sql` |
| 3 | migrations | `20261214172838_rva_billing_members_by_plan.sql` |
| 4 | migrations | `20261214172845_billing_subscription_invoices.sql` |
| 5 | environment-migrations/billing-preview-336 | `20261214190511_rva_336_roster_enrollment_balance.sql` |

The bridge combines the pricing, payment, checkout, enrollment, external receipt, reversal, invoice and subscription prerequisites from the PR. It keeps the existing staff owner check and staging agreement rules. It enables only the CAD sandbox route at the database boundary. It installs the existing three-month CAD catalog option and leaves existing contacts and enrollments untouched. Checkout still needs approved test recipients, an eligible synthetic enrollment bound to that price and the preview service and sandbox bindings. Signing, agreement publication and membership access continue to use the staging lifecycle.

External receipts write the private schedule, receipt ledger and activity log. The billing response reports progress against the threshold. Recording an external payment leaves the underlying staging activation and agreements unchanged. The final roster migration uses the verified NMI balance for enrollment display while retaining contact scope, overdue and refund precedence. Refunds use `private.nmi_payment_attempts` and `private.nmi_payment_ledger`. There is no `private.refund_requests` dependency.

## Database verification

Run the catalog check again. Verify the mapping fingerprint and count, sandbox constraints, finance RPCs and both refund objects. Run [the rollback test](../../../tests/preview/billing-336/receipts-roster.sql) as one transaction on the verified preview. It creates synthetic test records inside a subtransaction, exercises the authenticated public RPCs, rejects an out-of-scope roster row and checks the audit and payment counts. It rolls all fixture changes back before returning the aggregate. It makes no provider or mail requests.

Expected results include one deposit, two receipts, an idempotent receipt retry, three audit events, no gateway attempt, no delivery and no access grant. The scoped member moves from no billing set through past due and unpaid to current. These are database checks. Hosted role views and payment transactions require separate acceptance.

## Follow-up for #350

The earlier Round 6 observation is historical. On the dedicated TEST branch the bridge and steps 2–5 above completed. The managed assignment protection and the staff receipt reference migration followed. The standalone coaching service is absent on this branch. The preview-only `20261216015435_billing_preview_safety_preflight.sql` adds the missing read-only mode command to the isolated bridge, retaining service-only execution. Never run this preview wrapper or the bridge in the main migration history.

The branch now has 74 ledger entries, three validated sandbox constraints and the same single active agreement mapping. The separate catalog seed verified 0 → 6 → 6 active plans. The [rollback check](../../../tests/preview/billing-336/managed-save.sql) requires the isolated synthetic HHL member. It leaves no login, subscription, invoice or card attempt. Do not rerun the migration sequence on this branch.
