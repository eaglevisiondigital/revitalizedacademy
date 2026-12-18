# Round 3 billing review · TEST only

**Hosted acceptance remains open.** PR #350 began this round on `fa68629`, including #336 at `3f6cc92`. Main was `8eded8b`. Keep the two review histories in order. No production deployment or migration is part of this review.

## Isolated database

Only the non-default branch in [the billing preview configuration](../../config/nmi-billing-preview.json) received the following migrations. Its runner still showed MIGRATIONS_FAILED while the database was healthy. Direct inspection confirmed entries 67–71, 72–74 and the member projection at 75. The active agreement mapping fingerprint was unchanged.

| Entry | Database version | Change |
| --- | --- | --- |
| 76 | 20261217193358 | [Separate authorization and release claims with signed-event matching](../../supabase/environment-migrations/billing-preview-336/20261217193034_rva_billing_test_authorizations.sql) |
| 77 | 20261217193408 | [Invoice series, cycle key and staff readback](../../supabase/environment-migrations/billing-preview-336/20261217193036_rva_billing_test_invoice_series.sql) |
| 78 | 20261217193938 | [Pin future enrollment invitations to #350](../../supabase/environment-migrations/billing-preview-336/20261217193853_rva_billing_test_onboarding_origin.sql) |

Do not replay these files. The preview schemas stay outside the main migration directory. Private tables have RLS enabled, no browser policies and no direct client access. Only the service role can invoke the new commands. The server verifies the caller through Auth before passing its ID. Commands recheck finance permissions and contact scope. Hold events require a verified webhook. A webhook cannot initiate a payment or release.

[Enrollment fixtures](../../scripts/billing/round3-test-members.sql) created two distinct synthetic contacts and pending memberships. One uses the branch's CAD 89 × 3 enrollment snapshot. The other is unlinked for the separate CAD 99 coaching setup. Rerunning verified both with zero new rows. The original HHL contact and its agreement were preserved. No Auth user, invitation, signature, delivery, payment or entitlement was created. A Resend test address can prove delivery events but cannot be used to retrieve an interactive invitation.

## Staff workflow

* **Authorization only.** Open the synthetic contact, then **Membership Billing → TEST · Authorization only → Check TEST hold → TEST · Open authorization form**. Verify TEST on the action before submitting the single-use test card through **TEST · Place CAD 1.00 hold**. Verify the held state before **TEST · Release CAD 1.00 hold**. Confirm the release, refresh and match both signed events to the same authorization. This action never captures funds, credits an invoice or activates membership. A pending review requires reconciliation. Never retry an uncertain operation. A sale void needs its own fresh eligible TEST sale.
* **Invoice series.** On the synthetic contact, open **Invoices & payments → TEST · New recurring series**. The central **Invoices** page also offers the action with a client selector. Enter **Description** and **Amount (CAD)**. Choose **Repeat** (monthly, quarterly, every six months or annually), enter **First due date**, and add an optional note. Select **Create series and first draft**. Review **TEST series**, **Invoice 1**, the total and next due date. Select **TEST · Send invoice** and match its recipient, subject and time to a Delivered event in Resend. On or after the last invoice's due date in UTC, **TEST · Generate next draft** creates the next invoice for review. Send each separately. **Stop series** preserves past invoices. This workflow has no automatic charge or unattended delivery.

## Evidence boundaries

[Hold tests](../../tests/preview/billing-336/test-holds.sql) and [series tests](../../tests/preview/billing-336/invoice-series.sql) passed on TEST inside rollback fixtures. The series generated three drafts, preserving the January 31 anchor through leap February and March. Tests rejected scope violations, duplicate holds, changed terms under a reused nonce, and generation after stop. A separate rollback check verified the invitation origin rejects unrelated and missing hosts. No draft, hold, gateway event, ledger entry or real login remained from these tests.

The preview server still needs its own service credential, partner-verified TEST gateway configuration, receipt-delivery credential, authorized finance and member sign-ins and a secure invitation claim. Do not borrow another preview's keys. Check TEST visibly before every operation. Record one actual tokenization, delivery logs, settled refund, hold and release, separate sale void, signed event and ledger matches, and a real TEST decline. Local and database checks cannot establish any of those outcomes or verify the four hosted screen fixes. Video 09 remains queued pending complete acceptance and DT's grade.

## TEST account preparation

The #350 runtime and public Auth health check are reachable. The inherited staff function returned 503 and its invitation helper required the parent beta origin. The isolated branch's staff-management v18 uses the #350 handler with the branch URL and deployment ID checked, synthetic payment mode, #350 as the sole allowed application origin, and a two-address staff allowlist. Invitations require an existing confirmed synthetic user, a matching Support or Financial role and assigned contact scope. The handler verifies the bearer through Auth and checks staff.manage. The portal sends that scope explicitly and refuses other scopes on the billing preview. Preflight returned 200, an anonymous POST returned 401 and an unrelated origin returned 403.

The private TEST worker credential is stored in the isolated branch Vault and Netlify's deploy-preview Functions scope. No scheduler is installed. Do not start a due charge as a health check. Receipt delivery sinks cannot receive an interactive enrollment invitation. Confirm a dedicated member login and the normal invitation claim before recording an enrollment pass.
