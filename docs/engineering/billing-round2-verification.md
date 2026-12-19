# Billing round 2 verification

**Hosted acceptance remains open.** The isolated TEST database has the ordered schema changes and six approved CAD plans. No signed-in hosted transaction was performed. No production release is authorized by this report.

## TEST ledger and data

The [redacted database readback](managed-billing-review/round2-database.json) records the last nine entries. The first five are the preview sequence for #336 at `3f6cc92`. The next three are the assignment protection, staff receipt scope and preflight for #350 at `2a4b6d4`. These eight entries already existed and were not replayed. The [preview runbook](../../supabase/environment-migrations/billing-preview-336/README.md) explains why standalone coaching closure is inapplicable here. The branch workflow reports MIGRATIONS_FAILED while the database is active. Treat the ledger and schema reads separately from the workflow status.

The new member invoice projection was rehearsed with rollback, applied to TEST only and read back as entry 75. Anonymous callers cannot invoke it. Raw invoice helpers are not callable by authenticated members. The public function takes no contact parameter and limits its result to the active, fully entitled caller. The tagged billing preview displays that history only after full access. The projection derives later enrollment cycles from successful ledger entries. Staff retain the existing actions on the original invoice. No legacy invoice was rewritten.

A scoped rollback fixture saw six CAD plans. The quarterly assignment and draft invoice matched CAD 267. The monthly coaching assignment read back pending with link eligibility and a CAD 99 invoice draft. The staff fixture saw no member invoice history. The unlinked membership remained unchanged. No login, payment attempt, invoice, subscription, request or payment ledger row was retained.

## Defects and checks

| Area | What changed | Pending hosted verification |
| --- | --- | --- |
| Manage Billing | Recheck an empty catalog when opening the dialog. Filter by eligible membership and ignore late replies after a switch or close. | Open the six options as authorized TEST staff. |
| Monthly Coaching Membership | Preselect the exact monthly CAD 99 catalog row. Retain existing selections, verify the saved assignment and let the payer consent separately. | Issue and open the private link with a synthetic payer. |
| Invoices | Show renewal cycles, net payment and reversal state. Isolate member history from private notes, staff actions and other contacts. | Open a paid transaction and its invoice in the hosted views. |
| TEST indication | Check the server mode before issuing payment links. Label the controls, checkout, card submit, invoice and receipt. Refuse mismatched payment modes. | Verify the visible TEST indicator again immediately before each hosted transaction. |

## Local verification

PostgreSQL 17 with pgvector passed 515 backend tests and 83 payment database tests. The public suite passed 223 tests, the payments suite passed 58 and the lifecycle suite passed 26. Office recovery passed 103 with two existing locked-snapshot skips. Syntax checks passed. The isolated Chromium build passed 176 checks at 1440, 768 and 390 pixels. The monthly checkout browser test also passed at all three widths with a simulated decline, duplicate callback and one completion. These tests block external requests and cannot establish actual tokenization, settlement, delivery or webhook receipt. Frozen Deno verification could not fetch the JSR manifest locally. Check the hosted regression workflow before approval.

To repeat the additional Chromium check, build the isolated preview and run `RVA_PAYMENT_BROWSER_ROOT=dist node --test tests/monthly-checkout-browser.cjs` with Playwright and Chromium available.

## Outstanding evidence

The preview needs isolated server credentials, a synthetic authorized staff and client sign-in, a linked enrollment and a permitted receipt inbox. Preserve the shared origin restrictions. Use only the approved TEST merchant. Do not use the shared demo, production credentials or another project's preview bindings. Do not change parallel giving mappings.

Require a test sale and single tokenization, a matching Delivered receipt, a settled refund, a separate authorization-only hold and its void, signed webhook reconciliation against only the matching attempts, and a decline with no orphan payment. The current sale-void operation does not place a hold. The TEST schema also lacks the optional external-schedule issue and link-recovery routines. Standard plan creation uses a different command. No claims are made about a fresh production signup or member session.
