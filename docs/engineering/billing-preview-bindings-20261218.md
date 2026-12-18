# Billing preview configuration and checks

The December 18 walk used PR #350 at `4c127fc`. Its [billing wrapper](../../netlify/nmi-billing-preview-functions/_shared/environment.mts) translated the shared NMI names to a separate set of billing credentials. Both payment requests and webhooks passed through that translation. Even invoice listing, which can run without gateway credentials, required the dedicated database bindings.

## Contract for the corrected preview

Use the same `RVA_NMI_SANDBOX_` credentials for checkout, enrollment, subscriptions, invoice payments, authorization holds and webhooks. Unifying names in code is preferable to duplicating secrets in Netlify. A partial set, a legacy credential or a generic approval cannot authorize a charge. The provider transport allows the NMI sandbox only. Never print environment values or include server credentials in a build.

| Deploy Preview variables | Scope | Requirement |
| --- | --- | --- |
| `RVA_BILLING_PREVIEW_REVIEW_ID`, `RVA_BILLING_PREVIEW_SUPABASE_URL`, `RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY` | Builds and Functions | Match the [base review and dedicated TEST project](../../config/nmi-billing-preview.json). Keep base review 336 for acceptance review 350. |
| `RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY` | Functions | Only the billing TEST project's server credential can initialize the Functions. |
| `RVA_BILLING_PREVIEW_RECIPIENTS`, `RVA_PAYMENTS_PREVIEW_ORIGINS` | Functions | Include each approved test address and the exact review alias in their respective lists. |
| `RVA_PAYMENTS_ENABLED`, `RVA_PAYMENTS_MODE`, `RVA_PAYMENT_GATEWAY` | Functions | Require enabled payments, sandbox mode and NMI. |
| `RVA_BILLING_NMI_SANDBOX_APPROVED`, `RVA_NMI_SANDBOX_MERCHANT_ID` | Functions | Explicit billing approval and designated TEST merchant 1376550. |
| `RVA_NMI_SANDBOX_API_KEY`, `RVA_NMI_SANDBOX_TOKENIZATION_KEY`, `RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY`, `RVA_NMI_SANDBOX_CAD_PROCESSOR_ID` | Functions | Require all four for the same TEST merchant. Live fields stay inaccessible. USD is disabled by default and requires the independent approval below. |
| `RVA_BILLING_PREVIEW_RESEND_API_KEY`, `RVA_BILLING_PREVIEW_RESEND_FROM` | Functions | Dedicated invoice and receipt delivery. |
| `RVA_BILLING_PREVIEW_WORKER_TOKEN` | Functions | Manual renewal only. Never run a renewal as a readiness check. |

## Check initialization without submitting a payment

After binding changes, build the corrected commit on the existing #350 review branch. The [build receipt](https://deploy-preview-350--revitalizedacademy.netlify.app/nmi-billing-preview-build.json) must match the commit, dedicated project and sandbox host. Confirm the deploy is unpublished. Staff access and invitations require the #350 origin. An ordinary review of the correction alone does not serve the payment functions.

Use anonymous GETs on that alias. The expected statuses below are covered by [the binding tests](../../tests/nmi-billing-preview.cjs).

| Configuration | `/api/payments/summary` | `/api/payments/staff-invoice-list` | `/api/payments/nmi-webhook` |
| --- | ---: | ---: | ---: |
| Missing dedicated database key | 503 | 503 | 503 |
| Database bound, incomplete NMI configuration | 503 | 403 | 503 |
| All initialization checks pass | 403 | 403 | 405 |

The final row proves only that an invalid method reaches the request guards. Check signed-in scope, consent, tokenization, delivery, ledger and gateway outcomes separately. A settled refund, an unsettled sale void and an authorization release need distinct original transactions. USD acceptance depends on the additional TEST-only controls below.

Run the focused offline regression suite with `node --test tests/nmi-billing-preview.cjs tests/billing-test-holds.cjs tests/billing-invoice-series.cjs tests/billing-round4-privacy.cjs`. See the [Round 3 verification](billing-round3-verification.md) for fixture boundaries and signed event checks.

## One-time USD sale on #350 only

This path is disabled by default. It does not change the Canadian catalog, convert prices, enroll a member, charge a saved card, issue an invoice or permit a USD refund, void or authorization hold.

1. Verify the non-default TEST branch `nqijwrtgnivvkocwqkmh` independently and read its [catalog](../../tests/preview/billing-336/catalog.sql). Review the [TEST-only migration](../../supabase/environment-migrations/billing-preview-336/20261218205416_rva_350_test_usd_sale.sql) against the current six currency checks. It expects the existing bridge and #350 invitation origin. Apply only on that branch after review. Check that the active agreement fingerprint and CAD route are unchanged. The new `US_NMI` route permits sandbox only, with general payments disabled. Run the [rollback contract](../../tests/preview/billing-336/usd-sale.sql) while the fixture table is empty.
2. Confirm the sandbox USD processor belongs to TEST merchant 1376550. The #350 wrapper requires the canonical `RVA_NMI_SANDBOX_USD_PROCESSOR_ID` and an independent `RVA_BILLING_NMI_SANDBOX_USD_APPROVED` set to `true` in Deploy Previews, Functions only. The existing complete TEST configuration remains required. Add the separately approved US payer address to `RVA_BILLING_PREVIEW_RECIPIENTS` before re-building. Never substitute a Canadian processor or payer.
3. A TEST administrator prepares one distinct synthetic US CRM contact with first source `rva-350-usd-test` and assigns it to the confirmed, active Financial actor with assigned scope and all three required permissions. The administrator sets the one row in `private.billing_test_usd_fixture` with that `contact_id`, exact lowercase `payer_email`, approved integer `amount_cents` and `active=true`. No price or address is supplied by the browser. Inactive or mismatched terms prevent an attempt.
4. After the preview receipt, visible TEST label and webhook setup have been verified, issue the link using the Financial session on the exact #350 origin. POST `{"mode":"sandbox","contact_id":"<US contact UUID>","nonce":"<fresh UUID>"}` to `/api/payments/staff-test-usd`. Verify `checkout=test`, USD and the approved cents. Keep the returned one-hour URL private. A duplicate request is blocked while the link is valid or any attempt remains unresolved or successful.
5. Open the private URL in a separate payer session. Check the visible TEST label and USD price, give one-time consent and submit a single sandbox token through the existing card form. Reconcile the gateway query, signature-verified sale notice, attempt and ledger. Never resubmit an uncertain transaction. Deactivate the fixture after testing. A simulated event or offline test cannot establish hosted acceptance.
