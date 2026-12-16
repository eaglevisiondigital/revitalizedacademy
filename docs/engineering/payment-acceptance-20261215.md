# RVA billing acceptance

**Partial hosted proof.** Neither PR is a production release. DT should merge #336 first with a merge commit to preserve the shared ancestry, then recheck #350 against main. Do not release the first PR alone. The two changes need the corresponding database, server and portal code together.

## One collection path

#336 owns managed assignments, private consent, the billing roster, invoices and reversals. #350 retains this workflow and removes its earlier, unapplied replacement for the old subscription editor. The managed command requires contact scope, both finance permissions, an eligible plan and matching protected enrollment terms. Assignment alone does not charge a card, start a renewal or unlock access. The portal compares the saved membership, plan, cadence and amount with the readback before sharing the private setup link.

New Monthly Coaching Membership setups go through Manage Billing. Select the CAD 99 monthly plan. Existing standalone agreements keep their original amounts, replacement links, cancellation and renewal handling. The server rejects new standalone creation. Correct a missing Canadian province only when verified. No location is inferred from a real record.

An authenticated enrollment preflight checks contact scope and agreement between the server and database mode. Missing or inconsistent results block collection. A zero-due statement remains separate. The isolated review requires fresh TEST confirmation before staff initiate a charge, refund or void. A failed reversal entry describes the local ledger. Check uncertain outcomes before retrying. Voiding an invoice is a bookkeeping action, separate from a gateway void. Manual receipt references are scope-checked separately. Customer receipts and preview outcome evidence omit private transaction references and raw replies.

## Schema and seeds

Keep #336's existing seven forward migrations in their original order. #350 adds three forward changes.

- `20261216011420` protects managed assignment and the legacy editor boundary.
- `20261216011625` restricts manual reference reads and removes the enrollment payment reference from staff responses.
- `20261216015600` closes new standalone coaching creation where that system exists.

The [owner runbook](../../scripts/billing/README.md) contains the exact read-only check, separate apply command and expected counts. The reviewed seed is never an automatic deployment step. It changes only the six approved CAD billing plans. It cannot rewrite a signed enrollment or turn a one-time agreement into recurring authorization.

## Preview evidence

The deployment preview for #350 uses the dedicated #336 synthetic database. The prior #350 build inherited a production-only packaging command which refused a preview. All three forms of the review ref now select the isolated billing build and functions. Sandbox approval, a server credential and an explicit runtime origin are independently required. A successful build cannot certify a working payment account.

Step Zero confirmed non-default TEST branch `nqijwrtgnivvkocwqkmh`, 66 historical migrations through `20261015134741`, zero active plans and zero members. The [preview migration order](../../supabase/environment-migrations/billing-preview-336/README.md) preserves the active agreement mapping. The hosted seed inserted six records. Repeating it inserted zero and left the row fingerprint identical.

| Area | Evidence | Remaining hosted check |
| --- | --- | --- |
| Plan list | Six exact cycle amounts read through authenticated row security in a rollback fixture. Chromium rendered the same seed locally. | Signed-in hosted Manage Billing screen |
| Subscription | [Hosted rollback check](../../tests/preview/billing-336/managed-save.sql) read back a pending CAD 267 quarterly assignment with the unlinked membership unchanged. A disposable test checks a linked agreement. | Persistent save with a real TEST staff session |
| Invoice | The same hosted check created a CAD 267 draft and found it on the record before rollback. | Issue the invoice and reopen the record |
| Link and checkout | Scoped preflight and TEST restrictions tested locally. The hosted database returned sandbox-only mode. | On-screen TEST proof, eligible enrollment, checkout, failed attempt and successful retry |
| Refund and void | Local handler, ledger and browser regressions use synthetic responses. | Separate settled sale refund and eligible authorization void with matched gateway readbacks |
| Receipts and wording | Redaction, scope and reversal precedence tests passed locally. | Review actual TEST output without private references |

[Hosted TEST database results](managed-billing-review/hosted-check.json) include the actual scoped plan list, rollback results and the final read-only counts. The [local Chromium screenshot](managed-billing-review/local-plans.png) shows the six options loaded from the disposable database. The list was expanded for capture. The screenshot does not establish hosted login or checkout.

The payment action can void an eligible unsettled sale. It cannot place a separate authorization-only hold. A sale void cannot serve as evidence of voiding such a hold. Both a refund and a payment void require a matched original transaction in the sandbox query before the response counts as confirmation.

The preview contains one synthetic contact and one pending membership. The transient finance fixture, assignment and draft were rolled back. No payment attempt, message or gateway action was submitted. A test branch with no authorized staff login and missing dedicated runtime bindings cannot demonstrate hosted transactions. Do not use a production account or another test record as a fallback.

## Reproduce locally

Use the loopback-only database harness and the pinned fixtures in the repository's backend workflow. Run `npm test`, `npm run test:office-recovery`, `npm run check:js`, `npm run test:backend`, `npm run test:payments`, `npm run test:payments:database` and `RVA_PAYMENT_BROWSER_ROOT=. npm run test:payments:browser`. The browser harness blocks network requests. It cannot prove hosted checkout or gateway settlement.
